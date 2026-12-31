// 도안 하나: { title, craft, set 색 번호표, cols, rows, cells, order 번호를 붙인 차례, gauge, made 사진에서 만든 설정, follow 따라 하던 곳 }. 만들기에 따라 다른 것과 셈. 화면 없음 (검사: tests/test_pattern_tool.mjs)
import { namesOf } from './color.js';
import { countColors, EMPTY, remap } from './grid.js';
import { PALETTES } from './palettes.js';

export const CRAFTS = {
  bead: { name: '비즈', sets: ['hama', 'perler', 'artkal', 'mard', 'nabbi', 'yarn'], cols: 58, most: 16, unit: '알', gauge: { mm: 5 }, first: 'top' },
  stitch: { name: '십자수', sets: ['dmc', 'yarn'], cols: 80, most: 24, unit: '땀', gauge: { count: 14 }, first: 'top' },
  knit: { name: '뜨개', sets: ['yarn', 'dmc'], cols: 40, most: 4, unit: '코', gauge: { stitches: 22, lines: 30, isRound: false }, first: 'bottom' }, // 뜨개는 아래에서 위로 떠 올라감
};
export const BOARD = 29; // 네모난 비즈 판 한 장의 한 변
/** 칸 하나의 높이 ÷ 너비. 뜨개 코는 옆으로 넓적함 */
export const aspectOf = ({ craft, gauge }) => (craft === 'knit' ? gauge.stitches / gauge.lines : 1);
export const colorsOf = ({ set }) => PALETTES[set].colors;
/** 다 만들었을 때의 크기(cm) [가로, 세로] */
export function sizeOf({ craft, cols, rows, gauge }) {
  if (craft === 'bead') return [cols, rows].map((n) => (n * gauge.mm) / 10);
  if (craft === 'stitch') return [cols, rows].map((n) => (n / gauge.count) * 2.54);
  return [(cols / gauge.stitches) * 10, (rows / gauge.lines) * 10];
}
const round = (n) => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n));
export const sizeText = (plan) => sizeOf(plan).map(round).join(' × ') + 'cm';

/** 네모난 비즈 판 몇 장 */
export const boardsOf = ({ cols, rows }) => Math.ceil(cols / BOARD) * Math.ceil(rows / BOARD);
/** 판을 most 장까지 쓸 때 가장 크게 나오는 가로 칸. tall: 세로 칸 ÷ 가로 칸 */
export function colsOnBoards(tall, most, least = 1) {
  let best = least;
  for (let across = 1; across <= most; across += 1) {
    const down = Math.floor(most / across);
    best = Math.max(best, Math.min(BOARD * across, Math.floor((BOARD * down + 0.49) / tall)));
  }
  return best;
}
/** 둘레에 남길 천(cm). 한쪽에 5cm 씩 */
const SPARE = 10;
/** 재료를 살 때 볼 한 줄 */
export function shopOf(plan, legend) {
  const { craft, set, gauge } = plan;
  const brand = set === 'yarn' ? '' : `${PALETTES[set].name.split(' (')[0]} 비즈 · `;
  if (craft === 'bead') return `${brand}${gauge.mm === 5 ? `${BOARD}칸 네모 판 ${boardsOf(plan)}장` : `한 알 ${gauge.mm}mm`}`;
  if (craft === 'knit') return `10cm에 ${gauge.stitches}코 ${gauge.lines}단 기준 · 맨 아래 오른쪽부터, ${gauge.isRound ? '모든 단을 오른쪽에서 왼쪽으로' : '홀수 단은 ←, 짝수 단은 →'}`;
  const cloth = sizeOf(plan).map((n) => Math.ceil(n + SPARE)).join('×');
  const thread = set === 'dmc' ? `DMC 25번 자수실 모두 ${legend.reduce((sum, { n }) => sum + skeins(n, gauge), 0)}타래` : '자수실';
  return `${thread}(두 올로 놓을 때) · ${gauge.count}카운트 아이다 천 ${cloth}cm(둘레 5cm씩 남김) · 십자수 바늘`;
}

/** 자수실 몇 타래: 한 땀에 두 올, 한 타래는 8m 여섯 올. 매듭과 자투리로 3할을 더 봄 */
export function skeins(n, { count }) {
  const mm = 25.4 / count;
  const long = 2 * Math.SQRT2 * mm + 2 * mm; // 앞의 엇갈린 두 줄과 뒤에서 건너가는 두 줄
  return Math.max(1, Math.ceil((n * long * 1.3) / (8000 * 3)));
}
const SHORT = ['hama', 'artkal', 'mard', 'nabbi']; // 칸 안에 제 번호가 들어가는 것. 나머지는 1번부터 새 번호
/** 번호를 붙일 차례: 쓰던 번호는 그대로 두고 새 색만 뒤에. 색을 고치는 동안 번호가 바뀌면 헷갈림 */
export const orderOf = (cells, order = []) => { const used = countColors(cells).map(([at]) => at); return [...order, ...used.filter((at) => !order.includes(at))]; };
/** 흑백 십자수 도안의 기호. 숫자가 빽빽하면 같은 색 덩어리가 안 보임 */
export const SIGNS = [...'●○■□▲△▼▽◆◇★☆♥♡♣♠+×÷=/\\|<>◐◑▣◎#%&@$?!ABCDEFGHJKLMNPQRSTUVWXYZ23456789'];
/** 준비할 양: 자수실은 타래, 뜨개는 전체에서 차지하는 몫 (실의 무게는 실마다 달라 못 셈) */
const moreOf = ({ craft, set, gauge, cells }, n) => (craft === 'knit' ? `${Math.max(1, Math.round((n / cells.length) * 100))}%` : craft === 'stitch' && set === 'dmc' ? `${skeins(n, gauge)}타래` : '');
/** 쓰인 색 [{ at 색 번호표의 몇째, no 도안에 적을 번호, code, name, hex, n 칸 수, more 준비할 양 }] */
export function legendOf(plan) {
  const all = colorsOf(plan);
  const order = orderOf(plan.cells, plan.order);
  const used = countColors(plan.cells);
  const names = namesOf(used.map(([at]) => all[at].hex));
  return used.map(([at, n], i) => ({ at, no: SHORT.includes(plan.set) ? all[at].code : String(order.indexOf(at) + 1), ...all[at], name: plan.set === 'yarn' ? all[at].code : names[i], n, more: moreOf(plan, n) }));
}
/** 번호표를 바꾸면 가장 가까운 색으로 */
export function moveTo(plan, set, pick) {
  const [from, seen] = [colorsOf(plan), new Map()];
  return plan.cells.map((one) => { if (one === EMPTY) return one; if (!seen.has(one)) seen.set(one, pick(from[one].hex, set)); return seen.get(one); });
}

/** 가로를 cm 로 정하면 몇 칸 */
export const colsFor = ({ craft, gauge }, cm) => Math.round(craft === 'bead' ? (cm * 10) / gauge.mm : craft === 'stitch' ? (cm / 2.54) * gauge.count : (cm / 10) * gauge.stitches);

/* ---------- 따라 하기 ---------- */
/** n째 줄(1부터)의 화면 줄과 읽는 쪽. 뜨개는 아래에서부터, 평뜨기는 줄마다 되돌아옴 */
export function lineOf({ craft, rows, gauge }, n) {
  if (craft !== 'knit') return { r: n - 1, isBack: false };
  return { r: rows - n, isBack: gauge.isRound || n % 2 === 1 }; // isBack: 오른쪽에서 왼쪽으로
}
/** 옆으로 되풀이되는 무늬 하나의 너비 (네 칸보다 좁으면 묶어서). 되풀이가 아니면 전체 */
export function unitOf({ cols, cells }) {
  if (cells.every((one) => one === cells[0])) return cols;
  for (let wide = 4; wide * 2 <= cols; wide += 1) if (cols % wide === 0 && cells.every((one, i) => i % cols < wide || one === cells[i - wide])) return wide;
  return cols;
}
/** 무늬 하나만 남긴 도안과 되풀이 횟수. 뜨개만 */
export function unitPlan(plan) {
  const wide = plan.craft === 'knit' ? unitOf(plan) : plan.cols;
  return { one: wide === plan.cols ? plan : { ...plan, cols: wide, cells: plan.cells.filter((_, i) => i % plan.cols < wide) }, wide, times: plan.cols / wide };
}
/** 그 줄을 이어진 색끼리 [{ at, n }]. wide: 줄의 앞에서 몇 칸만 (되풀이 무늬 하나) */
export function runsOf(plan, n, wide = plan.cols) {
  const { r, isBack } = lineOf(plan, n);
  const line = plan.cells.slice(r * plan.cols, r * plan.cols + wide);
  if (isBack) line.reverse();
  const out = [];
  for (const at of line) if (out.at(-1)?.at === at) out.at(-1).n += 1; else out.push({ at, n: 1 });
  while (plan.craft !== 'knit' && out.at(-1)?.at === EMPTY) out.pop(); // 비즈·십자수는 줄 끝의 빈칸을 안 셈
  return out;
}
export const wordsOf = (plan, n, nameAt, wide) => runsOf(plan, n, wide).map(({ at, n: many }) => `${at === EMPTY ? (plan.craft === 'knit' ? '바탕' : '비움') : nameAt(at)} ${many}`).join(', ');

/* ---------- 모양 바꾸기 ---------- */
const reshape = (plan, cols, rows, from) => ({ cols, rows, cells: remap(cols, rows, (c, r) => { const [x, y] = from(c, r); return x >= 0 && y >= 0 && x < plan.cols && y < plan.rows ? plan.cells[y * plan.cols + x] : EMPTY; }) });
/** 네 쪽으로 칸을 더하거나(+) 자름(-) */
export const grow = (plan, { left = 0, right = 0, top = 0, bottom = 0 }) => reshape(plan, plan.cols + left + right, plan.rows + top + bottom, (c, r) => [c - left, r - top]);
export const flip = (plan) => reshape(plan, plan.cols, plan.rows, (c, r) => [plan.cols - 1 - c, r]);
export const turn = (plan) => reshape(plan, plan.rows, plan.cols, (c, r) => [r, plan.rows - 1 - c]);
/** 둘레의 빈 줄을 잘라 냄 */
export function trim(plan) {
  const on = plan.cells.map((one, i) => [one, i]).filter(([one]) => one !== EMPTY).map(([, i]) => [i % plan.cols, Math.floor(i / plan.cols)]);
  if (!on.length) return plan;
  const [xs, ys] = [on.map(([x]) => x), on.map(([, y]) => y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return grow(plan, { left: -x0, right: x1 + 1 - plan.cols, top: -y0, bottom: y1 + 1 - plan.rows });
}
/** 옆으로 a번, 아래로 b번 되풀이. gap: 되풀이 사이에 띄울 줄, 둘레에 가장 많은 색으로 (목도리처럼 길게) */
export function repeat(plan, a, b, gap = 0) {
  const { cols, rows, cells } = plan;
  const [[fill] = [EMPTY]] = countColors([...cells.slice(0, cols), ...cells.slice(-cols)]);
  const each = rows + gap;
  return { cols: cols * a, rows: each * b - gap, cells: remap(cols * a, each * b - gap, (c, r) => (r % each < rows ? cells[(r % each) * cols + (c % cols)] : fill)) };
}
