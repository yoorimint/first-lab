// 사진 한 장 → 편 그림과 표. 순서: 귀퉁이 찾기 → 펴기 → 선 찾기 → 글자 읽기 → 칸에 넣기
import { fillGrid, hasInk, looseTable, ruledGrid, spaceOut, textLines } from './grid.js';
import { blobs, curlOf, faintInk, findCorners, flatSize, flatten, inkOf, linesOnly, mapping, mostlyDark, movePoint, toGray, uncurl } from './image.js';
import { findText, readText } from './ocr.js';

const LONGEST = 2200;
const SMALLEST = 16; // 글자 한 줄도 안 들어가는 크기
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);

/** 사진 파일 → 바로 선 그림 (너무 크면 줄임). turn: 시계 방향 90도씩, negative: 검은 바탕 흰 글씨를 뒤집음 */
export async function openPhoto(file, { turn = 0, negative = false } = {}) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error(/hei[cf]/i.test(file.type + file.name) ? '아이폰 전용 형식(HEIC) 사진이라 이 브라우저에서 못 열어요. 화면을 캡처해서 넣어 주세요' : '사진 파일(JPG, PNG)이 아니거나 깨졌어요'); }
  if (Math.min(bitmap.width, bitmap.height) < SMALLEST) throw new Error('사진이 너무 작아 글자가 안 보여요. 원본 크기의 사진을 골라 주세요');
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const [w, h] = [bitmap.width * scale, bitmap.height * scale];
  const canvas = turn % 2 ? canvasOf(h, w) : canvasOf(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  bitmap.close();
  if (negative) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'difference';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

export const isDark = (photo) => mostlyDark(toGray(pixels(photo)));

/** 표(없으면 종이)의 네 귀퉁이를 사진 크기로 */
export function guessCorners(photo) {
  const scale = Math.min(1, 1100 / Math.max(photo.width, photo.height));
  const small = canvasOf(photo.width * scale, photo.height * scale);
  small.getContext('2d').drawImage(photo, 0, 0, small.width, small.height);
  const { kind, corners } = findCorners(toGray(pixels(small)));
  return { kind, corners: corners.map((p) => ({ x: p.x / scale, y: p.y / scale })) };
}

const UPRIGHT = 0.8; // 바로 선 사진은 흐려도 0.92 넘게, 거꾸로 선 사진은 0.73 아래로 읽힘
/** 자신 있게 읽은 글자 수: 바로 선 사진일수록 큼 */
const readable = ({ lines, sure }) => lines.join('').length * (sure.reduce((a, b) => a + b, 0) / (sure.length || 1)) ** 2;
/** 옆으로 눕거나 거꾸로 찍힌 사진, 검은 바탕 화면은 바꿔서 다시 읽고 가장 잘 읽힌 쪽을 씀. attempt({ turn, negative }) → { photo, lines, sure, sideways, … } */
export async function bestWay(attempt) {
  let best = await attempt({});
  const retry = async (way) => { const next = await attempt(way); if (readable(next) > readable(best) * 1.2) best = next; };
  const negative = isDark(best.photo);
  if (negative) await retry({ negative });
  const average = best.sure.reduce((a, b) => a + b, 0) / (best.sure.length || 1);
  if (best.sideways || average < 0.6 || best.lines.length < 3) for (const turn of [1, 3, 2]) await retry({ turn, negative });
  else if (average < UPRIGHT) await retry({ turn: 2, negative });
  return best;
}
/** 글자가 옆으로 누웠는지: 글줄 자리가 거의 세로로 김 */
export const isSideways = (boxes) => boxes.length > 3 && boxes.filter((b) => b.h > b.w * 1.6).length > boxes.length / 2;

/** 귀퉁이를 네모로 펴되, 표 밖의 제목·비고도 남게 사진 끝까지 폄('all' 이면 한 장 모두). inside = 편 그림에서 표 자리 */
export function straighten(photo, corners, wholePhoto) {
  const size = flatSize(corners);
  const target = [{ x: 0, y: 0 }, { x: size.width, y: 0 }, { x: size.width, y: size.height }, { x: 0, y: size.height }];
  const go = mapping(corners, target);
  let [left, top, right, bottom] = [0, 0, size.width, size.height];
  if (wholePhoto) {
    const edge = [{ x: 0, y: 0 }, { x: photo.width, y: 0 }, { x: photo.width, y: photo.height }, { x: 0, y: photo.height }].map((p) => movePoint(go, p));
    const room = wholePhoto === 'all' ? { x: size.width * 2, y: size.height * 6 } : { x: size.width * 0.08, y: Math.min(size.height * 0.5, size.width * 0.35) }; // 위아래는 제목·합계가 있을 만큼
    [left, right] = [Math.max(-room.x, Math.min(...edge.map((p) => p.x))), Math.min(size.width + room.x, Math.max(...edge.map((p) => p.x)))];
    [top, bottom] = [Math.max(-room.y, Math.min(...edge.map((p) => p.y))), Math.min(size.height + room.y, Math.max(...edge.map((p) => p.y)))];
  }
  const k = Math.min(2, LONGEST / Math.max(right - left, bottom - top), Math.max(1, 1500 / (right - left)));
  const [w, h] = [Math.round((right - left) * k), Math.round((bottom - top) * k)];
  const placed = target.map((p) => ({ x: (p.x - left) * k, y: (p.y - top) * k }));
  const canvas = canvasOf(w, h);
  let flat = flatten(pixels(photo), mapping(placed, corners), w, h);
  const margin = Math.round((placed[2].y - placed[0].y) * 0.08); // 가운데가 불룩한 종이는 테두리가 귀퉁이보다 바깥에 있음
  const inside = { left: Math.max(0, Math.round(placed[0].x) - 8), top: Math.max(0, Math.round(placed[0].y) - margin), right: Math.min(w - 1, Math.round(placed[2].x) + 8), bottom: Math.min(h - 1, Math.round(placed[2].y) + margin) };
  const curl = wholePhoto && curlOf(faintInk(toGray(flat), 24), inside);
  if (curl) flat = uncurl(flat, curl);
  canvas.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(flat.data, w, h), 0, 0);
  return { canvas, inside };
}

/** kind: findCorners 의 것, 또는 'picked' 손으로 고른 자리 → { canvas 편 그림, table: [[{text, sure, box}]], before·after: 표 위아래의 글줄, lines: 모든 글줄, sure: 글줄마다 자신 있는 정도, sideways: 옆으로 누운 사진 } */
export async function scan(photo, corners, kind, progress = () => {}) {
  const { canvas, inside } = straighten(photo, corners, kind === 'table' || kind === 'picked');
  const gray = toGray(pixels(canvas));
  const ink = inkOf(gray, 24);
  const lines = [ink, faintInk(gray, 24)]; // 옅은 선은 한쪽에서만 잡힘
  const gridIn = (box) => lines.map((l) => ruledGrid(linesOnly(l, box), box)).filter(Boolean).sort((p, q) => q.cells.length - p.cells.length)[0];
  let grid = gridIn(inside);
  if (!grid && kind !== 'table' && kind !== 'picked') { // 종이는 폈는데 표가 그 안에 따로 있을 때
    const box = blobs(ink, 200).filter((b) => (b.right - b.left) * (b.bottom - b.top) > canvas.width * canvas.height * 0.06).sort((p, q) => q.count - p.count)[0];
    if (box) grid = gridIn(box);
  }
  progress(0.1);
  const wanted = (b) => kind !== 'picked' || (b.x + b.w / 2 > inside.left && b.x + b.w / 2 < inside.right && b.y + b.h / 2 > inside.top && b.y + b.h / 2 < inside.bottom); // 손으로 고른 자리는 그 안만
  const boxes = (await findText(canvas)).filter(wanted);
  progress(0.3);
  const pieces = (await readText(canvas, boxes, (r) => progress(0.3 + r * 0.6))).filter((p) => p.text.trim() && p.sure > 0.35).map((p) => spaceOut(p, ink));
  const allLines = textLines(pieces);
  const common = { canvas, lines: allLines, sure: pieces.map((p) => p.sure), sideways: isSideways(boxes) };
  if (!pieces.length) return { ...common, table: [], before: [], after: [] };
  const inGrid = (p) => grid.cells.some((c) => p.x + p.w / 2 > c.x && p.x + p.w / 2 < c.x + c.w && p.y + p.h / 2 > c.y && p.y + p.h / 2 < c.y + c.h);
  if (!grid || pieces.filter(inGrid).length < pieces.length * 0.4) return { ...common, ruled: false, ...looseTable(pieces) }; // 글자가 거의 밖에 있으면 표 선이 아니라 구겨진 자국·무늬
  let filled = fillGrid(grid, pieces);
  const missed = filled.table.flat().filter((c) => c.box && !c.text && hasInk(ink, c.box)); // 숫자 한 자처럼 작은 글을 놓친 칸
  if (missed.length) {
    const again = await readText(canvas, missed.map((c) => inkBox(ink, c.box)));
    filled = fillGrid(grid, [...pieces, ...again.filter((p) => p.text.trim() && p.sure > 0.3).map((p) => spaceOut(p, ink))]);
  }
  progress(1);
  return { ...common, ruled: true, ...filled };
}

/** 칸 안에서 잉크가 있는 곳만 (여백 조금) */
function inkBox({ data, width }, { x, y, w, h }) {
  const pad = 7;
  let [left, top, right, bottom] = [x + w, y + h, x, y];
  for (let j = Math.round(y + pad); j < y + h - pad; j++) for (let i = Math.round(x + pad); i < x + w - pad; i++) if (data[j * width + i]) { left = Math.min(left, i); right = Math.max(right, i); top = Math.min(top, j); bottom = Math.max(bottom, j); }
  const more = Math.max(4, (bottom - top) * 0.25);
  const box = { x: Math.max(x + 3, left - more), y: Math.max(y + 3, top - more) };
  return { ...box, w: Math.min(x + w - 3, right + more) - box.x, h: Math.min(y + h - 3, bottom + more) - box.y };
}
