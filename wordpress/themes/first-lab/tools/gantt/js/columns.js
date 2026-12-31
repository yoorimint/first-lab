// 기간을 칸으로 나눔: 하루·한 주·한 달·분기. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { addMonths, dayNo, holidayOf, isRest, mondayOf, partsOf, WEEK } from './dates.js';

const MOST = { day: 62, week: 53, month: 48 }; // 종이에서 이보다 많으면 한 단계 큰 칸으로
const MOST_SEEN = { day: 400, week: 160, month: 120 }; // 화면은 옆으로 밀어 볼 수 있음
const STEPS = ['day', 'week', 'month', 'quarter'];
const FIT = { day: 42, week: 27 * 7, month: 27 * 31 }; // 자동: 이 날 수까지
/** 고른 단위와 전체 기간 → 쓸 단위. isSeen: 화면에 그릴 때 */
export function unitFor(unit, { start, end }, isSeen = false) {
  const days = end - start + 1;
  if (!STEPS.includes(unit)) return STEPS.find((one) => days <= (FIT[one] ?? Infinity));
  return STEPS.slice(STEPS.indexOf(unit)).find((one) => one === 'quarter' || columnsOf({ start, end }, one).length <= (isSeen ? MOST_SEEN : MOST)[one]);
}

const monthStart = (day) => day - partsOf(day).d + 1;
const quarterStart = (day) => { const { y, m } = partsOf(day); return dayNo(y, Math.floor((m - 1) / 3) * 3 + 1, 1); };
const FIRST = { day: (day) => day, week: mondayOf, month: monthStart, quarter: quarterStart };
const NEXT = { day: (day) => day + 1, week: (day) => day + 7, month: (day) => addMonths(day, 1), quarter: (day) => addMonths(day, 3) };
/** 그 주가 든 달과 몇째 주인지 (목요일이 든 달) */
export function weekNo(monday) { const { y, m, d } = partsOf(monday + 3); return { y, m, n: Math.ceil(d / 7) }; }
/** 칸들 [{ from, to, label 칸 이름, sub 작은 글, group 윗줄 이름, isRest, holiday }]. more: 뒤에 더 붙일 칸 수, isWork: 날 세기 (dates.js isRest) */
export function columnsOf({ start, end }, unit, { more = 0, isWork = true } = {}) {
  const out = [];
  let left = more;
  for (let from = FIRST[unit](start); from <= end || left > 0; from = NEXT[unit](from)) {
    if (from > end) left -= 1;
    const to = NEXT[unit](from) - 1;
    const { y, m, d, week } = partsOf(from);
    if (unit === 'day') out.push({ from, to, label: String(d), sub: WEEK[week], group: `${y}년 ${m}월`, isRest: isRest(from, isWork || true), holiday: holidayOf(from) });
    else if (unit === 'week') { const one = weekNo(from); out.push({ from, to, label: `${one.n}주`, sub: `${m}/${d}`, group: `${one.y}년 ${one.m}월` }); }
    else if (unit === 'month') out.push({ from, to, label: `${m}월`, sub: '', group: `${y}년` });
    else out.push({ from, to, label: `${(m + 2) / 3}분기`, sub: '', group: `${y}년` });
  }
  return out;
}
/** 윗줄: 이어진 칸을 묶음 [{ label, at, count }]. 해가 하나뿐이면 달 이름만 */
export function groupsOf(columns) {
  const out = [];
  columns.forEach(({ group }, at) => { if (out.at(-1)?.label === group) out.at(-1).count += 1; else out.push({ label: group, at, count: 1 }); });
  return out.map((one, i) => ({ ...one, label: /월$/.test(one.label) && i && out[i - 1].label.slice(0, 4) === one.label.slice(0, 4) ? one.label.slice(6) : one.label }));
}
/** 일정이 칸의 몇째부터 몇째까지 걸치는지 */
export const cellsOf = (columns, { start, end }) => ({ from: columns.findIndex(({ to }) => to >= start), to: columns.findLastIndex(({ from }) => from <= end) });
