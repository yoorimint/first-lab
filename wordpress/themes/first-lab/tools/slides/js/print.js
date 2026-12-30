// 나눠 줄 인쇄물: A4 한 쪽에 장 둘과 그 아래 할 말. 할 말이 길면 한 쪽에 하나씩
import { PAGE } from '../../chat/js/layout.js';
import { tall } from './layout.js';
import { flatten } from './flat.js';
import { TALL, WIDE } from './theme.js';

export const SHEET = PAGE;
const EDGE = 40;
const [W, H] = [PAGE.width - EDGE * 2, ((PAGE.width - EDGE * 2) * TALL) / WIDE];
const SIZE = 11;
const GAP = 1.4;

/** 그린 장을 줄여 종이의 y 자리에 */
const shrink = (ops, y) => ops.map((o) => {
  const k = W / WIDE;
  const out = { ...o, x: EDGE + o.x * k, y: y + o.y * k };
  for (const key of ['w', 'h', 'r', 'size', 'width', 'thick']) if (o[key]) out[key] = o[key] * k;
  if (o.points) out.points = o.points.map(([px, py]) => [EDGE + px * k, y + py * k]);
  return out;
});
const parasOf = (note) => note.split('\n').filter((l) => l.trim()).map((text) => ({ runs: [{ text, bold: false }] }));
/** slides: [{ ops(flatten 한 것), note }] → 쪽들 */
export function handout(slides, measure) {
  const room = PAGE.height / 2 - EDGE - H; // 둘씩 놓을 때 할 말 자리
  const two = slides.every((s) => tall(parasOf(s.note), W, SIZE, GAP, measure) <= room);
  const pages = [];
  slides.forEach((s, i) => {
    const y = two && i % 2 ? PAGE.height / 2 + EDGE / 2 : EDGE * 0.75;
    if (!two || !(i % 2)) pages.push([{ op: 'rect', x: 0, y: 0, w: PAGE.width, h: PAGE.height, fill: '#ffffff' }]);
    const paras = parasOf(s.note);
    const h = (two ? PAGE.height / 2 : PAGE.height) - EDGE - H;
    let size = SIZE;
    while (size > 6 && tall(paras, W, size, GAP, measure) > h) size -= 0.5;
    const line = [[0, 0, W, 0.7], [0, H, W, 0.7], [0, 0, 0.7, H], [W - 0.7, 0, 0.7, H]].map(([x, dy, w, lh]) => ({ op: 'rect', x: EDGE + x, y: y + dy, w, h: lh, fill: '#9aa1ad' }));
    const note = paras.length ? flatten([{ op: 'text', x: EDGE, y: y + H + 8, w: W, h, size, gap: GAP, align: 'left', valign: 'top', color: '#17191e', paras }], measure) : [];
    pages.at(-1).push(...shrink(s.ops, y), ...line, ...note);
  });
  return pages;
}
