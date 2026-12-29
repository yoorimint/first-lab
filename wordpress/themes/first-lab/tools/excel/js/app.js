// 화면 묶기: 할 일 고르기 → 파일 넣기 → 설정과 미리보기 → 저장
import { busy, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { pack } from '../../pdf/js/pack.js';
import { safeName } from '../../pdf/js/output.js';
import { gather, unpack } from './book.js';
import { textOf, numberOf, isDate } from './cells.js';
import { JOBS, arrange, num, stem } from './jobs.js';
import { openFile } from './libs.js';
import { SAMPLES } from './sample.js';
import { FIXES } from './tasks.js';
import { findHead, letter, same, toTable } from './table.js';
import { sheetNames, toCsv, toXlsx } from './write.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (text, onclick, className = '') => make('button', { type: 'button', textContent: text, onclick, className });
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const LOOK = 60; // 미리보기 줄 수
const MEMORY = 'fl-excel-settings'; // 다음 달에 같은 모양의 파일을 넣으면 그대로 쓰게

let job = 'join';
let files = []; // [{ name, kind, bytes, sheets, pick: 시트 번호 | 'all' }]
let set = {};
let finish = {}; // 열 차례·숨김·정렬
let two = [0, 1]; // 두 표짜리 일에서 고른 표
let result = null;
let made = false; // 저장하지 않은 결과가 있는지
let sample = false;
let undo = () => {};

/* ---------- 넣은 표 ---------- */
/** 시트를 표로. 제목 줄이나 합계 줄 설정이 같으면 다시 만들지 않음 */
function tableOf(sheet) {
  const key = `${sheet.head.row}|${sheet.head.lines}|${set.keepTotals ?? false}`;
  if (sheet.cache?.key !== key) sheet.cache = { key, table: toTable(sheet, { keepTotals: set.keepTotals }) };
  return sheet.cache.table;
}
const chosen = (file) => (file.pick === 'all' ? file.sheets : [file.sheets[file.pick]]);
const nameOf = (file, sheet) => (file.sheets.length > 1 ? `${stem(file.name)} ${sheet.name}` : stem(file.name));
const every = () => files.flatMap((file) => file.sheets.map((sheet) => ({ file, sheet, name: nameOf(file, sheet) })));

function parts() {
  if (JOBS[job].two) { const all = every(); return two.map((i) => all[i]).filter(Boolean).map(({ sheet, name }) => ({ name, sheet, ...tableOf(sheet) })); }
  return files.flatMap((file) => chosen(file).map((sheet) => ({ name: file.pick === 'all' && files.length === 1 ? sheet.name : file.pick === 'all' ? nameOf(file, sheet) : stem(file.name), sheet, ...tableOf(sheet) }))).filter((p) => p.rows.length || files.length === 1);
}

/** 시트가 여러 장일 때 무엇을 쓸지: 합치기에 파일이 하나면 모든 시트 */
function pickSheets() {
  for (const file of files) if (file.pick === undefined || file.auto) { file.auto = true; file.pick = job === 'join' && files.length === 1 && file.sheets.length > 1 ? 'all' : Math.max(0, file.sheets.findIndex((s) => !s.hidden)); }
  const all = every();
  const firsts = files.map((f) => all.findIndex((x) => x.file === f));
  two = files.length > 1 ? firsts.slice(0, 2) : [0, 1];
}

let last = {};
/** 지금 설정으로 셈한 것. 화면 한 번 그리는 동안 여러 번 물어도 한 번만 셈함 */
function work(list) {
  const key = JSON.stringify([job, set]);
  if (last.key !== key || last.list.length !== list.length || !list.every((p, i) => p.rows === last.list[i].rows && p.name === last.list[i].name)) last = { key, list, got: JOBS[job].run(list, set) };
  return last.got;
}

/* ---------- 지난 설정 ---------- */
const memory = () => { try { return JSON.parse(localStorage.getItem(MEMORY)) ?? {}; } catch { return {}; } };
const shape = (list) => `${job}|${[...new Set(list.flatMap((p) => p.cols.map(same)))].sort().join(',')}`;
function remember() {
  if (sample || JOBS[job].raw) return;
  const all = memory();
  const key = shape(parts());
  delete all[key];
  all[key] = { set, finish };
  try { localStorage.setItem(MEMORY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-30)))); } catch { /* 저장을 막아 둔 브라우저 */ }
}

/** 이 파일들에 맞는 처음 설정. 지난번에 저장한 것이 있으면 그것 */
let recalled = false;
function begin(useMemory = true) {
  set = {};
  finish = { order: [], hide: [], sort: null };
  recalled = false;
  const list = parts();
  if (JOBS[job].two && list.length < 2) return;
  set = JOBS[job].start(list, files);
  const old = useMemory && !sample && memory()[shape(list)];
  if (old) { set = { ...set, ...old.set }; finish = { ...finish, ...old.finish }; recalled = true; }
}

/* ---------- 열기 ---------- */
async function take(list) {
  if (!list.length) return;
  const wrong = [];
  const opened = await busy('파일을 읽는 중', async () => {
    const out = [];
    for (const file of list) { try { out.push(await openFile(file)); } catch (e) { wrong.push(reason(e)); } }
    return out;
  });
  if (!opened) return;
  if (wrong.length) toast(wrong.length > 1 ? `${wrong[0]} (읽지 못한 파일 ${wrong.length}개)` : wrong[0], false, 12000);
  if (!opened.length) return;
  if (sample) { files = []; sample = false; }
  files.push(...opened);
  open();
}

function open(useMemory) {
  pickSheets();
  begin(useMemory);
  $('start').hidden = $('ready').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('job').value = job;
  made = true;
  draw();
  $('work').scrollIntoView({ block: 'start' });
}

function useSample() {
  sample = true;
  files = SAMPLES[job]().map((f) => ({ ...f, sheets: f.sheets.map((s) => ({ ...s, head: findHead(s) })) }));
  open(false);
}

function home() {
  files = [];
  made = sample = false;
  $('start').hidden = false;
  for (const id of ['ready', 'work', 'bar']) $(id).hidden = true;
  $('start').scrollIntoView({ block: 'start' });
}

function choose(name) {
  job = name;
  $('readyTitle').textContent = JOBS[job].label;
  $('readyHow').textContent = JOBS[job].how;
  $('start').hidden = true;
  $('ready').hidden = false;
  $('ready').scrollIntoView({ block: 'start' });
}

/* ---------- 그리기 ---------- */
function draw() {
  drawFiles();
  drawOptions();
  drawResult();
}
const change = (next) => { Object.assign(set, next); made = true; draw(); };
const arrangeBy = (next) => { Object.assign(finish, next); made = true; draw(); };

const choice = (label, list, value, onchange) => {
  const select = make('select', { onchange: () => onchange(select.value) }, ...list.map(([v, text]) => make('option', { value: v, textContent: text })));
  select.value = String(value);
  return make('label', { className: 'pt-field' }, label, select);
};
const tick = (label, checked, onchange, note = '') => {
  const input = make('input', { type: 'checkbox', checked, onchange: () => onchange(input.checked) });
  return make('label', { className: 'pt-choice' }, input, make('span', {}, label, ...(note ? [make('small', { textContent: note })] : [])));
};
const radio = (name, label, list, value, onchange) => make('fieldset', {}, make('legend', { textContent: label }), ...list.map(([v, text]) => make('label', { className: 'pt-choice' }, make('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), make('span', { textContent: text }))));
const chips = (label, cols, on, onchange) => make('fieldset', { className: 'xl-chips' }, make('legend', { textContent: label }), make('div', {}, ...cols.map((c) => {
  const yes = on.some((x) => same(x) === same(c));
  const chip = button(c, () => onchange(yes ? on.filter((x) => same(x) !== same(c)) : [...on, c]));
  chip.setAttribute('aria-pressed', yes);
  return chip;
})));

function headButton(sheet) {
  const { row, lines } = sheet.head;
  return button(row < 0 ? '열 이름 없음' : `열 이름: ${row + 1}${lines > 1 ? `~${row + lines}` : ''}번째 줄`, () => openHead(sheet), 'xl-small');
}

function drawFiles() {
  const isTwo = JOBS[job].two;
  if (isTwo) {
    const all = every();
    const rows = isTwo.map((label, side) => make('li', {}, choice(label, all.map(({ file, sheet }, i) => [i, file.sheets.length > 1 ? `${file.name} (${sheet.name})` : file.name]).concat(all[two[side]] ? [] : [['', '파일을 넣어 주세요']]), all[two[side]] ? two[side] : '', (v) => { two[side] = Number(v); if (two[0] === two[1] && all.length > 1) two[1 - side] = (two[side] + 1) % all.length; begin(); draw(); }), ...(all[two[side]] ? [make('div', { className: 'xl-row' }, make('span', { textContent: `${num(tableOf(all[two[side]].sheet).rows.length)}줄` }), headButton(all[two[side]].sheet))] : [button(`${label} 파일 넣기`, () => $('file').click(), 'pt-main')])));
    if (all.length > 1) rows.push(make('li', {}, button('두 표 서로 바꾸기', () => { two.reverse(); begin(); draw(); }, 'xl-small')));
    $('files').replaceChildren(...rows);
    return;
  }
  $('files').replaceChildren(...files.map((file, i) => {
    const sheets = chosen(file);
    const lines = JOBS[job].raw ? '' : `${num(sheets.reduce((n, s) => n + tableOf(s).rows.length, 0))}줄`;
    const tools = [];
    if (file.sheets.length > 1 && !JOBS[job].raw) {
      const pick = make('select', { ariaLabel: `${file.name} 시트`, onchange: () => { file.pick = pick.value === 'all' ? 'all' : Number(pick.value); file.auto = false; begin(); draw(); } }, make('option', { value: 'all', textContent: `모든 시트 (${file.sheets.length}장)` }), ...file.sheets.map((s, n) => make('option', { value: n, textContent: `${s.name}${s.hidden ? ' (숨긴 시트)' : ''}` })));
      pick.value = String(file.pick);
      tools.push(pick);
    }
    if (!JOBS[job].raw && sheets.length === 1) tools.push(headButton(sheets[0]));
    if (files.length > 1) {
      if (i) tools.push(button('위로', () => { files.splice(i - 1, 0, ...files.splice(i, 1)); draw(); }, 'xl-small'));
      tools.push(button('빼기', () => { files.splice(i, 1); pickSheets(); begin(); draw(); }, 'xl-small'));
    }
    return make('li', {}, make('b', { textContent: file.name }), make('div', { className: 'xl-row' }, make('span', { textContent: lines || `시트 ${file.sheets.length}장` }), ...tools));
  }));
}

function drawOptions() {
  const box = $('options');
  const open = box.querySelector('details')?.open;
  box.replaceChildren();
  const list = parts();
  if (JOBS[job].two && list.length < 2) return;
  if (job === 'split') {
    const cols = work(list).table.cols;
    const sheets = files.length === 1 && files[0].sheets.length > 1;
    box.append(choice('무엇이 같은 줄끼리 모을까요?', [...cols.map((c) => [c, c]), ['*every', '몇 줄마다 나누기'], ...(sheets ? [['*sheets', '시트마다 파일 하나씩']] : [])], set.sheets ? '*sheets' : set.every ? '*every' : cols.find((c) => same(c) === same(set.by)) ?? cols[0], (v) => change({ every: v === '*every' ? 100 : 0, sheets: v === '*sheets', ...(v[0] === '*' ? {} : { by: v }) })));
    if (set.every) { const input = make('input', { type: 'number', min: 1, value: set.every, inputMode: 'numeric', onchange: () => change({ every: Math.max(1, Math.floor(Number(input.value)) || 100) }) }); box.append(make('label', { className: 'pt-field' }, '몇 줄씩', input)); }
    if (!set.sheets) box.append(radio('form', '어떻게 저장할까요?', [['sheets', '한 파일에 시트로 나눠서'], ['files', '파일을 따로따로 (압축 파일로)']], set.form, (form) => change({ form })));
  }
  if (job === 'lookup') {
    const [a, b] = list;
    box.append(choice(`'${a.name}'에서 견줄 열`, a.cols.map((c) => [c, c]), a.cols.find((c) => same(c) === same(set.left)), (left) => change({ left })), choice(`'${b.name}'에서 견줄 열`, b.cols.map((c) => [c, c]), b.cols.find((c) => same(c) === same(set.right)), (right) => change({ right })), chips('가져올 열', b.cols.filter((c) => same(c) !== same(set.right)), set.take, (take) => change({ take })));
  }
  if (job === 'compare') {
    const [a, b] = list;
    box.append(choice('같은 줄인지 무엇으로 알아볼까요?', b.cols.map((c) => [c, c]), b.cols.find((c) => same(c) === same(set.right)), (right) => change({ right, left: a.cols.find((c) => same(c) === same(right)) ?? set.left })), tick('달라진 줄만 보기', set.only, (only) => change({ only })));
  }
  if (job === 'dedupe') {
    const { cols } = list.length > 1 ? JOBS.join.run(list, set).table : list[0];
    box.append(chips('무엇이 같으면 겹친 줄인가요?', cols.filter((c) => c !== '파일' || list.length < 2), set.by, (by) => change({ by })), radio('last', '겹치면 어느 줄을 남길까요?', [['first', '먼저 나온 줄'], ['last', '나중에 나온 줄']], set.last ? 'last' : 'first', (v) => change({ last: v === 'last' })));
  }
  if (job === 'tidy') {
    const { count } = work(list).table;
    box.append(...FIXES.map(([key, label]) => tick(label, set.use.includes(key), (on) => change({ use: on ? [...set.use, key] : set.use.filter((k) => k !== key) }), count[key] ? ` ${num(count[key])}칸` : ' 고칠 칸 없음')));
  }
  if (job === 'convert') box.append(radio('type', '무엇으로 바꿀까요?', [['xlsx', '엑셀 (XLSX)'], ['csv', 'CSV (다른 프로그램에 올릴 때)']], set.type, (type) => change({ type })));
  if (JOBS[job].raw || set.sheets) return;
  if (list.length > 1 && !JOBS[job].two) box.append(tick('어느 파일에서 왔는지 적기', Boolean(set.source), (source) => change({ source })));
  const totals = list.reduce((n, p) => n + p.totals, 0);
  if (totals || set.keepTotals) box.append(tick('합계 줄은 빼기', !set.keepTotals, (off) => change({ keepTotals: !off }), totals ? ` ${num(totals)}줄 뺐어요` : ''));
  const more = columnBox(list);
  if (more) { more.open = Boolean(open); box.append(more); }
}

/** 열 차례·이름·숨기기·정렬 */
function columnBox(list) {
  const { table } = work(list);
  const names = arrange(table, { order: finish.order }).cols;
  const hidden = (c) => finish.hide.some((h) => same(h) === same(c));
  const rows = names.map((c, i) => {
    const up = button('▲', () => { const order = [...names]; order.splice(i - 1, 0, ...order.splice(i, 1)); arrangeBy({ order }); }, 'xl-small');
    up.disabled = !i;
    up.setAttribute('aria-label', `${c} 앞으로`);
    const name = make('input', { type: 'text', value: finish.names?.[c] ?? c, ariaLabel: `${c} 열 이름`, onchange: () => arrangeBy({ names: { ...finish.names, [c]: name.value.trim() || c } }) });
    const show = make('input', { type: 'checkbox', checked: !hidden(c), ariaLabel: `${c} 넣기`, onchange: () => arrangeBy({ hide: show.checked ? finish.hide.filter((h) => same(h) !== same(c)) : [...finish.hide, c] }) });
    return make('li', {}, show, name, up);
  });
  const sort = make('div', { className: 'xl-sort' }, choice('줄 순서', [['', '원래 순서대로'], ...names.flatMap((c) => [[`+${c}`, `${c} 작은 것부터 (가나다)`], [`-${c}`, `${c} 큰 것부터`]])], finish.sort ? `${finish.sort.down ? '-' : '+'}${finish.sort.col}` : '', (v) => arrangeBy({ sort: v ? { col: v.slice(1), down: v[0] === '-' } : null })));
  return make('details', { className: 'xl-columns' }, make('summary', { textContent: '열 이름·차례·정렬 바꾸기' }), sort, make('ol', {}, ...rows));
}

/** 설정대로 만든 결과 → { table, pieces, extra, say, notes, was, plainMarks } */
function compute() {
  const list = parts();
  if (JOBS[job].two && list.length < 2) return { say: `'${JOBS[job].two[1]}'가 될 파일을 하나 더 넣어 주세요.`, notes: [] };
  if (JOBS[job].raw) return raw();
  if (set.sheets) return { ...raw(), say: `시트 ${files[0].sheets.length}장을 파일로 하나씩 나눠요. 색과 차트는 그대로예요.` };
  const got = work(list);
  const named = (t) => ({ ...t, cols: t.cols.map((c) => finish.names?.[c] ?? c) });
  const table = arrange(got.table, finish);
  const notes = [...(got.notes ?? [])];
  const empty = list.reduce((n, p) => n + p.sheet.empty, 0);
  if (empty) notes.push({ text: `수식의 계산값이 저장되지 않은 칸이 ${num(empty)}개 있어 빈칸으로 나와요. 엑셀에서 그 파일을 열어 저장한 뒤 다시 넣으면 채워져요.` });
  if (job === 'join' && list.length === 1) notes.unshift({ text: '파일이 하나뿐이에요. 합칠 파일을 더 넣어 주세요.', button: '파일 더 넣기', click: () => $('file').click() });
  if (recalled) notes.unshift({ text: '지난번에 저장할 때 쓴 설정을 그대로 썼어요.', button: '처음 설정으로', click: () => { begin(false); draw(); } });
  return { ...got, table: named(table), raw: table, pieces: got.pieces?.map((p) => named(arrange(p, finish))), notes, was: got.was && !finish.hide.length && !finish.order.length ? got.was : undefined };
}

function raw() {
  const kinds = files.flatMap((f) => f.sheets.filter((s) => !s.hidden).map((s) => ({ file: f, sheet: s })));
  const names = sheetNames(kinds.map(({ file, sheet }) => (file.sheets.length > 1 && files.length > 1 ? `${stem(file.name)} ${sheet.name}` : files.length > 1 ? stem(file.name) : sheet.name)));
  const rough = files.filter((f) => f.kind !== 'xlsx' && f.kind !== 'made').length;
  return {
    list: kinds.map((k, i) => ({ ...k, name: names[i] })),
    say: job === 'gather' ? `파일 ${num(files.length)}개의 시트 ${num(kinds.length)}장을 한 파일에 모아요.` : job === 'convert' ? `파일 ${num(files.length)}개를 ${set.type === 'csv' ? 'CSV' : '엑셀(XLSX)'}로 바꿔요.` : '',
    notes: job === 'gather' && rough ? [{ text: `XLS·CSV 파일 ${num(rough)}개는 색과 차트를 옮길 수 없어 내용만 담아요.` }] : [],
  };
}

function drawResult() {
  try { result = compute(); } catch (e) { console.warn(e); result = { say: reason(e), notes: [], broken: true }; }
  const { table, pieces, list } = result;
  $('sum').textContent = `${sample ? '예시예요. ' : ''}${result.say}`;
  $('notes').replaceChildren(...result.notes.map((n) => make('p', { className: 'pt-cut' }, make('span', { textContent: n.text }), ...(n.button ? [' ', button(n.button, () => (n.click ? n.click() : change(n.act)))] : []))));
  $('scroll').hidden = !(table || list);
  $('table').replaceChildren();
  $('rest').textContent = '';
  $('save').disabled = result.broken || !(table?.rows.length || list?.length) || (job === 'lookup' && !set.take.length) || (job === 'join' && parts().length < 2);
  $('save').textContent = pieces && set.form === 'files' ? `파일 ${num(pieces.length)}개로 저장하기` : job === 'convert' && set.type === 'csv' ? 'CSV로 저장하기' : '엑셀로 저장하기';
  $('chain').hidden = !table;
  $('add').textContent = sample ? '내 파일 넣기' : '파일 더 넣기';
  if (pieces) drawPieces(pieces);
  else if (table) drawTable(table);
  else if (list) $('table').append(head(['시트 이름', '원래 파일', '줄 수']), make('tbody', {}, ...list.slice(0, LOOK).map(({ name, file, sheet }) => make('tr', {}, ...[name, file.name, num(sheet.grid.length)].map((t) => make('td', { textContent: t }))))));
}
const head = (cols) => make('thead', {}, make('tr', {}, ...cols.map((c) => make('th', { textContent: c, scope: 'col' }))));

function drawPieces(pieces) {
  $('table').append(head([set.every ? '차례' : set.by, '줄 수', '첫 줄 내용']), make('tbody', {}, ...pieces.slice(0, 200).map((p) => make('tr', {}, make('td', { textContent: p.name }), make('td', { className: 'is-number', textContent: num(p.rows.length) }), make('td', { textContent: p.rows[0].map(textOf).filter(Boolean).slice(0, 5).join(' · ') })))));
}

function drawTable(table) {
  $('table').append(head(table.cols), make('tbody', {}, ...table.rows.slice(0, LOOK).map((row, r) => {
    const marks = table.marks?.get(r);
    return make('tr', {}, ...table.cols.map((_, c) => {
      const cell = row[c];
      const td = make('td', { textContent: typeof cell === 'number' ? (Number.isInteger(cell) ? String(cell) : String(Number(cell.toPrecision(12)))) : textOf(cell) });
      if (numberOf(cell) !== null && !isDate(cell)) td.className = 'is-number';
      if (marks && (marks === 'all' || marks.includes(c))) td.classList.add('is-marked');
      const old = result.was?.(row, c);
      if (old !== undefined) td.prepend(make('del', { textContent: textOf(old) || '빈칸' }), ' ');
      return td;
    }));
  })));
  if (table.rows.length > LOOK) $('rest').textContent = `앞의 ${LOOK}줄만 보여 드려요. 저장하면 ${num(table.rows.length)}줄이 모두 들어가요.`;
}

/* ---------- 제목 줄 고르기 ---------- */
let heading = null; // { sheet, row }
function openHead(sheet) {
  heading = { sheet, row: sheet.head.row };
  $('headLines').value = String(sheet.head.lines);
  const show = () => $('headTable').replaceChildren(make('tbody', {}, ...sheet.grid.slice(0, 20).map((row, r) => {
    const tr = make('tr', { className: r >= heading.row && heading.row >= 0 && r < heading.row + Number($('headLines').value) ? 'is-picked' : '', onclick: () => { heading.row = r; show(); } }, make('th', { scope: 'row' }, button(`${r + 1}`, () => {}, 'xl-small')), ...Array.from({ length: Math.min(12, row.length) }, (_, c) => make('td', { textContent: textOf(row[c]) })));
    tr.querySelector('button').setAttribute('aria-label', `${r + 1}번째 줄`);
    return tr;
  })));
  $('headLines').onchange = show;
  show();
  $('headBox').showModal();
}
function setHead(row) {
  const lines = Number($('headLines').value);
  const before = heading.sheet.grid[heading.sheet.head.row]?.map(textOf).join('|');
  const alikeSheets = files.flatMap((f) => f.sheets).filter((s) => s === heading.sheet || (row >= 0 && s.head.row === heading.sheet.head.row && s.grid[s.head.row]?.map(textOf).join('|') === before));
  for (const s of alikeSheets) s.head = { row, lines }; // 같은 모양의 다른 파일도 같이
  $('headBox').close();
  begin();
  draw();
}

/* ---------- 저장 ---------- */
const today = () => new Date().toLocaleDateString('sv-SE');
const xlsxFile = (name, bytes) => ({ name: `${name}.xlsx`, blob: new Blob([bytes], { type: XLSX_TYPE }) });
const csvFile = (name, rows) => ({ name: `${name}.csv`, blob: new Blob([toCsv(rows)], { type: 'text/csv' }) });
const clean = (name) => safeName(name.slice(0, 60)); // 파일 이름에 못 쓰는 글자
/** 이름이 겹치면 번호를 붙임 (압축 파일 안에서 덮이지 않게) */
const apart = (list) => { const seen = new Map(); return list.map((f) => { const n = (seen.get(f.name) ?? 0) + 1; seen.set(f.name, n); return n > 1 ? { ...f, name: f.name.replace(/(\.[^.]+)$/, `_${n}$1`) } : f; }); };

/** 시트를 원래 모양대로 옮길 수 있게 엶. 안 되면 내용만 새로 적음 */
async function packages(list) {
  const books = [];
  for (const { file, sheet, name } of list) {
    let last = books.at(-1);
    if (last?.file !== file) {
      const whole = file.kind === 'xlsx' ? await unpack(file.bytes) : null;
      last = { file, book: whole ?? await unpack(await toXlsx(file.sheets.map((s) => ({ name: s.name, grid: s.grid, merges: s.merges })))), rough: !whole, picks: [] };
      books.push(last);
    }
    const index = last.book.sheets.findIndex((s) => s.name === sheet.name);
    last.picks.push({ index: index < 0 ? file.sheets.indexOf(sheet) : index, name });
  }
  return books;
}

async function build() {
  const day = today();
  if (set.sheets) {
    const out = [];
    for (const item of result.list) { const [book] = await packages([item]); out.push(xlsxFile(clean(`${stem(item.file.name)}_${item.name}`), (await gather([book])).bytes)); }
    return pack(`시트별파일_${day}`, apart(out));
  }
  if (job === 'gather') {
    const books = await packages(result.list);
    const { bytes, names, lost } = await gather(books);
    const rough = books.filter((b) => b.rough && b.file.kind === 'xlsx').map((b) => b.file.name);
    return [{ ...xlsxFile(`모은파일_${day}`, bytes), note: `시트 ${names.length}장${lost ? `. 다른 시트나 파일을 보던 수식 ${num(lost)}개는 지금 값으로 바꿨어요` : ''}${rough.length ? `. ${rough[0]}은 색을 옮기지 못해 내용만 담았어요` : ''}` }];
  }
  if (job === 'convert') {
    const out = [];
    for (const file of files) {
      const sheets = file.sheets.filter((s) => !s.hidden);
      if (set.type === 'csv') sheets.forEach((s) => out.push(csvFile(clean(sheets.length > 1 ? `${stem(file.name)}_${s.name}` : stem(file.name)), s.grid)));
      else out.push(xlsxFile(clean(stem(file.name)), await toXlsx(sheets.map((s) => { const t = toTable(s, { keepTotals: true }); return s.head.row === 0 && s.head.lines === 1 && !s.merges.length ? { name: s.name, ...t } : { name: s.name, grid: s.grid, merges: s.merges }; }))));
    }
    return out.length === 1 ? out : pack(`바꾼파일_${day}`, apart(out));
  }
  const { table, pieces, extra = [] } = result;
  const name = clean(files.length === 1 && !JOBS[job].two ? `${stem(files[0].name)}_${JOBS[job].file}` : `${JOBS[job].file}_${day}`);
  if (pieces && set.form === 'files') {
    const out = [];
    for (const p of pieces) out.push(xlsxFile(clean(p.name), await toXlsx([p])));
    return pack(name, apart(out));
  }
  const sheets = pieces ?? [{ name: JOBS[job].file, ...table, marks: result.plainMarks ? undefined : table.marks }, ...extra];
  return [{ ...xlsxFile(name, await toXlsx(sheets)), note: pieces ? `시트 ${num(pieces.length)}장` : `${num(table.rows.length)}줄` }];
}

async function save() {
  const files_ = await busy('파일을 만드는 중', async () => { await new Promise((ok) => { setTimeout(ok, 30); }); return build(); });
  if (!files_) return;
  remember();
  made = false;
  showResult(files_, { save: true });
}

/* ---------- 이어서 하기 ---------- */
function chain(name) {
  const { table } = result;
  const before = { files, job, set, finish, two, sample };
  undo = () => { ({ files, job, set, finish, two, sample } = before); $('job').value = job; draw(); };
  files = [{ name: `${JOBS[job].file}.xlsx`, kind: 'made', sheets: [{ name: '표', hidden: false, grid: [table.cols, ...table.rows], merges: [], empty: 0, head: { row: 0, lines: 1 } }] }];
  sample = false;
  job = name;
  $('next').close();
  open();
  toast('만든 결과로 이어서 해요', true);
}

/* ---------- 이벤트 ---------- */
setupUi({ undo: () => undo(), saved: () => { made = false; } });
$('job').append(...Object.entries(JOBS).map(([key, { label }]) => make('option', { value: key, textContent: label })));
$('nextList').append(...[['dedupe'], ['split'], ['lookup'], ['tidy'], ['convert', 'CSV로 바꾸기']].map(([key, label]) => button(label ?? JOBS[key].label, () => chain(key))));
root.querySelectorAll('[data-job]').forEach((b) => b.addEventListener('click', () => { choose(b.dataset.job); $('file').click(); }));
$('choose').addEventListener('click', () => $('file').click());
$('sample').addEventListener('click', useSample);
$('other').addEventListener('click', home);
$('add').addEventListener('click', () => $('file').click());
$('job').addEventListener('change', () => { job = $('job').value; if (sample) { useSample(); return; } pickSheets(); begin(); draw(); });
$('reset').addEventListener('click', () => {
  if (files.length && made && !sample) {
    const before = files;
    home();
    undo = () => { files = before; open(); };
    toast('넣은 파일을 비웠어요', true);
  } else home();
});
$('file').addEventListener('change', (e) => { const list = [...e.target.files]; e.target.value = ''; take(list); });
$('save').addEventListener('click', save);
$('chain').addEventListener('click', () => $('next').showModal());
$('nextCancel').addEventListener('click', () => $('next').close());
$('headNone').addEventListener('click', () => setHead(-1));
$('headCancel').addEventListener('click', () => $('headBox').close());
$('headDone').addEventListener('click', () => setHead(heading.row));
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); take([...e.dataTransfer.files]); });
addEventListener('beforeunload', (e) => { if (made && files.length && !sample) e.preventDefault(); });
root.classList.add('is-ready');
