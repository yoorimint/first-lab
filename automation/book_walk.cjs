// 전자책 만들기 전체 조합 시험. 나온 책은 모두 W3C 공식 검사기(epubcheck)로 봄
//   LC_ALL=C.UTF-8 node automation/book_walk.cjs <주소> <임시 폴더> <epubcheck.jar> <시험 문서 폴더 (한글·워드·PDF)>
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const [url, dir, jar, docs, part] = process.argv.slice(2); // part: rest 면 글자 모양 조합(가장 오래 걸림)은 건너뜀
fs.mkdirSync(dir, { recursive: true });
let bad = 0;
let books = 0;
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };
const put = (name, body) => { const file = path.join(dir, name); fs.writeFileSync(file, body); return file; };

/* ---------- 시험할 글 ---------- */
const lines = (n, from = 0) => Array.from({ length: n }, (_, i) => `그는 ${from + i}번째로 창밖을 보았다. 바람이 불었고 나뭇잎이 흔들렸다.`);
const HEADS = {
  화: (n) => `제${n}화 이야기 ${n}`, 장: (n) => `${n}장. 바다`, 숫자: (n) => `${n}`, 영어: (n) => `Chapter ${n}`, 꾸밈: (n) => `■ ${n}화 ■`, 붙음: (n) => `달빛 산책 ${n}화`, 없음: null,
};
const NEWLINES = { 윈도우: '\r\n', 유닉스: '\n' };
const story = (head, count = 4) => (head ? Array.from({ length: count }, (_, i) => [head(i + 1), '', ...lines(12, i * 12), '', '']).flat() : lines(40)).join('\n');
/** 80칸에서 끊은 글 */
const wrapped = (text) => text.split('\n').flatMap((line) => { const out = ['']; for (const word of line.split(' ')) { if ((`${out.at(-1)} ${word}`).length > 38) out.push(word); else out[out.length - 1] = out.at(-1) ? `${out.at(-1)} ${word}` : word; } return out; }).join('\n');
const cp949 = (text) => execFileSync('python3', ['-c', 'import sys;sys.stdout.buffer.write(sys.stdin.buffer.read().decode("utf-8").encode("cp949","replace"))'], { input: text, maxBuffer: 1e9 });
const CODES = { utf8: (t) => Buffer.from(t), utf8표시: (t) => Buffer.from(`\ufeff${t}`), 옛한글: cp949, utf16: (t) => Buffer.from(`\ufeff${t}`, 'utf16le') };

/** 책 여러 권을 한 번에 검사 */
function judge(files) {
  for (const [name, file] of files) {
    let said = '';
    try { said = execFileSync('java', ['-jar', jar, file], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { said = `${e.stdout}${e.stderr}`; }
    check(`${name}: 공식 검사`, /0 fatals \/ 0 errors \/ 0 warnings/.test(said), said.split('\n').filter((l) => /^(ERROR|FATAL|WARNING)/.test(l)).slice(0, 3).join(' '));
  }
}
const inside = (file, name) => execFileSync('unzip', ['-p', file, name], { maxBuffer: 1e9 }).toString();
const textOf = (file) => execFileSync('python3', ['-c', 'import sys,zipfile,re,html\nz=zipfile.ZipFile(sys.argv[1])\nprint("\\n".join(html.unescape(re.sub(r"<[^>]+>","",z.read(n).decode())) for n in sorted(z.namelist()) if re.search(r"/c\\d+.*xhtml",n)))', file], { maxBuffer: 1e9 }).toString();
const squash = (text) => text.replace(/\s/g, '');

(async () => {
  const browser = await chromium.launch();
  const open = async (options = { viewport: { width: 1280, height: 860 } }) => {
    const page = await (await browser.newContext({ ...options, acceptDownloads: true })).newPage();
    page.on('pageerror', (e) => check('화면 오류 없음', false, e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    await page.waitForSelector('.pt.is-ready');
    return page;
  };
  const page = await open();
  const home = async (p = page) => { if (await p.isVisible('#work')) { await p.click('#other'); await p.click('#askGo'); } };
  const load = async (files, how = 'one', p = page) => {
    await home(p);
    await p.setInputFiles('#file', files);
    if (Array.isArray(files) && files.length > 1) { await p.waitForSelector('#ask[open]'); await p.check(`#ask input[value="${how}"]`); await p.click('#askGo'); }
    await p.waitForFunction(() => !document.querySelector('#busy').open && (!document.querySelector('#work').hidden || !document.querySelector('#why').hidden || document.querySelector('#done').open), null, { timeout: 120000 });
  };
  const toc = (p = page) => p.evaluate(() => [...document.querySelectorAll('#toc li button')].map((b) => b.firstChild.data));
  const save = async (kind = 'epub', p = page) => {
    await p.click('#save');
    await p.check(`#ask input[value="${kind}"]`);
    const [got] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#askGo')]);
    books += 1;
    const file = path.join(dir, `out-${books}-${got.suggestedFilename()}`);
    await got.saveAs(file);
    await p.click('#doneClose');
    return file;
  };
  const queue = [];

  /* ---------- 제목 모양 × 글자 부호 × 줄바꿈 × 끊긴 줄 ---------- */
  for (const [head, of] of Object.entries(part === 'rest' ? {} : HEADS)) for (const [code, encode] of Object.entries(CODES)) for (const [end, mark] of Object.entries(NEWLINES)) for (const cut of [false, true]) {
    const tag = `${head}~${code}~${end}~${cut ? '끊긴 줄' : '보통'}`;
    try {
      const raw = story(of);
      await load(put(`글-${head}.txt`, encode((cut ? wrapped(raw) : raw).replace(/\n/g, mark))));
      const names = await toc();
      check(`${tag}: 목차`, names.length === (of ? 4 : 1), names.join('|'));
      const file = await save();
      const got = squash(textOf(file));
      check(`${tag}: 글이 다 들어감`, lines(of ? 48 : 40).every((line) => got.includes(squash(line))), got.slice(0, 80));
      if (code === 'utf8' && end === '유닉스') queue.push([tag, file]);
    } catch (e) { check(`${tag}: 끝까지`, false, e.message.split('\n')[0]); }
  }
  judge(queue.splice(0));

  /* ---------- 나누는 방법 ---------- */
  await load(put('방법.txt', `${story(HEADS.화)}\n\n\n\n이야기 하나 더\n${lines(5).join('\n')}`));
  for (const way of ['number', 'gap', 'word', 'none', 'auto']) {
    await page.selectOption('#way', way);
    if (way === 'word') { await page.fill('#word', '이야기'); await page.press('#word', 'Tab'); }
    await page.waitForTimeout(120);
    const names = await toc();
    const want = { number: 4, gap: 1, word: 2, none: 1, auto: 4 }[way]; // 숫자로 시작하는 줄이 없으면 그대로 둠
    check(`나누기 ${way}`, way === 'gap' ? names.length >= 2 : names.length === want, names.join('|'));
    queue.push([`나누기 ${way}`, await save()]);
  }

  await load(put('빈줄없음.txt', story((n) => `${n}. 바다`).replace(/\n{2,}/g, '\n')));
  await page.selectOption('#way', 'gap');
  check('못 나누면 고른 방법도 되돌아감', (await page.inputValue('#way')) === 'auto' && (await toc()).length === 4, await page.inputValue('#way'));

  /* ---------- 누른 줄의 단추가 아래 띠에 안 가림 (화면 높이마다) ---------- */
  for (const [width, height] of [[1280, 640], [1280, 720], [1280, 800], [1920, 1080], [820, 1100], [768, 900]]) {
    await page.setViewportSize({ width, height });
    for (const n of [0, 3]) {
      await page.locator('#page [data-i]').nth(n).click();
      const seen = await page.evaluate(() => ['cutHere', 'dropHere', 'spotClose'].every((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.top + 3, r.bottom - 3].every((y) => document.getElementById(id).contains(document.elementFromPoint(r.x + r.width / 2, y))); }));
      check(`${width}×${height} ${n}번째 줄: 단추가 다 보임`, seen);
      await page.click('#spotClose');
    }
  }
  await page.setViewportSize({ width: 1280, height: 860 });

  /* ---------- 책 모양 × 표지 ---------- */
  await page.click('#cover');
  const looks = await page.locator('#covers button').count();
  for (let i = 0; i < looks; i += 1) {
    if (!(await page.isVisible('#covers'))) { await page.click('#cover'); await page.waitForTimeout(250); }
    if (/사진/.test(await page.locator('#covers button').nth(i).textContent())) continue;
    await page.locator('#covers button').nth(i).click();
    await page.waitForTimeout(250);
    queue.push([`표지 ${i + 1}`, await save()]);
  }
  check('표지 없이도 저장', !execFileSync('unzip', ['-l', queue.at(-1)[1]]).toString().includes('cover.'));
  for (const [end, type] of [['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]) {
    const bytes = Buffer.from(await page.evaluate((t) => new Promise((ok) => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#357'; x.fillRect(0, 0, 900, 700); c.toBlob((b) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }, t); }), type), 'base64');
    await page.setInputFiles('#coverFile', put(`표지.${end}`, bytes));
    await page.waitForTimeout(500);
    for (const [i, kind] of [[0, '제목과'], [1, '사진만']]) {
      if (!(await page.isVisible('#covers'))) { await page.click('#cover'); await page.waitForTimeout(250); }
      await page.locator('#covers button', { hasText: /내 사진/ }).nth(i).click();
      await page.waitForTimeout(250);
      queue.push([`표지 사진 ${end} ${kind}`, await save()]);
    }
  }
  for (const [name, keys, extra] of [['모두 켬', ['indent', 'gap', 'both', 'colophon'], { publisher: '봄 & 여름', isbn: '979-11-00000-00-7 03810' }], ['모두 끔', [], {}], ['판권만', ['colophon'], {}], ['틀린 ISBN', ['colophon'], { isbn: '12345' }]]) {
    await page.click('#shape');
    for (const key of ['indent', 'gap', 'both', 'colophon']) await page.setChecked(`#ask input[name="${key}"]`, keys.includes(key));
    for (const [key, value] of Object.entries({ publisher: '', isbn: '', ...extra })) if (keys.includes('colophon')) await page.fill(`#ask input[name="${key}"]`, value);
    await page.click('#askGo');
    if (extra.isbn && extra.isbn.length < 13) { check('틀린 ISBN: 창에 남아 고칠 수 있음', await page.isVisible('#ask input[name="isbn"]')); await page.fill('#ask input[name="isbn"]', ''); await page.click('#askGo'); }
    const file = await save();
    queue.push([`모양 ${name}`, file]);
    check(`모양 ${name}: 판권`, execFileSync('unzip', ['-l', file]).toString().includes('colophon') === keys.includes('colophon'));
    if (extra.isbn) check(`모양 ${name}: ISBN`, /urn:isbn:9791100000007/.test(inside(file, 'OEBPS/content.opf')) === (extra.isbn.length >= 13));
  }
  judge(queue.splice(0));

  /* ---------- 손으로 고치기 ---------- */
  await load(put('고치기.txt', story(HEADS.화)));
  const line = (n) => page.locator('#page [data-i]').nth(n);
  await line(3).click();
  await page.click('#cutHere');
  await page.fill('#ask input[name="title"]', '새로 나눈 <장> & 끝');
  if (await page.isVisible('#ask input[name="own"]')) await page.uncheck('#ask input[name="own"]');
  await page.click('#askGo');
  check('누른 줄에서 장을 나눔', (await toc()).length === 5 && (await toc())[1] === '새로 나눈 <장> & 끝', (await toc()).join('|'));
  await page.click('#toast button');
  check('나눈 것을 되돌림', (await toc()).length === 4);
  await page.click('#next');
  await page.click('#rename');
  await page.fill('#ask input[name="title"]', '둘째 이야기');
  await page.selectOption('#ask select[name="level"]', '2');
  await page.click('#askGo');
  check('장 제목을 고침', (await toc())[1] === '둘째 이야기');
  await page.click('#next');
  await page.click('#merge');
  check('앞 장에 붙임', (await toc()).length === 3);
  await page.click('#dropAll');
  check('이 장 빼기', (await toc()).length === 2);
  await page.click('#toast button');
  check('뺀 장을 되돌림', (await toc()).length === 3);
  const count = await page.locator('#page [data-i]').count();
  await line(1).click();
  await page.click('#dropHere');
  check('한 줄을 뺌', (await page.locator('#page [data-i]').count()) === count - 1);
  await page.fill('#title', '따옴표 "와" & <꺾쇠>');
  await page.fill('#author', '김 & 이');
  const fixed = await save();
  check('고친 제목이 책에 들어감', inside(fixed, 'OEBPS/nav.xhtml').includes('둘째 이야기'));
  queue.push(['손으로 고친 책', fixed]);
  const txt = fs.readFileSync(await save('txt'), 'utf8');
  check('TXT 로도 저장', txt.includes('둘째 이야기') && txt.includes('창밖을'));
  await page.fill('#title', '');
  await page.click('#save');
  check('제목이 없으면 알림', /책 제목/.test(await page.textContent('#toast')) && !(await page.isVisible('#ask')));

  /* ---------- 만든 책을 다시 넣기 ---------- */
  await load(fixed);
  const again = await toc();
  check('만든 책을 다시 열면 목차가 같음', again.length >= 3 && again.includes('둘째 이야기'), again.join('|'));
  check('다시 열면 제목·지은이가 같음', (await page.inputValue('#title')) === '따옴표 "와" & <꺾쇠>' && (await page.inputValue('#author')) === '김 & 이');
  const second = await save();
  check('다시 저장해도 글이 같음', squash(textOf(second)).includes(squash(lines(1, 20)[0])));
  queue.push(['다시 만든 책', second]);

  /* ---------- 여러 파일 ---------- */
  const three = [1, 2, 10].map((n) => put(`연재 ${n}권.txt`, story((k) => `제${(n - 1) * 4 + k}화`)));
  await load(three);
  check('세 파일을 이름 차례로 한 권으로', (await toc()).length === 15 && (await toc())[5] === '2권' && (await toc())[6] === '제5화' && (await toc())[11] === '제37화', (await toc()).join('|'));
  queue.push(['합친 책', await save()]);
  await page.setInputFiles('#file', []); // '파일 더 넣기'
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#more')]);
  await chooser.setFiles(put('덧붙임.txt', lines(5).join('\n')));
  await page.waitForFunction(() => document.querySelectorAll('#toc li').length === 16, null, { timeout: 20000 }).then(() => check('파일을 뒤에 이어 붙임', true), () => check('파일을 뒤에 이어 붙임', false));
  await load(three, 'each');
  const [each] = await Promise.all([page.waitForEvent('download'), page.click('#doneSave')]);
  const zip = path.join(dir, 'each.zip');
  await each.saveAs(zip);
  const many = path.join(dir, 'each');
  fs.rmSync(many, { recursive: true, force: true });
  execFileSync('python3', ['-c', 'import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zip, many]);
  check('파일마다 한 권씩', fs.readdirSync(many).length === 3, fs.readdirSync(many).join());
  for (const name of fs.readdirSync(many)) queue.push([`한 권씩 ${name}`, path.join(many, name)]);
  await page.click('#doneClose');
  judge(queue.splice(0));

  /* ---------- 드문 글 ---------- */
  const odd = {
    '한줄.txt': '한 줄뿐인 글', '긴한줄.txt': '가나다 '.repeat(200000), '제어문자.txt': '제1화\n가\u000b나\n<script>alert(1)</script>&amp;\n제2화\n]]> --> 끝', '이모지.txt': '제1화 😀\n👨‍👩‍👧 가족\n𠮷野家\n제2화 ❤️\n끝', '옛한글.txt': '나랏〮말〯ᄊᆞ미〮\n듕귁에〮달아〮', '자모풀림.txt': '제1화 바다\n가을'.normalize('NFD'),
    '일본어.txt': '第一話\nこれは日本語の文章です。\n第二話\nおわり', '장많음.txt': story(HEADS.화, 1500), '목차만.txt': '제1화\n제2화\n제3화', '빈줄많음.txt': `${'\n'.repeat(300)}가${'\n'.repeat(300)}나`, '표시.md': '# 큰 제목\n본문\n## 작은 제목\n본문',
  };
  for (const [name, text] of Object.entries(odd)) {
    try { await load(put(name, text)); check(`${name}: 열림`, await page.isVisible('#work'), await page.textContent('#why')); queue.push([name, await save()]); } catch (e) { check(`${name}: 끝까지`, false, e.message.split('\n')[0]); }
  }
  for (const [name, bytes] of [['빈것.txt', Buffer.alloc(0)], ['사진.jpg', Buffer.from([255, 216, 255, 224, 0, 16])], ['깨짐.epub', Buffer.from('PK\x03\x04mimetypeapplication/epub+zip깨짐')], ['깨짐.hwp', Buffer.from('HWP Document File V3.00 깨짐')], ['이진.txt', Buffer.from(Array.from({ length: 900 }, (_, i) => (i * 7919) % 256))]]) {
    await load(put(name, bytes));
    const why = await page.textContent('#why');
    check(`${name}: 까닭을 우리말로 알림`, /[가-힣]{4}/.test(why) && !(await page.isVisible('#work')), why);
  }
  judge(queue.splice(0));

  /* ---------- 한글·워드·PDF·EPUB 문서 ---------- */
  for (const name of docs ? fs.readdirSync(docs).filter((x) => /\.(hwpx?|docx|pdf|epub)$/i.test(x)) : []) {
    if (/^빈/.test(name)) { await load(path.join(docs, name)); check(`${name}: 속이 비었다고 알림`, /빈|비었/.test(await page.textContent('#why')) && !(await page.isVisible('#work'))); continue; }
    try { await load(path.join(docs, name)); check(`${name}: 열림`, await page.isVisible('#work'), await page.textContent('#why')); console.log('    ', (await toc()).slice(0, 8).join(' | ')); queue.push([name, await save()]); } catch (e) { check(`${name}: 끝까지`, false, e.message.split('\n')[0]); }
  }
  judge(queue.splice(0));

  /* ---------- 휴대폰 ---------- */
  for (const width of [390, 320]) {
    const phone = await open({ viewport: { width, height: 740 }, hasTouch: true, isMobile: true });
    await phone.tap('#sample');
    await phone.waitForSelector('#work:not([hidden])');
    await phone.tap('#cover');
    await phone.waitForSelector('#covers button');
    check(`휴대폰 ${width}: 옆으로 안 넘침`, await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await phone.locator('#toc button').nth(2).tap();
    await phone.locator('#page [data-i]').nth(1).tap();
    check(`휴대폰 ${width}: 줄을 누르면 할 일이 나옴`, await phone.isVisible('#cutHere'));
    check(`휴대폰 ${width}: 할 일 단추가 아래 단추에 안 가림`, await phone.evaluate(() => { const r = document.getElementById('spotClose').getBoundingClientRect(); return document.getElementById('spotClose').contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 3)); }));
    await phone.screenshot({ path: path.join(dir, `phone-${width}.png`) });
    queue.push([`휴대폰 ${width}`, await save('epub', phone)]);
    await phone.context().close();
  }
  judge(queue.splice(0));
  await browser.close();
  console.log(`나쁨 ${bad}개, 책 ${books}권`);
  process.exit(bad ? 1 : 0);
})();
