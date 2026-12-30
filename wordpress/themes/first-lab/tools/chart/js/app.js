// 그래프 만들기 화면. 표 읽기 data.js, 배치 shape.js, 그리기 draw.js, 영상 film.js, 파워포인트 native.js
import { openFile } from '../../excel/js/libs.js';
import { toTable } from '../../excel/js/table.js';
import { textOf } from '../../excel/js/cells.js';
import { dayOf } from '../../pdf/js/shelf.js';
import { safeName, saveFile, savedPlace } from '../../pdf/js/output.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { choose, columnsOf, flatOnes, flip, guessPick, needsPick, pickTitle, raceGrid, readCell, readHtml, readText, settle, suit, timeLike, toData } from './data.js';
import { hitAt, measure, paint, toSvg } from './draw.js';
import * as shelf from './keep.js';
import { SAMPLES } from './sample.js';
import { digitsOf, KINDS, layout, secondsOf, show } from './shape.js';
import { HUES, SHAPES, SIZES, TONES } from './theme.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const root = document.querySelector('.pt');
const FRESH = { kind: 'bar', title: '', unit: '', source: '', shape: 'wide', big: 1.25, hue: 0, tone: 'many', paper: 'light', values: 'auto', sort: '', fill: false, zero: true, solid: false, col: 0, seconds: 0, top: 10, focus: null };
const SHOWN = 100; // 표에서 고칠 수 있는 줄
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let now = null; // { id, chart, grid, example, raw }
let past = [];
let data = null; // toData(now.grid)
let frame = null; // 지금 화면에 그려진 것
let playing = 0;

// ── 바꾸기와 되돌리기
const copyOf = () => JSON.stringify({ chart: now.chart, grid: now.grid, example: now.example, raw: now.raw });
let lastMark = '';
/** 바꾸기 전에 부름. mark 가 같으면(같은 칸에 이어 적기) 한 번으로 침 */
function remember(mark = '') {
  if (mark && mark === lastMark) return;
  lastMark = mark;
  past.push(copyOf());
  if (past.length > 60) past.shift();
  $('undo').disabled = false;
}
function undo() {
  if (!past.length) return;
  Object.assign(now, JSON.parse(past.pop()));
  lastMark = '';
  $('undo').disabled = !past.length;
  refresh({ sheet: true });
}
let saver;
function store() {
  clearTimeout(saver);
  if (now.example || !data.series.length) return;
  const one = { id: now.id, chart: now.chart, grid: now.grid.slice(0, 1000), time: Date.now() };
  saver = setTimeout(() => shelf.keep(one), 400);
}

// ── 그리기
const ready = () => ({ ...now.chart, ordered: now.chart.kind === 'line' || timeLike(data.labels), unit: now.chart.unit || data.unit });
function draw(t = 1) {
  const chart = ready();
  frame = layout(chart, data, measure, t);
  const canvas = $('view');
  canvas.style.setProperty('--wide', frame.W / frame.H);
  const wide = Math.min(1600, Math.max(480, Math.round((canvas.clientWidth || 640) * Math.min(2, devicePixelRatio || 1))));
  const [w, h] = [wide, Math.round((wide * frame.H) / frame.W)];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  paint(canvas.getContext('2d'), frame, w, h);
}
let waiting = 0;
const drawSoon = () => { waiting ||= requestAnimationFrame(() => { waiting = 0; if (!playing) draw(); }); };

function stopPlay() { cancelAnimationFrame(playing); playing = 0; $('play').textContent = '움직여 보기'; }
function play() {
  if (playing) { stopPlay(); draw(); $('tell').textContent = tip(); return; }
  const start = performance.now();
  const chart = ready();
  const long = secondsOf(chart, data) * 1000;
  $('play').textContent = '멈추기';
  $('tell').textContent = '';
  const step = (time) => {
    const x = Math.min(1, Math.max(0, (time - start) / long));
    draw(chart.kind === 'race' ? x : Math.min(1, x / 0.55));
    if (x >= 1) { stopPlay(); $('tell').textContent = tip(); return; }
    playing = requestAnimationFrame(step);
  };
  playing = requestAnimationFrame(step);
}

// ── 화면 맞추기
const options = (id, list, value) => { $(id).replaceChildren(...list.map(([v, text]) => make('option', { value: v, textContent: text }))); $(id).value = String(value); if ($(id).selectedIndex < 0) $(id).selectedIndex = 0; };
function refresh({ sheet = false } = {}) {
  stopPlay();
  data = toData(now.grid);
  const c = now.chart;
  if (sheet) renderSheet();
  for (const b of $('kinds').children) b.setAttribute('aria-pressed', b.dataset.kind === c.kind);
  for (const b of $('hues').children) b.setAttribute('aria-pressed', Number(b.dataset.hue) === c.hue);
  for (const id of ['title', 'unit', 'source']) if ($(id) !== document.activeElement || sheet) $(id).value = c[id];
  options('tone', Object.entries(data.series.length > 1 || c.kind === 'pie' || c.kind === 'race' ? TONES : { many: '고른 색', gray: '흑백' }), c.tone);
  $('unit').placeholder = data.unit || '예: 만 원';
  for (const id of ['shape', 'big', 'tone', 'paper', 'values', 'sort', 'seconds', 'top']) $(id).value = String(c[id]);
  for (const id of ['fill', 'zero', 'solid']) $(id).checked = c[id];
  const many = data.series.length > 1;
  $('colBox').hidden = !(c.kind === 'pie' && many);
  if (!$('colBox').hidden) options('col', data.series.map((s, i) => [i, s.name]), Math.min(c.col, data.series.length - 1));
  $('raceBox').hidden = c.kind !== 'race';
  const home = $(c.kind === 'race' ? 'raceShape' : 'lookShape'); // 영상은 가로·세로부터 정하므로 위로 올려 둠
  if ($('shapeBox').parentElement !== home) home.append($('shapeBox'));
  $('lineBox').hidden = c.kind !== 'line';
  $('solidBox').hidden = c.kind !== 'pie';
  $('sortBox').hidden = ['line', 'race'].includes(c.kind) || (c.kind !== 'pie' && timeLike(data.labels));
  $('example').hidden = !now.example;
  $('rePick').hidden = now.example || !(now.raw || many);
  $('another').hidden = now.example;
  $('save').classList.toggle('pt-main', !now.example); // 지금 할 일 하나만 빨갛게
  markWrong();
  draw();
  $('view').parentElement.classList.toggle('is-empty', Boolean(frame.empty));
  sayNotes();
  $('tell').textContent = tip();
  store();
}
const tip = () => (playing ? '' : now.chart.focus ? '강조한 것을 다시 누르면 원래대로 돌아가요.' : now.chart.kind === 'race' ? "'움직여 보기'를 누르면 영상이 어떻게 나올지 보여요." : data.series.length ? '막대나 선을 누르면 그것만 색을 남겨 강조해요.' : '').replace('막대나 선', { pie: '조각', line: '선' }[now.chart.kind] ?? '막대');
function sayNotes() {
  const notes = [...frame.notes];
  if (now.chart.kind === 'race' && data.labels.length < 3 && data.series.length) notes.push('순위 경주는 때가 셋은 넘어야 재미있어요. 줄마다 연도나 달을 적어 주세요.');
  if (now.chart.kind === 'race' && data.series.length && data.series.length < 3) notes.push('첫 줄에 겨룰 이름을 여럿 적어 주세요.');
  const flat = ['bar', 'side', 'line'].includes(now.chart.kind) ? flatOnes(data.series) : [];
  if (flat.length) notes.push(`'${flat.slice(0, 3).join("', '")}' 값이 다른 것보다 훨씬 작아 납작하게 보여요.${$('rePick').hidden ? '' : " 표 아래 '쓸 칸 고르기'에서 따로 골라 그리면 잘 보여요."}`);
  $('notes').hidden = !notes.length;
  $('notes').textContent = notes.join('\n');
}
function markWrong() {
  const wrong = new Set(data.wrong);
  for (const el of $('sheet').querySelectorAll('input')) { const at = `${el.dataset.r},${el.dataset.c}`; el.classList.toggle('is-wrong', wrong.has(at)); el.toggleAttribute('aria-invalid', wrong.has(at)); }
  const says = [];
  if (wrong.size) says.push(`숫자로 읽지 못한 칸 ${wrong.size}개는 빼고 그렸어요. 빨간 칸을 봐 주세요.`);
  if (now.grid.length - 1 > SHOWN) says.push(`표는 앞의 ${SHOWN}줄만 보여요. 나머지 ${(now.grid.length - 1 - SHOWN).toLocaleString('ko-KR')}줄도 그래프에는 들어가 있어요.`);
  $('sheetNote').hidden = !says.length;
  $('sheetNote').textContent = says.join('\n');
}

// ── 표
const widthOf = () => Math.max(2, ...now.grid.map((r) => r.length));
const HINTS = [['', '이름'], ['예: 1월', '숫자']]; // 빈 칸에 흐리게: [머리글 줄, 첫 줄][첫 칸, 나머지 칸]
function cellBox(r, c) {
  const el = make('input', { type: 'text', value: now.grid[r]?.[c] ?? '', autocomplete: 'off', placeholder: HINTS[r]?.[Math.min(c, 1)] ?? '' });
  Object.assign(el.dataset, { r, c });
  el.setAttribute('aria-label', !r ? (c ? `${c}번째 칸 이름` : '표 왼쪽 위 칸') : c ? `${now.grid[r]?.[0] || `${r}번째 줄`}, ${now.grid[0]?.[c] || `${c}번째 칸`}` : `${r}번째 줄 이름`);
  if (c && r) el.inputMode = 'text';
  return make(!r || !c ? 'th' : 'td', {}, el);
}
function renderSheet() {
  const wide = widthOf();
  const rows = Math.min(now.grid.length, SHOWN + 1) + (now.grid.length <= SHOWN ? 1 : 0); // 마지막은 이어 적을 빈 줄
  const [x, y] = [$('sheet').scrollLeft, $('sheet').scrollTop];
  $('sheet').replaceChildren(make('table', {}, make('tbody', {}, ...Array.from({ length: Math.max(3, rows) }, (_, r) => make('tr', {}, ...Array.from({ length: wide }, (_, c) => cellBox(r, c)))))));
  [$('sheet').scrollLeft, $('sheet').scrollTop] = [x, y];
}
const boxAt = (r, c) => $('sheet').querySelector(`input[data-r="${r}"][data-c="${c}"]`);
function setCell(r, c, text) {
  while (now.grid.length <= r) now.grid.push([]);
  while (now.grid[r].length <= c) now.grid[r].push('');
  now.grid[r][c] = text;
}
/** 예시에 손을 대면 내 것이 됨 */
function mineNow() { if (now.example) { now.example = false; now.id ||= String(Date.now()); } }

$('sheet').addEventListener('input', ({ target }) => {
  const [r, c] = [Number(target.dataset.r), Number(target.dataset.c)];
  remember(`cell${r},${c}`);
  mineNow();
  setCell(r, c, target.value);
  if (r === $('sheet').querySelectorAll('tr').length - 1 && r < SHOWN) $('sheet').querySelector('tbody').append(make('tr', {}, ...Array.from({ length: widthOf() }, (_, k) => cellBox(r + 1, k))));
  data = toData(now.grid);
  $('example').hidden = !now.example;
  $('another').hidden = now.example;
  stopPlay();
  drawSoon();
  soon();
});
let later;
const soon = () => { clearTimeout(later); later = setTimeout(() => { if (now) refresh(); }, 350); };
const ONLY_TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches; // 휴대폰·태블릿
/** 휴대폰에서 새로 적을 때: 이름 → 그 줄 숫자 → 다음 줄 이름. 이미 적힌 칸이면 없음 (엑셀처럼 아래로) */
function nextEmpty(r, c) {
  const next = boxAt(r, c + 1) ?? boxAt(r + 1, 0);
  return next && !next.value ? next : null;
}
$('sheet').addEventListener('keydown', (e) => {
  if (e.isComposing || !e.target.dataset.r) return;
  const [r, c] = [Number(e.target.dataset.r), Number(e.target.dataset.c)];
  const go = { Enter: [e.shiftKey ? -1 : 1, 0], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
  if (!go) return;
  e.preventDefault();
  const next = (e.key === 'Enter' && !e.shiftKey && ONLY_TOUCH && nextEmpty(r, c)) || boxAt(r + go[0], c);
  next?.focus();
  next?.select();
});
// 휴대폰에서 적는 동안에는 자판 때문에 자리가 좁아 그래프를 작게
let typing;
for (const [event, on] of [['focusin', true], ['focusout', false]]) $('sheet').addEventListener(event, () => { clearTimeout(typing); typing = setTimeout(() => $('view').parentElement.classList.toggle('is-typing', on), on ? 0 : 300); }); // 바로 키우면 누르던 단추가 밀려남
$('sheet').addEventListener('focusin', ({ target }) => { if (target.matches('input') && target.matches(':focus-visible')) target.select?.(); });

// ── 표 들이기
/** cells: 새 표의 칸들 */
function take(cells, { title = '', name = '' } = {}) {
  const got = settle(cells);
  if (got.grid.length < 2 || !got.grid.slice(1).some((r) => r.slice(1).some((c) => toData([['', ''], ['', c]]).series.length))) { toast('숫자가 든 표를 찾지 못했어요. 첫 칸에 이름, 다음 칸에 숫자가 오게 해 주세요', false, 7000); return false; }
  const meta = { title: got.title || title, name, unit: got.unit, dropped: got.dropped };
  if (needsPick(got.grid)) openPick(got.grid, meta); else put(got.grid, meta);
  return true;
}
/** 제목이 없으면 머리글로: '지점' 과 '12월 매출' → '지점별 12월 매출' */
function titleOf(grid) {
  const [corner = '', ...names] = grid[0].map((c) => String(c ?? '').trim());
  if (names.length !== 1 || names[0].length < 2 || /^(값|합계|금액|숫자|개수|수량)$/.test(names[0])) return '';
  return /^[가-힣]{1,5}$/.test(corner) && !/별$|^(항목|구분|이름|내용)$/.test(corner) ? `${corner}별 ${names[0]}` : names[0];
}
function put(grid, { title = '', name = '', unit = '', dropped = 0, raw = null, merged = 0 } = {}) {
  const from = now?.chart;
  if (now) remember();
  const fits = suit(grid);
  const wasExample = !now || now.example;
  const picked = now && (chosenKind || !wasExample) ? from.kind : fits.kind; // 첫 화면에서 고른 종류를 그대로
  let table = fits.turned ? flip(grid) : grid;
  if (picked === 'race') table = raceGrid(grid);
  const sort = picked === 'side' && !timeLike(table.slice(1).map((r) => r[0])) ? 'big' : wasExample ? '' : from.sort;
  now = { id: now && !wasExample ? now.id : String(Date.now()), chart: { ...FRESH, ...(from ?? {}), kind: picked, title: title || (wasExample && titleOf(table)) || name || (wasExample ? '' : from.title), unit: unit || (wasExample ? '' : from.unit), source: wasExample ? '' : from.source, sort, focus: null, col: 0 }, grid: table, example: false, raw };
  openWork();
  const says = [];
  if (dropped) says.push(`합계 ${dropped > 1 ? `${dropped}개는` : '줄은'} 빼고 그렸어요`);
  if (merged) says.push(`같은 이름을 모아 ${(table.length - 1).toLocaleString('ko-KR')}줄로 줄였어요`);
  if (says.length) toast(says.join('. '));
}

let picking = null;
const wholes = []; // 칸을 고르기 전의 온 표. 되돌리기 기록에는 번호만 넣음
function openPick(grid, meta, was = null) {
  picking = { grid, meta };
  const cols = columnsOf(grid);
  const guess = was ?? guessPick(grid);
  options('pickLabel', cols.map((c) => [c.at, c.name]), guess.label);
  $('pickHow').value = guess.how ?? 'sum';
  $('pickList').replaceChildren(...cols.filter((c) => c.numeric).map((c) => make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', value: c.at, checked: guess.values.includes(c.at) }), make('span', { textContent: c.name }))));
  $('pickHint').textContent = `${(grid.length - 1).toLocaleString('ko-KR')}줄짜리 표예요. 이름마다 막대나 선이 하나씩 생겨요.`;
  $('pickValues').hidden = $('pickHow').value === 'count';
  $('pick').showModal();
}
$('pickHow').addEventListener('change', () => { $('pickValues').hidden = $('pickHow').value === 'count'; });
$('pickNo').addEventListener('click', () => $('pick').close());
$('pickGo').addEventListener('click', () => {
  const how = { label: Number($('pickLabel').value), how: $('pickHow').value, values: [...$('pickList').querySelectorAll('input:checked')].map((el) => Number(el.value)) };
  how.values = how.values.filter((v) => v !== how.label);
  if (how.how !== 'count' && !how.values.length) { toast('숫자로 쓸 칸을 하나는 골라 주세요'); return; }
  $('pick').close();
  const whole = picking.grid;
  const { grid, merged } = choose(whole, how);
  if (!wholes.includes(whole)) wholes.push(whole);
  put(grid, { ...picking.meta, title: picking.meta.title || pickTitle(whole, how), merged, raw: { at: wholes.indexOf(whole), how } });
});
$('rePick').addEventListener('click', () => {
  const whole = now.raw ? wholes[now.raw.at] : now.grid.filter((r) => r.some((c) => String(c ?? '').trim()));
  const how = now.raw?.how ?? { label: 0, how: 'sum', values: data.series.map((s) => s.at) };
  const mine = now.chart.title; // 손으로 적은 제목은 그대로, 저절로 붙은 제목은 새로 고른 칸에 맞춰
  openPick(whole, { title: mine === pickTitle(whole, how) ? '' : mine }, how);
});

async function openTable(files) {
  const file = files[0];
  if (!file) return;
  if (/^image\//.test(file.type)) { toast("사진은 숫자를 읽지 못해요. '사진 속 표를 엑셀로' 도구로 먼저 바꿔 주세요", false, 7000); return; }
  const book = await busy(`${file.name} 여는 중`, () => openFile(file, async (name, wrong) => { const word = await askPassword(name, wrong); return word === '' ? null : word; }));
  if (!book) return;
  const stem = book.name.replace(/\.[^.]+$/, '');
  const use = (sheet) => { const { cols, rows } = toTable(sheet, { keepTotals: true }); const body = rows.map((r) => r.map(textOf)); take(sheet.head.row < 0 ? body : [cols, ...body], { title: titleAbove(sheet), name: (book.sheets.length > 1 ? sheet.name : /^(통합 ?문서|book|sheet|제목 ?없음|표|data)\s*\d*$/i.test(stem) ? '' : stem) }); };
  const sheets = book.sheets.filter((s) => !s.hidden);
  if (sheets.length < 2) { use(sheets[0] ?? book.sheets[0]); return; }
  askOptions({ name: '어느 시트로 그릴까요?', button: '이 시트로 그리기', fields: [{ name: 'at', label: '시트', type: 'select', options: sheets.map((s, i) => [String(i), s.name]), start: '0' }] }, ({ at }) => use(sheets[Number(at)]));
}
/** 표 위에 한 칸만 적힌 큰 제목 */
function titleAbove({ grid, head }) {
  for (const row of grid.slice(0, Math.max(0, head.row))) { const words = row.map(textOf).filter((t) => t.trim()); if (words.length === 1 && words[0].length < 60 && !/단위|기준|작성/.test(words[0])) return words[0].trim(); }
  return '';
}

/** 붙여 넣은 것 → 칸들. 표 모양이 있으면(웹·한글) 그것을 먼저 */
function cellsOf(clip) {
  const text = clip.getData('text/plain') ?? '';
  const html = clip.getData('text/html') ?? '';
  const grid = !text.includes('\t') && /<table/i.test(html) ? readHtml(html) : null;
  return grid ?? readText(text);
}
document.addEventListener('paste', (e) => {
  if (document.querySelector('.pt dialog[open]') || !e.clipboardData) return;
  const { target } = e;
  const inSheet = target.matches?.('#sheet input');
  const text = e.clipboardData.getData('text/plain');
  const isTable = /[\t\n]/.test(text.trim()) || /<table/i.test(e.clipboardData.getData('text/html'));
  if (target.closest?.('input,textarea') && !(inSheet && isTable)) return; // 제목 칸이나 낱칸에 붙이는 것은 그대로
  const image = [...e.clipboardData.files].find((f) => /^image\//.test(f.type));
  if (!text.trim()) { if (image) { e.preventDefault(); openTable([image]); } return; }
  if (!inSheet && !isTable && !/\d/.test(text)) return;
  if (!root.contains(target) && target !== document.body) return;
  e.preventDefault();
  const cells = cellsOf(e.clipboardData);
  const [r, c] = [Number(target.dataset?.r), Number(target.dataset?.c)];
  if (inSheet && !now.example && (r || c)) { // 고른 칸부터 채움
    remember();
    cells.forEach((row, i) => row.forEach((v, k) => setCell(r + i, c + k, v)));
    refresh({ sheet: true });
    boxAt(r, c)?.focus();
    return;
  }
  take(cells);
});
function openPaste() { $('pasteText').value = ''; $('paste').showModal(); $('pasteText').focus(); }
$('pasteText').addEventListener('paste', (e) => {
  const cells = cellsOf(e.clipboardData);
  if (cells.length > 1 && cells.some((r) => r.length > 1) && !$('pasteText').value.trim()) { e.preventDefault(); $('paste').close(); if (!take(cells)) $('paste').showModal(); }
});
$('pasteGo').addEventListener('click', () => {
  const cells = readText($('pasteText').value);
  if (!cells.length) { toast('표나 글을 넣어 주세요'); return; }
  $('paste').close();
  if (!take(cells)) $('paste').showModal();
});
$('pasteNo').addEventListener('click', () => $('paste').close());
$('pasteOpen').addEventListener('click', openPaste);
$('another').addEventListener('click', () => askOptions({ name: '다른 표 넣기', button: '다음', fields: [{ name: 'by', label: '어떻게 넣을까요?', type: 'radio', options: [['paste', '복사한 표 붙여 넣기'], ['file', '엑셀·CSV 파일 열기']], start: 'paste' }] }, ({ by }) => (by === 'file' ? $('file').click() : openPaste())));
for (const id of ['openFirst', 'openFile']) $(id).addEventListener('click', () => { if (id === 'openFirst') chosenKind = false; $('file').click(); });
$('file').addEventListener('change', () => { const files = [...$('file').files]; $('file').value = ''; openTable(files); });
root.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); root.classList.add('is-over'); } });
root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('is-over'); });
root.addEventListener('drop', (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); root.classList.remove('is-over'); openTable([...e.dataTransfer.files]); });

if (ONLY_TOUCH) { // 휴대폰에는 붙여 넣을 표가 없을 때가 많아 직접 적기부터
  $('pasteOpen').classList.remove('pt-main');
  $('blank').classList.add('pt-main');
  $('pasteOpen').before($('blank'));
}
$('blank').addEventListener('click', () => {
  remember();
  mineNow();
  const race = now.chart.kind === 'race';
  Object.assign(now, { grid: race ? [['연도', '', '', ''], ['', '', '', ''], ['', '', '', '']] : [['', '값'], ['', ''], ['', '']], raw: null });
  Object.assign(now.chart, { title: '', unit: '', focus: null });
  refresh({ sheet: true });
  boxAt(race ? 0 : 1, race ? 1 : 0)?.focus();
});
$('wipe').addEventListener('click', () => { remember(); mineNow(); Object.assign(now, { grid: [['', '값'], ['', ''], ['', '']], raw: null }); Object.assign(now.chart, { title: '', unit: '', source: '', focus: null }); refresh({ sheet: true }); toast('표를 비웠어요', true); });
$('addCol').addEventListener('click', () => { remember(); const c = widthOf(); now.grid.forEach((_, r) => setCell(r, c, '')); refresh({ sheet: true }); $('sheet').scrollLeft = 1e6; boxAt(0, c)?.focus({ preventScroll: true }); });
$('turn').addEventListener('click', () => {
  const g = now.grid.filter((r) => r.some((c) => String(c ?? '').trim()));
  if (g.length > 41 && widthOf() < 40) { toast(`줄이 ${g.length - 1}개라 돌리면 칸이 너무 많아져요`); return; }
  remember();
  now.grid = flip(g);
  now.chart.focus = null;
  now.chart.col = 0;
  refresh({ sheet: true });
});

// ── 고르기
for (const [kind, { name }] of Object.entries(KINDS)) $('kinds').append(make('button', { type: 'button', textContent: name.replace(' 영상', ''), onclick: () => setKind(kind) }));
[...$('kinds').children].forEach((b, i) => { b.dataset.kind = Object.keys(KINDS)[i]; });
HUES.forEach((h, i) => { const b = make('button', { type: 'button', onclick: () => change({ hue: i }) }); b.dataset.hue = i; b.style.setProperty('--c', h.light); b.setAttribute('aria-label', h.name); $('hues').append(b); });
options('shape', Object.entries(SHAPES).map(([k, s]) => [k, s.name]), 'wide');
options('big', Object.entries(SIZES).sort(([a], [b]) => a - b), 1.25);
options('tone', Object.entries(TONES), 'many');
function change(part) { remember(); Object.assign(now.chart, part); refresh(); }
function setKind(kind) {
  if (kind === now.chart.kind) return;
  remember();
  if (now.example) { startSample(kind, true); return; }
  const before = now.chart.kind;
  Object.assign(now.chart, { kind, focus: null });
  let turned = false;
  if (kind === 'race' || before === 'race' || kind === 'line') { const next = raceGrid(now.grid); if (next !== now.grid) { now.grid = next; turned = true; } }
  if (kind === 'side' && !now.chart.sort && !timeLike(toData(now.grid).labels)) now.chart.sort = 'big';
  refresh({ sheet: turned });
  if (kind === 'race' && !calm && data.labels.length > 1) play();
}
for (const id of ['shape', 'tone', 'paper', 'values', 'sort']) $(id).addEventListener('change', () => change({ [id]: $(id).value }));
for (const id of ['big', 'col', 'seconds', 'top']) $(id).addEventListener('change', () => change({ [id]: Number($(id).value), ...(id === 'col' && { focus: null }) }));
for (const id of ['fill', 'zero', 'solid']) $(id).addEventListener('change', () => change({ [id]: $(id).checked }));
for (const id of ['title', 'unit', 'source']) $(id).addEventListener('input', () => { remember(`text${id}`); now.chart[id] = $(id).value; stopPlay(); drawSoon(); store(); });

const place = (e) => { const b = $('view').getBoundingClientRect(); const k = frame.W / b.width; return [(e.clientX - b.left) * k, (e.clientY - b.top) * k, 14 * k]; };
const same = (a, b) => a?.row === b?.row && a?.col === b?.col;
$('view').addEventListener('click', (e) => {
  if (playing) return;
  const hit = hitAt(frame, ...place(e));
  if (!hit || hit.row === -1) { if (now.chart.focus) change({ focus: null }); return; }
  const { kind } = now.chart;
  const many = data.series.length > 1;
  const focus = kind === 'pie' ? { row: hit.row } : kind === 'race' || kind === 'line' || (many && ['stack', 'share'].includes(kind)) ? { col: hit.col } : many ? { row: hit.row, col: hit.col } : { row: hit.row };
  if (kind === 'line' && !many) return;
  change({ focus: same(now.chart.focus, focus) ? null : focus });
});
$('view').addEventListener('pointermove', (e) => {
  if (playing || e.pointerType === 'touch') return;
  const hit = hitAt(frame, ...place(e));
  const s = hit && data.series.find((x) => x.at === hit.col);
  const i = hit ? data.rows.indexOf(hit.row) : -1;
  $('tell').textContent = s && i >= 0 && s.values[i] !== null ? `${data.labels[i]}${data.series.length > 1 ? ` · ${s.name}` : ''}: ${show(s.values[i], digitsOf([s.values[i]]))}${ready().unit ? ` ${ready().unit}` : ''}` : s && now.chart.kind !== 'pie' ? s.name : tip();
});
$('view').addEventListener('pointerleave', () => { $('tell').textContent = tip(); });
$('play').addEventListener('click', play);
$('undo').addEventListener('click', undo);
addEventListener('resize', () => { if (now && !playing) drawSoon(); });

// ── 저장
const title = () => safeName(now.chart.title || '그래프') || '그래프';
const PIXELS = 2560;
const toBlob = (canvas) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했어요. 다른 창을 닫고 다시 해 주세요'))), 'image/png'); });
function picture(clear = false) {
  const pic = layout(ready(), data, measure, 1);
  const k = PIXELS / Math.max(pic.W, pic.H);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(pic.W * k), height: Math.round(pic.H * k) });
  paint(canvas.getContext('2d'), pic, canvas.width, canvas.height, clear);
  return toBlob(canvas);
}
let halted = false;
const moving = (what, ext) => async () => { const { toGif, toMp4 } = await import('./film.js'); halted = false; const blob = await (ext === 'mp4' ? toMp4 : toGif)(ready(), data, { onProgress: progress, stopped: () => halted }); return blob && { name: `${title()}.${ext}`, blob, words: { title: `${what} 만들었어요` } }; };
const WAYS = {
  png: { name: '그림', by: '문서·블로그·카톡 어디에나', run: async () => ({ name: `${title()}.png`, blob: await picture() }) },
  mp4: { name: '움직이는 영상', by: '', run: moving('영상을', 'mp4'), long: true },
  gif: { name: '움짤', by: '블로그·카톡에서 저절로 움직여요', run: moving('움짤을', 'gif'), long: true },
  pptx: { name: '파워포인트', by: '파워포인트에서 숫자와 색을 다시 고칠 수 있어요', run: async () => { const { toPptx } = await import('./native.js'); return { name: `${title()}.pptx`, blob: new Blob([await toPptx(ready(), data)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }) }; } },
  clear: { name: '바탕이 투명한 그림', by: '색 있는 바탕 위에 얹을 때', run: async () => ({ name: `${title()}_투명.png`, blob: await picture(true) }) },
  svg: { name: '크게 늘려도 선명한 그림 (SVG)', by: '인쇄물·일러스트레이터용', run: async () => ({ name: `${title()}.svg`, blob: new Blob([toSvg(layout(ready(), data, measure, 1))], { type: 'image/svg+xml' }) }) },
};
function openHow() {
  if (frame.empty) { toast('표에 숫자를 먼저 적어 주세요'); return; }
  const race = now.chart.kind === 'race';
  const seconds = secondsOf(now.chart, data);
  const order = race ? ['mp4', 'gif', 'png'] : ['png', 'pptx', 'mp4', 'gif', 'clear', 'svg'];
  $('howList').replaceChildren(...order.map((key, i) => { const w = WAYS[key]; return make('button', { type: 'button', className: i ? '' : 'pt-main', onclick: () => { $('how').close(); saveAs(w); } }, make('b', { textContent: race && key === 'png' ? '마지막 장면 그림' : w.name }), make('span', { textContent: key === 'clear' && now.chart.paper === 'dark' ? '글씨가 밝은색이라 어두운 곳에 얹을 때' : key === 'mp4' ? `${seconds}초 MP4. 유튜브·인스타·발표에` : w.by })); }));
  $('how').showModal();
}
async function saveAs(way) {
  stopPlay();
  const file = await busy(`${way.name} 만드는 중`, way.run, way.long ? { stop: () => { halted = true; } } : {});
  if (!file) return;
  // 마우스를 쓰는 컴퓨터는 방금 고른 것을 바로 받음. 휴대폰은 사진첩·카톡으로 보낼 수 있어 다 된 창을 띄움
  if (way.long || !matchMedia('(hover: hover) and (pointer: fine)').matches) { showResult([file]); return; }
  saveFile(file);
  toast(`${file.name} 저장했어요. ${savedPlace()}`, false, 6000);
}
$('save').addEventListener('click', openHow);
$('howNo').addEventListener('click', () => $('how').close());
$('copy').addEventListener('click', async () => {
  if (frame.empty) { toast('표에 숫자를 먼저 적어 주세요'); return; }
  if (!navigator.clipboard?.write || !window.ClipboardItem) { toast('이 브라우저는 그림 복사가 안 돼요. 저장하기를 써 주세요'); return; }
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]); toast('그림을 복사했어요. 문서나 대화창에 붙여 넣으세요'); } catch (e) { toast(e?.name === 'NotAllowedError' ? '복사가 막혀 있어요. 저장하기를 써 주세요' : reason(e)); }
});

// ── 첫 화면
let chosenKind = false; // 종류를 사람이 골랐는지. 표부터 넣었으면 어울리는 것으로 정해 줌
function startSample(kind, keepPast = false) {
  const { grid, ...more } = SAMPLES[kind];
  chosenKind = true;
  const looks = keepPast ? Object.fromEntries(['shape', 'big', 'hue', 'tone', 'paper', 'values'].map((k) => [k, now.chart[k]])) : {};
  now = { id: '', chart: { ...FRESH, ...looks, kind, ...more }, grid: grid.map((r) => [...r]), example: true, raw: null };
  if (keepPast) { refresh({ sheet: true }); if (kind === 'race' && !calm) play(); } else { past = []; openWork(); }
}
function openWork() {
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  lastMark = '';
  $('undo').disabled = !past.length;
  $('sheet').scrollTop = $('sheet').scrollLeft = 0;
  refresh({ sheet: true });
  const top = root.getBoundingClientRect().top;
  if (top < 0 || top > innerHeight * 0.4) root.scrollIntoView({ block: 'start' });
  if (now.chart.kind === 'race' && !calm) play();
}
function goHome() {
  stopPlay();
  clearTimeout(later);
  if (now) store();
  now = null;
  past = [];
  chosenKind = false;
  $('work').hidden = $('bar').hidden = true;
  $('start').hidden = false;
  setTimeout(renderMine, 450); // 넣어 두기가 끝난 뒤
  renderMine();
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
}
const kindOf = (x) => { const name = KINDS[x.chart?.kind]?.name ?? ''; return x.chart?.kind === 'race' ? name : `${name} 그래프`.trim(); };
const namesOf = (x) => (x.chart?.kind === 'race' ? x.grid[0].slice(1) : x.grid.slice(1).map((r) => r[0])).map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 3).join(', ');
function renderMine() {
  const all = shelf.list();
  $('mine').hidden = !all.length;
  $('mineList').replaceChildren(...all.map((x) => make('li', {},
    make('button', { type: 'button', onclick: () => { now = { id: x.id, chart: { ...FRESH, ...x.chart }, grid: x.grid.map((r) => r.map((c) => String(c ?? ''))), example: false, raw: null }; past = []; chosenKind = true; openWork(); } }, make('b', { textContent: x.chart?.title || namesOf(x) || '제목 없는 그래프' }), make('small', { textContent: `${kindOf(x)} · ${dayOf(x.time)}` })),
    make('button', { type: 'button', textContent: '지우기', onclick: () => { gone = x; shelf.drop(x.id); renderMine(); toast('그래프를 지웠어요', true); } }))));
}
let gone = null; // 방금 지운 그래프 (되돌리기)
for (const b of root.querySelectorAll('.gr-kinds [data-kind]')) b.addEventListener('click', () => startSample(b.dataset.kind));
$('home').addEventListener('click', goHome);
setupUi({ undo: () => { if (now) undo(); else if (gone) { shelf.keep(gone); gone = null; renderMine(); } } });
renderMine();
root.classList.add('is-ready');
