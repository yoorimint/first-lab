// 스캔한 쪽이나 종이를 찍은 사진 한 장 → { lines, width, tables }: 선이 있는 표는 칸째로, 나머지는 글줄로 (paper.js 가 이어서 정리)
import { fillGrid, hasInk, ruledGrid, spaceOut, splitWide } from '../../photo/js/grid.js';
import { blobs, faintInk, inkOf, linesOnly, toGray } from '../../photo/js/image.js';
import { findText, readText } from '../../photo/js/ocr.js';
import { bestWay, guessCorners, isSideways, openPhoto, straighten } from '../../photo/js/scan.js';
import { pdfJs } from '../../pdf/js/libs.js';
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

/** 쪽 안의 선 있는 표들. 선이 이어진 덩어리마다 큰 것부터 (종이 가장자리는 이어져 있어도 칸이 없어 빠짐), 그다음에 선이 끊긴 표 */
export function gridsIn(inks, { width, height }) {
  const found = [];
  const area = (b) => (b.right - b.left) * (b.bottom - b.top);
  const middle = (b) => ({ x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top });
  const centre = ({ cols, rows }) => ({ x: cols[0], y: rows[0], w: cols.at(-1) - cols[0], h: rows.at(-1) - rows[0] });
  const big = inks.map((ink) => blobs(ink, 200).filter((b) => area(b) > width * height * LEAST && b.right - b.left > width * 0.12).sort((a, b) => area(b) - area(a)));
  const add = (box, grids) => {
    const grid = grids.filter(Boolean).sort((a, b) => b.cells.length - a.cells.length)[0];
    if (grid && grid.cells.length > 2 && !found.some((one) => isIn(centre(grid), one) || isIn(centre(one), grid))) found.push(grid);
  };
  const own = (blob, ink) => { const data = new Uint8Array(ink.data.length); for (const k of blob.pixels) data[k] = 1; return ruledGrid({ ...ink, data }, blob); };
  for (const box of big[1]) add(box, [own(box, inks[1]), ...big[0].filter((b) => Math.abs(area(b) / area(box) - 1) < 0.1 && isIn(middle(b), { cols: [box.left, box.right], rows: [box.top, box.bottom] })).map((b) => own(b, inks[0]))]);
  for (const box of big[1]) if (!found.some((grid) => isIn(middle(box), grid))) add(box, inks.map((ink) => ruledGrid(linesOnly(ink, box), box)));
  return found;
}
const SHARP = 1.6; // 72dpi 의 몇 배로 그려서 선을 볼지
/** 글자가 든 PDF 쪽의 표 선: 쪽을 그린 뒤 글자를 지우고 남은 선에서 찾음. 자리는 쪽의 단위로 */
export async function ruledIn(page, rotation, lines) {
  const { OPS } = await pdfJs();
  const { fnArray } = await page.getOperatorList();
  if (fnArray.filter((op) => op === OPS.constructPath || op === OPS.rectangle).length < 4) return []; // 선이 없는 쪽
  const view = page.getViewport({ scale: SHARP, rotation });
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(view.width), height: Math.ceil(view.height) });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: view }).promise;
  for (const { y, runs } of lines) {
    for (const { x, w, size } of runs) { // 둘레의 바탕색으로 덮음
      const [left, top, wide, high] = [x, y - size * 0.8, w, size].map((v) => v * SHARP);
      const [r, g, b] = ctx.getImageData(Math.max(0, Math.round(left) - 1), Math.max(0, Math.round(top + high / 2)), 1, 1).data;
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(left, top, wide, high);
    }
  }
  const gray = toGray(ctx.getImageData(0, 0, canvas.width, canvas.height));
  const small = (v) => v / SHARP;
  return gridsIn([inkOf(gray, 24), faintInk(gray, 24)], canvas).map(({ rows, cols, cells }) => ({ rows: rows.map(small), cols: cols.map(small), cells: cells.map((cell) => ({ ...cell, x: small(cell.x), y: small(cell.y), w: small(cell.w), h: small(cell.h) })) }));
}
/** 합친 칸의 글을 덮는 자리마다 → [줄마다 [글, …], 옆으로 합쳐져 되풀이된 자리] */
function spread(table) {
  const grid = table.map((row) => row.map(() => ''));
  const side = table.map((row) => row.map(() => false));
  const width = table[0].length;
  table.forEach((row, r) => row.forEach(({ text, box, rowSpan, colSpan }, c) => {
    if (!box || (rowSpan > 2 && /^[가-힣]$/.test(text))) return; // 합친 칸에 덮인 자리, 세로로 쓴 '공급자'에서 한 자만 읽힌 것
    for (let i = 0; i < rowSpan; i += 1) for (let k = 0; k < (colSpan >= width ? 1 : colSpan); k += 1) { grid[r + i][c + k] = text; side[r + i][c + k] = k > 0; }
  }));
  return [grid, side];
}
