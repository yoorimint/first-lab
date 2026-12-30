// 근무표 자동 짜기: 공휴일, 규칙 검사, 짜기, 쓰던 표 읽기, 엑셀·달력 파일
import assert from 'node:assert/strict';
import test from 'node:test';

const T = '../wordpress/themes/first-lab/tools/roster/js';
const { holidays, monthDays, moveMonth } = await import(`${T}/days.js`);
const { canFollow, check, countDay, countRow, helpers, isNight, KINDS, lengthOf, needOf, OFF, offGoal } = await import(`${T}/rules.js`);
const { solve, solveWell, supply } = await import(`${T}/solve.js`);
const { readNames, readRoster, readShift, readShifts, valueOf } = await import(`${T}/read.js`);
const { toIcs, toXlsx } = await import(`${T}/write.js`);
const { badTurn, CYCLES, cyclesFor, readCycle, rowsBy, rulesBy } = await import(`${T}/cycle.js`);
const { cardOf, tablePages, trim, WIDE } = await import(`${T}/paper.js`);

const planOf = (kind, n, more = {}) => ({ ...structuredClone(KINDS[kind]), people: Array.from({ length: n }, (_, i) => ({ name: `사람${i + 1}` })), ...more });
const blank = (plan, days) => plan.people.map(() => days.map(() => ''));
const { inflateRawSync } = await import('node:zlib');
/** 압축을 풀어 봄 → { entries: { 이름: 글 } } */
async function unzipped(bytes) {
  const buf = Buffer.from(bytes);
  const entries = {};
  let at = buf.readUInt32LE(buf.lastIndexOf('PK\x05\x06', undefined, 'latin1') + 16);
  while (buf.readUInt32LE(at) === 0x02014b50) {
    const [method, size, n, more, note, from] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)];
    const start = from + 30 + buf.readUInt16LE(from + 26) + buf.readUInt16LE(from + 28);
    const data = buf.subarray(start, start + size);
    entries[buf.toString('utf8', at + 46, at + 46 + n)] = (method ? inflateRawSync(data) : data).toString('utf8');
    at += 46 + n + more + note;
  }
  return { entries };
}
const [D, E, N] = KINDS.three.shifts;

test('공휴일: 음력 명절, 대체공휴일, 노동절·제헌절', () => {
  const y = holidays(2027);
  assert.deepEqual([...y].filter(([, name]) => /대체/.test(name)).map(([key]) => key).sort(), ['2027-02-09', '2027-05-03', '2027-07-19', '2027-08-16', '2027-10-04', '2027-10-11', '2027-12-27']);
  assert.deepEqual(['2027-02-06', '2027-02-07', '2027-02-08', '2027-05-13', '2027-09-15'].map((key) => y.get(key)), ['설날', '설날', '설날', '부처님오신날', '추석']);
  assert.equal(y.has('2027-06-07'), false, '현충일은 대체공휴일이 없음');
  assert.equal(holidays(2028).get('2028-10-05'), '추석 대체공휴일', '개천절과 추석이 겹침');
});
test('한 달의 날과 달 넘기기', () => {
  assert.equal(monthDays(2028, 2).length, 29);
  assert.equal(monthDays(2027, 2).filter(({ isRed }) => isRed).length, 10);
  const flipped = monthDays(2027, 2, { '2027-02-10': true, '2027-02-14': false });
  assert.deepEqual([flipped[9].isRed, flipped[9].holiday, flipped[13].isRed], [true, '쉬는 날', false]);
  assert.deepEqual([moveMonth({ year: 2027, month: 1 }, -1), moveMonth({ year: 2026, month: 12 }, 1)], [{ year: 2026, month: 12 }, { year: 2027, month: 1 }]);
});
test('근무 시간: 밤 근무와 이어서 못 하는 순서', () => {
  assert.deepEqual([D, E, N].map(isNight), [false, false, true]);
  assert.equal(isNight({ start: '15:00', end: '00:00' }), false, '자정에 끝나는 마감은 밤 근무가 아님');
  assert.equal(isNight({ start: '08:00', end: '08:00' }), true, '24시간 근무');
  assert.equal(lengthOf({ start: '08:00', end: '08:00' }), 1440);
  assert.deepEqual([[E, D], [N, D], [N, E], [D, N], [E, N], [N, N]].map(([a, b]) => canFollow(a, b)), [false, false, false, true, true, true]);
});
test('어긴 곳 찾기', () => {
  const days = monthDays(2027, 3).slice(0, 10);
  const kinds = (row, more = {}) => check(planOf('three', 1, { need: { D: [0, 0], E: [0, 0], N: [0, 0] }, ...more }), [[...row]], days).map(({ kind, d }) => `${kind}${d}`);
  assert.deepEqual(kinds('EDOOOOOOOO'.replace(/O/g, OFF)), ['order1']);
  assert.deepEqual(kinds('DDDDDDOOOO'.replace(/O/g, OFF)), ['run5']);
  assert.deepEqual(kinds('NNNNOOOOOO'.replace(/O/g, OFF)), ['nights3']);
  assert.deepEqual(kinds('NNODOOOOOO'.replace(/O/g, OFF)), ['rest3']);
  assert.deepEqual(kinds('NNOODDOOOO'.replace(/O/g, OFF)), []);
  assert.deepEqual(kinds('NNDOOOOOOO'.replace(/O/g, OFF)), ['order2'], '한 가지 일을 두 번 알리지 않음');
  assert.deepEqual(kinds('ODDDDDDDDD'.replace(/O/g, OFF)), ['run6', 'off-1']);
  assert.deepEqual(kinds('OOOOOODOOO'.replace(/O/g, OFF), { people: [{ name: '가', not: ['D'] }] }), ['not6']);
  assert.deepEqual(kinds('DOOOOOOOOO'.replace(/O/g, OFF), { people: [{ name: '가', tail: ['D', 'D', 'D', 'D', 'D'] }] }), ['run0'], '지난달에서 이어짐');
  assert.deepEqual(kinds('DOOOOOOOOO'.replace(/O/g, OFF), { people: [{ name: '가', tail: ['N', OFF] }] }), ['rest0']);
  const [short] = check(planOf('three', 1, { need: { D: [1, 0], E: [0, 0], N: [0, 0] } }), [days.map(() => OFF)], days);
  assert.equal(short.text, '2일 데이 1명 모자람');
});
test('짜기: 규칙을 지키고 고르게, 정해 둔 칸은 그대로', () => {
  for (const [kind, k] of Object.entries(KINDS).filter(([, { shifts }]) => shifts)) {
    const days = monthDays(2027, 2);
    const plan = planOf(kind, k.sample);
    const fixed = blank(plan, days);
    fixed[0][9] = OFF; fixed[1][10] = '연차'; fixed[2][3] = k.shifts[0].code;
    const { rows } = solve(plan, days, fixed);
    assert.deepEqual([rows[0][9], rows[1][10], rows[2][3]], [OFF, '연차', k.shifts[0].code], kind);
    assert.ok(rows.every((row) => row.length === 28 && row.every(Boolean)), kind);
    assert.deepEqual(check(plan, rows, days).filter(({ bad }) => bad).map(({ text }) => text), [], kind);
    for (const { code } of k.shifts.filter(isNight)) { const list = rows.map((row) => countRow(row, plan, days).by[code]); assert.ok(Math.max(...list) - Math.min(...list) <= 2, `${kind} 밤 근무 ${list}`); }
    const reds = rows.map((row) => countRow(row, plan, days).red);
    assert.ok(Math.max(...reds) - Math.min(...reds) <= 2, `${kind} 쉬는 날 근무 ${reds}`);
  }
});
test('짜기: 할 수 없는 근무, 책임자, 하루만 다른 수, 지난달 이어짐', () => {
  const days = monthDays(2027, 3);
  const plan = planOf('three', 14, { special: { '2027-03-10': { D: 4, E: 2, N: 1 } }, weekly: { 5: { D: 2, E: 3, N: 2 } } });
  plan.rules.chief = true;
  plan.people.forEach((one, i) => { one.chief = i < 6; if (i === 0 || i === 9) one.not = ['N']; if (i === 13) one.not = ['D', 'E']; one.tail = i % 7 === 0 ? ['N', 'N'] : i % 7 === 1 ? ['D', 'D', 'D'] : [OFF, OFF]; });
  const { rows } = solve(plan, days, blank(plan, days));
  assert.deepEqual(check(plan, rows, days).filter(({ bad }) => bad).map(({ text }) => text), []);
  assert.equal(countRow(rows[0], plan, days).by.N + countRow(rows[9], plan, days).by.N, 0);
  assert.deepEqual([countDay(rows, 9, 'N'), needOf(plan, days[4], 'E'), countDay(rows, 4, 'E')], [1, 3, 3]);
});
test('빠듯해서 한 번에 안 되면 다시 짜 봄', () => { // 2026-12-31: 밤 근무 책임자 한 곳이 비었는데 다른 데서 시작하면 풀렸음
  const days = monthDays(2027, 1, { '2027-01-13': true });
  const plan = planOf('three', 14, { special: { '2027-01-10': { D: 1, E: 2, N: 1 } } });
  Object.assign(plan.rules, { run: 4, nights: 2, chief: true });
  plan.people.forEach((one, i) => { one.chief = i >= 3 && i <= 8; });
  plan.people[3].not = ['N'];
  const fixed = blank(plan, days);
  days.forEach(({ week }, d) => { if (week === 3) fixed[3][d] = OFF; });
  fixed[0][4] = OFF; fixed[1][6] = '연차'; fixed[2][0] = 'N';
  assert.equal(solveWell(plan, days, fixed).bads, 0);
});
test('빠듯한 2교대도 빈자리 없이, 고르게', () => { // 2026-12-31 방문자: 답이 있는데 야간이 여섯 날 비었음 (고르기 점수가 덜 세울수록 좋아졌음)
  for (const month of [1, 2, 3]) {
    const days = monthDays(2027, month);
    const plan = planOf('two', 12, { need: { 주: [4, 4], 야: [4, 4] } });
    Object.assign(plan.rules, { run: 4, nights: 2, rest: 2, offs: Math.floor(days.length / 3) });
    const { rows, bads } = solveWell(plan, days, blank(plan, days));
    assert.equal(bads, 0, `${month}월`);
    const offs = rows.map((row) => countRow(row, plan, days).off);
    assert.ok(Math.max(...offs) - Math.min(...offs) <= 1, `${month}월 ${offs}`);
  }
});
test('쉬는 날 수를 사람마다 같게', () => { // 2026-12-31 방문자: 열두 명은 12일, 두 명만 11일
  const days = monthDays(2027, 1);
  const plan = planOf('three', 14, { need: { D: [4, 3], E: [3, 3], N: [2, 2] } });
  const offs = solveWell(plan, days, blank(plan, days)).rows.map((row) => countRow(row, plan, days).off);
  assert.ok(Math.max(...offs) - Math.min(...offs) <= 1, String(offs));
});
test('조별로 돌아가는 차례: 날마다 조 수가 같고 달이 바뀌어도 이어짐', () => {
  for (const { text, crews, name } of CYCLES) {
    const [, k] = Object.entries(KINDS).find(([, { shifts }]) => shifts && readCycle(text, shifts));
    const plan = { ...structuredClone(k), people: Array.from({ length: crews * 2 }, (_, i) => ({ name: `사람${i}` })), cycle: { text, crews, first: { key: '2027-01-01', step: 0 } } };
    const steps = readCycle(text, k.shifts);
    plan.rules = { ...plan.rules, ...rulesBy(steps, k.shifts) };
    plan.need = Object.fromEntries(k.shifts.map(({ code }) => [code, [2, 2]]));
    const [jan, feb] = [monthDays(2027, 1), monthDays(2027, 2)];
    const rows = rowsBy(plan, jan, blank(plan, jan));
    assert.deepEqual(rows[0].slice(0, Math.min(31, steps.length)), steps.slice(0, 31), name);
    assert.deepEqual(rows[0], rows[1], '같은 조는 같은 근무');
    assert.deepEqual(check(plan, rows, jan), [], name);
    plan.people.forEach((one, p) => { one.tail = rows[p].slice(-7); });
    const next = rowsBy(plan, feb, blank(plan, feb));
    assert.deepEqual(check(plan, next, feb), [], `${name} 다음 달`);
    assert.equal(next[0][0], steps[31 % steps.length], name);
    assert.equal(badTurn(steps, k.shifts), null, name);
  }
  assert.equal(readCycle('주주야야비비', KINDS.two.shifts).join(''), '주주야야휴휴');
  assert.deepEqual([readCycle('주주X', KINDS.two.shifts), readCycle('휴휴', KINDS.two.shifts), readCycle('', KINDS.two.shifts)], [null, null, null]);
  assert.deepEqual(badTurn(readCycle('DNEE휴', KINDS.three.shifts), KINDS.three.shifts).map(({ code }) => code), ['N', 'E']);
  assert.equal(cyclesFor(KINDS.shop.shifts).length, 0);
});
test('조별 차례에서도 정해 둔 칸은 그대로', () => {
  const days = monthDays(2027, 1);
  const plan = planOf('two', 6, { cycle: { text: '주주야야휴휴', crews: 3, first: { key: '2027-01-01', step: 2 } } });
  const fixed = blank(plan, days);
  fixed[0][0] = '연차';
  const rows = rowsBy(plan, days, fixed);
  assert.deepEqual([rows[0].slice(0, 5).join(''), rows[1].slice(0, 5).join('')], ['연차야휴휴주', '야야휴휴주']);
});
test('빈자리를 메울 사람: 그날 쉬고 탈이 적은 사람부터', () => {
  const days = monthDays(2027, 1);
  const plan = planOf('two', 6, { cycle: { text: '주주야야휴휴', crews: 3, first: { key: '2027-01-01', step: 0 } }, need: { 주: [2, 2], 야: [2, 2] } });
  plan.rules = { ...plan.rules, ...rulesBy(readCycle('주주야야휴휴', plan.shifts), plan.shifts) };
  const fixed = blank(plan, days);
  fixed[0][6] = '연차';
  const rows = rowsBy(plan, days, fixed);
  const locks = rows.map((row) => row.map(() => false));
  const [short] = check(plan, rows, days);
  assert.deepEqual([short.kind, short.d, short.code], ['short', 6, '주']);
  const list = helpers(plan, rows, days, locks, 6, '주');
  assert.ok(list.length === 2 && list.every(({ p, news }) => rows[p][6] === OFF && Array.isArray(news)), JSON.stringify(list));
  rows[list[0].p][6] = '주';
  assert.ok(!check(plan, rows, days).some(({ kind }) => kind === 'short'));
  locks[list[1].p][6] = true;
  assert.equal(helpers(plan, rows, days, locks, 6, '주').length, 0, '쉬겠다고 신청한 사람은 안 나옴');
});
test('사람이 모자라면 짜기 전에 앎, 그래도 표는 나옴', () => {
  const days = monthDays(2027, 3);
  const plan = planOf('three', 6);
  const { need, have } = supply(plan, days);
  assert.ok(need > have);
  const { rows } = solve(plan, days, blank(plan, days), { rounds: 200000 });
  assert.ok(check(plan, rows, days).some(({ kind }) => kind === 'short'));
  assert.equal(offGoal(planOf('duty', 3), {}, days), null);
  assert.equal(offGoal(plan, { offs: 4 }, days), 4);
});
test('쓰던 근무표 읽기', () => {
  const grid = [['내과병동 2027년 1월 근무표'], ['번호', '성명', ...Array.from({ length: 31 }, (_, i) => i + 1), 'D', 'E'], ['', '', ...Array.from({ length: 31 }, () => '월')], [1, '김 민지', ...Array.from({ length: 31 }, (_, i) => ['D', 'd', 'Off', '/', 'N', '나이트', 'V', '교육', null][i % 9]), 9, 3], [2, '이수진', ...Array(31).fill('E'), 0, 31], ['', 'D 합계', ...Array(31).fill(3)]];
  const { people, year, month } = readRoster(grid, KINDS.three.shifts);
  assert.deepEqual([year, month, people.map(({ name }) => name)], [2027, 1, ['김 민지', '이수진']]);
  assert.deepEqual(people[0].row.slice(0, 9), ['D', 'D', OFF, OFF, 'N', 'N', '연차', '교육', '']);
  assert.equal(people[1].row.length, 31);
  assert.equal(readRoster([['이름', '전화'], ['김민지', '010']], KINDS.three.shifts), null);
  assert.deepEqual(['주', '야간', '비번'].map((text) => valueOf(text, KINDS.two.shifts)), ['주', '야', OFF]);
  assert.deepEqual(readNames('이름\n1. 김민지\n이수진, 박서연\n\n김민지'), ['김민지', '이수진', '박서연', '김민지2']);
});
test('근무 시간 한 줄 읽기', () => {
  assert.deepEqual(readShift('M 미드 근무 9:30 ~ 18:00'), { code: 'M', name: '미드 근무', start: '09:30', end: '18:00' });
  assert.deepEqual(readShift('마 마감 1500-2400'), { code: '마', name: '마감', start: '15:00', end: '00:00' });
  assert.deepEqual(['엉터리', 'D 데이', 'D 데이 25:00~30:00'].map(readShift), [null, null, null]);
  assert.deepEqual(readShifts([['이름', 1, 2], ['D', '데이 07:00~15:00'], ['김민지', 'D']]).map(({ code }) => code), ['D']);
});
test('엑셀과 달력 파일', async () => {
  const days = monthDays(2027, 2);
  const plan = planOf('three', 13);
  plan.people[0].name = '김<민지>';
  const { rows } = solve(plan, days, blank(plan, days), { rounds: 100000 });
  const bytes = new Uint8Array(await (new Blob([await toXlsx({ title: '2027년 2월 근무표', plan, rows, days, kept: `{"긴 글":"${'가'.repeat(70000)}"}` })])).arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 2)], [0x50, 0x4b]);
  const { entries } = await unzipped(bytes);
  assert.match(entries['xl/workbook.xml'], /name="근무표 설정"[^>]*state="veryHidden"/);
  assert.ok(entries['xl/worksheets/sheet1.xml'].includes('김&lt;민지&gt;'));
  const kept = [...entries['xl/worksheets/sheet2.xml'].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(([, text]) => text);
  assert.ok(kept.length === 3 && kept.every((text) => text.length <= 32767), '엑셀은 칸 하나에 3만 2천 자까지');
  const ics = toIcs({ name: '김민지', plan, row: ['N', ...days.slice(1).map(() => OFF)], days });
  assert.match(ics, /DTSTART:20270201T230000\r\nDTEND:20270202T070000\r\nSUMMARY:나이트/);
  assert.equal(ics.split('BEGIN:VEVENT').length, 2);
});
test('당직표에는 안 서는 날을 비우고 빨간 날에 선 수를 적음', async () => { // 2026-12-31 방문자: '휴'가 가득해 결재에 못 붙임
  const days = monthDays(2027, 2);
  const plan = planOf('duty', 5);
  const { rows } = solveWell(plan, days, blank(plan, days));
  const texts = tablePages({ title: '당직표', plan, rows, days }, (text, size) => [...text].length * size).flat().filter(({ op }) => op === 'text').map(({ text }) => text);
  assert.ok(!texts.includes(OFF) && texts.includes('빨간날'));
  const { entries } = await unzipped(new Uint8Array(await new Blob([await toXlsx({ title: '당직표', plan, rows, days })]).arrayBuffer()));
  assert.ok(!entries['xl/worksheets/sheet1.xml'].includes(`>${OFF}<`));
});
test('종이: 사람이 많으면 쪽을 나누고 밖으로 안 나감', () => {
  const measure = (text, size) => [...text].length * size;
  const days = monthDays(2027, 3);
  for (const n of [1, 13, 45, 80]) {
    const plan = planOf('three', n);
    const rows = plan.people.map((_, p) => days.map((__, d) => ['D', 'E', 'N', OFF, '연차'][(p + d) % 5]));
    for (const isWall of [false, true]) {
      const pages = tablePages({ title: '근무표', plan, rows, days }, measure, { isWall });
      assert.equal(pages.flat().filter(({ op, text }) => op === 'text' && /^사람\d+$/.test(text)).length, n);
      for (const o of pages.flat()) assert.ok(o.x >= 0 && o.x + (o.w ?? o.width) <= WIDE.width + 1 && o.y <= WIDE.height, JSON.stringify(o));
      for (const ops of pages) assert.ok(trim(ops).height <= WIDE.height + 1 && trim(ops).height > 100);
    }
    assert.ok(cardOf({ month: 3, name: '김민지', plan, row: rows[0], days }, measure).length > 60);
  }
});
