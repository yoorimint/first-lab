// 화면 묶기: 할 일 고르기 → 파일 넣기 → 설정과 미리보기 → 저장
import { askOptions, askPassword, busy, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { pack } from '../../pdf/js/pack.js';
import { safeName } from '../../pdf/js/output.js';
import { gather, unpack } from './book.js';
import { isDate, numberOf, textOf } from './cells.js';
import { JOBS, SOURCE, arrange, num, stem, totals } from './jobs.js';
import { openFile } from './libs.js';
import { button, chips, choice, head, keepFocus, line, make, radio, tick } from './parts.js';
import { SAMPLES } from './sample.js';
import { FIXES, renamer } from './tasks.js';
import { findHead, same, toTable } from './table.js';
import { sheetNames, toCsv, toXlsx } from './write.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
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
let left = []; // 읽지 못해 뺀 파일 안내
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
  const list = files.flatMap((file) => chosen(file).map((sheet) => ({ name: file.pick === 'all' && files.length === 1 ? sheet.name : file.pick === 'all' ? nameOf(file, sheet) : stem(file.name), sheet, ...tableOf(sheet) })));
  const used = list.filter((p) => p.rows.length);
  return (used.length ? used : list.slice(0, 1)).map((p, i, all) => { const n = all.slice(0, i).filter((q) => q.name === p.name).length; return n ? { ...p, name: `${p.name} (${n + 1})` } : p; }); // 이름이 같은 파일 가르기
}

/** 내용이 있는 첫 시트. 웹페이지로 된 파일은 조회 조건 같은 작은 표가 앞에 있어 가장 긴 표 */
function mainSheet({ kind, sheets }) {
  const sizes = sheets.map((s) => (s.hidden ? -1 : tableOf(s).rows.length));
  return Math.max(0, kind === 'html' ? sizes.indexOf(Math.max(...sizes)) : sizes.findIndex((n) => n > 0));
}

/** 시트가 여러 장일 때 무엇을 쓸지: 합치기에 파일이 하나면 모든 시트 */
function pickSheets() {
  for (const file of files) if (file.pick === undefined || file.auto) { file.auto = true; file.pick = job === 'join' && files.length === 1 && file.sheets.length > 1 ? 'all' : mainSheet(file); }
  const all = every();
  const firsts = files.map((f) => all.findIndex((x) => x.sheet === f.sheets[mainSheet(f)]));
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
    for (const file of list) { try { const book = await openFile(file, askPassword); if (book) out.push(book); } catch (e) { wrong.push(reason(e)); } }
    return out;
  });
  if (!opened) return;
  left = wrong; // 결과 위에 남겨 둠
  if (!opened.length) { if (wrong.length) toast(wrong.length > 1 ? `${wrong[0]} (읽지 못한 파일 ${wrong.length}개)` : wrong[0], false, 12000); if (files.length) draw(); return; }
  if (sample) { files = []; sample = false; }
  const keep = files.length > 0 && !JOBS[job].two && !JOBS[job].raw; // 파일을 더 넣어도 고쳐 둔 것은 그대로
  files.push(...opened);
  open({ keep });
}

function open({ keep = false, useMemory = true } = {}) {
  pickSheets();
  if (!keep) begin(useMemory);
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
  open({ useMemory: false });
}

function home() {
  files = [];
  left = [];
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
  keepFocus([$('files'), $('options'), $('notes')], $('scroll'), () => {
    drawResult();
    drawFiles();
    drawOptions();
  });
}
const change = (next) => { Object.assign(set, next); made = true; draw(); };
const arrangeBy = (next) => { Object.assign(finish, next); made = true; draw(); };

/** 열 이름 바꾸기. 다른 열과 같아지면 한 열로 모임 */
function setName(from, to) {
  if (from === to) return;
  const before = { set, finish };
  const merged = result.base.cols.some((c) => same(c) === same(to) && same(c) !== same(from));
  const now = renamer(set.rename);
  const names = [...new Set([SOURCE, ...(JOBS[job].two ? work(parts()).table.cols : parts().flatMap((p) => p.cols))])];
  const swap = (c) => (same(c ?? '') === same(from) ? to : c);
  set = { ...set, rename: { ...set.rename, ...Object.fromEntries(names.filter((c) => same(now(c)) === same(from)).map((c) => [c, to])) }, ...(job === 'split' ? { by: swap(set.by) } : job === 'dedupe' ? { by: set.by.map(swap) } : {}) };
  finish = { order: finish.order.map(swap), hide: finish.hide.map(swap), sort: finish.sort && { ...finish.sort, col: swap(finish.sort.col) } };
  made = true;
  draw();
  if (merged && result.base.cols.filter((c) => same(c) === same(to)).length === 1 && !result.base.cols.some((c) => c.startsWith(`${to} (`))) {
    undo = () => { ({ set, finish } = before); draw(); };
    toast(`'${to}' 열에 합쳤어요`, true);
  }
}

function headButton(sheet) {
  const it = button(sheet.head.row < 0 ? '열 이름 없음' : '열 이름 줄 고치기', () => openHead(sheet), 'xl-small');
  if (sheet.head.row >= 0) it.title = `지금은 ${sheet.head.row + 1}번째 줄을 열 이름으로 읽어요`;
  return it;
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
      tools.push(button('빼기', () => { files.splice(i, 1); pickSheets(); if (JOBS[job].two) begin(); draw(); }, 'xl-small'));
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
    box.append(chips('무엇이 같으면 겹친 줄인가요?', work(list).table.cols.filter((c) => c !== SOURCE || list.length < 2), set.by, (by) => change({ by })), radio('last', '겹치면 어느 줄을 남길까요?', [['first', '먼저 나온 줄'], ['last', '나중에 나온 줄']], set.last ? 'last' : 'first', (v) => change({ last: v === 'last' })));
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
  if (!result.base) return;
  if (job !== 'split') box.append(sortBox());
  const more = columnBox();
  more.open = Boolean(open);
  box.append(more);
}

/** 열에 든 것에 맞는 말로: 가나다순, 작은 것부터, 오래된 날부터 */
function sortWords(table, c) {
  const some = table.rows.slice(0, 200).map((r) => r[c]).filter((v) => textOf(v).trim());
  if (some.length && some.every(isDate)) return ['오래된 날부터', '최근 날부터'];
  return some.filter((v) => numberOf(v) !== null).length > some.length / 2 ? ['작은 것부터', '큰 것부터'] : ['가나다순', '가나다 거꾸로'];
}
function sortBox() {
  const list = result.base.cols.flatMap((c, i) => sortWords(result.base, i).map((word, n) => [`${n ? '-' : '+'}${c}`, `${c}: ${word}`]));
  return choice('줄 순서', [['', '원래 순서대로'], ...list], finish.sort ? `${finish.sort.down ? '-' : '+'}${finish.sort.col}` : '', (v) => arrangeBy({ sort: v ? { col: v.slice(1), down: v[0] === '-' } : null }));
}

/** 열 이름·차례·숨기기 */
function columnBox() {
  const names = arrange(result.base, { order: finish.order }).cols;
  const hidden = (c) => finish.hide.some((h) => same(h) === same(c));
  const rows = names.map((c, i) => {
    const up = button('▲', () => { const order = [...names]; order.splice(i - 1, 0, ...order.splice(i, 1)); arrangeBy({ order }); }, 'xl-small');
    up.disabled = !i;
    up.setAttribute('aria-label', `${c} 앞으로`);
    const name = make('input', { type: 'text', value: c, ariaLabel: `${c} 열 이름`, onchange: () => { const to = name.value.trim(); if (to) setName(c, to); else name.value = c; } });
    const show = make('input', { type: 'checkbox', checked: !hidden(c), ariaLabel: `${c} 넣기`, onchange: () => arrangeBy({ hide: show.checked ? finish.hide.filter((h) => same(h) !== same(c)) : [...finish.hide, c] }) });
    return make('li', {}, show, name, up);
  });
  return make('details', { className: 'xl-columns' }, make('summary', { textContent: '열 이름·차례 바꾸기' }), make('p', { className: 'pt-hint', textContent: '이름을 다른 열과 똑같이 적으면 한 열로 합쳐져요. 체크를 끄면 그 열은 빠져요.' }), make('ol', {}, ...rows));
}

/** 설정대로 만든 결과 → { base: 열 이름까지 바꾼 표, table: 보여 줄 표, pieces, extra, say, notes, was } */
function compute() {
  const list = parts();
  if (JOBS[job].two && list.length < 2) return { say: `'${JOBS[job].two[1]}'가 될 파일을 하나 더 넣어 주세요.`, notes: [] };
  if (JOBS[job].raw) return raw();
  if (set.sheets) { const got = raw(); return { ...got, say: `시트 ${got.list.length}장을 파일로 하나씩 나눠요. 색과 차트는 그대로예요.` }; }
  const got = work(list);
  const base = JOBS[job].two && set.rename ? { ...got.table, cols: distinct(got.table.cols.map(renamer(set.rename))) } : got.table;
  const notes = [...(got.notes ?? [])];
  const empty = list.reduce((n, p) => n + p.sheet.empty, 0);
  if (empty) notes.push({ text: `수식의 계산값이 저장되지 않은 칸이 ${num(empty)}개 있어 빈칸으로 나와요. 엑셀에서 그 파일을 열어 저장한 뒤 다시 넣으면 채워져요.` });
  const bare = JOBS[job].two ? [] : files.filter((f) => chosen(f).every((s) => !tableOf(s).rows.length));
  if (bare.length && files.length > 1) notes.push({ text: `제목 줄 아래에 내용이 없어서 뺀 파일: ${bare.map((f) => f.name).join(', ')}` });
  if (job === 'join' && list.length === 1) notes.unshift({ text: '합칠 표가 하나뿐이에요. 합칠 파일을 더 넣어 주세요.', button: '파일 더 넣기', click: () => $('file').click() });
  if (recalled) notes.unshift({ text: '지난번에 저장할 때 쓴 설정을 그대로 썼어요.', button: '처음 설정으로', click: () => { begin(false); draw(); } });
  const plain = !finish.hide.length && !finish.order.length && !set.rename;
  return { ...got, base, table: arrange(base, finish), pieces: got.pieces?.map((p) => arrange(p, finish)), notes, was: plain ? got.was : undefined };
}
/** 두 표짜리 일에서 이름이 같아진 열은 번호를 붙여 가름 */
const distinct = (names) => names.map((c, i) => { const n = names.slice(0, i).filter((x) => same(x) === same(c)).length; return n ? `${c} (${n + 1})` : c; });

function raw() {
  const kinds = files.flatMap((f) => f.sheets.filter((s) => !s.hidden).map((s) => ({ file: f, sheet: s })));
  const names = sheetNames(kinds.map(({ file, sheet }) => ((job === 'gather' && sheet.title) || (file.sheets.length > 1 && files.length > 1 ? `${stem(file.name)} ${sheet.name}` : files.length > 1 ? stem(file.name) : sheet.name))));
  const hidden = files.reduce((n, f) => n + f.sheets.filter((s) => s.hidden).length, 0);
  const rough = files.filter((f) => f.kind !== 'xlsx' && f.kind !== 'made').length;
  return {
    list: kinds.map((k, i) => ({ ...k, name: names[i], retitle: job === 'gather' ? (to) => { k.sheet.title = to; draw(); } : null })),
    say: job === 'gather' ? `파일 ${num(files.length)}개의 시트 ${num(kinds.length)}장을 한 파일에 모아요.` : job === 'convert' ? `파일 ${num(files.length)}개를 ${set.type === 'csv' ? 'CSV' : '엑셀(XLSX)'}로 바꿔요.` : '',
    notes: [
      ...(job !== 'convert' && rough ? [{ text: `XLS·CSV 파일 ${num(rough)}개는 색과 차트를 옮길 수 없어 내용만 담아요.` }] : []),
      ...(hidden ? [{ text: `숨긴 시트 ${num(hidden)}장은 빼고 담아요.` }] : []),
    ],
  };
}

function drawResult() {
  try { result = compute(); } catch (e) { console.warn(e); result = { say: reason(e), notes: [], broken: true }; }
  result.notes.unshift(...left.map((text) => ({ text, button: '확인', click: () => { left = left.filter((x) => x !== text); draw(); } })));
  const { table, pieces, list } = result;
  $('sum').textContent = `${sample ? '예시예요. ' : ''}${result.say}`;
  $('notes').replaceChildren(...result.notes.map((n) => make('p', { className: 'pt-cut' }, make('span', { textContent: n.text }), ...(n.button ? [' ', button(n.button, () => (n.click ? n.click() : change(n.act)))] : []))));
  $('scroll').hidden = !(table || list);
  $('table').replaceChildren();
  $('rest').textContent = $('totals').textContent = '';
  $('dropped').hidden = true;
  $('save').disabled = result.broken || !(table?.rows.length || list?.length) || (job === 'lookup' && !set.take.length) || (job === 'join' && parts().length < 2);
  $('save').textContent = pieces ? '나눠서 저장하기' : set.sheets ? '파일로 나눠 저장하기' : job === 'convert' && set.type === 'csv' ? 'CSV로 저장하기' : '엑셀로 저장하기';
  $('chain').hidden = !table;
  $('add').textContent = sample ? '내 파일 넣기' : '파일 더 넣기';
  if (pieces) drawPieces(pieces);
  else if (table) drawTable(table);
  else if (list?.length === 1 && job === 'convert') $('table').append(make('tbody', {}, ...list[0].sheet.grid.slice(0, LOOK).map((row) => line(row.map(textOf))))); // 글자가 안 깨졌는지 보게
  else if (list) drawSheets(list);
}

function drawSheets(list) {
  const title = ({ name, retitle }) => (retitle ? make('input', { type: 'text', value: name, maxLength: 31, ariaLabel: `${name} 시트 이름`, onchange: (e) => retitle(e.target.value.trim()) }) : name);
  const first = ({ sheet }) => sheet.grid.slice(sheet.head.row + 1).map((r) => r.map(textOf).filter(Boolean)).find((r) => r.length)?.slice(0, 5).join(' · ') ?? '';
  $('table').append(head(['시트 이름', '원래 파일', '첫 줄 내용']), make('tbody', {}, ...list.map((item) => line([title(item), item.file.name, first(item)]))));
}

function drawPieces(pieces) {
  const body = pieces.slice(0, 200).map((p) => line([p.name, num(p.rows.length), p.rows[0].map(textOf).filter(Boolean).slice(0, 5).join(' · ')]));
  for (const tr of body) tr.children[1].className = 'is-number';
  $('table').append(head([set.every ? '차례' : set.by, '줄 수', '첫 줄 내용']), make('tbody', {}, ...body));
}

/** 제목을 누를 때마다 차례대로 → 거꾸로 → 원래대로 */
function sortHead(cols) {
  const it = head(cols);
  [...it.querySelectorAll('th')].forEach((th, c) => {
    const now = finish.sort && same(finish.sort.col) === same(cols[c]) ? finish.sort : null;
    if (now) { th.append(now.down ? ' ▼' : ' ▲'); th.setAttribute('aria-sort', now.down ? 'descending' : 'ascending'); }
    th.title = '누르면 이 열 차례로 놓아요';
    th.onclick = () => arrangeBy({ sort: now?.down ? null : { col: cols[c], down: Boolean(now) } });
  });
  return it;
}

function drawTable(table) {
  $('table').append(sortHead(table.cols), make('tbody', {}, ...table.rows.slice(0, LOOK).map((row, r) => {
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
  const sums = job === 'compare' ? [] : totals(table).slice(0, 5);
  if (sums.length) $('totals').textContent = `모두 더하면 ${sums.map(([name, n]) => `${name} ${n.toLocaleString('ko-KR')}`).join(', ')}`;
  const gone = result.show && result.extra[0];
  $('dropped').hidden = !gone;
  if (gone) {
    $('droppedTitle').textContent = `지운 줄 ${num(gone.rows.length)}개 (저장하면 '지운 줄' 시트에도 담겨요)`;
    $('droppedTable').replaceChildren(head(gone.cols), make('tbody', {}, ...gone.rows.slice(0, LOOK).map((row) => line(gone.cols.map((_, c) => textOf(row[c]))))));
  }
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
  const also = extra.map((e) => `'${e.name}' 시트도 있어요`).join(', ');
  const name = clean(files.length === 1 && !JOBS[job].two ? `${stem(files[0].name)}_${JOBS[job].file}` : `${JOBS[job].file}_${day}`);
  if (pieces && set.form === 'files') {
    const out = [];
    for (const p of pieces) out.push(xlsxFile(clean(p.name), await toXlsx([p])));
    return pack(name, apart(out));
  }
  const sheets = pieces ?? [{ name: JOBS[job].file, ...table, marks: result.plainMarks ? undefined : table.marks }, ...extra];
  return [{ ...xlsxFile(name, await toXlsx(sheets)), note: pieces ? `시트 ${num(pieces.length)}장` : `${num(table.rows.length)}줄${also ? `. ${also}` : ''}` }];
}

function save() {
  if (!result.pieces) { store(); return; }
  askOptions({
    name: `${num(result.pieces.length)}개로 나눠 저장하기`,
    hint: '남에게 보낼 파일이면 따로따로 저장하세요. 한 파일에 담으면 받는 사람이 다른 시트도 볼 수 있어요.',
    button: '저장하기',
    fields: [{ name: 'form', type: 'radio', label: '어떻게 나눌까요?', start: set.form, options: [['sheets', '한 파일에 시트로 나누기'], ['files', `파일 ${num(result.pieces.length)}개로 따로따로 (압축 파일 하나로 받아요)`]] }],
  }, ({ form }) => { set.form = form; store(); });
}

async function store() {
  const out = await busy('파일을 만드는 중', async () => { await new Promise((ok) => { setTimeout(ok, 30); }); return build(); });
  if (!out) return;
  remember();
  made = false;
  showResult(out, { save: true });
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
