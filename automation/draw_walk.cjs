// 순서도·약도 도구 전체 조합 시험: 그림 종류 × 도구 × 꾸미기 × 넣는 그림 × 저장 방식 × (휴대폰·PC)
//   LC_ALL=C.UTF-8 node automation/draw_walk.cjs <주소> [사진 둘 폴더]
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright');

const url = process.argv[2] ?? 'http://127.0.0.1:8899/diagram-maker/';
const out = process.argv[3] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'draw-'));
fs.mkdirSync(out, { recursive: true });
let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', what, more); };
const VIEWS = { phone: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }, pc: { viewport: { width: 1200, height: 800 } } };

async function walk(browser, view) {
  const context = await browser.newContext({ ...VIEWS[view], acceptDownloads: true, locale: 'ko-KR' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).host !== new URL(url).host && !/google|gstatic/.test(r.url())) errors.push(`바깥 주소: ${r.url()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  const check = (ok, what, more) => say(ok, `${view} ${what}`, more);
  const $ = (id) => page.locator(`#${id}`);
  const wait = (ms) => page.waitForTimeout(ms);
  /** 간직한 그림 (최근 것) */
  const kept = async () => {
    await wait(900);
    return page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('fl-draw', 1); o.onsuccess = () => { const s = o.result.transaction('boards').objectStore('boards'); const l = s.get('list'); l.onsuccess = () => { const id = l.result?.[0]?.id; if (!id) { ok({ list: [], elements: [] }); return; } const g = s.get(id); g.onsuccess = () => ok({ list: l.result, info: g.result.info, elements: g.result.elements.filter((e) => !e.isDeleted), files: Object.keys(g.result.files) }); }; }; }));
  };
  const box = () => $('board').boundingBox();
  let middle; // 방금 그린 것의 한가운데 (꾸미기 줄이 사라지면 판 높이가 달라져서 화면 자리로 기억)
  const drag = async (x1, y1, x2, y2) => { const b = await box(); middle = [b.x + ((x1 + x2) / 2) * b.width, b.y + ((y1 + y2) / 2) * b.height]; await page.mouse.move(b.x + x1 * b.width, b.y + y1 * b.height); await page.mouse.down(); await page.mouse.move(b.x + ((x1 + x2) / 2) * b.width, b.y + ((y1 + y2) / 2) * b.height, { steps: 4 }); await page.mouse.move(b.x + x2 * b.width, b.y + y2 * b.height, { steps: 4 }); await page.mouse.up(); await wait(120); };
  const tap = async (x, y, n = 1) => { const b = await box(); await page.mouse.click(b.x + x * b.width, b.y + y * b.height, { clickCount: n }); await wait(120); };
  const tool = async (name) => { await page.locator('#tools button', { hasText: name }).first().click(); await wait(80); };
  const fits = async (what) => { const r = await page.evaluate(() => { const seen = (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'; const small = []; const cut = []; for (const b of document.querySelectorAll('.pt button,.pt select,.pt input:not([type=radio]):not([type=checkbox])')) { if (!seen(b) || b.closest('.excalidraw')) continue; const r = b.getBoundingClientRect(); if (r.width < 34 || r.height < 40) small.push(b.textContent || b.id); if (r.right > innerWidth + 1 || r.left < -1) cut.push(b.textContent || b.id); } return { small, cut, over: document.documentElement.scrollWidth - innerWidth }; }); check(!r.small.length && !r.cut.length && r.over <= 1, `${what}: 넘침·작은 단추 없음`, JSON.stringify(r)); };
  const home = async () => { await $('home').click(); await page.waitForSelector('#start:not([hidden])'); };
  const plan = async (kind, text) => { await page.click(`[data-plan=${kind}]`); if (text !== undefined) await $('text').fill(text); await $('make').click(); };
  const ready = async () => { await page.waitForSelector('#desk:not([hidden])'); await page.waitForFunction(() => !document.querySelector('#busy[open]') && document.querySelector('#board canvas')); await wait(500); };
  /** 화면에 그림이 가운데로 크게 보이는지: 그려진 점들의 테두리 (판 크기에 대한 비율) */
  const seen = async (what) => {
    const r = await page.evaluate(() => { const c = document.querySelector('#board canvas.static'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let [x1, y1, x2, y2] = [1e9, 1e9, -1, -1]; for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const i = (y * c.width + x) * 4; if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] < 720) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); } } return { left: x1 / c.width, right: x2 / c.width, top: y1 / c.height, bottom: y2 / c.height }; });
    const [w, h] = [r.right - r.left, r.bottom - r.top];
    check(r.left > 0.01 && r.right < 0.99 && r.top > 0.01 && r.bottom < 0.99 && Math.abs(r.left + r.right - 1) < 0.12 && Math.abs(r.top + r.bottom - 1) < 0.12 && Math.max(w, h) > 0.09, `${what}: 가운데에 다 보임`, `${w.toFixed(2)}×${h.toFixed(2)}`);
  };
  /** 글씨 상자가 실제 글씨보다 좁지 않은지 (좁으면 화면과 저장한 그림에서 뒷글자가 잘림) */
  const uncut = async (what, k) => {
    const cut = await page.evaluate((list) => { const c = document.createElement('canvas').getContext('2d'); return list.filter((e) => { c.font = `${e.fontSize}px ${{ 5: 'Excalifont, Xiaolai', 6: 'Nunito' }[e.fontFamily]}, Segoe UI Emoji`; const w = Math.max(...e.text.split('\n').map((l) => c.measureText(l).width)); return w > e.width + 2 || (e.text.split('\n').length * e.fontSize * 1.2 > e.height + 2); }).map((e) => `${e.originalText} ${Math.round(e.width)}`); }, k.elements.filter((e) => e.type === 'text'));
    check(!cut.length, `${what}: 글씨 안 잘림`, cut.slice(0, 3).join(' | '));
    const byId = Object.fromEntries(k.elements.map((e) => [e.id, e]));
    const out = k.elements.filter((e) => e.type === 'text' && byId[e.containerId] && byId[e.containerId].type !== 'arrow').filter((t) => t.width > byId[t.containerId].width + 1 || t.height > byId[t.containerId].height + 1);
    check(!out.length, `${what}: 칸 안에 들어감`, out.map((e) => e.originalText).slice(0, 3).join(' | '));
  };
  const none = async () => { await tool('고르기'); await tap(0.015, 0.97); if (await page.locator('.dw-menu button', { hasText: '지우기' }).count()) await tap(0.015, 0.5); };
  const whole = async (name) => { await none(); await page.locator('#style button', { hasText: name }).click(); await wait(300); };
  const texts = (k) => k.elements.filter((e) => e.type === 'text').map((e) => e.originalText);
  const toast = () => page.evaluate(() => (document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent));

  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  check(await page.locator('.pt-quick button:visible').count() <= 8, '첫 화면 고를 것 8개까지');
  await fits('첫 화면');

  /* 글 → 그림. 글에 적은 것이 하나도 빠지지 않고, 글자가 칸 밖으로 안 나가는지 */
  const long = '아주 긴 설명이 들어가는 단계라서 여러 줄로 나뉘어야 하는 경우를 봅니다 띄어쓰기없이도아주길게이어지는말도섞어둡니다';
  const CASES = {
    flow: [undefined, '하나만', `${long}\n${long}?\n아니요: ${long}\n끝`, '신청\n서류가 다 있나요?\n아니요: 서류 받기 > 신청\n돈을 냈나요?\n아니요: 신청\n완료', '시작?\n예: 가기\n아니요: 멈추기 > 쉬기 > 다시', '1. 하나\n2) 둘\n- 셋\n\n\n넷', '<b>태그</b>\n😀 웃기\n"따옴표" & 기호', Array.from({ length: 40 }, (_, i) => `단계 ${i + 1}`).join('\n')],
    org: [undefined, '혼자', '가\n나\n다', `회사\n  ${long}\n    직원`, '사장\n\t부장\n\t\t과장\n\t\t\t대리\n\t\t\t\t사원', '사장\n - 영업\n - 관리\n - 생산\n - 연구\n - 홍보\n - 총무', '사장\n  팀\n    가\n    나\n    다\n    라\n    마\n  팀2\n    바', '    들여 쓴 첫 줄\n바로 다음', '부서\t직급\t이름\n대표이사\t한상우\n영업부\t부장\t김태훈\n영업부\t대리\t이수진\n관리부\t사원\t오은영'],
    mind: [undefined, '주제', '주제\n 하나', '가\n나', `주제\n  ${long}\n    ${long}`, `중심\n${Array.from({ length: 14 }, (_, i) => `  가지 ${i + 1}\n    잎`).join('\n')}`],
    seats: [undefined, '김하나', '1. 김하나\n2. 이두리\n-\n3. 박세나*', '김하나, 이두리, 박세나', '김하나, 이두리\n박세나, 최네나, 정다나', '1\t김하나\n2\t이두리', Array.from({ length: 45 }, (_, i) => `학생${i + 1}`).join('\n')],
  };
  for (const [kind, list] of Object.entries(CASES)) for (const [i, text] of list.entries()) {
    if (kind === 'org' && i === 0) await page.waitForSelector('#start:not([hidden])');
    await plan(kind, text);
    await ready();
    const wrote = await page.evaluate(() => document.getElementById('text').value);
    let k = await kept();
    for (let n = 0; n < 12 && !(k.info?.plan === kind && k.info.text === wrote && k.elements.length); n++) k = await kept(); // 인터넷 너머에서는 글꼴을 받느라 늦게 저장됨
    const said = wrote.split(/[\n,\t]/).map((l) => l.replace(/^[\s\d.)>-]*\s*/, '').replace(/^(부서|직급|이름)$/, '').replace(/^(예|아니요): /, '').replace(/\*$/, '').trim()).flatMap((l) => l.split(' > ')).filter(Boolean);
    const got = texts(k);
    const missing = said.filter((s) => !got.some((t) => t.includes(s)));
    const byId = Object.fromEntries(k.elements.map((e) => [e.id, e]));
    const spill = k.elements.filter((e) => e.type === 'text' && e.containerId && byId[e.containerId].type !== 'arrow').filter((t) => { const b = byId[t.containerId]; return t.width > b.width + 1 || t.height > b.height + 1; });
    const shapes = k.elements.filter((e) => ['rectangle', 'ellipse', 'diamond'].includes(e.type));
    const hit = shapes.flatMap((a, n) => shapes.slice(n + 1).filter((b) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1).map((b) => `${a.id}/${b.id}`));
    check(!missing.length && !spill.length && !hit.length, `${kind} ${i + 1}번 글: 빠짐·삐져나옴·겹침 없음`, JSON.stringify({ 칸: shapes.length, 빠짐: missing.slice(0, 3), 삐짐: spill.length, 겹침: hit.length }));
    await page.screenshot({ path: `${out}/${view}-${kind}-${i + 1}.png` });
    await seen(`${kind} ${i + 1}번 글`);
    if (i === 0) await fits(kind);
    await home();
  }
  await plan('flow', '   \n\n'); await wait(200);
  check(/적은 글이 없어요/.test(await toast()) && await $('write').evaluate((d) => d.open), '빈 글은 그리지 않고 알려 줌');
  await $('text').fill(Array.from({ length: 500 }, (_, i) => `칸 ${i}`).join('\n')); await $('make').click(); await wait(200);
  check(/400칸/.test(await toast()), '너무 많으면 알려 줌'); await $('writeClose').click();

  /* 자리 배치 선택 전부 */
  const names = Array.from({ length: 13 }, (_, i) => `학생${i + 1}`);
  for (const cols of ['1', '5', '12']) for (const front of ['교탁', '지휘자', '']) for (const pair of [false, true]) for (const mix of [false, true]) {
    await page.click('[data-plan=seats]');
    await $('text').fill([...names.slice(0, 5), '-', ...names.slice(5, 12), `${names[12]}*`].join('\n'));
    await $('cols').selectOption(cols); await $('front').fill(front); await $('pair').setChecked(pair);
    await $(mix ? 'make' : 'inOrder').click(); await ready();
    const k = await kept(); const got = texts(k);
    const all = names.every((n) => got.filter((t) => t === n).length === 1) && got.length === 13 + (front ? 1 : 0);
    const seat = k.elements.filter((e) => e.type === 'text' && e.originalText !== front).sort((a, b) => (Math.abs(a.y - b.y) > 20 ? a.y - b.y : a.x - b.x)).map((e) => e.originalText);
    const right = mix ? seat.slice(0, cols === '1' ? 1 : Number(cols) - (cols === '12' ? 1 : 0)).includes(names[12]) : seat.join() === names.join();
    if (!(all && right)) check(false, `자리 ${cols}/${front}/${pair}/${mix}`, JSON.stringify(seat));
    await home();
  }
  check(true, '자리 배치 모든 선택');

  /* 같은 자리를 반대쪽에서: 앞뒤·좌우만 바뀌고 이웃은 그대로, 두 번 누르면 제자리 */
  const spots = (k) => Object.fromEntries(k.elements.filter((e) => e.type === 'text').map((e) => [e.originalText, [Math.round(e.x + e.width / 2), Math.round(e.y + e.height / 2)]]));
  await plan('seats', '가, 나, 다\n라, 마*, 바, 사'); await ready();
  const front = spots(await kept());
  await whole('반대쪽에서 보기'); const back = spots(await kept());
  await seen('뒤집은 자리');
  const sums = Object.keys(front).map((n) => [front[n][0] + back[n][0], front[n][1] + back[n][1]]);
  check(sums.every(([x, y]) => Math.abs(x - sums[0][0]) < 3 && Math.abs(y - sums[0][1]) < 3), '반대쪽에서 보기: 같은 자리', JSON.stringify(back));
  await $('save').click(); { const [file] = await Promise.all([page.waitForEvent('download'), $('askGo').click()]); check(/반대쪽/.test(file.suggestedFilename()), '뒤집은 그림은 이름이 다름', file.suggestedFilename()); } await $('doneClose').click();
  await whole('처음 방향으로'); check(Object.entries(spots(await kept())).every(([n, [x, y]]) => Math.abs(x - front[n][0]) < 3 && Math.abs(y - front[n][1]) < 3), '두 번 뒤집으면 제자리');
  await home();
  /* 정해진 자리: 적은 순서대로가 빨간 단추, 칸을 끌어 놓으면 둘이 바뀌고 한 번에 되돌아감, 길게 눌러도 차림표가 안 뜸 */
  await page.click('[data-plan=seats]'); await $('text').fill('가, 나, 다\n라, 마, 바, 사'); check(await $('inOrder').evaluate((b) => b.classList.contains('pt-main')) && !await $('make').evaluate((b) => b.classList.contains('pt-main')), '줄로 적으면 적은 순서대로가 빨강'); await fits('자리 배치 창'); { const r = await page.evaluate(() => { const top = document.querySelector('#write .pt-actions').getBoundingClientRect().top; return [top, document.getElementById('front').getBoundingClientRect().bottom, document.getElementById('pair').getBoundingClientRect().bottom, document.getElementById('cols').offsetParent === null]; }); check(r[1] <= r[0] && r[2] <= r[0] && r[3], '자리 배치 창: 단추가 칸을 안 가림', r.join()); } await $('inOrder').click(); await ready();
  const seatAt = async (name) => { const k = await kept(); const [x1, y1, x2, y2] = [Math.min(...k.elements.map((e) => e.x)), Math.min(...k.elements.map((e) => e.y)), Math.max(...k.elements.map((e) => e.x + e.width)), Math.max(...k.elements.map((e) => e.y + e.height))]; const b = await box(); const z = Math.max(0.05, Math.min(1.2, (b.width * 0.9) / (x2 - x1), (b.height * 0.86) / (y2 - y1))); const e = k.elements.find((x) => x.originalText === name); return [b.x + b.width / 2 + (e.x + e.width / 2 - (x1 + x2) / 2) * z, b.y + b.height / 2 + (e.y + e.height / 2 - (y1 + y2) / 2) * z]; };
  const seated = spots(await kept()); check(seated.가[0] < seated.나[0] && seated.나[0] < seated.다[0] && seated.라[0] < seated.마[0] && seated.바[0] < seated.사[0], '적은 순서대로');
  await $('fit').click(); { const [p, q] = [await seatAt('가'), await seatAt('바')]; await page.mouse.click(...p); await wait(400); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 5 }); await page.mouse.move(q[0] + 4, q[1] + 3, { steps: 5 }); await page.mouse.up(); }
  const swapped = spots(await kept()); check(['나', '다', '라', '마', '사'].every((n) => swapped[n].join() === seated[n].join()) && Math.hypot(swapped.가[0] - seated.바[0], swapped.가[1] - seated.바[1]) < 3 && Math.hypot(swapped.바[0] - seated.가[0], swapped.바[1] - seated.가[1]) < 3, '끌어 놓으면 둘이 자리를 바꿈', JSON.stringify([seated.가, seated.바, swapped.가, swapped.바]));
  await $('undo').click(); await wait(200); check(JSON.stringify(spots(await kept())) === JSON.stringify(seated), '바꾼 자리는 한 번에 되돌아감', JSON.stringify(spots(await kept())));
  { await none(); await $('fit').click(); const p = await seatAt('마'); await page.mouse.click(...p, { button: 'right' }); await wait(200); check(await page.locator('.context-menu').count() === 0, '그쪽 차림표가 안 뜸'); if (view === 'phone') { const cdp = await context.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p[0], y: p[1] }] }); await wait(900); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); check(await page.locator('.context-menu').count() === 0, '길게 눌러도 차림표가 안 뜸'); }
    await none(); await page.mouse.click(...p); await page.locator('.dw-menu button', { hasText: '글자 바꾸기' }).click(); await wait(300); await page.keyboard.type('홍길동'); await tap(0.03, 0.03); check(texts(await kept()).includes('홍길동') && !texts(await kept()).includes('마'), '글자 바꾸기 단추', texts(await kept()).join()); }
  await home();
  await plan('seats', '가, 나, 다\n라, 마*, 바, 사'); await ready(); await home();
  await page.click('[data-plan=seats]'); check((await $('text').inputValue()).startsWith('가, 나, 다'), '적었던 명단이 남아 있음'); await $('empty').click(); check(await $('text').inputValue() === '', '글 비우기'); await $('writeClose').click();

  /* 반듯하게 ↔ 손그림, 그림 종류마다 */
  for (const kind of ['flow', 'org', 'mind', 'seats']) {
    await plan(kind, CASES[kind][kind === 'org' ? 8 : kind === 'seats' ? 1 : 2]); await ready();
    for (const turn of [1, 2]) { await page.locator('#style button', { hasText: '바꾸기' }).click(); await wait(250); const k = await kept(); const neat = k.info.neat; check(k.elements.every((e) => e.roughness === (neat ? 0 : 1)), `${kind} ${neat ? '반듯하게' : '손그림'}`); await uncut(`${kind} 모양 ${turn}`, k); }
    await home();
  }
  /* 갈림길이 끊기면 알려 주고, 이어 적으면 이어짐 */
  await plan('flow', '접수\n흠이 있나요?\n아니요: 돌려보내기\n환불\n끝'); await ready(); check(/돌려보내기.*끝나요/.test(await toast()), '끊긴 갈림길 알림', await toast()); await home();
  await plan('flow', '접수\n흠이 있나요?\n아니요: 돌려보내기 > 끝\n환불\n끝'); await ready();
  { const k = await kept(); const last = k.elements.find((e) => e.type === 'ellipse' && e.y > 100); check(k.elements.filter((e) => e.type === 'arrow' && e.endBinding?.elementId === last.id).length === 2, '뒤 단계로 다시 모임'); } await home();

  /* 글 고쳐 다시 그리기와 되돌리기 */
  await plan('flow', '가\n나'); await ready();
  await $('again').click(); await $('text').fill('가\n나\n다'); await $('make').click(); await wait(600);
  check(texts(await kept()).length === 3, '글을 고치면 다시 그려짐');
  await $('undo').click(); await wait(200);
  check(texts(await kept()).length === 2, '되돌리면 앞 그림', JSON.stringify(texts(await kept())));
  await $('redo').click(); await wait(200);
  check(texts(await kept()).length === 3, '다시 하기');
  await home();

  /* 빈 종이: 도구마다 그리고, 할 수 있는 꾸미기를 모두 눌러 봄 */
  await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('fl-draw', 1); o.onsuccess = () => { const t = o.result.transaction('boards', 'readwrite'); t.objectStore('boards').clear(); t.oncomplete = ok; }; }));
  await page.click('#blank'); await ready();
  await $('save').click(); await wait(150);
  check(/아직 그린 것이 없어요/.test(await toast()), '빈 종이는 저장하지 않고 알려 줌');
  const DRAW = [['네모', 'rectangle'], ['동그라미', 'ellipse'], ['마름모', 'diamond'], ['화살표', 'arrow'], ['선', 'line'], ['펜', 'freedraw']];
  const WANT = { '칸 색': 'backgroundColor', '선·글씨 색': 'strokeColor', '선 굵기': 'strokeWidth', '글씨 크기': 'fontSize' };
  const styleAll = async (what, type) => {
    const menus = await page.locator('.dw-menu button[aria-expanded]').allTextContents();
    for (const menu of menus) {
      if (await page.locator('.dw-menu button', { hasText: menu }).getAttribute('aria-expanded') !== 'true') await page.locator('.dw-menu button', { hasText: menu }).click();
      const seen = new Set();
      const count = await page.locator('.dw-options button').count();
      for (let i = 0; i < count; i += 1) { await page.locator('.dw-options button').nth(i).click(); await wait(40); const k = await kept(); const e = menu === '글씨 크기' ? k.elements.find((x) => x.type === 'text') : k.elements.find((x) => x.type === type); seen.add(e?.[WANT[menu]]); }
      check(seen.size === count && !seen.has(undefined), `${what} ${menu} ${count}가지`, [...seen].join(' '));
      check(menu === '글씨 크기' || await page.locator('.dw-options button[aria-pressed=true]').count() === 1, `${what} ${menu}: 고른 것 표시`);
      if (menu === '글씨 크기') await uncut(`${what} 크기 바꾼 뒤`, await kept());
      if (menu === menus[0]) await fits(`${what} 꾸미기`);
    }
  };
  for (const [name, type] of DRAW) {
    await tool(name);
    await drag(0.3, 0.35, 0.65, 0.55);
    if (await page.locator('.dw-menu button', { hasText: '지우기' }).count() === 0) { await tool('고르기'); await page.mouse.click(...middle); await wait(150); }
    let k = await kept();
    check(k.elements.length === 1 && k.elements[0].type === type, `${name} 그리기`, k.elements.map((e) => e.type).join());
    await styleAll(name, type);
    await page.locator('.dw-menu button', { hasText: '똑같이 하나 더' }).click();
    k = await kept(); check(k.elements.length === 2, `${name} 똑같이 하나 더`, String(k.elements.length));
    const top = k.elements.at(-1).id;
    await page.locator('.dw-menu button', { hasText: '맨 뒤로' }).click(); k = await kept(); check(k.elements[0].id === top, `${name} 맨 뒤로`);
    await page.locator('.dw-menu button', { hasText: '맨 앞으로' }).click(); k = await kept(); check(k.elements.at(-1).id === top, `${name} 맨 앞으로`);
    await page.locator('.dw-menu button', { hasText: '지우기' }).click(); k = await kept(); check(k.elements.length === 1, `${name} 지우기`);
    await $('undo').click(); k = await kept(); check(k.elements.length === 2, `${name} 지운 것 되돌리기`, String(k.elements.length));
    await tool('지우개'); await drag(0.25, 0.3, 0.75, 0.62); await drag(0.75, 0.3, 0.25, 0.62); await drag(0.3, 0.34, 0.3, 0.6); await drag(0.2, 0.55, 0.8, 0.55);
    await $('save').click(); await wait(150); const empty = await $('ask').evaluate((d) => !d.open); check(empty && /아직 그린 것이 없어요/.test(await toast()), `${name} 지우개`); // 빈 그림은 저장하지 않으므로 화면에 물어봄
    if (!empty) { await $('askCancel').click(); await tool('고르기'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); }
  }
  /* 색은 그리기 전에도 고른 것이 바로 표시되고, 펜으로 콕 찍거나 살짝 그어도 동그란 점 */
  await tool('펜'); await page.locator('.dw-menu button', { hasText: '선·글씨 색' }).click(); await page.locator('.dw-options button', { hasText: '파랑' }).click(); await wait(100);
  check((await page.locator('.dw-options button[aria-pressed=true]').allTextContents()).join() === '파랑', '그리기 전 고른 색 표시');
  for (const by of [0, 2]) { const b = await box(); await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * (0.3 + by / 20)); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5 + by, b.y + b.height * (0.3 + by / 20) + by, { steps: 2 }); await page.mouse.up(); await wait(150); }
  { const k = await kept(); check(k.elements.length === 2 && k.elements.every((e) => e.type === 'freedraw' && e.width < 0.01 && e.points.length === 2), '콕 찍으면 동그란 점', JSON.stringify(k.elements.map((e) => [e.points.length, e.width]))); }
  await $('undo').click(); await wait(150); check((await kept()).elements.length === 1, '점 되돌리기'); await tool('고르기'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
  /* 글씨 */
  await tool('글씨'); await tap(0.4, 0.45); await page.keyboard.type('안녕하세요 반갑습니다'); await tap(0.5, 0.9);
  let k = await kept(); check(texts(k)[0] === '안녕하세요 반갑습니다', '글씨 넣기', texts(k).join());
  await tool('고르기'); await tap(0.45, 0.45);
  await styleAll('글씨', 'text');
  /* 네모 안에 글씨 넣고 크기 바꾸기 */
  await tool('네모'); await drag(0.2, 0.55, 0.6, 0.75); const b = await box(); await page.mouse.dblclick(b.x + 0.4 * b.width, b.y + 0.65 * b.height); await wait(200); await page.keyboard.type('칸 안의 글씨'); await tap(0.9, 0.3);
  k = await kept(); check(k.elements.some((e) => e.containerId && e.originalText === '칸 안의 글씨'), '두 번 눌러 칸에 글씨', texts(k).join('/'));
  { await tool('고르기'); await page.mouse.click(b.x + 0.4 * b.width, b.y + 0.72 * b.height); for (const size of ['작게', '아주 크게']) { if (!(await page.locator('.dw-options button').count())) await page.locator('.dw-menu button', { hasText: '글씨 크기' }).click(); await page.locator('.dw-options button', { hasText: size }).last().click(); await uncut(`칸 안 글씨 ${size}`, await kept()); } }
  { const t = (await kept()).elements.length; await $('redo').click(); await wait(200); check(/다시 할 것이 없어요/.test(await toast()), '다시 할 것이 없으면 알려 줌', await toast()); check((await kept()).elements.length === t, '다시 하기로 안 바뀜'); }
  for (const letter of ['s', 'g', '?']) await page.keyboard.press(letter);
  check(await page.locator('.excalidraw .Modal, .excalidraw [data-radix-popper-content-wrapper]').count() === 0, '감춘 창은 안 열림');
  await page.screenshot({ path: `${out}/${view}-text.png` });

  /* 두 번 눌러 고치면 글 전체가 바뀜. 모두 지우고 나가도 앞 그림이 남음 */
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await wait(200);
  await tool('글씨'); await tap(0.3, 0.4); await page.keyboard.type('우리 가게 이름'); await tap(0.5, 0.85); await tool('고르기'); { const c = await box(); await page.mouse.dblclick(c.x + 0.3 * c.width + 40, c.y + 0.4 * c.height); } await wait(300); await page.keyboard.type('병철식당'); await tap(0.5, 0.85);
  k = await kept(); check(texts(k).join() === '병철식당', '두 번 누르면 글 전체를 바꿔 적음', texts(k).join());
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await wait(200); await home(); check(/남겨 뒀어요/.test(await toast()), '모두 지우고 나가면 앞 그림을 남겼다고 알림', await toast()); check(await page.locator('#mineList li').count() === 1, '모두 지운 그림의 앞 모습이 남음');

  /* 그림 넣기 전부 + 사진 */
  if (await $('desk').isVisible()) await $('home').click(); await page.click('#map'); await ready();
  const n0 = (await kept()).elements.length;
  await page.screenshot({ path: `${out}/${view}-map.png` });
  await tool('그림 넣기'); await fits('그림 넣기 창');
  const pieces = (await page.locator('#ask .pt-choice span').allTextContents()).slice(1); await $('askCancel').click();
  let before = n0;
  for (const piece of pieces) { await tool('그림 넣기'); await page.locator('#ask .pt-choice', { hasText: piece }).first().click(); await $('askGo').click(); await wait(300); const now = (await kept()).elements.length; check(now > before, `그림 넣기: ${piece}`, `${before}→${now}`); before = now; }
  const photo = async (file) => { await tool('그림 넣기'); await page.locator('#ask .pt-choice', { hasText: '내 사진' }).click(); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), $('askGo').click()]); await chooser.setFiles(file); await wait(900); };
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = '#0a7'; x.fillRect(0, 0, 3000, 1200); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await photo({ name: '사진.png', mimeType: 'image/png', buffer: png });
  k = await kept(); check(k.files.length === 1 && k.elements.some((e) => e.type === 'image'), '내 사진 넣기', JSON.stringify(k.files.length));
  for (const [name, what] of [['깨진.jpg', /사진 파일/], ['아이폰.heic', /HEIC/]]) { await photo({ name, mimeType: '', buffer: Buffer.from('xx') }); check(what.test(await toast()), `${name}: 까닭을 알려 줌`, await toast()); }
  await page.screenshot({ path: `${out}/${view}-pieces.png` });

  /* 저장 네 가지 → 파일 속을 봄 */
  const saved = {};
  for (const [kind, end] of [['png', 'png'], ['clear', 'png'], ['svg', 'svg'], ['json', 'excalidraw']]) {
    await $('save').click(); await page.locator(`#ask input[value=${kind}]`).check(); if (kind === 'png') await fits('저장 창');
    const [file] = await Promise.all([page.waitForEvent('download'), $('askGo').click()]);
    saved[kind] = fs.readFileSync(await file.path()); await wait(200);
    check(file.suggestedFilename() === `약도.${end}`, `저장 ${kind} 이름`, file.suggestedFilename());
    await $('doneClose').click();
  }
  const look = (buffer) => page.evaluate(async (b64) => { const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200 && d[i - 3] < 200) ink += 1; return { w: img.width, h: img.height, corner: d[3], ink }; }, buffer.toString('base64'));
  const [a, c] = [await look(saved.png), await look(saved.clear)];
  check(a.corner === 255 && a.ink > 1000 && Math.max(a.w, a.h) >= 1500, '그림 파일: 흰 바탕, 큼직함', JSON.stringify(a));
  check(c.corner === 0, '바탕 없는 그림', JSON.stringify(c));
  const svg = saved.svg.toString(); check(/<svg/.test(svg) && /우리 가게|우리/.test(svg) && /font-face/.test(svg) && !/url\(https?:/.test(svg), '인쇄용 그림: 글꼴까지 들어 있음', `${Math.round(svg.length / 1024)}KB`);
  fs.writeFileSync(`${out}/${view}-saved.png`, saved.png); fs.writeFileSync(`${out}/${view}-saved.svg`, saved.svg);
  /* 인쇄: 인쇄 창을 부르는 순간 종이에 그림만 보이는지 */
  await page.evaluate(() => { window.print = () => { const seen = [...document.body.children].filter((e) => getComputedStyle(e).display !== 'none'); window.printed = { cls: seen.map((e) => e.className), rule: document.querySelector('.dw-paper style')?.textContent, wide: document.querySelector('.dw-paper img')?.naturalWidth }; }; });
  await page.emulateMedia({ media: 'print' }); await page.evaluate(() => document.getElementById('save').click()); await page.evaluate(() => { document.querySelector('#ask input[value=print]').checked = true; document.getElementById('askGo').click(); }); await wait(1200);
  const printed = await page.evaluate(() => window.printed); await page.emulateMedia({ media: null });
  check(printed?.cls.join() === 'dw-paper' && /A4 (landscape|portrait)/.test(printed.rule) && printed.wide > 1000, '인쇄: 그림만 A4 한 장', JSON.stringify(printed));
  await whole('좌우 뒤집기'); await seen('좌우 뒤집은 약도'); await $('undo').click(); await wait(200);
  const count = (await kept()).elements.length;
  await home();

  /* 사진에 표시하기: 사진이 가득 놓이고 바로 화살표를 그을 수 있음 */
  const markOn = async (file) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), $('mark').click()]); await chooser.setFiles(file); await wait(1500); };
  await markOn({ name: '사진.png', mimeType: 'image/png', buffer: png }); await seen('표시할 사진'); await drag(0.2, 0.2, 0.5, 0.5);
  k = await kept(); check(k.elements.map((e) => e.type).join() === 'image,arrow' && k.elements[1].roughness === 0, '사진에 표시하기', k.elements.map((e) => e.type).join()); await home();
  await markOn({ name: '깨진.jpg', mimeType: '', buffer: Buffer.from('xx') }); check(await $('start').isVisible() && /사진 파일/.test(await toast()), '못 여는 사진이면 첫 화면으로', await toast());

  /* 파일 열기, 이어 하기, 지우기 */
  const openIt = async (name, buffer) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), $('openFile').click()]); await chooser.setFiles({ name, mimeType: '', buffer }); await wait(1500); };
  await openIt('이어 그릴.excalidraw', saved.json);
  k = await kept(); check(k.elements.length === count && k.info.name === '이어 그릴' && k.files.length === 1, '저장한 파일 열기', `${k.elements.length}/${count}`);
  await home();
  await openIt('다른것.json', Buffer.from('{"a":1}')); check(await $('start').isVisible() && /그림판 파일이 아니에요/.test(await toast()), '다른 파일은 까닭을 알려 줌', await toast());
  await page.reload(); await page.waitForSelector('.pt.is-ready');
  await fits('내 그림 목록');
  await page.locator('#mineList li button').first().click(); await ready();
  k = await kept(); check(k.elements.length === count, '새로 열어도 이어서', `${k.elements.length}/${count}`);
  await seen('다시 연 그림');
  await page.screenshot({ path: `${out}/${view}-again.png` });
  await home();
  const had = await page.locator('#mineList li').count();
  await page.locator('#mineList li button', { hasText: '지우기' }).first().click(); await $('askGo').click(); await wait(400);
  check(await page.locator('#mineList li').count() === had - 1, '내 그림 지우기');
  check(!errors.length, '화면 오류·바깥 주소 없음', errors.slice(0, 4).join(' | '));
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  for (const view of (process.env.VIEW ?? 'phone,pc').split(',')) await walk(browser, view).catch((e) => say(false, `${view} 멈춤`, e.message.slice(0, 600)));
  await browser.close();
  console.log(bad ? `나쁨 ${bad}개` : '모두 좋음', out);
  process.exit(bad ? 1 : 0);
})();
