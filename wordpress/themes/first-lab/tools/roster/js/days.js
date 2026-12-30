// 달력: 한 달의 날과 공휴일. 음력 날짜는 브라우저의 달력으로 셈 (검사: tests/test_roster_tool.mjs)
const lunar = new Intl.DateTimeFormat('ko-KR-u-ca-dangi', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const DAY = 86400000;
const at = (y, m, d) => Date.UTC(y, m - 1, d);
const key = (time) => new Date(time).toISOString().slice(0, 10);
const weekday = (time) => new Date(time).getUTCDay();
/** 음력 월·일 → 그해의 양력 */
function solar(year, month, day) {
  for (let time = at(year, 1, 1); time < at(year + 1, 1, 1); time += DAY) if (lunar.format(time).replace(/\s/g, '').replace(/\.$/, '') === `${month}.${day}`) return time;
  return null;
}

/** 관공서의 공휴일: '2027-02-07' → '설날'. 대체공휴일까지. 선거일·임시공휴일은 없음 (화면에서 눌러 더함) */
export function holidays(year) {
  const out = new Map();
  const [seol, buddha, chuseok] = [solar(year, 1, 1), solar(year, 4, 8), solar(year, 8, 15)];
  const long = [[seol, '설날'], [chuseok, '추석']].filter(([time]) => time !== null).map(([time, name]) => ({ name, days: [time - DAY, time, time + DAY] }));
  // weekend: 겹치면 하루 더 쉬는 요일
  const all = [
    { name: '새해 첫날', days: [at(year, 1, 1)], weekend: null },
    ...long.map((one) => ({ ...one, weekend: [0] })),
    ...[[3, 1, '삼일절'], [5, 1, '노동절'], [5, 5, '어린이날'], [7, 17, '제헌절'], [8, 15, '광복절'], [10, 3, '개천절'], [10, 9, '한글날'], [12, 25, '성탄절']].map(([m, d, name]) => ({ name, days: [at(year, m, d)], weekend: [0, 6] })),
    ...(buddha === null ? [] : [{ name: '부처님오신날', days: [buddha], weekend: [0, 6] }]),
    { name: '현충일', days: [at(year, 6, 6)], weekend: null },
  ];
  const times = new Map();
  for (const { days } of all) for (const time of days) times.set(time, (times.get(time) ?? 0) + 1);
  for (const { name, days } of all) for (const time of days) if (!out.has(key(time))) out.set(key(time), name);
  const isFree = (time) => !out.has(key(time)) && weekday(time) !== 0 && weekday(time) !== 6;
  const made = new Set();
  for (const { name, days, weekend } of all.sort((a, b) => a.days[0] - b.days[0])) {
    if (!weekend || !days.some((time) => weekend.includes(weekday(time)) || (times.get(time) > 1 && !made.has(time)))) continue;
    days.forEach((time) => made.add(time));
    let next = days.at(-1) + DAY;
    while (!isFree(next)) next += DAY;
    out.set(key(next), `${name} 대체공휴일`);
  }
  return out;
}

export const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 한 달의 날들 [{ key, day, week, holiday }]. flips: 눌러서 바꾼 날 { '2027-02-10': true 쉬는 날 | false 평일 } */
export function monthDays(year, month, flips = {}) {
  const names = holidays(year);
  return Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, i) => {
    const time = at(year, month, i + 1);
    const id = key(time);
    const holiday = flips[id] === true ? names.get(id) ?? '쉬는 날' : flips[id] === false ? '' : names.get(id) ?? '';
    const week = weekday(time);
    return { key: id, day: i + 1, week, holiday, isRed: Boolean(holiday) || (flips[id] !== false && (week === 0 || week === 6)) };
  });
}
/** 앞뒤 달 */
export function moveMonth({ year, month }, by) { const n = year * 12 + month - 1 + by; return { year: Math.floor(n / 12), month: (n % 12) + 1 }; }
