// 무엇을 언제 다시 물을지 (화면 없음). 날짜 계산은 FSRS (안키가 쓰는 것과 같은 방식)
import { createEmptyCard, fsrs } from '../vendor/ts-fsrs-6.0.1/ts-fsrs.js';

const engine = fsrs({ enable_short_term: false, enable_fuzz: false, request_retention: 0.9, maximum_interval: 365 });
export const GRADES = { no: 1, hard: 2, yes: 3 }; // 몰라요, 헷갈려요, 알아요
const DAY_START = 4; // 새벽 4시까지는 어제. 밤에 하던 사람이 자정에 카드가 늘지 않게
const DAY = 86400000;

/** 며칠째인지 (기기 시각). 다시 물을 날도 이 번호로 적음 */
export const dayNo = (time = Date.now()) => { const d = new Date(time - DAY_START * 3600000); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
const noonOf = (day) => new Date(day * DAY + DAY / 2);

/** card.at: { d 다시 물을 날, s 단단함, h 어려움, l 마지막 본 날, n 본 횟수, m 까먹은 횟수 }. 없으면 새 카드 */
export function rate(card, grade, today = dayNo()) {
  const { at } = card;
  const old = at
    ? { ...createEmptyCard(noonOf(at.l)), due: noonOf(at.d), stability: at.s, difficulty: at.h, scheduled_days: at.d - at.l, reps: at.n, lapses: at.m, state: 2, last_review: noonOf(at.l) }
    : createEmptyCard(noonOf(today));
  const { card: next } = engine.next(old, noonOf(today), GRADES[grade]);
  const wait = grade === 'no' ? 1 : Math.max(1, next.scheduled_days);
  return { ...card, at: { d: today + wait, s: Math.round(next.stability * 100) / 100, h: Math.round(next.difficulty * 100) / 100, l: today, n: next.reps, m: next.lapses } };
}
/** 단추에 적을 말: 누르면 언제 다시 나오는지 */
export function waitSay(card, grade, today) {
  if (grade === 'no') return '조금 뒤 다시';
  const days = rate(card, grade, today).at.d - today;
  return days === 1 ? '내일' : days < 30 ? `${days}일 뒤` : `${Math.round(days / 30)}달 뒤`;
}

const KNOWN = 21; // 이만큼 뒤에 물어도 되면 외운 것으로 침 (안키와 같음)
export const stateOf = ({ at }) => (!at ? 'new' : at.d - at.l >= KNOWN ? 'known' : 'learning');
export function countsOf(deck, today = dayNo()) {
  const counts = { all: deck.cards.length, new: 0, learning: 0, known: 0, due: 0 };
  for (const card of deck.cards) { counts[stateOf(card)] += 1; if (card.at && card.at.d <= today) counts.due += 1; }
  const begun = deck.begun?.day === today ? deck.begun.count : 0; // 오늘 이미 시작한 새 카드
  counts.fresh = Math.min(counts.new, Math.max(0, deck.daily - begun));
  counts.today = counts.due + counts.fresh;
  return counts;
}
/** 오늘 할 카드의 자리: 다시 볼 것 먼저 (오래 밀린 순), 그다음 새 카드를 적힌 순서대로 */
export function todayList(deck, today = dayNo()) {
  const { fresh } = countsOf(deck, today);
  const due = deck.cards.flatMap((c, i) => (c.at && c.at.d <= today ? [i] : [])).sort((a, b) => deck.cards[a].at.d - deck.cards[b].at.d);
  return [...due, ...deck.cards.flatMap((c, i) => (c.at ? [] : [i])).slice(0, fresh)];
}
/** 다음에 할 날과 장수. 새 카드가 남았으면 내일 */
export function nextTime(deck, today = dayNo()) {
  const days = deck.cards.filter((c) => c.at).map((c) => Math.max(c.at.d, today + 1));
  const fresh = Math.min(deck.daily, deck.cards.filter((c) => !c.at).length);
  if (!days.length && !fresh) return null;
  const day = fresh ? today + 1 : Math.min(...days);
  return { days: day - today, count: days.filter((d) => d <= day).length + fresh };
}
/** 이어서 한 날 수. 오늘 아직 안 했으면 어제까지 */
export function streakOf(log, today = dayNo()) {
  let day = log[today] ? today : today - 1;
  let n = 0;
  while (log[day]) { n += 1; day -= 1; }
  return n;
}

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/** 고르기 문제의 보기. 정답과 비슷한 길이의 것을 먼저 골라 길이만 보고 맞히지 못하게 */
export function choicesOf(cards, at, side, count = 4, random = Math.random) {
  const inside = cards[at][side === 'back' ? 'front' : 'back'].match(/\(([^()]+\/[^()]+)\)/)?.[1].split('/').map((t) => t.trim()); // '(되요 / 돼요)' 처럼 문제 안에 보기가 있으면 그것으로
  if (inside?.includes(cards[at][side])) return shuffle(inside);
  const right = cards[at][side];
  const other = side === 'back' ? 'front' : 'back';
  const same = new Set(cards.filter((c) => c[other] === cards[at][other]).map((c) => c[side])); // 물음이 같은 카드의 답도 맞는 답이라 보기에서 뺌
  const pool = [...new Set(cards.map((c) => c[side]))].filter((t) => !same.has(t));
  const near = shuffle(pool, random).sort((a, b) => Math.abs(a.length - right.length) - Math.abs(b.length - right.length));
  return shuffle([right, ...shuffle(near.slice(0, Math.max(8, count)), random).slice(0, count - 1)], random);
}
