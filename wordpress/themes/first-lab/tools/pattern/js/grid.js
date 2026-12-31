// 사진 → 모눈 도안. cells 는 칸마다 색 번호표의 몇째인지, 빈칸은 -1. 화면 없음 (검사: tests/test_pattern_tool.mjs)
import { gap, nearest, toLab } from './color.js';

export const EMPTY = -1;
export const MOST_SIDE = 200;
const POWER = 0.2; // 둘레와 다른 점을 얼마나 무겁게
const EDGY = 1.35; // 둘레와의 차이를 얼마나 키움: 칸이 적을수록 흐려 보이는 것을 메움

/** 칸이 맡는 점들. 끝을 넉넉히 잡아 왼쪽과 오른쪽이 똑같음: 하트가 한쪽만 이지러지던 것 */
const boxOf = (at, all, size) => [Math.floor((at * size) / all), Math.ceil(((at + 1) * size) / all - 1e-9)];
/** 칸마다 대표색 하나 [[r,g,b] | null]. 그림처럼 색이 또렷한 칸은 가장 많은 색을,
    사진은 둘레와 다른 점에 무게를 둔 평균을 씀: 그냥 평균을 내면 작은 도안에서 눈·코가 뭉개짐 (Weber 등, 2016) */
export function sample({ data, width, height }, cols, rows) {
  const spots = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
    const [[x0, x1], [y0, y1]] = [boxOf(c, cols, width), boxOf(r, rows, height)];
    const bins = new Map();
    const all = [0, 0, 0, 0];
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
      const at = (y * width + x) * 4;
      if (data[at + 3] < 128) continue;
      const key = ((data[at] >> 5) << 6) | ((data[at + 1] >> 5) << 3) | (data[at + 2] >> 5);
      const bin = bins.get(key) ?? [0, 0, 0, 0];
      for (const sum of [bin, all]) { for (let k = 0; k < 3; k += 1) sum[k] += data[at + k]; sum[3] += 1; }
      bins.set(key, bin);
    }
    spots.push(all[3] * 2 < (x1 - x0) * (y1 - y0) ? null : { box: [x0, x1, y0, y1], mean: all.slice(0, 3).map((v) => v / all[3]), drawn: drawnOf([...bins.values()], all[3]) });
  }
  return spots.map((spot, i) => (spot ? spot.drawn ?? standOut(data, width, spot, nearMean(spots, i, cols, rows)) : null));
}
const plain = (bin) => bin.slice(0, 3).map((v) => v / bin[3]);
/** 한두 색뿐인 칸(그림)의 색. 사진이면 null */
function drawnOf(bins, n) {
  const [top, second] = bins.sort((a, b) => b[3] - a[3]);
  if (top[3] > n * 0.9) return plain(top);
  if (!second || top[3] + second[3] < n * 0.8) return null;
  const light = ([r, g, b, k]) => (r + g + b) / k;
  const isLine = second[3] > n * 0.3 && light(second) < 240 && light(top) - light(second) > 200; // 검은 테두리가 끊기지 않게
  return plain(isLine ? second : top);
}
/** 둘레 칸들까지의 평균 */
function nearMean(spots, i, cols, rows) {
  const list = [i, ...around(i, cols, rows)].map((at) => spots[at]?.mean).filter(Boolean);
  return [0, 1, 2].map((k) => list.reduce((sum, mean) => sum + mean[k], 0) / list.length);
}
/** 둘레 평균과 많이 다른 점일수록 무겁게 섞음 */
function standOut(data, width, { box: [x0, x1, y0, y1] }, near) {
  const sum = [0, 0, 0, 0];
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
    const at = (y * width + x) * 4;
    if (data[at + 3] < 128) continue;
    const far = 1 + POWER * Math.hypot(data[at] - near[0], data[at + 1] - near[1], data[at + 2] - near[2]);
    for (let k = 0; k < 3; k += 1) sum[k] += data[at + k] * far;
    sum[3] += far;
  }
  return plain(sum).map((v, k) => Math.min(255, Math.max(0, near[k] + (v - near[k]) * EDGY)));
}

/** 색감: 사진은 실·비즈로 옮기면 탁해 보여서 */
export const TONES = { plain: '그대로', vivid: '진하게', bright: '밝게' };
export function toned(rgb, tone) {
  if (!rgb || tone === 'plain') return rgb;
  const gray = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
  const [rich, light] = tone === 'vivid' ? [1.4, 1] : [1.15, 0.72]; // light: 작을수록 밝음
  return rgb.map((v) => 255 * (Math.min(255, Math.max(0, gray + (v - gray) * rich)) / 255) ** light);
}

/** 사진의 밝고 어두운 폭을 쓸 수 있는 색들의 폭에 맞춤: 가진 색이 몇 안 되면 온통 한 색이 되므로 */
function fitLight(list, among) {
  const light = list.filter(Boolean).map(([l]) => l).sort((a, b) => a - b);
  if (!light.length) return list;
  const [low, high] = [light[Math.floor(light.length * 0.03)], light[Math.floor(light.length * 0.97)]]; // 튀는 점 몇 개는 빼고
  const [dark, bright] = [Math.min(...among.map(([l]) => l)), Math.max(...among.map(([l]) => l))];
  if (high - low < 0.05) return list;
  return list.map((lab) => lab && [lab[0] + 0.7 * (dark + Math.min(1, Math.max(0, (lab[0] - low) / (high - low))) * (bright - dark) - lab[0]), lab[1], lab[2]]);
}
/** 대표색들을 색 번호표의 색 most 가지 안으로 → cells. usable: 써도 되는 색들 (가진 색만 쓰기) */
export function reduce(colors, labs, most, usable = [...labs.keys()]) {
  const plainLabs = colors.map((rgb) => rgb && toLab(rgb));
  const own = usable.length < labs.length ? fitLight(plainLabs, usable.map((i) => labs[i])) : plainLabs;
  const seen = new Map();
  const near = (lab, i, among) => { const key = colors[i].map((v) => v >> 2).join(); if (!seen.has(key)) seen.set(key, nearest(lab, labs, among)); return seen.get(key); };
  let cells = own.map((lab, i) => (lab ? near(lab, i, usable) : EMPTY));
  const count = new Map();
  for (const one of cells) if (one !== EMPTY) count.set(one, (count.get(one) ?? 0) + 1);
  while (count.size > most) { // 없애도 가장 덜 달라지는 색부터 이웃 색에 합침
    let [gone, into, least] = [-1, -1, Infinity];
    for (const [one, n] of count) {
      const next = nearest(labs[one], labs, [...count.keys()].filter((other) => other !== one));
      const cost = n ** 0.6 * gap(labs[one], labs[next]); // 칸이 적어도 뚜렷이 다른 색(초록 눈)은 남김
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
/** 몇 칸까지 모인 것을 흩어졌다고 보고, 얼마나 비슷해야 합치는지. 작은 도안은 한 칸이 눈이나 이라서 조심스럽게 */
const stray = (all) => (all > 2000 ? { few: 3, near: 0.05 } : { few: 1, near: 0.03 });
/** 한두 알씩 흩어진 칸을 둘레에 가장 많은 색으로: 놓기 번거롭고 그림이 지저분함. 눈동자처럼 뚜렷이 다른 칸은 둠 */
export function tidy(cells, cols, rows, labs) {
  const { few, near } = stray(cells.length);
  const out = [...cells];
  const seen = new Set();
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i] === EMPTY || seen.has(i)) continue;
    const [group, left, rim] = [[i], [i], new Map()];
    seen.add(i);
    while (left.length) for (const at of around(left.pop(), cols, rows)) {
      if (cells[at] !== cells[i]) rim.set(cells[at], (rim.get(cells[at]) ?? 0) + 1); else if (!seen.has(at)) { seen.add(at); group.push(at); left.push(at); }
    }
    if (group.length > few || !rim.size) continue;
    const [top] = [...rim].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (top !== EMPTY && gap(labs[cells[i]], labs[top]) < near) for (const at of group) out[at] = top;
  }
  return out;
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
