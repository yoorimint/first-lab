// 악보의 조표 읽기: 오선을 찾아 맨 앞(음자리표 뒤)의 ♯·♭ 개수를 셈
import { inkOf, toGray } from '../../photo/js/image.js';
import { chances, dense, depth, loadNet, normal } from './net.js';
import { WEIGHTS } from './staff-net.js';

const LEFT = [0.07, 0.3]; // 오선을 찾아볼 폭 (왼쪽)
const [WIDE, HIGH] = [72, 48]; // 보는 창: 오선 칸의 15배 × 10배
const LAYERS = [['a', 1, 12], ['b', 12, 24], ['c', 24, 24]];
const net = loadNet(WEIGHTS);

/** 오선들 → [{ lines: [다섯 줄의 y], gap }] */
export function stavesOf({ data, width, height }) {
  const [from, to] = LEFT.map((v) => Math.round(v * width));
  const full = [];
  for (let y = 0; y < height; y += 1) { let n = 0; for (let x = from; x < to; x += 1) n += data[y * width + x] || (y && data[(y - 1) * width + x]) ? 1 : 0; full.push(n / (to - from)); }
  const lines = [];
  for (let y = 0; y < height; y += 1) {
    if (full[y] < 0.62) continue;
    const start = y;
    while (y + 1 < height && full[y + 1] >= 0.62) y += 1;
    lines.push((start + y) / 2 - 0.5);
  }
  const staves = [];
  for (let i = 0; i + 4 < lines.length; i += 1) {
    const five = lines.slice(i, i + 5);
    const gap = (five[4] - five[0]) / 4;
    if (gap < 5 || gap > width / 25 || five.some((y, k) => Math.abs(y - five[0] - k * gap) > Math.max(1.6, gap * 0.16))) continue;
    staves.push({ lines: five, gap });
    i += 4;
  }
  return staves;
}

/** 오선의 왼쪽 끝 */
function startOf({ data, width, height }, { lines, gap }) {
  const onLine = (x, y) => [-1, 0, 1].some((d) => { const v = Math.round(y) + d; return v >= 0 && v < height && data[v * width + x]; });
  let start = Math.round(width * LEFT[0] + gap * 3);
  let miss = 0;
  for (let x = start; x > 0 && miss < gap * 3.2; x -= 1) { // 음자리표에 가려 줄이 끊겨 보이는 만큼은 넘어감
    if (lines.filter((y) => onLine(x, y)).length >= 4) { start = x; miss = 0; } else miss += 1; }
  return start;
}
/** 창 하나 → 조표 -7(♭ 일곱) ~ 7(♯ 일곱) 의 가능성 */
export function judgeSigns(patch) {
  const n = net();
  return chances(dense(depth(n, LAYERS, patch, WIDE, HIGH), n['r.weight'], n['r.bias']));
}
/** 악보 그림의 조표 (♯ 은 +, ♭ 은 -). 오선마다 본 것을 모음. 오선이 없거나 엇갈리면 null */
export function readSigns(canvas) {
  const image = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const ink = inkOf(toGray(image), Math.round(canvas.width / 90));
  const pen = Object.assign(new OffscreenCanvas(WIDE, HIGH).getContext('2d', { willReadFrequently: true }), { imageSmoothingQuality: 'high' });
  const sum = new Array(15).fill(0);
  const staves = stavesOf(ink);
  for (const staff of staves) {
    const { lines: [top], gap } = staff;
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, WIDE, HIGH);
    pen.drawImage(canvas, startOf(ink, staff) - gap * 0.5, top - gap * 3, gap * 15, gap * 10, 0, 0, WIDE, HIGH);
    judgeSigns(normal(pen.getImageData(0, 0, WIDE, HIGH).data)).forEach((v, i) => { sum[i] += v; });
  }
  const best = sum.indexOf(Math.max(...sum));
  return staves.length && sum[best] >= staves.length * 0.5 ? best - 7 : null;
}
