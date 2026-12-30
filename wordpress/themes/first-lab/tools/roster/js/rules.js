// 근무의 종류와 규칙, 어긴 곳 찾기 (화면 없음. 검사: tests/test_roster_tool.mjs)
/** 칸에 적는 말: 근무의 code, OFF 쉬는 날, 그 밖의 글(연차·교육 등)은 쉬지만 쉬는 날 수에는 안 셈 */
export const OFF = '휴';
export const LEAVE = '연차';
export const TAIL = 7; // 지난달 끝에서 이어 보는 날 수

const shift = (code, name, start, end, hue) => ({ code, name, start, end, hue });
/** 처음 고르는 근무 방식. need: [평일, 쉬는 날] 필요한 사람. fill: 남는 사람을 넣을 근무 ('' 이면 더 쉼) */
export const KINDS = {
  three: { name: '3교대', note: '병동·생산', shifts: [shift('D', '데이', '07:00', '15:00', 0), shift('E', '이브닝', '15:00', '23:00', 1), shift('N', '나이트', '23:00', '07:00', 2)], need: { D: [3, 2], E: [2, 2], N: [2, 2] }, rules: { run: 5, nights: 3, rest: 2, fill: 'D' }, sample: 13 },
  two: { name: '2교대', note: '주간·야간', shifts: [shift('주', '주간', '08:00', '20:00', 0), shift('야', '야간', '20:00', '08:00', 2)], need: { 주: [2, 2], 야: [2, 2] }, rules: { run: 4, nights: 2, rest: 1, fill: '' }, sample: 8 },
  crew: { name: '조별 교대', note: '4조 3교대 · 3조 2교대', hasCycle: true, sample: 8 },
  shop: { name: '매장', note: '카페·편의점', way: '오픈·마감 두 번', other: 'day',  shifts: [shift('오', '오픈', '09:00', '15:00', 0), shift('마', '마감', '15:00', '22:00', 1)], need: { 오: [1, 2], 마: [1, 2] }, rules: { run: 5, nights: 0, rest: 0, fill: '' }, sample: 5 },
  day: { name: '매장', way: '아침·오후·밤 세 번', isPart: true, shifts: [shift('아', '아침', '07:00', '15:00', 0), shift('오', '오후', '15:00', '23:00', 1), shift('밤', '밤', '23:00', '07:00', 2)], need: { 아: [1, 1], 오: [1, 1], 밤: [1, 1] }, rules: { run: 5, nights: 5, rest: 1, fill: '' }, sample: 6 },
  guard: { name: '경비', note: '24시간 격일', hasCycle: true, shifts: [shift('당', '당번', '07:00', '07:00', 2)], need: { 당: [1, 1] }, rules: { run: 1, nights: 1, rest: 1, fill: '', isDuty: true }, sample: 6 },
  duty: { name: '당직', note: '하루 한 명', shifts: [shift('당', '당직', '18:00', '09:00', 2)], need: { 당: [1, 1] }, rules: { run: 1, nights: 1, rest: 1, fill: '', isDuty: true, isBlank: true }, sample: 6 }, // isBlank: 낮에는 출근하므로 안 서는 날을 '휴'로 적지 않음
};

const minutes = (text) => { const [h, m] = text.split(':').map(Number); return h * 60 + (m || 0); };
/** 한 번 일하는 시간(분) */
export const lengthOf = ({ start, end }) => { const n = minutes(end) - minutes(start); return n > 0 ? n : n + 1440; };
/** 밤 근무: 자정을 넘겨 새벽 5시까지 이어지는 근무 */
export const isNight = (one) => minutes(one.start) + lengthOf(one) >= 1440 + 300;
const MIN_REST = 11 * 60; // 이보다 짧게 쉬고 다시 나오는 순서는 막음
/** 오늘 a 다음 날 b 로 나와도 되는지 */
export const canFollow = (a, b) => 1440 + minutes(b.start) - minutes(a.start) - lengthOf(a) >= MIN_REST;

/** 그 사람이 할 수 있는 근무 */
export const canOf = (person, shifts) => shifts.map(({ code }) => code).filter((code) => !person.not?.includes(code));
/** 그날 그 근무에 필요한 사람. special 그날만, weekly 그 요일마다 따로 정한 것이 먼저 */
export const needOf = ({ need, weekly = {}, special = {} }, day, code) => special[day.key]?.[code] ?? weekly[day.week]?.[code] ?? need[code]?.[day.isRed ? 1 : 0] ?? 0;
export const isWork = (value, shifts) => shifts.some(({ code }) => code === value);

/** 한 달에 쉬어야 하는 날: 정해 두지 않으면 토·일·공휴일 수. 당직과 조별 교대는 안 셈 */
export const offGoal = (plan, person, days) => (plan.rules.isDuty || plan.cycle ? null : person.offs ?? plan.rules.offs ?? days.filter(({ isRed }) => isRed).length);

/** 사람마다 센 것: { 근무마다, off 쉰 날, leave 연차, red 쉬는 날에 일한 수, minutes } */
export function countRow(row, { shifts }, days) {
  const out = { off: 0, leave: 0, red: 0, minutes: 0, by: Object.fromEntries(shifts.map(({ code }) => [code, 0])) };
  row.forEach((value, d) => {
    const one = shifts.find(({ code }) => code === value);
    if (one) { out.by[value] += 1; out.minutes += lengthOf(one); if (days[d].isRed) out.red += 1; } else if (value === OFF) out.off += 1; else if (value) out.leave += 1;
  });
  return out;
}
/** 표 오른쪽에 세는 것: 근무마다, 모두 더한 것, 쉰 날 (당직표는 쉰 날 대신 빨간 날에 선 수) */
export const TOTAL = '계';
export const ON_RED = '빨간날';
export const sumsOf = ({ shifts, rules }) => [...shifts.map(({ code }) => code), ...(shifts.length > 1 ? [TOTAL] : []), rules.isBlank ? ON_RED : OFF];
/** 종이와 엑셀에 적는 말 */
export const printed = (value, { rules }) => (rules.isBlank && value === OFF ? '' : value);
export const sumIn = (count, label) => (label === ON_RED ? count.red : label === OFF ? count.off : label === TOTAL ? Object.values(count.by).reduce((a, b) => a + b, 0) : count.by[label]);
/** 날마다 그 근무에 있는 사람 수 */
export const countDay = (rows, d, code) => rows.reduce((n, row) => n + (row[d] === code ? 1 : 0), 0);

/**
 * 어긴 곳 → [{ kind, text, p 사람, d 날, bad 꼭 고칠 것인지 }]. plan: { shifts, need, rules, people: [{ name, not, chief, offs, tail }] }, rows: 사람마다 한 달
 * 비어 있는 칸은 아직 안 정한 것이라 보지 않음
 */
export function check(plan, rows, days) {
  const { shifts, rules, people } = plan;
  const by = new Map(shifts.map((one) => [one.code, one]));
  const out = [];
  const say = (kind, bad, d, text, p = -1) => out.push({ kind, bad, d, p, text });
  days.forEach((day, d) => {
    if (rows.every((row) => !row[d])) return;
    const isFull = rows.every((row) => row[d]);
    for (const { code, name } of shifts) {
      const [has, need] = [countDay(rows, d, code), needOf(plan, day, code)];
      if (isFull && has < need) out.push({ kind: 'short', bad: true, d, p: -1, code, text: `${day.day}일 ${name} ${need - has}명 모자람` });
      if (plan.rules.chief && need && has && !rows.some((row, p) => row[d] === code && people[p].chief)) say('chief', true, d, `${day.day}일 ${name}에 책임자가 없음`);
    }
  });
  rows.forEach((own, p) => {
    const { name, tail = [] } = people[p];
    const row = [...tail, ...own];
    const from = tail.length;
    const dayOf = (i) => (i < from ? `지난달 끝` : `${i - from + 1}일`);
    const mark = (kind, bad, i, text) => { if (i >= from) say(kind, bad, i - from, `${name}: ${text}`, p); };
    let [run, nights] = [0, 0];
    row.forEach((value, i) => {
      const now = by.get(value);
      const prev = by.get(row[i - 1]);
      if (now && i >= from && !canOf(people[p], shifts).includes(value)) mark('not', true, i, `${dayOf(i)}에 안 하기로 한 ${now.name}`);
      if (now && prev && !canFollow(prev, now)) mark('order', true, i, `${dayOf(i - 1)} ${prev.name} 다음 날 ${now.name}`);
      run = now ? run + 1 : 0;
      if (run === rules.run + 1) mark('run', true, i, `${dayOf(i)}에 ${run}일째 이어서 일함`);
      const isDark = Boolean(now && isNight(now));
      if (isDark) nights += 1;
      if (rules.nights && nights === rules.nights + 1 && isDark) mark('nights', true, i, `${dayOf(i)}에 밤 근무 ${nights}번째 이어짐`);
      if (!isDark && nights) {
        if (value) { // 밤 근무가 끝난 뒤 쉬는 날
          const rested = row.slice(i, i + rules.rest).findIndex((next) => by.has(next));
          if (rested > 0 || (rested === 0 && rules.rest && (!prev || canFollow(prev, now)))) mark('rest', true, i + rested, `밤 근무 뒤 ${rested}일만 쉬고 ${dayOf(i + rested)}에 나옴`);
        }
        nights = 0;
      }
    });
    const goal = offGoal(plan, people[p], days);
    if (goal !== null && own.every(Boolean)) {
      const { off } = countRow(own, plan, days);
      if (off < goal) say('off', false, -1, `${name}: 쉬는 날 ${goal}일 가운데 ${goal - off}일 모자람`, p);
    }
  });
  return out.sort((a, b) => b.bad - a.bad || a.d - b.d);
}

/** 빈자리를 메울 만한 사람: 그날 쉬고 그 근무를 할 수 있는 사람 → [{ p, name, news 새로 깨지는 규칙, works 이 달 근무 수 }]. 탈이 적은 사람부터 */
export function helpers(plan, rows, days, locks, d, code) {
  const before = new Set(check(plan, rows, days).map(({ text }) => text));
  return plan.people.flatMap((person, p) => {
    if (rows[p][d] !== OFF || locks[p][d] || !canOf(person, plan.shifts).includes(code)) return [];
    const next = rows.map((row, i) => (i === p ? row.map((value, day) => (day === d ? code : value)) : row));
    const news = check(plan, next, days).filter(({ text, kind, p: who }) => who === p && kind !== 'off' && !before.has(text)).map(({ text }) => text.replace(`${person.name}: `, ''));
    return [{ p, name: person.name, news, works: Object.values(countRow(rows[p], plan, days).by).reduce((a, b) => a + b, 0) }];
  }).sort((a, b) => a.news.length - b.news.length || a.works - b.works);
}
