// 운지 그림: 기타·우쿨렐레는 줄과 플랫, 피아노는 두 옥타브 건반
import { FAMILY } from '../../chat/js/paper.js';
import { PLAYERS, pianoOf, shapeOf } from './shapes.js';
import { parse } from './theory.js';

const INK = '#17191e';
const RED = '#c8102e';
export const SIZE = { width: 150, height: 190 };
const FRETS = 4;

/** 그림 하나를 (x, y) 에 그림. 폭 150 · 높이 190 */
export function drawShape(pen, name, player, x = 0, y = 0) {
  const chord = parse(name);
  pen.save();
  pen.translate(x, y);
  pen.fillStyle = INK;
  pen.strokeStyle = INK;
  pen.textAlign = 'center';
  pen.font = `700 ${name.length > 8 ? 17 : 22}px ${FAMILY}`;
  pen.fillText(name, SIZE.width / 2, 24);
  if (player === 'piano') keys(pen, pianoOf(chord)); else strings(pen, chord, player);
  pen.restore();
}
function strings(pen, chord, player) {
  const shape = shapeOf(chord, player);
  if (!shape) { pen.font = `14px ${FAMILY}`; pen.fillText('운지 자료가 없어요', SIZE.width / 2, 100); return; }
  const n = shape.frets.length;
  const [left, top, gap, high] = [SIZE.width / 2 - ((n - 1) * (n > 4 ? 18 : 22)) / 2, 56, n > 4 ? 18 : 22, 28];
  const across = left + (n - 1) * gap;
  pen.lineWidth = 1.2;
  for (let i = 0; i < n; i += 1) line(pen, left + i * gap, top, left + i * gap, top + FRETS * high);
  for (let f = 0; f <= FRETS; f += 1) { pen.lineWidth = f === 0 && shape.base === 1 ? 5 : 1.2; line(pen, left, top + f * high, across, top + f * high); }
  pen.font = `600 14px ${FAMILY}`;
  if (shape.base > 1) { pen.textAlign = 'right'; pen.fillText(`${shape.base}`, left - 9, top + high * 0.68); pen.textAlign = 'center'; }
  const dot = (f) => top + (f - 0.5) * high;
  if (shape.bar) { const held = shape.frets.map((f, i) => (f >= shape.bar ? i : -1)).filter((i) => i >= 0); pen.lineWidth = 15; pen.lineCap = 'round'; line(pen, left + held[0] * gap, dot(shape.bar), left + held.at(-1) * gap, dot(shape.bar)); }
  shape.frets.forEach((f, i) => {
    const at = left + i * gap;
    pen.fillStyle = INK;
    if (f <= 0) { pen.fillText(f < 0 ? '×' : '○', at, top - 9); return; }
    pen.beginPath();
    pen.arc(at, dot(f), 8.5, 0, Math.PI * 2);
    pen.fill();
    if (shape.fingers[i]) { pen.fillStyle = '#fff'; pen.font = `700 12px ${FAMILY}`; pen.fillText(shape.fingers[i], at, dot(f) + 4.3); pen.font = `600 14px ${FAMILY}`; }
  });
  const says = shape.isNear ? '비슷한 모양' : shape.noBass ? `낮은음 ${chord.bass.letter}${['b', '', '#'][chord.bass.sharp + 1]} 따로` : '';
  if (says) { pen.fillStyle = '#5b606b'; pen.font = `12.5px ${FAMILY}`; pen.fillText(says, SIZE.width / 2, top + FRETS * high + 17); }
}
const line = (pen, a, b, c, d) => { pen.beginPath(); pen.moveTo(a, b); pen.lineTo(c, d); pen.stroke(); };

const WHITE = [0, 2, 4, 5, 7, 9, 11];
function keys(pen, held) {
  const [wide, left, top, tall] = [10, 5, 62, 74];
  pen.lineWidth = 1;
  const isOn = (n) => held.includes(n);
  for (let i = 0; i < 14; i += 1) { const n = WHITE[i % 7] + (i >= 7 ? 12 : 0); pen.fillStyle = isOn(n) ? RED : '#fff'; pen.fillRect(left + i * wide, top, wide, tall); pen.strokeRect(left + i * wide, top, wide, tall); }
  for (let i = 0; i < 14; i += 1) { const n = WHITE[i % 7] + (i >= 7 ? 12 : 0) + 1; if (WHITE.includes(n % 12)) continue; pen.fillStyle = isOn(n) ? RED : INK; pen.fillRect(left + (i + 1) * wide - 3, top, 6, tall * 0.62); if (isOn(n)) pen.strokeRect(left + (i + 1) * wide - 3, top, 6, tall * 0.62); }
}

/** 코드 이름들을 종이 한 장(여러 장)에 */
export function shapeSheets(names, player, { width, height }) {
  const cols = 6;
  const k = (width - 80) / (cols * SIZE.width);
  const rows = Math.floor((height - 160) / (SIZE.height * k));
  const out = [];
  for (let from = 0; from < names.length; from += cols * rows) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = INK;
    pen.font = `700 34px ${FAMILY}`;
    pen.fillText(`쓰인 코드 (${PLAYERS[player]})`, 50, 84);
    pen.setTransform(k, 0, 0, k, 40, 120);
    names.slice(from, from + cols * rows).forEach((name, i) => drawShape(pen, name, player, (i % cols) * SIZE.width, Math.floor(i / cols) * SIZE.height));
    out.push(canvas);
  }
  return out;
}
