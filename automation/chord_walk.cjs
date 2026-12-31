// 악보 코드 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/chord_walk.cjs <주소> <악보 폴더> <결과 폴더> [read|split|keys|look|save|words|edit|files|phone|keep|chart|stand]
// read: 폴더의 truth.json({이름: {key, chords}})과 그림(이름+a.png 깨끗한 것, b.jpg 작은 것, c.jpg 찍은 것)으로 읽기 점수를 냄 (악보 만들기: automation/chord_net/README.md)
// split: 키가 다른 여러 곡을 한꺼번에 넣음. keys: 바꿔 쓴 악보를 도로 읽어 봄. files: 폴더의 odd/ 에 든 드문 파일을 모두 넣어 봄 (파일 이름 = '이름,기대.확장자', 기대: 숫자 이상의 코드 | none | bad | cut)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readdirSync, readFileSync, statSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : JSON.stringify(more ?? null).slice(0, 700)); };
const { defaultBrowserType, ...PHONE } = devices['Galaxy S9+'];
async function open(browser, look = { viewport: { width: 1280, height: 860 } }) {
  const context = await browser.newContext({ ...look, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const facts = (page) => page.textContent('#facts');
const toastText = (page) => page.evaluate(() => (document.querySelector('#toast').hidden ? '' : document.querySelector('#toast').textContent));
const keyOf = (page) => page.$eval('#from', (e) => e.selectedOptions[0].textContent);
const isOpen = (page) => page.waitForSelector('#desk:not([hidden])', { timeout: 300000 });
async function sample(page) { await page.click('#sample'); await isOpen(page); await page.waitForTimeout(200); }
async function put(page, files) { const chooser = page.waitForEvent('filechooser'); await page.click('#open'); await (await chooser).setFiles(files); }
/** 브라우저에 간직한 곡 (가장 최근 것) */
const kept = async (page) => { await page.waitForTimeout(900); return page.evaluate(async () => { const src = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /chord\/js\/app\.js/.test(s)); const { shelf } = await import(new URL('../../pdf/js/shelf.js', src).href); const store = shelf('fl-chord', 'songs'); const [first] = (await store.get('list')) ?? []; const song = first && await store.get(first.id); return song && { ...song, pages: song.pages.length }; }); };
/** 화면의 그림에 적힌 코드를 도로 읽음 */
const reread = (page) => page.evaluate(async () => { const src = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /chord\/js\/app\.js/.test(s)); const { findChords } = await import(new URL('find.js', src).href); const out = []; for (const c of document.querySelectorAll('#sheets canvas')) out.push(...(await findChords(c)).map((x) => x.text)); return out; });
const names = async (page) => { await page.click('#table'); const got = await page.$$eval('#chartList canvas', (all) => all.map((c) => c.getAttribute('aria-label').split(' ')[0])); await page.click('#chartClose'); return got; };
const spills = (page, where = '#desk') => page.evaluate((w) => [...document.querySelectorAll(['button', 'label', 'select'].map((t) => `${w} ${t}`).join())].filter((el) => el.checkVisibility() && !el.closest('.cd-chips,.cd-plans')).filter((el) => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 2; }).map((el) => el.id || el.textContent.slice(0, 20)), where);

// 도구의 코드를 안 쓰고 따로 셈함
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (name) => (PITCH[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? 11 : 0)) % 12;
const cut = (text) => /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(text).slice(1);
const isMoved = (was, now, by) => { const [a, b] = [cut(was), cut(now)]; return (pitch(a[0]) + by + 120) % 12 === pitch(b[0]) && a[1] === b[1] && Boolean(a[2]) === Boolean(b[2]) && (!a[2] || (pitch(a[2]) + by + 120) % 12 === pitch(b[2])); };
function matched(a, b) { // 차례대로 늘어놓고 가장 많이 맞는 수
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) d[i][j] = Math.max(d[i - 1][j], d[i][j - 1], d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 1 : 0));
  return d[a.length][b.length];
}
const SAMPLE = 'G D/F# Em7 C G/B Am7 D7 G Bm7 Em7 C D7 G Em7 Bm7 C Dsus4 D G D/F# Em7 Am7 D7 G'.split(' ');

async function save(page, set) {
  await page.click('#save');
  for (const [name, value] of Object.entries(set)) {
    if (name === 'kind') await page.check(`#askForm [name=kind][value=${value}]`);
    else if (name === 'hasKey') await page.setChecked('#askForm [name=hasKey]', value);
    else if (name === 'title') await page.fill('#askForm [name=title]', value);
    else await page.selectOption(`#askForm [name=${name}]`, value);
  }
  return download(page, '#askGo');
}
async function download(page, by) {
  const got = [];
  const take = (d) => got.push(d);
  page.on('download', take);
  await page.click(by);
  await page.waitForSelector('#done[open]', { timeout: 120000 });
  const many = Number(/(\d+)개를 하나씩/.exec(await page.textContent('#doneInfo'))?.[1] ?? 1);
  for (let i = 0; i < 40 && got.length < many; i += 1) await page.waitForTimeout(250);
  page.off('download', take);
  const files = [];
  for (const d of got) { const file = path.join(dir, d.suggestedFilename()); await d.saveAs(file); files.push(file); }
  const info = await page.textContent('#doneInfo');
  await page.click('#doneClose');
  return { files, info };
}
const pdf = (file) => { const text = execFileSync('pdfinfo', [file]).toString(); return { pages: Number(/Pages:\s+(\d+)/.exec(text)[1]), title: /Title:\s+(.*)/.exec(text)?.[1] }; };

const LYRICS = {
  '윗줄 코드': ['G         D/F#\n새벽 이슬이 내려앉은\nEm7         C\n들길을 따라 가면', 'G D/F# Em7 C'],
  대괄호: ['[G]새벽 이슬이 [D/F#]내려앉은\n[Em7]들길을 [C]따라 가면', 'G D/F# Em7 C'],
  코드프로: ['{title: 새벽 들길}\n{comment: 1절}\n[A]새벽 [F#m7]이슬 [Bm7]이 [E7sus4]내려', 'A F#m7 Bm7 E7sus4'],
  '마디 줄': ['[전주]\n| Bb  Eb/G | F7sus4  F |\n\n[1절]\nBb      Gm7\n오늘도 걷는다', 'Bb Eb/G F7sus4 F Bb Gm7'],
  '코드만 한 줄': ['C#m7 - F#9 - Bmaj7 - G#m', 'C#m7 F#9 Bmaj7 G#m'],
  '특수 기호': ['E♭M7      A♭/C\n바람이 분다 살아\nG−7      C♯dim', 'EbM7 Ab/C G-7 C#dim'],
};

const PARTS = {
  async read(browser) {
    const truth = JSON.parse(readFileSync(path.join(from, 'truth.json')));
    const plain = (t) => t.replace('M7', 'maj7');
    const page = await open(browser);
    for (const [kind, least] of [['a.png', 0.99], ['b.jpg', 0.97], ['c.jpg', 0.97]]) {
      let [hit, all, keys, sheets] = [0, 0, 0, 0];
      for (const [name, { key, chords }] of Object.entries(truth)) {
        const file = path.join(from, name + kind);
        if (!existsSync(file)) continue;
        await put(page, file);
        await isOpen(page);
        const got = (await kept(page)).chords.map((c) => plain(c.text));
        const n = matched(chords.map(plain), got);
        sheets += 1;
        if (await keyOf(page) === key) keys += 1; else console.log(`  ${name}${kind}: 키 ${key} 를 ${await keyOf(page)} 로`);
        hit += n; all += Math.max(chords.length, got.length);
        if (n < chords.length) console.log(`  ${name}${kind}: ${n}/${chords.length}`, await facts(page));
        const edge = await page.evaluate(() => { const c = document.querySelector('#sheets canvas'); const g = c.getContext('2d'); const m = Math.round(c.width * 0.008); let n = 0; for (const [x, y, w, h] of [[0, 0, m, c.height], [c.width - m, 0, m, c.height], [0, 0, c.width, m], [0, c.height - m, c.width, m]]) { const { data } = g.getImageData(x, y, w, h); for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 420) n += 1; } return n / ((c.width + c.height) * 2 * m); });
        if (edge > 0.004) check(`${name}${kind}: 가장자리에 책상이 안 남음`, false, edge);
        await page.click('#home');
      }
      check(`읽기 ${kind}: ${hit}/${all}`, hit / all >= least, hit / all);
      check(`원래 키 ${kind}: ${keys}/${sheets}`, keys === sheets);
    }
  },
  async split(browser) {
    const files = ['k1a.png', 'k1b.jpg', 'k3a.png', 'k8b.jpg'].map((name) => path.join(from, name));
    for (const how of ['many', 'one', 'cancel']) {
      const page = await open(browser);
      await put(page, files);
      await page.waitForSelector('#ask[open]', { timeout: 300000 });
      await page.screenshot({ path: path.join(dir, 'split.png') });
      if (how === 'cancel') await page.click('#askCancel'); else { await page.check(`#askForm [name=how][value=${how}]`); await page.click('#askGo'); }
      await isOpen(page);
      const count = await page.locator('#sheets canvas').count();
      check(`나누기 ${how}: 연 곡`, count === (how === 'many' ? 2 : 4) && await keyOf(page) === 'G', [count, await keyOf(page), await facts(page)]);
      if (how === 'many') {
        check('곡이 몇인지 알려 줌', /곡이 3개/.test(await toastText(page)), await toastText(page));
        const all = await save(page, { kind: 'pdf' });
        check('함께 넣은 곡 모두 저장', pdf(all.files[0]).pages === 4 && /3곡/.test(all.files[0]), all);
        for (const key of ['A', 'Eb', 'G']) { await page.click('#nextSong'); await page.waitForTimeout(1200); check(`다음 곡 ${key}`, await keyOf(page) === key, await keyOf(page)); }
        await page.click('#home');
        await page.waitForSelector('#mineList li');
        const list = await page.$$eval('#mineList li b', (all) => all.map((b) => b.textContent));
        check('세 곡으로 남음', list.length === 3, list);
        for (const [i, key] of [[1, 'A'], [2, 'Eb']]) { await page.click(`#mineList li >> nth=${i} >> button >> nth=0`); await isOpen(page); check(`나뉜 곡 ${key}`, await keyOf(page) === key, await keyOf(page)); await page.click('#home'); await page.waitForSelector('#start:not([hidden])'); }
      }
      await page.close();
    }
    const page = await open(browser);
    await put(page, files.slice(0, 2));
    await isOpen(page);
    check('키가 같으면 안 물어봄', await page.locator('#sheets canvas').count() === 2 && !(await page.isVisible('#ask')));
    await page.close();
  },
  async keys(browser) {
    const page = await open(browser);
    await sample(page);
    const targets = await page.$$eval('#to option', (all) => all.map((o) => [o.value, o.textContent]));
    check('키가 다 있음', targets.length === 14, targets);
    for (const [value, text] of targets) {
      await page.selectOption('#to', value);
      await page.waitForTimeout(150);
      const by = pitch(text) - pitch('G');
      const [got, unique] = [await reread(page), [...new Set(SAMPLE)]];
      const shown = await names(page);
      check(`${text} 키: 이름`, shown.length === unique.length && shown.every((now, i) => isMoved(unique[i], now, by)), shown);
      const want = SAMPLE.map((was) => shown[unique.indexOf(was)]);
      check(`${text} 키: 다시 읽어도 같음 (${matched(want, got)}/24)`, matched(want, got) >= 23, got.join(' '));
      check(`${text} 키: #과 b을 안 섞음`, !(shown.some((n) => /^[A-G]#/.test(n)) && shown.some((n) => /^[A-G]b/.test(n))), shown);
    }
    await page.selectOption('#to', '9');
    for (let capo = 0; capo <= 9; capo += 1) {
      await page.selectOption('#capo', String(capo));
      const shown = await names(page);
      check(`카포 ${capo}`, shown.every((now, i) => isMoved([...new Set(SAMPLE)][i], now, 2 - capo)), shown);
    }
    await page.selectOption('#capo', '0');
    for (let i = 0; i < 12; i += 1) await page.click('#up');
    check('반음 열두 번이면 제자리', (await names(page))[0] === 'A', await facts(page));
    for (let i = 0; i < 2; i += 1) await page.click('#down');
    check('원래 키로 오면 원래 글씨', !/원래/.test(await facts(page)) && (await names(page)).join() === [...new Set(SAMPLE)].join(), await facts(page));
    await page.selectOption('#from', '4m');
    check('원래 키를 단조로 고침', (await page.$eval('#to', (e) => e.selectedOptions[0].textContent)) === 'Em', await facts(page));
    await page.selectOption('#to', '9');
    check('Em → Am', (await names(page))[0] === 'C', await names(page));
    for (const who of ['기타', '우쿨렐레']) {
      await page.click('#easy');
      await page.click(`#caposWho button:text-is("${who}")`);
      const first = await page.textContent('#caposList button >> nth=0');
      check(`쉬운 코드 ${who}`, /가장 쉬움/.test(first), first);
      await page.click('#caposList button >> nth=0');
    }
    await page.close();
  },
  async look(browser) {
    const page = await open(browser);
    await sample(page);
    await page.selectOption('#to', '10');
    const sizes = await (async () => { await page.click('#look'); const v = await page.$$eval('#askForm [name=size]', (all) => all.map((e) => e.value)); const c = await page.$$eval('#askForm [name=color]', (all) => all.map((e) => e.value)); await page.click('#askCancel'); return [v, c]; })();
    for (const size of sizes[0]) for (const color of sizes[1]) {
      await page.click('#look');
      await page.check(`#askForm [name=size][value="${size}"]`);
      await page.check(`#askForm [name=color][value="${color}"]`);
      await page.click('#askGo');
      await page.waitForTimeout(200);
      const got = await reread(page);
      check(`글씨 ${size}배 ${color}: 다시 읽힘 (${got.length})`, got.length >= 23, got.join(' '));
      await page.locator('#sheets canvas').screenshot({ path: path.join(dir, `look-${size}-${color.replace('#', '')}.png`) });
    }
    await page.click('#was');
    check('원래 악보 보기', matched(SAMPLE, await reread(page)) === 24);
    await page.click('#was');
    check('바꾼 악보로 돌아옴', (await reread(page))[0]?.startsWith('Bb'));
    await page.close();
  },
  async words(browser) {
    for (const [label, [text, want]] of Object.entries(LYRICS)) {
      const page = await open(browser);
      await page.click('#write');
      await page.fill('#wordsText', text);
      await page.click('#wordsGo');
      await isOpen(page);
      const got = (await kept(page)).chords.map((c) => c.text).join(' ');
      check(`글 ${label}`, got === want, got);
      const was = await names(page);
      await page.click('#up');
      check(`글 ${label}: 반음 올림`, (await names(page)).every((now, i) => isMoved(was[i], now, 1)), await names(page));
      await page.screenshot({ path: path.join(dir, `words-${label}.png`) });
      await page.click('#edit');
      const back = await page.inputValue('#wordsText');
      await page.click('#wordsGo');
      check(`글 ${label}: 고치기 창을 그냥 닫아도 그대로`, (await kept(page)).chords.map((c) => c.text).join(' ') === want, back);
      await page.close();
    }
    const page = await open(browser);
    await page.click('#write');
    await page.click('#wordsGo');
    await page.fill('#wordsText', '비 온 뒤 골목길\n\n[1절]\nEb        Bb/D     Cm7\n젖은 골목에 가로등 켜지면\nAb        Bb7sus4  Bb7   Eb\n그날의 우리를 기억해');
    await page.click('#wordsGo');
    await isOpen(page);
    check('맨 윗줄은 곡 이름', (await kept(page)).title === '비 온 뒤 골목길', (await kept(page)).title);
    await page.screenshot({ path: path.join(dir, 'words-title.png') });
    await page.click('#home');
    await page.click('#write');
    await page.click('#wordsGo');
    check('빈 글', /적어/.test(await toastText(page)));
    await page.click('#wordsClose');
    await put(page, { name: '가사.txt', mimeType: 'text/plain', buffer: Buffer.from([0x47, 0x20, 0x43, 0x0a, 0xb0, 0xa1, 0xbb, 0xe7]) });
    await page.waitForSelector('#words[open]');
    check('옛 메모장 글 파일', await page.inputValue('#wordsText') === 'G C\n가사', await page.inputValue('#wordsText'));
    await page.fill('#wordsText', '코드가 없는 가사입니다\n그냥 노랫말이에요');
    await page.click('#wordsGo');
    check('코드 없는 글', /하나도 없어요/.test(await toastText(page)), await toastText(page));
    await page.fill('#wordsText', Array.from({ length: 160 }, (_, i) => (i % 2 ? '새벽 이슬이 내려앉은 들길을 따라 가면 어제의 걱정은' : 'G      D/F#      Em7      C        Am7    D7')).join('\n'));
    await page.click('#wordsGo');
    await isOpen(page);
    check('긴 글은 여러 장', await page.locator('#sheets canvas').count() >= 3, await page.locator('#sheets canvas').count());
    await page.close();
  },
  async edit(browser) {
    const page = await open(browser);
    await sample(page);
    const box = await page.locator('#sheets canvas').first().boundingBox();
    const at = (x, y) => [box.x + (box.width * x) / 1695, box.y + (box.height * y) / 1332];
    await page.click('#up');
    await page.mouse.click(...at(600, 265));
    check('누르면 고른 코드', /Em7 → Fm7/.test(await page.textContent('#oneName')), await page.textContent('#oneName'));
    await page.click('#oneFix');
    await page.fill('#fixText', '아무말');
    await page.click('#fixGo');
    check('엉뚱한 글은 안 됨', await page.isVisible('#fix[open]'));
    await page.click('#fixRoots button:text-is("F")');
    await page.click('#fixSigns button >> nth=1');
    await page.click('#fixTails button:text-is("m7b5")');
    await page.click('#fixLows button:text-is("/C#")');
    check('단추로 고름', await page.inputValue('#fixText') === 'F#m7b5/C#', await page.inputValue('#fixText'));
    await page.click('#fixGo');
    check('고친 코드', /Gm7b5\/D/.test(await page.textContent('#oneName')), await page.textContent('#oneName'));
    await page.click('#undo');
    check('되돌리기', /Fm7/.test(await page.textContent('#oneName')));
    await page.click('#redo');
    check('다시 하기', /Gm7b5\/D/.test(await page.textContent('#oneName')));
    await page.click('#oneDrop');
    const count = async () => (await kept(page)).chords.length;
    check('코드 아님', await count() === 23, await count());
    await page.click('#toast button');
    check('알림의 되돌리기', await count() === 24, await count());
    await page.click('#redo');
    check('뺀 자리는 원래대로', (await reread(page)).includes('Em7'));
    await page.click('#undo');
    await page.keyboard.press('Escape');
    await page.click('#add');
    await page.mouse.click(...at(750, 265));
    await page.waitForSelector('#fix[open]');
    await page.fill('#fixText', 'A7');
    await page.click('#fixGo');
    check('빠진 코드 넣기', await count() === 25 && /A7 → Bb7/.test(await page.textContent('#oneName')), [await facts(page), await page.textContent('#oneName')]);
    await page.click('#oneClose');
    const titleInk = () => page.evaluate(() => { const c = document.querySelector('#sheets canvas'); const { data } = c.getContext('2d').getImageData(700, 60, 300, 80); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 128) n += 1; return n; });
    const inked = await titleInk();
    await page.click('#add');
    await page.mouse.click(...at(850, 100));
    await page.waitForSelector('#fix[open]');
    await page.fill('#fixText', 'G');
    await page.click('#fixGo');
    check('제목 위에 넣어도 제목이 안 지워짐', await titleInk() >= inked, [inked, await titleInk()]);
    await page.click('#undo');
    await page.keyboard.press('Escape');
    check('넣은 코드가 악보에 적힘', (await reread(page)).includes('Bb7'), (await reread(page)).join(' '));
    for (let i = 0; i < 4; i += 1) await page.click('#down');
    check('넣은 코드도 같이 옮겨짐', (await names(page)).includes('Gb7') || (await names(page)).includes('F#7'), await names(page));
    await page.selectOption('#to', '7');
    check('원래 키에서도 넣은 코드가 보임', (await reread(page)).includes('A7'), (await reread(page)).join(' '));
    await page.mouse.click(...at(600, 265));
    await page.click('#oneFix');
    await page.fill('#fixText', 'E7');
    await page.click('#fixGo');
    check('원래 키에서도 고친 코드가 보임', (await reread(page)).includes('E7'), (await reread(page)).join(' '));
    await page.click('#home');
    await put(page, path.join(from, 'k1c.jpg'));
    await isOpen(page);
    const [canvas, view] = [page.locator('#sheets canvas').first(), await page.locator('#sheets canvas').first().boundingBox()];
    const darkest = () => canvas.evaluate((c) => { const { data } = c.getContext('2d').getImageData(c.width * 0.35, c.height * 0.03, c.width * 0.3, c.height * 0.06); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 128) n += 1; return n; });
    const before = await darkest();
    await page.click('#add');
    await page.mouse.click(view.x + view.width * 0.5, view.y + view.height * 0.055);
    await page.waitForSelector('#fix[open]');
    await page.fill('#fixText', 'G');
    await page.click('#fixGo');
    for (let i = 0; i < 2; i += 1) { await page.keyboard.press('Escape'); await page.click('#up'); }
    check('찍은 사진의 제목 위에 넣어도 제목이 안 지워짐', await darkest() >= before, [before, await darkest()]);
    await page.close();
  },
  async save(browser) {
    const songs = { 악보: async (page) => { await sample(page); await page.selectOption('#to', '9'); }, 글: async (page) => { await page.click('#write'); await page.fill('#wordsText', LYRICS['윗줄 코드'][0]); await page.click('#wordsGo'); await isOpen(page); await page.selectOption('#to', '1o'); } };
    for (const [label, start] of Object.entries(songs)) {
      const page = await open(browser);
      await start(page);
      for (const kind of ['pdf', 'png', ...(label === '글' ? ['txt'] : [])]) for (const hasKey of [true, false]) for (const shapes of ['', 'guitar', 'ukulele', 'piano']) {
        if (kind === 'txt' && (!hasKey || shapes)) continue;
        const { files, info } = await save(page, { title: `${label}/곡 "이름" ${kind}${hasKey ? 1 : 0}${shapes}`, kind, ...(kind === 'txt' ? {} : { hasKey, shapes }) });
        const want = shapes ? 2 : 1;
        const isGood = kind === 'pdf' ? pdf(files[0]).pages === want && /이름/.test(pdf(files[0]).title) : kind === 'png' ? (files.length === want || files.some((f) => /\.zip$/.test(f))) && files.every((f) => statSync(f).size > 5000) : /C#.*G#\/B#|C#.*G#\/C/.test(readFileSync(files[0], 'utf8'));
        check(`${label} ${kind} 키${hasKey ? '○' : '×'} 운지 ${shapes || '없음'}`, isGood, [files, info]);
      }
      await page.close();
    }
  },
  async files(browser) {
    const folder = path.join(from, 'odd');
    for (const file of readdirSync(folder).sort()) {
      const page = await open(browser);
      const want = /,([^.,]+)\.[^.]+$/.exec(file)[1];
      const t = Date.now();
      await put(page, path.join(folder, file));
      const isLocked = /locked/.test(file);
      if (isLocked) { await page.waitForSelector('#pw[open], #ask[open]'); await page.fill('dialog[open] input', '1234'); await page.keyboard.press('Enter'); }
      await page.waitForFunction(() => { const one = document.querySelector('#ask[open] [value=one]'); if (one) { one.click(); document.querySelector('#askGo').click(); } return !document.querySelector('#desk').hidden || !document.querySelector('#why').hidden; }, null, { timeout: 400000 });
      const why = await page.evaluate(() => (document.querySelector('#why').hidden ? '' : document.querySelector('#why').textContent));
      const n = Number(/코드 (\d+)개/.exec(await facts(page))?.[1] ?? 0);
      const isCut = await page.isVisible('#cut');
      const isGood = want === 'bad' ? /[가-힣]/.test(why) : want === 'none' ? !why && n <= 3 : want === 'cut' ? isCut && n > 100 : !why && n >= Number(want);
      check(`${file} → ${why || `${n}개`} (${((Date.now() - t) / 1000).toFixed(0)}초)`, isGood, [await facts(page), await toastText(page)]);
      if (!why) { await page.click('#up'); await page.screenshot({ path: path.join(dir, `odd-${file}.png`) }); }
      await page.close();
    }
  },
  async phone(browser) {
    for (const [label, look] of [['폰', PHONE], ['작은 폰', { ...PHONE, viewport: { width: 320, height: 568 } }], ['눕힌 폰', { ...PHONE, viewport: { width: 740, height: 360 } }]]) {
      const page = await open(browser, look);
      await sample(page);
      check(`${label} 책상 넘침 없음`, !(await spills(page)).length, await spills(page));
      const shot = (n) => page.screenshot({ path: path.join(dir, `ph-${label}-${n}.png`) });
      await page.tap('#up');
      await shot(1);
      const box = await page.locator('#sheets').boundingBox();
      check(`${label} 악보가 보이는 높이 ${Math.round(box.height)}`, box.height > 100, box);
      const sheet = await page.locator('#sheets canvas').first().boundingBox();
      await page.touchscreen.tap(sheet.x + sheet.width * (600 / 1695), sheet.y + sheet.height * (265 / 1332));
      check(`${label} 코드 고름`, await page.isVisible('#one'));
      check(`${label} 고른 칸 넘침 없음`, !(await spills(page, '#one')).length, await spills(page, '#one'));
      await shot(2);
      await page.tap('#oneFix');
      check(`${label} 고치는 창 넘침 없음`, !(await spills(page, '#fix')).length, await spills(page, '#fix'));
      await shot(3);
      await page.tap('#fixCancel');
      await page.tap('#oneClose');
      for (const [by, box2, close] of [['#easy', '#capos', '#caposClose'], ['#table', '#chart', '#chartClose']]) { await page.tap(by); check(`${label} ${box2} 넘침 없음`, !(await spills(page, box2)).length, await spills(page, box2)); await page.tap(close); }
      await page.tap('#play');
      await page.waitForSelector('#stand:not([hidden])');
      check(`${label} 연주 화면 넘침 없음`, !(await spills(page, '#stand')).length, await spills(page, '#stand'));
      await page.tap('#standRun');
      await page.waitForTimeout(400);
      const isWhole = await page.$eval('#standSheets', (e) => e.scrollHeight <= e.clientHeight + 4);
      check(`${label} 다 보이면 내릴 것이 없다고 알림`, !isWhole || /한 화면에/.test(await toastText(page)), await toastText(page));
      if (!isWhole) await page.tap('#standRun');
      await page.tap('#standZoom');
      await page.waitForTimeout(300);
      const box3 = await page.$eval('#standSheets', (e) => [e.scrollWidth - e.clientWidth, e.scrollHeight / e.clientHeight, e.querySelector('canvas').width]);
      check(`${label} 크게 보면 옆으로 안 넘침`, label === '눕힌 폰' || (box3[0] <= 1 && box3[1] > 1 && box3[2] < 1200), box3);
      await shot(4);
      await page.tap('#standEnd');
      const { files } = await save(page, { kind: 'png' });
      check(`${label} 그림 저장`, files.length === 1, files);
      await page.tap('#home');
      await put(page, ['k3b.jpg', 'k1b.jpg'].map((name) => path.join(from, name)));
      await page.waitForSelector('#ask[open]', { timeout: 300000 });
      await page.tap('#askGo');
      await isOpen(page);
      check(`${label} 두 곡 책상 넘침 없음`, !(await spills(page)).length && await page.isVisible('#nextSong'), await spills(page));
      await page.tap('#check');
      check(`${label} 확인 칸 넘침 없음`, !(await spills(page, '#one')).length && await page.isVisible('#oneOk'), await spills(page, '#one'));
      await shot(5);
      await page.close();
    }
  },
  async keep(browser) {
    const page = await open(browser);
    await sample(page);
    await page.click('#home');
    check('예시는 안 남음', !(await page.isVisible('#mine')));
    for (const [title, by] of [['첫 곡', 'up'], ['둘째 곡', 'down'], ['셋째 곡', 'up'], ['넷째 곡', 'down']]) {
      await page.click('#write');
      await page.fill('#wordsName', title);
      await page.fill('#wordsText', LYRICS['윗줄 코드'][0]);
      await page.click('#wordsGo');
      await isOpen(page);
      await page.click(`#${by}`);
      await page.click('#home');
      await page.waitForSelector('#start:not([hidden])');
    }
    await page.reload();
    await page.waitForSelector('#mine:not([hidden])');
    check('세 곡만 먼저', await page.locator('#mineList li').count() === 3);
    await page.click('#mineAll');
    await page.waitForTimeout(200);
    check('모두 보기', await page.locator('#mineList li').count() === 4);
    await page.click('#mineList li >> nth=1 >> button >> nth=0');
    await isOpen(page);
    check('바꾼 키 그대로 열림', /Ab|G#/.test(await page.$eval('#to', (e) => e.selectedOptions[0].textContent)), await facts(page));
    await page.click('#home');
    await page.waitForSelector('#start:not([hidden])');
    await page.click('#mineSet');
    await page.click('#packGo');
    check('안 고르면 알려 줌', /눌러/.test(await toastText(page)));
    for (const i of [2, 0, 1]) await page.click(`#packList button >> nth=${i}`);
    await page.click('#packList button >> nth=0');
    check('고른 것을 빼면 차례가 당겨짐', /^2\. /.test(await page.textContent('#packList button >> nth=1')), await page.textContent('#packList'));
    await page.click('#packList button >> nth=0');
    const { files } = await download(page, '#packGo');
    check('콘티 PDF 세 쪽', pdf(files[0]).pages === 3, pdf(files[0]));
    await page.click('#mineSet');
    await page.click('#packList button >> nth=0');
    await page.click('#packList button >> nth=1');
    await page.click('#packPlay');
    await page.waitForSelector('#stand:not([hidden])');
    check('이어서 보기', await page.locator('#standSheets canvas').count() === 2);
    await page.click('#standEnd');
    check('첫 화면으로 돌아옴', await page.isVisible('#mine'));
    await page.click('#mineList li >> nth=0 >> button >> nth=1');
    await page.click('#askGo');
    await page.waitForTimeout(400);
    check('지우기', /셋째|둘째|첫/.test(await page.textContent('#mineList li >> nth=0')), await page.textContent('#mineList'));
    await page.close();
  },
  async chart(browser) { // 운지표에서 바로 저장
    const page = await open(browser);
    await sample(page);
    await page.selectOption('#capo', '3');
    await page.click('#table');
    await page.click('#chartWho button:text-is("우쿨렐레")');
    check('운지 보는 법', /4번 줄.*카포\(3칸\)/.test(await page.textContent('#chartHow')), await page.textContent('#chartHow'));
    await page.click('#chartSave');
    check('고른 악기가 채워짐', await page.inputValue('#askForm [name=shapes]') === 'ukulele');
    const { files } = await download(page, '#askGo');
    check('이름에 키와 카포', files.length && /G키_카포3/.test(files[0].normalize('NFC')), files);
    await page.close();
  },
  async stand(browser) {
    const page = await open(browser, { viewport: { width: 1000, height: 560 } });
    await sample(page);
    await page.click('#play');
    await page.waitForSelector('#stand:not([hidden])');
    const top = () => page.$eval('#standSheets', (e) => e.scrollTop);
    await page.click('#standRun');
    await page.waitForTimeout(2000);
    const slow = await top();
    check('저절로 내려감', slow > 15 && slow < 50, slow);
    for (let i = 0; i < 8; i += 1) if (await page.isEnabled('#standFast')) await page.click('#standFast');
    const a = await top();
    await page.waitForTimeout(1500);
    check('빠르게', (await top()) - a > 80, (await top()) - a);
    await page.click('#standRun');
    const b = await top();
    await page.waitForTimeout(500);
    check('멈추기', Math.abs((await top()) - b) < 2);
    await page.keyboard.press('PageUp');
    await page.waitForTimeout(900);
    check('페달(PageUp)', (await top()) < b, [b, await top()]);
    await page.click('#standZoom');
    await page.waitForTimeout(200);
    check('크게 보기', await page.$eval('#standSheets', (e) => e.scrollHeight > 1500));
    await page.keyboard.press('Escape');
    check('Esc 로 나감', await page.isVisible('#desk'));
    const pace = await page.textContent('#standPace');
    await page.reload();
    await page.waitForSelector('.pt.is-ready');
    await page.waitForTimeout(300);
    await sample(page);
    await page.click('#play');
    await page.waitForSelector('#stand:not([hidden])');
    check('크기를 기억함', /작게/.test(await page.textContent('#standZoom')));
    check('빠르기를 기억함', await page.textContent('#standPace') === pace, [pace, await page.textContent('#standPace')]);
    await page.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const name of only ? only.split(',') : Object.keys(PARTS)) {
    console.log(`— ${name}`);
    await PARTS[name](browser).catch((e) => check(`${name} 끝까지`, false, e.message));
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
