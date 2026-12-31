// 악보 사진 한 장 → 반듯하게 편 그림과 그 안의 코드
import { inkOf, toGray } from '../../photo/js/image.js';
import { guessCorners, straighten } from '../../photo/js/scan.js';
import { findChords } from './find.js';
import { readSigns } from './staff.js';

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
const SMALL = 900; // 기울기를 잴 때의 폭
const WIDTH = 1700; // 코드를 읽기 좋은 폭
const BETTER = 1.12; // 편 그림의 오선이 이만큼은 더 또렷해야 씀
const LEAN = 5; // 이보다 더 기운 사진은 종이 귀퉁이로 폄 (도)

/** → { canvas, chords, signs: 조표(모르면 null) }. 옆으로 눕거나 거꾸로 찍힌 사진은 돌려서 다시 읽음 */
export async function readSheet(photo, progress = () => {}) {
  lighten(photo);
  const start = isSideways(photo) ? turned(photo, 1) : photo;
  const first = await read(start, progress);
  if (sureOf(first) >= ENOUGH) return first;
  const other = await read(turned(start, 2), progress);
  return sureOf(other) > sureOf(first) * 1.5 ? other : first;
}
/** 옆으로 누운 악보인지: 한가운데 정사각형만(책상 모서리를 피함) 바로 두고 잰 것과 돌려서 잰 것을 견줌 */
export function isSideways(photo) {
  const side = Math.round(Math.min(photo.width, photo.height) * MIDDLE);
  const middle = canvasOf(side, side);
  middle.getContext('2d', { willReadFrequently: true }).drawImage(photo, (side - photo.width) / 2, (side - photo.height) / 2);
  return leanOf(turned(middle, 1)).score > leanOf(middle).score * SIDEWAYS;
}
const MIDDLE = 0.6;
const SIDEWAYS = 1.25;
const ENOUGH = 3; // 자신 있게 읽은 코드가 이만큼 있으면 바로 선 악보
const sureOf = ({ chords }) => chords.reduce((sum, c) => sum + (c.sure > 0.6 ? c.sure : 0), 0);
async function read(photo, progress) {
  const canvas = flat(photo);
  whiten(canvas);
  return { canvas, signs: readSigns(canvas), chords: await findChords(canvas, progress) };
}
/** 어두운 화면에 밝은 글씨인 그림(밤 화면 갈무리)은 뒤집음 */
export function lighten(canvas) {
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const image = pen.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const seen = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < data.length; i += 4 * 37) { seen[(data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8] += 1; n += 1; }
  const at = (part) => { let left = n * part; let v = 0; while (v < 255 && (left -= seen[v]) > 0) v += 1; return v; };
  const middle = at(0.5);
  if (middle > DARK || at(0.99) - middle < 90 || at(0.75) - middle > 25) return; // 바탕이 고르게 어둡고 글씨만 밝을 때만
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k += 1) data[i + k] = 255 - data[i + k];
  pen.putImageData(image, 0, 0);
}
const DARK = 70;
function turned(source, times) {
  const out = times % 2 ? canvasOf(source.height, source.width) : canvasOf(source.width, source.height);
  const pen = out.getContext('2d', { willReadFrequently: true });
  pen.translate(out.width / 2, out.height / 2);
  pen.rotate((times * Math.PI) / 2);
  pen.drawImage(source, -source.width / 2, -source.height / 2);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** 종이 귀퉁이가 보이면 펴고, 아니면 오선이 가로로 눕게 돌림. 너무 작은 그림은 키움 */
export function flat(photo) {
  const { kind, corners } = guessCorners(photo);
  let paper = photo;
  let { angle, score } = leanOf(photo);
  if (kind !== 'none') { // 'table' 은 오선들의 네 끝: 비스듬히 찍은 사진도 그것으로 폄
    const next = straighten(photo, corners, kind === 'table' && 'all').canvas;
    const lean = leanOf(next);
    if (kind === 'paper' ? lean.score > score * 0.8 : lean.score > score * BETTER) [paper, angle, score] = [next, lean.angle, lean.score];
  }
  paper = cleared(trimmed(paper));
  const scale = Math.min(2.2, Math.max(1, WIDTH / paper.width));
  if (Math.abs(angle) < 0.1 && scale === 1) return paper;
  const canvas = canvasOf(paper.width * scale, paper.height * scale);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.imageSmoothingQuality = 'high';
  const { light } = darkOf(paper, 200);
  pen.fillStyle = `rgb(${light},${light},${light})`; // 돌리고 남는 귀퉁이도 종이 색으로
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.translate(canvas.width / 2, canvas.height / 2);
  pen.rotate((-angle * Math.PI) / 180);
  pen.scale(scale, scale);
  pen.drawImage(paper, -paper.width / 2, -paper.height / 2);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  return cleared(canvas);
}

const WHITE = 236; // 종이 바탕이 이보다 어두우면 찍은 사진
/** 그늘지거나 누런 사진의 바탕을 하얗게: 구역마다 가장 흔한 밝은 색으로 나눔 (인쇄할 때 잉크도 덜 듦) */
export function whiten(canvas) {
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const image = pen.getImageData(0, 0, width, height);
  const { data } = image;
  const side = Math.max(24, Math.round(width / 28));
  const [cols, rows] = [Math.ceil(width / side), Math.ceil(height / side)];
  const paper = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) for (let k = 0; k < 3; k += 1) {
    const seen = new Uint32Array(256);
    let n = 0;
    for (let y = r * side; y < Math.min(height, (r + 1) * side); y += 3) for (let x = c * side; x < Math.min(width, (c + 1) * side); x += 3) { seen[data[(y * width + x) * 4 + k]] += 1; n += 1; }
    let [left, v] = [n * 0.3, 255]; // 밝은 쪽에서 3할째
    while (v > 0 && left > 0) { left -= seen[v]; v -= 1; }
    paper[(r * cols + c) * 3 + k] = v;
  }
  const lights = [...paper].sort((a, b) => a - b);
  if (lights[lights.length >> 1] > WHITE) return false;
  const near = (i, most) => Math.min(most - 1, Math.max(0, i));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [gx, gy] = [x / side - 0.5, y / side - 0.5];
    const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
    const [fx, fy] = [gx - x0, gy - y0];
    const i = (y * width + x) * 4;
    for (let k = 0; k < 3; k += 1) {
      const spot = (c, r) => paper[(near(r, rows) * cols + near(c, cols)) * 3 + k];
      const base = (spot(x0, y0) * (1 - fx) + spot(x0 + 1, y0) * fx) * (1 - fy) + (spot(x0, y0 + 1) * (1 - fx) + spot(x0 + 1, y0 + 1) * fx) * fy;
      const v = data[i + k] / Math.max(40, base);
      data[i + k] = Math.max(0, Math.min(255, ((v - 0.12) / 0.82) * 255));
    }
  }
  pen.putImageData(image, 0, 0);
  return true;
}

/** 오선이 기운 각도(도)와 또렷한 정도: 그 각도로 훑었을 때 줄마다의 잉크가 가장 잘 갈리는 쪽 */
export function leanOf(source) {
  const k = SMALL / source.width;
  const small = canvasOf(SMALL, source.height * k);
  const pen = small.getContext('2d', { willReadFrequently: true });
  pen.drawImage(source, 0, 0, small.width, small.height);
  const { data, width, height } = inkOf(toGray(pen.getImageData(0, 0, small.width, small.height)), 12);
  const spots = [];
  for (let y = 0; y < height; y += 1) for (let x = y % 2; x < width; x += 2) if (data[y * width + x]) spots.push(x, y);
  const sharpness = (angle) => {
    const slope = Math.tan((angle * Math.PI) / 180);
    const rows = new Float64Array(height + width);
    for (let i = 0; i < spots.length; i += 2) rows[Math.round(spots[i + 1] - (spots[i] - width / 2) * slope + width / 2)] += 1;
    return rows.reduce((sum, n) => sum + n * n, 0) / (spots.length || 1);
  };
  const best = (from, to, step) => { let [top, at] = [-1, 0]; for (let a = from; a <= to + 1e-6; a += step) { const s = sharpness(a); if (s > top) [top, at] = [s, a]; } return at; };
  const rough = best(-LEAN, LEAN, 0.25);
  const angle = best(rough - 0.2, rough + 0.2, 0.05);
  return { angle, score: sharpness(angle) };
}

const DARKER = 0.7; // 종이보다 이만큼 어두우면 책상
/** 줄여 본 밝기(at), 종이 밝기(light), 책상처럼 어두운 점(isDark) */
function darkOf(source, fine) {
  const small = canvasOf(fine, (fine * source.height) / source.width);
  const pen = small.getContext('2d', { willReadFrequently: true });
  pen.drawImage(source, 0, 0, small.width, small.height);
  const { data, width, height } = toGray(pen.getImageData(0, 0, small.width, small.height));
  const light = [...data].sort((a, b) => a - b)[Math.floor(data.length * 0.6)];
  const at = (x, y) => data[y * width + x];
  return { width, height, at, light, isDark: (x, y) => at(x, y) < light * DARKER };
}
const MOST = 0.25; // 한쪽에서 자를 만큼
/** 종이 둘레로 넓게 보이는 책상을 잘라 냄. 줄의 대부분이 책상일 때만 (비스듬한 책상을 따라 자르면 악보가 잘림) */
function trimmed(source) {
  const { width, height, isDark } = darkOf(source, 80);
  const isDesk = (many, at) => { let n = 0; for (let i = 0; i < many; i += 1) n += at(i) ? 1 : 0; return n > many * 0.6; };
  const [column, row] = [(x) => isDesk(height, (y) => isDark(x, y)), (y) => isDesk(width, (x) => isDark(x, y))];
  let [left, right, top, bottom] = [0, width - 1, 0, height - 1];
  while (left < width * MOST && column(left)) left += 1;
  while (right > width * (1 - MOST) && column(right)) right -= 1;
  while (top < height * MOST && row(top)) top += 1;
  while (bottom > height * (1 - MOST) && row(bottom)) bottom -= 1;
  if (right - left === width - 1 && bottom - top === height - 1) return source;
  const k = source.width / width;
  const out = canvasOf((right - left + 1) * k, (bottom - top + 1) * k);
  out.getContext('2d', { willReadFrequently: true }).drawImage(source, -left * k, -top * k);
  return out;
}
const LONG = 0.03; // 가장자리에 이만큼 이어져 닿은 어두운 곳만 (오선이나 글자가 닿은 것은 짧음)
/** 다 편 뒤 가장자리에 남은 책상을 바로 안쪽 종이 색으로 덮음 (흰색으로 덮으면 밝기를 고를 때 둘레가 거뭇해짐) */
function cleared(canvas) {
  const { width, height, at, isDark } = darkOf(canvas, 850);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const k = canvas.width / width;
  /** many: 그 변의 길이, deep: 안쪽 길이, spot(i, d): 변의 i 째에서 d 만큼 안쪽 → [x, y] */
  const side = (many, deep, spot) => {
    const isDesk = (i, d) => isDark(...spot(i, d));
    const startOf = (i) => [0, 1, 2, 3].find((d) => isDesk(i, d)); // 맨 끝 점은 흐려서 밝을 수 있음
    for (let i = 0; i < many; i += 1) {
      const start = i;
      while (i < many && startOf(i) !== undefined) i += 1;
      if (i - start < many * LONG) continue;
      for (let n = Math.max(0, start - 1); n < Math.min(many, i + 1); n += 1) {
        let d = startOf(n) ?? 0;
        while (d < deep * MOST && isDesk(n, d)) d += 1;
        const paper = Array.from({ length: 12 }, (_, j) => d + 3 + j).reduce((a, b) => (at(...spot(n, b)) > at(...spot(n, a)) ? b : a));
        const [[x0, y0], [x1, y1], [px, py]] = [spot(n, 0), spot(n, d + 2), spot(n, paper)];
        pen.drawImage(canvas, Math.floor((px + 0.5) * k), Math.floor((py + 0.5) * k), 1, 1, Math.floor(Math.min(x0, x1) * k), Math.floor(Math.min(y0, y1) * k), Math.ceil((Math.abs(x1 - x0) + 1) * k) + 1, Math.ceil((Math.abs(y1 - y0) + 1) * k) + 1);
      }
    }
  };
  side(height, width, (y, d) => [d, y]);
  side(height, width, (y, d) => [width - 1 - d, y]);
  side(width, height, (x, d) => [x, d]);
  side(width, height, (x, d) => [x, height - 1 - d]);
  return canvas;
}
