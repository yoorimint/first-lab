// 마인드맵 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/mind_walk.cjs <주소> <열어 볼 파일 폴더> <결과 폴더> [keys|phone|drag|recall|save|files|keep]
// files: 폴더에 든 진짜 XMind·FreeMind 파일을 모두 열고, 모든 모양·색으로 그려 겹침과 잘림을 셈 (파일은 저장소에 없음)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : JSON.stringify(more ?? null).slice(0, 700)); };
const PHONE = devices['Galaxy S9+'];
async function open(browser, look = { viewport: { width: 1280, height: 860 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
/** 지금 지도의 글 (글로 고치기 창에서 읽음) */
async function outline(page) {
  await page.click('#outline');
  const text = await page.inputValue('#text');
  await page.click('#writeClose');
  await page.waitForTimeout(120); // 창이 닫히고 자판이 지도로 돌아올 틈
  return text;
}
const SHAPES = { both: '양쪽으로', right: '오른쪽으로', down: '아래로 (조직도)', list: '목록처럼' };
const THEMES = { line: '가지 색', box: '상자', soft: '옅은 색', mono: '흑백 (인쇄)' };
async function dressAs(page, shape, theme = 'line') {
  await page.click('#shape');
  const press = (name) => page.locator('#looks button', { hasText: name }).first().click();
  await press(SHAPES[shape]); await press(THEMES[theme]);
  check('고른 모양이 눌려 보임', await page.locator('#looks button[aria-pressed=true]').count() >= 2);
  await press('다 골랐어요');
}
const node = (page, text) => page.locator('#view [data-id]').filter({ hasText: text }).first();
const same = (label, now, want) => check(label, now === want, { now, want });
const paste = (page, text) => page.evaluate((words) => { const data = new DataTransfer(); data.setData('text/plain', words); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, text);
async function saved(page, kind, more = async () => {}) {
  await page.click('#save');
  if (await page.locator(`#ask input[value=${kind}]`).count()) await page.check(`#ask input[value=${kind}]`);
  await more();
  if (kind === 'text') { await page.click('#askGo'); await page.waitForSelector('#done[open]'); }
  const got = page.waitForEvent('download', { timeout: 60000 });
  await page.click(kind === 'text' ? '#doneSave' : '#askGo');
  const file = await got;
  const to = path.join(dir, file.suggestedFilename());
  await file.saveAs(to);
  await page.waitForSelector('#done[open]');
  check('저장 창의 닫기가 보임', await page.evaluate(() => { const r = document.querySelector('#doneClose').getBoundingClientRect(); return r.bottom <= innerHeight; }) || page.viewportSize().height < 700, page.viewportSize());
  const info = await page.textContent('#doneInfo');
  await page.click('#doneClose');
  return { to, info, size: statSync(to).size };
}
/** 화면에 그려진 가지끼리 겹치거나 글이 상자 밖으로 나가는지 */
const overlaps = (page) => page.evaluate(() => {
  const all = [...document.querySelectorAll('#view [data-id]')].map((g) => { const r = [...g.querySelectorAll(':scope > rect')].find((el) => el.getAttribute('fill') === 'transparent').getBBox(); return { x: r.x + 4, y: r.y + 4, w: r.width - 8, h: r.height - 8, text: g.textContent.slice(0, 14), out: [...g.querySelectorAll(':scope > text')].some((t) => { const b = t.getBBox(); return b.x < r.x - 1 || b.x + b.width > r.x + r.width + 6 || b.y < r.y - 3 || b.y + b.height > r.y + r.height + 3; }) }; });
  const out = all.filter((one) => one.out).map(({ text }) => `넘침 ${text}`);
  if (all.length < 700) for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) { const [a, b] = [all[i], all[j]]; if (a.x + a.w > b.x + 0.5 && b.x + b.w > a.x + 0.5 && a.y + a.h > b.y + 0.5 && b.y + b.h > a.y + 0.5) out.push(`겹침 ${a.text} / ${b.text}`); }
  return out.slice(0, 5);
});

const PARTS = {
  async keys(browser) { // 자판만으로 만들기
    const { page, close } = await open(browser);
    await page.click('#blank');
    await page.keyboard.type('여행');
    await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type('숙소'); await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); await page.keyboard.type('먹을 것'); await page.keyboard.press('Tab'); await page.keyboard.type('국수'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('두 그릇'); await page.keyboard.press('Enter');
    same('Tab·Enter 로 뻗기', await outline(page), '여행\n  숙소\n  먹을 것\n    국수 ↵ 두 그릇');
    await page.keyboard.type('칼국수'); await page.keyboard.press('Enter');
    same('고른 채 치면 글이 바뀜', await outline(page), '여행\n  숙소\n  먹을 것\n    칼국수');
    await page.keyboard.press('F2'); await page.keyboard.press('End'); await page.keyboard.type('집'); await page.keyboard.press('Escape');
    same('Esc 는 고친 것을 버림', await outline(page), '여행\n  숙소\n  먹을 것\n    칼국수');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    same('빈 가지는 남지 않음', await outline(page), '여행\n  숙소\n  먹을 것\n    칼국수');
    await page.keyboard.press('Delete');
    same('지우기', await outline(page), '여행\n  숙소\n  먹을 것');
    await page.keyboard.press('Alt+ArrowUp');
    same('순서 바꾸기', await outline(page), '여행\n  먹을 것\n  숙소');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    same('두 번 되돌리기', await outline(page), '여행\n  숙소\n  먹을 것\n    칼국수');
    await page.keyboard.press('Control+y');
    same('다시 하기', await outline(page), '여행\n  숙소\n  먹을 것');
    await node(page, '숙소').click(); await page.keyboard.press('Delete'); await page.keyboard.press('Control+z');
    check('되돌리면 되살아난 가지가 골라짐', await page.evaluate(() => document.querySelector('#view [data-id]:has(> rect[stroke="#1746b8"][fill="none"])').textContent) === '숙소');
    await page.waitForTimeout(450); // 두 번 누름으로 여기지 않게
    await node(page, '숙소').click(); await paste(page, '## 첫날\n- 바다\n- 산\n## 둘째 날\n1. 시장');
    same('글을 붙이면 아래로 펼쳐짐', await outline(page), '여행\n  숙소\n    첫날\n      바다\n      산\n    둘째 날\n      시장\n  먹을 것');
    await page.keyboard.press('Control+c'); await node(page, '먹을 것').click(); await page.keyboard.press('Control+v');
    check('가지 복사해 붙이기', (await outline(page)).endsWith('  먹을 것\n    숙소\n      첫날\n        바다\n        산\n      둘째 날\n        시장'), await outline(page));
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowRight');
    // 한글 조합: 입력기가 보내는 순서 그대로
    const cdp = await page.context().newCDPSession(page);
    await node(page, '먹을 것').click();
    await cdp.send('Input.imeSetComposition', { text: 'ㅈ', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '저', selectionStart: 1, selectionEnd: 1 });
    await cdp.send('Input.imeSetComposition', { text: '저녁', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '저녁' });
    await page.keyboard.press('Enter');
    check('한글 첫 자부터 들어감', /\n {2}저녁\n/.test(await outline(page)), await outline(page));
    await node(page, '저녁').dblclick();
    check('두 번 누르면 고치기', await page.locator('.pt.is-writing').count() === 1 && await page.inputValue('#pen') === '저녁');
    await page.keyboard.type('밤참'); await page.locator('#fit').click();
    check('다른 곳을 눌러도 적은 것이 남음', /밤참/.test(await outline(page)));
    for (const shape of ['both', 'right', 'down', 'list']) { // 화살표는 뻗은 쪽이면 아래 가지, 반대면 위 가지
      const go = async (key) => { await page.keyboard.press(key); return page.evaluate(() => document.querySelector('#view [data-id]:has(> rect[stroke="#1746b8"][fill="none"])').textContent); };
      await page.click('#home'); await page.click('#paste'); await page.fill('#text', '가\n  나\n    나1\n    나2\n  다\n    다1\n    다2'); await page.click('#writeGo'); await dressAs(page, shape);
      const at = { both: [['다1', 'ArrowDown', '다2'], ['다2', 'ArrowRight', '다'], ['다2', 'ArrowLeft', '다2'], ['다', 'ArrowRight', '가'], ['다', 'ArrowLeft', '다1'], ['나2', 'ArrowLeft', '나'], ['나', 'ArrowLeft', '가'], ['가', 'ArrowLeft', '다']], right: [['나2', 'ArrowDown', '다1'], ['다', 'ArrowLeft', '가'], ['다2', 'ArrowRight', '다2'], ['나', 'ArrowDown', '다']], down: [['나', 'ArrowRight', '다'], ['나', 'ArrowDown', '나1'], ['나1', 'ArrowDown', '나2'], ['나2', 'ArrowDown', '나2'], ['나2', 'ArrowLeft', '나'], ['나', 'ArrowUp', '가']], list: [['나2', 'ArrowDown', '다'], ['다1', 'ArrowLeft', '다'], ['다', 'ArrowRight', '다1'], ['나', 'ArrowUp', '가']] }[shape];
      for (const [from, key, to] of at) { await page.locator('#view [data-id]').filter({ hasText: new RegExp(`^${from}$`) }).click(); await page.waitForTimeout(420); const now = await go(key); check(`${shape} ${from}에서 ${key}`, now === to, now); }
    }
    await page.click('#outline'); await page.fill('#text', '가\n  나'); await page.press('#text', 'Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('다'); await page.click('#writeGo'); await page.waitForTimeout(120);
    same('글로 볼 때 엔터는 들여쓰기를 이어감', await outline(page), '가\n  나\n  다');
    await page.click('#outline'); await page.fill('#text', '여행\n  숙소'); await page.click('#writeGo'); await page.waitForTimeout(120);
    await node(page, '여행').click(); await page.keyboard.press('Delete');
    check('가운데 주제는 안 지워짐', /지울 수 없어요/.test(await page.textContent('#toast')) && /^여행/.test(await outline(page)));
    same('겹치거나 넘치지 않음', JSON.stringify(await overlaps(page)), '[]');
    await close();
  },
  async typed(browser) { // 글 칸에 손으로 치기: 친 빈칸 그대로 단계가 됨
    const { page, close } = await open(browser);
    await page.click('#paste'); await page.click('#text'); await page.keyboard.type('민법\n  물권\n    점유\n    소유\n  채권\n    계약'); await page.click('#writeGo');
    same('손으로 친 글', await outline(page), '민법\n  물권\n    점유\n    소유\n  채권\n    계약');
    await close();
  },
  async phone(browser) {
    const { page, close } = await open(browser, PHONE);
    await page.locator('#blank').tap(); await page.keyboard.type('장보기'); await page.keyboard.press('Enter');
    await page.locator('#tools button', { hasText: '가지 더하기' }).tap();
    for (const text of ['우유', '달걀', '파']) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }
    const box = await page.locator('#stage').boundingBox();
    await page.touchscreen.tap(box.x + 12, box.y + box.height - 70);
    same('엔터로 줄줄이 적기', await outline(page), '장보기\n  우유\n  달걀\n  파');
    check('넘침 없음', await page.evaluate(() => document.querySelector('#desk').scrollWidth <= innerWidth && [...document.querySelectorAll('#desk button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && (b.offsetHeight >= 44 || !b.offsetHeight))));
    // '한눈에'는 크기 단추에 안 가리고, 처음 열 때는 옆으로 안 잘림
    { const other = await open(browser, PHONE); const q = other.page;
      const spots = () => q.evaluate(() => { const top = document.querySelector('#stage').getBoundingClientRect(); const low = top.bottom; const all = [...document.querySelectorAll('#view [data-id]')].map((g) => g.getBoundingClientRect()); return { side: all.every((r) => r.left >= -1 && r.right <= innerWidth + 1), whole: all.every((r) => r.top >= top.top - 1 && r.bottom <= low + 1) }; });
      for (const name of ['study', 'meeting', 'trip', 'essay']) { await q.click(`[data-sample=${name}]`); check(`${name}: 옆이 안 잘림`, (await spots()).side); await q.click('#fit'); const now = await spots(); check(`${name}: 한눈에`, now.side && now.whole, now); await q.click('#home'); }
      await other.close(); }
    // 길게 눌러 끌기
    const cdp = await page.context().newCDPSession(page);
    const [a, b] = [await node(page, '파').boundingBox(), await node(page, '우유').boundingBox()];
    const [x, y, tx, ty] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(500);
    for (let i = 1; i <= 6; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + ((tx - x) * i) / 6, y: y + ((ty - y) * i) / 6 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    same('길게 눌러 끌어 옮기기', await outline(page), '장보기\n  우유\n    파\n  달걀');
    // 손가락 하나로 밀면 화면이 움직임, 둘로 벌리면 커짐
    const at = () => page.getAttribute('#view', 'transform');
    const was = await at();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 520 }] });
    for (let i = 1; i <= 4; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 60 + i * 15, y: 520 - i * 20 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const moved = await at();
    check('밀어서 옮겨 보기', moved !== was);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: 400 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: 400 }, { x: 200, y: 400 }] });
    for (let i = 1; i <= 4; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120 - i * 10, y: 400 }, { x: 200 + i * 10, y: 400 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check('두 손가락으로 키우기', Number((await at()).match(/scale\((.+?)\)/)[1]) > Number(moved.match(/scale\((.+?)\)/)[1]) * 1.3, [moved, await at()]);
    await close();
  },
  async drag(browser) {
    const { page, close } = await open(browser);
    const text = '가\n  나나\n    다다\n  라라\n  마마';
    for (const shape of ['both', 'right', 'down', 'list']) {
      await page.click('#paste'); await page.fill('#text', text); await page.click('#writeGo');
      await dressAs(page, shape);
      const pull = async (what, to, fx, fy) => { const [a, b] = [await node(page, what).boundingBox(), await node(page, to).boundingBox()]; await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 8 }); await page.mouse.up(); };
      await pull('마마', '다다', 0.5, 0.5);
      same(`${shape}: 다른 가지 속으로`, await outline(page), '가\n  나나\n    다다\n      마마\n  라라');
      const isDown = shape === 'down';
      await pull('라라', '나나', isDown ? 0.08 : 0.5, isDown ? 0.5 : 0.12);
      same(`${shape}: 앞으로`, await outline(page), '가\n  라라\n  나나\n    다다\n      마마');
      await pull('나나', '마마', 0.5, 0.5);
      same(`${shape}: 자기 속으로는 안 감`, await outline(page), '가\n  라라\n  나나\n    다다\n      마마');
      await page.click('#home');
    }
    await close();
  },
  async recall(browser) {
    const { page, close } = await open(browser);
    await page.click('[data-sample=study]');
    await node(page, '필요한 것').click(); await page.keyboard.press(' ');
    check('접으면 수가 보임', /\+3/.test(await page.textContent('#view')) && !/기공/.test(await page.textContent('#view')));
    await page.click('#recall');
    const said = () => page.textContent('#cards output');
    const press = (name) => page.locator('#cards button', { hasText: name }).click();
    check('가리면 글이 안 보임', !/엽록체|기공|포도당/.test(await page.textContent('#view')) && /광합성/.test(await page.textContent('#view')) && /12개 남았/.test(await said()), await page.textContent('#view'));
    const gray = page.locator('#view [data-id]').filter({ has: page.locator('rect[fill="#e3e6ec"]') });
    const n = await gray.count();
    await gray.first().click();
    check('누르면 열림', await gray.count() === n - 1 && /11개 남았/.test(await said()), await said());
    const first = page.locator('#view [data-id]').filter({ hasText: '빛으로 양분' });
    await page.waitForTimeout(450); if (!await first.count()) await gray.first().click(); await page.waitForTimeout(450);
    await page.locator('#view [data-id]').filter({ hasText: /빛|엽록|이산화|포도당|산소|온도|호흡/ }).first().click();
    check('한 번 더 누르면 몰랐던 것', /몰랐던 것 1개/.test(await said()) && await page.locator('#view rect[stroke-dasharray]').count() === 1, await said());
    await page.waitForTimeout(900); await page.reload(); await page.waitForSelector('#mineList button'); await page.locator('#mineList button').first().click(); await page.click('#recall');
    check('다시 열어도 외우던 자리', /몰랐던 것 1개/.test(await said()) && await gray.count() < n, await said());
    await press('몰랐던 것만 다시');
    check('몰랐던 것만 가려짐', await gray.count() === 1 && /1개 남았어요$/.test(await said()), await said());
    await press('모두 가리기');
    check('처음부터', await gray.count() === n);
    await page.locator('#cards button', { hasText: '첫 가지도' }).click();
    check('첫 가지도 가림', await gray.count() === n + 5, [n, await gray.count()]);
    const { to } = await saved(page, 'sheet');
    const words = execFileSync('pdftotext', ['-layout', to, '-']).toString();
    check('빈칸 종이: 가린 글이 PDF 에 없음', /광합성/.test(words) && !/엽록체|필요한 것/.test(words), words);
    await page.locator('#cards button', { hasText: '그만' }).click();
    check('그만두면 접은 것도 그대로', /\+3/.test(await page.textContent('#view')) && /포도당/.test(await page.textContent('#view')));
    await close();
  },
  async save(browser) { // 저장 다섯 × 모양 넷 × 색 넷 × (컴퓨터·휴대폰)
    const photo = path.join(dir, '사진.png');
    execFileSync('convert', ['-size', '600x300', 'gradient:red-blue', photo]);
    for (const [name, look] of [['컴퓨터', undefined], ['휴대폰', PHONE]]) {
      const { page, close } = await open(browser, look);
      await page.click('[data-sample=trip]'); await page.click('#fit');
      await node(page, '우도').click();
      await page.locator('#tools button', { hasText: '꾸미기' }).click(); await page.selectOption('#ask select[name=mark]', 'star'); await page.selectOption('#ask select[name=color]', '4'); await page.fill('#ask textarea', '배는 <9시> & 11시'); await page.click('#askGo');
      await page.setInputFiles('#photo', photo); await page.waitForSelector('#view image');
      const was = await outline(page);
      for (const shape of ['both', 'right', 'down', 'list']) for (const theme of ['line', 'box', 'soft', 'mono']) {
        await dressAs(page, shape, theme);
        same(`${name} ${shape} ${theme}: 겹치거나 넘치지 않음`, JSON.stringify(await overlaps(page)), '[]');
        const label = `${name} ${shape} ${theme}`;
        const png = await saved(page, 'png');
        const [w, h] = execFileSync('identify', ['-format', '%w %h', png.to]).toString().split(' ').map(Number);
        check(`${label}: 그림`, w > 600 && h > 300 && w * h <= 16.1e6, [w, h]);
        if (theme !== 'line' && theme !== 'mono') continue;
        for (const [paper, tiles] of [['a4', '1'], ['a3', '1'], ['a4', '4'], ['a4', '9']]) {
          const pdf = await saved(page, 'pdf', async () => { await page.selectOption('#ask select[name=paper]', paper); await page.selectOption('#ask select[name=tiles]', tiles); });
          const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf.to]).toString())[1]);
          const words = execFileSync('pdftotext', [pdf.to, '-']).toString();
          check(`${label}: PDF ${paper} ${tiles}`, pages <= tiles && (tiles === '1' || pages > 1) && ['성산일출봉', '제주', '충전기'].every((one) => words.replace(/\s/g, '').includes(one)), [pages, words.slice(0, 200)]);
        }
        const svg = readFileSync((await saved(page, 'svg')).to, 'utf8');
        check(`${label}: SVG`, svg.includes('배는 &lt;9시&gt; &amp; 11시') && /href="data:image/.test(svg));
      }
      const md = readFileSync((await saved(page, 'text')).to, 'utf8');
      check(`${name}: 글`, md.includes('제주 2박 3일\n\n- 첫날\n  - ') && md.includes('  - 성산일출봉'), md);
      const { to } = await saved(page, 'xmind');
      await page.click('#home'); await page.setInputFiles('#file', to); await page.waitForSelector('#desk:not([hidden])');
      same(`${name}: XMind 로 저장했다 열면 같음`, await outline(page), was);
      check(`${name}: 메모·사진·표시도`, await page.locator('#view image').count() === 1 && /★ 우도/.test(await page.textContent('#view')) && /11시/.test(await page.textContent('#view')));
      const inside = execFileSync('/usr/bin/python3', ['-I', '-c', 'import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; d=json.loads(z.read("content.json")); print(len(z.namelist()), d[0]["rootTopic"]["title"])', to]).toString();
      check(`${name}: XMind 속`, /^4 제주/.test(inside), inside);
      await close();
    }
  },
  async files(browser) {
    const { page, close } = await open(browser);
    const list = existsSync(from) ? readdirSync(from).filter((name) => statSync(path.join(from, name)).isFile()) : [];
    check('열어 볼 파일이 있음', list.length > 0);
    for (const name of list) {
      await page.evaluate(() => { document.querySelector('#why').hidden = document.querySelector('#toast').hidden = true; });
      await page.setInputFiles('#file', path.join(from, name));
      await page.waitForTimeout(200);
      await page.waitForFunction(() => !document.querySelector('#busy').open && (document.querySelector('#ask').open || !document.querySelector('#desk').hidden || !document.querySelector('#toast').hidden), null, { timeout: 90000 });
      let many = '';
      if (await page.locator('#ask[open]').count()) { many = await page.textContent('#askTitle'); await page.click('#askGo'); }
      if (await page.locator('#desk:not([hidden])').count()) {
        const text = await outline(page);
        const said = await page.locator('#toast:not([hidden])').count() ? await page.textContent('#toast') : '';
        const out = [];
        for (const shape of ['both', 'right', 'down', 'list']) for (const theme of ['line', 'box']) { await dressAs(page, shape, theme); out.push(...await overlaps(page)); }
        check(`${name}: 가지 ${text.split('\n').length}개, 사진 ${await page.locator('#view image').count()}장 ${many} ${said}`, !out.length && text.length > 1, out);
        await page.waitForTimeout(700);
        await page.click('#home');
      } else check(`${name}: ${await page.textContent('#toast')}`, /깨진|암호|아니|만든/.test(name + await page.textContent('#toast')));
    }
    await close();
  },
  async keep(browser) { // 나갔다 와도 그대로
    const { page, close } = await open(browser);
    await page.click('[data-sample=meeting]'); await node(page, '예산').click(); await page.keyboard.type('예산: 500만 원'); await page.keyboard.press('Enter');
    await page.waitForTimeout(900); await page.reload(); await page.waitForSelector('#mineList button');
    await page.locator('#mineList button').first().click();
    check('다시 열면 그대로', /예산: 500만 원/.test(await outline(page)));
    await page.click('#home'); await page.click('#blank'); await page.keyboard.press('Escape'); await page.click('#home');
    check('빈 것은 안 쌓임', await page.locator('#mineList li').count() === 1);
    await page.locator('#mineList li button').nth(1).click(); await page.click('#askGo');
    await page.waitForFunction(() => document.querySelector('#mine').hidden);
    check('지우기', true);
    writeFileSync(path.join(dir, '아무거나.bin'), Buffer.from([0, 1, 2, 3, 0, 9]));
    await page.setInputFiles('#file', path.join(dir, '아무거나.bin')); await page.waitForSelector('#toast:not([hidden])');
    check('아닌 파일은 까닭을 알려 줌', /열지 못했어요/.test(await page.textContent('#toast')));
    await page.click('#paste'); await page.fill('#text', Array.from({ length: 3500 }, (_, i) => `- ${i}`).join('\n')); await page.click('#writeGo');
    check('너무 길면 어디까지 넣었는지 계속 보임', /3000개만/.test(await page.textContent('#cut')) && await page.locator('#cut').isVisible());
    await page.click('#home');
    await page.click('#paste'); await page.fill('#text', '   '); await page.click('#writeGo');
    check('빈 글', /적거나 붙여넣어/.test(await page.textContent('#toast')));
    await close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(PARTS)) {
    if (only && only !== name) continue;
    try { await run(browser); } catch (e) { check(`${name} 끝까지`, false, e.stack); }
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}가지` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
