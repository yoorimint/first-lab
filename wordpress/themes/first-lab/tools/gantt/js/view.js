// 화면의 일정표: 왼쪽 이름은 붙박이, 오른쪽 막대는 끌어서 옮기고 늘림
import { cellsOf, columnsOf, groupsOf, unitFor } from './columns.js';
import { addMonths, isRest, monthEnd, openDay, partsOf, spanText, WEEK } from './dates.js';
import { colorsOf } from './look.js';
import { isOff, isPoint, moveEnd, rowsOf, spanOf } from './plan.js';

const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const NARROW = { day: 30, week: 40, month: 52, quarter: 72 }; // 칸의 가장 좁은 너비(px)
const MORE = { day: 7, week: 3, month: 2, quarter: 1 }; // 뒤로 끌 자리
const dayName = (day) => { const { m, d, week } = partsOf(day); return `${m}/${d}(${WEEK[week]})`; };

/** 달 단위에서는 1일·16일에 붙임 */
const nearStart = (day) => { const { y, m, d } = partsOf(day); return d > 24 ? addMonths(day - d + 1, 1) : day - d + (d > 8 ? 16 : 1); };
const nearEnd = (day) => { const { y, m, d } = partsOf(day); return d < 8 ? day - d : d < 23 ? day - d + 15 : monthEnd(y, m); };
/** 끌어 놓은 자리에 맞춤 → { start, end } */
export function dropped(job, part, by, { unit, isWork }) {
  const isBig = unit === 'month' || unit === 'quarter';
  if (part === 'start') return { start: Math.min(job.end, isBig ? nearStart(job.start + by) : job.start + by), end: job.end };
  if (part === 'end') return { start: job.start, end: Math.max(job.start, isBig ? nearEnd(job.end + by) : job.end + by) };
  if (!by) return { start: job.start, end: job.end };
  if (job.start === job.end) return { start: job.start + by, end: job.end + by };
  const start = isBig ? nearStart(job.start + by) : openDay(job.start + by, !isRest(job.start, isWork) && isWork);
  return { start, end: moveEnd(job, start, isWork) };
}

/** on: { choose(id), open(id), set(id, { start, end }) } */
export function makeView({ board, on }) {
  let now = null; // { unit, isWork, from, scale 하루의 px, rows: Map }
  const xOf = (day) => (day - now.from) * now.scale;

  function draw(plan, { chosen, today }) {
    const span = spanOf(plan) ?? { start: today, end: today + 27 };
    const unit = unitFor(plan.unit, span, true);
    const columns = columnsOf(span, unit, { more: MORE[unit], isWork: plan.isWork });
    const from = columns[0].from;
    const days = columns.at(-1).to - from + 1;
    const nameWide = Math.round(Math.min(300, Math.max(138, board.clientWidth * (board.clientWidth < 700 ? 0.38 : 0.26))));
    const scale = Math.max((NARROW[unit] * columns.length) / days, (board.clientWidth - nameWide - 1) / days);
    now = { unit, isWork: plan.isWork, from, scale, rows: new Map() };
    const wide = Math.round(days * scale);
    const place = (el, start, end) => { el.style.left = `${xOf(start)}px`; el.style.width = `${(end - start + 1) * scale}px`; return el; };
    const { y } = partsOf(span.start);

    const groups = groupsOf(columns).map(({ label, at, count }) => place(make('span', { className: 'gt-group' }, make('b', { textContent: (columns[at + count - 1].to - columns[at].from + 1) * scale < 84 ? label.replace(/^\d+년 (?=.)/, '') : label })), columns[at].from, columns[at + count - 1].to));
    const labels = columns.map((one) => place(make('span', { className: `gt-label${one.isRest ? ' is-rest' : ''}`, title: one.holiday ?? '' }, one.label, ...(one.sub ? [make('small', { textContent: one.sub })] : [])), one.from, one.to));
    const backs = make('div', { className: 'gt-backs', ariaHidden: 'true' }, ...columns.map((one, i) => place(make('i', { className: `${one.isRest ? 'is-rest' : ''}${i && one.group !== columns[i - 1].group ? ' is-first' : ''}` }), one.from, one.to)));
    backs.style.left = `${nameWide}px`;
    backs.style.width = `${wide}px`;
    if (today >= from && today <= columns.at(-1).to) { const line = make('u', { className: 'gt-today' }, '오늘'); line.style.left = `${xOf(today) + scale / 2}px`; backs.append(line); }

    const rows = rowsOf(plan).map((row) => {
      const isHead = row.kind === 'head';
      const isLate = plan.shows.done && !isHead && row.end < today && (row.done ?? 0) < 100;
      const when = row.start === undefined ? '아래에 일정을 넣으세요' : [spanText(row.start, row.end, y), ['day', 'week'].includes(unit) && `${row.days}일`, row.who, plan.shows.done && `${row.done ?? 0}%`].filter(Boolean).join(' · ');
      const name = make('button', { type: 'button', className: 'gt-name', onclick: () => { if (chosen === row.id) on.open(row.id); else on.choose(row.id); } }, make('b', { textContent: row.name }), make('span', { textContent: when }, ...(isLate ? [make('em', { textContent: ' 늦음' })] : [])));
      const lane = make('div', { className: 'gt-lane' });
      lane.style.width = `${wide}px`;
      const el = make('div', { className: `gt-row${isHead ? ' is-head' : ''}${chosen === row.id ? ' is-chosen' : ''}` }, name, lane);
      el.dataset.id = row.id;
      if (row.start !== undefined) {
        const { deep, bar, pale } = colorsOf(row, plan.color);
        const isMark = isPoint(row, unit);
        const isCell = plan.look === 'cell' && !isMark; // 걸친 칸을 통째로
        const isShared = plan.shows.done && !isHead && !isMark && !isCell;
        const cells = cellsOf(columns, row);
        const box = place(make('div', { className: `gt-bar${isMark ? ' is-point' : ''}${isCell ? ' is-cell' : ''}`, title: `${row.name} ${when}` }), isCell ? columns[cells.from].from : row.start, isCell ? columns[cells.to].to : row.end);
        box.style.setProperty('--deep', deep);
        box.style.setProperty('--bar', isShared ? pale : bar);
        if (isShared) { const part = make('i', { className: 'gt-done' }); part.style.width = `${row.done ?? 0}%`; box.append(part); }
        if (isMark) box.append(make('i', { className: 'gt-point' }));
        for (const column of columns.slice(cells.from, cells.to + 1)) if (isOff(column, row, plan.isWork)) { const off = make('i', { className: 'gt-off' }); off.style.left = `${(column.from - row.start) * scale}px`; off.style.width = `${scale}px`; box.append(off); }
        if (!isHead) box.append(make('span', { className: 'gt-end is-start' }), make('span', { className: 'gt-end is-stop' }), make('output', { className: 'gt-say' }));
        lane.append(box);
        now.rows.set(row.id, { row, box });
      }
      lane.addEventListener('click', () => { if (!moved) on.choose(row.id); });
      return el;
    });
    const head = make('div', { className: 'gt-head' }, make('div', { className: 'gt-corner' }, '추진 내용', ...(plan.jobs.length ? [make('span', { textContent: `${partsOf(span.end).y === y ? '' : `${partsOf(span.end).y}. `}${dayName(span.end)}에 끝` })] : [])), make('div', { className: 'gt-times' }, ...groups, ...labels));
    head.lastChild.style.width = `${wide}px`;
    const { scrollLeft, scrollTop } = board;
    const hadFocus = board.contains(document.activeElement);
    const sheet = make('div', { className: `gt-sheet is-${unit}` }, head, make('div', { className: 'gt-body' }, backs, ...rows));
    sheet.style.setProperty('--name', `${nameWide}px`);
    sheet.style.width = `${nameWide + wide}px`;
    board.replaceChildren(sheet);
    board.scrollTo({ left: scrollLeft, top: scrollTop, behavior: 'instant' });
    if (hadFocus) board.querySelector('.is-chosen .gt-name')?.focus({ preventScroll: true });
  }

  /** 막대나 그 줄의 빈 곳을 누름: 고르고, 잇달아 두 번이면 고치기. 다시 그리면 칸이 새것이라 dblclick 은 안 옴 */
  let last = { id: null, at: 0 };
  document.addEventListener('pointerdown', (e) => { if (!board.contains(e.target)) last.id = null; }, true); // 사이에 다른 단추를 눌렀으면 두 번 누름이 아님
  function pick(id) {
    const isTwice = last.id === id && performance.now() - last.at < 450;
    last = { id: isTwice ? null : id, at: performance.now() };
    if (isTwice) { on.open(id); return; }
    if (!board.querySelector(`.is-chosen[data-id="${id}"]`)) on.choose(id);
    focus();
  }
  /** 마우스로 고른 뒤에도 자판(지우기·화살표)이 듣게 */
  const focus = () => board.querySelector('.is-chosen .gt-name')?.focus({ preventScroll: true });

  /* ---------- 끌기 ---------- */
  let grab = null; // { row, box, part, x, by, left }
  let moved = false;
  let isHandled = false; // 막대를 누른 일은 pointerup 에서 끝냄
  const dayBy = (e) => Math.round((e.clientX - grab.x + board.scrollLeft - grab.left) / now.scale);
  function preview() {
    const spot = dropped(grab.row, grab.part, grab.by, now);
    Object.assign(grab.box.style, { left: `${xOf(spot.start)}px`, width: `${(spot.end - spot.start + 1) * now.scale}px` });
    grab.box.querySelector('.gt-say').textContent = spot.start === spot.end ? dayName(spot.start) : `${dayName(spot.start)} ~ ${dayName(spot.end)}`;
  }
  board.addEventListener('pointerdown', (e) => {
    moved = isHandled = false;
    const box = e.target.closest('.gt-bar');
    const id = box?.closest('.gt-row').dataset.id;
    const held = now?.rows.get(id);
    if (!held || held.row.kind === 'head' || e.button) return;
    if (e.pointerType !== 'mouse' && !box.closest('.is-chosen')) return; // 휴대폰: 고른 막대만 끌림 (나머지는 밀어서 넘기기)
    const part = e.target.closest('.is-start') ? 'start' : e.target.closest('.is-stop') ? 'end' : 'both';
    grab = { row: held.row, box, part, x: e.clientX, by: 0, left: board.scrollLeft, pointer: e.pointerId };
    board.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.pointer) return;
    if (!moved && Math.abs(e.clientX - grab.x) < 5) return;
    if (!moved) { moved = true; grab.box.classList.add('is-moving'); }
    const box = board.getBoundingClientRect();
    if (e.clientX > box.right - 28) board.scrollLeft += 8; else if (e.clientX < box.left + 160 && board.scrollLeft) board.scrollLeft -= 8;
    grab.by = dayBy(e);
    preview();
  });
  const drop = (e) => {
    if (!grab || e.pointerId !== grab.pointer) return;
    const { row, part, by } = grab;
    grab = null;
    isHandled = true;
    if (!moved) { pick(row.id); return; }
    setTimeout(() => { moved = false; }, 0); // 뒤따르는 click 은 고르기가 아님
    focus();
    on.set(row.id, e.type === 'pointerup' ? dropped(row, part, by, now) : { start: row.start, end: row.end });
  };
  board.addEventListener('pointerup', drop);
  board.addEventListener('pointercancel', drop);
  board.addEventListener('click', (e) => { const id = !isHandled && e.target.closest('.gt-lane')?.parentNode.dataset.id; if (id) pick(id); }); // 막대 옆 빈 곳, 휴대폰에서 아직 안 고른 막대

  /** 고른 줄이 보이게 */
  function show(id) {
    const el = board.querySelector(`[data-id="${id}"]`);
    if (!el) return;
    const top = el.offsetTop - 8;
    const head = board.querySelector('.gt-head').offsetHeight;
    if (top < board.scrollTop) board.scrollTop = Math.max(0, top);
    else if (el.offsetTop + el.offsetHeight + head > board.scrollTop + board.clientHeight) board.scrollTop = el.offsetTop + el.offsetHeight + head - board.clientHeight + 8;
    const held = now.rows.get(id);
    if (!held) return;
    const nameWide = el.querySelector('.gt-name').offsetWidth;
    const [x1, x2] = [xOf(held.row.start), xOf(held.row.end + 1)];
    const room = board.clientWidth - nameWide;
    if (x1 < board.scrollLeft || x2 > board.scrollLeft + room) board.scrollLeft = Math.max(0, x2 - x1 > room - 40 ? x1 - 20 : x1 - (room - (x2 - x1)) / 2);
  }
  return { draw, show, get unit() { return now?.unit; } };
}
