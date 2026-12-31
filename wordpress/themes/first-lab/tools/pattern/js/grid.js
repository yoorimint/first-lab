// 사진 → 모눈 도안. cells 는 칸마다 색 번호표의 몇째인지, 빈칸은 -1. 화면 없음 (검사: tests/test_pattern_tool.mjs)
import { gap, nearest, toLab } from './color.js';

export const EMPTY = -1;
export const MOST_SIDE = 200;

/** 칸마다 대표색 하나 [[r,g,b] | null]. 칸 안에서 가장 많은 색을 쓰고(그림의 또렷한 선), 고르게 섞였으면 평균(사진) */
export function sample({ data, width, height }, cols, rows) {
  const out = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
    const [x0, x1] = [Math.floor((c * width) / cols), Math.max(Math.floor((c * width) / cols) + 1, Math.floor(((c + 1) * width) / cols))];
    const [y0, y1] = [Math.floor((r * height) / rows), Math.max(Math.floor((r * height) / rows) + 1, Math.floor(((r + 1) * height) / rows))];
    const bins = new Map();
    const all = [0, 0, 0, 0];
    let seen = 0;
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
      const at = (y * width + x) * 4;
      seen += 1;
      if (data[at + 3] < 128) continue;
      const key = ((data[at] >> 5) << 6) | ((data[at + 1] >> 5) << 3) | (data[at + 2] >> 5);
      const bin = bins.get(key) ?? [0, 0, 0, 0];
      for (const sum of [bin, all]) { for (let k = 0; k < 3; k += 1) sum[k] += data[at + k]; sum[3] += 1; }
      bins.set(key, bin);
    }
    if (all[3] * 2 < seen) { out.push(null); continue; }
    const top = [...bins.values()].reduce((a, b) => (b[3] > a[3] ? b : a));
    const sum = top[3] * 2 > all[3] ? top : all;
    out.push(sum.slice(0, 3).map((v) => v / sum[3]));
  }
  return out;
}

/** 색감: 사진은 실·비즈로 옮기면 탁해 보여서 */
export const TONES = { plain: '그대로', vivid: '진하게', bright: '밝게' };
export function toned(rgb, tone) {
  if (!rgb || tone === 'plain') return rgb;
  const gray = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
  const [rich, light] = tone === 'vivid' ? [1.4, 1] : [1.15, 0.72]; // light: 작을수록 밝음
  return rgb.map((v) => 255 * (Math.min(255, Math.max(0, gray + (v - gray) * rich)) / 255) ** light);
}

/** 대표색들을 색 번호표의 색 most 가지 안으로 → cells. usable: 써도 되는 색들 (가진 색만 쓰기) */
export function reduce(colors, labs, most, usable = [...labs.keys()]) {
  const own = colors.map((rgb) => rgb && toLab(rgb));
  const seen = new Map();
  const near = (lab, i, among) => { const key = colors[i].map((v) => v >> 2).join(); if (!seen.has(key)) seen.set(key, nearest(lab, labs, among)); return seen.get(key); };
  let cells = own.map((lab, i) => (lab ? near(lab, i, usable) : EMPTY));
  const count = new Map();
  for (const one of cells) if (one !== EMPTY) count.set(one, (count.get(one) ?? 0) + 1);
  while (count.size > most) { // 없애도 가장 덜 달라지는 색부터 이웃 색에 합침
    let [gone, into, least] = [-1, -1, Infinity];
    for (const [one, n] of count) {
      const next = nearest(labs[one], labs, [...count.keys()].filter((other) => other !== one));
      const cost = n * gap(labs[one], labs[next]);
      if (cost < least) [gone, into, least] = [one, next, cost];
    }
    count.set(into, count.get(into) + count.get(gone));
    count.delete(gone);
  }
  let kept = [...count.keys()];
  for (let turn = 0; turn < 4; turn += 1) { // 남은 색을 맡은 칸들의 평균에 맞춰 다시 고름
    cells = own.map((lab) => (lab ? nearest(lab, labs, kept) : EMPTY));
    const sums = new Map(kept.map((one) => [one, [0, 0, 0, 0]]));
    cells.forEach((one, i) => { if (one !== EMPTY) { const sum = sums.get(one); own[i].forEach((v, k) => { sum[k] += v; }); sum[3] += 1; } });
    const next = [...new Set([...sums].filter(([, sum]) => sum[3]).map(([, sum]) => nearest(sum.slice(0, 3).map((v) => v / sum[3]), labs, usable)))];
    if (next.length === kept.length && next.every((one) => kept.includes(one))) break;
    kept = next;
  }
  return own.map((lab) => (lab ? nearest(lab, labs, kept) : EMPTY));
}

const around = (i, cols, rows) => {
  const [c, r] = [i % cols, Math.floor(i / cols)];
  const out = [];
  for (let y = -1; y <= 1; y += 1) for (let x = -1; x <= 1; x += 1) if ((x || y) && c + x >= 0 && c + x < cols && r + y >= 0 && r + y < rows) out.push(i + y * cols + x);
  return out;
};
/** 혼자 튀는 칸을 둘레 색으로. 눈동자처럼 뚜렷이 다른 칸은 둠 */
export function tidy(cells, cols, rows, labs) {
  return cells.map((one, i) => {
    if (one === EMPTY) return one;
    const near = around(i, cols, rows).map((at) => cells[at]);
    if (near.filter((other) => other === one).length > 0) return one;
    const count = new Map();
    for (const other of near) count.set(other, (count.get(other) ?? 0) + 1);
    const [top, n] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
    return top !== EMPTY && n * 2 > near.length && gap(labs[one], labs[top]) < 0.03 ? top : one;
  });
}
/** at 과 이어진 같은 색 칸들 (위아래·양옆으로만) */
export function patch(cells, cols, rows, at) {
  const [want, out, left] = [cells[at], new Set([at]), [at]];
  while (left.length) {
    const i = left.pop();
    const c = i % cols;
    for (const next of [c && i - 1, c < cols - 1 && i + 1, i - cols, i + cols]) if (next !== false && next >= 0 && next < cols * rows && !(next === 0 && !c) && cells[next] === want && !out.has(next)) { out.add(next); left.push(next); }
  }
  return out;
}
/** 가장자리에서 이어진 바탕을 빈칸으로. 네 귀퉁이에 가장 많은 색과 비슷한 색까지 */
export function clearBack(cells, cols, rows, labs) {
  const rim = cells.map((_, i) => i).filter((i) => i < cols || i >= cols * (rows - 1) || i % cols === 0 || i % cols === cols - 1);
  const count = new Map();
  for (const i of rim) if (cells[i] !== EMPTY) count.set(cells[i], (count.get(cells[i]) ?? 0) + 1);
  if (!count.size) return cells;
  const [back] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
  const isBack = (one) => one !== EMPTY && gap(labs[one], labs[back]) < 0.006;
  const mask = cells.map((one) => (isBack(one) ? 1 : 0));
  const out = [...cells];
  for (const i of rim) if (mask[i]) for (const at of patch(mask, cols, rows, i)) { out[at] = EMPTY; mask[at] = 0; }
  return out;
}

/** 쓰인 색 [[색 번호표의 몇째, 칸 수]], 많은 것부터 */
export function countColors(cells) {
  const count = new Map();
  for (const one of cells) if (one !== EMPTY) count.set(one, (count.get(one) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
/** 도안 크기 바꾸기·돌리기에 쓰는 새 모눈. from(c, r) → 옛 칸 또는 null */
export const remap = (cols, rows, from) => Array.from({ length: cols * rows }, (_, i) => from(i % cols, Math.floor(i / cols)) ?? EMPTY);
