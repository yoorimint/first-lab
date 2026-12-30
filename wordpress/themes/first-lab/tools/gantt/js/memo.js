// 우리가 만든 엑셀을 다시 열 때 단계·이어 붙임·색·모양까지 되살리려고 숨은 시트에 적어 두는 쪽지. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { openDay } from './dates.js';

export const MEMO = '_일정표'; // 숨은 시트 이름
export const MAIN_SHEET = '일정표';
/** 일정표 → 쪽지의 줄들 [[글자]]. 첫 줄은 모양, 나머지는 줄마다 [이름, 종류, 앞 일정, 색] */
export function memoRows({ unit, look, color, isWork, shows, jobs }) {
  const names = new Map(jobs.map(({ id, name }) => [id, name]));
  return [[JSON.stringify({ unit, look, color, isWork, shows })], ...jobs.map((job) => [job.name, job.kind, names.get(job.after) ?? '', String(job.color ?? '')])];
}
/** 쪽지 + 보이는 시트에서 읽은 일정들 → { look: 모양, found }. 날짜는 엑셀에서 고친 것을 따르고, 쪽지는 이름이 같은 줄에만 */
export function withMemo(memo, found) {
  let look = {};
  try { look = JSON.parse(memo[0]?.[0] ?? '{}'); } catch { /* 손댄 쪽지는 모양만 버림 */ }
  const isWork = look.isWork ?? true;
  const left = memo.slice(1);
  const out = found.map((one) => {
    const i = left.findIndex(([name]) => name === one.name);
    if (i < 0) return { ...one };
    const [[, kind, after, color]] = left.splice(i, 1);
    const dye = color ? { color: Number(color) } : {};
    return kind === 'head' ? { kind: 'head', name: one.name, ...dye } : { ...one, ...dye, after };
  });
  out.forEach((one) => {
    const front = one.after && out.find(({ kind, name }) => kind === 'job' && name === one.after);
    if (front && front !== one && one.start === openDay(front.end + 1, isWork)) one.front = front; // 엑셀에서 따로 옮겼으면 안 붙임
    delete one.after;
  });
  return { look, found: out };
}
