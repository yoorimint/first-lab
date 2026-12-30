// 문서 비교 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/diff_walk.cjs <주소> <둘 폴더> [pairs|view|save|table|odd|phone]
// 시험 파일은 처음 한 번 만듦 (automation/diff_files.py). pairs: 형식 × 형식, view: 볼 곳 × 비교 방법, save: 저장 종류 × 표 모양 × 문서(다시 읽어 글이 맞는지), table: 표의 줄, odd: 드문 파일
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { download } = require('./download.cjs');

const [url, dir, only] = process.argv.slice(2);
const TOOLS = path.join(__dirname, '../wordpress/themes/first-lab/tools');
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, more); return ok; };
const at = (name) => path.join(dir, name);
const read = (name) => fs.readFileSync(at(name), 'utf8');
const bare = (text) => text.normalize('NFC').replace(/\s/g, '');

/** 조가 120개인 규정과 군데군데 고친 것 */
function rules() {
  const old = ['사내 물품 관리 규정'];
  for (let i = 1; i <= 120; i += 1) old.push(`제${i}조(물품 ${i}) 직원은 물품 ${i}번을 쓴 뒤 ${i + 2}일 안에 제자리에 돌려놓고 관리 대장에 이름과 날짜를 적는다. 잃어버리면 부서장에게 바로 알린다.`, `① 관리 대장은 ${i}년 동안 보관한다.`);
  const now = old.flatMap((line, i) => (i === 21 ? [] : i === 41 ? [line, '② 대장을 잃어버리면 새로 만든다.'] : i % 30 === 0 && i ? [line.replace(/(\d+)년/, (_, n) => `${Number(n) + 1}년`)] : [line]));
  return { old, now };
}
/** 표가 든 규칙 (탭이 든 줄이 표의 줄) */
const LEAVE = ['경조사 휴가 규칙', '제1조(휴가) 휴가는 다음 표와 같다.', '구분\t일수\t급여', '본인 결혼\t5일\t유급', '배우자 출산\t10일\t유급', '부모 사망\t5일\t유급', '조부모 사망\t3일\t무급', '제2조(신청) 휴가를 쓰려면 사흘 전에 신청서를 낸다.', '제3조(시행) 이 규칙은 2026년 1월 1일부터 시행한다.'];
const LEAVE_NOW = LEAVE.flatMap((line) => (/^배우자/.test(line) ? ['배우자 출산\t20일\t유급'] : /^조부모/.test(line) ? [] : /^부모/.test(line) ? [line, '형제 결혼\t1일\t무급'] : [line.replace('사흘 전에 ', '').replace('2026년', '2027년')]));
async function prepare(page) {
  if (!fs.existsSync(at('계약_old.txt'))) {
    fs.mkdirSync(dir, { recursive: true });
    const { OLD, NOW } = await import(path.join(TOOLS, 'diff/js/sample.js'));
    const { old, now } = rules();
    for (const [name, text] of Object.entries({ 계약_old: OLD, 계약_new: NOW, 규정_old: old.join('\n'), 규정_new: now.join('\n'), 휴가_old: LEAVE.join('\n'), 휴가_new: LEAVE_NOW.join('\n') })) fs.writeFileSync(at(`${name}.txt`), text);
  }
  if (!fs.existsSync(at('확장자없음'))) execFileSync('python3', ['-I', path.join(__dirname, 'diff_files.py'), path.resolve(dir)]);
  for (const name of fs.readdirSync(dir).filter((one) => /_(old|new)\.txt$/.test(one))) {
    if (fs.existsSync(at(name.replace('.txt', '.hwpx')))) continue;
    const made = await page.evaluate(async (lines) => {
      const base = document.querySelector('script[src*="diff/js/app"]').src.replace(/diff\/js.*/, '');
      const { blankHwp } = await import(`${base}hwp/js/engine.js`);
      const doc = await blankHwp('');
      doc.beginBatch();
      let at = 0;
      for (let i = 0; i < lines.length;) {
        if (i) doc.insertParagraph(0, at);
        const rows = [];
        while (lines[i + rows.length]?.includes('\t')) rows.push(lines[i + rows.length].split('\t'));
        if (rows.length) {
          const { paraIdx } = JSON.parse(doc.createTableEx(JSON.stringify({ sectionIdx: 0, paraIdx: at, charOffset: 0, rowCount: rows.length, colCount: rows[0].length, treatAsChar: false })));
          rows.flat().forEach((text, k) => doc.insertTextInCell(0, paraIdx, 0, k, 0, 0, text));
          at = doc.getParagraphCount(0);
        } else { doc.insertText(0, at, 0, lines[i]); at += 1; }
        i += rows.length || 1;
      }
      doc.endBatch();
      return [doc.exportHwp(), doc.exportHwpx()].map((bytes) => { let out = ''; for (const b of bytes) out += String.fromCharCode(b); return btoa(out); });
    }, read(name).split('\n'));
    ['hwp', 'hwpx'].forEach((end, i) => fs.writeFileSync(at(name.replace('txt', end)), Buffer.from(made[i], 'base64')));
  }
}

/* ---------- 누르는 일 ---------- */
async function open(browser, option = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...rest } = option;
  const page = await (await browser.newContext({ ...rest, locale: 'ko-KR', acceptDownloads: true })).newPage();
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const text = (page, id) => page.locator(`#${id}`).innerText();
const home = async (page) => { if (await page.isVisible('#other')) await page.click('#other'); };
async function give(page, id, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`#${id}`)]);
  await chooser.setFiles([file].flat().map(at));
  await page.waitForFunction((side) => document.querySelector('#pwBox').open || (!document.querySelector('#busy').open && (document.querySelector(`#${side}`).classList.contains('is-in') || !document.querySelector('#why').hidden || !document.querySelector('#work').hidden)), id, { timeout: 120000 });
}
async function both(page, one, two) {
  await home(page);
  await give(page, 'old', one);
  if (two) await give(page, 'now', two);
}
const result = async (page) => (await page.isVisible('#work') ? text(page, 'sum') : `못 엶: ${await text(page, 'why')}`);
const rowsOf = (page) => page.$$eval('#list li:not(.is-same)', (list) => list.map((el) => el.textContent));
const shows = (page) => page.$$eval('#show button', (list) => list.map((b) => (b.hidden ? '' : b.textContent)).filter(Boolean).join(' | '));

const KINDS = ['txt', 'hwp', 'hwpx', 'docx', 'pdf', 'pptx'];
const PARTS = {
  async pairs(page) {
    for (const name of [...new Set(fs.readdirSync(dir).filter((one) => /_old\.txt$/.test(one)).map((one) => one.split('_')[0]))]) {
      const kinds = KINDS.filter((end) => fs.existsSync(at(`${name}_old.${end}`)));
      let right;
      for (const one of kinds) {
        for (const two of kinds) {
          await both(page, `${name}_new.${one}`, `${name}_new.${two}`);
          check(`${name} 같은 글 ${one}→${two}`, /똑같아요/.test(await result(page)), await result(page));
          await both(page, `${name}_old.${one}`, `${name}_new.${two}`);
          right ??= await result(page); // txt 끼리의 결과가 기준
          const [want, got] = [right, await result(page)].map((said) => said.match(/\d+/g).map(Number).reduce((a, b) => a + b));
          check(`${name} 고친 글 ${one}→${two}`, Math.abs(want - got) <= Math.max(0, want * 0.04), await result(page));
        }
      }
    }
  },
  async view(page) {
    await both(page, '계약_old.hwp', '계약_new.docx');
    const list = await rowsOf(page);
    check('조문 이름과 숫자', list.some((t) => /제2조\(기간\).*2026년.*2027년/.test(t)) && list.some((t) => /850,000원.*880,000원/.test(t)));
    check('옮긴 조', list.some((t) => /자리 옮김|번호만 바뀜/.test(t)), await shows(page));
    const total = list.length;
    await page.click('[data-show="number"]');
    const numbers = await rowsOf(page);
    check('숫자가 바뀐 곳만', numbers.length > 0 && numbers.length < total && numbers.every((t) => /\d/.test(t)), `${numbers.length}/${total}`);
    await page.click('[data-show="all"]');
    check('문서 전체', (await page.$$('#list li')).length > total && (await page.textContent('#list')).includes('사무실 청소 용역 계약서'));
    for (let i = 0; i < total + 1; i += 1) await page.click('#next');
    await page.waitForTimeout(300);
    check('다음 달라진 곳', await page.evaluate(() => { const r = document.querySelector('.is-now').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 80; }));
    await page.click('[data-show="diff"]');
    await page.click('#list li button');
    const offs = () => page.$$eval('#list li.is-off', (list) => list.length);
    check('저장에서 빼기', await offs() === 1 && /저장 안 할 곳 1/.test(await text(page, 'sum')), await text(page, 'sum'));
    await page.click('#toast button');
    check('빼기 되돌리기', await offs() === 0);
    await page.click('#list li button'); await page.click('#list li.is-off button');
    check('다시 넣기', await offs() === 0);
    await page.click('#list li button'); await page.click('#save'); await page.check('[name="form"][value="full"]'); await page.click('#askGo'); await page.waitForSelector('#done[open]');
    const whole = await page.inputValue('#doneText');
    check('고른 것만 반영한 글', whole.includes('2026년 12월 31일') && whole.includes('880,000원'), whole.slice(0, 120));
    await page.click('#doneClose'); await page.click('#list li.is-off button');
    await page.click('.df-how summary');
    await page.click('#renumbered');
    check('번호만 바뀐 곳 빼기', (await rowsOf(page)).length === total - 1);
    await page.click('#renumbered');
    await page.click('#swap');
    check('앞뒤 바꾸기', (await rowsOf(page)).some((t) => /2027년.*2026년/.test(t)) && (await text(page, 'oldName')) === '계약_new' && /앞뒤가 바뀐 것 같아요/.test(await text(page, 'warn')));
    // 비교 방법 여덟 가지
    fs.writeFileSync(at('부호_old.txt'), 'Alpha 계약을 맺는다.\n대금은 "매월" 낸다.\n끝 에 적는다.');
    fs.writeFileSync(at('부호_new.txt'), 'ALPHA 계약을 맺는다.\n대금은 매월, 낸다.\n끝에 적는다.');
    for (const spaces of [false, true]) for (const marks of [false, true]) for (const cases of [false, true]) {
      await both(page, '부호_old.txt', '부호_new.txt');
      if (!await page.isVisible('#marks')) await page.click('.df-how summary');
      for (const [id, on] of Object.entries({ spaces, marks, cases })) if (await page.isChecked(`#${id}`) !== on) await page.click(`#${id}`);
      const n = (await rowsOf(page)).length;
      check(`비교 방법 띄어쓰기 ${spaces} 부호 ${marks} 대소문자 ${cases}`, n === spaces + marks + cases, `${n}곳 ${await result(page)}`);
    }
    fs.rmSync(at('부호_old.txt')); fs.rmSync(at('부호_new.txt'));
    await page.reload(); await page.waitForSelector('.pt.is-ready');
    await page.click('#paste'); await page.click('#askGo');
    check('빈 칸이면 알림', /붙여 넣어 주세요/.test(await text(page, 'toast')));
    await page.fill('[name="old"]', '가 나 다'); await page.fill('[name="now"]', '가나 다'); await page.click('#askGo');
    check('띄어쓰기만 다르면 알려 줌', /똑같아요/.test(await result(page)) && await page.isVisible('.df-none button'));
    await page.click('.df-none button');
    check('띄어쓰기도 비교하기', (await rowsOf(page)).length === 1);
  },
  async save(page) {
    const inside = (file, name) => execFileSync('unzip', ['-p', file, name], { maxBuffer: 1e9 }).toString();
    const count = (xml, tag) => xml.split(tag).length - 1;
    const words = (xml) => xml.replace(/<\/(w:p|row)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    for (const [name, from, to] of [['계약', 'txt', 'txt'], ['휴가', 'hwp', 'docx'], ['휴가', 'docx', 'hwpx'], ['규정', 'pdf', 'hwp'], ['근기', 'hwpx', 'docx'], ['남녀', 'docx', 'pdf']]) {
      if (!fs.existsSync(at(`${name}_old.${from}`))) continue;
      const [old, now] = ['old', 'new'].map((side) => bare(read(`${name}_${side}.txt`)));
      for (const form of ['hwp', 'hwpx', 'docx', 'pdf', 'xlsx', 'text', 'track']) {
        for (const style of ['hwp', 'hwpx', 'docx', 'pdf'].includes(form) ? ['plain', 'law'] : ['']) {
          await both(page, `${name}_old.${from}`, `${name}_new.${to}`);
          const rows = await page.$$eval('#list li:not(.is-same)', (list) => list.map((el) => [...['old', 'now'].map((side) => [...el.querySelectorAll(`.df-${side} p:not(.is-none)`)].map((p) => p.textContent).join('\n')), /번호만 바뀜/.test(el.textContent)]));
          if (form !== 'text') { await page.click('#save'); await page.check(`[name="form"][value="${form}"]`); }
          if (style) await page.check(`[name="style"][value="${style}"]`);
          const start = Date.now();
          const file = await (await download(page, () => page.click(form === 'text' ? '#words' : '#askGo'), 180000)).path();
          const label = `${name} ${form} ${style}`;
          await page.click('#doneClose');
          let got;
          if (form.startsWith('hwp')) got = await page.evaluate(async (data) => { const base = document.querySelector('script[src*="diff/js/app"]').src.replace(/diff\/js.*/, ''); const { readHwp } = await import(`${base}hwp/js/engine.js`); return (await readHwp(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))).text; }, fs.readFileSync(file).toString('base64'));
          else if (form === 'pdf') got = execFileSync('pdftotext', ['-raw', file, '-'], { maxBuffer: 1e9 }).toString();
          else if (form === 'docx') got = words(inside(file, 'word/document.xml'));
          else if (form === 'xlsx') got = words(inside(file, 'xl/worksheets/sheet1.xml'));
          else if (form === 'text') got = fs.readFileSync(file, 'utf8');
          else {
            const xml = inside(file, 'word/document.xml');
            const [accepted, refused] = [xml.replace(/<w:del [\s\S]*?<\/w:del>/g, ''), xml.replace(/<w:ins [\s\S]*?<\/w:ins>/g, '')].map((x) => bare(words(x)));
            if (to === 'docx') check(`${label} 원래 모양 그대로`, count(xml, '<w:tbl>') === count(inside(at(`${name}_new.docx`), 'word/document.xml'), '<w:tbl>') && count(xml, '<w:b/>') > 0);
            check(`${label} 모두 받아들이면 새 문서`, accepted === now, `${accepted.length} ${now.length}`);
            check(`${label} 모두 되돌리면 옛 문서`, form && [...refused].sort().join('') === [...old].sort().join(''), `${refused.length} ${old.length}`);
            continue;
          }
          const flat = bare(got);
          const lost = rows.flatMap(([a, b, renumbered]) => (style !== 'law' ? [a, b] : renumbered ? [] : [a])).filter((part) => part && !part.split('\n').every((line) => flat.includes(bare(line)))); // 관공서 모양의 새 글은 줄표로, 번호만 바뀐 조는 (생 략) 으로 줄어듦
          if (style === 'law' && rows.some(([, , renumbered]) => renumbered)) check(`${label} 번호만 바뀐 조`, /\(현행[^()]+[와과]같음\)/.test(flat));
          check(label, !lost.length && flat.includes({ law: '신구조문대비표' }[style] ?? (form === 'text' ? '→' : '신구대조표')), `${rows.length}줄 ${((Date.now() - start) / 1000).toFixed(1)}초 ${lost.length ? `빠진 글: ${lost[0].slice(0, 80)}` : ''}`);
          if (style === 'law') check(`${label} 관공서 모양`, ['현행', '개정안', '-----', '<신설>'].every((word) => flat.includes(word)));
        }
      }
    }
  },
  async table(page) {
    for (const [one, two] of [['hwp', 'docx'], ['docx', 'hwpx'], ['pdf', 'hwp'], ['docx', 'pdf'], ['pptx', 'docx']]) {
      await both(page, `휴가_old.${one}`, `휴가_new.${two}`);
      const list = await rowsOf(page);
      check(`표는 줄째로 ${one}→${two}`, list.some((t) => /배우자 출산 \| 10일 \| 유급.*배우자 출산 \| 20일 \| 유급/.test(t)) && list.some((t) => /형제 결혼 \| 1일/.test(t)) && list.some((t) => /조부모 사망[ |\t]+3일/.test(t)), list.join(' / ').slice(0, 400));
    }
  },
  async odd(page) {
    const GOOD = { '옛글자.txt': 1, '유니코드.txt': 1, '이름만.hwp': 1, 확장자없음: 1, '제한.pdf': 1, '계약_new.pptx': 1 };
    for (const name of Object.keys(GOOD)) { await both(page, name, '계약_new.txt'); check(`${name} 열림`, /똑같아요/.test(await result(page)), await result(page)); }
    const WRONG = { '빈파일.docx': '빈 파일', '깨짐.docx': '읽지 못했어요', '깨짐.pdf': '열 수 없는|읽을 수', '글없음.txt': '글이 없는', '묶음.zip': '압축', '엑셀.xlsx': '엑셀', '계약_new.doc': 'docx', '계약_new.ppt': 'pptx' };
    for (const [name, why] of Object.entries(WRONG)) { await page.reload(); await page.waitForSelector('.pt.is-ready'); await both(page, name); check(`${name} 까닭`, new RegExp(why).test(await text(page, 'why')), await text(page, 'why')); }
    await page.reload(); await page.waitForSelector('.pt.is-ready');
    await both(page, '암호.pdf'); await page.click('#pwCancel'); await page.waitForFunction(() => !document.querySelector('#busy').open);
    check('암호 그만두기', !await page.isVisible('#why') && !await page.isVisible('#busy'));
    await give(page, 'old', '암호.pdf'); await page.fill('#pwText', '9'); await page.click('#pwBox .pt-main');
    await page.waitForFunction(() => /맞지 않아요/.test(document.querySelector('#pwWrong').textContent));
    await page.fill('#pwText', '1234'); await page.click('#pwBox .pt-main');
    await page.waitForSelector('#old.is-in');
    await give(page, 'now', '계약_new.docx');
    check('암호 걸린 PDF', /똑같아요/.test(await result(page)), await result(page));
    for (const name of ['스캔.pdf', '쪽.png']) {
      await both(page, name, '계약_new.txt');
      const scan = await rowsOf(page);
      check(`사진 ${name}`, await page.isVisible('#warn') && /글자를 읽어서/.test(await text(page, 'warn')) && scan.length <= 8, `${scan.length}곳: ${scan.join(' / ').slice(0, 300)}`);
    }
    await home(page); await give(page, 'old', '엑셀.xlsx');
    check('엑셀이면 갈 곳', (await page.getAttribute('#why a', 'href')) === '/excel/');
    await both(page, '계약_new.txt', '계약_new.txt');
    check('같은 파일을 두 번', /두 번 넣은 것/.test(await text(page, 'warn')), await text(page, 'warn'));
    await give(page, 'oldName', '계약_old.txt');
    check('이름을 눌러 한쪽만 바꾸기', (await text(page, 'oldName')) === '계약_old' && (await rowsOf(page)).length > 4);
    await both(page, '자동번호.docx', '계약_new.txt');
    await page.click('[data-show="all"]');
    await both(page, '계약_new.txt', '자동번호.docx');
    const all = await page.textContent('#list');
    check('워드 자동 번호', ['제1조 (목적)', '제2조 (횟수)', '① 일주일에', '② 창문은', '가. 봄', '나. 가을', '제3조 (대금)'].every((t) => all.includes(t)), all.slice(-260));
    check('아주 다른 문서면 알림', /다른 문서를 고르지/.test(await text(page, 'warn')), await text(page, 'warn'));
    await both(page, '계약_new.txt', '변경추적.docx');
    const marked = await page.textContent('#list');
    check('변경 추적이 남은 워드', marked.includes('대금은 매월 88만 원이다.') && !marked.includes('85만 원') && marked.includes('880,000원') && /변경 내용 추적/.test(await text(page, 'warn')));
    await home(page);
    fs.utimesSync(at('계약_old.txt'), 1e9, 1e9); fs.utimesSync(at('계약_new.hwp'), 1.1e9, 1.1e9);
    await give(page, 'old', ['계약_new.hwp', '계약_old.txt']);
    check('한꺼번에 둘', (await text(page, 'oldName')) === '계약_old', await text(page, 'toast'));
    await home(page);
    await give(page, 'old', ['계약_new.hwp', '계약_old.txt', '계약_old.pdf']);
    check('셋이면 알림', /두 개까지만/.test(await text(page, 'why')));
    const drop = async (names, side) => { const handle = await page.evaluateHandle((list) => { const box = new DataTransfer(); for (const [name, body] of list) box.items.add(new File([body], name)); return box; }, names.map((name) => [name, read(name)])); for (const kind of ['dragover', 'drop']) await page.dispatchEvent(side, kind, { dataTransfer: handle }); };
    await page.reload(); await page.waitForSelector('.pt.is-ready');
    await drop(['계약_new.txt'], '#now'); await page.waitForSelector('#now.is-in');
    await drop(['계약_old.txt'], '#old'); await page.waitForSelector('#work:not([hidden])');
    check('끌어다 놓기', (await text(page, 'nowName')) === '계약_new' && (await rowsOf(page)).length > 4);
  },
  async phone(_, browser) {
    for (const device of ['iPhone SE', 'Pixel 7', 'Galaxy S9+']) {
      const page = await open(browser, devices[device]);
      await page.click('#sample');
      check(`${device} 넘침 없음`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const small = await page.$$eval('.pt button', (list) => list.filter((b) => b.offsetParent && (b.offsetHeight < 40 || b.offsetWidth < 40)).map((b) => b.textContent));
      check(`${device} 작은 단추`, !small.length, small.join());
      await page.click('#save');
      await page.check('[name="form"][value="docx"]');
      const file = await download(page, () => page.click('#askGo'));
      check(`${device} 저장`, /대조표\.docx$/.test(file.suggestedFilename()), file.suggestedFilename());
      await page.context().close();
    }
  },
};
(async () => {
  const browser = await chromium.launch();
  const page = await open(browser);
  await prepare(page);
  for (const [name, part] of Object.entries(PARTS)) if (!only || only === name) await part(page, browser);
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
