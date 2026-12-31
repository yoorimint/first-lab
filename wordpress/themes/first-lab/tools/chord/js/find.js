// 편 악보 그림에서 코드만 찾기: 글자를 한 번 읽어 코드가 있는 줄을 알아내고, 그 줄을 다시 잘게 잘라 읽음
import { inkOf, toGray } from '../../photo/js/image.js';
import { findText, readText } from '../../photo/js/ocr.js';
import { readChords } from './letters.js';

const WIDE = 1920; // 이보다 작게 줄이면 한 글자 코드를 놓침
const LEAST = 2; // 한 줄에 코드가 이만큼은 있어야 코드 줄
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const pixels = (canvas) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);

/** → [{ text, sure, x, y, w, h }] 위에서 아래로, 왼쪽에서 오른쪽으로. box 는 글자에 꼭 맞음 */
export async function findChords(canvas, progress = () => {}) {
  const ink = inkOf(toGray(pixels(canvas)), Math.round(canvas.width / 70));
  const boxes = await findText(canvas, WIDE);
  progress(0.25);
  const first = (await readText(canvas, boxes, (r) => progress(0.25 + r * 0.35))).flatMap((p) => readChords(p).map((c) => ({ ...c, y: p.y, h: p.h })));
  const rows = rowsOf(first);
  const parts = rows.flatMap((row) => piecesIn(ink, row));
  progress(0.65);
  const again = await readText(canvas, parts.map(roomy), (r) => progress(0.65 + r * 0.35));
  return again.flatMap((p, i) => readChords({ ...p, ...parts[i] }).map((c) => ({ ...c, row: parts[i].row })));
}

/** 읽을 때는 둘레를 조금 넉넉히 */
const roomy = ({ x, y, w, h, tall }) => { const m = tall * 0.28; return { x: x - m, y: y - m, w: w + m * 2, h: h + m * 2 }; };

/** 코드가 나란한 줄들 → [{ at: x → 가운데 높이, tall }]. 사진이 조금 기울어도 따라감 */
function rowsOf(chords) {
  const tall = middle(chords.map((c) => c.h)) || 0;
  const rows = [];
  for (const c of [...chords].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const mid = c.y + c.h / 2;
    const row = rows.find((r) => Math.abs(r.mid - mid) < tall * 0.6);
    if (row) { row.list.push(c); row.mid = row.list.reduce((s, o) => s + o.y + o.h / 2, 0) / row.list.length; } else rows.push({ mid, list: [c] });
  }
  return rows.filter((r) => r.list.length >= LEAST || r.list[0].text.length > 1).map((r, row) => ({ ...r, tall, row }));
}

/** 줄의 띠 안에서 잉크를 빈 자리마다 끊음 → 글자에 꼭 맞는 네모들 */
function piecesIn({ data, width, height }, { mid, tall, row }) {
  const [top, bottom] = [Math.max(0, Math.round(mid - tall * 0.62)), Math.min(height - 1, Math.round(mid + tall * 0.62))];
  const has = (x) => { for (let y = top; y <= bottom; y++) if (data[y * width + x]) return true; return false; };
  const gap = tall * 0.3;
  const found = [];
  for (let x = 0, start = -1, last = -1; x <= width; x++) {
    if (x < width && has(x)) { if (start < 0) start = x; last = x; } else if (start >= 0 && (x - last > gap || x === width)) {
      found.push({ left: start, right: last });
      start = -1;
    }
  }
  return found.map(({ left, right }) => {
    let [t, b] = [bottom, top];
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) if (data[y * width + x]) { t = Math.min(t, y); b = Math.max(b, y); }
    return { x: left, y: t, w: right - left + 1, h: b - t + 1, tall, row };
  }).filter((p) => p.h > tall * 0.3);
}
