// 편 악보 그림에서 코드만 찾기: 글자를 한 번 읽어 코드가 있는 줄을 알아내고, 그 줄을 다시 잘게 잘라 읽음
import { inkOf, toGray } from '../../photo/js/image.js';
import { findText, readText } from '../../photo/js/ocr.js';
import { readChords } from './letters.js';
import { patchPen, signAt } from './sign.js';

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
  const parts = apart(rows.flatMap((row) => piecesIn(ink, row)));
  progress(0.65);
  const again = await readText(canvas, parts.map(roomy), (r) => progress(0.65 + r * 0.35));
  const read = again.map((p, i) => ({ ...parts[i], word: p.text, chords: readChords({ ...p, ...parts[i] }) }));
  const good = read.filter((p) => p.chords.some((c) => c.sure > SURE));
  const tall = middle(good.map((p) => p.h));
  const pen = patchPen();
  return read.filter((p) => p.h > tall * 0.62 && isChordRow(read.filter((o) => o.row === p.row))).flatMap((p) => p.chords)
    .map((c) => signed(c, canvas, ink, pen, tall)).filter((c) => c.sure > LEAST_SURE || c.text.length > 2);
}
const SURE = 0.8;
const LEAST_SURE = 0.2; // 글자 하나를 이보다 자신 없게 읽었으면 박자표나 마디 번호
/** 코드가 나란한 줄인지: 영어 가사나 제목 줄은 코드로 안 읽히는 글자가 더 많음 */
function isChordRow(row) {
  const size = (list) => list.reduce((sum, p) => sum + p.word.replace(/\s/g, '').length, 0);
  return row.some((p) => p.chords.some((c) => c.sure > 0.5)) && size(row.filter((p) => p.chords.length)) >= size(row) * 0.4;
}
/** 줄이 가까워 두 번 잡힌 토막은 하나만 */
const apart = (parts) => parts.filter((p, i) => !parts.some((o, k) => k < i && o.row !== p.row && Math.min(o.x + o.w, p.x + p.w) > Math.max(o.x, p.x) && Math.min(o.y + o.h, p.y + p.h) - Math.max(o.y, p.y) > Math.min(o.h, p.h) * 0.5));

const LOOKS = { b: ['6'], '#': ['4', '+'] };
const SLIPS = [-0.18, 0, 0.18]; // 낮은음 글자의 자리는 어림이라 조금씩 옮겨 봄
/** 뿌리와 낮은음 옆의 올림표·내림표를 다시 봄 */
function signed({ root, tail, bass, bassAt, ...c }, canvas, ink, pen, tall) {
  const mid = middleAt(ink, c.x, c, tall);
  const see = (name, x, slips) => { const { sign, sure } = signAt(pen, canvas, { x, mid: x === c.x ? mid : middleAt(ink, x, c, tall), tall }, name.slice(1), slips); return { name: name[0] + sign, sure }; };
  const first = see(root, c.x, [0]);
  const isTwice = root.length === 1 && first.name.length === 2 && LOOKS[first.name[1]].includes(tail[0]); // 'Bb' 를 'B6' 으로 읽고 ♭ 도 봄
  const low = bass && see(bass, bassAt, SLIPS);
  return { x: c.x, y: c.y, w: c.w, h: c.h, mid, tall, text: first.name + (isTwice ? tail.slice(1) : tail) + (low ? `/${low.name}` : ''), sure: Math.min(c.sure, first.sure, low?.sure ?? 1) };
}

/** 못 찾은 코드를 손으로 넣을 때: 누른 자리(x, y)의 글자를 읽어 봄 → 코드 하나. 글자가 없으면 그 자리에 빈 것(text: '') */
export async function readAt(canvas, x, y, tall) {
  const m = Math.round(tall * 5);
  const [left, top] = [Math.max(0, Math.round(x - m)), Math.max(0, Math.round(y - m))];
  const part = Object.assign(document.createElement('canvas'), { width: Math.min(canvas.width - left, m * 2), height: Math.min(canvas.height - top, m * 2) });
  part.getContext('2d', { willReadFrequently: true }).drawImage(canvas, -left, -top);
  const ink = inkOf(toGray(pixels(part)), Math.round(tall * 1.4));
  const near = piecesIn(ink, { mid: y - top, tall: tall * 1.25, row: 0 }).filter((p) => p.h < tall * 1.9 && p.h > tall * 0.5 && p.w < tall * 9 && x - left > p.x - tall && x - left < p.x + p.w + tall)
    .sort((a, b) => Math.abs(a.x + a.w / 2 - x + left) - Math.abs(b.x + b.w / 2 - x + left))[0];
  if (!near) return { x: x - tall * 0.3, y: y - tall / 2, w: tall * 0.6, h: tall, mid: y, tall, text: '', sure: 0 };
  const [read] = await readText(part, [roomy({ ...near, tall })]);
  const [found] = readChords({ ...read, ...near }).map((c) => signed(c, part, ink, patchPen(), tall));
  const mid = middleAt(ink, near.x, near, tall);
  return { sure: 0, text: '', ...found, raw: read.text, x: near.x + left, y: near.y + top, w: near.w, h: near.h, mid: mid + top, tall };
}

/** 글자 하나의 가운데 높이 */
function middleAt({ data, width }, x, { y, h }, tall) {
  let [top, bottom] = [y + h, y];
  for (let j = Math.round(y); j < y + h; j++) for (let i = Math.max(0, Math.round(x)); i < x + tall * 0.45 && i < width; i++) if (data[j * width + i]) { top = Math.min(top, j); bottom = Math.max(bottom, j); }
  return top > bottom ? y + h / 2 : (top + bottom) / 2;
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
  return rows.filter((r) => r.list.length >= LEAST || r.list[0].read.length > 1).map((r, row) => ({ ...r, tall, row }));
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
