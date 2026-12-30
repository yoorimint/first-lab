// 달라진 토막 → 문단끼리 나란히 놓은 줄. 화면 없이 검사할 수 있는 계산만
import { edits, lay, same } from './match.js';

/** PDF 처럼 줄이 끊긴 자리. 붙는지 띄는지는 상대 문서를 보고 정함 */
export const WRAP = '\u000b';
const flat = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');

/**
 * 두 문서([글, …]) → { rows, count, alike }
 * rows: [{ kind: same|change|add|cut|move, old: [문단], now: [문단], label, numbers }], 문단 = [{ text, on }] (on 이면 달라진 글)
 * alike: 얼마나 같은 문서인지 (0~1)
 */
export function compare(before, after, option = {}) {
  const [A, B] = [lay(before, option), lay(after, option)];
  const blocks = same(A.codes, B.codes);
  const [one, two] = settleWraps(A, B, blocks);
  Object.assign(A, relay(A, one));
  Object.assign(B, relay(B, two));
  const list = edits(A, B, blocks, option);
  const rows = toRows(A, B, list);
  if (!option.inner) { rows.splice(0, rows.length, ...rows.flatMap((row) => split(row, option))); findMoves(rows, option); }
  labels(rows);
  for (const row of rows) row.renumbered = row.kind !== 'same' && row.old.length > 0 && row.now.length > 0 && onlyHead(row);
  const kept = blocks.reduce((n, [, , size]) => n + size, 0);
  const count = { change: 0, add: 0, cut: 0, move: 0 };
  for (const { kind, from } of rows) if (kind !== 'same' && !(kind === 'move' && from)) count[kind] += 1;
  return { rows, count, alike: (2 * kept) / Math.max(1, A.codes.length + B.codes.length) };
}

/* ---------- 줄 끊긴 자리 ---------- */
/** 끊긴 자리마다 상대 문서에서 붙어 있으면 붙이고 띄어 있으면 띄움. 둘 다 끊겼으면 다른 데서 한 낱말로 쓰인 적이 있는지로 */
function settleWraps(A, B, blocks) {
  const words = new Set([...A.paras, ...B.paras].flatMap((text) => text.split(/\s+/)));
  const run = (side, other, mine, theirs) => {
    if (!side.paras.some((text) => text.includes(WRAP))) return side.paras;
    const glued = side.paras.map(() => new Map()); // 문단마다 끊긴 자리 → 붙일지
    let n = 0;
    for (let i = 1; i < side.codes.length; i += 1) {
      const p = side.para[i];
      if (side.para[i - 1] !== p) continue;
      const between = side.paras[p].slice(side.spot[i - 1] + 1, side.spot[i]);
      if (!between.includes(WRAP)) continue;
      while (n < blocks.length && blocks[n][mine] + blocks[n][2] <= i) n += 1;
      const block = blocks[n];
      const j = block && i > block[mine] ? block[theirs] + i - block[mine] : -1;
      const seen = j > 0 && other.para[j] === other.para[j - 1] ? other.paras[other.para[j]].slice(other.spot[j - 1] + 1, other.spot[j]) : null;
      const text = side.paras[p];
      const own = () => { const [head] = text.slice(0, side.spot[i - 1] + 1).match(/\S+$/) ?? ['']; const [tail] = text.slice(side.spot[i]).match(/^\S+/) ?? ['']; return words.has(head + tail); };
      glued[p].set(side.spot[i - 1] + 1, seen === null || seen.includes(WRAP) ? own() : !seen);
    }
    return side.paras.map((text, p) => text.replace(/\s*\u000b\s*/g, (_, at) => (glued[p].get(at) ? '' : ' ')));
  };
  return [run(A, B, 0, 1), run(B, A, 1, 0)];
}
/** 글을 다듬은 뒤 글자 자리만 다시 셈 (견줄 글자는 그대로) */
function relay(side, paras) {
  if (paras === side.paras) return {};
  const spot = [...side.spot];
  let [p, at] = [-1, 0];
  side.para.forEach((para, i) => {
    if (para !== p) [p, at] = [para, -1];
    const want = side.paras[para][side.spot[i]];
    at = paras[para].indexOf(want, at + 1);
    spot[i] = at;
  });
  return { paras, spot };
}

/* ---------- 문단 짝짓기 ---------- */
function toRows(A, B, list) {
  const breaks = [[0, 0]];
  const mark = (i, j) => { const [x, y] = breaks.at(-1); if (i > x || j > y) breaks.push([i, j]); };
  const along = (a0, b0, n) => { for (let k = 0; k <= n; k += 1) if (A.ends.has(a0 + k) && B.ends.has(b0 + k)) mark(a0 + k, b0 + k); };
  let [i, j] = [0, 0];
  for (const e of list) {
    along(i, j, e.a0 - i);
    if (A.ends.has(e.a0) && B.ends.has(e.b0) && A.ends.has(e.a1) && B.ends.has(e.b1)) pairUp(A, B, e, mark);
    [i, j] = [e.a1, e.b1];
  }
  along(i, j, A.codes.length - i);
  mark(A.codes.length, B.codes.length);
  const rows = [];
  let n = 0;
  for (let k = 1; k < breaks.length; k += 1) {
    const [[a0, b0], [a1, b1]] = [breaks[k - 1], breaks[k]];
    while (n < list.length && list[n].a1 <= a0 && list[n].b1 <= b0 && (list[n].a1 < a0 || list[n].b1 < b0 || list[n].a0 < a0 || list[n].b0 < b0)) n += 1;
    const mine = [];
    for (let m = n; m < list.length && (list[m].a0 < a1 || list[m].b0 < b1); m += 1) if (list[m].a1 > a0 || list[m].b1 > b0) mine.push(list[m]);
    const old = parts(A, a0, a1, mine.map((e) => [e.a0, e.a1]));
    const now = parts(B, b0, b1, mine.map((e) => [e.b0, e.b1]));
    const kind = a0 === a1 ? 'add' : b0 === b1 ? 'cut' : mine.length ? 'change' : 'same';
    rows.push({ kind, old, now, numbers: kind !== 'same' && digits(old) !== digits(now) });
  }
  return rows;
}
const digits = (paras) => paras.flat().filter(({ on }) => on).map(({ text }) => text.replace(/\D/g, '')).join('/');
export const textOf = (paras) => paras.map((para) => para.map(({ text }) => text).join('')).join('\n');

/** 문단이 통째로 바뀐 토막: 닮은 것끼리 짝지음. 안 닮은 것은 빠진 것과 새로 든 것으로 */
function pairUp(A, B, e, mark) {
  const cut = (side, from, to) => { const out = []; let at = from; for (let k = from + 1; k <= to; k += 1) if (side.ends.has(k)) { out.push({ to: k, text: String.fromCharCode(...side.codes.subarray(at, Math.min(k, at + 3000))) }); at = k; } return out; };
  const [olds, news] = [cut(A, e.a0, e.a1), cut(B, e.b0, e.b1)];
  let [i, j] = [e.a0, e.b0];
  for (const [x, y] of pairs(olds.map(({ text }) => text), news.map(({ text }) => text))) {
    if (olds[x]) i = olds[x].to;
    if (news[y]) j = news[y].to;
    mark(i, j);
  }
}
const SHORT = 15;
/** 짝지어 견줄 만한 두 문단인가. 표의 칸처럼 짧은 글은 안 닮아도 같은 자리면 바뀐 것으로 */
function nearness(a, b, alone) {
  const s = alike(flat(a), flat(b));
  if (s > 0.3) return s;
  const [p, q] = [headOf(a), headOf(b)];
  return (p && p === q) || (alone && Math.min(a.length, b.length) < SHORT) ? Math.max(s, 0.1) : 0;
}
/** 글 목록 둘 → 차례를 지키며 짝지은 [몇째, 몇째]. 짝이 없으면 -1 */
function pairs(olds, news) {
  const alone = olds.length === news.length;
  const near = olds.length * news.length < 40000 ? olds.map((x, i) => news.map((y, j) => nearness(x, y, alone && i === j))) : [];
  const best = Array.from({ length: olds.length + 1 }, () => new Float64Array(news.length + 1));
  for (let x = olds.length - 1; x >= 0; x -= 1) for (let y = news.length - 1; y >= 0; y -= 1) best[x][y] = Math.max(best[x + 1][y], best[x][y + 1], near[x]?.[y] ? near[x][y] + best[x + 1][y + 1] : 0);
  const out = [];
  for (let x = 0, y = 0; x < olds.length || y < news.length;) {
    if (near[x]?.[y] && best[x][y] === near[x][y] + best[x + 1][y + 1]) out.push([x++, y++]);
    else if (x < olds.length && (y >= news.length || best[x][y] === best[x + 1][y])) out.push([x++, -1]);
    else out.push([-1, y++]);
  }
  return out;
}
/**
 * 여러 문단이 한 줄에 묶였거나 딴 문단끼리 짝지어진 줄을 나눔.
 * 한 문단을 둘로 나눈 것(글은 그대로)이면 안 나눔
 */
function split(row, option) {
  if (row.kind !== 'change') return [row];
  const [olds, news] = [row.old, row.now].map((paras) => paras.map((para) => textOf([para])));
  const list = pairs(olds, news);
  const kept = (para) => para.reduce((n, { text, on }) => n + (on ? 0 : flat(text).length), 0) / Math.max(1, flat(textOf([para])).length);
  const stray = list.filter(([x, y]) => x < 0 || y < 0);
  if (!stray.length ? list.length < 2 : stray.some(([x, y]) => kept(x < 0 ? row.now[y] : row.old[x]) > 0.5)) return [row];
  return list.flatMap(([x, y]) => {
    if (x < 0) return whole('add', news[y]);
    if (y < 0) return whole('cut', olds[x]);
    return compare([olds[x]], [news[y]], { ...option, inner: true }).rows;
  });
}
const whole = (kind, text) => ({ kind, old: kind === 'cut' ? [[{ text, on: true }]] : [], now: kind === 'add' ? [[{ text, on: true }]] : [], numbers: /\d/.test(text) });
/** 두 글이 닮은 정도 (두 글자씩 겹치는 몫) */
export function alike(a, b) {
  if (a === b) return 1;
  const pairs = new Map();
  for (let i = 1; i < a.length; i += 1) { const k = a.slice(i - 1, i + 1); pairs.set(k, (pairs.get(k) ?? 0) + 1); }
  let hit = 0;
  for (let i = 1; i < b.length; i += 1) { const k = b.slice(i - 1, i + 1); const n = pairs.get(k); if (n) { hit += 1; pairs.set(k, n - 1); } }
  return (2 * hit) / Math.max(1, a.length + b.length - 2);
}

/** 글자 from~to 를 문단마다 [{ text, on }] 로 */
function parts(side, from, to, marks) {
  const out = [];
  for (let i = from; i < to;) {
    const p = side.para[i];
    let end = i;
    while (end < to && side.para[end] === p) end += 1;
    const text = side.paras[p];
    const first = i > 0 && side.para[i - 1] === p ? side.spot[i] : 0; // 한 문단이 두 줄로 나뉜 때
    const last = end < side.para.length && side.para[end] === p ? side.spot[end] : text.length;
    const row = [];
    let at = first;
    const put = (until, on) => { if (until > at) row.push({ text: text.slice(at, until), on }); at = until; };
    for (const [m0, m1] of marks) {
      const [s, t] = [Math.max(m0, i), Math.min(m1, end)];
      if (s >= t) continue;
      put(side.spot[s], false);
      put(side.spot[t - 1] + 1, true);
    }
    put(last, false);
    out.push(row);
    i = end;
  }
  return out;
}

/* ---------- 자리를 옮긴 문단, 조문 이름 ---------- */
const LONG = 12; // 이보다 짧은 글은 옮긴 것인지 알 수 없음
const titleOf = (paras) => headOf(textOf(paras)).match(/[(（](.+)[)）]$/)?.[1]; // '제3조(임금)' 의 임금
const GRAM = 6;
function findMoves(rows, option) {
  const body = (paras) => flat(textOf(paras).replace(HEAD, ''));
  const news = rows.filter(({ kind, now }) => kind === 'add' && body(now).length >= LONG).map((row) => ({ row, text: body(row.now) }));
  const index = new Map(); // 여섯 글자 묶음 → 그 글이 든 새 문단들
  news.forEach(({ text }, n) => { for (let i = 0; i + GRAM <= text.length; i += 1) { const k = text.slice(i, i + GRAM); const at = index.get(k); if (!at) index.set(k, [n]); else if (at.length < 8 && at.at(-1) !== n) at.push(n); } });
  const titled = new Map(rows.filter(({ kind, now }) => kind === 'add' && titleOf(now)).map((row) => [titleOf(row.now), row]));
  for (const row of rows) {
    if (row.kind !== 'cut') continue;
    const text = body(row.old);
    const twin = titled.get(titleOf(row.old)); // 번호만 다른 같은 제목의 조
    const same = twin?.kind === 'add' && alike(body(twin.now), text) > 0.4 ? twin : null;
    if (!same && text.length < LONG) continue;
    const votes = new Map();
    for (let i = 0; i + GRAM <= text.length; i += 1) for (const n of index.get(text.slice(i, i + GRAM)) ?? []) votes.set(n, (votes.get(n) ?? 0) + 1);
    const to = same ?? [...votes].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => news[n]).find((one) => one.row.kind === 'add' && alike(one.text, text) > 0.8)?.row;
    if (!to) continue;
    const inner = compare(row.old.map((para) => textOf([para])), to.now.map((para) => textOf([para])), { ...option, inner: true });
    const [old, now] = ['old', 'now'].map((side) => inner.rows.flatMap((one) => one[side]));
    Object.assign(to, { kind: 'move', now, old, numbers: digits(old) !== digits(now) });
    Object.assign(row, { kind: 'move', from: true, old, now: [], numbers: false }); // 옛 자리
  }
}

/** '제3조(목적)', '제2장', '3.', '가.', '①' 처럼 문단 맨 앞의 이름 */
const HEAD = /^\s*(제\s*\d+\s*[편장절관조](?:\s*의\s*\d+)?(?:\s*[(（][^)）\n]{1,40}[)）])?|부\s*칙|별\s*[표지](?:\s*제?\s*\d+\s*호?)?|\d{1,3}(?:[.-]\d{1,3})*[.)](?!\d)|[가나다라마바사아자차카타파하][.)]|[①-⑳]|[IVXⅠ-Ⅻ]+\.)/;
export const headOf = (text) => text.match(HEAD)?.[1].replace(/\s+/g, ' ') ?? '';
/** 글은 그대로이고 맨 앞 번호만 바뀌었는지 */
const onlyHead = ({ old, now }) => [old, now].every((paras) => paras.every((para) => para.every(({ text, on }, i) => !on || (i < 2 && headOf(textOf([para])).includes(text.trim())))));
const BIG = /^(제\s*\d+\s*[편장절관조]|부\s*칙|별\s*[표지])/;
const NUMBER = /^(\d|[IVXⅠ-Ⅻ])/;
/** 줄마다 어느 조에 있는지. 조가 없는 문서는 '3.' 같은 번호로 */
function labels(rows) {
  const last = { old: '', now: '' };
  const step = (row, side, pattern) => { for (const para of row[side]) { const head = headOf(textOf([para])); if (pattern.test(head) && !(row.kind === 'move' && row.from)) last[side] = head; } };
  const jo = rows.some((row) => row.now.concat(row.old).some((para) => BIG.test(headOf(textOf([para])))));
  for (const row of rows) {
    for (const side of ['old', 'now']) step(row, side, jo ? BIG : NUMBER);
    row.label = row.now.length ? last.now : last.old;
  }
}
