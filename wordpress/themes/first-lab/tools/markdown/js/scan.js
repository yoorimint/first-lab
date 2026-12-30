// 스캔한 쪽이나 종이를 찍은 사진 한 장 → { lines, width, tables }: 선이 있는 표는 칸째로, 나머지는 글줄로 (paper.js 가 이어서 정리)
import { fillGrid, hasInk, ruledGrid, spaceOut, splitWide } from '../../photo/js/grid.js';
import { blobs, faintInk, inkOf, linesOnly, toGray } from '../../photo/js/image.js';
import { findText, readText } from '../../photo/js/ocr.js';
import { bestWay, guessCorners, isSideways, openPhoto, straighten } from '../../photo/js/scan.js';
import { toLines } from '../../pdf/js/text.js';
import { tableOf } from './md.js';

const LEAST = 0.012; // 쪽의 이만큼은 되어야 표
const TILT = 0.004; // 이만큼 기울었으면 폄

/** picture: 그림 파일이나 캔버스 → 가장 잘 읽히는 방향으로 읽음. 글자가 없으면 lines 가 빔 */
export async function readPicture(picture, progress = () => {}) {
  const best = await bestWay(async (way) => read(flat(await openPhoto(picture, way)), progress));
  return best.page;
}

/** 기울거나 비스듬히 찍힌 종이는 펴고, 반듯하면 그대로 */
function flat(photo) {
  const { kind, corners } = guessCorners(photo);
  if (kind === 'none') return photo;
  const [a, b, c, d] = corners;
  const tilt = Math.max(Math.abs(a.y - b.y), Math.abs(c.y - d.y)) / photo.height + Math.max(Math.abs(a.x - d.x), Math.abs(b.x - c.x)) / photo.width;
  return tilt < TILT && kind === 'table' ? photo : straighten(photo, corners, kind === 'table' ? 'all' : false).canvas;
}

async function read(photo, progress) {
  const gray = toGray(photo.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, photo.width, photo.height));
  const inks = [inkOf(gray, 24), faintInk(gray, 24)]; // 옅은 선은 한쪽에서만 잡힘
  const [ink] = inks;
  const boxes = await findText(photo, 1600);
  progress(0.3);
  const seen = async (some) => (await readText(photo, some, (r) => progress(0.3 + r * 0.6))).filter((p) => p.text.trim() && p.sure > 0.35).map((p) => spaceOut(p, ink));
  let pieces = await seen(boxes);
  const [lines, sure] = [pieces.map((p) => p.text), pieces.map((p) => p.sure)];
  const tables = [];
  for (const drawn of gridsIn(inks, photo)) {
    const within = pieces.filter((p) => isIn(p, drawn));
    const grid = mend(drawn, within);
    const missed = grid.cells.filter((cell) => hasInk(ink, cell) && !within.some((p) => overlap(p, cell)));
    const more = missed.length && missed.length < 40 ? await seen(missed.map((c) => ({ x: c.x + 4, y: c.y + 4, w: c.w - 8, h: c.h - 8 }))) : [];
    const { table } = fillGrid(grid, [...within, ...more]);
    if (table.flat().filter((cell) => cell.text).length < Math.max(3, grid.cells.length * 0.2)) continue; // 그림이나 도장의 선
    const md = tableOf(...spread(table));
    if (!md) continue;
    pieces = pieces.filter((p) => !within.includes(p));
    tables.push({ md, x: grid.cols[0], y: grid.rows[0], w: grid.cols.at(-1) - grid.cols[0] });
  }
  progress(1);
  const runs = pieces.flatMap(splitWide).map((p) => ({ text: p.text, x: p.x, y: p.y + p.h * 0.8, w: p.w, size: p.h * 0.72 }));
  return { photo, lines, sure, sideways: isSideways(boxes), page: { lines: toLines(runs), width: photo.width, tables } };
}
/** 글자의 세로획('k', '(')을 칸 선으로 잘못 본 곳은 도로 한 칸으로: 그 자리에서 글자 사이가 벌어지지 않았음 */
export function mend(grid, pieces) {
  const cells = [];
  for (const cell of grid.cells.map((one) => ({ ...one }))) {
    const left = cells.find((one) => one.row === cell.row && one.rowSpan === cell.rowSpan && one.col + one.colSpan === cell.col);
    if (left && pieces.some((p) => p.y + p.h / 2 > cell.y && p.y + p.h / 2 < cell.y + cell.h && isTight(p, cell.x))) { left.colSpan += cell.colSpan; left.w += cell.w; } else cells.push(cell);
  }
  return { ...grid, cells };
}
function isTight({ text, xs, h }, line) {
  const next = xs.findIndex((x) => x > line);
  if (next < 1 || /\s/.test(text[next - 1] + text[next])) return false;
  const steps = xs.slice(1).map((x, i) => x - xs[i]).sort((a, b) => a - b);
  return xs[next] - xs[next - 1] < Math.min(h * 0.9, (steps[steps.length >> 1] ?? 0) * 1.5);
}
const isIn = (p, { rows, cols }) => p.x + p.w / 2 > cols[0] && p.x + p.w / 2 < cols.at(-1) && p.y + p.h / 2 > rows[0] && p.y + p.h / 2 < rows.at(-1);
const overlap = (p, cell) => p.x < cell.x + cell.w && p.x + p.w > cell.x && p.y + p.h / 2 > cell.y && p.y + p.h / 2 < cell.y + cell.h;

/** 쪽 안의 선 있는 표들. 큰 것부터 찾고, 그 속의 것은 건너뜀 */
function gridsIn(inks, { width, height }) {
  const found = [];
  const area = (b) => (b.right - b.left) * (b.bottom - b.top);
  for (const box of blobs(inks[1], 200).filter((b) => area(b) > width * height * LEAST && b.right - b.left > width * 0.12).sort((a, b) => area(b) - area(a))) {
    const middle = { x: box.left, y: box.top, w: box.right - box.left, h: box.bottom - box.top };
    if (found.some((grid) => isIn(middle, grid))) continue;
    const grid = inks.map((ink) => ruledGrid(linesOnly(ink, box), box)).filter(Boolean).sort((a, b) => b.cells.length - a.cells.length)[0];
    if (grid && grid.cells.length > 2) found.push(grid);
  }
  return found;
}
/** 합친 칸의 글을 덮는 자리마다 → [줄마다 [글, …], 옆으로 합쳐져 되풀이된 자리] */
function spread(table) {
  const grid = table.map((row) => row.map(() => ''));
  const side = table.map((row) => row.map(() => false));
  const width = table[0].length;
  table.forEach((row, r) => row.forEach(({ text, box, rowSpan, colSpan }, c) => {
    if (!box) return; // 합친 칸에 덮인 자리
    for (let i = 0; i < rowSpan; i += 1) for (let k = 0; k < (colSpan >= width ? 1 : colSpan); k += 1) { grid[r + i][c + k] = text; side[r + i][c + k] = k > 0; }
  }));
  return [grid, side];
}
