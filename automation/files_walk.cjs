// 파일 이름·사진 정리 도구를 실제 브라우저로 끝까지 눌러 봄: LC_ALL=C.UTF-8 node automation/files_walk.cjs <주소> [둘 폴더] [pc|phone|all]
// pc: 폴더에서 바로 바꾸기·되돌리기 (고르는 창은 못 누르니 브라우저 안의 비공개 폴더를 대신 건네줌). phone: 사본(ZIP)·압축 파일·엑셀. all: 일 × 설정 × 드문 이름을 폴더에서 바꾸고 되돌려 처음과 견줌
// 하나라도 이상하면 '나쁨'과 종료코드 1
const { execFileSync } = require('node:child_process');
const { download } = require('./download.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const [url, dir = path.join(os.tmpdir(), 'files-walk'), only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };
const flat = (x) => JSON.stringify(Array.isArray(x) ? x : Object.entries(x).sort());
const same = (a, b) => flat(a) === flat(b);
const py = (code, ...args) => JSON.parse(execFileSync('python3', ['-I', '-c', code, ...args], { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).toString());
/** 압축 파일 속 { 이름: 내용 } */
const unzip = (file) => py("import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({i.filename:z.read(i).decode('utf-8','replace') for i in z.infolist()}))", file);

async function open(browser, option, errors) {
  const page = await (await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...option })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const closed = (page) => page.waitForFunction(() => !document.querySelector('dialog[open]'));
async function take(page, button = '#go') {
  const file = await download(page, () => page.click(button), 30000);
  const to = at(file.suggestedFilename());
  await file.saveAs(to);
  await page.keyboard.press('Escape');
  await closed(page);
  return to;
}

/* ---------- 시험용 폴더 ---------- */
/** files: { '안/a.jpg': 내용 } */
const fill = (page, files) => page.evaluate(async (list) => {
  const root = await navigator.storage.getDirectory();
  for await (const h of root.values()) await root.removeEntry(h.name, { recursive: true });
  const folder = await root.getDirectoryHandle('사진', { create: true });
  for (const [name, text] of Object.entries(list)) {
    const steps = name.split('/');
    let to = folder;
    for (const step of steps.slice(0, -1)) to = await to.getDirectoryHandle(step, { create: true });
    const out = await (await to.getFileHandle(steps.at(-1), { create: true })).createWritable();
    await out.write(text);
    await out.close();
  }
  window.showDirectoryPicker = async () => folder;
}, files);
/** 지금 폴더에 있는 것 { 길: 내용 }. 빈 폴더는 '길/' */
const now = (page) => page.evaluate(async () => {
  const out = [];
  const go = async (folder, up) => { for await (const h of folder.values()) { if (h.kind === 'file') out.push([up + h.name, await (await h.getFile()).text()]); else { const n = out.length; await go(h, `${up}${h.name}/`); if (out.length === n) out.push([`${up}${h.name}/`, '']); } } };
  await go(await (await navigator.storage.getDirectory()).getDirectoryHandle('사진'), '');
  return Object.fromEntries(out.sort(([a], [b]) => (a < b ? -1 : 1)));
});
async function pick(page, job) {
  if (await page.isVisible('#home')) await page.click('#home');
  await page.click(`[data-job=${job}]`);
  await page.click('#pickFolder');
  await page.waitForSelector('#work:not([hidden])');
  await closed(page);
}
const doIt = async (page) => { await page.click('#go'); await page.waitForSelector('#finish:not([hidden])'); await closed(page); };
const undone = async (page, button) => { await page.click(button); await page.waitForFunction(() => document.getElementById('finishTitle').textContent === '되돌렸어요'); await closed(page); };
const undo = (page) => undone(page, '#back');

async function pc(browser) {
  const errors = [];
  const page = await open(browser, { viewport: { width: 1280, height: 860 } }, errors);
  const files = { 'a.jpg': 'A', 'b.jpg': 'BB', 'c.jpg': 'CCC', '안/d.jpg': 'D', '메모.txt': 'M', '20260101_010101.jpg': 'E', 'KakaoTalk_20251203_111111.jpg': 'F', 'Thumbs.db': 'T' };
  await page.screenshot({ path: at('pc-1.png') });
  await fill(page, files);
  const first = await now(page);

  await pick(page, 'dates');
  await page.screenshot({ path: at('pc-dates.png') });
  check('사진만 셈', (await page.innerText('#sum')).includes('5개를 폴더 3개로'), await page.innerText('#sum'));
  await doIt(page);
  const sorted = await now(page);
  check('날짜 폴더로', sorted['2026년 01월/20260101_010101.jpg'] === 'E' && sorted['2025년 12월/KakaoTalk_20251203_111111.jpg'] === 'F' && sorted['날짜 모름/a.jpg'] === 'A' && sorted['안/d.jpg'] === 'D' && sorted['메모.txt'] === 'M', JSON.stringify(sorted));
  check('끝난 화면에 폴더마다 몇 개인지', (await page.innerText('#finishTable')).includes('2025년 12월') && (await page.innerText('#finishSay')).includes('5개를 옮겼어요'), await page.innerText('#finish'));
  await page.screenshot({ path: at('pc-done.png') });
  await undone(page, '#undo');
  check('바로 되돌리기 (만든 폴더도 치움)', same(await now(page), first), JSON.stringify(await now(page)));

  await pick(page, 'list');
  await page.fill('#options textarea', 'a.jpg\tb\nb.jpg\ta\nc.jpg\tC\n메모\t메모장\n없는것.jpg\t가');
  check('없는 이름을 알림', (await page.innerText('#notes')).includes('없는것.jpg') && (await page.innerText('#notes')).includes('그대로 둬요: '));
  await doIt(page);
  const swapped = await now(page);
  check('서로 맞바꾸고 대소문자만 바꾸기', swapped['b.jpg'] === 'A' && swapped['a.jpg'] === 'BB' && swapped['C.jpg'] === 'CCC' && swapped['메모장.txt'] === 'M', JSON.stringify(swapped));
  check('하나도 덮어쓰지 않음', Object.keys(swapped).length === Object.keys(first).length);
  await page.reload();
  await page.waitForSelector('#back:not([hidden])');
  await undo(page);
  check('나갔다 와서 되돌리기', same(await now(page), first), JSON.stringify(await now(page)));

  await fill(page, { 'a.jpg': 'A', 'b.jpg': 'BB', 'c.jpg': 'CCC', 'd.jpg': 'DDDD' });
  const four = await now(page);
  await pick(page, 'list');
  await page.fill('#options textarea', 'a.jpg\tb\nb.jpg\tc\nc.jpg\ta\nd.jpg\tz');
  for (const stop of [1, 2, 4, 5]) {
    if (stop > 1) { await pick(page, 'list'); await page.fill('#options textarea', 'a.jpg\tb\nb.jpg\tc\nc.jpg\ta\nd.jpg\tz'); }
    await page.evaluate((most) => { const { move } = FileSystemFileHandle.prototype; let n = 0; FileSystemFileHandle.prototype.move = function one(...to) { n += 1; return n > most ? new Promise(() => {}) : move.apply(this, to); }; }, stop);
    await page.click('#go');
    await page.waitForTimeout(500);
    await page.reload();
    await page.waitForSelector('#back:not([hidden])');
    await undo(page);
    check(`${stop}번 옮기고 꺼져도 되돌림`, same(await now(page), four), JSON.stringify(await now(page)));
    await page.evaluate(async () => { const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('사진'); window.showDirectoryPicker = async () => folder; });
  }
  // 줄줄이 밀려나는 이름 (a→b, b→c, c→d): 앞의 것이 뒤의 것을 덮어쓰던 일 (12/30 조합 시험에서 찾음)
  const chain = { 'a.jpg': 'A', 'b.jpg': 'BB', 'c.jpg': 'CCC', '안/x.jpg': 'X' };
  for (const [name, text, want] of [['차례로', 'a.jpg\tb\nb.jpg\tc\nc.jpg\td', { 'b.jpg': 'A', 'c.jpg': 'BB', 'd.jpg': 'CCC', '안/x.jpg': 'X' }], ['거꾸로', 'c.jpg\tb\nb.jpg\ta\na.jpg\tz', { 'b.jpg': 'CCC', 'a.jpg': 'BB', 'z.jpg': 'A', '안/x.jpg': 'X' }]]) {
    await fill(page, chain);
    await pick(page, 'list');
    await page.fill('#options textarea', text);
    await doIt(page);
    check(`밀려나는 이름 ${name}`, same(await now(page), want), JSON.stringify(await now(page)));
    await undone(page, '#undo');
    check(`밀려나는 이름 ${name} 되돌림`, same(await now(page), chain), JSON.stringify(await now(page)));
  }
  // 미리 본 뒤 그 이름의 파일이 새로 생기거나, 비켜 둔 파일이 못 가는 경우
  await fill(page, chain);
  await pick(page, 'list');
  await page.fill('#options textarea', 'a.jpg\tb\nb.jpg\tc\nc.jpg\tnew');
  await page.evaluate(async () => { const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('사진'); const out = await (await folder.getFileHandle('new.jpg', { create: true })).createWritable(); await out.write('남의 것'); await out.close(); });
  await doIt(page);
  const kept = await now(page);
  check('그새 생긴 파일을 덮어쓰지 않음', same(Object.values(kept).sort(), ['A', 'BB', 'CCC', 'X', '남의 것'].sort()) && kept['new.jpg'] === '남의 것' && !Object.keys(kept).some((f) => f.includes('~')), JSON.stringify(kept));
  check('못 바꾼 것을 알림', (await page.innerText('#finishSay')).includes('같은 이름이 이미 있어요'), await page.innerText('#finishSay'));
  check('pc 화면 오류 없음', !errors.length, errors.join(' / '));
}

async function phone(browser) {
  const errors = [];
  const page = await open(browser, devices['Galaxy S9+'], errors);
  const put = (name, text) => { fs.writeFileSync(at(name), text); return at(name); };
  const list = [put('20260101_010101.jpg', '같은 내용'), put('복사본.jpg', '같은 내용'), put('IMG_2.jpg', '다름'), put('메모.txt', '메모')];
  const start = async (job, files = list) => { await page.click(`[data-job=${job}]`); check(`${job} 휴대폰에는 폴더 고르기가 없음`, await page.isHidden('#pickFolder')); await page.setInputFiles('#files', files); if (job !== 'mend' || files === list) await page.waitForSelector('#work:not([hidden])'); await closed(page).catch(() => {}); };
  await page.screenshot({ path: at('phone-1.png') });
  await start('dates');
  await page.click('text=똑같은 파일은 따로 모으기');
  await closed(page);
  await page.screenshot({ path: at('phone-dates.png'), fullPage: true });
  check('날짜별 묶음', same(unzip(await take(page)), { '2026년 01월/20260101_010101.jpg': '같은 내용', '똑같은 파일/복사본.jpg': '같은 내용', '날짜 모름/IMG_2.jpg': '다름' }));
  await page.click('#reset');
  await start('rename');
  await page.fill('#options input[type=text] >> nth=0', '여행 사진');
  await page.click('.fr-new >> nth=0');
  await page.keyboard.type('손으로 고침');
  await page.keyboard.press('Enter');
  await page.screenshot({ path: at('phone-rename.png'), fullPage: true });
  const renamed = Object.keys(unzip(await take(page)));
  check('번호와 손으로 고친 이름', renamed.length === 4 && renamed[0].startsWith('손으로 고침') && renamed.slice(1).every((f, i) => f.startsWith(`여행 사진_0${i + 2}`)), renamed.join(' '));
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  check('옆으로 안 넘침', width[0] <= width[1], width.join('/'));
  await page.click('#reset');
  await start('table');
  const table = py("import zipfile,sys,json,re;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps(re.findall('<t[^>]*>([^<]*)',z.read('xl/worksheets/sheet1.xml').decode())))", await take(page));
  check('파일 목록 엑셀', list.every((f) => table.includes(path.basename(f))) && table.includes('2026-01-01'), table.join(' '));
  await page.click('#reset');
  fs.writeFileSync(at('맥.zip'), Buffer.from(execFileSync('python3', ['-I', '-c', "import zipfile,sys,io,unicodedata;b=io.BytesIO();z=zipfile.ZipFile(b,'w');z.writestr(unicodedata.normalize('NFD','견적서 최종.txt'),'가');z.writestr('__MACOSX/._x','x');z.close();sys.stdout.buffer.write(b.getvalue())"])));
  await page.click('[data-job=mend]');
  await page.setInputFiles('#files', at('맥.zip'));
  await page.waitForSelector('#done[open]');
  check('압축 파일 속 이름', same(unzip(await take(page, '#doneSave')), { '견적서 최종.txt': '가' }));
  check('phone 화면 오류 없음', !errors.length, errors.join(' / '));
}

/** 일마다 모든 설정 × 드문 이름: 바꾼 뒤 파일 수와 내용이 그대로이고, 되돌리면 처음과 같은지 */
async function all(browser) {
  const errors = [];
  const page = await open(browser, { viewport: { width: 1280, height: 860 } }, errors);
  const odd = ['a.jpg', 'b (1).jpg', 'b - 복사본.jpg', 'b.jpg', '회의 1.hwp', '회의 10.hwp', '회의 2.hwp', '한글.txt'.normalize('NFD'), '[공지] (1).pdf', '.env', '확장자 없음', '1.2차 견적', '사진.tar.gz', `${'가'.repeat(70)}.png`, '👨‍👩‍👧 가족.png', '20260101_010101.jpg', 'IMG_1.HEIC', 'IMG_1.MOV', '1.jpg', '2.jpg', '10.jpg', '$&.txt', '¿¬¶ôÃ³.xlsx', '안/a.jpg', '안/쪽/20250303_030303.mp4', '2026년 01월/a.jpg'];
  await fill(page, Object.fromEntries(odd.map((name, i) => [name, i % 5 ? `내용 ${i}` : '같은 내용'])));
  const first = await now(page);
  const contents = (files) => Object.values(files).filter(Boolean).sort();
  const pickOption = (nth, value) => page.selectOption(`#options select >> nth=${nth}`, value);
  const values = (nth) => page.$$eval('#options select', (list, n) => [...(list[n]?.options ?? [])].map((o) => o.value), nth);
  const cases = [];
  await pick(page, 'dates');
  const [folders, shapes] = [await values(0), await values(1)];
  for (const folder of folders) for (const shape of shapes) for (const ticks of [[], [0], [1], [2], [0, 1, 2]]) cases.push({ job: 'dates', name: `${folder} ${shape} ${ticks}`, set: async () => { await pickOption(0, folder); await pickOption(1, shape); for (const n of ticks) { await page.locator('#options input[type=checkbox]').nth(n).check(); await closed(page); } } });
  await page.click('#reset');
  await pick(page, 'rename');
  for (const kind of await values(0)) {
    await pickOption(0, kind);
    const more = (await page.$$('#options .fr-step select')).length;
    let sets = [[]];
    for (let n = 1; n < more; n += 1) { const list = await values(n); sets = sets.flatMap((s) => list.map((v) => [...s, v])); }
    for (const set of sets) for (const word of kind === 'number' || kind === 'swap' || kind === 'add' ? ['여행', 'b', '1', '..'] : ['']) for (const deep of [false, true]) cases.push({ job: 'rename', name: `${kind} ${set} ${word} ${deep}`, set: async () => { await pickOption(0, kind); for (const [n, v] of set.entries()) await pickOption(n + 1, v); if (word) await page.locator('#options input[type=text]').first().fill(word); if (deep) await page.locator('#options input[type=checkbox]').last().check(); } });
  }
  await page.click('#reset');
  for (const text of ['a.jpg\tb\nb.jpg\ta', '1\t2\n2\t10\n10\t1', '가\n나\n다\n라\n마']) for (const deep of [false, true]) cases.push({ job: 'list', name: `${JSON.stringify(text)} ${deep}`, set: async () => { await page.fill('#options textarea', text); if (deep) await page.locator('#options input[type=checkbox]').last().check(); } });
  for (const deep of [false, true]) cases.push({ job: 'mend', name: `${deep}`, set: async () => { if (deep) await page.locator('#options input[type=checkbox]').last().check(); } });
  let done = 0;
  for (const { job, name, set } of cases) {
    try {
      await pick(page, job);
      await set();
      if (await page.isDisabled('#go')) { await page.click('#reset'); continue; }
      const count = Number(/(\d+)개의 이름|(\d+)개를/.exec(await page.innerText('#sum'))?.slice(1).find(Boolean) ?? 0);
      await doIt(page);
      const after = await now(page);
      const say = await page.innerText('#finishSay');
      const ok = same(contents(after), contents(first)) && !same(after, first) && !say.includes('못 바꾼') && !Object.keys(after).some((f) => f.includes('~바꾸는'));
      if (!ok) check(`${job} ${name}`, false, `${count} ${say} ${JSON.stringify(after)}`);
      await undone(page, '#undo');
      const back = await now(page);
      if (!same(back, first)) { check(`${job} ${name} 되돌리기`, false, JSON.stringify(back)); return; }
      done += 1;
    } catch (e) { check(`${job} ${name}`, false, e.message.slice(0, 300)); return; }
  }
  check(`일과 설정 ${cases.length}가지 가운데 바뀐 ${done}가지 모두 바꾸고 되돌림`, !bad && done > 100);
  check('all 화면 오류 없음', !errors.length, errors.join(' / '));
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const [name, run] of Object.entries({ pc, phone, all })) if (!only || only === name) await run(browser);
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
