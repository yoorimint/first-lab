// PDF 쪽의 그리기 명령에서 글자가 어디에 그려지는지 알아내고, 고른 글자만 빼고 다시 적음. 화면 없이 검사할 수 있는 계산만

const times = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
export const apply = ([a, b, c, d, e, f], x, y) => [a * x + c * y + e, b * x + d * y + f];
export const inverse = ([a, b, c, d, e, f]) => { const n = a * d - b * c; return [d / n, -b / n, -c / n, a / n, (c * f - d * e) / n, (b * e - a * f) / n]; };
const START = [1, 0, 0, 1, 0, 0];
const flat = (args) => (args?.length === 1 && typeof args[0] === 'object' ? [...args[0]] : [...args ?? []]);

/** pdf.js 의 명령 목록 → 글자를 그리는 명령마다 { from, to (화면 자리), size, color, hidden, font, inForm, back: 지웠을 때 건너뛸 만큼 } */
export function findShows({ fnArray, argsArray }, OPS, view) {
  const shows = [];
  let s = { m: view, font: null, size: 0, lead: 0, char: 0, word: 0, wide: 1, rise: 0, mode: 0, color: '#000000' };
  const stack = [];
  let forms = 0;
  let text = START;
  let line = START;
  const move = (x, y) => { line = times(line, [1, 0, 0, 1, x, y]); text = line; };
  const show = (glyphs) => {
    let run = 0;
    for (const g of glyphs) {
      if (typeof g === 'number') run -= (g * s.size) / 1000;
      else if (g) run += (g.width * s.size) / 1000 + s.char + (g.isSpace ? s.word : 0);
    }
    const all = times(s.m, text);
    const [x0, y0] = apply(all, 0, s.rise);
    text = times(text, [1, 0, 0, 1, run * s.wide, 0]);
    const [x1, y1] = apply(times(s.m, text), 0, s.rise);
    shows.push({ from: [x0, y0], to: [x1, y1], size: Math.hypot(all[2], all[3]) * Math.abs(s.size), color: s.color, hidden: s.mode === 3 || s.mode === 7, font: s.font, inForm: forms > 0, back: s.size ? (-run * 1000) / s.size : 0, blank: !glyphs.some((g) => g?.unicode?.trim()) });
  };
  const acts = {
    save: () => { stack.push(s); s = { ...s }; },
    restore: () => { s = stack.pop() ?? s; },
    transform: (a) => { s.m = times(s.m, flat(a)); },
    paintFormXObjectBegin: ([m]) => { stack.push(s); s = { ...s }; if (m) s.m = times(s.m, [...m]); forms += 1; },
    paintFormXObjectEnd: () => { s = stack.pop() ?? s; forms -= 1; },
    beginText: () => { text = START; line = START; },
    setCharSpacing: ([v]) => { s.char = v; }, setWordSpacing: ([v]) => { s.word = v; }, setHScale: ([v]) => { s.wide = v / 100; },
    setLeading: ([v]) => { s.lead = v; }, setTextRise: ([v]) => { s.rise = v; }, setTextRenderingMode: ([v]) => { s.mode = v; },
    setFont: ([font, size]) => { s.font = font; s.size = size; },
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

/** 그리기 명령(바이트)에서 글자를 그리는 명령의 자리 [{ from, to, name, operands: [[시작, 끝], …] }] 와 q·Q 의 남은 짝 */
export function findText(bytes) {
  const found = [];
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
    if (name === 'q') depth += 1; else if (name === 'Q') depth -= 1;
    else if (name === 'ID') at = afterImage(bytes, at);
    else if (['Tj', 'TJ', "'", '"'].includes(name)) found.push({ from: operands[0]?.[0] ?? from, to: at, name, operands });
    operands = [];
  }
  return { found, depth };
}
/** 명령 속에 바로 든 그림을 지나감: 빈칸 + EI + 빈칸, 그 뒤가 글자로 읽히는 곳 */
function afterImage(bytes, at) {
  for (let i = at + 1; i < bytes.length - 2; i++) {
    if (!SPACE.has(bytes[i]) || bytes[i + 1] !== code('E') || bytes[i + 2] !== code('I') || !(i + 3 >= bytes.length || SPACE.has(bytes[i + 3]))) continue;
    if (bytes.subarray(i + 3, i + 13).every((b) => SPACE.has(b) || (b > 31 && b < 127))) return i + 3;
  }
  return bytes.length;
}

/** 고른 글자 명령을 '그만큼 건너뛰기'로 바꿈. backs: 명령 번호 → 건너뛸 만큼 */
export function erase(bytes, found, backs) {
  const parts = [];
  let at = 0;
  const text = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  found.forEach(({ from, to, name, operands }, i) => {
    if (!backs.has(i)) return;
    const jump = `[${backs.get(i).toFixed(2)}] TJ `;
    const before = name === "'" ? 'T* ' : name === '"' && operands.length === 3 ? `${text(...operands[0])} Tw ${text(...operands[1])} Tc T* ` : '';
    parts.push(bytes.subarray(at, from), new TextEncoder().encode(` ${before}${jump}`));
    at = to;
  });
  parts.push(bytes.subarray(at));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((n, p) => { out.set(p, n); return n + p.length; }, 0);
  return out;
}
