// 휴대폰에서 크게 보기: 오선 한 줄을 가운데 마디줄에서 둘로 나눠 위아래로 놓음 (옆으로 밀지 않고 내려가기만 하면 되게)
import { inkOf, toGray } from '../../photo/js/image.js';
import { stavesOf } from './staff.js';

const SPACE = 0.9; // 나눈 조각 사이 (오선 칸의 몇 배)
const MIDDLE = [0.34, 0.68]; // 마디줄을 찾을 곳 (글이 있는 폭 안에서)

/** canvas: 악보, spots: 코드 자리 [{ x, y, w, h }] → 새 그림. 오선을 못 찾으면 null */
export function halvesOf(canvas, spots = []) {
  const { width, height } = canvas;
  const ink = inkOf(toGray(canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height)), Math.round(width / 90));
  const staves = stavesOf(ink);
  if (!staves.length) return null;
  const { gap } = staves[0];
  const [left, right] = sidesOf(ink, staves);
  const tops = staves.map((staff, i) => topOf(ink, spots, staff, staves[i - 1]));
  const bands = staves.map((staff, i) => ({ from: tops[i], to: tops[i + 1] ?? lastRow(ink) + gap, at: barNear(ink, staff, { from: tops[i], to: tops[i + 1] ?? height }, spots, left, right) }));
  const pieces = bands.flatMap(({ from, to, at }) => [{ x: left, w: at - left, from, to }, { x: at - 2, w: right - at + 2, from, to }]);
  const wide = Math.max(...pieces.map(({ w }) => w)) + gap;
  const head = { tall: tops[0], k: Math.min(1, wide / (right - left)) };
  const out = Object.assign(document.createElement('canvas'), { width: Math.round(wide), height: Math.round(head.tall * head.k + pieces.reduce((sum, { from, to }) => sum + to - from + SPACE * gap, 0)) });
  const pen = out.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, out.width, out.height);
  if (head.tall > 1) pen.drawImage(canvas, left, 0, right - left, head.tall, 0, 0, (right - left) * head.k, head.tall * head.k);
  let y = head.tall * head.k;
  for (const { x, w, from, to } of pieces) { pen.drawImage(canvas, x, from, w, to - from, gap / 2, y, w, to - from); y += to - from + SPACE * gap; }
  return out;
}
const rowInk = ({ data, width }, y, from = 0, to = width) => { let n = 0; for (let x = from; x < to; x += 1) n += data[y * width + x]; return n; };
function lastRow(ink) { let y = ink.height - 1; while (y > 0 && rowInk(ink, y) < 3) y -= 1; return Math.min(ink.height - 1, y); }
/** 글과 오선이 있는 왼쪽·오른쪽 끝 */
function sidesOf({ data, width }, staves) {
  const isInk = (x) => staves.some(({ lines: [top], gap }) => { for (let y = Math.round(top - gap * 3); y < top + gap * 9; y += 1) if (data[y * width + x]) return true; return false; });
  let [left, right] = [0, width - 1];
  while (left < width * 0.2 && !isInk(left)) left += 1;
  while (right > width * 0.8 && !isInk(right)) right -= 1;
  return [Math.max(0, left - 4), Math.min(width, right + 5)];
}
/** 그 줄이 시작하는 높이: 줄 위의 코드보다 조금 위 */
function topOf(ink, spots, { lines, gap }, before) {
  const least = before ? before.lines[4] + gap : 0;
  const mine = spots.filter(({ y, h }) => y + h / 2 > least && y + h / 2 < lines[0] + gap);
  let y = Math.round(mine.length ? Math.min(...mine.map((s) => s.y)) - gap * 0.3 : lines[0] - gap * 2.5);
  for (let up = 0; up < gap * 1.5 && y - up > least; up += 1) if (rowInk(ink, y - up) === 0) { y -= up; break; }
  return Math.max(Math.round(least), y);
}
/** 줄을 나눌 곳: 가운데에 가까운 마디줄, 없으면 가장 빈 자리. 코드 이름은 안 자름 */
function barNear({ data, width }, { lines, gap }, { from, to }, spots, left, right) {
  const on = (x, y) => data[y * width + x] || data[y * width + x - 1] || data[y * width + x + 1];
  const [top, low] = [Math.round(lines[0]), Math.round(lines[4])];
  const isFree = (x) => !spots.some((s) => s.y + s.h / 2 > from && s.y + s.h / 2 < to && x > s.x - 3 && x < s.x + s.w + 3);
  const isBar = (x) => {
    for (let y = top + 1; y < low; y += 1) if (!on(x, y)) return false;
    for (const y of [top - gap * 0.7, low + gap * 0.7]) if (on(x, Math.round(y))) return false; // 음표 기둥은 오선 밖으로 나감
    return true;
  };
  const wide = right - left;
  const middle = left + wide / 2;
  const [a, z] = MIDDLE.map((v) => Math.round(left + wide * v));
  let best = null;
  for (let x = a; x < z; x += 1) if (isFree(x) && isBar(x) && (best === null || Math.abs(x - middle) < Math.abs(best - middle))) best = x;
  if (best !== null) return best + 1;
  let least = Infinity;
  for (let x = Math.round(left + wide * 0.42); x < left + wide * 0.58; x += 1) {
    if (!isFree(x)) continue;
    let n = 0;
    for (let y = Math.round(from); y < to; y += 1) for (let d = -3; d <= 3; d += 1) n += data[y * width + x + d];
    if (n < least) [least, best] = [n, x];
  }
  return best ?? Math.round(middle);
}
