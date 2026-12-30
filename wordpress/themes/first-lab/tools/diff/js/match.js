// 두 글에서 달라진 곳 찾기. 띄어쓰기와 줄바꿈은 빼고 글자끼리 견주어서, 한글·워드·PDF 처럼 줄이 다르게 나뉜 문서끼리도 됨. 화면 없이 검사할 수 있는 계산만
const LOOSE = { '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"', '‘': "'", '’': "'", '‚': "'", '′': "'", '`': "'", '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '−': '-', '─': '-', 'ㆍ': '·', '・': '·', '‧': '·', '･': '·', '•': '·', '∙': '·', '⋅': '·', '〜': '~', '∼': '~', '～': '~' };
/** 표의 칸 사이. 띄어쓰기처럼 견줄 때는 빠지고, 보여 줄 때만 ' | ' 로 */
export const CELL = '\u001f';
const MARK = /[\p{P}\p{S}]/u;
/** 견주지 않는 글자 */
export const BLANK = /[\s\u001f\u200b-\u200d\ufeff\u00ad]/;

/**
 * paras: [글, …] → 견줄 글자만 모은 것 { codes, home: 글자마다 [몇째 문단, 문단 안 자리], ends: 문단이 끝나는 자리들 }
 * 폭만 다른 글자(전각)나 모양만 다른 따옴표·줄표는 같은 글자로 봄
 */
export function lay(paras, { marks = true, cases = true } = {}) {
  const [codes, para, spot, ends] = [[], [], [], new Set([0])];
  paras.forEach((text, p) => {
    for (let i = 0; i < text.length; i += 1) {
      let c = text[i];
      if (BLANK.test(c)) continue;
      c = LOOSE[c] ?? (c >= '！' && c <= '～' ? String.fromCharCode(c.charCodeAt(0) - 0xfee0) : c);
      if (!marks && MARK.test(c)) continue;
      if (!cases) c = c.toLowerCase()[0];
      codes.push(c.charCodeAt(0)); para.push(p); spot.push(i);
    }
    ends.add(codes.length);
  });
  return { codes: Uint16Array.from(codes), para, spot, ends, paras };
}

/* ---------- 같은 글자 이어 주기 ---------- */
const SMALL = 1.5e6; // 칸 수가 이보다 적으면 빠짐없이 견줌
/** [a, b, 길이] 로 같은 토막들 (차례대로) */
export function same(a, b) {
  const out = [];
  const put = (i, j, n) => { const last = out.at(-1); if (last && last[0] + last[2] === i && last[1] + last[2] === j) last[2] += n; else if (n) out.push([i, j, n]); };
  const work = (a0, a1, b0, b1, k) => {
    let head = 0;
    while (a0 + head < a1 && b0 + head < b1 && a[a0 + head] === b[b0 + head]) head += 1;
    put(a0, b0, head);
    a0 += head; b0 += head;
    let tail = 0;
    while (a1 - tail > a0 && b1 - tail > b0 && a[a1 - tail - 1] === b[b1 - tail - 1]) tail += 1;
    a1 -= tail; b1 -= tail;
    if (a1 > a0 && b1 > b0) middle(a0, a1, b0, b1, k);
    put(a1, b1, tail);
  };
  const middle = (a0, a1, b0, b1, k) => {
    if ((a1 - a0) * (b1 - b0) <= SMALL) { fine(a0, a1, b0, b1); return; }
    for (let size = k; size >= 8; size = size >> 1) {
      const stones = anchors(a, b, a0, a1, b0, b1, size);
      if (!stones.length) continue;
      let [i, j] = [a0, b0];
      for (const [x, y] of stones) {
        if (x < i || y < j) continue;
        work(i, x, j, y, size);
        let n = 0;
        while (x + n < a1 && y + n < b1 && a[x + n] === b[y + n]) n += 1;
        put(x, y, n);
        [i, j] = [x + n, y + n];
      }
      work(i, a1, j, b1, size);
      return;
    }
  };
  /** 가장 길게 겹치는 글자 (표를 채워서). 이어진 글자에 덤을 주어 드문드문 맞는 것을 피함 */
  const fine = (a0, a1, b0, b1) => {
    const [n, m] = [a1 - a0, b1 - b0];
    const w = m + 1;
    const from = new Uint8Array((n + 1) * w); // 1 빗금(같음) 2 위 3 왼쪽
    let above = new Float64Array(w);
    let runs = new Uint16Array(w);
    for (let i = 1; i <= n; i += 1) {
      const row = new Float64Array(w);
      const run = new Uint16Array(w);
      for (let j = 1; j <= m; j += 1) {
        let [top, way] = above[j] >= row[j - 1] ? [above[j], 2] : [row[j - 1], 3];
        if (a[a0 + i - 1] === b[b0 + j - 1]) {
          const long = Math.min(runs[j - 1] + 1, 60000);
          const score = above[j - 1] + (long > 3 ? 1.5 : 0.6 + long * 0.2);
          if (score >= top) { [top, way] = [score, 1]; run[j] = long; }
        }
        row[j] = top;
        from[i * w + j] = way;
      }
      above = row; runs = run;
    }
    const back = [];
    for (let i = n, j = m; i > 0 && j > 0;) {
      const way = from[i * w + j];
      if (way === 1) { back.push([a0 + i - 1, b0 + j - 1]); i -= 1; j -= 1; } else if (way === 2) i -= 1; else j -= 1;
    }
    for (let i = back.length - 1; i >= 0; i -= 1) put(back[i][0], back[i][1], 1);
  };
  work(0, a.length, 0, b.length, 32);
  return out;
}

/** 두 글에 딱 한 번씩만 나오는 size 글자 묶음 가운데 차례가 맞는 가장 긴 줄 */
function anchors(a, b, a0, a1, b0, b1, size) {
  const once = (list, from, to) => {
    const seen = new Map();
    let hash = 0;
    let lead = 1;
    for (let i = 1; i < size; i += 1) lead = Math.imul(lead, 16777619);
    for (let i = from; i < to; i += 1) {
      if (i - from >= size) hash = (hash - Math.imul(list[i - size], lead)) | 0;
      hash = (Math.imul(hash, 16777619) + list[i]) | 0;
      if (i - from >= size - 1) seen.set(hash, seen.has(hash) ? -1 : i - size + 1);
    }
    return seen;
  };
  const [one, two] = [once(a, a0, a1), once(b, b0, b1)];
  const pairs = [];
  for (const [hash, i] of one) {
    const j = i >= 0 ? two.get(hash) ?? -1 : -1;
    if (j < 0) continue;
    let ok = true;
    for (let k = 0; ok && k < size; k += 1) ok = a[i + k] === b[j + k];
    if (ok) pairs.push([i, j]);
  }
  pairs.sort((p, q) => p[0] - q[0]);
  // 가장 긴 오름차순
  const [tops, prev] = [[], new Int32Array(pairs.length).fill(-1)];
  pairs.forEach(([, j], n) => {
    let [lo, hi] = [0, tops.length];
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tops[mid]][1] < j) lo = mid + 1; else hi = mid; }
    if (lo) prev[n] = tops[lo - 1];
    tops[lo] = n;
  });
  const out = [];
  for (let n = tops.at(-1) ?? -1; n >= 0; n = prev[n]) out.push(pairs[n]);
  return out.reverse();
}

/* ---------- 읽기 좋게 다듬기 ---------- */
/** 같은 토막들 → 달라진 토막들 [{ a0, a1, b0, b1 }]. 우연히 맞은 글자를 묶고, 문단·낱말 자리에 맞춤 */
export function edits(A, B, blocks, { spaces = false } = {}) {
  let list = [];
  let [i, j] = [0, 0];
  for (const [x, y, n] of [...blocks, [A.codes.length, B.codes.length, 0]]) {
    if (x > i || y > j) list.push({ a0: i, a1: x, b0: j, b1: y });
    [i, j] = [x + n, y + n];
  }
  const apart = (p, q) => { for (let e = p.a1; e <= q.a0; e += 1) if (A.ends.has(e) && B.ends.has(p.b1 + e - p.a1)) return true; return false; }; // 사이에 문단이 바뀌면 안 묶음
  list = merge(list, (gap, p, q) => (gap <= 1 || (gap <= 4 && gap <= Math.max(p.a1 - p.a0, p.b1 - p.b0) && gap <= Math.max(q.a1 - q.a0, q.b1 - q.b0))) && !apart(p, q));
  list.forEach((e, k) => slide(A, B, e, list[k - 1], list[k + 1]));
  if (spaces) {
    for (const [x, y, n] of blocks) for (let k = 1; k < n; k += 1) if (A.para[x + k] === A.para[x + k - 1] && B.para[y + k] === B.para[y + k - 1] && gapAt(A, x + k) !== gapAt(B, y + k)) list.push({ a0: x + k - 1, a1: x + k + 1, b0: y + k - 1, b1: y + k + 1 });
    list.sort((p, q) => p.a0 - q.a0 || p.b0 - q.b0);
  }
  for (const e of list) toWords(A, B, e);
  return merge(list, (gap, p, q) => gap < 0 || (gap === 0 && !apart(p, q)));
}
function merge(list, joins) {
  const out = [];
  for (const e of list) {
    const last = out.at(-1);
    if (last && joins(e.a0 - last.a1, last, e)) Object.assign(last, { a1: Math.max(last.a1, e.a1), b1: Math.max(last.b1, e.b1) }); else out.push({ ...e });
  }
  return out;
}
/** 통째로 들어가거나 빠진 토막은 앞뒤로 밀어도 같은 뜻이라, 문단 처음에서 시작하게 맞춤 */
function slide(A, B, e, before, after) {
  const [side, from, to] = e.a0 === e.a1 ? [B, 'b0', 'b1'] : e.b0 === e.b1 ? [A, 'a0', 'a1'] : [];
  if (!side) return;
  const { codes, ends } = side;
  const [low, high] = [before ? before[to] : 0, after ? after[from] : codes.length];
  const worth = (s, t) => (ends.has(s) && ends.has(t) ? 4 : ends.has(s) || ends.has(t) ? 2 : gapAt(side, s) && gapAt(side, t) ? 1 : 0);
  let best = [worth(e[from], e[to]), 0];
  for (const way of [-1, 1]) {
    let [s, t] = [e[from], e[to]];
    for (let n = 1; n < 400; n += 1) {
      if (way < 0) { if (s <= low || codes[s - 1] !== codes[t - 1]) break; s -= 1; t -= 1; } else { if (t >= high || codes[s] !== codes[t]) break; s += 1; t += 1; }
      if (worth(s, t) > best[0]) best = [worth(s, t), n * way];
    }
  }
  for (const key of ['a0', 'a1', 'b0', 'b1']) e[key] += best[1];
}
/** 글자 at 앞이 낱말 사이인지 (괄호 앞뒤도) */
export function gapAt({ para, spot, paras }, at) {
  if (at <= 0 || at >= para.length || para[at] !== para[at - 1]) return true;
  const text = paras[para[at]];
  return /[\s\u001f]/.test(text.slice(spot[at - 1] + 1, spot[at])) || /[([{「『《<（［]/.test(text[spot[at]]) || /[)\]}」』》>）］]/.test(text[spot[at - 1]]);
}
const REACH = 14; // 띄어쓰기 없이 이어진 글이면 이보다 멀리는 안 넓힘
/** '계약자[는→가]' 를 '계약자는 → 계약자가' 로 */
function toWords(A, B, e) {
  const whole = (e.a0 === e.a1 && gapAt(B, e.b0) && gapAt(B, e.b1)) || (e.b0 === e.b1 && gapAt(A, e.a0) && gapAt(A, e.a1));
  if (whole) return;
  const at = (side, i) => side.codes[i];
  for (let n = 0; n < REACH && e.a0 > 0 && e.b0 > 0 && !(gapAt(A, e.a0) && gapAt(B, e.b0)) && at(A, e.a0 - 1) === at(B, e.b0 - 1); n += 1) { e.a0 -= 1; e.b0 -= 1; }
  for (let n = 0; n < REACH && e.a1 < A.codes.length && e.b1 < B.codes.length && !(gapAt(A, e.a1) && gapAt(B, e.b1)) && at(A, e.a1) === at(B, e.b1); n += 1) { e.a1 += 1; e.b1 += 1; }
}
