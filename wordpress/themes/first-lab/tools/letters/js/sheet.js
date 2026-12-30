// 원고지 → 종이. A4 한 쪽에 200자 원고지 두 장. 그리기는 chat/js/paper.js
import { PAGE } from '../../chat/js/layout.js';
import { COLS, ROWS } from './grid.js';

const RED = '#c98a7a';
const CELL = 24;
const GAP = 8; // 줄 사이 (고쳐 쓰는 자리)
const LEFT = (PAGE.width - COLS * CELL) / 2;
const TALL = ROWS * (CELL + GAP) + GAP;
const TOPS = [58, 58 + TALL + 46];
const rect = (x, y, w, h, fill = RED) => ({ op: 'rect', x, y, w, h, fill });

function grid(rows, top, no, measure) {
  const ops = [rect(LEFT, top, COLS * CELL, 1.4), rect(LEFT, top + TALL, COLS * CELL + 1.4, 1.4), rect(LEFT, top, 1.4, TALL), rect(LEFT + COLS * CELL, top, 1.4, TALL)];
  rows.forEach((row, r) => {
    const y = top + GAP + r * (CELL + GAP);
    ops.push(rect(LEFT, y, COLS * CELL, 0.6), rect(LEFT, y + CELL, COLS * CELL, 0.6));
    for (let c = 1; c < COLS; c += 1) ops.push(rect(LEFT + c * CELL, y, 0.6, CELL));
    row.forEach((text, c) => {
      if (!text) return;
      const size = [...text].length > 1 ? 12.5 : 15.5;
      const width = measure(text, size, false);
      const x = LEFT + c * CELL;
      // 온점·반점은 칸의 왼쪽 아래, 닫는 따옴표는 왼쪽 위, 여는 따옴표는 오른쪽 위에 적음
      const at = /^[.,”’]/.test(text) ? x + 4 : /^[“‘]$/.test(text) ? x + CELL - width - 4 : x + (CELL - width) / 2;
      ops.push({ op: 'text', text, x: at, y: y + CELL * 0.74, size, bold: false, color: '#17191e', width });
    });
  });
  const label = `No. ${no}`;
  ops.push({ op: 'text', text: label, x: LEFT, y: top - 7, size: 9.5, bold: false, color: RED, width: measure(label, 9.5, false) });
  const kind = '20 × 10';
  const width = measure(kind, 9.5, false);
  ops.push({ op: 'text', text: kind, x: LEFT + COLS * CELL - width, y: top + TALL + 14, size: 9.5, bold: false, color: RED, width });
  return ops;
}
/** sheets: gridOf 의 결과 → 쪽마다 그릴 것 */
export const paperOf = (sheets, measure) => Array.from({ length: Math.ceil(sheets.length / 2) }, (_, p) => sheets.slice(p * 2, p * 2 + 2).flatMap((rows, i) => grid(rows, TOPS[i], p * 2 + i + 1, measure)));
