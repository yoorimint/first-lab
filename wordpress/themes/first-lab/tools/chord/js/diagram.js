// 운지 그림: 기타·우쿨렐레는 줄과 플랫, 피아노는 두 옥타브 건반
import { FAMILY } from '../../chat/js/paper.js';
import { PLAYERS, pianoOf, shapeOf } from './shapes.js';
import { parse } from './theory.js';

const INK = '#17191e';
const RED = '#c8102e';
export const SIZE = { width: 150, height: 190 };
const FRETS = 4;
const HEAD = 250; // 운지표 종이의 제목과 보는 법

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
  const says = shape.isNear ? '비슷한 모양' : shape.noBass && player === 'guitar' ? `낮은음 ${chord.bass.letter}${['b', '', '#'][chord.bass.sharp + 1]} 따로` : '';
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

/** 그림 보는 법 (줄 악기) */
const THICK = { guitar: '맨 왼쪽이 가장 굵은 6번 줄', ukulele: '맨 왼쪽이 4번 줄' };
export const howTo = (player, capo) => (player === 'piano' ? '빨간 건반을 함께 누릅니다. 빗금 코드는 맨 왼쪽 빨간 건반이 낮은음입니다.' : `${THICK[player]}입니다. ${capo ? `카포(${capo}칸) 바로 다음 칸이` : '맨 위 칸이'} 1칸이고, 동그라미 안 숫자는 손가락(1 검지, 2 중지, 3 약지, 4 새끼)입니다. ×는 안 치는 줄, ○는 안 누르고 치는 줄, 긴 막대는 한 손가락으로 함께 누릅니다.`);

/** 코드 이름들을 종이 한 장(여러 장)에. 몇 개 안 되면 크게 */
export function shapeSheets(names, player, { width, height, capo }) {
  const cols = names.length <= 12 ? 4 : names.length <= 25 ? 5 : 6;
  const k = (width - 80) / (cols * SIZE.width);
  const rows = Math.floor((height - HEAD - 40) / (SIZE.height * k));
  const out = [];
  for (let from = 0; from < names.length; from += cols * rows) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = INK;
    pen.font = `700 34px ${FAMILY}`;
    pen.fillText(`쓰인 코드 (${PLAYERS[player]}${capo && player !== 'piano' ? `, 카포 ${capo}칸` : ''})`, 50, 84);
    pen.font = `400 26px ${FAMILY}`;
    let [text, y] = ['', 126];
    for (const word of howTo(player, capo).split(' ')) { const next = text ? `${text} ${word}` : word; if (pen.measureText(next).width > width - 100) { pen.fillText(text, 50, y); y += 38; text = word; } else text = next; }
    pen.fillText(text, 50, y);
    pen.setTransform(k, 0, 0, k, 40, HEAD);
    names.slice(from, from + cols * rows).forEach((name, i) => drawShape(pen, name, player, (i % cols) * SIZE.width, Math.floor(i / cols) * SIZE.height));
    out.push(canvas);
  }
  return out;
}
