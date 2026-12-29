// 휴대폰↔컴퓨터 보내기 전체 조합 시험: 두 브라우저를 실제로 이어 보내고, 받은 파일을 바이트까지 견줌
//   LC_ALL=C.UTF-8 node automation/send_walk.cjs <주소> [결과 폴더]
// 잇는 길(QR·번호) × 기기 짝 × 방향 × 드문 파일 + 그만두기·끊김·새로고침·기억하기·막힌 길·저장 갈래
const { createHash } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium, devices } = require('playwright');

const url = process.argv[2] ?? 'http://127.0.0.1:8899/send-files/';
const out = process.argv[3] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'send-'));
fs.mkdirSync(out, { recursive: true });
const live = !/127\.0\.0\.1/.test(url);
let bad = 0;
const check = (ok, what, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', what, more); };
const hash = (data) => createHash('sha256').update(data).digest('hex');
const junk = (n, seed = 1) => { const b = Buffer.alloc(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; } return b; };

const IPHONE = devices['iPhone 13'];
const SCREENS = {
  pc: { viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  phone: { ...devices['Galaxy S9+'], deviceScaleFactor: 1 },
  small: { ...devices['Galaxy S9+'], viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 },
  iphone: { viewport: IPHONE.viewport, userAgent: IPHONE.userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
};

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  const open = async (screen, { to = url, before = '', context = null } = {}) => {
    const home = context ?? await browser.newContext({ ...SCREENS[screen], acceptDownloads: true, locale: 'ko-KR' });
    if (before) await home.addInitScript(before);
    const page = await home.newPage();
    page.errors = [];
    page.on('pageerror', (e) => { if (!/googlesyndication|googletagmanager/.test(e.stack ?? '')) page.errors.push(e.message); }); // 광고 코드는 인터넷이 끊기면 스스로 오류를 냄
    page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).host !== new URL(url).host && !/google|gstatic/.test(r.url())) page.errors.push(`바깥 주소: ${r.url()}`); });
    await page.goto(to);
    await page.waitForSelector('.pt.is-ready');
    return page;
  };
  const $ = (page, id) => page.locator(`#${id}`);
  const text = (page, id) => $(page, id).textContent();
  const toast = (page) => page.evaluate(() => (document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent) + document.getElementById('oops').textContent);
  /** 번호를 일부러 많이 틀린 뒤 10분 막힘이 남아 다음 시험이 못 이어지지 않게 (12/30 방문자 셋이 막혔음) */
  const forgive = () => { const dir = path.join(os.tmpdir(), 'first-lab-meet'); if (!live && fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.startsWith('miss-')) fs.rmSync(path.join(dir, f)); };
  forgive();
  const codeOf = async (page) => { await page.waitForFunction(() => /^\d{3} \d{3}$/.test(document.getElementById('code').textContent), null, { timeout: 15000 }); return (await text(page, 'code')).replace(' ', ''); };
  const isLinked = (page, ms = 40000) => page.waitForFunction(() => !document.getElementById('linked').hidden && !document.getElementById('linked').classList.contains('is-lost') && /이어졌어요/.test(document.getElementById('who').textContent), null, { timeout: ms }).then(() => true, () => false);
  /** a 가 번호를 보이고 b 가 적음 (또는 QR 주소로 들어감) */
  const join = async (a, b, by = 'code') => {
    if (await $(a, 'mine').isHidden()) await $(a, 'turn').click();
    const code = await codeOf(a);
    if (by === 'qr') { await b.goto('about:blank'); await b.goto(await $(a, 'qr').getAttribute('data-to')); await b.waitForSelector('.pt.is-ready'); } else { if (await $(b, 'theirs').isHidden()) await $(b, 'turn').click(); await $(b, 'digits').fill(code); await $(b, 'join').click(); }
    return await isLinked(a) && await isLinked(b);
  };
  const row = (page, name) => page.locator('#feed li', { hasText: name });
  const arrived = (page, n, ms = 60000) => page.waitForFunction((want) => [...document.querySelectorAll('#feed li:not(.is-mine)')].filter((l) => /저장하기/.test(l.textContent)).length >= want, n, { timeout: ms }).then(() => true, () => false);
  /** 받은 파일 하나를 저장해 내용의 지문 */
  const saved = async (page, name) => { await page.waitForTimeout(250); /* 크롬은 잠깐 새 10개 넘게 내려받으면 막음 */ const [file] = await Promise.all([page.waitForEvent('download'), row(page, name).getByRole('button', { name: /저장하기/ }).click()]); const to = await file.path(); return { name: file.suggestedFilename(), hash: hash(fs.readFileSync(to)) }; };
  const fits = async (page, what) => { const r = await page.evaluate(() => { const small = []; const cut = []; for (const b of document.querySelectorAll('.pt button,.pt input,.pt textarea,.pt a')) { if (!b.offsetParent) continue; const q = b.getBoundingClientRect(); if (q.width < 34 || q.height < 40) small.push(b.textContent || b.id); if (q.right > innerWidth + 1 || q.left < -1) cut.push(b.textContent || b.id); } return { small, cut, over: document.documentElement.scrollWidth - innerWidth, red: [...document.querySelectorAll('.pt .pt-main')].filter((b) => b.offsetParent).map((b) => b.textContent) }; }); check(!r.small.length && !r.cut.length && r.over <= 1 && r.red.length <= 1, `${what}: 넘침·작은 단추 없음, 빨간 단추 하나`, JSON.stringify(r)); };
  const end = async (...pages) => { for (const p of pages) { check(!p.errors.length, '오류 없음', p.errors.join(' | ').slice(0, 300)); await p.context().close(); } };
  const file = (name, buffer, mimeType = 'application/octet-stream') => ({ name, mimeType, buffer });

  /* 기기 짝 × 잇는 길 × 양쪽 방향 */
  const ODD = [
    file('빈 파일.txt', Buffer.alloc(0), 'text/plain'), file('한 글자.txt', Buffer.from('가'), 'text/plain'), file('딱 한 조각.bin', junk(65536, 2)), file('한 조각 더하기 1.bin', junk(65537, 3)),
    file('딱 4MB.bin', junk(4194304, 4)), file('가족 사진 (여름) #1 100%.jpg', junk(300000, 5), 'image/jpeg'), file('이름만있고확장자없음', junk(10, 6)), file('.숨김', junk(11, 7)),
    file(`${'긴이름'.repeat(30)}.pdf`, junk(12, 8), 'application/pdf'), file('흩어진한글'.normalize('NFD') + '.txt', junk(13, 9), 'text/plain'), file('😀 그림.png', junk(14, 10), 'image/png'),
  ];
  for (const [a, b] of [['pc', 'phone'], ['pc', 'iphone'], ['pc', 'small'], ['phone', 'phone'], ['pc', 'pc']]) for (const by of ['code', 'qr']) {
    const what = `${a}→${b} ${by}`;
    const [one, two] = [await open(a), await open(b)];
    if (by === 'code') { await fits(one, `${what} 첫 화면(${a})`); await fits(two, `${what} 첫 화면(${b})`); await one.screenshot({ path: `${out}/start-${a}.png` }); await two.screenshot({ path: `${out}/start-${b}.png` }); }
    const began = Date.now();
    const ok = await join(one, two, by);
    check(ok, `${what}: 이어짐`, `${((Date.now() - began) / 1000).toFixed(1)}초`);
    if (!ok) { console.log(await text(one, 'wait'), await text(two, 'wait')); await end(one, two); continue; }
    check(!two.url().includes('#'), `${what}: 주소에 번호가 안 남음`);
    const list = by === 'code' ? ODD : ODD.slice(5, 7);
    for (const [from, to, way] of [[one, two, '내려'], [two, one, '올려']]) {
      await $(from, 'files').setInputFiles(list);
      check(await arrived(to, list.length), `${what} ${way}: ${list.length}개 다 도착`);
      await from.waitForFunction((n) => [...document.querySelectorAll('#feed li.is-mine')].filter((l) => /잘 도착했어요/.test(l.textContent)).length === n, list.length, { timeout: 10000 }).catch(() => {});
      check((await from.locator('#feed li.is-mine', { hasText: '잘 도착했어요' }).count()) === list.length, `${what} ${way}: 보낸 쪽도 도착을 앎`);
      if (b !== 'iphone' || to === one) for (const f of by === 'code' ? list : list.slice(0, 1)) {
        const got = await saved(to, f.name);
        check(got.hash === hash(f.buffer), `${what} ${way}: ${f.name.slice(0, 20)} 내용이 같음`, got.name.slice(0, 40));
      }
    }
    await fits(one, `${what} 받은 화면(${a})`); await fits(two, `${what} 받은 화면(${b})`);
    if (by === 'code') { await one.screenshot({ path: `${out}/linked-${a}-${b}.png`, fullPage: true }); await two.screenshot({ path: `${out}/linked-${b}.png`, fullPage: true }); }
    await end(one, two);
  }

  /* 동시에 보내기, 큰 파일, 글 */
  let [pc, hand] = [await open('pc'), await open('phone')];
  check(await join(pc, hand), '다시 이어짐');
  const big = [junk(30e6, 21), junk(25e6, 22)];
  await Promise.all([$(pc, 'files').setInputFiles(file('큰 것 내려.bin', big[0])), $(hand, 'files').setInputFiles(file('큰 것 올려.bin', big[1]))]);
  check(await arrived(pc, 1) && await arrived(hand, 1), '양쪽에서 동시에 큰 파일');
  check((await saved(hand, '큰 것 내려.bin')).hash === hash(big[0]) && (await saved(pc, '큰 것 올려.bin')).hash === hash(big[1]), '동시에 보내도 내용이 안 섞임');
  for (const [say, link] of [['안녕하세요\n둘째 줄', null], ['여기 https://first-lab.kr/tools/ 보세요', 'https://first-lab.kr/tools/'], ['www.example.com', 'https://www.example.com/'], ['<img src=x onerror="document.title=1">', null], ['javascript:alert(1)', null]]) {
    const before = await hand.locator('#feed li').count();
    await $(pc, 'words').fill(say); await pc.locator('#note button').click(); await hand.waitForFunction((n) => document.querySelectorAll('#feed li').length > n, before, { timeout: 5000 }).catch(() => {});
    const top = hand.locator('#feed li').first();
    check(await top.locator('.sd-words').textContent() === say && (link ? await top.locator('a').getAttribute('href') === link : await top.locator('a').count() === 0), `글: ${say.slice(0, 24).replace('\n', '⏎')}`);
  }
  await pc.locator('#note button').click(); check(/적어 주세요/.test(await toast(pc)), '빈 글이면 알려 줌');
  /* 그만두기: 보내는 쪽, 받는 쪽. 다음 파일은 멀쩡해야 함 */
  for (const [who, side] of [[pc, '보내는'], [hand, '받는']]) {
    const [a, b] = [`멈출 것 ${side}.bin`, `다음 것 ${side}.bin`];
    const next = junk(200000, 33);
    await $(pc, 'files').setInputFiles([file(a, junk(45e6, 31)), file(b, next)]);
    await row(who, a).getByRole('button', { name: /그만/ }).click({ timeout: 10000 });
    await hand.waitForFunction((name) => [...document.querySelectorAll('#feed li')].some((l) => l.textContent.includes(name) && /저장하기/.test(l.textContent)), b, { timeout: 30000 }).catch(() => {});
    check((await saved(hand, b)).hash === hash(next), `${side} 쪽이 그만둬도 다음 파일은 멀쩡`);
    check(/그만뒀어요|받지 않았어요/.test(await row(pc, a).textContent()) && /그만뒀어요|받지 않았어요/.test(await row(hand, a).textContent()) && !/저장하기/.test(await row(hand, a).textContent()), `${side} 쪽이 그만두면 둘 다 앎`, `${(await row(pc, a).textContent()).slice(-14)} / ${(await row(hand, a).textContent()).slice(-14)}`);
  }
  /* 새로고침 → 저절로 다시. 보내다 끊기면 이어진 뒤 다시 보냄 */
  await hand.reload(); await hand.waitForSelector('.pt.is-ready');
  check(await isLinked(hand) && await isLinked(pc), '새로고침해도 저절로 다시 이어짐');
  const again = junk(48e6, 41);
  await $(pc, 'files').setInputFiles(file('끊긴 것.bin', again));
  await hand.waitForFunction(() => document.querySelector('#feed progress')?.value > 1e6, null, { timeout: 15000 }).catch(() => {});
  await hand.reload(); await hand.waitForSelector('.pt.is-ready');
  check(await arrived(hand, 1, 90000) && (await saved(hand, '끊긴 것.bin')).hash === hash(again), '보내다 끊겨도 이어진 뒤 다시 보내짐');
  /* 보내던 쪽이 새로고침하면 파일을 잃음 → 받는 쪽이 끝없이 기다리지 않고, 둘 다 다시 보내라고 알림 (12/29 방문자) */
  await $(hand, 'files').setInputFiles(file('사라질 것.bin', junk(48e6, 42)));
  await pc.waitForFunction(() => document.querySelector('#feed progress')?.value > 1e6, null, { timeout: 15000 }).catch(() => {});
  await hand.reload(); await hand.waitForSelector('.pt.is-ready'); await isLinked(hand); await isLinked(pc);
  await pc.waitForFunction(() => /오다가 끊겼어요/.test(document.getElementById('feed').textContent), null, { timeout: 5000 }).catch(() => {});
  check(/오다가 끊겼어요/.test(await row(pc, '사라질 것').textContent()) && /끊겼어요. 다시 골라 보내/.test(await row(hand, '사라질 것').textContent()), '보내던 쪽이 새로고침하면 둘 다 다시 보내라고 알림', `${await row(pc, '사라질 것').textContent()} / ${await row(hand, '사라질 것').textContent()}`);
  /* 끊기: 상대도 알고, 받은 것은 남음. 저장 안 한 것이 있으면 치우기 전에 물음 */
  await $(hand, 'files').setInputFiles(file('안 저장한 것.txt', Buffer.from('a'), 'text/plain')); await pc.waitForFunction(() => /안 저장한 것/.test(document.getElementById('feed').textContent) && /저장하기/.test(document.getElementById('feed').textContent)); await pc.waitForTimeout(300);
  await $(hand, 'cut').click(); await pc.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 5000 }).catch(() => {});
  check(await $(pc, 'start').isVisible() && await $(hand, 'start').isVisible() && await $(pc, 'linked').isVisible() && !await $(pc, 'pick').isVisible() && await $(hand, 'linked').isHidden(), '끊으면 둘 다 첫 화면, 받은 것이 있는 쪽에만 남음', await text(pc, 'who'));
  await fits(pc, '끊은 뒤'); await pc.screenshot({ path: `${out}/after-cut.png` });
  await $(pc, 'cut').click(); check(await $(pc, 'ask').isVisible(), '저장 안 한 것이 있으면 물어봄'); await $(pc, 'askCancel').click(); check(await row(pc, '안 저장한 것').isVisible(), '취소하면 남음'); await $(pc, 'cut').click(); await $(pc, 'askGo').click(); check(await $(pc, 'linked').isHidden(), '치우기');
  /* 끊은 뒤 새 번호로 다시 */
  check(await join(pc, hand), '끊은 뒤 새 번호로 다시 이어짐');
  /* 기억하기 → 둘 다 닫았다 열면 저절로 */
  await $(hand, 'keep').click(); await pc.waitForFunction(() => document.getElementById('keep').getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(() => {});
  check(await $(pc, 'keep').getAttribute('aria-pressed') === 'true', '한쪽에서 누르면 둘 다 기억');
  const [pcHome, handHome] = [pc.context(), hand.context()];
  const errors = [...pc.errors, ...hand.errors];
  await pc.close(); await hand.close();
  hand = await open('phone', { context: handHome }); await hand.waitForTimeout(1500); check(/지난번에 이은/.test(await text(hand, 'wait')), '휴대폰: 지난번 기기를 찾는다고 말함', await text(hand, 'wait'));
  pc = await open('pc', { context: pcHome }); check(await isLinked(pc) && await isLinked(hand), '둘 다 열기만 하면 이어짐');
  check(/켜짐/.test(await text(pc, 'keep')), '켜짐이 글로 보임'); await $(pc, 'keep').click(); await hand.waitForFunction(() => document.getElementById('keep').getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(() => {}); for (const p of [pc, hand]) check(await $(p, 'keep').getAttribute('aria-pressed') === 'false' && await p.evaluate(() => JSON.parse(localStorage.getItem('fl-send-friend') ?? 'null') === null), '한쪽에서 끄면 둘 다 잊음');
  pc.errors.push(...errors); await end(pc, hand);

  /* 저장 갈래: 폴더 고르기(이름 겹침), 여럿 내려받기, 아이폰 보내기 창 */
  const folder = `window.showDirectoryPicker = async () => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('받은것', { create: true }); const o = await (await top.getFileHandle('사진.jpg', { create: true })).createWritable(); await o.write('old'); await o.close(); return top; }`;
  const many = [file('사진.jpg', junk(100, 51), 'image/jpeg'), file('사진.jpg', junk(101, 52), 'image/jpeg'), ...Array.from({ length: 12 }, (_, i) => file(`여러 장 ${i + 1}.jpg`, junk(200 + i, 60 + i), 'image/jpeg'))];
  pc = await open('pc', { before: folder }); hand = await open('phone'); await join(pc, hand);
  await $(hand, 'files').setInputFiles(many); check(await arrived(pc, many.length), `${many.length}장 도착`); await fits(pc, '여러 장');
  await $(pc, 'saveAll').click(); await pc.waitForFunction(() => /저장했어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 }).catch(() => {});
  const inside = await pc.evaluate(async () => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('받은것'); const all = {}; for await (const [n, h] of top.entries()) all[n] = (await h.getFile()).size; return all; });
  check(Object.keys(inside).length === many.length + 1 && inside['사진.jpg'] === 3 && inside['사진 (2).jpg'] === 100 && inside['사진 (3).jpg'] === 101, '폴더에 모두 저장, 있던 파일은 안 덮음', JSON.stringify(inside).slice(0, 160));
  check(/'받은것' 폴더에 14개를 저장했어요. 이름이 겹친 2개/.test(await text(pc, 'savedAt')) && await pc.locator('#feed li', { hasText: "'사진 (2).jpg'로 저장했어요" }).count() === 1, '어디에 무슨 이름으로 저장했는지 남음', await text(pc, 'savedAt'));
  await row(pc, '여러 장 12.jpg').getByRole('button', { name: '다시 저장하기' }).click(); await pc.waitForTimeout(300); check(/이미 '받은것' 폴더에/.test(await toast(pc)), '다시 저장하기는 아까 그 폴더를 봄', await toast(pc));
  check(await $(pc, 'gotBar').isHidden() && await $(pc, 'pick').evaluate((b) => b.classList.contains('pt-main')), '다 저장하면 모두 저장 단추가 사라짐');
  await end(pc, hand);
  pc = await open('pc', { before: 'delete window.showDirectoryPicker' }); hand = await open('phone'); await join(pc, hand);
  await $(hand, 'files').setInputFiles(many.slice(0, 4)); await arrived(pc, 4);
  const downs = []; pc.on('download', (d) => downs.push(d.suggestedFilename())); await $(pc, 'saveAll').click(); await pc.waitForTimeout(4500); check(downs.length === 4, '폴더를 못 고르는 브라우저는 차례로 내려받음', downs.join());
  await end(pc, hand);
  // 갤럭시 크롬에도 폴더 창이 있지만 다운로드 폴더를 못 고름 → 쓰지 않고 차례로 (12/29 방문자: 눌러도 아무 일 없음)
  pc = await open('pc'); hand = await open('phone', { before: 'window.showDirectoryPicker = () => new Promise(() => {})' }); await join(pc, hand);
  await $(pc, 'files').setInputFiles(many.slice(0, 4)); await arrived(hand, 4);
  const got = []; hand.on('download', (d) => got.push(d.suggestedFilename())); await $(hand, 'saveAll').click(); await hand.waitForTimeout(4500); check(got.length === 4 && /4개를 저장했어요.*갤러리/.test(await text(hand, 'savedAt')), '갤럭시: 모두 저장하기', `${got.join()} / ${await text(hand, 'savedAt')}`);
  await end(pc, hand);
  const shares = `window.shared = []; navigator.canShare = () => true; navigator.share = async ({ files }) => { window.shared.push(files.map((f) => f.name)); if (window.sayNo) throw new DOMException('x', 'AbortError'); }`;
  pc = await open('pc'); hand = await open('iphone', { before: shares }); await join(pc, hand);
  await $(pc, 'files').setInputFiles(many); await arrived(hand, many.length); await fits(hand, '아이폰 여러 장');
  await hand.evaluate(() => { window.sayNo = true; }); await $(hand, 'saveAll').click(); await hand.waitForTimeout(300); check((await text(hand, 'saveAll')).includes('14개 중 10개'), '아이폰: 창을 닫으면 저장 안 한 것으로', await text(hand, 'saveAll'));
  await hand.evaluate(() => { window.sayNo = false; }); await $(hand, 'saveAll').click(); await hand.waitForTimeout(300); const rest = await text(hand, 'saveAll'); await $(hand, 'saveAll').click(); await hand.waitForTimeout(300);
  check(/4개 모두/.test(rest) && await hand.evaluate(() => window.shared.map((s) => s.length).join()) === '10,10,4' && await $(hand, 'gotBar').isHidden(), '아이폰: 10개씩 나눠 저장', rest);
  await end(pc, hand);

  /* 주소를 나에게 보내기, 복사: 클립보드를 막아 둔 브라우저에서도 */
  hand = await open('iphone', { before: `window.sent = []; navigator.share = async (x) => { window.sent.push(x.url); }` }); await $(hand, 'later').click(); check((await hand.evaluate(() => window.sent.join())) === url, '이 주소 보내 두기'); await end(hand);
  pc = await open('pc'); hand = await open('phone', { before: `navigator.clipboard && (navigator.clipboard.writeText = () => Promise.reject(new Error('no'))); document.addEventListener('copy', () => { window.copied = document.activeElement.value; });` }); await join(pc, hand);
  await $(pc, 'words').fill('복사할 글'); await pc.locator('#note button').click(); await hand.getByRole('button', { name: '복사하기' }).click(); await hand.waitForTimeout(200); check(await hand.evaluate(() => window.copied) === '복사할 글' && /복사했어요/.test(await toast(hand)), '복사하기', await toast(hand)); await fits(hand, '글 받은 화면'); await end(pc, hand);

  /* 막힌 것들 */
  hand = await open('phone');
  await $(hand, 'join').click(); check(/여섯 자리/.test(await toast(hand)), '번호를 덜 적으면 알려 줌');
  await $(hand, 'digits').fill('12-34 5678'); check(await $(hand, 'digits').inputValue() === '123 456', '숫자만 남기고 띄어 적음', await $(hand, 'digits').inputValue());
  await $(hand, 'digits').fill('000000'); await $(hand, 'join').click(); await hand.waitForTimeout(1200); check(/번호를 못 찾았어요/.test(await toast(hand)), '없는 번호', await toast(hand));
  pc = await open('pc'); const once = await codeOf(pc); await join(pc, hand); const third = await open('phone'); await $(third, 'digits').fill(once); await $(third, 'join').click(); await third.waitForTimeout(1200); check(/번호를 못 찾았어요/.test(await toast(third)), '한 번 쓴 번호는 못 씀'); await end(third);
  await end(pc, hand);
  hand = await open('phone'); await hand.context().setOffline(true); await $(hand, 'digits').fill('123456'); await $(hand, 'join').click(); await hand.waitForTimeout(800); check(/인터넷이 끊겼어요/.test(await toast(hand)), '인터넷 끊김', await toast(hand)); await end(hand);
  const wall = `{ const Real = RTCPeerConnection; window.RTCPeerConnection = function () { const p = new Real(); Object.defineProperty(p, 'localDescription', { get() { return { type: 'offer', sdp: (Object.getOwnPropertyDescriptor(Real.prototype, 'localDescription').get.call(p)?.sdp ?? '').replace(/^a=candidate.*\\r\\n/gm, '') }; } }); return p; }; }`;
  pc = await open('pc', { before: wall }); hand = await open('phone', { before: wall }); { const code = await codeOf(pc); await $(hand, 'digits').fill(code); await $(hand, 'join').click(); }
  await Promise.all([pc, hand].map((p) => p.waitForSelector('#stuck:not([hidden])', { timeout: 40000 }).catch(() => {}))); check(await $(pc, 'stuck').isVisible() && await $(hand, 'stuck').isVisible(), '서로 찾았지만 길이 막히면 까닭과 할 일을 알려 줌'); await fits(hand, '막힘'); await hand.screenshot({ path: `${out}/stuck.png` }); await end(pc, hand);
  pc = await open('pc', { before: 'delete window.RTCPeerConnection' }); check(/쓸 수 없어요/.test(await text(pc, 'wait')), '못 쓰는 브라우저면 알려 줌'); await end(pc);
  if (!live) { hand = await open('phone'); for (let i = 0; i < 61; i++) { await $(hand, 'digits').fill(String(100001 + i)); await $(hand, 'join').click(); await hand.waitForFunction(() => !document.getElementById('join').disabled); } check(/10분쯤 막혔어요/.test(await toast(hand)), '번호 짐작을 막음', await toast(hand)); await hand.waitForTimeout(8000); check(/10분쯤 막혔어요/.test(await text(hand, 'oops')), '왜 안 되는지가 사라지지 않음'); await fits(hand, '틀렸을 때'); await hand.screenshot({ path: `${out}/oops.png` }); await end(hand); pc = await open('pc'); hand = await open('phone'); check(await join(pc, hand, 'qr'), '남이 많이 틀려 막혀도 QR 로는 이어짐'); await end(pc, hand); forgive(); }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음', out);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('멈춤', e.stack.slice(0, 900)); process.exit(1); });
