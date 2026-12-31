// 인식기가 읽은 글자 → 코드. 붙어 읽힌 것은 나누고, 비슷하게 생긴 글자로 잘못 읽은 것은 되돌림
import { SPELLINGS, plain } from './theory.js';

/** 악보에서 흔한 꼬리일수록 잘 고름 */
const COMMON = new Set(['', 'm', '7', 'm7', 'maj7', 'M7', 'sus4', '7sus4', '2', 'add9', 'dim', 'dim7', 'm7b5', 'aug', '6', '9', 'sus2', 'm6', 'm9', '4', 'sus', '°', '+', '(b9)', '7(b9)']);
const TAILS = SPELLINGS.map((t) => ({ t, cost: COMMON.has(t) ? 0 : 0.25 }));
const ROOTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].flatMap((l) => ['', '#', 'b'].map((s) => l + s));
/** 바뀌어 읽히는 글자: [읽힌 것, 진짜, 값] */
const ALIKE = [['6', 'b', 0.3], ['h', 'b', 0.3], ['t', '#', 0.4], ['f', '#', 0.5], ['4', '#', 0.5], ['H', '#', 0.3], ['8', 'B', 0.3], ['5', 's', 0.3], ['S', 's', 0.05], ['$', 's', 0.3], ['l', '/', 0.3], ['I', '/', 0.3], ['1', '/', 0.4], ['|', '/', 0.2], ['1', '7', 0.4], ['?', '7', 0.4], ['T', '7', 0.4], ['9', 'g', 0.3], ['c', 'C', 0.2], ['f', 'F', 0.3], ['0', 'D', 0.5], ['O', 'D', 0.5], ['i', 'j', 0.3], ['l', 'j', 0.4], ['a', 'd', 0.6], ['n', 'm', 0.4], ['u', 'a', 0.6], ['0', 'o', 0.2], ['j', '/', 0.6]];
const COST = new Map(ALIKE.map(([a, b, c]) => [a + b, c]));
const [EXTRA, LOST, OTHER, MOST] = [0.9, 1, 1.4, 1.1]; // 없는 글자가 읽힘, 못 읽음, 다른 글자, 이보다 어긋나면 코드가 아님

const change = (a, b) => (a === b ? 0 : COST.get(a + b) ?? OTHER);
/** 읽힌 글자 read 를 want 로 보려면 드는 값 */
export function distance(read, want) {
  let line = Array.from({ length: want.length + 1 }, (_, i) => i * LOST);
  for (let i = 1; i <= read.length; i += 1) {
    const next = [line[0] + EXTRA];
    for (let j = 1; j <= want.length; j += 1) next[j] = Math.min(line[j - 1] + change(read[i - 1], want[j - 1]), line[j] + EXTRA, next[j - 1] + LOST);
    line = next;
  }
  return line[want.length];
}

const memo = new Map();
/** 글 한 토막을 코드 하나로 볼 때 가장 그럴듯한 것 → { root, tail, bass, slash: 빗금 자리, cost } | null */
export function closest(word) {
  if (memo.has(word)) return memo.get(word);
  let best = null;
  const slash = [word.length, ...[...word].flatMap((c, i) => (i && /[/lI1|j]/.test(c) ? [i] : []))];
  for (const cut of slash) {
    const bass = cut === word.length ? { t: '', cost: 0 } : pick(word.slice(cut + 1), ROOTS.map((t) => ({ t, cost: 0 })), change(word[cut], '/'));
    if (!bass) continue;
    for (const long of [1, 2]) {
      if (long > cut) break;
      const root = pick(word.slice(0, long), ROOTS.map((t) => ({ t, cost: 0 })), 0);
      const tail = root && pick(word.slice(long, cut), TAILS, 0);
      const cost = tail && root.cost + tail.cost + bass.cost;
      if (tail && cost <= MOST && (!best || cost < best.cost)) best = { root: root.t, tail: tail.t, bass: cut === word.length ? null : bass.t, slash: cut, cost };
    }
  }
  memo.set(word, best);
  return best;
}
function pick(read, list, start) {
  let best = null;
  for (const { t, cost } of list) {
    if (Math.abs(t.length - read.length) > 1) continue;
    const all = start + cost + distance(read, t);
    if (all <= MOST && (!best || all < best.cost)) best = { t, cost: all };
  }
  return best;
}

const JOINED = 0.35; // 코드 하나가 늘 때마다
/** 인식기의 글줄 { text, sure, xs: 글자마다의 자리, x, w } → 코드들 [{ root, tail, bass, bassAt, sure, x, w }]. 코드가 아닌 글이면 빈 배열 */
export function readChords({ text, sure, xs, x, w, ...rest }) {
  const letters = [...text].flatMap((c, i) => { const p = plain(c); return p ? [[p, xs?.[i] ?? x]] : []; });
  const word = letters.map(([c]) => c).join('');
  if (!word || word.length > 60 || /[가-힣]/.test(word)) return [];
  const best = [{ cost: 0, list: [] }];
  for (let end = 1; end <= word.length; end += 1) {
    for (let from = Math.max(0, end - 12); from < end; from += 1) {
      if (!best[from]) continue;
      const one = closest(word.slice(from, end));
      const cost = one && best[from].cost + one.cost + (from ? JOINED : 0);
      if (one && (!best[end] || cost < best[end].cost)) best[end] = { cost, list: [...best[from].list, { ...one, from, end }] };
    }
  }
  const all = best[word.length];
  if (!all || all.cost > MOST * all.list.length) return [];
  const edge = (i) => (i === 0 ? x : i >= letters.length ? x + w : (letters[i - 1][1] + letters[i][1]) / 2);
  return all.list.map((c) => ({ ...rest, root: c.root, tail: c.tail, bass: c.bass, bassAt: c.bass && edge(c.from + c.slash + 1), read: word.slice(c.from, c.end), sure: Math.max(0, sure - c.cost * 0.5), x: edge(c.from), w: edge(c.end) - edge(c.from) }));
}
