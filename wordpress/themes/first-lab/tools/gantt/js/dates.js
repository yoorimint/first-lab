// 날짜 셈. 날은 모두 정수 하나(1970-01-01 = 0)로 다룸. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { holidays, WEEK } from '../../roster/js/days.js';

const DAY = 86400000;
export { WEEK };
export const dayNo = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
export const partsOf = (day) => { const t = new Date(day * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), week: t.getUTCDay() }; };
export const monthEnd = (y, m) => dayNo(y, m + 1, 0);
export const todayNo = (now = new Date()) => dayNo(now.getFullYear(), now.getMonth() + 1, now.getDate());
export const iso = (day) => new Date(day * DAY).toISOString().slice(0, 10);
export const fromIso = (text) => { const time = Date.parse(`${text}T00:00:00Z`); return Number.isNaN(time) ? null : time / DAY; };
/** 그 주의 월요일 */
export const mondayOf = (day) => day - ((partsOf(day).week + 6) % 7);
export const isWeekend = (day) => { const { week } = partsOf(day); return week === 0 || week === 6; };

const years = new Map();
export function holidayOf(day) {
  const { y } = partsOf(day);
  if (!years.has(y)) years.set(y, holidays(y));
  return years.get(y).get(iso(day)) ?? '';
}
/** isWork(일정표마다 고르는 '날 세기'): true 주말·공휴일 빼고, 'six' 토요일은 일하는 날, false 날마다 */
export const isRest = (day, isWork = true) => (isWork === 'six' ? partsOf(day).week === 0 : isWeekend(day)) || Boolean(holidayOf(day));

/** 그동안 일하는 날이 며칠인지 */
export function countDays(start, end, isWork) {
  if (!isWork) return end - start + 1;
  let n = 0;
  for (let day = start; day <= end; day += 1) if (!isRest(day, isWork)) n += 1;
  return n;
}
/** 그날부터 처음 일하는 날 */
export function openDay(day, isWork) { let at = day; while (isWork && isRest(at, isWork)) at += 1; return at; }
/** start 부터 n일째 되는 날 */
export function endAfter(start, n, isWork) {
  if (!isWork) return start + Math.max(1, n) - 1;
  let at = openDay(start, isWork);
  for (let left = Math.max(1, n) - 1; left > 0; left -= 1) at = openDay(at + 1, isWork);
  return at;
}
/** 일하는 날로 n일 뒤(앞) */
export function hop(day, n, isWork) {
  if (!isWork) return day + n;
  let at = day;
  for (let left = Math.abs(n); left > 0; left -= 1) do at += Math.sign(n); while (isRest(at, isWork));
  return at;
}
/** 달을 더함. 1월 31일 + 1달 = 2월 28일 */
export function addMonths(day, n) {
  const { y, m, d } = partsOf(day);
  const last = partsOf(monthEnd(y, m + n)).d;
  return dayNo(y, m + n, Math.min(d, last));
}

const short = (day, year) => { const { y, m, d } = partsOf(day); return y === year ? `${m}/${d}` : `${String(y).slice(2)}.${m}/${d}`; };
/** '1/4~1/15'. year: 해를 안 적어도 되는 해 */
export const spanText = (start, end, year = partsOf(start).y) => (start === end ? short(start, year) : `${short(start, year)}~${short(end, partsOf(start).y)}`);
/** 달 첫날~끝날이면 '1월~3월' 처럼 */
export function monthText(start, end) {
  const [a, b] = [partsOf(start), partsOf(end)];
  if (a.d !== 1 || end !== monthEnd(b.y, b.m)) return '';
  return a.y === b.y && a.m === b.m ? `${a.m}월` : `${a.m}월~${b.y === a.y ? '' : `${String(b.y).slice(2)}년 `}${b.m}월`;
}
