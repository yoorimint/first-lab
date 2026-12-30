// PDF 쪽의 그리기 명령에서 글자가 어디에 그려지는지 알아내고, 고른 글자만 빼고 다시 적음. 화면 없이 검사할 수 있는 계산만

const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
export const apply = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
export const inverse = ([a, b, c, d, e, f]) => { const n = a * d - b * c; return [d / n, -b / n, -c / n, a / n, (c * f - d * e) / n, (b * e - a * f) / n]; };
const START = [1, 0, 0, 1, 0, 0];
const flat = (args) => (args?.length === 1 && typeof args[0] === 'object' ? [...args[0]] : [...args ?? []]);

/** 그림 상자 [왼, 아래, 오른, 위] 가 화면에서 차지하는 자리 */
function boxOn(m, box) {
  const [a, b, c, d] = [box[0], box[1], box[2], box[3]];
  const spots = [[a, b], [c, b], [a, d], [c, d]].map(([x, y]) => apply(m, x, y));
  const [xs, ys] = [0, 1].map((k) => spots.map((p) => p[k]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const within = ([x0, y0, x1, y1], x, y) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1;

/** pdf.js 의 명령 목록 → 글자를 그리는 명령마다 { from, to (화면 자리), size, color, hidden, inForm, ends: 빈칸을 뺀 글자의 양 끝, unseen: 그림 상자 밖이라 안 보임, back: 지웠을 때 건너뛸 만큼, again: 다시 그릴 때 쓸 값 } */
export function findShows({ fnArray, argsArray }, OPS, view) {
  const shows = [];
  let s = { m: view, size: 0, lead: 0, char: 0, word: 0, wide: 1, rise: 0, mode: 0, color: '#000000', frame: null };
  const stack = [];
  let forms = 0;
  let text = START;
  let line = START;
  const move = (x, y) => { line = times(line, [1, 0, 0, 1, x, y]); text = line; };
  const show = (glyphs) => {
    let run = 0;
    let first = null; // 눈에 보이는 글자가 시작하고 끝나는 곳
    let last = 0;
    for (const g of glyphs) {
      if (typeof g === 'number') run -= (g * s.size) / 1000;
      else if (g) {
        const seen = g.unicode?.trim();
        if (seen) first ??= run;
        run += (g.width * s.size) / 1000 + s.char + (g.isSpace ? s.word : 0);
        if (seen) last = run;
      }
    }
    const all = times(s.m, text);
    const [x0, y0] = apply(all, 0, s.rise);
    const ends = [first ?? 0, last].map((x) => apply(all, x * s.wide, s.rise));
    text = times(text, [1, 0, 0, 1, run * s.wide, 0]);
    const [x1, y1] = apply(times(s.m, text), 0, s.rise);
    shows.push({ from: [x0, y0], to: [x1, y1], ends, unseen: s.frame !== null && !within(s.frame, (x0 + x1) / 2, (y0 + y1) / 2), size: Math.hypot(all[2], all[3]) * Math.abs(s.size), color: s.color, hidden: s.mode === 3 || s.mode === 7, inForm: forms > 0, back: s.size ? (-run * 1000) / s.size : 0, blank: !glyphs.some((g) => g?.unicode?.trim()), again: { m: all, size: s.size, char: s.char, word: s.word, wide: s.wide, rise: s.rise } });
  };
  const acts = {
    save: () => { stack.push(s); s = { ...s }; },
    restore: () => { s = stack.pop() ?? s; },
    transform: (a) => { s.m = times(s.m, flat(a)); },
    paintFormXObjectBegin: ([m, box]) => { stack.push(s); s = { ...s }; if (m) s.m = times(s.m, [...m]); if (box) s.frame = boxOn(s.m, box); forms += 1; },
    paintFormXObjectEnd: () => { s = stack.pop() ?? s; forms -= 1; },
    beginText: () => { text = START; line = START; },
    setCharSpacing: ([v]) => { s.char = v; }, setWordSpacing: ([v]) => { s.word = v; }, setHScale: ([v]) => { s.wide = v / 100; },
    setLeading: ([v]) => { s.lead = v; }, setTextRise: ([v]) => { s.rise = v; }, setTextRenderingMode: ([v]) => { s.mode = v; },
    setFont: ([, size]) => { s.size = size; },
    moveText: ([x, y]) => move(x, y), setLeadingMoveText: ([x, y]) => { s.lead = -y; move(x, y); }, nextLine: () => move(0, -s.lead),
    setTextMatrix: (a) => { line = flat(a); text = line; },
    showText: ([g]) => show(g), showSpacedText: ([g]) => show(g),
    nextLineShowText: ([g]) => { move(0, -s.lead); show(g); },
    nextLineSetSpacingShowText: ([word, char, g]) => { s.word = word; s.char = char; move(0, -s.lead); show(g); },
    setFillRGBColor: (a) => { s.color = a.length === 1 ? String(a[0]) : `#${[...a].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`; },
  };
  const byCode = new Map(Object.keys(acts).filter((name) => OPS[name] !== undefined).map((name) => [OPS[name], acts[name]]));
  fnArray.forEach((fn, i) => byCode.get(fn)?.(argsArray[i] ?? []));
  return shows;
}

const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));
const code = (c) => c.charCodeAt(0);

/** 그리기 명령(바이트)에서 글자를 그리는 명령의 자리 [{ from, to, name, operands: [[시작, 끝], …], font: 글꼴 자리 이름 }],
    분수선·루트선 같은 가는 가로줄 [{ from, to, x0, x1, y, thick }] (PDF 자리), q·Q 의 남은 짝 */
export function findText(bytes) {
  const found = [];
  const rules = [];
  let now = { m: START, font: null, thick: 1 };
  const stack = [];
  let path = []; // 지금 그리는 길
  const numbers = (list) => list.map(([a, b]) => Number(String.fromCharCode(...bytes.subarray(a, b))));
  let operands = [];
  let depth = 0;
  let at = 0;
  const end = bytes.length;
  const string = (i) => { // '(' 부터 짝이 맞는 ')' 까지
    for (let level = 0; i < end; i++) {
      if (bytes[i] === code('\\')) i += 1; else if (bytes[i] === code('(')) level += 1; else if (bytes[i] === code(')') && !(level -= 1)) return i + 1;
    }
    return end;
  };
  const skip = (i) => { // 값 하나를 지나감
    const c = bytes[i];
    if (c === code('(')) return string(i);
    if (c === code('<') && bytes[i + 1] !== code('<')) { while (i < end && bytes[i] !== code('>')) i += 1; return i + 1; }
    if (c === code('[') || c === code('<')) {
      const close = c === code('[') ? ']' : '>';
      i += close === ']' ? 1 : 2;
      while (i < end) {
        if (bytes[i] === code(close)) return i + (close === ']' ? 1 : 2);
        if (SPACE.has(bytes[i])) i += 1; else i = Math.max(i + 1, skip(i));
      }
      return end;
    }
    if (c === code('/')) i += 1;
    while (i < end && !SPACE.has(bytes[i]) && !DELIMITER.has(bytes[i])) i += 1;
    return i;
  };
  while (at < end) {
    const c = bytes[at];
    if (SPACE.has(c)) { at += 1; continue; }
    if (c === code('%')) { while (at < end && bytes[at] !== 10 && bytes[at] !== 13) at += 1; continue; }
    const from = at;
    at = Math.max(at + 1, skip(at));
    if (DELIMITER.has(c) || (c >= 48 && c <= 57) || c === code('-') || c === code('+') || c === code('.')) { operands.push([from, at]); continue; }
    const name = String.fromCharCode(...bytes.subarray(from, Math.min(at, from + 8)));
    if (['true', 'false', 'null'].includes(name)) { operands.push([from, at]); continue; }
    const begin = operands[0]?.[0] ?? from;
    if (name === 'q') { depth += 1; stack.push({ ...now }); } else if (name === 'Q') { depth -= 1; now = stack.pop() ?? now; }
    else if (name === 'cm') now.m = times(now.m, numbers(operands));
    else if (name === 'w') [now.thick] = numbers(operands);
    else if (name === 'ID') at = afterImage(bytes, at);
    else if (name === 'Tf') now.font = String.fromCharCode(...bytes.subarray(operands[0][0] + 1, operands[0][1]));
    else if (['Tj', 'TJ', "'", '"'].includes(name)) found.push({ from: begin, to: at, name, operands, font: now.font });
    else if (['m', 'l', 're'].includes(name)) path.push({ name, from: begin, at: numbers(operands) });
    else if (['c', 'v', 'y', 'h', 'W', 'W*'].includes(name)) path.push({ name });
    else if (PAINT.has(name)) { const rule = ruleOf(path, name, now); if (rule) rules.push({ ...rule, from: path[0].from, to: at }); path = []; }
    operands = [];
  }
  return { found, rules, depth };
}
const PAINT = new Set(['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n']);
const THIN = 1.2;
function ruleOf(path, paint, { m, thick }) {
  const [a, b] = path;
  if (path.length === 1 && a.name === 're' && /^f/i.test(paint)) {
    const [x, y, w, h] = a.at;
    const [p, q] = [apply(m, x, y + h / 2), apply(m, x + w, y + h / 2)];
    const high = Math.abs(h * Math.hypot(m[2], m[3]));
    return high <= THIN && Math.abs(p[1] - q[1]) < 0.1 ? { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y: p[1], thick: high } : null;
  }
  if (path.length !== 2 || a.name !== 'm' || b.name !== 'l' || paint !== 'S') return null;
  const [p, q] = [apply(m, ...a.at), apply(m, ...b.at)];
  return Math.abs(p[1] - q[1]) < 0.1 && thick <= THIN ? { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y: p[1], thick } : null;
}
/** 명령 속에 바로 든 그림을 지나감: 빈칸 + EI + 빈칸, 그 뒤가 글자로 읽히는 곳 */
function afterImage(bytes, at) {
  for (let i = at + 1; i < bytes.length - 2; i++) {
    if (!SPACE.has(bytes[i]) || bytes[i + 1] !== code('E') || bytes[i + 2] !== code('I') || !(i + 3 >= bytes.length || SPACE.has(bytes[i + 3]))) continue;
    if (bytes.subarray(i + 3, i + 13).every((b) => SPACE.has(b) || (b > 31 && b < 127))) return i + 3;
  }
  return bytes.length;
}

/** 고른 글자 명령을 '그만큼 건너뛰기'로, 고른 가로줄을 빈 길로 바꿈. backs: 명령 번호 → 건너뛸 만큼 */
export function erase(bytes, found, backs, rules = []) {
  const text = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  const cuts = rules.map(({ from, to }) => ({ from, to, put: ' ' }));
  found.forEach(({ from, to, name, operands }, i) => {
    if (!backs.has(i)) return;
    const before = name === "'" ? 'T* ' : name === '"' && operands.length === 3 ? `${text(...operands[0])} Tw ${text(...operands[1])} Tc T* ` : '';
    cuts.push({ from, to, put: ` ${before}[${backs.get(i).toFixed(2)}] TJ ` });
  });
  cuts.sort((a, b) => a.from - b.from);
  let at = 0;
  const parts = cuts.flatMap(({ from, to, put }) => { const keep = bytes.subarray(at, from); at = to; return [keep, new TextEncoder().encode(put)]; });
  return join([...parts, bytes.subarray(at)]);
}
export function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((n, p) => { out.set(p, n); return n + p.length; }, 0);
  return out;
}

/** 수식 하나를 새 자리·새 크기로 다시 그리는 명령. token: { x, y, shows, rules }, k: 크기 배율. y 는 아래로 커지는 화면 자리 */
export function redrawToken({ x, y, shows, rules }, [toX, toY], k, bytes) {
  const n = (v) => String(+v.toFixed(4));
  const shift = [k, 0, 0, k, toX - k * x, toY - k * y];
  const text = (from, to) => Array.from(bytes.subarray(from, to), (b) => String.fromCharCode(b)).join('');
  const letters = shows.map(({ again: { m, size, char, word, wide, rise }, op, color }) => {
    const [from, to] = op.operands.at(-1);
    return `BT ${rgbOf(color)} rg 0 Tr /${op.font} ${n(size)} Tf ${n(char)} Tc ${n(word)} Tw ${n(wide * 100)} Tz ${n(rise)} Ts ${times(shift, m).map(n).join(' ')} Tm ${text(from, to)} ${op.name === 'TJ' ? 'TJ' : 'Tj'} ET 0 Tc 0 Tw 100 Tz 0 Ts`;
  });
  const lines = rules.map((r) => { const [a, b] = apply(shift, r.x0, r.top); return `0 0 0 rg ${n(a)} ${n(b)} ${n((r.x1 - r.x0) * k)} ${n(Math.max(0.3, r.thick * k))} re f`; });
  return [...letters, ...lines].join('\n');
}
export const rgbOf = (hex) => (/^#[\da-f]{6}$/i.test(hex) ? [1, 3, 5].map((k) => +(parseInt(hex.slice(k, k + 2), 16) / 255).toFixed(4)).join(' ') : '0 0 0');
