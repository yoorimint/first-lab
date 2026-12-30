// 압축 풀기 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/unzip_walk.cjs <주소> <결과 폴더> [formats|others|names|locks|splits|pack|look|folder|bads|phone]
// 만들 때는 이 컴퓨터의 다른 프로그램(zip·7z·bsdtar·jlha·gcab·genisoimage)으로 만들고, 도구가 만든 것은 그 프로그램들로 풀어 원본과 글자 하나까지 견줌
// others: SAMPLES=<폴더> 를 주면 그 안의 알집·RAR 표본을 모두 열어 봄 (비밀번호는 SAMPLE_PASSWORDS 를 쉼표로)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { download } = require('./download.cjs');

const [url, dir, only] = process.argv.slice(2);
fs.mkdirSync(dir, { recursive: true });
const at = (name) => path.join(dir, name);
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : more); };
const run = (tool, args, cwd = dir) => execFileSync(tool, args, { cwd, maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'pipe'] });
const hash = (data) => crypto.createHash('md5').update(data).digest('hex').slice(0, 10);

/* ---------- 넣을 파일 ---------- */
const SRC = at('원본');
const FILES = {
  '읽어주세요.txt': Buffer.from('안녕하세요. 압축 시험입니다.\n'.repeat(400)),
  '빈파일.dat': Buffer.alloc(0),
  '가족사진/여름/바다.png': null,
  '가족사진/여름/산.png': null,
  '가족사진/메모.txt': Buffer.from('사진 메모'),
  '큰파일.bin': Buffer.alloc(9e6),
};
fs.rmSync(SRC, { recursive: true, force: true });
for (const [name, data] of Object.entries(FILES)) {
  const file = path.join(SRC, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (data) { if (name === '큰파일.bin') { let x = 7; for (let i = 0; i < data.length; i += 4) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; data.writeInt32LE(i < 5e6 ? x : i >> 9, i); } } fs.writeFileSync(file, data); } else execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=${name.includes('산') ? '300x200' : '400x240'}:d=0.04`, '-frames:v', '1', file]);
}
const listAll = (folder, base = folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listAll(path.join(folder, d.name), base) : d.isFile() ? [path.relative(base, path.join(folder, d.name))] : []));
const WANT = Object.fromEntries(listAll(SRC).map((f) => [f.normalize('NFC'), hash(fs.readFileSync(path.join(SRC, f)))]));
const TOPS = fs.readdirSync(SRC);
/** 압축을 이 컴퓨터의 프로그램으로 풀어 { 이름: 지문 } */
function inside(file, { tool = 'bsdtar', password } = {}) {
  const out = at('푼 것'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  if (tool === '7z') run('7z', ['x', '-y', `-p${password ?? ''}`, `-o${out}`, file]);
  else if (tool === 'unzip') run('unzip', ['-q', ...(password ? ['-P', password] : []), file, '-d', out]);
  else run('bsdtar', ['-xf', file, '-C', out]);
  return Object.fromEntries(listAll(out).map((f) => [f.normalize('NFC'), hash(fs.readFileSync(path.join(out, f)))]));
}
const same = (got, want) => { const [a, b] = [JSON.stringify(Object.entries(got).sort()), JSON.stringify(Object.entries(want).sort())]; return a === b; };
const differ = (got, want) => `${Object.entries(want).filter(([k, v]) => got[k] !== v).map(([k]) => k).slice(0, 5)} / 더 있음 ${Object.keys(got).filter((k) => !(k in want)).slice(0, 5)}`;

/* ---------- 화면 ---------- */
async function open(browser, options = { viewport: { width: 1280, height: 860 } }, folder = false) {
  const { defaultBrowserType, ...rest } = options;
  const page = await (await browser.newContext({ ...rest, acceptDownloads: true, locale: 'ko-KR' })).newPage();
  if (!folder) await page.addInitScript(() => { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; });
  page.on('pageerror', (e) => check('화면 오류', false, e.message));
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return page;
}
const quiet = (page) => page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 180000 });
async function choose(page, job, files) {
  if (await page.isHidden('#start')) await page.click('#home');
  const [box] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-start=${job}]`)]);
  await box.setFiles(files);
  await page.waitForTimeout(150);
  await Promise.race([quiet(page), page.waitForSelector('#pwBox[open]', { timeout: 180000 })]);
}
let count = 0;
/** 지금 고른 것을 모두 받아 { 이름: 지문 } */
async function get(page, button = '#go') {
  const got = await download(page, () => page.click(button), 180000);
  const file = at(`받음-${(count += 1)}${path.extname(got.suggestedFilename())}`);
  await got.saveAs(file);
  await page.click('#doneClose');
  return { file, name: got.suggestedFilename(), files: got.suggestedFilename().endsWith('_푼 것.zip') ? inside(file) : { [got.suggestedFilename().normalize('NFC')]: hash(fs.readFileSync(file)) } };
}
const says = (page) => page.innerText('#toast');
const names = (page) => page.evaluate(() => [...document.querySelectorAll('.uz-row button')].map((b) => b.textContent));

const TESTS = {
  /** 다른 프로그램이 만든 모든 형식 → 원본 그대로 */
  async formats(browser) {
    const make = (name, tool, args) => { fs.rmSync(at(name), { force: true }); run(tool, args.map((a) => (a === '@' ? at(name) : a)), SRC); return at(name); };
    const list = [
      ...['Store', 'Deflate', 'Deflate64', 'BZip2', 'LZMA', 'PPMd'].map((m) => make(`${m}.zip`, '7z', ['a', '-tzip', `-mm=${m === 'Store' ? 'Copy' : m}`, '@', '.'])),
      make('info.zip', 'zip', ['-qr', '@', ...TOPS]), make('bsd.zip', 'bsdtar', ['--format', 'zip', '-cf', '@', ...TOPS]), make('jar.zip', 'jar', ['cfM', '@', ...TOPS]),
      ...['LZMA2', 'LZMA', 'PPMd', 'BZip2', 'Deflate', 'Copy'].map((m) => make(`${m}.7z`, '7z', ['a', `-m0=${m}`, '@', '.'])), make('따로.7z', '7z', ['a', '-ms=off', '@', '.']),
      make('b.tar', 'bsdtar', ['-cf', '@', ...TOPS]), make('b.tar.gz', 'bsdtar', ['-czf', '@', ...TOPS]), make('b.tgz', 'bsdtar', ['-czf', '@', ...TOPS]), make('b.tar.bz2', 'bsdtar', ['-cjf', '@', ...TOPS]), make('b.tar.xz', 'bsdtar', ['-cJf', '@', ...TOPS]), make('b.tar.zst', 'bsdtar', ['--zstd', '-cf', '@', ...TOPS]),
      make('b.iso', 'genisoimage', ['-quiet', '-J', '-joliet-long', '-input-charset', 'utf-8', '-o', '@', '.']), make('b.wim', '7z', ['a', '-twim', '@', '.']), make('b.cpio', 'bsdtar', ['--format', 'newc', '-cf', '@', ...TOPS]),
    ];
    const page = await open(browser);
    for (const file of list) {
      const name = path.basename(file);
      await choose(page, 'open', file);
      const opened = await page.isVisible('#opened') && (await page.innerText('#zipName')).startsWith(name.replace(/\.(gz|tgz|bz2|xz|zst)$/, ''));
      if (!opened) { check(`${name}: 열림`, false, await says(page)); continue; }
      const got = await get(page).catch((e) => ({ files: {}, e }));
      check(`${name}: 푼 것이 원본과 같음`, same(got.files, WANT), got.e?.message ?? differ(got.files, WANT));
      await page.locator('.uz-row button', { hasText: '바다.png' }).locator('..').locator('input').check();
      const some = await get(page).catch((e) => ({ files: {}, e }));
      check(`${name}: 하나만 꺼내기`, Object.values(some.files).join() === WANT['가족사진/여름/바다.png'], some.e?.message ?? JSON.stringify(some.files));
    }
    await page.context().close();
    const text = path.join(SRC, '읽어주세요.txt');
    fs.copyFileSync(text, at('readme.txt'));
    const small = [['a.lzh', 'jlha', ['c', '@', at('readme.txt')]], ['a.cab', 'gcab', ['-czn', '@', at('readme.txt')]], ['readme.txt.gz', 'sh', ['-c', `gzip -c "${text}" > "${at('readme.txt.gz')}"`]], ['readme.txt.bz2', 'sh', ['-c', `bzip2 -c "${text}" > "${at('readme.txt.bz2')}"`]]];
    const two = await open(browser);
    for (const [name, tool, args] of small) {
      await choose(two, 'open', make(name, tool, args));
      const got = await get(two).catch((e) => ({ files: {}, e }));
      check(`${name}: 푼 것이 원본과 같음`, Object.values(got.files)[0] === WANT['읽어주세요.txt'], `${got.e?.message ?? JSON.stringify(got.files)} ${await says(two)}`);
    }
    await two.context().close();
  },
  /** 남이 만든 알집·RAR 표본 */
  async others(browser) {
    const from = process.env.SAMPLES;
    if (!from) { console.log('SAMPLES 가 없어 건너뜀'); return; }
    const words = (process.env.SAMPLE_PASSWORDS ?? 'test1234,password').split(',');
    const page = await open(browser);
    const all = listAll(from).filter((f) => /\.(alz|egg|rar|a\d\d|r\d\d)$/i.test(f)).map((f) => path.join(from, f));
    const firsts = all.filter((f) => !/\.(a\d\d|r\d\d)$|\.vol([2-9]|\d\d)\.egg$|\.part([2-9]|\d\d)\.rar$/i.test(f));
    for (const file of firsts) {
      const name = path.basename(file);
      const stem = file.replace(/\.(vol1\.egg|part1\.rar|alz|rar)$/i, '');
      const set = /\.vol1\.egg$|\.part1\.rar$/i.test(file) ? all.filter((f) => f.startsWith(`${stem}.`)) : [file, ...all.filter((f) => f.startsWith(`${stem}.`) && /\.(a|r)\d\d$/i.test(f))];
      await choose(page, 'open', set);
      for (const word of [...words, null]) { if (!(await page.locator('#pwBox[open]').count())) break; if (word === null) { await page.click('#pwCancel'); break; } await page.fill('#pwText', word); await page.press('#pwText', 'Enter'); await page.waitForTimeout(500); await Promise.race([quiet(page), page.waitForSelector('#pwBox[open]')]); }
      if (await page.isHidden('#opened')) { console.log('못 엶', name, await says(page)); continue; }
      const many = await page.locator('.uz-row').count();
      await page.click('#go');
      for (let i = 0; i < 3; i += 1) {
        await page.waitForFunction(() => document.querySelector('#pwBox').open || document.querySelector('#done').open || (!document.querySelector('#busy').open && !document.querySelector('#toast').hidden), null, { timeout: 60000 }).catch(() => {});
        if (!(await page.locator('#pwBox[open]').count())) break;
        await page.fill('#pwText', words[i] ?? 'x'); await page.press('#pwText', 'Enter'); await page.waitForTimeout(300);
      }
      if (await page.locator('#pwBox[open]').count()) { await page.click('#pwCancel'); await quiet(page); }
      const done = await page.locator('#done[open]').count();
      const toast = await page.isVisible('#toast') ? (await says(page)).replace(/\n/g, ' ') : '';
      check(`${name} (${many}개)`, done > 0 && !toast.includes('못 풀었어요'), toast);
      if (done) await page.click('#doneClose');
    }
    await page.context().close();
  },
  /** 한글·이상한 이름 */
  async names(browser) {
    const py = (code, name) => { execFileSync('python3', ['-c', code, at(name)]); return at(name); };
    const PRE = "import sys, zipfile\nz = zipfile.ZipFile(sys.argv[1], 'w')\n";
    // 옛 윈도우 ZIP: 이름을 CP949 바이트로, UTF-8 표시 없이
    const old = py(`${PRE}
class Old(zipfile.ZipInfo):
    def _encodeFilenameFlags(self): return self.filename.encode('cp949'), self.flag_bits
for n in ['한글 문서.txt', '사진/여름휴가.txt', '똠방각하.txt']: z.writestr(Old(n), n)
z.close()`, '옛윈도우.zip');
    const mac = py(`${PRE}
import unicodedata
class Mac(zipfile.ZipInfo):
    def _encodeFilenameFlags(self): return unicodedata.normalize('NFD', self.filename).encode('utf-8'), self.flag_bits
for n in ['한글 문서.txt', '__MACOSX/._한글 문서.txt', '.DS_Store']: z.writestr(Mac(n), n)
z.close()`, '맥.zip');
    const odd = py(`${PRE}
for n in ['../../밖.txt', '/뿌리.txt', 'C:\\\\윈도우\\\\a.txt', 'con.txt', '물음?.txt', '점....txt', 'A.txt', 'a.txt', 'a.txt', '줄\\n바꿈.txt', ' .txt']: z.writestr(zipfile.ZipInfo(n), 'x' + n)
z.close()`, '이상한.zip');
    const page = await open(browser);
    await choose(page, 'open', old);
    check('옛 윈도우 이름', JSON.stringify((await names(page)).sort()) === JSON.stringify(['똠방각하.txt', '여름휴가.txt', '한글 문서.txt']), await names(page));
    const got = await get(page);
    check('받은 ZIP 의 이름도 한글', same(got.files, { '한글 문서.txt': hash('한글 문서.txt'), '사진/여름휴가.txt': hash('사진/여름휴가.txt'), '똠방각하.txt': hash('똠방각하.txt') }), JSON.stringify(got.files));
    await choose(page, 'open', mac);
    check('맥 이름, 찌꺼기 파일은 안 보임', JSON.stringify(await names(page)) === JSON.stringify(['한글 문서.txt'.normalize('NFC')]), JSON.stringify(await names(page)));
    await choose(page, 'open', odd);
    const strange = await get(page);
    const keys = Object.keys(strange.files);
    check('이상한 이름이 모두 풀리고 밖으로 안 나감', keys.length === 11 && keys.every((k) => !/(^|\/)\.\.(\/|$)|^\/|[:*?"<>|\\]/.test(k)), JSON.stringify(keys) + await says(page));
    const many = py(`${PRE}
for i in range(3000): z.writestr('폴더%d/파일 %d.txt' % (i // 1000, i), str(i))
z.close()`, '삼천개.zip');
    await choose(page, 'open', many);
    check('삼천 개: 폴더는 접혀 있음', await page.locator('details[open]').count() === 0 && await page.locator('details').count() === 3);
    await page.locator('.uz-folder').first().click(); await page.waitForTimeout(200);
    check('폴더를 펴면 300개까지', await page.locator('details[open] .uz-row').count() === 300);
    await page.fill('#find', '파일 2999');
    check('이름으로 찾기', JSON.stringify(await names(page)) === '["파일 2999.txt"]', await names(page));
    await page.check('#allBox');
    const one = await get(page);
    check('찾은 것만 골라 받기', one.name === '파일 2999.txt' && one.files[one.name] === hash('2999'), one.name);
    await page.fill('#find', ''); await page.check('#allBox'); await page.uncheck('#allBox');
    const all = await get(page);
    check('삼천 개 모두 받기', Object.keys(all.files).length === 3000, Object.keys(all.files).length);
    await page.context().close();
  },
  /** 비밀번호: 맞음·틀림·한글·그만두기·목록까지 잠김 */
  async locks(browser) {
    const page = await open(browser);
    const seven = (name, word, args) => { fs.rmSync(at(name), { force: true }); if (/[가-힣]/.test(word) && args[0] === '-tzip') run('bsdtar', ['--format', 'zip', '--options', `zip:encryption=${{ '-mem=ZipCrypto': 'zipcrypt', '-mem=AES128': 'aes128' }[args.at(-1)] ?? 'aes256'}`, '--passphrase', word, '-cf', at(name), ...TOPS], SRC); else run('7z', ['a', `-p${word}`, ...args, at(name), '.'], SRC); return at(name); }; // 7z 는 ZIP 에 한글 비밀번호를 못 검
    const list = [];
    for (const [tag, word] of [['영문', 'abc123!@'], ['한글', '비밀번호1']]) for (const [kind, args] of [['옛방식.zip', ['-tzip', '-mem=ZipCrypto']], ['AES256.zip', ['-tzip', '-mem=AES256']], ['AES128.zip', ['-tzip', '-mem=AES128']], ['잠금.7z', []], ['목록도.7z', ['-mhe=on']], ['LZMA잠금.zip', ['-tzip', '-mm=LZMA', '-mem=AES256']]]) list.push([seven(`${tag}-${kind}`, word, args), word]);
    const old = at('한글옛바이트.zip');
    execFileSync('python3', ['-c', `
import sys, zlib, os
# CP949 비밀번호의 옛 ZIP 암호 (국내 프로그램이 만드는 모양)
T=[0]*256
for n in range(256):
    c=n
    for _ in range(8): c=(0xedb88320^(c>>1)) if c&1 else c>>1
    T[n]=c
def crypt(pw, data):
    k=[0x12345678,0x23456789,0x34567890]; out=bytearray()
    def up(b):
        k[0]=T[(k[0]^b)&255]^(k[0]>>8); k[1]=((k[1]+(k[0]&255))*134775813+1)&0xffffffff; k[2]=T[(k[2]^(k[1]>>24))&255]^(k[2]>>8)
    for b in pw: up(b)
    for b in data:
        t=(k[2]|2)&0xffff; out.append(b^(((t*(t^1))>>8)&255)); up(b)
    return bytes(out)
import struct
data='국내 프로그램'.encode(); crc=zlib.crc32(data); name='한글.txt'.encode('cp949')
body=crypt('비밀'.encode('cp949'), os.urandom(11)+bytes([crc>>24])+data)
h=struct.pack('<HHHHHIIIHH',20,1,0,0,33,crc,len(body),len(data),len(name),0)
loc=b'PK\\x03\\x04'+h+name+body
cen=b'PK\\x01\\x02'+struct.pack('<H',20)+h+struct.pack('<HHHII',0,0,0,0,0)+name
open(sys.argv[1],'wb').write(loc+cen+b'PK\\x05\\x06'+struct.pack('<HHHHIIH',0,0,1,1,len(cen),len(loc),0))`, old]);
    for (const [file, word] of list) {
      const name = path.basename(file);
      const hidden = name.includes('목록도');
      await choose(page, 'open', file);
      if (hidden) check(`${name}: 열 때 물음`, await page.isVisible('#pwBox')); else { check(`${name}: 목록은 바로 보임`, await page.isVisible('#opened')); await page.click('#go'); await page.waitForSelector('#pwBox[open]'); }
      await page.fill('#pwText', '틀린것'); await page.press('#pwText', 'Enter');
      await page.waitForFunction(() => document.querySelector('#pwBox').open && document.querySelector('#pwWrong').textContent !== '', null, { timeout: 60000 }).catch(() => {});
      check(`${name}: 틀리면 다시 물음`, (await page.innerText('#pwWrong')).includes('맞지 않아요'), await page.innerText('#pwWrong'));
      await page.fill('#pwText', word); await page.press('#pwText', 'Enter');
      if (hidden) { await page.waitForSelector('#opened:not([hidden])', { timeout: 60000 }).catch(() => {}); await quiet(page); await page.waitForTimeout(100); await page.click('#go'); }
      const wait = page.waitForEvent('download', { timeout: 60000 }); wait.catch(() => {});
      await page.waitForSelector('#done[open]', { timeout: 60000 }).catch(() => {});
      await page.click('#doneSave').catch(() => {});
      const got = await wait.catch(() => null);
      if (got) await got.saveAs(at('잠금푼것.zip'));
      const files = got ? inside(at('잠금푼것.zip')) : {};
      check(`${name}: 맞는 비밀번호로 원본 그대로`, same(files, WANT), got ? differ(files, WANT) : await says(page));
      await page.click('#doneClose').catch(() => {});
    }
    await choose(page, 'open', old);
    await page.click('#go'); await page.waitForSelector('#pwBox[open]'); await page.fill('#pwText', '비밀');
    const got = await download(page, () => page.press('#pwText', 'Enter')).catch(() => null);
    if (got) await got.saveAs(at('국내.txt'));
    check('국내 프로그램의 한글 비밀번호', got?.suggestedFilename() === '한글.txt' && fs.readFileSync(at('국내.txt'), 'utf8') === '국내 프로그램', got?.suggestedFilename() ?? await says(page));
    await page.click('#doneClose').catch(() => {});
    await choose(page, 'open', list[0][0]);
    await page.click('#go'); await page.click('#pwCancel'); await page.waitForTimeout(300);
    check('취소하면 목록으로', await page.isVisible('#opened') && !(await page.locator('dialog[open]').count()));
    await page.context().close();
  },
  /** 나뉜 압축: 모두·빠짐·차례 바뀜 */
  async splits(browser) {
    for (const f of fs.readdirSync(dir)) if (/^조각/.test(f)) fs.rmSync(at(f));
    run('7z', ['a', '-v2m', at('조각.7z'), '.'], SRC); run('sh', ['-c', `cd "${SRC}" && zip -qr - . | split -b 2000000 -d -a 3 --numeric-suffixes=1 - "${at('조각.zip.')}"`]); run('zip', ['-qr', '-s', '2m', at('조각b.zip'), ...TOPS], SRC);
    const sets = { '7z 001': /^조각\.7z\.\d+$/, 'zip 001': /^조각\.zip\.\d+$/, 'zip z01': /^조각b\.z/ };
    const page = await open(browser);
    for (const [name, shape] of Object.entries(sets)) {
      const files = fs.readdirSync(dir).filter((f) => shape.test(f)).map(at);
      for (const [how, list] of [['차례대로', files], ['거꾸로', files.toReversed()]]) {
        await choose(page, 'open', list);
        const got = await get(page).catch((e) => ({ files: {}, e }));
        check(`${name} ${files.length}조각 ${how}`, same(got.files, WANT), got.e ? await says(page) : differ(got.files, WANT));
      }
      for (const [how, list] of [['첫 조각만', files.slice(0, 1)], ['가운데 빠짐', files.filter((_, i) => i !== 1)], ['첫 조각 빠짐', files.slice(1)]]) {
        await choose(page, 'open', list);
        const told = await page.isVisible('#toast') ? await says(page) : await page.innerText('#zipWarn').catch(() => '');
        check(`${name} ${how}: 조각이 모자란 것을 알림`, told.includes('조각') || told.includes('함께 골라'), told);
        const more = page.locator('#toast button:visible, #morePieces:visible').first();
        const [rest] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), more.click()]).catch(() => [null]);
        if (rest) { await rest.setFiles(files.filter((f) => !list.includes(f))); await page.waitForTimeout(150); await quiet(page); }
        const whole = rest ? await get(page).catch((e) => ({ files: {}, e })) : { files: {} };
        check(`${name} ${how}: 나머지를 마저 고르면 풀림`, same(whole.files, WANT), rest ? await says(page) : '단추 없음');
      }
    }
    await page.context().close();
  },
  /** 만들기: 종류 × 비밀번호 × 방식 × 나누기 → 다른 프로그램으로 풀어 견줌 */
  async pack(browser) {
    const page = await open(browser);
    const files = TOPS.filter((f) => !fs.statSync(path.join(SRC, f)).isDirectory()).map((f) => path.join(SRC, f));
    const want = Object.fromEntries(files.map((f) => [path.basename(f), WANT[path.basename(f)]]));
    const [box] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-start=pack]')]);
    await box.setFiles(files);
    await page.waitForSelector('#packing:not([hidden])');
    for (const kind of ['zip', '7z']) for (const word of ['', 'abcd1234!', '한글 비번 12']) for (const strong of kind === 'zip' && word ? ['', '1'] : ['']) for (const limit of kind === 'zip' ? ['0', '10'] : ['0']) {
      await page.selectOption('#packKind', kind); await page.fill('#packPassword', word);
      if (kind === 'zip') await page.selectOption('#packLimit', limit);
      if (kind === 'zip' && word) await page.selectOption('#packStrong', strong);
      const label = `만들기 ${kind} ${word || '비밀번호 없음'} ${strong ? 'AES' : ''} ${limit !== '0' ? `${limit}MB씩` : ''}`;
      const got = await get(page).catch((e) => ({ e }));
      if (got.e) { check(label, false, got.e.message); continue; }
      const back = inside(got.file, { tool: word || kind === '7z' ? '7z' : 'unzip', password: word });
      check(label, same(back, want), differ(back, want));
      if (word && kind === 'zip' && !strong && !/[가-힣]/.test(word)) check(`${label}: 옛 unzip 으로도 열림`, same(inside(got.file, { tool: 'unzip', password: word }), want));
      if (word) { let locked = false; try { inside(got.file, { tool: '7z', password: '아님' }); } catch { locked = true; } check(`${label}: 틀린 비밀번호로는 안 열림`, locked); }
    }
    // 폴더와 나누기
    const three = await open(browser);
    const part = (n, size) => { const f = at(`부분${n}.bin`); fs.writeFileSync(f, crypto.randomBytes(size)); return f; };
    const parts = [part(1, 6e6), part(2, 6e6), part(3, 3e6), part(4, 12e6)];
    const [box2] = await Promise.all([three.waitForEvent('filechooser'), three.click('[data-start=split]')]);
    await box2.setFiles(parts);
    await three.waitForSelector('#packing:not([hidden])');
    await three.selectOption('#packLimit', '10');
    check('너무 큰 파일은 미리 알림', (await three.innerText('#packHint')).includes('부분4'), await three.innerText('#packHint'));
    const all = []; three.on('download', (d) => all.push(d));
    await three.click('#go'); await three.waitForSelector('#done[open]', { timeout: 60000 }); await three.click('#doneSave'); await three.waitForTimeout(3500);
    const back = {};
    for (const [i, d] of all.entries()) { const f = at(`나눔${i}.zip`); await d.saveAs(f); if (i !== 2) check(`나눈 ZIP ${i + 1}: 10MB 안쪽 (혼자 큰 것 빼고)`, fs.statSync(f).size <= 10e6 || Object.keys(inside(f)).length === 1, fs.statSync(f).size); Object.assign(back, inside(f, { tool: 'unzip' })); }
    check('나눈 ZIP 을 모으면 원본 그대로', same(back, Object.fromEntries(parts.map((f) => [path.basename(f), hash(fs.readFileSync(f))]))) && all.length === 3, `${all.length}개 ${all.map((d) => d.suggestedFilename())}`);
    await three.click('#doneClose');
    await three.locator('#packList button').first().click();
    check('빼기', await three.locator('#packList li').count() === 3);
    await three.click('#home'); await three.click('#again');
    check('처음으로 갔다 돌아오기', await three.isVisible('#packing') && await three.locator('#packList li').count() === 3);
    const [dirBox] = await Promise.all([three.waitForEvent('filechooser'), three.click('#moreFolder')]);
    await dirBox.setFiles(path.join(SRC, '가족사진')); await three.waitForTimeout(300);
    check('폴더 넣기는 한 줄로', (await three.innerText('#packList')).includes('가족사진 폴더 (3개)'), await three.innerText('#packList'));
    await three.selectOption('#packLimit', '0');
    const whole = await get(three);
    const inFolder = inside(whole.file, { tool: 'unzip' });
    check('폴더째 압축', Object.keys(inFolder).filter((k) => k.startsWith('가족사진/')).length === 3 && inFolder['가족사진/여름/바다.png'] === WANT['가족사진/여름/바다.png'], Object.keys(inFolder).join());
    await three.context().close(); await page.context().close();
  },
  /** 미리 보기와 압축 속의 압축 */
  async look(browser) {
    const box = at('안쪽'); fs.rmSync(box, { recursive: true, force: true }); fs.mkdirSync(box);
    run('zip', ['-qr', path.join(box, '속.zip'), ...TOPS], SRC); run('7z', ['a', path.join(box, '속의 속.7z'), path.join(box, '속.zip')]);
    fs.copyFileSync(path.join(SRC, '가족사진/여름/바다.png'), path.join(box, '1.png')); fs.copyFileSync(path.join(SRC, '가족사진/여름/산.png'), path.join(box, '2.png'));
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=160x120:d=1', '-f', 'lavfi', '-i', 'sine=d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(box, '3.mp4')]); run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=1', path.join(box, '4.mp3')]);
    execFileSync('python3', ['-c', "import sys; open(sys.argv[1]+'/5.txt','wb').write('옛 한글 글'.encode('cp949')); open(sys.argv[1]+'/6.html','w').write('<script>window.hacked=1</script>'); open(sys.argv[1]+'/7.hwp','wb').write(b'x'*100); open(sys.argv[1]+'/견적서.pdf.exe','wb').write(b'MZ'); open(sys.argv[1]+'/8.svg','w').write('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"20\"><script>window.hacked=1</script></svg>'); open(sys.argv[1]+'/9.pdf','wb').write(b'%PDF-1.4 x'); open(sys.argv[1]+'/깨진.png','wb').write(b'nope')", box]);
    fs.rmSync(at('보기.zip'), { force: true }); run('zip', ['-qr', at('보기.zip'), '.'], box);
    const page = await open(browser);
    await choose(page, 'open', at('보기.zip'));
    check('문서인 척하는 파일을 알림', (await page.innerText('#zipWarn')).includes('견적서.pdf.exe') && await page.locator('em.is-posing').count() === 1, await page.innerText('#zipWarn'));
    const tap = async (name) => { await page.getByRole('button', { name, exact: true }).click(); await quiet(page); await page.waitForTimeout(400); };
    await tap('1.png');
    check('사진 보기', await page.evaluate(() => document.querySelector('#seeBody img').naturalWidth) === 400);
    await page.click('#seeNext'); await page.waitForTimeout(400);
    check('다음 사진', await page.evaluate(() => document.querySelector('#seeBody img').naturalWidth) === 300);
    await page.click('#seePrev'); await page.waitForTimeout(300); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
    check('화살표로 다음', (await page.innerText('#seeName')) === '2.png');
    await page.check('#seePick'); await page.click('#seeClose'); check('보면서 고르기', (await page.innerText('#go')).startsWith('고른 1개')); await tap('2.png'); check('고른 표시가 남아 있음', await page.isChecked('#seePick')); await page.uncheck('#seePick');
    await page.screenshot({ path: at('보기.png') });
    const kept = await Promise.all([page.waitForEvent('download'), page.click('#seeSave')]);
    check('이 파일만 저장', kept[0].suggestedFilename() === '2.png'); await page.click('#doneClose');
    await tap('3.mp4'); check('영상 보기', await page.evaluate(() => document.querySelector('#seeBody video').duration) > 0.9); await page.click('#seeClose');
    await tap('4.mp3'); check('소리 듣기', await page.evaluate(() => document.querySelector('#seeBody audio').duration) > 0.9); await page.click('#seeClose');
    await tap('5.txt'); check('옛 한글 글 읽기', (await page.innerText('#seeBody')).trim() === '옛 한글 글', await page.innerText('#seeBody')); await page.click('#seeClose');
    await tap('6.html'); check('HTML 은 글로만', (await page.innerText('#seeBody')).includes('<script>') && await page.isHidden('#seeTab') && !(await page.evaluate(() => window.hacked))); await page.click('#seeClose');
    await tap('8.svg'); check('SVG 속 프로그램은 안 돎', !(await page.evaluate(() => window.hacked)) && await page.isHidden('#seeTab')); await page.click('#seeClose');
    await tap('9.pdf'); check('PDF 는 새 창 단추', await page.isVisible('#seeTab')); await page.click('#seeClose');
    await tap('견적서.pdf.exe'); check('위험한 파일을 누르면 말림', (await page.innerText('#seeBody')).includes('열지 마세요') && !(await page.locator('#seeSave.pt-main').count())); await page.click('#seeClose');
    for (const name of ['7.hwp', '깨진.png']) { await tap(name); check(`${name}: 못 보여 주는 까닭`, (await page.innerText('#seeBody')).includes('저장해서')); await page.click('#seeClose'); }
    await tap('속의 속.7z'); check('압축 속의 압축', (await page.innerText('#zipName')) === '속의 속.7z');
    await tap('속.zip'); check('속의 속', await page.locator('.uz-row').count() === Object.keys(WANT).length);
    const got = await get(page); check('속의 속을 받으면 원본 그대로', same(got.files, WANT), differ(got.files, WANT));
    await page.click('#up'); await quiet(page); check('바깥으로', (await page.innerText('#zipName')) === '속의 속.7z');
    await page.click('#up'); await quiet(page); check('맨 바깥으로', (await page.innerText('#zipName')) === '보기.zip');
    await choose(page, 'open', [at('보기.zip'), path.join(box, '속.zip')]);
    check('여러 압축을 한꺼번에: 목록', await page.locator('.uz-row').count() === 2);
    const both = await get(page);
    check('여러 압축을 저마다의 폴더로', Object.keys(both.files).length === 13 + Object.keys(WANT).length && both.files['속/읽어주세요.txt'] === WANT['읽어주세요.txt'], Object.keys(both.files).join().slice(0, 500));
    await tap('속.zip'); check('여러 압축에서 하나 열기', await page.locator('.uz-row').count() === Object.keys(WANT).length); await page.click('#up'); check('여러 압축 목록으로', await page.locator('.uz-row').count() === 2);
    await page.context().close();
  },
  /** PC 폴더에 바로 풀기 (고르는 창은 못 누르니 브라우저 안의 비공개 폴더를 건네줌) */
  async folder(browser) {
    run('sh', ['-c', `rm -f "${at('폴더.zip')}"; cd "${SRC}" && zip -qr "${at('폴더.zip')}" .`]); run('sh', ['-c', `rm -f "${at('한폴더.zip')}"; cd "${SRC}" && zip -qr "${at('한폴더.zip')}" 가족사진`]);
    const page = await open(browser, undefined, true);
    await page.evaluate(async () => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('받는곳', { create: true }); window.showDirectoryPicker = async () => top; });
    const tree = () => page.evaluate(async () => {
      const out = {};
      const walk = async (d, p) => { for await (const h of d.values()) { if (h.kind === 'directory') await walk(h, `${p}${h.name}/`); else out[p + h.name] = (await h.getFile()).size; } };
      await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('받는곳'), '');
      return out;
    });
    await choose(page, 'open', at('폴더.zip'));
    check('PC 단추 이름', (await page.innerText('#go')) === '모두 폴더에 풀기' && await page.isVisible('#second'), await page.innerText('#go'));
    await page.click('#go'); await page.waitForTimeout(200); await quiet(page); await page.waitForTimeout(200);
    const first = await tree();
    check('이름의 폴더에 풀림', Object.keys(first).length === Object.keys(WANT).length && first['폴더/큰파일.bin'] === 9e6 && first['폴더/빈파일.dat'] === 0, JSON.stringify(first));
    check('어디에 풀었는지 알림', (await says(page)).includes('받는곳') && (await says(page)).includes('"폴더"'), await says(page));
    await page.click('#go'); await page.waitForTimeout(200); await quiet(page); await page.waitForTimeout(200);
    const again = await tree();
    check('또 풀면 덮어쓰지 않고 (2)', Object.keys(again).length === 2 * Object.keys(WANT).length && again['폴더 (2)/읽어주세요.txt'] > 0, Object.keys(again).join());
    await choose(page, 'open', at('한폴더.zip')); await page.click('#go'); await page.waitForTimeout(200); await quiet(page); await page.waitForTimeout(200);
    check('폴더 하나에 든 것은 폴더를 또 안 만듦', '가족사진/메모.txt' in await tree(), Object.keys(await tree()).join());
    const got = await get(page, '#second'); check('다운로드로 받기', Object.keys(got.files).length === 3);
    await page.locator('.uz-row button', { hasText: '메모.txt' }).locator('..').locator('input').check();
    check('고른 것만', (await page.innerText('#go')) === '고른 1개 폴더에 풀기', await page.innerText('#go'));
    await page.click('#go'); await page.waitForTimeout(200); await quiet(page); await page.waitForTimeout(200);
    check('고른 것만 풀림', '가족사진 (2)/메모.txt' in await tree() && !('가족사진 (2)/여름/산.png' in await tree()), Object.keys(await tree()).join());
    await page.context().close();
  },
  /** 깨진 것·압축이 아닌 것·그만두기 */
  async bads(browser) {
    run('7z', ['a', '-y', at('성한.7z'), '.'], SRC); run('sh', ['-c', `rm -f "${at('성한.zip')}"; cd "${SRC}" && zip -qr "${at('성한.zip')}" .`]);
    const [zip, seven] = [fs.readFileSync(at('성한.zip')), fs.readFileSync(at('성한.7z'))];
    const spoiled = Buffer.from(zip); for (let i = 0; i < 2000; i += 1) spoiled[Math.floor(zip.length / 2) + i] ^= 0x5a;
    const write = (n, d) => { fs.writeFileSync(at(n), d); return at(n); };
    const list = { '빈.zip': write('빈.zip', ''), '글.zip': write('글.zip', '압축이 아닌 글'), '글.txt': write('글.txt', '그냥 글'), '잘린.zip': write('잘린.zip', zip.subarray(0, zip.length / 2)), '잘린.7z': write('잘린.7z', seven.subarray(0, seven.length / 2)), '가짜.alz': write('가짜.alz', 'ALZ\x01garbage'), '가짜.egg': write('가짜.egg', 'EGGAgarbagegarbage'), '가짜.rar': write('가짜.rar', 'Rar!\x1a\x07\x01\x00zzzzzzzz'), '사진.png': path.join(SRC, '가족사진/여름/산.png') };
    const page = await open(browser);
    for (const [name, file] of Object.entries(list)) {
      await choose(page, 'open', file);
      await page.waitForTimeout(150);
      const told = await page.isVisible('#toast') ? await says(page) : await page.isVisible('#zipWarn') ? await page.innerText('#zipWarn') : '';
      check(`${name}: 까닭을 알림`, told.length > 10 && !told.includes('처리하지 못했어요'), told || '아무 말 없음');
      console.log('   ', told.replace(/\n/g, ' '));
      await page.waitForTimeout(100);
      if (await page.isVisible('#toast')) await page.evaluate(() => { document.querySelector('#toast').hidden = true; });
    }
    await choose(page, 'open', write('상한.zip', spoiled));
    await page.click('#go'); await page.waitForSelector('#done[open]');
    check('일부가 깨진 압축: 나머지는 풀고 무엇이 안 됐는지 알림', (await says(page)).includes('1개는 못 풀었어요 (큰파일.bin)'), await says(page));
    await page.click('#doneClose');
    await choose(page, 'open', at('성한.zip')); check('그 뒤에도 멀쩡한 것은 열림', await page.locator('.uz-row').count() === Object.keys(WANT).length);
    const big = at('큰영.bin'); if (!fs.existsSync(big)) fs.writeFileSync(big, crypto.randomBytes(120e6));
    await choose(page, 'pack', big); await page.selectOption('#packKind', '7z'); await page.click('#go'); await page.waitForTimeout(1200);
    await page.click('#busyStop'); await page.waitForTimeout(300);
    check('압축하다 그만두기', await page.isVisible('#packing') && !(await page.locator('dialog[open]').count()));
    await page.selectOption('#packKind', 'zip'); const after = await get(page); check('그만둔 뒤 다시 하면 됨', Object.values(inside(after.file, { tool: 'unzip' }))[0] === hash(fs.readFileSync(big)));
    await page.context().close();
  },
  /** 휴대폰: 넘침 없음, 끝까지 */
  async phone(browser) {
    run('sh', ['-c', `rm -f "${at('폰.zip')}"; cd "${SRC}" && zip -qr "${at('폰.zip')}" .`]);
    for (const name of ['Galaxy S9+', 'iPhone SE']) {
      const page = await open(browser, devices[name]);
      const wide = async (label) => check(`${name} ${label}: 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await wide('처음'); await page.screenshot({ path: at(`폰-${name}-1.png`) });
      await choose(page, 'open', at('폰.zip')); await wide('목록'); await page.screenshot({ path: at(`폰-${name}-2.png`) });
      const small = await page.evaluate(() => [...document.querySelectorAll('#opened button, #opened .uz-tick, .pt-bar button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent));
      check(`${name}: 작은 단추 없음`, !small.length, small);
      const got = await get(page); check(`${name}: 받은 것이 원본과 같음`, same(got.files, WANT), differ(got.files, WANT));
      await choose(page, 'lock', path.join(SRC, '읽어주세요.txt')); await page.fill('#packPassword', 'aaaa1111bbbb'); await wide('압축하기'); await page.screenshot({ path: at(`폰-${name}-3.png`), fullPage: false });
      const made = await get(page); check(`${name}: 비밀번호 걸어 압축`, inside(made.file, { tool: '7z', password: 'aaaa1111bbbb' })['읽어주세요.txt'] === WANT['읽어주세요.txt']);
      await page.context().close();
    }
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, test] of Object.entries(TESTS)) if (!only || only === name) { try { await test(browser); } catch (e) { check(`${name} 끝까지`, false, e.message.slice(0, 600)); } }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
