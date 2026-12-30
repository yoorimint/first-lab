// 사진 속 글줄 읽기. 긴 캡처는 나눠서 읽어야 작은 글씨도 보임
import { findText, readText } from '../../photo/js/ocr.js';
import { canvasOf } from './pages.js';

const LOOK = 1600; // 한 번에 보는 크기
const OVER = 0.12; // 이웃한 조각과 겹치는 만큼

/** 세로(또는 가로)로 긴 사진을 나누는 자리 [{ x, y, w, h, from, to }]. from~to 안에 가운데가 있는 글줄만 그 조각의 것 */
export function slices(width, height) {
  const long = height >= width;
  const [short, total] = long ? [width, height] : [height, width];
  const piece = Math.max(short * 1.6, Math.min(LOOK, total));
  const n = Math.max(1, Math.ceil((total - piece * OVER) / (piece * (1 - OVER))));
  const step = n > 1 ? (total - piece) / (n - 1) : 0;
  return Array.from({ length: n }, (_, i) => {
    const start = i * step;
    const size = Math.min(piece, total);
    const from = i ? start + (piece - step) / 2 : -1;
    const to = i < n - 1 ? start + step + (piece - step) / 2 : total + 1;
    return long ? { x: 0, y: start, w: width, h: size, from, to, long } : { x: start, y: 0, w: size, h: height, from, to, long };
  });
}

export async function readWords(base, progress = () => {}) {
  const parts = slices(base.width, base.height);
  const boxes = [];
  for (const [i, s] of parts.entries()) {
    const piece = parts.length > 1 ? canvasOf(s.w, s.h) : base;
    if (piece !== base) piece.getContext('2d').drawImage(base, -s.x, -s.y);
    for (const b of await findText(piece, LOOK)) {
      const at = { ...b, x: b.x + s.x, y: b.y + s.y };
      const middle = s.long ? at.y + at.h / 2 : at.x + at.w / 2;
      if (middle >= s.from && middle < s.to) boxes.push(at);
    }
    progress(((i + 1) / parts.length) * 0.4);
  }
  if (!boxes.length) return [];
  return (await readText(base, boxes, (r) => progress(0.4 + r * 0.6))).filter((p) => p.text.trim());
}
