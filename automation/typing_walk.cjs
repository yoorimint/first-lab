// 타자 연습을 끝까지 쳐 봄: LC_ALL=C.UTF-8 node automation/typing_walk.cjs <주소> [사진 넣을 폴더]
// 모든 연습 × 모든 글을 한글 입력기 흉내(자모를 하나씩 조합)로 치고, 시계를 손으로 돌려 타수가 맞는지 견줌
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const { typeKorean } = require('./korean_keys.cjs');

const [url, shots = fs.mkdtempSync(path.join(os.tmpdir(), 'typing-'))] = process.argv.slice(2);
const JS = path.join(__dirname, '../wordpress/themes/first-lab/tools/typing/js');
const SCREENS = { phone: devices['Galaxy S9+'], pc: { viewport: { width: 1280, height: 850 } } };
fs.mkdirSync(shots, { recursive: true });

(async () => {
  const { strokesOf } = await import(path.join(JS, 'hangul.js'));
  const { LONG, STEPS } = await import(path.join(JS, 'texts.js'));
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  let bad = 0;
  const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', name, ok ? '' : more); };

  for (const [screen, view] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...view, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await page.goto(url);
    await page.waitForSelector('.is-ready');
    const cdp = await context.newCDPSession(page);
    let gap = 100; // 글쇠 하나에 걸리는 시간 → 600타 (시험 컴퓨터가 바쁘면 조금 느려짐)
    const put = async (text) => cdp.send('Input.insertText', { text });
    const type = (text) => typeKorean(cdp, text, () => page.clock.runFor(gap));
    const enter = async () => { await page.keyboard.press('Enter'); };
    const line = () => page.textContent('#line').then((t) => t.replaceAll('␣', ' '));
    const done = () => page.isVisible('#result');
    const shot = (name) => page.screenshot({ path: path.join(shots, `${screen}-${name}.png`) });
    const home = async () => { if (await page.isVisible('#home')) await page.click('#home'); };
    const begin = async (mode, no) => { await home(); await page.click(`[data-mode=${mode}]`); if (no !== undefined) { await page.click(`#askFields input[value="${no}"]`); await page.click('#askGo'); } await page.waitForSelector('#work:not([hidden])'); };
    const result = async () => ({ speed: Number(await page.innerText('#gotSpeed')), more: await page.innerText('#gotMore') });
    const all = async (name, each = (t) => t) => {
      let keys = 0;
      let n = 0;
      for (; !(await done()) && n < 200; n += 1) { const want = await line(); await type(each(want, n)); keys += strokesOf(want).length; if (n === 1) await shot(name); if (n % 2) await enter(); else await put(' '); }
      return { keys, n };
    };

    /* 1. 모든 연습 × 모든 글을 하나도 안 틀리고 */
    const JOBS = [['short'], ['word'], ['english'], ...LONG.map((_, i) => ['long', i]), ...STEPS.map((_, i) => ['step', i])];
    for (const [mode, no] of JOBS) {
      await begin(mode, no);
      const { n } = await all(`${mode}${no ?? ''}`);
      const got = await result();
      check(`${screen} ${mode} ${no ?? ''} ${n}줄`, n > 0 && /100%/.test(got.more) && !/틀린 글쇠/.test(got.more) && got.speed <= 625 && got.speed >= 540, JSON.stringify(got));
    }
    /* 2. 1분: 저절로 멈추고 치던 글자는 틀린 것이 아님 */
    await begin('minute');
    await shot('minute');
    gap = 200; // 300타
    for (let i = 0; !(await done()) && i < 60; i += 1) { const want = await line(); for (const c of want) { if (await done()) break; await type(c); } if (!(await done())) await enter(); }
    const minute = await result();
    check(`${screen} 1분 타수 300 안팎`, Math.abs(minute.speed - 300) <= 12 && /100%/.test(minute.more) && /1분 0초|59초/.test(minute.more), JSON.stringify(minute));
    await shot('result');
    // 치던 띄어쓰기·엔터가 결과를 지우지 않음 (12/30 방문자 두 명)
    await page.keyboard.press('Space'); await enter(); await page.clock.runFor(200);
    check(`${screen} 치던 글쇠가 결과를 안 지움`, await done());
    check(`${screen} 한 번 재면 더 재라고 알려 줌`, /번 더 재면/.test(await page.innerText('#gotSay')), await page.innerText('#gotSay'));
    gap = 100;
    /* 3. 틀리기 */
    await begin('short');
    await all('wrong', (t, n) => (n < 5 ? `뷁${t.slice(1)}` : t));
    const wrong = await result();
    check(`${screen} 틀린 다섯 글자를 셈`, !/100%/.test(wrong.more) && /틀린 글쇠/.test(wrong.more), JSON.stringify(wrong));
    // 지우고 고쳐도 정확도에는 남음
    await begin('short');
    const first = await line();
    await type('뷁'); await type('뷁'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await type(first); await enter();
    for (; !(await done());) { await type(await line()); await enter(); }
    const fixed = await result();
    check(`${screen} 고친 글자도 정확도에 남음`, !/100%/.test(fixed.more), JSON.stringify(fixed));
    // 1분 타수는 쉬어도 시계대로 (12/30 방문자 '친구와 겨룰 때 공평한가')
    await begin('minute'); await type((await line()).slice(0, 12)); await page.clock.runFor(61000);
    check(`${screen} 1분 타수는 쉬어도 끝남`, await done());
    // 띄어쓰기 하나를 빼먹어도 그 한 곳만 틀림
    await begin('short');
    await all('skip', (t, n) => (n === 1 ? t.replace(' ', '') : t));
    const skipped = await result();
    check(`${screen} 띄어쓰기 하나를 빼면 하나만 틀림`, /띄어쓰기 1번\s*$/.test(skipped.more), JSON.stringify(skipped));
    /* 4. 쉬는 시간은 뺌 */
    await begin('short');
    await type(await line()); await enter();
    await page.clock.runFor(60000);
    for (; !(await done());) { await type(await line()); await enter(); }
    const rested = await result();
    check(`${screen} 1분 쉬어도 4초만 셈`, rested.speed > 400, JSON.stringify(rested));
    // 치는 동안 칸이 위아래로 움직이지 않음
    await begin('long', 0);
    const [tops, boards] = [new Set(), new Set()];
    const boardAt = () => page.evaluate(() => Math.round(document.querySelector('#board').getBoundingClientRect().top + scrollY));
    for (; !(await done());) { tops.add(Math.round(await page.evaluate(() => document.querySelector('#typed').getBoundingClientRect().top + scrollY))); if (screen === 'pc') { boards.add(await boardAt()); await type('가'); boards.add(await boardAt()); await page.keyboard.press('Backspace'); } await type(await line()); await enter(); }
    check(`${screen} 치는 칸이 안 움직임`, tops.size === 1 && boards.size <= 1, `${[...tops].join()} / ${[...boards].join()}`);
    // 자리 익히기는 다음 단계로 이어짐
    await begin('step', 1); await all('step'); await page.click('#nextStep');
    check(`${screen} 다음 단계로`, /3단계/.test(await page.textContent('#what')), await page.textContent('#what'));
    await page.click('#quit');
    // 그만둔 단계는 끝낸 것으로 치지 않음 (12/30 방문자)
    await begin('step', 2); await type(await line()); await enter(); await type(await line()); await page.click('#quit');
    check(`${screen} 그만둔 단계`, /가운데 1줄/.test(await page.innerText('#gotName')) && !(await page.isVisible('#nextStep')), await page.innerText('#gotName'));
    await page.click('#home');
    /* 5. 자주 틀리는 글쇠 */
    for (let i = 0; i < 4; i += 1) { await begin('step', 0); await all('weakup', (t) => t.replace(/\S+/g, (w) => `뷁${w.slice(1)}`)); }
    await home();
    check(`${screen} 연습마다 최고 기록`, /1분 타수 \d+타/.test(await page.innerText('#pastSay')) || /짧은 글 \d+타/.test(await page.innerText('#pastSay')), await page.innerText('#pastSay'));
    check(`${screen} 자주 틀리는 글쇠가 뜸`, await page.isVisible('[data-mode=weak]'));
    await shot('home');
    if (await page.isVisible('[data-mode=weak]')) { await begin('weak'); const { n } = await all('weak'); check(`${screen} 자주 틀리는 글쇠 연습`, n > 0 && /100%/.test((await result()).more)); }
    /* 6. 내 글 */
    const MINE = { 보통: '우리 가게는 월요일에 쉽니다.\n문의는 전화로 주세요.', 영어: 'Hello there!\nHow are you?', 부호: '“따옴표”와 말줄임표… 그리고 — 줄표', 이모지: '좋아요 👍 감사합니다 😀', 숫자: '2026-12-30 010-1234-5678', 한줄: '가나다라 '.repeat(80), 붙은글: '가'.repeat(150), 다른말: '日本語 テスト ñ é' };
    for (const [name, text] of Object.entries(MINE)) {
      await home(); await page.click('[data-mode=mine]'); await page.fill('#askFields textarea', text); await page.click('#askGo');
      await page.waitForSelector('#work:not([hidden])');
      const { n } = await all(`mine-${name}`);
      check(`${screen} 내 글 ${name} ${n}줄`, await done() && /100%/.test((await result()).more), JSON.stringify(await result().catch(() => '')));
    }
    await home(); await page.click('[data-mode=mine]'); await page.fill('#askFields textarea', '   '); await page.click('#askGo'); await page.waitForTimeout(50);
    check(`${screen} 빈 글은 시작하지 않음`, await page.isHidden('#work') && await page.isVisible('#askFields textarea'));
    await page.keyboard.press('Escape');
    /* 7. 그만하기·결과 복사·새로고침·지우기 */
    await begin('long', 0); await page.click('#quit');
    check(`${screen} 안 치고 그만하면 처음으로`, await page.isVisible('#start'));
    await begin('long', 0); await type((await line()).slice(0, 12)); await page.click('#quit');
    check(`${screen} 치다 그만하면 결과`, await done() && /100%/.test((await result()).more), JSON.stringify(await result()));
    await page.evaluate(() => { navigator.share = undefined; }); await page.click('#share'); await page.waitForTimeout(50);
    check(`${screen} 결과 복사`, /타자 연습 .*타\/분/.test(await page.evaluate(() => navigator.clipboard.readText())));
    await page.reload(); await page.waitForSelector('.is-ready');
    check(`${screen} 새로고침해도 기록이 남음`, /타/.test(await page.innerText('#past')));
    await page.click('.ty-log summary'); check(`${screen} 지난 기록 목록`, await page.locator('#log li').count() === 10);
    await page.click('#forget'); await page.click('#askGo'); await page.waitForTimeout(50);
    check(`${screen} 기록 지우기`, await page.isHidden('#past') && await page.isHidden('[data-mode=weak]'));
    await page.click('[data-mode=mine]');
    check(`${screen} 기록을 지워도 내 글은 남음`, (await page.inputValue('#askFields textarea')).length > 0);
    check(`${screen} 옆으로 안 넘침`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press('Escape');
    await begin('step', 0); await all('step'); await page.click('#home');
    check(`${screen} 할 차례`, /2단계 할 차례/.test(await page.innerText('#stepNote')), await page.innerText('#stepNote'));
    check(`${screen} 화면 오류 없음`, !errors.length, errors.join(' / '));
    await context.close();
  }
  await browser.close();
  console.log(bad ? `나쁨 ${bad}곳` : '모두 좋음', shots);
  process.exit(bad ? 1 : 0);
})();
