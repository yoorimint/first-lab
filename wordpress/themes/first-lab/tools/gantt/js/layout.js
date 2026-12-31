// 일정표 → 종이에 그릴 것. 자리만 셈하고 그리기는 chat/js/paper.js(그림·PDF)와 slides/js/pptx.js(파워포인트)가 함. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { cellsOf, columnsOf, groupsOf, unitFor } from './columns.js';
import { partsOf, monthText, spanText } from './dates.js';
import { colorsOf, HEAD_BACK, INK, LINE, REST_BACK, SOFT } from './look.js';
import { isOff, isPoint, rowsOf, spanOf } from './plan.js';

/** 화면 밖으로 나가는 모든 것(그림·한글·엑셀)이 같이 쓰는 표: { unit, columns, groups, rows, sides } */
export function tableOf(plan) {
  const span = spanOf(plan);
  const unit = unitFor(plan.unit, span);
  const columns = columnsOf(span, unit, { isWork: plan.isWork });
  const rows = rowsOf(plan);
  const isWhole = ['month', 'quarter'].includes(unit) && rows.every(({ start, end }) => start === undefined || monthText(start, end)); // 모두 달 첫날~끝날
  const { y } = partsOf(span.start);
  const long = ({ start, end, days }) => (unit === 'day' && end > start ? ` (${days}일)` : ''); // 쉬는 날이 끼면 날짜만으로는 며칠 일인지 모름
  const when = (row) => (row.start === undefined ? '' : isWhole ? monthText(row.start, row.end) : spanText(row.start, row.end, y) + long(row));
  const has = (key) => rows.some((row) => row.kind === 'job' && row[key]);
  const sides = [ // 막대 왼쪽의 칸들
    { id: 'name', title: '추진 내용', of: ({ name }) => name, align: 'left' },
    ...(plan.shows.who && has('who') ? [{ id: 'who', title: '담당', of: ({ who }) => who ?? '', align: 'center' }] : []),
    ...(plan.shows.span ? [{ id: 'span', title: '기간', of: when, align: 'center' }] : []),
    ...(plan.shows.done ? [{ id: 'done', title: '진행', of: ({ done, start }) => (start === undefined ? '' : `${done ?? 0}%`), align: 'center' }] : []),
  ];
  return { unit, columns, groups: groupsOf(columns), rows, sides };
}

const SIZE = 10;
const PAD = 6;
const NARROW = { day: 13, week: 21, month: 25, quarter: 34 };
/** 칸 너비에 맞게 줄을 나눔. 띄어쓰기에서, 한 낱말이 길면 글자에서 */
export function wrap(text, width, size, measure, isBold = false, most = 6) {
  const lines = [''];
  for (const word of text.match(/\s*\S+\s*/g) ?? [text]) {
    if (measure((lines.at(-1) + word).trimEnd(), size, isBold) <= width) { lines[lines.length - 1] += word; continue; }
    if (lines.at(-1).trim()) lines.push('');
    for (const letter of word) { if (lines.at(-1) && measure(lines.at(-1) + letter, size, isBold) > width) lines.push(''); lines[lines.length - 1] += letter; }
  }
  const all = lines.map((line) => line.trim()).filter(Boolean);
  if (all.length <= most) return all.length ? all : [''];
  const kept = all.slice(0, most);
  while (kept[most - 1] && measure(`${kept[most - 1]}…`, size, isBold) > width) kept[most - 1] = kept[most - 1].slice(0, -1);
  kept[most - 1] += '…';
  return kept;
}

const BIG = [2, 1.8, 1.6, 1.45, 1.3, 1.15]; // 줄이 적으면 글씨를 이만큼까지 키움 (벽에 붙여도 보이게)
const A4 = 842;
/** 종이들 { page: { width, height }, pages: [그릴 것], small 글씨가 얼마나 줄었는지(1보다 크면 키운 것) }.
    paper: 종이 크기, isTrim: 내용만큼만 (그림 파일) */
export function drawTable(plan, { paper, measure, isTrim = false }) {
  if (isTrim) return lay(plan, { paper, measure, isTrim });
  const most = 1.6 * Math.max(1, Math.max(paper.width, paper.height) / A4);
  for (const k of [...BIG.filter((one) => one <= most), 1]) {
    const drawn = lay(plan, { paper: { width: paper.width / k, height: paper.height / k }, measure });
    if (k === 1 || (drawn.pages.length === 1 && drawn.isRoomy)) return onPaper(drawn, paper);
  }
}
/** 셈한 크기 그대로가 아니라 진짜 종이 크기로 */
function onPaper({ page, pages }, paper) {
  const k = paper.width / page.width;
  const grown = (o) => Object.fromEntries(Object.entries(o).map(([key, value]) => [key, ['x', 'y', 'w', 'h', 'r', 'size', 'width'].includes(key) ? value * k : key === 'room' && value ? { x: value.x * k, w: value.w * k } : value]));
  return { page: { ...paper }, pages: pages.map((ops) => ops.map(grown)), small: k };
}
function lay(plan, { paper, measure, isTrim = false }) {
  const { unit, columns, groups, rows, sides } = tableOf(plan);
  const isMono = plan.color === 'mono';
  const steps = ['day', 'week'].includes(unit) ? 3 : 2; // 머리의 줄 수: 달 / 날·주 / 요일·그 주의 첫날
  const margin = 30;
  const widest = (side, lo, hi) => Math.min(hi, Math.max(lo, measure(side.title, SIZE, true) + PAD * 2, ...rows.map((row) => measure(side.of(row), SIZE, row.kind === 'head') + PAD * 2 + 1)));
  const widths = sides.map((side) => (side.id === 'name' ? widest(side, 90, 210) : side.id === 'who' ? widest(side, 40, 90) : widest(side, 34, 130)));
  const left = widths.reduce((a, b) => a + b, 0);
  const width = Math.max(paper.width, left + columns.length * NARROW[unit] + margin * 2); // 칸이 많으면 종이를 넓게 잡고 줄여서 찍음
  const cell = Math.min(isTrim ? 46 : Infinity, (width - margin * 2 - left) / columns.length);
  const right = margin + left + cell * columns.length;
  const colX = (i) => margin + left + cell * i;
  const lines = rows.map((row) => sides.map((side, i) => wrap(side.of(row), widths[i] - PAD * 2, SIZE, measure, row.kind === 'head')));
  const heights = lines.map((list) => Math.max(24, Math.max(...list.map((one) => one.length)) * 13 + 10));
  const [titleH, headH] = [plan.title ? 40 : 0, 12 + 12 * steps + (steps === 3 ? 2 : 0)];
  let height = paper.height * (width / paper.width);
  const all = heights.reduce((a, b) => a + b, 0);
  const need = margin * 2 + titleH + headH + all;
  const isRoomy = width === paper.width && need <= height && left < width * 0.6;
  if (isTrim) height = need;
  else if (need > height && need <= height * 1.35) height = need; // 조금 넘치면 한 장에 맞춰 줄임
  const page = { width: isTrim ? right + margin : Math.max(width, height * (paper.width / paper.height)), height };
  const shift = isTrim ? 0 : (page.width - (right + margin)) / 2;
  const spare = height - need;
  const stretch = !isTrim && spare > 0 ? Math.min(2.2, 1 + spare / all) : 1; // 몇 줄 안 되면 시원하게
  const tall = heights.map((h) => h * stretch);

  const pages = [];
  let ops;
  let y;
  const rect = (x, top, w, h, fill, more = {}) => ops.push({ op: 'rect', x: x + shift, y: top, w, h, fill, ...more });
  const text = (words, x, base, { size = SIZE, bold = false, color = INK, align = 'left', w = 0 } = {}) => {
    if (!words) return;
    const long = measure(words, size, bold);
    ops.push({ op: 'text', text: words, x: x + shift + (align === 'center' ? (w - long) / 2 : 0), y: base, size, bold, color, width: long, room: align === 'center' ? { x: x + shift, w } : null });
  };
  const middle = (list, x, top, w, h, look = {}) => list.forEach((words, i) => text(words, x, top + h / 2 + (i - (list.length - 1) / 2) * 13 + (look.size ?? SIZE) * 0.36, { ...look, w }));
  const across = (at, thick = 0.7, color = LINE) => rect(margin, at - thick / 2, right - margin, thick, color);
  const down = (x, from, to, thick = 0.7, color = LINE) => rect(x - thick / 2, from, thick, to - from, color);

  const startPage = () => {
    ops = [];
    pages.push(ops);
    y = margin;
    if (plan.title && pages.length === 1) { const size = Math.min(18, 18 * ((right - margin) / measure(plan.title, 18, true))); text(plan.title, margin, y + 20, { size, bold: true, align: 'center', w: right - margin }); y += titleH; }
    ops.top = y;
    rect(margin, y, right - margin, headH, HEAD_BACK);
    let x = margin;
    sides.forEach((side, i) => { middle([side.title], x, y, widths[i], headH, { bold: true, align: 'center' }); x += widths[i]; });
    const step = headH / steps;
    for (const { label, at, count } of groups) {
      const w = cell * count;
      const words = [label, label.replace(/^\d+년 /, ''), label.replace(/\D/g, '')].find((one) => measure(one, SIZE, true) <= w - 2) ?? '';
      middle([words], colX(at), y, w, step, { bold: true, align: 'center' });
    }
    columns.forEach(({ label, sub, isRest }, i) => {
      const color = isRest ? (isMono ? SOFT : '#b4260f') : INK;
      const fit = [label, label.replace(/\D+$/, '')].find((one) => measure(one, 9) <= cell - 1) ?? '';
      middle([fit], colX(i), y + step, cell, step, { size: 9, align: 'center', color });
      if (steps === 3) middle([sub], colX(i), y + step * 2, cell, step, { size: unit === 'day' ? 8 : 7, align: 'center', color });
    });
    y += headH;
    ops.from = y;
  };
  const endPage = () => {
    const bottom = y;
    const grid = [];
    const body = ops;
    ops = grid;
    columns.forEach(({ isRest }, i) => { if (isRest) rect(colX(i), body.from, cell, bottom - body.from, REST_BACK); });
    body.splice(body.base, 0, ...grid);
    ops = body;
  };
  const drawLines = (marks) => { // 막대보다 먼저, 바탕보다 나중에
    const step = headH / steps;
    const under = [];
    const keep = ops;
    ops = under;
    for (const at of marks) across(at);
    let x = margin;
    for (const w of [0, ...widths]) { x += w; down(x, keep.top, y); }
    columns.forEach((_, i) => { if (i) down(colX(i), groups.some(({ at }) => at === i) ? keep.top : keep.top + step, y, groups.some(({ at }) => at === i) ? 0.9 : 0.5); });
    down(right, keep.top, y);
    rect(margin + left, keep.top + step - 0.35, right - margin - left, 0.7, LINE);
    ops = keep;
    ops.splice(ops.back, 0, ...under);
  };

  startPage();
  ops.base = ops.back = ops.length;
  let marks = [ops.top, ops.from];
  rows.forEach((row, r) => {
    const h = tall[r];
    const isTight = row.kind === 'head' && tall[r + 1] && y + h + tall[r + 1] > height - margin; // 묶음 이름만 쪽 끝에 남지 않게
    if (r && !isTrim && (y + h > height - margin + 0.5 || isTight)) { drawLines(marks); endPage(); startPage(); ops.base = ops.back = ops.length; marks = [ops.top, ops.from]; }
    const isHead = row.kind === 'head';
    if (isHead) { const at = ops.length; rect(margin, y, left, h, '#f5f6f9'); ops.splice(ops.back, 0, ...ops.splice(at)); ops.back += 1; }
    let x = margin;
    sides.forEach((side, i) => { middle(lines[r][i], x + (side.align === 'left' ? PAD : 0), y, widths[i], h, { bold: isHead, align: side.align, color: side.id === 'name' ? INK : '#3a3f4b' }); x += widths[i]; });
    if (row.start !== undefined) drawBar(row, y, h);
    y += h;
    marks.push(y);
  });
  drawLines(marks);
  endPage();
  if (pages.length > 1) pages.forEach((list, i) => { ops = list; text(`${i + 1} / ${pages.length}`, margin, height - 12, { size: 9, color: SOFT, align: 'center', w: right - margin }); });
  return { page, pages, isRoomy, small: paper.width / page.width };

  function drawBar(row, top, h) {
    const { deep, bar } = colorsOf(row, plan.color);
    const isHead = row.kind === 'head';
    const at = cellsOf(columns, row);
    if (isPoint(row, unit)) {
      const { from, to } = columns[at.from];
      const center = plan.look === 'cell' ? 0.5 : (row.start - from + 0.5) / (to - from + 1);
      text('◆', colX(at.from) + cell * center - 10, top + h / 2 + 5, { size: 14, color: deep, align: 'center', w: 20 });
      return;
    }
    if (plan.look === 'cell') {
      const tallness = isHead ? h * 0.3 : h - 1.2;
      for (let i = at.from; i <= at.to; i += 1) if (!isOff(columns[i], row, plan.isWork)) rect(colX(i) + 0.6, top + (h - tallness) / 2, cell - 1.2, tallness, isHead ? deep : bar);
      return;
    }
    const spot = (day) => { const i = columns.findIndex(({ to }) => day <= to); const c = columns[i]; return colX(i) + (cell * (day - c.from)) / (c.to - c.from + 1); };
    const [x1, x2] = [spot(row.start), row.end + 1 > columns.at(-1).to ? right : spot(row.end + 1)];
    const thick = isHead ? 6 : Math.min(15, h * 0.56);
    const w = Math.max(3, x2 - x1 - 1);
    const y1 = top + (h - thick) / 2;
    const isShared = plan.shows.done && !isHead;
    rect(x1 + 0.5, y1, w, thick, isShared ? colorsOf(row, plan.color).pale : isHead ? deep : bar, { r: 2 });
    if (isShared && row.done) rect(x1 + 0.5, y1, Math.max(2, (w * row.done) / 100), thick, deep, { r: 2 });
    for (let i = at.from; i <= at.to; i += 1) if (isOff(columns[i], row, plan.isWork)) rect(colX(i), y1 - 0.5, cell, thick + 1, isShared ? REST_BACK : colorsOf(row, plan.color).pale, { isVeil: true }); // 쉬는 날은 옅게
  }
}

/** 파워포인트에서 고칠 수 있는 도형으로. scale: 종이 → 슬라이드 */
export function toShapes({ page, pages }, { width, height }) {
  const k = Math.min(width / page.width, height / page.height);
  const [dx, dy] = [(width - page.width * k) / 2, (height - page.height * k) / 2];
  return pages.map((ops) => ({ ops: ops.filter(({ isVeil }) => !isVeil).map((o) => { // 막대를 옮길 때 옅은 조각이 남지 않게
    if (o.op === 'rect') return { ...o, r: 0, x: o.x * k + dx, y: o.y * k + dy, w: o.w * k, h: o.h * k };
    const size = o.size * k;
    const { x, w } = o.room ?? { x: o.x, w: o.width + 2 }; // 가운데 글은 칸 너비로: 글꼴이 달라도 가운데에 옴
    return { op: 'text', x: x * k + dx, y: o.y * k + dy - size * 1.02, w: w * k, h: size * 1.33, size, color: o.color, align: o.room ? 'center' : 'left', valign: 'top', gap: 1.33, single: true, paras: [{ runs: [{ text: o.text, bold: o.bold }] }] };
  }) }));
}
