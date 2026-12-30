// 명단으로 문서 여러 장 만드는 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/merge_walk.cjs <주소> <한글 문서 폴더> <결과 폴더> [forms|files|own|same|screen 가운데 하나만]
// forms: 서식 5 × 명단 6 × 저장 5, files: 문서마다 이름 자리를 눌러 정하고 HWP·HWPX·PDF, own: 자리를 스스로 찾는 문서들, same: 모두 똑같이 바꿀 글자, screen: 휴대폰과 막히는 상황
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : String(more).slice(0, 500)); };
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1e8 });
const BASE = '/wp-content/themes/first-lab/tools';
const flat = (text) => text.replace(/\s/g, '');

async function open(browser, look = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
const idle = async (page) => { await page.waitForTimeout(500); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 240000 }); };
const paste = async (page, rows) => { await page.evaluate((text) => navigator.clipboard.writeText(text), rows.map((row) => row.map((cell) => (/["\n\t]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join('\t')).join('\n')); await page.click('#pasteList'); if (rows[0].length < 2 && rows.length < 2) { await page.fill('#ask textarea', rows[0][0]); await page.click('#askGo'); } await idle(page); };
const WAYS = ['hwp', 'hwpx', 'pdf', 'each-hwp', 'each-pdf'];
async function save(page, way, to) {
  const got = page.waitForEvent('download', { timeout: 240000 });
  if (way === 'hwp') await page.click('#save');
  else if (way === 'pdf') await page.click('#savePdf');
  else { await page.click('#ways'); await page.check(`#ask input[value=${way}]`); await page.click('#askGo'); }
  const file = await got;
  await file.saveAs(to);
  await page.waitForSelector('#done.is-saved[open]');
  await page.click('#doneClose');
  return file.suggestedFilename();
}
/** 저장한 파일 → 쪽마다 글 */
const readHwp = (page, file) => page.evaluate(async ([data, base]) => {
  const { openHwp } = await import(`${base}/hwp/js/engine.js`);
  const doc = await openHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  const out = Array.from({ length: doc.pageCount() }, (_, i) => JSON.parse(doc.getPageTextLayout(i)).runs.map((run) => run.text).join(''));
  doc.free();
  return out;
}, [readFileSync(file).toString('base64'), BASE]);
const readPdf = (file) => sh('pdftotext', ['-layout', file, '-']).split('\f').slice(0, -1);
const pagesOf = (page, file) => (/pdf$/.test(file) ? readPdf(file) : readHwp(page, file));
const unzipTo = (file) => { const to = `${file}-풀기`; sh('7z', ['x', '-y', `-o${to}`, file]); return readdirSync(to).sort().map((name) => path.join(to, name)); };
const LEFT = /\{\{|\}\}|[\ue0a0-\ue0db]/;
const plain = (text) => text.replace(/[\u{10000}-\u{10ffff}\ufffd]/gu, ''); // pdftotext 가 그림 글자를 깨뜨림
const many = (n) => Array.from({ length: n }, (_, i) => [`${'김이박최정강조윤장임'[i % 10]}${'민서지하도수예준은우'[(i * 3) % 10]}${'가나다라마바사아자차'[Math.floor(i / 10) % 10]}`, `소속${i + 1}`]);

/** 저장한 것이 사람마다 한 장씩, 그 사람 것으로 채워졌는지 */
async function verify(page, label, file, way, people, per, sheetPages) {
  const files = way.startsWith('each-') && people.length > 1 ? unzipTo(file) : [file];
  if (way.startsWith('each-')) {
    check(`${label}: 사람 수만큼 파일`, files.length === people.length, files.map((one) => path.basename(one)).join());
    const texts = [];
    for (const one of files.slice(0, 12)) texts.push(flat((await pagesOf(page, one)).join('')));
    for (const [name] of people.slice(0, 5)) check(`${label}: ${name} 파일`, texts.length < files.length || texts.some((text) => text.includes(flat(name))), texts[0]);
    check(`${label}: 남은 자리 없음`, !texts.some((text) => LEFT.test(text)), texts.find((text) => LEFT.test(text)));
    return;
  }
  const pages = (await pagesOf(page, file)).map(flat);
  check(`${label}: 장수`, pages.length === Math.ceil(people.length / per) * sheetPages, `${pages.length}쪽, 사람 ${people.length}, 한 장에 ${per}`);
  const lost = people.filter((row, i) => { const at = Math.floor(i / per) * sheetPages; const own = pages.slice(at, at + sheetPages).join(''); return row.some((cell) => cell && !plain(own).includes(plain(flat(cell)))); });
  check(`${label}: 제 장에 제 값`, !lost.length, `${lost[0]} / ${pages[0]}`);
  check(`${label}: 남은 자리 없음`, !pages.some((text) => LEFT.test(text)), pages.find((text) => LEFT.test(text)));
}

const FORMS = [['상장', ['이름', '소속', '상 이름'], 1], ['수료증', ['이름', '생년월일', '과정'], 1], ['이름표', ['이름', '소속'], 8], ['주소 라벨', ['이름', '우편번호', '주소'], 14], ['회비 안내문', ['이름', '금액'], 1]];
const LISTS = {
  한명: [['김민수', '하나', '가']],
  보통: [['김민수', '하나', '가'], ['이서연', '둘', '나'], ['박지훈', '셋', '다']],
  이상한글: [['남궁민수', 'A&B <상사>', '"최"우수\'상'], ['John Smith', '한국📌팀', '50% \\ 할인'], ['김민수', '', '']],
  같은이름: [['김민수', '1반', '가'], ['김민수', '2반', '나']],
  열다섯: many(15).map((row) => [...row, '값']),
  백명: many(100).map((row) => [...row, '값']),
};
async function forms(browser) {
  const { page, close } = await open(browser);
  for (const [form, cols, per] of FORMS) for (const [list, body] of Object.entries(LISTS)) {
    if (!await page.isVisible('#start')) await page.click('#other');
    await page.locator('#forms button', { hasText: new RegExp(`^${form}$`) }).click();
    await idle(page);
    const people = body.map((row) => row.slice(0, cols.length));
    await paste(page, [cols, ...people]);
    check(`${form}/${list}: 사람 수`, await page.textContent('#listCount') === `${people.length}명`, await page.textContent('#listCount'));
    check(`${form}/${list}: 자리가 다 정해짐`, await page.locator('#places .is-open').count() === 0);
    for (const way of WAYS) {
      if (way.startsWith('each-') && people.length > 20) continue; // 오래 걸리는 것은 files 에서 한 번
      const file = path.join(dir, `${form}-${list}-${way}${way.startsWith('each-') ? '.zip' : `.${way}`}`);
      const real = await save(page, way, file);
      let own = file;
      if (way.startsWith('each-') && people.length === 1) { own = file.replace(/\.zip$/, `.${way.slice(5)}`); writeFileSync(own, readFileSync(file)); }
      check(`${form}/${list}/${way}: 파일 이름`, real.startsWith(form.replace(/ /g, '_')) && !/\s/.test(real), real);
      await verify(page, `${form}/${list}/${way}`, own, way, people, per, 1);
    }
  }
  await close();
}

/** 실제 문서: 종이의 글자 하나를 눌러 이름 자리로 정하고 저장 */
async function files(browser) {
  const { page, close } = await open(browser);
  page.setDefaultTimeout(60000);
  const people = [['가나다라'], ['마바사아'], ['자차카타']];
  for (const name of readdirSync(from).filter((one) => /\.hwpx?$/i.test(one)).sort()) {
    if (!await page.isVisible('#start')) await page.click('#other');
    await page.setInputFiles('#file', path.join(from, name));
    await idle(page);
    if (await page.isHidden('#work')) { check(`${name}: 열림`, false, await page.textContent('#toast')); continue; }
    const before = await readHwp(page, path.join(from, name));
    await paste(page, [['이름', '비고'], ...people.map(([one]) => [one, ''])]);
    while (await page.locator('#places button').count()) await page.locator('#places button').first().click(); // 저절로 찾은 자리는 빼고
    await page.click('#pickPlace');
    const spot = await page.evaluate(async ([data, base]) => { // 첫 쪽에서 두 글자 이상인 한글 낱말 하나
      const { openHwp } = await import(`${base}/hwp/js/engine.js`);
      const doc = await openHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
      const { width, height } = JSON.parse(doc.getPageInfo(0));
      const all = JSON.parse(doc.getPageTextLayout(0)).runs;
      const run = all.find((one) => /^[가-힣]{2,}/.test(one.text) && one.w > 12);
      doc.free();
      return run && { x: (run.x + run.charX[1] * 0.5) / width, y: (run.y + run.h / 2) / height };
    }, [readFileSync(path.join(from, name)).toString('base64'), BASE]);
    if (!spot) { check(`${name}: 누를 글자`, false); continue; }
    const sheet = page.locator('#sheets li').first();
    await sheet.scrollIntoViewIfNeeded();
    const box = await sheet.boundingBox();
    await sheet.click({ position: { x: spot.x * box.width, y: spot.y * box.height } });
    if (!await page.isVisible('#ask')) { check(`${name}: 글자를 누르면 물어봄`, false, await page.textContent('#toast')); continue; }
    const word = await page.inputValue('#ask input[type=text]').catch(() => '');
    await page.selectOption('#ask select', '이름');
    if (await page.isVisible('#ask input[value=all]')) await page.check('#ask input[value=all]');
    await page.click('#askGo');
    await page.click('#pickDone');
    await idle(page);
    const times = before.join('').split(word).length - 1;
    for (const way of ['hwp', 'hwpx', 'pdf']) {
      const file = path.join(dir, `${name.replace(/\W?hwpx?$/, '')}-${way}.${way}`);
      const began = Date.now();
      await save(page, way, file);
      const pages = way === 'pdf' ? readPdf(file) : await readHwp(page, file);
      check(`${name}/${way}: ${before.length}쪽 × 3명 ('${word}' ${times}곳, ${Date.now() - began}ms)`, pages.length === before.length * 3, `${pages.length}쪽`);
      if (way === 'pdf') continue;
      const whole = pages.map(flat).join('');
      const wrong = people.filter(([who]) => whole.split(who).length - 1 < Math.max(1, times));
      check(`${name}/${way}: 사람마다 채움`, word && !wrong.length && !/[\ue0a0-\ue0db]/.test(whole), `${wrong} ${whole.slice(0, 200)}`);
      const rest = (text) => flat(text).replaceAll(flat(word), '').replace(/가나다라|마바사아|자차카타/g, '').replace(/[\d-]/g, '');
      const [a, b] = [rest(before.join('')), rest(pages.slice(0, before.length).join(''))];
      const at = [...a].findIndex((c, i) => c !== b[i]);
      check(`${name}/${way}: 나머지 글은 그대로`, a === b, `${at}: ${a.slice(at - 10, at + 30)} | ${b.slice(at - 10, at + 30)}`);
    }
  }
  /* 많은 사람: 100명 한 사람씩, 1000명 한 파일 */
  await page.click('#other');
  await page.locator('#forms button', { hasText: /^상장$/ }).click();
  await idle(page);
  for (const [n, way] of [[100, 'each-hwp'], [100, 'each-pdf'], [1000, 'hwp'], [300, 'pdf']]) {
    const people2 = many(n).map(([a, b], i) => [`${a}${i}`, b, '값']);
    await paste(page, [['이름', '소속', '상 이름'], ...people2]);
    const file = path.join(dir, `많이-${n}-${way}${way.startsWith('each-') ? '.zip' : `.${way}`}`);
    const began = Date.now();
    await save(page, way, file);
    console.log(`     ${n}명 ${way} ${((Date.now() - began) / 1000).toFixed(1)}초`);
    await verify(page, `많이/${n}/${way}`, file, way, people2, 1, 1);
  }
  await close();
}

/** 문단들과 표로 한글 문서를 만듦 */
const makeDoc = (page, lines, table) => page.evaluate(async ([text, grid, base]) => {
  const { blankHwp, newHwpFile } = await import(`${base}/hwp/js/engine.js`);
  const doc = await blankHwp(text.join(''));
  text.forEach((line, i) => { if (i) doc.insertParagraph(0, i); if (line) doc.insertText(0, i, 0, line); });
  if (grid) {
    doc.insertParagraph(0, text.length);
    const { paraIdx, controlIdx } = JSON.parse(doc.createTableEx(JSON.stringify({ sectionIdx: 0, paraIdx: text.length, charOffset: 0, rowCount: grid.length, colCount: grid[0].length, treatAsChar: true })));
    grid.flat().forEach((cell, i) => cell && doc.insertTextInCell(0, paraIdx, controlIdx, i, 0, 0, cell));
  }
  const bytes = await newHwpFile(doc, 'hwp');
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}, [lines, table ?? null, BASE]);
const LIST = [['성명', '상 이름', '금액', '생년월일'], ['김민수', '금상', '50000', '2001-03-05'], ['이서연', '은상', '1200000', '1999-11-20']];
const OWN = [
  ['중괄호', ['{{이름}} 님은 {{금액}}원, {{상이름}}'], null, 3, ['김민수님은50,000원,금상', '이서연님은1,200,000원,은상']],
  ['작년 것', ['상장', '이름 이서연', '위 이서연은 은상을 받음'], null, 2, ['상장이름김민수위김민수는금상을받음', '상장이름이서연위이서연은은상을받음']],
  ['동그라미', ['위 ○○○을 칭찬합니다'], null, 1, ['위김민수를칭찬합니다', '위이서연을칭찬합니다']],
  ['홍길동', ['홍길동 귀하', '홍길동이 낼 돈'], null, 1, ['김민수귀하김민수가낼돈', '이서연귀하이서연이낼돈']],
  ['표의 빈칸', ['신청서'], [['성명', '', '생년월일', ''], ['금 액', '', '비고', '']], 3, ['신청서성명김민수생년월일2001년3월5일금액50,000비고', '신청서성명이서연생년월일1999년11월20일금액1,200,000비고']],
  ['쌍점 뒤', ['성명:', '금액 :        (원)'], null, 2, ['성명:김민수금액:50,000(원)', '성명:이서연금액:1,200,000(원)']],
  ['이름표 네 칸', [''], [['{{이름}}', '{{이름}}'], ['{{이름}}', '{{이름}}']], 1, ['김민수이서연']],
  ['지난번 것', ['제 3 호', '금상', '한보람', '퍼스트초등학교장'], null, 3, ['제1호금상김민수퍼스트초등학교장', '제2호은상이서연퍼스트초등학교장']],
  ['라벨 세 칸', [''], [['{{이름}} 귀하', '{{이름}} 귀하', '{{이름}} 귀하']], 1, ['김민수귀하이서연귀하']],
  ['자리 없음', ['아무 글도 없는 문서입니다'], null, 0, null],
];
async function own(browser) {
  const { page, close } = await open(browser);
  for (const [label, lines, table, places, want] of OWN) {
    const file = path.join(dir, `own-${label}.hwp`);
    writeFileSync(file, Buffer.from(await makeDoc(page, lines, table), 'base64'));
    if (!await page.isVisible('#start')) await page.click('#other');
    await page.setInputFiles('#file', file);
    await idle(page);
    await paste(page, LIST);
    const found = await page.locator('#places li').allInnerTexts();
    check(`${label}: 자리 ${places}곳`, found.length === places && await page.locator('#places .is-open').count() === 0, JSON.stringify(found));
    if (!want) { await page.click('#save'); check(`${label}: 저장을 막고 알림`, /자리/.test(await page.textContent('#toast'))); continue; }
    for (const way of ['hwp', 'hwpx']) {
      const to = path.join(dir, `own-${label}-만든.${way}`);
      await save(page, way, to);
      const pages = (await readHwp(page, to)).map(flat);
      check(`${label}/${way}: 채운 글`, JSON.stringify(pages) === JSON.stringify(want), JSON.stringify(pages));
    }
  }
  await close();
}

/** 모두 똑같이 바꿀 글자: 종이에서 날짜를 눌러 새로 적음 */
async function same(browser) {
  const { page, close } = await open(browser);
  const file = path.join(dir, 'own-날짜.hwp');
  writeFileSync(file, Buffer.from(await makeDoc(page, ['{{이름}} 님', '1월 25일까지 냅니다']), 'base64'));
  await page.setInputFiles('#file', file);
  await idle(page);
  await paste(page, LIST);
  const at = await page.evaluate(async ([data, base]) => {
    const { openHwp } = await import(`${base}/hwp/js/engine.js`);
    const doc = await openHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    const { width, height } = JSON.parse(doc.getPageInfo(0));
    const run = JSON.parse(doc.getPageTextLayout(0)).runs.find(({ text }) => text.includes('25'));
    const n = run.text.indexOf('25');
    doc.free();
    return [(run.x + (run.charX[n] + run.charX[n + 1]) / 2) / width, (run.y + run.h / 2) / height];
  }, [readFileSync(file).toString('base64'), BASE]);
  const box = await page.locator('#sheets li').first().boundingBox();
  await page.mouse.click(box.x + box.width * at[0], box.y + box.height * at[1]);
  check('날짜만 골라짐', await page.inputValue('#ask input[name=text]') === '25일', await page.inputValue('#ask input[name=text]'));
  check('직접 쓰기부터', await page.inputValue('#ask select') === '#same');
  await page.locator('#ask input[name=same]').fill('31일');
  await page.click('#askGo');
  check('종이에 새 글자', /31일/.test(await page.locator('#sheets').innerText()));
  await page.click('#pickDone');
  await idle(page);
  const to = path.join(dir, '날짜-만든.hwp');
  await save(page, 'hwp', to);
  const made = (await readHwp(page, to)).map(flat);
  check('날짜를 모두 바꿈', made.length === 2 && made.every((text) => /1월31일까지냅니다/.test(text)), JSON.stringify(made));
  await close();
}

/** 주소 라벨이 시중 용지(99.1×38.1mm 14칸)에 맞는 자리에 찍히는지, 자르는 선은 켤 때만 */
async function labels(browser) {
  const { page, close } = await open(browser);
  await page.locator('#forms button', { hasText: /^주소 라벨$/ }).click();
  await idle(page);
  const names = ['가하나', '가두리', '가세나', '가네모'];
  await paste(page, [['이름', '주소'], ...names.map((name) => [name, '서울특별시 중구 세종대로 110'])]);
  const inks = [];
  for (const on of [false, true]) {
    await page.setChecked('#cuts', on);
    await idle(page);
    const file = path.join(dir, `라벨-${on}.pdf`);
    await save(page, 'pdf', file);
    const spots = names.map((name) => { const [, x, y] = new RegExp(`xMin="([\\d.]+)" yMin="([\\d.]+)"[^>]*>${name}`).exec(sh('pdftotext', ['-bbox', file, '-'])).map(Number); return [x * 25.4 / 72, y * 25.4 / 72]; });
    const [[x0, y0], [x1, y1], [x2, y2]] = spots;
    const near = (a, b) => Math.abs(a - b) < 0.4;
    check(`라벨 ${on ? '선 있음' : '선 없음'}: 용지 간격`, near(x1 - x0, 101.6) && near(y1, y0) && near(x2, x0) && near(y2 - y0, 38.1) && x0 > 8 && x0 < 13 && y0 > 15.2 && y0 < 53, JSON.stringify(spots));
    sh('pdftoppm', ['-r', '50', '-gray', '-singlefile', file, file.replace('.pdf', '')]);
    inks.push(readFileSync(file.replace('.pdf', '.pgm')).filter((v) => v < 230).length);
  }
  check('자르는 선은 켤 때만', inks[1] - inks[0] > 300, inks.join());
  await close();
}

async function screen(browser) {
  for (const [label, look] of [['작은 폰', { ...devices['Galaxy S9+'] }], ['아이폰', { ...devices['iPhone 13'] }], ['PC', undefined]]) {
    const { page, close } = await open(browser, look);
    for (const [form] of FORMS) {
      if (!await page.isVisible('#start')) await page.click('#other');
      await page.locator('#forms button', { hasText: new RegExp(`^${form}$`) }).click();
      await idle(page);
      check(`${label}/${form}: 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const small = await page.evaluate(() => [...document.querySelectorAll('.pt button, .pt select, .pt input')].filter((el) => el.checkVisibility() && el.type !== 'checkbox' && el.getBoundingClientRect().height < 40).map((el) => el.textContent || el.value));
      check(`${label}/${form}: 자리마다 정해져 있음`, await page.locator('#places .is-open').count() === 0);
      check(`${label}/${form}: 작은 단추 없음`, !small.length, small.join());
      await page.click('#next', { timeout: 3000 }).catch(() => {});
      await idle(page);
    }
    await page.screenshot({ path: path.join(dir, `화면-${label}.png`) });
    await close();
  }
  await labels(browser);
  const { page, close } = await open(browser);
  await page.locator('#forms button', { hasText: /^상장$/ }).click();
  await idle(page);
  /* 칸 고치기, 줄 더하기·빼기, 열 더하기 */
  await page.fill('#list tbody tr:first-child input', '김새봄');
  await idle(page);
  check('칸을 고치면 미리 보기도', /김새봄/.test(await page.textContent('#who')), await page.textContent('#who'));
  await page.click('#addRow');
  await page.keyboard.type('추가된');
  await idle(page);
  check('줄을 더하면 사람이 늘어남', await page.textContent('#listCount') === '2명', await page.textContent('#listCount'));
  check('예시는 비워짐', await page.locator('#list tbody tr').nth(1).locator('input').first().inputValue() === '');
  await page.click('#next'); await idle(page);
  check('마지막 사람', /추가된 \(2\/2\)/.test(await page.textContent('#who')) && await page.isDisabled('#next'), await page.textContent('#who'));
  await page.locator('#list tbody tr').last().locator('button').click();
  await idle(page);
  check('줄을 빼면 앞 사람으로', /\(1\/1\)/.test(await page.textContent('#who')), await page.textContent('#who'));
  /* 열 이름을 바꿔도 자리가 따라감 */
  await page.fill('#list thead th:first-child input', '성명');
  await idle(page);
  check('열 이름을 바꿔도 자리가 이어짐', await page.locator('#places .is-open').count() === 0 && /김\s*새\s*봄/.test(await page.locator('#places').innerText()), await page.locator('#places').innerText());
  /* 다른 서식에 다녀와도 명단과 글이 남음, 직함은 소속 뒤에 */
  await page.fill('#places textarea', '새로 쓴 글');
  await page.click('#other');
  await page.locator('#forms button', { hasText: /^이름표$/ }).click();
  await idle(page);
  check('적어 둔 명단이 다음 서식으로', /김새봄/.test(await page.inputValue('#list tbody input')));
  await page.click('#other');
  await page.locator('#forms button', { hasText: /^상장$/ }).click();
  await idle(page);
  check('고쳐 쓴 글이 남음', await page.inputValue('#places textarea') === '새로 쓴 글', await page.inputValue('#places textarea'));
  await page.fill('#places textarea', '아주 긴 글을 적습니다. '.repeat(60));
  await idle(page);
  check('쪽이 늘면 알림', /2쪽|3쪽/.test(await page.textContent('#over')) && await page.isVisible('#over'));
  await page.click('#save');
  await page.waitForSelector('#done.is-saved[open]');
  check('저장 창에도 늘어난 사람', /늘어난/.test(await page.textContent('#doneInfo')), await page.textContent('#doneInfo'));
  await page.click('#doneClose');
  await page.fill('#places textarea', '짧은 글');
  await idle(page);
  /* 이름이 빈 사람은 저장 전에 물어봄 */
  await page.locator('#list tbody tr').nth(1).locator('input').nth(1).fill('3학년 1반');
  await idle(page);
  await page.click('#savePdf');
  check('이름이 빈 사람을 물어봄', /빈 사람이 1명/.test(await page.textContent('#askTitle')) && /2번째/.test(await page.textContent('#askHint')), await page.textContent('#ask'));
  await page.click('#askCancel');
  check('빈 칸이 어디인지', /2번째 성명/.test(await page.textContent('#placeSay')), await page.textContent('#placeSay'));
  /* 빈 명단 */
  for (let i = 0; i < 3; i += 1) await page.locator('#list tbody tr button').first().click();
  await idle(page);
  await page.click('#save');
  check('빈 명단은 저장을 막음', /명단/.test(await page.textContent('#toast')), await page.textContent('#toast'));
  /* 엑셀 파일, 잘못된 파일 */
  const csv = path.join(dir, '명단.csv');
  writeFileSync(csv, '\ufeff이름,소속,상 이름\n오하나,"1,2반",금상\n유두리,3반,은상\n');
  await page.setInputFiles('#listFile', csv);
  await idle(page);
  check('CSV 명단', await page.textContent('#listCount') === '2명' && /오하나/.test(await page.textContent('#who')), await page.textContent('#who'));
  await page.click('#other');
  const fake = path.join(dir, '가짜.hwp');
  writeFileSync(fake, '글자뿐인 파일');
  await page.setInputFiles('#file', fake);
  await idle(page);
  check('깨진 문서는 까닭을 알림', /[가-힣]/.test(await page.textContent('#toast')) && await page.isVisible('#start'), await page.textContent('#toast'));
  const docx = path.join(dir, '워드.docx');
  writeFileSync(docx, 'x');
  await page.setInputFiles('#file', docx);
  check('워드는 어떻게 할지 알림', /워드/.test(await page.textContent('#why')));
  await page.setInputFiles('#listFile', fake);
  check('명단 자리에 한글 문서', /한글 문서/.test(await page.textContent('#toast')), await page.textContent('#toast'));
  await close();
  const second = await open(browser);
  await second.page.setInputFiles('#file', csv);
  await idle(second.page);
  check('명단을 먼저 넣어도 됨', /2명/.test(await second.page.textContent('#why')), await second.page.textContent('#why'));
  await second.page.locator('#forms button', { hasText: /^상장$/ }).click();
  await idle(second.page);
  check('먼저 넣은 명단으로 채움', /오하나/.test(await second.page.textContent('#who')), await second.page.textContent('#who'));
  await second.close();
  return;
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries({ forms, files, own, same, screen })) if (!only || only === name) { console.log(`── ${name}`); await run(browser); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
