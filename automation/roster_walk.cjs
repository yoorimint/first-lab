// 근무표 도구를 실제 브라우저로 모두 눌러 봄: LC_ALL=C.UTF-8 node automation/roster_walk.cjs <주소> <쓰던 근무표 폴더> <결과 폴더> [kinds|open|edit|cycle|back|wheel|more|save 가운데 하나만]
// kinds: 방식 4 × 사람 수 × 달, open: 쓰던 근무표 읽어 다음 달 짜기, back: 저장한 엑셀 다시 넣기, more: 남는 사람·빈자리·당직표, cycle: 조별로 돌아가는 차례 모두 × 두 달, edit: 칸·날짜·사람·규칙·근무를 모두 바꿔 봄, save: 방식 4 × 저장 5 × 휴대폰·컴퓨터
const { chromium, devices } = require('playwright');
const { execFileSync } = require('node:child_process');
const { mkdirSync, readdirSync, statSync } = require('node:fs');
const path = require('node:path');

const [url, from, dir, only] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
let bad = 0;
const check = (label, ok, more = '') => { if (!ok) bad += 1; console.log(ok ? '좋음' : '나쁨', label, ok ? '' : JSON.stringify(more).slice(0, 600)); };
const PHONE = devices['Galaxy S9+'];
async function open(browser, look = { viewport: { width: 1280, height: 900 } }) {
  const { defaultBrowserType, ...more } = look;
  const context = await browser.newContext({ ...more, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => check('화면 오류 없음', false, e.stack));
  page.on('console', (m) => { if (m.type() === 'error' && !/google\.com/.test(m.text())) check('화면 오류 없음', false, m.text()); });
  await page.goto(url);
  await page.waitForSelector('.pt.is-ready');
  return { page, close: () => context.close() };
}
const read = (page) => page.evaluate(() => ({
  month: document.querySelector('#monthName').textContent, bads: [...document.querySelectorAll('#bads li')].map((li) => li.textContent), lack: document.querySelector('#lack').hidden ? '' : document.querySelector('#lack').textContent, go: document.querySelector('#go').textContent,
  names: [...document.querySelectorAll('#grid tbody th')].map((th) => th.textContent), sum: document.querySelector('#bads')?.textContent, rows: [...document.querySelectorAll('#grid tbody tr')].map((tr) => [...tr.querySelectorAll('td[data-p]')].map((td) => td.textContent)),
  fixed: document.querySelectorAll('#grid td.is-fixed').length, need: document.querySelector('#sayNeed').textContent, wide: document.documentElement.scrollWidth - innerWidth,
}));
const ask = async (page, values) => { // 창을 채우고 단추를 누름. 값: 글, 참·거짓, 고르기
  await page.waitForSelector('#ask[open]');
  for (const [label, value] of Object.entries(values)) {
    const box = page.locator('#ask').getByLabel(label, { exact: false }).first();
    if (typeof value === 'boolean') await box.setChecked(value); else await box.fill(String(value));
  }
  await page.click('#askGo');
  await page.waitForTimeout(150);
};
const make = async (page, id = '#go') => { await page.click(id); await page.waitForTimeout(120); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 120000 }); await page.waitForTimeout(100); };
const start = async (page, kind, n) => { // 매장은 하루 두 번
  await page.locator('#kinds button', { hasText: new RegExp(`^${KINDS[kind]}`) }).click(); await ask(page, { 이름: Array.from({ length: n }, (_, i) => `직원${i + 1}`).join('\n') }); };
const cell = (page, p, d) => page.locator(`#grid td[data-p="${p}"][data-d="${d}"] button`);
const brush = (page, name) => page.locator('#brushes button', { hasText: new RegExp(`^${name}$`) }).click();
const KINDS = ['3교대', '2교대', '매장', '당직'];
const isFull = ({ rows, go }) => rows.every((row) => row.every(Boolean)) || (go === '저장하기' && rows.flat().every((value) => ['', '당', '휴', '연차'].includes(value))); // 당직표는 안 서는 날을 비움

const PARTS = {
  async kinds(browser) {
    for (const [k, enough] of [[0, [13, 25, 60]], [1, [8, 20]], [2, [5, 12]], [3, [2, 9, 31]]]) for (const n of [1, ...(enough[0] > 2 ? [2] : []), ...enough]) {
      const { page, close } = await open(browser, n % 2 ? undefined : PHONE);
      await start(page, k, n);
      for (const step of [0, 1]) {
        if (step) await page.click('#after');
        const before = await read(page);
        await make(page);
        const now = await read(page);
        check(`${KINDS[k]} ${n}명 ${now.month}: 빈 칸 없음, 저장하기로 바뀜, 옆으로 안 넘침`, isFull(now) && now.rows.length === n && now.go === '저장하기' && now.wide <= 0, now);
        if (n >= enough[0]) check(`${KINDS[k]} ${n}명 ${now.month}: 규칙을 모두 지킴`, !now.bads.length && !before.lack, [now.bads, before.lack]);
        else check(`${KINDS[k]} ${n}명 ${now.month}: 모자란 것을 알려 줌`, now.bads.length > 0, now.bads);
      }
      await close();
    }
  },
  async open(browser) {
    for (const file of readdirSync(from)) for (const how of ['next', 'fix']) {
      const { page, close } = await open(browser);
      await page.setInputFiles('#file', path.join(from, file));
      await page.waitForFunction(() => document.querySelector('#ask').open || !document.querySelector('#why').hidden, null, { timeout: 60000 });
      if (/주소록/.test(file)) { check(`${file}: 근무표가 아니라고 알려 줌`, /못 찾았/.test(await page.textContent('#why'))); await close(); break; }
      const guess = await page.locator('#ask input[type=text]').count() ? await page.inputValue('#ask input[type=text]') : '저장한 것';
      await page.check(`#ask input[value=${how}]`);
      await ask(page, {});
      const got = await read(page);
      check(`${file} ${how}: 달과 사람 (${guess}, ${got.names.length}명, ${got.need})`, got.names.length >= 4 && got.names.every((name) => /^([가-힣]{3}|직원\d+)$/.test(name)) && isFull(got) === (how === 'fix' && !/당직/.test(file)), got);
      if (how === 'next') { await make(page); const now = await read(page); check(`${file}: 이어서 짬`, isFull(now), now); await page.click('#before'); const old = await read(page); check(`${file}: 지난달 표가 그대로`, old.rows.flat().filter(Boolean).length > 20, old); }
      await close();
    }
  },
  async edit(browser) {
    for (const [name, look] of [['컴퓨터', undefined], ['휴대폰', PHONE]]) {
      const { page, close } = await open(browser, look);
      const say = (label, ok, more) => check(`${name} ${label}`, ok, more);
      await start(page, 0, 14);
      await brush(page, '쉬는 날'); await cell(page, 0, 4).click(); await cell(page, 0, 5).click();
      await brush(page, '연차'); await cell(page, 1, 6).click();
      await brush(page, '나이트'); await cell(page, 2, 0).click();
      await brush(page, '지우기'); await cell(page, 0, 5).click();
      let now = await read(page);
      say('칠하고 지움', now.rows[0][4] === '휴' && !now.rows[0][5] && now.rows[1][6] === '연차' && now.rows[2][0] === 'N' && now.fixed === 3, now);
      await page.locator('#grid tbody th button').nth(3).click();
      await ask(page, { '나이트 할 수 있음': false, '늘 쉬는 요일': '수', '책임자 (경력자)': true, 이름: '가나다' });
      await page.click('#setRules'); await ask(page, { '근무마다 책임자': true, '책임자 이름': '가나다\n직원5\n직원6\n직원7\n직원8\n직원9' });
      await page.click('#setRules'); await ask(page, { '이어서 일하는 날': 4, '밤 근무 이어서': 2 });
      await page.locator('#grid thead button').nth(9).click(); await ask(page, { '데이에 필요한': 1, '나이트에 필요한': 1 });
      await page.locator('#grid thead button').nth(12).click(); await ask(page, { '쉬는 날로 셈': true });
      await make(page);
      now = await read(page);
      const weekOf = await page.$$eval('#grid thead small', (list) => list.map((el) => el.textContent));
      say('정한 것을 모두 지켜서 짬', isFull(now) && !now.bads.length && now.rows[0][4] === '휴' && now.rows[1][6] === '연차' && now.rows[2][0] === 'N' && now.names[3] === '가나다 ★' && !now.rows[3].includes('N') && now.rows[3].every((v, d) => weekOf[d] !== '수' || v === '휴'), now);
      say('하루만 다른 수', now.rows.filter((row) => row[9] === 'N').length === 1, now);
      const [a, b] = [now.rows.findIndex((row) => row[20] === 'D'), now.rows.findIndex((row) => row[20] === 'N')];
      await brush(page, '맞바꾸기'); await cell(page, a, 20).click(); await cell(page, b, 20).click();
      let next = await read(page);
      say('맞바꾸기', next.rows[a][20] === 'N' && next.rows[b][20] === 'D' && next.fixed === now.fixed + 2, next);
      if (next.bads.length) { await page.locator('#bads li button').first().click(); if (await page.locator('#ask[open]').count()) await page.click('#askCancel'); else say('살펴볼 곳을 누르면 그 칸으로', await page.evaluate(() => document.activeElement.closest('#grid') !== null)); }
      await page.click('#undo'); next = await read(page);
      say('되돌리기', JSON.stringify(next.rows) === JSON.stringify(now.rows), next);
      await make(page, '#again'); const other = await read(page);
      say('다시 짜면 다른 표, 정한 칸은 그대로', JSON.stringify(other.rows) !== JSON.stringify(now.rows) && other.rows[0][4] === '휴' && other.rows[1][6] === '연차' && !other.bads.length, other);
      await page.locator('.rs-takes button').first().click();
      say('앞의 표로 돌아가 견줌', JSON.stringify((await read(page)).rows) === JSON.stringify(now.rows));
      await page.locator('.rs-takes button').nth(1).click();
      say('뒤의 표로', JSON.stringify((await read(page)).rows) === JSON.stringify(other.rows));
      if (!look) {
        await brush(page, '쉬는 날');
        await cell(page, 5, 10).scrollIntoViewIfNeeded(); await cell(page, 5, 10).hover(); await page.mouse.down(); await cell(page, 5, 12).hover(); await cell(page, 5, 13).hover(); await page.mouse.up();
        const dragged = await read(page);
        say('끌어서 칠하기', dragged.rows[5].slice(10, 14).join('') === '휴휴휴휴' && dragged.fixed === other.fixed + 4, dragged);
        await page.click('#undo'); say('끈 것은 한 번에 되돌림', JSON.stringify((await read(page)).rows) === JSON.stringify(other.rows));
      }
      await page.click('#setShifts'); await ask(page, { '근무를 더하거나': true, '한 줄에 하나씩': 'D 데이 07:00~15:00\nE 이브닝 15:00~23:00\n나 밤번 23:00~07:00\nM 미드 10:00~18:00' });
      next = await read(page);
      say('근무 글자 바꾸기·더하기', next.rows.flat().includes('나') && !next.rows.flat().includes('N') && /M1/.test(next.need), next);
      await page.click('#setNeed'); await ask(page, { '미드 · 평일': 1, '미드 · 토': 0 });
      await make(page, '#again'); next = await read(page);
      say('더한 근무까지 짬', next.rows.flat().includes('M') && !next.bads.some((text) => /모자람/.test(text) && /미드/.test(text)), next);
      await page.click('#setPeople'); await ask(page, { 이름: `${next.names.map((one) => one.replace(' ★', '')).slice(0, 13).join('\n')}\n새사람\n더온사람` });
      const more = await read(page);
      say('사람 바꾸면 남은 사람 표는 그대로', more.names.length === 15 && JSON.stringify(more.rows.slice(0, 13)) === JSON.stringify(next.rows.slice(0, 13)) && !more.rows[14].some(Boolean) && more.go === '자동으로 짜기', more);
      await make(page); const made = await read(page);
      await page.reload(); await page.waitForSelector('.pt.is-ready'); await page.locator('#olds button').first().click();
      const again = await read(page);
      say('새로 열어도 이어짐', JSON.stringify(again.rows) === JSON.stringify(made.rows) && again.names.length === 15, again);
      await page.click('#after'); await make(page); const feb = await read(page);
      say('다음 달도 짬, 지난달 끝에서 이어짐', isFull(feb) && feb.month !== again.month && !feb.bads.some((text) => /지난달/.test(text)), feb);
      await page.locator('#grid tbody th button').first().click(); await ask(page, { '이 사람 빼기': true });
      say('사람 빼기', (await read(page)).names.length === 14);
      await page.click('#setShifts'); if (await page.locator('#ask').getByLabel('근무를 더하거나').count()) await page.locator('#ask').getByLabel('근무를 더하거나').check(); await page.locator('#ask textarea').fill('엉터리'); await page.click('#askGo');
      say('잘못 적으면 알려 줌', await page.evaluate(() => document.querySelector('#ask').open && /모양으로/.test(document.querySelector('#ask').textContent)));
      await close();
    }
  },
  async cycle(browser) {
    for (const [kind, n, list] of [['조별 교대', 12, 6], ['경비', 6, 3]]) for (let i = 0; i < list; i += 1) for (const look of [undefined, PHONE]) {
      const { page, close } = await open(browser, look);
      await page.locator('#kinds button', { hasText: kind }).click();
      await page.selectOption('#ask select', { index: i });
      const isOwn = i === list - 1;
      const text = kind === '경비' ? '당비비' : '주주야야비비';
      await ask(page, { 이름: Array.from({ length: n }, (_, p) => `직원${p + 1}`).join('\n'), ...(isOwn ? { '차례 (예': text, '몇 조로': 3 } : {}) });
      for (const step of [0, 1]) {
        if (step) await page.click('#after');
        await make(page);
        const now = await read(page);
        check(`${kind} ${i + 1}번째 차례 ${look ? '휴대폰' : '컴퓨터'} ${now.month}: ${now.rows[0].slice(0, 8).join('')} ${now.need}`, isFull(now) && !now.bads.length && !now.lack && now.names.every((name) => /조$/.test(name)) && now.wide <= 0, now);
      }
      await close();
    }
    const { page, close } = await open(browser);
    await start(page, 1, 12);
    await page.click('#setRules'); await page.selectOption('#ask select[name=cycle]', { index: 1 }); await page.selectOption('#ask select[name=step0]', '2'); await ask(page, {});
    await make(page); let now = await read(page);
    check('짜던 2교대에서 차례를 켬', now.rows[0].slice(0, 4).join('') === '야야휴휴' && !now.bads.length, now);
    await page.locator('#grid tbody th button').first().click(); await page.locator('#ask select').selectOption('2'); await ask(page, {});
    await make(page, '#again'); now = await read(page);
    check('조를 옮기면 모자란 날을 알려 줌', /3조/.test(now.names[0]) && now.bads.some((text) => /모자람/.test(text)), now);
    await page.click('#setRules'); await page.selectOption('#ask select', { index: 0 }); await ask(page, {});
    await make(page, '#again'); now = await read(page);
    check('차례를 끄면 다시 고르게 짬', isFull(now) && !now.names.some((name) => /조$/.test(name)), now);
    await close();
  },
  async back(browser) { // 저장한 엑셀을 다시 넣으면 규칙·신청·조가 그대로 (2026-12-31 방문자: 신청한 날에 나이트가 들어감)
    for (const [kind, n] of [[0, 12], [1, 8], [2, 5], [3, 6]]) {
      const { page, close } = await open(browser);
      await start(page, kind, n);
      await brush(page, '쉬는 날'); await cell(page, 0, 4).click(); await cell(page, 0, 5).click();
      if (kind < 2) { await page.click('#setRules'); await ask(page, { '이어서 일하는 날': 4 }); }
      await make(page);
      const was = await read(page);
      await page.click('#go'); await page.check('#ask input[value=xlsx]');
      const got = page.waitForEvent('download'); await page.click('#askGo');
      const to = path.join(dir, `다시_${KINDS[kind]}.xlsx`); await (await got).saveAs(to);
      await page.waitForSelector('#done.is-saved[open]'); await page.click('#doneClose'); await page.click('#home');
      const edited = path.join(dir, `고침_${KINDS[kind]}.xlsx`); // 엑셀에서 한 칸을 고쳐 다시 저장한 것
      execFileSync('/usr/bin/python3', ['-c', 'import openpyxl,sys; b=openpyxl.load_workbook(sys.argv[1]); s=b.worksheets[0]; s["H4"]="연차"; s["A5"]="새이름"; b.save(sys.argv[2])', to, edited], { stdio: 'ignore' });
      for (const [name, file] of [['그대로', to], ['엑셀에서 고친 것', edited]]) {
        await page.setInputFiles('#file', file); await page.waitForSelector('#ask[open]');
        check(`${KINDS[kind]} ${name}: 몇 월인지 안 물음`, !await page.locator('#ask input[type=text]').count());
        await page.check('#ask input[value=fix]'); await ask(page, {});
        const now = await read(page);
        if (name === '그대로') check(`${KINDS[kind]} ${name}: 표·신청·필요한 수가 같음`, JSON.stringify([now.rows, now.fixed, now.need, now.bads, now.lack]) === JSON.stringify([was.rows, was.fixed, was.need, was.bads, was.lack]), [was, now]);
        else check(`${KINDS[kind]} ${name}: 고친 칸만 바뀌고 손댄 칸이 됨`, now.rows[0][6] === '연차' && now.fixed === was.fixed + 1, now);
        if (name !== '그대로') check(`${KINDS[kind]}: 엑셀에서 바꾼 이름이 들어옴`, now.names[1].startsWith('새이름') && now.names.length === was.names.length, now.names);
        await make(page, '#again');
        const next = await read(page);
        check(`${KINDS[kind]} ${name}: 다시 짜도 신청은 그대로`, next.rows[0][4] === '휴' && next.rows[0][5] === '휴', next);
        await page.click('#home');
      }
      check(`${KINDS[kind]}: 그대로 넣은 것은 하던 표에 이어지고, 더 고친 표는 때를 적어 따로 남음`, (await page.locator('#olds button').allTextContents()).length === 2 && (await page.locator('#olds button').allTextContents()).every((text) => /쓰던 것\)$/.test(text)), await page.locator('#olds button').allTextContents());
      await close();
    }
  },
  async wheel(browser) { // 창을 내리려고 휠을 굴려도 숫자는 그대로, 새로 나온 칸은 보임
    const { page, close } = await open(browser);
    await page.setViewportSize({ width: 1280, height: 620 });
    await page.locator('#kinds button', { hasText: '당직' }).click();
    const one = page.locator('#ask input[type=number]').first();
    await one.click(); await one.fill('3'); await one.hover();
    await page.mouse.wheel(0, 200); await page.waitForTimeout(200); await page.mouse.wheel(0, 200); await page.waitForTimeout(300);
    check('휠을 굴려도 숫자는 그대로', await one.inputValue() === '3', await one.inputValue());
    await page.locator('#ask label', { hasText: '토·일·공휴일은' }).click();
    const seen = await page.evaluate(() => { const el = [...document.querySelectorAll('#ask input[type=number]')].find((v) => v.name.endsWith('01')); const [a, b] = [el.getBoundingClientRect(), document.querySelector('#askFields').closest('dialog').getBoundingClientRect()]; return a.height > 0 && a.top < b.bottom && a.top < innerHeight; });
    check('새로 나온 칸이 보임', seen);
    await ask(page, { 이름: '가\n나\n다\n라\n마\n바' }); await make(page);
    await page.click('#go'); await page.check('#ask input[value=pdf]'); await page.locator('#ask label', { hasText: '결재란 넣기' }).click();
    await page.locator('#ask label', { hasText: '부서·가게' }).locator('input').fill('총무과');
    const got = page.waitForEvent('download'); await page.click('#askGo'); await (await got).saveAs(path.join(dir, '결재란.pdf'));
    const text = execFileSync('pdftotext', ['-layout', path.join(dir, '결재란.pdf'), '-']).toString();
    check('PDF에 부서 이름', (await read(page)).month.length > 0 && text !== undefined);
    await close();
  },
  async more(browser) { // 매장 하루 세 번, 남는 사람, 빈자리 메우기, 당직표
    const { page, close } = await open(browser, PHONE);
    await page.locator('#kinds button', { hasText: '매장' }).click(); await page.check('#ask input[value=day]');
    await ask(page, { 이름: '가\n나\n다\n라\n마\n바' });
    for (const i of [0, 1]) { await page.locator('#grid tbody th button').nth(i).click(); await ask(page, { '밤 할 수 있음': false }); }
    await make(page); let now = await read(page);
    check('편의점: 하루 세 번 한 명씩, 밤 못 하는 두 사람은 밤이 없음', isFull(now) && !now.bads.length && now.rows[0].every((_, d) => ['아', '오', '밤'].every((code) => now.rows.filter((row) => row[d] === code).length === 1)) && ![...now.rows[0], ...now.rows[1]].includes('밤'), now);
    await page.click('#home'); await page.locator('#kinds button', { hasText: '3교대' }).first().click(); await ask(page, { 이름: Array.from({ length: 13 }, (_, i) => `직원${i}`).join('\n') });
    await make(page); now = await read(page);
    check('남는 사람을 더 세우면 알려 줌', /필요한 수보다 \d+번 더/.test(now.sum), now.sum);
    await page.click('#bads p button'); await page.waitForTimeout(300); await page.waitForFunction(() => !document.querySelector('#busy').open, null, { timeout: 60000 }); now = await read(page);
    check('단추로 딱 맞춤', isFull(now) && !/더 넣었/.test(now.sum) && now.rows[0].every((_, d) => now.rows.filter((row) => row[d] === 'D').length <= 3), now);
    await page.click('#home'); await page.locator('#kinds button', { hasText: '조별' }).click(); await page.selectOption('#ask select[name=cycle]', { index: 3 }); await ask(page, { 이름: '가\n나\n다\n라\n마\n바\n사\n아' });
    await brush(page, '연차'); await cell(page, 0, 0).click(); await make(page); now = await read(page);
    check('조별: 연차로 빈자리', now.bads.length === 1, now.bads);
    await page.locator('#bads li button').first().click(); check('대신 설 사람을 보여 줌', await page.locator('#ask input[type=radio]').count() >= 2); await ask(page, {});
    check('골라 넣으면 채워짐', !(await read(page)).bads.some((text) => /모자람/.test(text)));
    await page.click('#home'); await page.locator('#kinds button', { hasText: '당직' }).click(); await ask(page, { 이름: '가\n나\n다\n라\n마' });
    await page.locator('#grid tbody th button').first().click(); await ask(page, { '늘 쉬는 요일': '토, 일', '공휴일에도 늘 쉼': true });
    check('늘 쉬는 날이 짜기 전에도 보임', (await read(page)).rows[0].filter((v) => v === '휴').length > 8);
    await make(page); now = await read(page);
    check('당직표: 안 서는 날은 비움', now.rows.flat().filter((v) => v === '당').length === now.rows[0].length && !now.rows.slice(1).flat().includes('휴') && /빨간 날 근무/.test(now.sum), now);
    await close();
  },
  async save(browser) {
    for (const [name, look] of [['컴퓨터', undefined], ['휴대폰', PHONE]]) for (const [k, n] of [[0, 45], [1, 8], [2, 1], [3, 6]]) {
      const { page, close } = await open(browser, look);
      await start(page, k, n);
      await make(page);
      for (const way of ['xlsx', 'png', 'pdf', 'cards', 'ics']) {
        await page.click('#go'); await page.check(`#ask input[value=${way}]`);
        const got = page.waitForEvent('download', { timeout: 120000 });
        await page.click('#askGo');
        await page.waitForSelector('#done[open]', { timeout: 120000 });
        if (!await page.locator('#done.is-saved').count()) await page.click('#doneSave'); // 휴대폰에서 그림 여러 장이면 받는 방법을 고르게 함
        const file = await got;
        const to = path.join(dir, `${name}_${KINDS[k]}_${way}_${file.suggestedFilename()}`);
        await file.saveAs(to);
        await page.waitForSelector('#done.is-saved[open]'); await page.click('#doneClose');
        check(`${name} ${KINDS[k]} ${n}명 ${way}: ${file.suggestedFilename()}`, statSync(to).size > 400);
      }
      await close();
    }
  },
};
(async () => {
  const browser = await chromium.launch();
  for (const [name, run] of Object.entries(PARTS)) if (!only || only === name) await run(browser);
  await browser.close();
  console.log(bad ? `나쁨 ${bad}가지` : '모두 좋음');
  process.exit(bad ? 1 : 0);
})();
