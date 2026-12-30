// 문서 번역을 실제 브라우저로 모두 눌러 봄
// python3 automation/translate_files.py <파일 폴더>; LC_ALL=C.UTF-8 node automation/translate_walk.cjs <주소> <파일 폴더> <결과 폴더> [every|wrong|edit|resume|phone]
// every: 드문 파일마다 옮겨서 저장 방법을 모두 저장하고, 나온 파일이 열리는지·한글이 들었는지·원문이 겹치지 않는지 봄
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { download } = require('./download.cjs');

const [url, from, dir, only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); return ok; };
const run = (tool, args) => execFileSync(tool, args, { maxBuffer: 1e9, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const file = (name) => path.join(from, name);
const WRONG = { 'empty.txt': '빈', 'spaces.txt': '찾지 못했어요', 'fake.docx': '깨졌거나', 'fake.pdf': '', 'old.hwp': 'PDF', 'movie.smi': '찾지 못했어요', 'photo.jpg': '사진', 'blank.docx': '찾지 못했어요', 'numbers.xlsx': '찾지 못했어요', 'empty.pdf': '' };
const SKIP = ['locked.pdf', ...Object.keys(WRONG)];

async function open(browser, options = { viewport: { width: 1366, height: 860 } }) {
  const { defaultBrowserType, ...rest } = options;
  const context = await browser.newContext({ ...rest, acceptDownloads: true, locale: 'ko-KR' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin }).catch(() => {});
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 300000 });
const text = (page, id) => page.textContent(`#${id}`);
async function put(page, name) {
  if (await page.isHidden('#start')) await page.click('#home');
  await page.setInputFiles('#file', file(name));
  await page.waitForFunction(() => !document.querySelector('#work').hidden || !document.querySelector('#why').hidden || document.querySelector('#pw')?.open || document.querySelector('#ask').open, null, { timeout: 60000 });
}
async function translate(page) {
  await page.click('#go');
  await page.waitForFunction(() => /저장|복사/.test(document.querySelector('#go').textContent) && !document.querySelector('#go').disabled, null, { timeout: 600000 });
}
async function saveAs(page, way) {
  await page.click(await page.isVisible('#second') ? '#second' : '#go');
  await page.check(`#askFields input[value=${way}]`);
  const got = await download(page, () => page.click('#askGo'), 300000);
  const to = path.join(dir, `${way}-${got.suggestedFilename().normalize('NFC')}`);
  await got.saveAs(to);
  await page.click('#doneClose');
  return to;
}
const wordsIn = `
import sys, re, warnings; warnings.filterwarnings('ignore')
p = sys.argv[1]; out = ''
if p.endswith('.docx'):
    import docx; d = docx.Document(p); out = ' '.join(t.text or '' for t in d.element.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t'))
elif p.endswith('.pptx'):
    import pptx; q = pptx.Presentation(p); out = ' '.join(t.text or '' for s in q.slides for t in s._element.iter('{http://schemas.openxmlformats.org/drawingml/2006/main}t'))
elif p.endswith('.xlsx'):
    import openpyxl; w = openpyxl.load_workbook(p); out = ' '.join(str(c.value) for s in w for r in s.iter_rows() for c in r if c.value is not None)
else: out = open(p, encoding='utf-8-sig').read()
print(out)`;
function textOf(saved) {
  if (saved.endsWith('.pdf')) { run('pdftoppm', ['-r', '45', '-png', saved, saved.replace(/\.pdf$/, '')]); return run('pdftotext', [saved, '-']); }
  return run('python3', ['-c', wordsIn, saved]);
}

async function every(browser) {
  const page = await open(browser);
  for (const name of fs.readdirSync(from, { withFileTypes: true }).filter((f) => f.isFile() && !SKIP.includes(f.name)).map((f) => f.name).sort()) {
    await put(page, name);
    if (!check(`${name} 열림`, await page.isVisible('#work'), await text(page, 'why'))) continue;
    const notes = await page.isVisible('#warn') ? await text(page, 'warn') : '';
    if (/ko|korean/.test(name)) { check(`${name} 이미 한국어라고 알림`, /이미 한국어/.test(notes), notes); continue; }
    if (name === 'de.txt') check('독일어라고 알림', /다른 나라 말/.test(notes), notes);
    if (name === 'tw.docx') check('번체라고 알림', /번체/.test(notes), notes);
    const began = Date.now();
    await translate(page);
    const sec = ((Date.now() - began) / 1000).toFixed(1);
    const rows = await page.$$eval('#list .tl-to', (all) => all.map((p) => p.textContent));
    check(`${name} 옮김 (${sec}초, ${rows.length}줄)`, rows.length && rows.filter((r) => /[가-힣]/.test(r)).length >= rows.length * 0.7, rows.slice(0, 5).join(' | '));
    await page.click('#go');
    const ways = await page.$$eval('#askFields input[name=way]', (all) => all.map((i) => i.value));
    await page.click('#askCancel, #ask button:has-text("취소")');
    for (const way of ways) {
      try {
        const saved = await saveAs(page, way);
        const out = textOf(saved);
        const korean = (out.match(/[가-힣]/g) ?? []).length;
        const latin = (out.match(/[a-z]{3,}/g) ?? []).join('').length;
        check(`${name} → ${way}`, korean > 5 && (way !== 'same' || korean > latin * (/scan/.test(name) ? 3 : 0.5) || /de\.txt|long/.test(name)), `한글 ${korean} 영어 ${latin}`);
      } catch (e) { check(`${name} → ${way}`, false, e.message.split('\n')[0]); }
    }
  }
}

async function wrong(browser) {
  const page = await open(browser);
  for (const [name, word] of Object.entries(WRONG)) {
    await put(page, name);
    const why = await text(page, 'why');
    check(`${name}: ${why}`, await page.isVisible('#why') && why.includes(word) && !/undefined|Error|[a-z]{8,}/.test(why.replace(/docx|pptx|xlsx/g, '')));
  }
  await page.setInputFiles('#file', file('locked.pdf'));
  await page.waitForSelector('#askPw[open], #pw[open], #ask[open], dialog[open] input[type=password]', { timeout: 20000 });
  const box = page.locator('dialog[open] input[type=password]');
  await box.fill('9999'); await box.press('Enter'); await page.waitForTimeout(1200);
  await box.fill('1234'); await box.press('Enter');
  await page.waitForSelector('#work:not([hidden])', { timeout: 20000 });
  await translate(page);
  check('암호 PDF 를 열어 저장', /가습기/.test(textOf(await saveAs(page, 'same'))));
}

async function edit(browser) {
  const page = await open(browser);
  await page.click('#openPaste');
  await page.click('#go');
  check('빈 글이면 알려 줌', /붙여 넣어/.test(await text(page, 'toast')));
  await page.fill('#pasteText', 'Dear customer,\n\nYour order has been shipped and will arrive on January 5.\n\nThank you for shopping with us.');
  await page.click('#go');
  await page.waitForFunction(() => /복사/.test(document.querySelector('#go').textContent) && !document.querySelector('#go').disabled, null, { timeout: 120000 });
  await page.locator('#list .tl-to').first().fill('고객님께');
  await page.click('#go');
  await page.waitForTimeout(500);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check('고친 글이 복사됨', copied.startsWith('고객님께') && /1월 5일/.test(copied), copied);
  await put(page, 'contract.docx');
  await translate(page);
  await page.fill('#find', 'Agreement');
  const found = await page.locator('#list li').count();
  check('찾기', found > 0 && (await page.$$eval('#list .tl-from', (all) => all.every((p) => /agreement/i.test(p.textContent)))));
  await page.fill('#find', '');
  await page.click('#swap');
  await page.fill('#askFields input[name=from]', '계약'); await page.fill('#askFields input[name=to]', '약정'); await page.click('#askGo');
  check('모두 바꾸기', /곳을 바꿨어요/.test(await text(page, 'toast')));
  const first = textOf(await saveAs(page, 'same'));
  check('바꾼 말이 저장됨', /약정/.test(first) && !/계약/.test(first));
  const both = textOf(await saveAs(page, 'both'));
  check('이어서 다른 방법으로 저장', /약정/.test(both) && /Agreement/.test(both));
  const again = textOf(await saveAs(page, 'same'));
  check('다시 저장해도 같음', again === first, `${again.length} ${first.length}`);
  await put(page, 'deck.pptx');
  await translate(page);
  const deck = await saveAs(page, 'same');
  const book = run('python3', ['-c', 'import sys, io, zipfile, openpyxl\nz = zipfile.ZipFile(sys.argv[1])\nprint([[c.value for c in r] for n in z.namelist() if "embeddings/" in n for r in openpyxl.load_workbook(io.BytesIO(z.read(n))).active.iter_rows()])', deck]);
  check('그래프에 딸린 엑셀도 한국어', /[가-힣]/.test(book) && !/[a-z]{4,}/.test(book), book);
  await page.selectOption('#tongue', 'ja');
  check('원문 말을 바꾸면 다시 번역하게', /번역하기/.test(await text(page, 'go')));
  await page.click('#toast button');
  check('되돌리면 번역이 돌아옴', /저장하기/.test(await text(page, 'go')) && await page.locator('#list li').count() > 5);
}

async function resume(browser) {
  const page = await open(browser);
  await put(page, 'long.docx');
  await page.click('#go');
  await page.waitForFunction(() => !document.querySelector('#making').hidden && document.querySelectorAll('#list li').length > 10, null, { timeout: 120000 });
  await page.click('#halt');
  check('그만두면 옮긴 데까지 남음', /\d%만 옮겼어요/.test(await text(page, 'info')) && await page.isVisible('#second'));
  const before = await page.evaluate(() => document.querySelector('#info').textContent);
  await page.waitForTimeout(2500);
  check('그만둔 뒤 더 돌지 않음', before === await text(page, 'info'));
  await page.reload();
  await page.waitForSelector('#last:not([hidden])', { timeout: 10000 });
  await page.click('#last');
  await page.waitForSelector('#work:not([hidden])');
  await page.waitForTimeout(800);
  check('새로 열어도 이어서', await page.locator('#list li').count() > 10 && /이어서/.test(await text(page, 'second')));
  await page.click('#second');
  await page.waitForFunction(() => /모두/.test(document.querySelector('#info').textContent), null, { timeout: 300000 });
  check('끝까지 옮김', !await page.isVisible('#second'));
  await page.click('#home'); await page.click('#forget');
  await page.waitForTimeout(600);
  check('지우기', await page.isHidden('#last'));
}

async function phone(browser) {
  const page = await open(browser, devices['Pixel 7']);
  await page.click('#trySample');
  await page.waitForSelector('#work:not([hidden])');
  await translate(page);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('휴대폰: 옆으로 넘치지 않음', wide <= 0, wide);
  const small = await page.$$eval('.pt button', (all) => all.filter((b) => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)).map((b) => b.textContent));
  check('휴대폰: 단추가 충분히 큼', !small.length, small.join());
  await page.click('#look');
  await page.waitForFunction(() => /1쪽/.test(document.querySelector('#sheetNow').textContent), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  check('휴대폰: 저장 전에 문서 모양 보기', await page.evaluate(() => { const c = document.querySelector('#page'); const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let dark = 0; for (let i = 0; i < data.length; i += 4) dark += data[i] < 100; return dark > 500; }));
  await page.screenshot({ path: path.join(dir, 'look.png') });
  await page.click('#sheetClose');
  check('휴대폰: PDF 저장', /가습기/.test(textOf(await saveAs(page, 'same'))));
}

(async () => {
  const browser = await chromium.launch();
  const all = { every, wrong, edit, resume, phone };
  for (const [name, walk] of Object.entries(all)) if (!only || only.split(',').includes(name)) { console.log(`--- ${name}`); await walk(browser).catch((e) => check(name, false, e.message.split('\n').slice(0, 3).join(' '))); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
