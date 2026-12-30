// AI 답을 문서로 바꾸는 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/answer_walk.cjs <주소> <답(.md)이 든 폴더> <결과 폴더> [docs|options|paste|phone 가운데 하나만]
// 답마다 '모양 4 × 형식 4 + 복사 2'를 만들고, 저장한 파일을 다시 읽어 빠진 글·남은 별표·종이 밖으로 나간 쪽이 없는지 봄
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : String(more).slice(0, 400)); };
const FILES = ['hwp', 'hwpx', 'docx', 'pdf'];
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1e8 });

async function open(browser, look = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
  page.on('console', (m) => { if (m.type() === 'error') check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
const idle = async (page) => { await page.waitForTimeout(60); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 120000 }); };
async function put(page, text) {
  if (!await page.isVisible('#start')) await page.click('#other');
  await page.fill('#raw', text);
  await page.click('#go');
  await idle(page);
  await page.waitForSelector('#sheets canvas', { timeout: 60000 });
}
const chooseForm = async (page, form) => { await page.click('#forms'); await page.check(`#ask input[value=${form}]`); await page.click('#askGo'); await idle(page); };
/** 저장한 파일의 글 */
async function save(page, form, to) {
  const got = page.waitForEvent('download', { timeout: 60000 }); // 고르면 바로 저장됨
  await chooseForm(page, form);
  const file = await got;
  await file.saveAs(to);
  await page.waitForSelector('#done.is-saved[open]');
  await page.click('#doneClose');
  return file.suggestedFilename();
}
const readHwp = (page, file) => page.evaluate(async ([data, base]) => {
  const { openHwp, plainText } = await import(`${base}/hwp/js/engine.js`);
  const doc = await openHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  const out = { text: plainText(doc), pages: doc.pageCount() };
  doc.free();
  return out;
}, [readFileSync(file).toString('base64'), '/wp-content/themes/first-lab/tools']);
const unXml = (xml) => xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const letters = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');

/** 도구의 계산과 따로, 원래 글에서 낱말만 뽑음 (수식·주소·인사말·그림 글자는 뺌) */
function wordsOf(raw, cut) {
  let text = raw.normalize('NFC').replace(/\u200b/g, '');
  for (const one of cut) { const at = letters(one).slice(0, 12); text = text.split('\n').filter((line) => !letters(line).startsWith(at)).join('\n'); }
  text = text.replace(/^\s*(`{3,}|~{3,}).*$/gm, '').replace(/\$\$[^]*?(?:\$\$|$)|\\\[[^]*?\\\]|\\\([^]*?\\\)|\$[^$\n]*[\\^_=][^$\n]*\$/g, ' ').replace(/\]\([^)]*\)/g, ' ').replace(/<\/?[a-z][^>]*>/gi, ' ').replace(/【[^】]*】/g, ' ').replace(/https?:\S+/g, ' ');
  text = text.split('\n').map((line) => line.replace(/^\s*(?:#{1,6}|>|[-*+](?= )|\d{1,3}[.)])\s*/, '').replace(/^[ⅠⅡⅢⅣ가-하\d①-⑳]{1,2}[.)]?\s/, '')).join('\n');
  return [...new Set(text.replace(/[*_`]/g, '').match(/[\p{L}\p{N}]{2,}/gu) ?? [])];
}
const LEFT = /\*\*[^\s*][^*\n]*\*\*|^#{1,6} |\|\s*:?-{3,}|\\frac|\\\(|\$\$/m;
const LEFT_OK = new Set(['코드.md', '깨진것.md']); // 코드 안의 별표는 그대로 둬야 함

const PARTS = {
  async docs(browser) {
    const { page, close } = await open(browser);
    for (const name of readdirSync(from).filter((one) => one.endsWith('.md')).sort()) {
      const raw = readFileSync(path.join(from, name), 'utf8');
      await put(page, raw);
      for (const look of ['clean', 'office', 'notice', 'report']) {
        const tag = `${name.slice(0, -3)}-${look}`;
        if (await page.getAttribute(`[data-look=${look}]`, 'aria-pressed') !== 'true') { await page.click(`[data-look=${look}]`); await idle(page); }
        const pages = await page.$$eval('#sheets li', (all) => all.length);
        await page.locator('#sheets li').first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        await page.locator('#sheets canvas').first().screenshot({ path: path.join(dir, `${tag}.png`) });
        const said = await page.isVisible('#cut');
        const cut = await page.evaluate(async ([base, text]) => { const [{ toBlocks }, { tidy }] = [await import(`${base}/answer/js/parse.js`), await import(`${base}/answer/js/clean.js`)]; return tidy(toBlocks(text)).cut; }, ['/wp-content/themes/first-lab/tools', raw]);
        check(`${tag}: 뺀 말을 알림`, said || !cut.length, cut.join());
        const words = wordsOf(raw, cut);
        const whole = {};
        for (const form of FILES) {
          const file = path.join(dir, `${tag}.${form}`);
          const saved = await save(page, form, file);
          check(`${tag}.${form}: 이름`, saved.endsWith(`.${form}`) && saved.length > form.length + 2 && !/[\s*#/\\:?"<>|]/.test(saved), saved);
          if (form === 'pdf') { const n = Number(/Pages:\s+(\d+)/.exec(sh('pdfinfo', [file]))[1]); check(`${tag}.pdf: 쪽 수`, n === pages, `${n} / ${pages}`); continue; }
          const read = form === 'docx' ? { text: unXml(sh('unzip', ['-p', file, 'word/document.xml'])) } : await readHwp(page, file);
          if (form === 'docx') for (const part of sh('unzip', ['-Z1', file]).trim().split('\n')) { try { execFileSync('xmllint', ['--noout', '-'], { input: execFileSync('unzip', ['-p', file, part.replace(/[[\]]/g, '?')]) }); } catch (e) { check(`${tag}.docx: ${part}`, false, e.message); } }
          else check(`${tag}.${form}: 다시 열어도 같은 쪽 수`, Math.abs(read.pages - pages) <= 1, `${read.pages} / ${pages}`); // HWPX 에는 줄 자리가 없어 여는 쪽이 새로 재므로 경계에 걸친 글은 한 쪽 다를 수 있음
          const seen = letters(read.text);
          const lost = words.filter((word) => !seen.includes(word));
          check(`${tag}.${form}: 빠진 글 없음`, !lost.length, lost.join(' · '));
          if (!LEFT_OK.has(name)) check(`${tag}.${form}: 표시가 안 남음`, !LEFT.test(read.text), LEFT.exec(read.text));
          whole[form] = seen;
        }
        check(`${tag}: HWP 와 HWPX 가 같은 글`, whole.hwp === whole.hwpx);
        for (const form of ['rich', 'text']) {
          await chooseForm(page, form);
          const [text, html] = await page.evaluate(async () => { const [item] = await navigator.clipboard.read(); return Promise.all(['text/plain', 'text/html'].map(async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : ''))); });
          const seen = letters(text);
          const lost = words.filter((word) => !seen.includes(word));
          check(`${tag}: ${form === 'rich' ? '서식째' : '글만'} 복사`, !lost.length && (form === 'text' || (html.includes('<p') && raw.includes('|---') === html.includes('<table') || form === 'rich' && html.includes('<p'))), lost.join(' · ') || html.slice(0, 200));
        }
        await chooseForm(page, 'hwp'); // 다음 답은 처음 온 사람처럼
        await page.click('#doneClose');
      }
      await page.click('[data-look=clean]');
      await idle(page);
    }
    await close();
  },

  async options(browser) {
    const raw = readFileSync(path.join(from, '보고서.md'), 'utf8');
    const { page, close } = await open(browser);
    await put(page, raw);
    await page.click('.an-more summary');
    const saved = async (tag) => { const file = path.join(dir, `opt-${tag}.docx`); await save(page, 'docx', file); return sh('unzip', ['-p', file, 'word/document.xml']); };
    for (const font of await page.$$eval('#font option', (all) => all.map(({ value }) => value).filter(Boolean))) {
      await page.selectOption('#font', font); await idle(page);
      check(`글꼴 ${font}`, (await saved('font')).includes(`w:eastAsia="${font}"`));
      const file = path.join(dir, 'opt-font.hwpx');
      await save(page, 'hwpx', file);
      check(`글꼴 ${font}: 한글 파일에도`, sh('unzip', ['-p', file, 'Contents/header.xml']).includes(`face="${font}"`));
    }
    for (const size of ['10', '15']) { await page.selectOption('#size', size); await idle(page); check(`크기 ${size}`, (await saved('size')).includes(`w:sz w:val="${size * 2}"`)); }
    const tall = async () => page.$$eval('#sheets li', (all) => all.length);
    await put(page, readFileSync(path.join(from, '긴보고서.md'), 'utf8'));
    await page.selectOption('#space', '200'); await idle(page);
    const loose = await tall();
    await page.selectOption('#space', '130'); await idle(page);
    check('줄 간격이 좁으면 쪽이 줄어듦', await tall() < loose, `${await tall()} / ${loose}`);
    for (const id of ['font', 'size', 'space']) { await page.selectOption(`#${id}`, ''); await idle(page); }
    await put(page, raw);
    await page.uncheck('#number'); await idle(page);
    await saved('number');
    check('쪽 번호 끄기', !sh('unzip', ['-Z1', path.join(dir, 'opt-number.docx')]).includes('footer'));
    await page.check('#number'); await idle(page);
    await page.check('#narrow'); await idle(page);
    check('좌우 여백 좁게', (await saved('narrow')).includes('w:left="1134"'));
    await page.uncheck('#narrow'); await idle(page);
    await page.uncheck('#chat'); await idle(page);
    check('인사말 두기', (await saved('chat')).includes('원하시면') );
    await page.check('#chat'); await idle(page);
    await page.click('#cut summary');
    await page.click('#back'); await idle(page);
    check('뺀 것 되살리기', (await saved('back')).includes('원하시면') && !await page.isVisible('#cut'));
    await page.check('#chat'); await idle(page); await page.check('#picture'); await idle(page);
    await page.uncheck('#link'); await idle(page);
    await page.uncheck('#picture'); await idle(page);
    check('그림 글자 두기', (await saved('picture')).includes('✅'));
    await page.check('#picture'); await idle(page);
    await page.fill('#title', '새로 지은 제목'); await page.waitForTimeout(800); await idle(page);
    check('제목 고치기', (await saved('title')).includes('새로 지은 제목'));
    await page.fill('#title', ''); await page.waitForTimeout(800); await idle(page);
    check('제목 비우기', !(await saved('title')).includes('새로 지은 제목'));
    await page.click('#fix');
    await page.fill('#ask textarea', '# 고친 글\n\n가나다'); await page.click('#askGo'); await idle(page);
    check('글 고치기', (await saved('fix')).includes('가나다'));
    await page.click('#other');
    await page.click('#again');
    check('방금 만든 문서로 돌아가기', await page.isVisible('#sheets canvas'));
    await page.evaluate(() => { window.printed = 0; window.print = () => { window.printed += 1; }; });
    await page.click('#print');
    await page.waitForTimeout(300);
    check('종이로 인쇄', await page.evaluate(() => window.printed === 1 && document.querySelectorAll('.hw-print svg').length > 0));
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await put(page, readFileSync(path.join(from, '여행.md'), 'utf8'));
    check('인사말에서 제목', await page.inputValue('#title') === '2박 3일 부산 여행 일정', await page.inputValue('#title'));
    await put(page, readFileSync(path.join(from, '연구.md'), 'utf8'));
    await page.check('#link'); await idle(page);
    const xml = await saved('link');
    check('주소도 적기', xml.includes('https://www.example.go.kr/ev?id=1') && !xml.includes('utm_source'));
    await page.uncheck('#link'); await idle(page);
    await put(page, '1. 협조 바랍니다.\n\n붙임 1. 점검표 1부.\n     2. 목록 1부. 끝.');
    await page.click('[data-look=notice]'); await idle(page);
    const ends = async () => unXml(await saved('end')).split('  끝.').length - 1;
    check("공문의 '끝.'은 하나", await ends() === 1);
    await page.uncheck('#end'); await idle(page);
    check("'끝.' 안 적기", await ends() === 0);
    await page.check('#end'); await idle(page);
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    check('고른 모양과 형식을 기억함', await page.getAttribute('[data-look=notice]', 'aria-pressed') === 'true' && await page.textContent('#save') === '워드로 저장');
    await page.click('#sample'); await idle(page);
    check('예시', await page.isVisible('#work'));
    await close();
  },

  async paste(browser) {
    const put = (page, data) => page.evaluate(async (all) => { await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(Object.entries(all).map(([type, text]) => [type, new Blob([text], { type })])))]); }, data);
    const tex = (code) => `<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">${code}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">깨진x</span></span>`;
    const html = `<h2>1. 제목</h2><p>글 <strong>굵게</strong> ${tex('x^2')} 끝</p><span class="katex-display">${tex('\\frac{a}{b}')}</span><ul><li>하나</li><li>둘<ul><li>아래</li></ul></li></ul><table><thead><tr><th>가</th><th>나</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><pre><button>코드 복사</button><code>a = 1\n  b = 2</code></pre>`;
    const cases = {
      '화면을 끌어서 복사': [{ 'text/plain': '1. 제목\n글 굵게 x2 끝\nab\n하나\n둘\n아래\n가\t나\n1\t2\na = 1\n  b = 2', 'text/html': html }, (now) => now.table === 1 && now.math === 2 && now.bold && now.text.includes('  b = 2') && !now.text.includes('코드 복사') && !now.text.includes('깨진')],
      '복사 단추': [{ 'text/plain': '# 제목\n\n**굵게** 글\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |' }, (now) => now.table === 1 && now.bold],
      '표시가 있으면 웹 글보다 먼저': [{ 'text/plain': '# 제목\n\n**굵게** 글', 'text/html': '<p># 제목</p><p>**굵게** 글</p>' }, (now) => now.bold && !now.text.includes('#')],
      '엑셀에서 복사한 표': [{ 'text/plain': '이름\t값\n가\t1\n나\t2' }, (now) => now.table === 1],
      '빈 칸과 줄을 바꾼 칸이 있는 표': [{ 'text/plain': '이름\t값\t비고\n가\t1\t\n나\t2\t"첫 줄\n둘째 줄"\n합계\t3' }, (now) => now.table === 1 && now.text.includes('합계') && !now.text.includes('"')],
      '메모장 글': [{ 'text/plain': '그냥 글\n둘째 줄', 'text/html': '<div>그냥 글</div><div>둘째 줄</div>' }, (now) => now.text.includes('둘째 줄') && !now.table],
    };
    for (const how of ['단추', '빈칸']) {
      for (const [name, [data, ok]] of Object.entries(cases)) {
        const { page, close } = await open(browser);
        await put(page, data);
        if (how === '단추') await page.click('#paste'); else { await page.click('#raw'); await page.keyboard.press('Control+V'); }
        await page.waitForSelector('#sheets canvas', { timeout: 60000 });
        await idle(page);
        const file = path.join(dir, 'paste.docx');
        await save(page, 'docx', file);
        const xml = sh('unzip', ['-p', file, 'word/document.xml']);
        const now = { table: xml.split('<w:tbl>').length - 1, math: xml.split('<m:oMath>').length - 1, bold: /<w:b\/>.*?굵게/.test(xml), text: unXml(xml) };
        check(`${how}: ${name}`, ok(now), JSON.stringify(now));
        await close();
      }
    }
    const { page, close } = await open(browser);
    await page.evaluate(() => navigator.clipboard.writeText(' '));
    await page.click('#paste');
    await page.waitForTimeout(300);
    check('복사한 것이 없으면 알림', await page.isVisible('#toast'));
    await page.context().clearPermissions();
    await page.evaluate(() => { navigator.clipboard.read = () => Promise.reject(new Error('막힘')); });
    await page.click('#paste');
    await page.waitForTimeout(100);
    check('못 읽는 브라우저는 빈칸으로', await page.evaluate(() => document.activeElement.id === 'raw') && /붙여넣기/.test(await page.textContent('#toast')));
    await close();
  },

  async phone(browser) {
    for (const [name, look] of [['갤럭시', devices['Galaxy S9+']], ['작은폰', { ...devices['Galaxy S5'], viewport: { width: 320, height: 568 } }], ['아이폰', { ...devices['iPhone 13'], defaultBrowserType: undefined }]]) {
      const { page, close } = await open(browser, look);
      const wide = async (where) => check(`${name} ${where}: 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), await page.evaluate(() => [...document.querySelectorAll('.pt *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((el) => el.id || el.className || el.tagName).join()));
      const small = async (where) => { const all = await page.$$eval('.pt button', (list) => list.filter((el) => el.checkVisibility() && (el.offsetHeight < 40 || el.scrollWidth > el.clientWidth + 1)).map((el) => el.textContent)); check(`${name} ${where}: 단추 크기`, !all.length, all.join()); };
      await wide('첫 화면'); await small('첫 화면');
      await page.tap('#sample'); await idle(page); await page.waitForTimeout(500);
      await wide('문서'); await small('문서');
      check(`${name}: 아래 단추가 한 줄`, await page.$$eval('#bar button', (all) => new Set(all.map((el) => el.offsetTop)).size === 1));
      await page.screenshot({ path: path.join(dir, `phone-${name}.png`) });
      await page.tap('.an-more summary'); await wide('펼친 설정');
      await page.tap('#big'); await page.waitForTimeout(300); await wide('크게 본 글'); check(`${name}: 크게 보기`, await page.$eval('#read p', (el) => el.checkVisibility() && el.getBoundingClientRect().right <= innerWidth + 1 && el.getBoundingClientRect().top < innerHeight)); await page.screenshot({ path: path.join(dir, `read-${name}.png`) }); await page.tap('#big');
      await page.tap('#forms'); await page.waitForTimeout(200); await wide('형식 고르기'); await small('형식 고르기'); await page.tap('#askCancel');
      await page.tap('#save'); await page.waitForSelector('#done[open]'); await page.waitForTimeout(200); await wide('저장 창'); await small('저장 창');
      await close();
    }
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, part] of Object.entries(PARTS)) if (!only || only === name) await part(browser);
  await browser.close();
  console.log(bad ? `나쁨 ${bad}가지` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
