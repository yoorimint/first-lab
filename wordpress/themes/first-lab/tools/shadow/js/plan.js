// 어디까지 했고 언제 다시 볼지 (화면 없음). 날짜 계산은 암기 카드와 같은 것 (recall/js/plan.js)
import { dayNo, rate, streakOf } from '../../recall/js/plan.js';

export const GOOD = 0.8; // 이만큼 알아들었으면 잘 말한 것
/** kept: { cards: { '대화:줄': { at, day } } 다시 볼 문장, seen: { 대화: [한 줄의 번호] }, log: { 날: 한 문장 수 }, own: [내 자료의 목록], set: 고른 것들 } */
export const fresh = () => ({ cards: {}, seen: {}, log: {}, own: [], set: { way: 'speak', en: true, ko: true, read: false } });
export const keyOf = (id, at) => `${id}:${at}`;
export const partsOf = (key) => { const cut = key.lastIndexOf(':'); return { id: key.slice(0, cut), at: Number(key.slice(cut + 1)) }; };

/** 한 문장을 했음 */
export function practiced(kept, id, at, today = dayNo()) {
  kept.log[today] = (kept.log[today] ?? 0) + 1;
  kept.seen[id] = [...(kept.seen[id] ?? []).filter((n) => n !== at), at]; // 마지막에 한 것이 맨 뒤
}
export const seenCount = (kept, id) => kept.seen[id]?.length ?? 0;

/** 어려운 문장으로 표시: 내일 다시 */
export function markHard(kept, key, today = dayNo()) { kept.cards[key] = rate(kept.cards[key] ?? {}, 'no', today); }
export function unmark(kept, key) { delete kept.cards[key]; }
/** 다시 본 결과: 잘했으면 점점 뜸하게, 아니면 내일 또 */
export function reviewed(kept, key, good, today = dayNo()) { if (kept.cards[key]) kept.cards[key] = rate(kept.cards[key], good ? 'yes' : 'no', today); }

/** 오늘 다시 볼 문장 (오래 밀린 순) */
export const dueKeys = (kept, today = dayNo()) => Object.keys(kept.cards).filter((key) => kept.cards[key].at.d <= today).sort((a, b) => kept.cards[a].at.d - kept.cards[b].at.d);
/** 다음에 볼 날까지 며칠과 몇 문장 */
export function nextReview(kept, today = dayNo()) {
  const days = Object.values(kept.cards).map((card) => Math.max(card.at.d, today + 1));
  if (!days.length) return null;
  const day = Math.min(...days);
  return { days: day - today, count: days.filter((d) => d === day).length };
}
export const streak = (kept, today = dayNo()) => streakOf(kept.log, today);
export const todayCount = (kept, today = dayNo()) => kept.log[today] ?? 0;

/** 다음에 할 대화: 하다 만 것 → 아직 안 한 첫 번째 → (다 했으면) 가장 처음 것 */
export function nextLesson(kept, lessons) {
  const left = lessons.filter((one) => seenCount(kept, one.id) < one.lines.length);
  return left.find((one) => seenCount(kept, one.id)) ?? left[0] ?? lessons[0];
}
/** 이어서 할 줄: 마지막에 한 문장 다음부터 안 한 것. 건너뛴 앞 문장은 뒤를 다 하고 나서 */
export function nextLine(kept, id, count) {
  const seen = kept.seen[id] ?? [];
  const left = Array.from({ length: count }, (_, i) => i).filter((i) => !seen.includes(i));
  return left.find((i) => i > (seen.at(-1) ?? -1)) ?? left[0] ?? 0;
}
/** 내 자료에서 한 줄을 뺌: 뒤의 번호를 하나씩 당김 */
export function dropLine(kept, id, at) {
  const moved = (n) => (n > at ? n - 1 : n);
  if (kept.seen[id]) kept.seen[id] = kept.seen[id].filter((n) => n !== at).map(moved);
  kept.cards = Object.fromEntries(Object.entries(kept.cards).filter(([key]) => key !== keyOf(id, at)).map(([key, card]) => { const part = partsOf(key); return [part.id === id ? keyOf(id, moved(part.at)) : key, card]; }));
  const own = kept.own.find((one) => one.id === id);
  if (own) own.count -= 1;
}

/** 넣어 둔 기록 읽기: 모르는 모양이면 버림 */
export function read(stored) {
  const base = fresh();
  if (!stored || typeof stored !== 'object') return base;
  const cards = Object.fromEntries(Object.entries(stored.cards ?? {}).filter(([, c]) => c?.at && [c.at.d, c.at.s, c.at.h, c.at.l, c.at.n].every(Number.isFinite)));
  return { ...base, ...stored, cards, set: { ...base.set, ...stored.set } };
}
