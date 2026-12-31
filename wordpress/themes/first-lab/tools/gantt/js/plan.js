// 일정표 하나: { title, unit, look, hue, isWork, shows, jobs }. 이어 붙인 일정 밀기, 묶음의 기간, 글로 적기. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { addMonths, countDays, endAfter, hop, iso, isRest, monthEnd, openDay, partsOf } from './dates.js';
import { readPaste } from './paste.js';
import { endOf, readText } from './read.js';

export const MOST = 300;
export const newId = () => Math.random().toString(36).slice(2, 9);
export const UNITS = { auto: '자동', day: '하루씩', week: '한 주씩', month: '한 달씩', quarter: '분기씩' };
export const LOOKS = { bar: '막대', cell: '칸 채우기' };
export const COLORS = { group: '단계마다 색', one: '한 가지 색', mono: '흑백 (인쇄)' };
export const blankPlan = () => ({ title: '', unit: 'auto', look: 'bar', color: 'group', isWork: true, shows: { who: true, span: true, done: false }, jobs: [] });

const byId = (jobs) => new Map(jobs.map((job) => [job.id, job]));
/** from 이 id 뒤에 (몇 다리 건너서라도) 이어 붙어 있는지 */
export function isBehind(jobs, from, id) {
  const all = byId(jobs);
  for (let [at, left] = [all.get(from), jobs.length]; at && left >= 0; at = all.get(at.after), left -= 1) if (at.id === id) return true;
  return false;
}
/** 앞 일정이 끝난 다음 날부터 하는 일정들을 제자리로 밂. 길이는 그대로 */
export function settle(plan) {
  const { jobs, isWork } = plan;
  const all = byId(jobs);
  const isSet = new Set();
  const place = (job, trail) => {
    if (isSet.has(job.id)) return;
    const front = all.get(job.after);
    if (!front || front.kind !== 'job' || trail.has(job.id)) delete job.after;
    else {
      place(front, new Set([...trail, job.id]));
      if (job.after) {
        const start = openDay(front.end + 1, isWork);
        if (start !== job.start) [job.start, job.end] = [start, moveEnd(job, start, isWork)];
      }
    }
    isSet.add(job.id);
  };
  for (const job of jobs) if (job.kind === 'job') place(job, new Set());
  return plan;
}
/** 시작을 옮겼을 때의 끝. 달 단위로 꽉 찬 일정은 달 단위로 */
export function moveEnd({ start, end }, to, isWork) {
  if (start === end) return to;
  const [a, b, c] = [partsOf(start), partsOf(end), partsOf(to)];
  if (a.d === 1 && end === monthEnd(b.y, b.m) && c.d === 1) return monthEnd(c.y, c.m + (b.y - a.y) * 12 + b.m - a.m);
  const n = countDays(start, end, isWork);
  return n ? endAfter(to, n, isWork) : to + end - start;
}

/** 일하지 않는 날이라 색을 안 채울 칸인지. 일부러 쉬는 날에 잡은 일정(토요일 행사)은 채움 */
export const isOff = ({ isRest: isClosed, from }, { kind, start, end }, isWork) => Boolean(isWork && isClosed && kind === 'job' && countDays(start, from, isWork) && countDays(from, end, isWork)); // 앞뒤로 일하는 날이 있는 쉬는 날만. 쉬는 날에 시작하거나 끝나면 그날은 하는 날

/** 날 세기를 바꿈. 이어 붙은 일정들은 '3일'이 그대로 3일이게 끝을 다시 셈하고, 날짜로 정한 일정은 그 날짜 그대로 */
export function recount(plan, isWork) {
  const fronts = new Set(plan.jobs.map(({ after }) => after));
  const long = plan.jobs.filter(({ kind, id, after }) => kind === 'job' && (after || fronts.has(id))).map((job) => [job, Math.max(1, countDays(job.start, job.end, plan.isWork))]);
  plan.isWork = isWork;
  settle(plan);
  for (const [job, n] of long) { job.end = endAfter(job.start, n, isWork); settle(plan); }
}
/** 첫 일정을 to 로 옮기고 나머지도 같은 간격으로: 몇 주를 옮기면 요일 그대로, 아니면 일하는 날 수로 재서 서로 겹치지 않게 */
export function shiftAll(plan, to) {
  const { isWork } = plan;
  const jobs = plan.jobs.filter(({ kind }) => kind === 'job');
  const { start: from } = spanOf(plan);
  const [a, b] = [partsOf(from), partsOf(to)];
  const months = a.d === 1 && b.d === 1 && jobs.every(({ start }) => partsOf(start).d === 1) ? (b.y - a.y) * 12 + b.m - a.m : null; // 달 단위로 꽉 찬 표
  const by = to - from;
  for (const job of jobs) {
    if (months === null && by % 7 === 0 && !job.after) {
      const isOpen = isWork && !isRest(job.start, isWork);
      [job.start, job.end] = [openDay(job.start + by, isOpen && isWork), job.end + by];
      job.end = Math.max(job.start, job.end);
      continue;
    }
    const start = months !== null ? addMonths(job.start, months) : isWork && !isRest(job.start, isWork) ? endAfter(to, countDays(from, job.start, isWork), isWork) : job.start + by;
    [job.start, job.end] = [start, moveEnd(job, start, isWork)];
  }
}
/** 한 일정의 끝이 바뀐 만큼 그 뒤에 시작하던 일정들도 */
export function pushLater(plan, job, was) {
  const { isWork } = plan;
  const by = job.end > was ? countDays(was + 1, job.end, isWork) : -countDays(job.end + 1, was, isWork);
  for (const one of laterThan(plan, job, was)) { const start = hop(one.start, by, isWork); [one.start, one.end] = [start, moveEnd(one, start, isWork)]; }
}
/** 이어 붙이지 않은, 그날 뒤에 시작하는 일정들 */
export const laterThan = ({ jobs }, job, day) => jobs.filter((one) => one.kind === 'job' && one !== job && !one.after && one.start > day);

/** 읽은 것(read.js) → 일정들. 길이만 적은 것은 앞 일정 뒤에 이어 붙임. first: 길이만 적은 첫 일정의 날, front: 이미 있는 일정 가운데 이어 붙일 것 */
export function toJobs(found, { today, isWork, front = null, first = today }) {
  let last = front;
  const made = new Map(); // 읽은 것 → 일정
  return found.map((one) => {
    const dye = one.color === undefined ? {} : { color: one.color };
    if (one.kind === 'head') return { id: newId(), kind: 'head', name: one.name, ...dye };
    const { long, name, who, done } = one;
    const start = one.start ?? openDay(last ? last.end + 1 : first, isWork);
    const job = { id: newId(), kind: 'job', name, who, done, ...dye, start, end: one.end ?? endOf(start, long, isWork) };
    if (one.front && made.has(one.front)) job.after = made.get(one.front).id; else if (long && last) job.after = last.id;
    made.set(one, job);
    last = job;
    return job;
  });
}
export const fromText = (text, { today, isWork = true, front = null, base = null, near = front?.start ?? null, first }) => toJobs(readText(text, { today, isWork, near, base }), { today, isWork, front, first });

/** 통째로 붙인 글 → 일정표에 넣을 것 { title, isWork, jobs, isDated 언제인지 적힌 줄이 셋에 하나는 되는지 } */
export function fromPaste(text, { today }) {
  const { title, isWork = true, found } = readPaste(text, { today, isWork: true });
  const own = found.filter(({ kind }) => kind === 'job');
  return { title, isWork, jobs: toJobs(found, { today, isWork }), isDated: own.filter(({ start, long }) => start !== undefined || long).length * 3 >= own.length };
}

/** 화면과 종이에 나갈 줄: 묶음에는 아래 일정들을 합친 기간이 붙음. hue: 몇째 묶음인지 */
export function rowsOf({ jobs, isWork }) {
  let hue = jobs[0]?.kind === 'head' ? -1 : 0;
  const rows = jobs.map((job) => { if (job.kind === 'head') hue += 1; return { ...job, hue: job.color ?? hue }; });
  rows.forEach((row, i) => {
    if (row.kind === 'job') { row.days = Math.max(1, countDays(row.start, row.end, isWork)); row.hue = row.color ?? rows.slice(0, i).findLast(({ kind }) => kind === 'head')?.hue ?? 0; return; }
    const kids = [];
    for (const kid of rows.slice(i + 1)) { if (kid.kind === 'head') break; kids.push(kid); }
    if (!kids.length) return;
    row.start = Math.min(...kids.map(({ start }) => start));
    row.end = Math.max(...kids.map(({ end }) => end));
    row.days = Math.max(1, countDays(row.start, row.end, isWork));
    const all = kids.reduce((n, { start, end }) => n + end - start + 1, 0);
    row.done = Math.round(kids.reduce((n, { start, end, done }) => n + (end - start + 1) * (done || 0), 0) / all);
  });
  return rows;
}
/** 하루짜리(보고·마감)는 마름모로. 하루씩 보는 표에서는 한 칸이 곧 하루라 그대로 칸으로 */
export const isPoint = ({ kind, start, end }, unit) => kind === 'job' && start === end && unit !== 'day';
/** 전체 기간 */
export function spanOf({ jobs }) {
  const all = jobs.filter(({ kind }) => kind === 'job');
  return all.length ? { start: Math.min(...all.map(({ start }) => start)), end: Math.max(...all.map(({ end }) => end)) } : null;
}

/** 고쳐 쓸 글로. 다시 읽으면(fromOutline) 그대로 돌아옴 */
export function toText({ jobs }) {
  const names = new Map(jobs.map(({ id, name }) => [id, name]));
  return jobs.map(({ kind, name, start, end, who, done, after }) => (kind === 'head' ? `[${name}]` : [name, start === end ? iso(start) : `${iso(start)}~${iso(end)}`, who, done ? `${done}%` : '', after ? `앞: ${names.get(after)}` : ''].filter(Boolean).join(' / '))).join('\n');
}
/** 고친 글 → 일정들. 이름이 같은 것은 색과 이어 붙임을 물려받음 */
export function fromOutline(text, plan, today) {
  const old = new Map(plan.jobs.map((job) => [`${job.kind}:${job.name}`, job]));
  const fronts = [];
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim()).map((line, i) => { const [, rest, front] = /^(.*?)\s*\/\s*앞\s*[:：]\s*(.+?)\s*$/.exec(line) ?? [null, line, '']; fronts[i] = front; return rest; });
  const { start = null } = spanOf(plan) ?? {};
  const jobs = fromText(lines.join('\n'), { today, isWork: plan.isWork, near: start, first: start ?? today });
  const kept = new Map(); // 새로 붙은 id → 전에 쓰던 id
  jobs.forEach((job, i) => {
    const same = old.get(`${job.kind}:${job.name}`);
    if (same) { old.delete(`${job.kind}:${job.name}`); kept.set(job.id, same.id); job.id = same.id; if (same.color !== undefined) job.color = same.color; }
    if (fronts[i]) job.front = fronts[i];
  });
  for (const job of jobs) if (kept.has(job.after)) job.after = kept.get(job.after);
  const ids = new Set(jobs.map(({ id }) => id));
  for (const job of jobs) { if (job.front) { const front = jobs.find((one) => one !== job && one.kind === 'job' && one.name === job.front); if (front) job.after = front.id; delete job.front; } if (job.after && !ids.has(job.after)) delete job.after; }
  return jobs;
}
export { addMonths };
