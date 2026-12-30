// 타수·정확도와 기록. 타수 = 1분에 누른 글쇠 수 (맞게 친 글자만)
import { judge, strokes, strokesOf } from './hangul.js';

const DAY = 864e5;
export const speedOf = (count, ms) => (ms < 400 ? 0 : Math.round((count * 60000) / ms));

/** 줄 하나를 다 쳤을 때 → { keys 맞게 친 글쇠 수, right, wrong 글자 수, missed 틀린 글쇠 } */
export function lineScore(target, typed, slips = new Set()) {
  const states = judge(target, typed);
  const wrongAt = new Set([...slips, ...states.flatMap((s, i) => (s.state === 'ok' ? [] : [i]))]);
  const keys = states.reduce((n, s) => n + (s.state === 'ok' ? strokes(s.char).length : 0), 0);
  return { keys, right: states.length - wrongAt.size, wrong: wrongAt.size, missed: [...wrongAt].filter((i) => i < states.length).map((i) => states[i].char) };
}

/** 글자마다 처음에 어떤 글쇠를 잘못 눌렀는지: 바르게 쳐야 했던 글쇠 */
export function slipKey(want, got) {
  const [a, b] = [strokes(want), strokes(got)];
  return a.find((k, i) => b[i] !== k) ?? a.at(-1);
}

export const exact = (right, wrong) => (right + wrong ? Math.round((right / (right + wrong)) * 1000) / 10 : 0);

/** 기록 [{ at, mode, speed, exact }] → 날마다 가장 빠른 것 [{ day, speed }] 오래된 것부터 */
export function daily(records, days = 14, now = Date.now()) {
  const best = new Map();
  const dayOf = (t) => new Date(t).toLocaleDateString('sv-SE');
  for (const r of records) if (now - r.at < days * DAY) best.set(dayOf(r.at), Math.max(best.get(dayOf(r.at)) ?? 0, r.speed));
  return [...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, speed]) => ({ day, speed }));
}

/** 며칠 이어서 했는지. 오늘 아직 안 했으면 어제까지 센 날 */
export function streak(records, now = Date.now()) {
  const days = new Set(records.map((r) => new Date(r.at).toLocaleDateString('sv-SE')));
  const has = (back) => { const d = new Date(now); d.setDate(d.getDate() - back); return days.has(d.toLocaleDateString('sv-SE')); };
  let n = 0;
  for (let i = has(0) ? 0 : 1; has(i); i += 1) n += 1;
  return n;
}

/** 자주 틀리는 글쇠: 다섯 번 넘게 친 것 가운데 틀린 비율이 높은 것부터 */
export function weakKeys(tally, most = 5) {
  return Object.entries(tally).filter(([, { hit, miss }]) => miss >= 3 && miss / (hit + miss) > 0.04).sort(([, a], [, b]) => b.miss / (b.hit + b.miss) - a.miss / (a.hit + a.miss)).slice(0, most).map(([k]) => k);
}
export function addTally(tally, target, slipped) {
  const next = { ...tally };
  const add = (k, what) => { next[k] = { hit: 0, miss: 0, ...next[k] }; next[k][what] += 1; };
  for (const k of strokesOf(target)) if (k !== ' ') add(k, 'hit');
  for (const k of slipped) if (k !== ' ') add(k, 'miss');
  return next;
}
