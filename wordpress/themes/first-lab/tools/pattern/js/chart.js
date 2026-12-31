// 인쇄할 도안: 표지(완성 모습·색 목록)와 나눈 모눈. drawPage 가 그릴 네모·선·글자의 자리만 셈. 화면 없음 (검사: tests/test_pattern_tool.mjs)
import { inkOn } from './color.js';
import { EMPTY } from './grid.js';
import { aspectOf, BOARD, CRAFTS, shopOf, SIGNS, sizeText, unitPlan } from './plan.js';

const INK = '#16181d';
const SOFT = '#5b606b';
const MM = 72 / 25.4;
const EDGE = 28;
const SIDE = 20; // 줄 번호 자리
const HEAD = 44; // 쪽 머리
export const A4 = { width: 595, height: 842 };
/** 칸 크기 (칸 너비 pt). one: 모두 한 장에. 이 밖에 real: 비즈의 실물 크기 */
export const CELLS = { normal: '보통 (칸 4mm)', big: '큰 글씨 (칸 8mm)', one: '한 장에 다 넣기' };
const WIDE = { normal: 4 * MM, big: 8 * MM };
export const canBeReal = ({ craft, gauge }) => craft === 'bead' && gauge.mm === 5;

const text = (x, y, words, size = 10, more = {}) => ({ op: 'text', x, y, text: words, size, color: INK, ...more });
const centered = (measure, x, y, words, size, more = {}) => text(x - measure(words, size, more.bold) / 2, y, words, size, more);
const line = (points, thick = 0.5, color = '#7a7f8b') => ({ op: 'line', points, thick, color });
const box = (x, y, w, h, fill, more = {}) => ({ x, y, w, h, fill, ...more });

/** 글자마다 너비를 적음: PDF 의 안 보이는 글자층이 씀 */
const widen = (ops, measure) => ops.map((o) => (o.op === 'text' ? { ...o, width: measure(o.text, o.size, o.bold) } : o));

/** 색칠한 칸들. 옆으로 이어진 같은 색은 한 네모로 */
function fills(plan, hexAt, { x, y, w, h }, { c0, c1, r0, r1 }) {
  const out = [];
  for (let r = r0; r < r1; r += 1) for (let c = c0; c < c1;) {
    const one = plan.cells[r * plan.cols + c];
    let end = c + 1;
    while (end < c1 && plan.cells[r * plan.cols + end] === one) end += 1;
    if (one !== EMPTY) out.push(box(x + (c - c0) * w, y + (r - r0) * h, (end - c) * w + (end < c1 ? 0.4 : 0), h + (r + 1 < r1 ? 0.4 : 0), hexAt.get(one))); // 옆·아래로 조금 겹쳐야 사이에 흰 실금이 안 생김
    c = end;
  }
  return out;
}
/** 모눈 한 조각: 색·번호·선·줄 번호 */
function gridOf(plan, legend, spot, part, { measure, isMono, step, isReal }) {
  const { x, y, w, h } = spot;
  const { c0, c1, r0, r1 } = part;
  const [right, bottom] = [x + (c1 - c0) * w, y + (r1 - r0) * h];
  const isUp = CRAFTS[plan.craft].first === 'bottom';
  const isEnd = (at, all, from) => (isReal ? at - from : isUp ? all - at : at) % 10 === 0; // 판 밑에 깔 때는 판마다 새로 셈
  const byAt = new Map(legend.map((one) => [one.at, one]));
  const ops = isMono ? [] : fills(plan, new Map(legend.map(({ at, hex }) => [at, hex])), spot, part);
  const longest = Math.max(1, ...legend.map(({ no }) => no.length));
  const size = Math.min(h * 0.68, (w * 1.55) / longest);
  if (size >= 2.2) for (let r = r0; r < r1; r += 1) for (let c = c0; c < c1; c += 1) {
    const one = byAt.get(plan.cells[r * plan.cols + c]);
    if (one) ops.push(centered(measure, x + (c - c0 + 0.5) * w, y + (r - r0 + 0.5) * h + size * 0.35, one.no, size, { color: isMono ? INK : inkOn(one.hex) }));
  }
  const thick = Math.min(1.2, w / 10);
  for (const isBold of [false, true]) {
    for (let c = c0; c <= c1; c += 1) if ((isEnd(c, plan.cols, c0) || c === c0 || c === c1) === isBold) ops.push(line([[x + (c - c0) * w, y], [x + (c - c0) * w, bottom]], isBold ? thick : thick / 3, isBold ? '#30343d' : '#8b909c'));
    for (let r = r0; r <= r1; r += 1) if ((isEnd(r, plan.rows, r0) || r === r0 || r === r1) === isBold) ops.push(line([[x, y + (r - r0) * h], [right, y + (r - r0) * h]], isBold ? thick : thick / 3, isBold ? '#30343d' : '#8b909c'));
  }
  if (plan.craft === 'stitch') { // 천 가운데부터 놓으므로 가운데를 알림
    const red = '#c4281c';
    const tip = Math.max(4, w * 0.6);
    const [mx, my] = [plan.cols / 2, plan.rows / 2];
    if (mx >= c0 && mx <= c1) { const at = x + (mx - c0) * w; ops.push(line([[at, y], [at, bottom]], thick, red)); if (r0 === 0 && (mx > c0 || !c0)) ops.push(line([[at - tip / 2, y - tip - 12], [at + tip / 2, y - tip - 12], [at, y - 12], [at - tip / 2, y - tip - 12]], 1.2, red)); }
    if (my >= r0 && my <= r1) { const at = y + (my - r0) * h; ops.push(line([[x, at], [right, at]], thick, red)); if (c1 === plan.cols && (my > r0 || !r0)) ops.push(line([[right + 3 + tip, at - tip / 2], [right + 3 + tip, at + tip / 2], [right + 3, at], [right + 3 + tip, at - tip / 2]], 1.2, red)); }
  }
  const small = Math.max(5, Math.min(9, w * 0.75));
  const colNo = (c) => (isUp ? plan.cols - c : c + 1);
  const rowNo = (r) => (isUp ? plan.rows - r : r + 1);
  const isMarked = (n, isFirst) => n % (step === BOARD ? 10 : 5) === 0 || isFirst;
  const isRoomy = isUp && h >= 14; // 큰 글씨 뜨개 도안에는 단마다
  for (let c = c0; c < c1; c += 1) if (isMarked(colNo(c), c === c0)) ops.push(centered(measure, x + (c - c0 + 0.5) * w, y - 4, String(colNo(c)), small, { color: SOFT }));
  for (let r = r0; r < r1; r += 1) if (isRoomy || isMarked(rowNo(r), r === r0)) { const words = String(rowNo(r)); for (const at of isUp ? [x - 4 - measure(words, small), right + 4] : [x - 4 - measure(words, small)]) ops.push(text(at, y + (r - r0 + 0.5) * h + small * 0.35, words, small, { color: SOFT })); } // 뜨개는 오른쪽에서 시작하는 단이 있어 양쪽에
  return ops;
}
/** 색 목록 한 줄 */
function legendRow({ no, code, name, hex, n, more }, unit, { x, y, w }, measure) {
  const words = [`${n.toLocaleString()}${unit}`, more].filter(Boolean).join(' · ');
  const label = code === no || code === name ? name : `${code} ${name}`;
  return [box(x, y, 24, 13, hex, { stroke: '#8b909c' }), centered(measure, x + 12, y + 9.8, no, 8.5, { color: inkOn(hex), bold: true }), text(x + 31, y + 10.3, label, 9.5), text(x + w - measure(words, 9.5), y + 10.3, words, 9.5, { color: SOFT })];
}
const ROW = 18;
/** 색 목록을 여러 단으로 → { ops, bottom, rest: 못 들어간 것 } */
function legendBlock(list, unit, { x, y, w, h }, measure) {
  const lanes = Math.max(1, Math.floor((w + 20) / 230));
  const wide = (w - (lanes - 1) * 20) / lanes;
  const each = Math.max(1, Math.min(Math.floor(h / ROW), Math.ceil(list.length / lanes)));
  const shown = list.slice(0, each * lanes);
  return { ops: shown.flatMap((one, i) => legendRow(one, unit, { x: x + Math.floor(i / each) * (wide + 20), y: y + (i % each) * ROW, w: wide }, measure)), bottom: y + each * ROW, rest: list.slice(shown.length) };
}
const NOTE = 9.5;
export const factsOf = (plan, legend) => {
  const { unit } = CRAFTS[plan.craft];
  const n = legend.reduce((sum, one) => sum + one.n, 0);
  return [`가로 ${plan.cols} × 세로 ${plan.rows}칸`, sizeText(plan), `${legend.length}색`, `${n.toLocaleString()}${unit}`];
};

/** 종이 한 장에 들어가는 칸 수와 자리 */
function cut(plan, cells) {
  const k = aspectOf(plan);
  const isReal = cells === 'real';
  const fitOf = (paper) => ({ w: paper.width - EDGE * 2 - SIDE - ({ stitch: 12, knit: SIDE }[plan.craft] ?? 0), h: paper.height - EDGE * 2 - HEAD - (isReal ? 34 : 14) });
  const papers = [A4, { width: A4.height, height: A4.width }];
  const plans = papers.map((page) => {
    const room = fitOf(page);
    const w = cells === 'one' ? Math.min(room.w / plan.cols, room.h / (plan.rows * k), 11 * MM) : isReal ? plan.gauge.mm * MM : WIDE[cells];
    const step = isReal ? BOARD : 10;
    const most = (all, each) => (all <= each ? all : Math.max(step, Math.floor(each / step) * step)); // 굵은 선에서 나눔: 이어 붙이기 쉬움
    const [across, down] = cells === 'one' ? [plan.cols, plan.rows] : [most(plan.cols, Math.floor(room.w / w + 1e-6)), most(plan.rows, Math.floor(room.h / (w * k) + 1e-6))];
    const n = Math.ceil(plan.cols / across) * Math.ceil(plan.rows / down);
    const roomy = n === 1 && !isReal ? Math.max(w, Math.min(room.w / plan.cols, room.h / (plan.rows * k), 9 * MM)) : w; // 작은 도안은 종이에 차게
    return { page, w: roomy, h: roomy * k, across, down, step, n };
  });
  return plans.sort((a, b) => a.n - b.n || b.w - a.w)[0];
}
/** 나눈 자리들. 뜨개는 오른쪽 아래에서 세므로 거기서부터 자름 */
function partsOf(all, each, isUp) {
  const out = [];
  if (isUp) for (let end = all; end > 0; end -= each) out.unshift([Math.max(0, end - each), end]);
  else for (let from = 0; from < all; from += each) out.push([from, Math.min(all, from + each)]);
  return out;
}

/** → { page, pages: [[그릴 것]], cell: 칸 너비(pt) }. 표지와 모눈의 종이 방향은 같음 */
export function drawBook(plan, list, { cells = 'normal', isMono = false, measure }) {
  const legend = isMono && plan.craft === 'stitch' && list.length <= SIGNS.length ? list.map((one, i) => ({ ...one, no: SIGNS[i] })) : list;
  const isReal = cells === 'real';
  const { one, wide: unitWide, times } = unitPlan(plan); // 되풀이 무늬는 하나만 크게
  const { page, w, h, across, down, step } = cut(one, cells);
  const { unit, name, first } = CRAFTS[plan.craft];
  const title = plan.title || `${name} 도안`;
  const inner = page.width - EDGE * 2;
  const isUp = first === 'bottom';
  const whole = { c0: 0, c1: plan.cols, r0: 0, r1: plan.rows };
  /* 표지 */
  const k = aspectOf(plan);
  const isWide = page.width > page.height;
  const picRoom = isReal ? { w: inner * 0.42, h: 260 } : isWide ? { w: inner * 0.5, h: page.height - EDGE * 2 - 76 } : { w: inner, h: Math.max(200, Math.min(400, page.height - EDGE * 2 - 96 - Math.ceil(legend.length / 2) * ROW)) };
  const small = Math.min(picRoom.w / plan.cols, picRoom.h / (plan.rows * k));
  const [picW, picH] = [plan.cols * small, plan.rows * small * k];
  const at = { x: EDGE + (picRoom.w - picW) / 2, y: EDGE + 66, w: small, h: small * k };
  const cover = [text(EDGE, EDGE + 18, title, 19, { bold: true }), text(EDGE, EDGE + 37, factsOf(plan, legend).join(' · '), 12), text(EDGE, EDGE + 53, `${shopOf(plan, legend)}${isReal ? ' · 아래 그림은 완성 모습이고 실물 크기가 아니에요' : ''}`, 11), box(at.x, at.y, picW, picH, '#ffffff', { stroke: '#8b909c' }), ...fills(plan, new Map(legend.map((one) => [one.at, one.hex])), at, whole)];
  const spot = isWide ? { x: EDGE + picRoom.w + 24, y: at.y, w: inner - picRoom.w - 24 } : { x: EDGE, y: at.y + picH + 18, w: inner };
  const by = legend.length <= 8 ? 1.5 : 1; // 색이 몇 안 되면 크게
  let block = legendBlock(legend, unit, { x: 0, y: 0, w: spot.w / by, h: (page.height - EDGE - spot.y) / by }, measure);
  const pages = [[...cover, ...scaled(block.ops, by, [spot.x, spot.y])]];
  while (block.rest.length) {
    block = legendBlock(block.rest, unit, { x: EDGE, y: EDGE + 34, w: inner, h: page.height - EDGE * 2 - 34 }, measure);
    pages.push([text(EDGE, EDGE + 16, `${title} · 색 목록`, 13, { bold: true }), ...block.ops]);
  }
  /* 모눈 */
  const [xs, ys] = [partsOf(one.cols, across, isUp), partsOf(one.rows, down, isUp)];
  const parts = ys.flatMap(([r0, r1], j) => xs.map(([c0, c1], i) => ({ c0, c1, r0, r1, i, j })));
  if (isUp) parts.reverse(); // 뜨기 시작하는 오른쪽 아래 장부터
  parts.forEach((part, n) => {
    const { c0, c1, r0, r1, i, j } = part;
    const said = (a, b, all) => (isUp ? `${all - b + 1}~${all - a}` : `${a + 1}~${b}`);
    const wide = (c1 - c0) * w;
    const left = EDGE + SIDE + Math.max(0, (inner - SIDE * (isUp ? 2 : 1) - wide) / 2);
    const top = EDGE + HEAD;
    const ops = [text(EDGE, EDGE + 14, [title, parts.length > 1 ? `${n + 1}/${parts.length}` : '', times > 1 ? `이 무늬 ${unitWide}코를 옆으로 ${times}번` : ''].filter(Boolean).join(' · '), 12, { bold: true })];
    if (parts.length > 1) {
      ops.push(text(EDGE, EDGE + 28, `가로 ${said(c0, c1, one.cols)}칸, 세로 ${said(r0, r1, plan.rows)}칸`, 9, { color: SOFT }));
      const mini = Math.min(9, 26 / ys.length, 80 / xs.length); // 어느 조각인지 작은 그림으로
      for (let b = 0; b < ys.length; b += 1) for (let a = 0; a < xs.length; a += 1) ops.push(box(page.width - EDGE - (xs.length - a) * mini, EDGE + b * mini, mini, mini, a === i && b === j ? '#c4281c' : '#ffffff', { stroke: '#5b606b' }));
    }
    if (isReal) { // 줄거나 늘어서 인쇄됐는지 자로 재 보게
      const low = page.height - EDGE;
      const ruler = 50 * MM;
      ops.push(text(EDGE, low, '이 장을 100%(실제 크기)로 인쇄해 투명한 판 밑에 까세요. 한 칸이 5mm예요', NOTE));
      ops.push(line([[page.width - EDGE - ruler, low - 3], [page.width - EDGE, low - 3]], 1, INK), ...[0, 1, 2, 3, 4, 5].map((n) => line([[page.width - EDGE - ruler + n * 10 * MM, low - 8], [page.width - EDGE - ruler + n * 10 * MM, low - 3]], 1, INK)), text(page.width - EDGE - ruler, low - 11, '자로 쟀을 때 5cm', 8, { color: SOFT }));
    }
    pages.push([...ops, ...gridOf(one, legend, { x: left, y: top, w, h }, part, { measure, isMono, step, isReal })]);
  });
  return { page, pages: pages.map((ops) => widen(ops, measure)), cell: w, sheets: parts.length };
}

const scaled = (ops, by, [x, y]) => ops.map((o) => ({ ...o, x: x + o.x * by, y: y + o.y * by, ...(o.op === 'text' ? { size: o.size * by } : { w: o.w * by, h: o.h * by }) }));
/** 그림 한 장: 모눈과 그 아래 색 목록. 칸 하나를 20으로 → { page, ops } */
export function drawSheet(plan, legend, { measure }) {
  const w = 20;
  const h = w * aspectOf(plan);
  const wide = Math.max(plan.cols * w, 500);
  const by = Math.min(3, Math.max(1, wide / 900)); // 칸이 많으면 그림이 커서 글자도 같이 키워야 읽힘
  const [x, y] = [34 + (wide - plan.cols * w) / 2, 50 * by + 20];
  const low = y + plan.rows * h + 20;
  const block = legendBlock(legend, CRAFTS[plan.craft].unit, { x: 0, y: 0, w: wide / by, h: 1e6 }, measure);
  const page = { width: wide + (CRAFTS[plan.craft].first === 'bottom' ? 68 : 54), height: low + block.bottom * by + 16 };
  const head = [text(0, 18, plan.title || `${CRAFTS[plan.craft].name} 도안`, 19, { bold: true }), text(0, 33, factsOf(plan, legend).join(' · '), 11, { color: SOFT }), text(0, 47, shopOf(plan, legend), 11, { color: SOFT })];
  const ops = [...scaled(head, by, [34, 6]), ...gridOf(plan, legend, { x, y, w, h }, { c0: 0, c1: plan.cols, r0: 0, r1: plan.rows }, { measure, step: 10 }), ...scaled(block.ops, by, [34, low])];
  return { page, ops: widen(ops, measure) };
}
