// 그릴 것 → 화면·PDF 용 낱낱의 네모·글줄·사진. 그리기는 chat/js/paper.js
import { DOT, wrap } from './layout.js';
import { cropOf } from './photo.js';
import { runsOf } from './read.js';

const SAFE = 0.95;
const rect = (x, y, w, h, fill, r = 0) => ({ op: 'rect', x, y, w, h, fill, r });
function texts(o, measure) {
  const rows = o.paras.flatMap((p, i) => {
    const size = o.size * (p.size ?? 1);
    const left = (p.indent ?? 0) + (p.dot ? DOT(size) : 0);
    return wrap(p.runs, (o.w - left) * SAFE, size, measure).map((bits, k) => ({ bits, size, left, dot: p.dot && !k, before: !k && i ? (p.before ?? 0) * o.size : 0 }));
  });
  const total = rows.reduce((n, r) => n + r.size * o.gap + r.before, 0);
  let y = o.y + (o.valign === 'middle' ? (o.h - total) / 2 : o.valign === 'bottom' ? o.h - total : 0);
  return rows.flatMap((r) => {
    y += r.before;
    const base = y + r.size * (o.gap / 2 + 0.34);
    y += r.size * o.gap;
    while (r.bits.at(-1) && !r.bits.at(-1).text.trim()) r.bits.pop();
    const width = r.bits.reduce((n, b) => n + b.width, 0);
    let x = o.x + r.left + (o.align === 'center' ? (o.w - width) / 2 : o.align === 'right' ? o.w - width : 0);
    const d = r.size * 0.24;
    const out = r.dot ? [rect(o.x + r.left - DOT(r.size), base - r.size * 0.34 - d / 2, d, d, o.color, d / 2)] : [];
    for (const b of r.bits) { if (b.text.trim()) out.push({ op: 'text', text: plainSpace(b.text), x, y: base, size: r.size, bold: b.bold, color: b.color ?? o.color, width: b.width }); x += b.width; }
    return out;
  });
}
const plainSpace = (t) => t.replace(/\u00a0/g, ' ');
const label = (text, x, y, size, color, measure, { align = 'center', bold = false } = {}) => { const width = measure(text, size, bold); return text.trim() ? [{ op: 'text', text, x: x - (align === 'center' ? width / 2 : align === 'right' ? width : 0), y, size, bold, color, width }] : []; };

function table(o, measure) {
  const t = o.theme;
  const cells = o.rows.map((r, ri) => r.map((c, i) => wrap(runsOf(c).map((x) => ({ ...x, bold: x.bold || !ri })), (o.widths[i] - 16) * SAFE, o.size, measure)));
  const heights = cells.map((r) => Math.max(...r.map((c) => c.length)) * o.size * 1.25 + 10);
  const spare = Math.max(0, o.h - heights.reduce((a, b) => a + b, 0)) / heights.length;
  let y = o.y;
  return cells.flatMap((r, ri) => {
    const h = heights[ri] + spare;
    const out = [rect(o.x, y, o.w, h, ri ? (ri % 2 ? t.bg : t.tint) : t.main)];
    let x = o.x;
    r.forEach((lines, i) => {
      let line = y + (h - lines.length * o.size * 1.25) / 2 + o.size * 0.97;
      for (const bits of lines) { let bx = x + 8; for (const b of bits) { if (b.text.trim()) out.push({ op: 'text', text: plainSpace(b.text), x: bx, y: line, size: o.size, bold: b.bold, color: ri ? t.ink : t.on, width: b.width }); bx += b.width; } line += o.size * 1.25; }
      x += o.widths[i];
    });
    y += h;
    return out;
  });
}

/** 눈금: 0 부터 보기 좋은 수로 다섯 칸 안팎 */
export function scaleOf(values) {
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  const raw = (high - low || 1) / 5;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw);
  return { low: Math.floor(low / step) * step, high: Math.ceil(high / step) * step || step, step };
}
/** 꺾은선의 숫자 자리: 그 칸에서 가장 큰 값은 위, 가장 작은 값은 아래. 사이에 낀 값은 null (겹쳐서 안 적음) */
export function sideOf(series, k, i) {
  const all = series.map((s) => s.values[i]);
  if (all.indexOf(Math.max(...all)) === k) return 'top';
  return all.lastIndexOf(Math.min(...all)) === k ? 'bottom' : null;
}
export const FEW = 24; // 숫자를 적을 수 있는 만큼
/** 소수 자리를 맞춤: 4.2 와 3 이 섞이면 3.0 으로 */
export const digitsOf = (values) => Math.min(2, Math.max(0, ...values.map((v) => (String(Number(v.toFixed(2))).split('.')[1] ?? '').length)));
const shower = (digits) => (n) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
function chart(o, measure) {
  const t = o.theme;
  const { low, high, step } = scaleOf(o.series.flatMap((s) => s.values));
  const many = o.series.length > 1;
  const show = shower(digitsOf(o.series.flatMap((s) => s.values)));
  const tick = shower(digitsOf([step]));
  const [fine, plain, bold] = [13, 14, 15].map((n) => n * o.big); // 눈금, 이름, 값
  const [top, bottom, left] = [o.y + (many ? 40 : 22), o.y + o.h - 30, o.x + Math.max(...[low, high].map((n) => measure(tick(n), fine, false))) + 12];
  const at = (v) => bottom - ((v - low) / (high - low)) * (bottom - top);
  const out = [];
  for (let v = low; v <= high + step / 2; v += step) out.push(rect(left, at(v), o.x + o.w - left, Math.abs(v) < step / 9 ? 1.4 : 0.6, Math.abs(v) < step / 9 ? t.soft : t.faint), ...label(tick(v), left - 8, at(v) + 4.5, fine, t.soft, measure, { align: 'right' }));
  if (o.unit) out.push(...label(`(${o.unit})`, o.x, o.y + 8, fine, t.soft, measure, { align: 'left' }));
  if (many) { let x = o.x + o.w; for (const [i, s] of [...o.series.entries()].reverse()) { const w = measure(s.name, plain, false); x -= w; out.push(...label(s.name, x, o.y + 12, plain, t.ink, measure, { align: 'left' })); x -= 18; out.push(rect(x, o.y + 1, 12, 12, o.colors[i])); x -= 18; } }
  const slot = (o.x + o.w - left) / o.labels.length;
  const bar = Math.min(64, (slot * 0.68) / o.series.length);
  const size = Math.min(bold, ...o.labels.map((l) => (bold * slot * 0.94) / Math.max(1, measure(l, bold, false))));
  const values = o.series.length * o.labels.length <= FEW;
  o.labels.forEach((name, i) => {
    const mid = left + slot * (i + 0.5);
    out.push(...label(name, mid, bottom + 6 + bold, Math.max(8, size), t.ink, measure));
    if (o.kind === 'bar') o.series.forEach((s, k) => {
      const x = mid + (k - o.series.length / 2) * bar + 1;
      const [a, b] = [at(Math.max(0, s.values[i])), at(Math.min(0, s.values[i]))];
      out.push(rect(x, a, bar - 2, Math.max(1, b - a), o.colors[k]));
      if (values) out.push(...label(show(s.values[i]), x + bar / 2 - 1, s.values[i] < 0 ? b + 15 : a - 6, Math.min(bold, (bold * bar * 1.4) / measure(show(s.values[i]), bold, true)), t.ink, measure, { bold: true }));
    });
  });
  if (o.kind === 'line') o.series.forEach((s, k) => {
    const points = s.values.map((v, i) => [left + slot * (i + 0.5), at(v)]);
    out.push({ op: 'line', points, color: o.colors[k], thick: 3.2 });
    points.forEach(([x, y], i) => { out.push(rect(x - 4.5, y - 4.5, 9, 9, o.colors[k], 4.5)); const side = sideOf(o.series, k, i); if (values && side) out.push(...label(show(s.values[i]), x, side === 'top' ? y - 11 : y + 12 + bold * 0.8, bold, t.ink, measure, { bold: true })); });
  });
  return out;
}
function photo(o) {
  const { width, height, image } = o.photo;
  const c = cropOf(o);
  return [{ op: 'photo', x: o.x, y: o.y, w: o.w, h: o.h, image, part: [c.left * width, c.top * height, (1 - c.left - c.right) * width, (1 - c.top - c.bottom) * height] }];
}
const HOW = { text: texts, table, chart, photo };
export const flatten = (ops, measure) => ops.flatMap((o) => HOW[o.op]?.(o, measure) ?? [o]);
