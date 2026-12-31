// 화면 묶기: 만들 것 고르기 → 사진에서 쓸 부분 → 도안 고치기(크기·색·칸) → 따라 만들기 또는 저장
import { drawPage, firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { openPhoto, redraw } from '../../shrink/js/open.js';
import { boardOn } from './board.js';
import { CELLS, canBeReal, drawBook, drawSheet, factsOf } from './chart.js';
import { fromHex, inkOn, nameOf, nearest, toLab } from './color.js';
import { cropOn } from './crop.js';
import { clearBack, countColors, EMPTY, MOST_SIDE, patch, reduce, sample, tidy, TONES, toned } from './grid.js';
import { PALETTES } from './palettes.js';
import { aspectOf, BOARD, colorsOf, CRAFTS, flip, grow, legendOf, lineOf, moveTo, orderOf, repeat, runsOf, sizeText, trim, turn, wordsOf } from './plan.js';
import { samplePicture } from './sample.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });
const isTouch = matchMedia('(pointer:coarse)').matches;
const store = shelf('fl-pattern', 'plans');
const PHOTO = 900; // 간직할 사진의 긴 쪽
const LEAST_SIDE = 8;

let plan = null; // plan.js 의 도안 + { id, isTouched 손으로 고침 }
let photo = null; // 도안을 만든 사진 { data, width, height } (빈 모눈이면 null)
let craft = 'bead'; // 사진을 고르는 동안
let brush = EMPTY; // 칠할 색
let mode = ''; // 아래쪽 판: ''·'size'·'follow'
let owned = {}; // 가진 색 { 번호표: [번호] }
let isSample = false;
let [past, next, lastKind] = [[], [], null];

/* ---------- 색 ---------- */
const labCache = {};
const labsOf = (set) => { labCache[set] ??= PALETTES[set].colors.map(({ hex }) => toLab(fromHex(hex))); return labCache[set]; };
/** 써도 되는 색들: 가진 색만 쓰기로 했으면 그것만 */
const usable = (set) => { const all = [...PALETTES[set].colors.keys()]; const own = owned[set]; return own?.length ? all.filter((i) => own.includes(PALETTES[set].colors[i].code)) : all; };
const pickIn = (hex, set) => nearest(toLab(fromHex(hex)), labsOf(set), usable(set));
const dyed = (el, hex) => { el.style.setProperty('--dye', hex); el.style.setProperty('--word', inkOn(hex)); return el; };
const wordOf = (at) => { const { code, hex } = colorsOf(plan)[at]; const name = nameOf(hex); return code === name ? name : `${code} ${name}`; };

/* ---------- 그리기 ---------- */
const board = boardOn($('board'), {
  stroke, moved: () => { $('whole').disabled = board.zoom <= 1; },
  end: () => { if (mode === 'follow') return; draw(); keep(); },
  cancel: () => { if (mode !== 'follow' && past.length && lastKind === 'stroke') { put(past.pop()); lastKind = null; draw(); } },
});
let legend = [];
function draw() {
  plan.order = orderOf(plan.cells, plan.order);
  legend = legendOf(plan);
  showBoard();
  drawColors();
  drawFacts();
  $('undo').disabled = !past.length;
  $('redo').disabled = !next.length;
  $('size').setAttribute('aria-pressed', mode === 'size');
  $('follow').setAttribute('aria-pressed', mode === 'follow');
  $('tools').hidden = $('colors').hidden = Boolean(mode);
  $('sizes').hidden = mode !== 'size';
  $('guide').hidden = mode !== 'follow';
  if (mode === 'size') drawSizes();
  if (mode === 'follow') drawGuide();
}
function showBoard() {
  const all = colorsOf(plan);
  const no = new Map(legend.map((one) => [one.at, one.no]));
  board.show({ cols: plan.cols, rows: plan.rows, cells: plan.cells, aspect: aspectOf(plan), isUp: CRAFTS[plan.craft].first === 'bottom', hexOf: (at) => all[at].hex, wordOf: (at) => no.get(at) ?? '', longest: Math.max(1, ...legend.map((one) => one.no.length)), spot: mode === 'follow' ? spotNow() : null, line: mode === 'follow' && guide().by === 'row' ? lineOf(plan, guide().row).r : null });
}
function drawFacts() {
  const [cells, size, , n] = factsOf(plan, legend);
  const boards = plan.craft === 'bead' && plan.gauge.mm === 5 && Math.max(plan.cols, plan.rows) > BOARD ? `네모 판 ${Math.ceil(plan.cols / BOARD) * Math.ceil(plan.rows / BOARD)}장` : '';
  $('facts').textContent = [cells, `완성 ${size}`, `${legend.length}색`, n, boards].filter(Boolean).join(' · ');
}
function drawColors() {
  const { unit } = CRAFTS[plan.craft];
  const kept = $('colors').scrollLeft;
  const chip = ({ at }) => dyed(button('', () => { brush = at; if (['rub', 'move'].includes(board.tool)) use('pen'); drawColors(); }, { ariaPressed: String(brush === at), title: wordOf(at) }), colorsOf(plan)[at].hex);
  const list = legend.some(({ at }) => at === brush) || brush === EMPTY ? legend : [{ ...colorsOf(plan)[brush], at: brush, no: '새 색', n: 0 }, ...legend];
  $('colors').replaceChildren(...list.map((one) => { const el = chip(one); el.dataset.at = one.at; el.append(make('span', { textContent: plan.set === 'yarn' ? one.code : one.no }), make('small', { textContent: one.n ? `${one.n.toLocaleString()}${unit}` : '아직 없음' })); return el; }), button('+ 다른 색', () => chooseColor('칠할 색 고르기', (at) => { brush = at; use('pen'); drawColors(); $('colors').scrollLeft = 0; })));
  $('colors').scrollLeft = kept;
}
function use(name) {
  board.tool = name;
  for (const el of $('tools').querySelectorAll('[data-tool]')) el.setAttribute('aria-pressed', el.dataset.tool === name);
}

/* ---------- 바꾸기와 되돌리기 ---------- */
const PAST = 60;
const shot = () => { const { cols, rows, cells, set, order, gauge, made, isTouched } = plan; return { cols, rows, cells, set, order, gauge, made, isTouched }; };
function put(was) { Object.assign(plan, was); if (brush !== EMPTY && !colorsOf(plan)[brush]) brush = EMPTY; }
/** kind 가 같은 일(막대 끌기)이 이어지면 되돌릴 때 한 번으로 */
function change(run, kind = null) {
  const was = shot();
  if (!kind || kind !== lastKind) past = [...past, was].slice(-PAST);
  next = [];
  lastKind = kind;
  isSample = false;
  run();
  draw();
  keep();
}
function step(from, to) {
  if (!from.length) return;
  to.push(shot());
  put(from.pop());
  lastKind = null;
  draw();
  keep();
}

/* ---------- 칠하기 ---------- */
function stroke(list, isFirst) {
  if (mode === 'follow') { if (isFirst) jumpTo(list[0]); return; }
  const { tool } = board;
  if (tool === 'pour' && !isFirst) return;
  const want = tool === 'rub' ? EMPTY : brush;
  if (tool !== 'rub' && brush === EMPTY) { toast('아래에서 칠할 색을 먼저 골라 주세요'); return; }
  if (isFirst) { past = [...past, shot()].slice(-PAST); next = []; lastKind = 'stroke'; isSample = false; plan.isTouched = true; plan.cells = [...plan.cells]; }
  const spots = tool === 'pour' ? patch(plan.cells, plan.cols, plan.rows, list[0]) : list;
  for (const i of spots) plan.cells[i] = want;
  plan.order = orderOf(plan.cells, plan.order);
  if (isFirst && !legend.some(({ at }) => at === want)) legend = legendOf(plan);
  showBoard();
}
function swap() {
  if (brush === EMPTY || !legend.some(({ at }) => at === brush)) { toast('바꿀 색을 먼저 골라 주세요'); return; }
  const from = brush;
  chooseColor(`'${wordOf(from)}'을 어떤 색으로 바꿀까요?`, (to) => {
    change(() => { plan.cells = plan.cells.map((one) => (one === from ? to : one)); plan.isTouched = true; });
    brush = to;
    drawColors();
    toast(`${wordOf(from)} → ${wordOf(to)}`, true);
  });
}

/* ---------- 색 고르는 창 ---------- */
/** 비슷한 색끼리: 무채색 먼저, 그다음 색깔별로 밝은 것부터 */
function sorted(set) {
  const labs = labsOf(set);
  const keyOf = (i) => { const [l, a, b] = labs[i]; const strong = Math.hypot(a, b); const hue = strong < 0.025 ? -1 : Math.floor(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 / 30); return [hue, -l]; };
  return [...labs.keys()].map((i) => [i, keyOf(i)]).sort(([, p], [, q]) => p[0] - q[0] || p[1] - q[1]).map(([i]) => i);
}
let picking = null; // { many: 고른 것들 Set 또는 null, run }
function openShades({ title, hint, list, many = null, run }) {
  const all = colorsOf(plan);
  picking = { many, run };
  $('shadesTitle').textContent = title;
  $('shadesHint').textContent = hint;
  $('shadesFind').value = '';
  $('shadesList').classList.toggle('is-many', Boolean(many));
  $('shadesList').replaceChildren(...list.map((i) => {
    const { code, hex } = all[i];
    const name = nameOf(hex);
    const el = dyed(button('', () => { if (!many) { $('shades').close(); run(i); return; } if (!many.delete(i)) many.add(i); el.setAttribute('aria-pressed', many.has(i)); count(); }), hex);
    el.dataset.at = i;
    el.dataset.find = `${code} ${name}`.toLowerCase();
    if (many) el.setAttribute('aria-pressed', many.has(i));
    el.append(make('span', { textContent: code }), ...(code === name ? [] : [make('small', { textContent: name })]));
    return el;
  }));
  for (const id of ['shadesAll', 'shadesNone', 'shadesGo']) $(id).hidden = !many;
  if (many) count();
  $('shades').showModal();
  $('shadesList').scrollTop = 0;
  if (isTouch) $('shadesList').querySelector('button')?.focus({ preventScroll: true });
}
const count = () => { $('shadesGo').textContent = picking.many.size === $('shadesList').children.length ? '모든 색 쓰기' : `${picking.many.size}색만 쓰기`; };
const chooseColor = (title, run) => openShades({ title, hint: `${PALETTES[plan.set].name}. 화면의 색은 실물과 조금 다를 수 있어요.`, list: sorted(plan.set).filter((i) => usable(plan.set).includes(i)), run });
const setAll = (isOn) => { for (const el of $('shadesList').children) { if (el.hidden) continue; const i = Number(el.dataset.at); if (isOn) picking.many.add(i); else picking.many.delete(i); el.setAttribute('aria-pressed', isOn); } count(); };
function chooseOwn() {
  const { set } = plan;
  openShades({
    title: '가진 색만 쓰기', hint: '집에 있는 색만 진하게 남겨 주세요. 다음에 와도 기억해요.', list: sorted(set), many: new Set(usable(set)),
    run: (many) => {
      const all = colorsOf(plan);
      owned = { ...owned, [set]: many.size === all.length ? null : [...many].map((i) => all[i].code) };
      store.put({ own: owned });
      change(() => { if (photo) remake(); else plan.cells = moveTo(plan, set, pickIn); });
    },
  });
}

/* ---------- 사진에서 도안으로 ---------- */
/** plan.made 대로 다시 만듦 */
function remake() {
  const { most, tone, isClear } = plan.made;
  const long = photo.height / photo.width / aspectOf(plan);
  const cols = Math.min(plan.made.cols, Math.max(LEAST_SIDE, Math.floor(MOST_SIDE / long)));
  const rows = Math.min(MOST_SIDE, Math.max(1, Math.round(cols * long)));
  const labs = labsOf(plan.set);
  let cells = tidy(reduce(sample(photo, cols, rows).map((rgb) => toned(rgb, tone)), labs, most, usable(plan.set)), cols, rows, labs);
  if (isClear) cells = clearBack(cells, cols, rows, labs);
  const isLost = plan.isTouched;
  Object.assign(plan, { cols, rows, cells, order: orderOf(cells), follow: null, isTouched: false });
  brush = plan.order[0] ?? EMPTY;
  if (isLost) toast('사진에서 다시 만들어서 손으로 고친 것은 없어졌어요', true, 7000);
}
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blankPlan = (kind) => { const { sets: [set], cols, most, gauge } = CRAFTS[kind]; return { id: newId(), title: '', craft: kind, set, cols, rows: cols, cells: [], order: [], gauge, made: { cols, most, tone: 'plain', isClear: false }, follow: null, isTouched: false }; };
function fromPicture(canvas, kind, more = {}) {
  const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  plan = blankPlan(kind);
  Object.assign(plan.made, more);
  photo = { data, width, height };
  remake();
  store.put({ [`${plan.id}-photo`]: photo });
  open(isSample ? '' : 'size'); // 사진을 넣고 처음 할 일은 크기와 색 수 정하기
}
function open(first = '') {
  mode = first;
  [past, next, lastKind] = [[], [], null];
  brush = legendOf(plan)[0]?.at ?? pickIn('#d3222f', plan.set);
  $('start').hidden = $('pick').hidden = true;
  $('desk').hidden = false;
  document.documentElement.classList.add('mm-lock');
  use(plan.cells.some((one) => one !== EMPTY) ? 'move' : 'pen');
  draw();
  board.fit();
  keep();
}

/* ---------- 크기·색 수 ---------- */
function drawSizes() {
  const { cols, most, tone, isClear } = plan.made;
  for (const id of ['colsBox', 'mostBox', 'toneBox', 'backBox']) $(id).hidden = !photo;
  if (document.activeElement !== $('cols')) $('cols').value = cols;
  $('colsNow').textContent = plan.cols;
  if (document.activeElement !== $('most')) $('most').value = most;
  $('mostNow').textContent = most;
  $('set').replaceChildren(...CRAFTS[plan.craft].sets.map((value) => make('option', { value, textContent: PALETTES[value].name, selected: value === plan.set })));
  $('tone').value = tone;
  $('back').checked = isClear;
  const own = owned[plan.set]?.length;
  $('own').textContent = own ? `가진 색 ${own}개만 쓰는 중` : '가진 색만 쓰기';
}
const remade = (more, kind) => change(() => { plan.made = { ...plan.made, ...more }; remake(); }, kind);
let waiting = 0;
const soon = (run) => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(run); };
$('cols').addEventListener('input', () => soon(() => remade({ cols: Number($('cols').value) }, 'cols')));
$('most').addEventListener('input', () => soon(() => remade({ most: Number($('most').value) }, 'most')));
for (const id of ['cols', 'most']) $(id).addEventListener('change', () => { lastKind = null; });
$('tone').replaceChildren(...Object.entries(TONES).map(([value, textContent]) => make('option', { value, textContent })));
$('tone').addEventListener('change', () => remade({ tone: $('tone').value }));
$('back').addEventListener('change', () => remade({ isClear: $('back').checked }));
$('set').addEventListener('change', () => {
  const set = $('set').value;
  change(() => {
    if (photo && !plan.isTouched) { plan.set = set; remake(); return; }
    const cells = moveTo(plan, set, pickIn); // 손으로 고친 도안은 칸마다 가까운 색으로만
    Object.assign(plan, { set, cells, order: orderOf(cells) });
    brush = plan.order[0] ?? pickIn('#d3222f', set);
  });
});
function askGauge() {
  const { gauge } = plan;
  const hint = `지금은 ${sizeText(plan)}예요.`;
  const done = (more) => change(() => { const was = aspectOf(plan); plan.gauge = { ...gauge, ...more }; if (photo && !plan.isTouched && was !== aspectOf(plan)) remake(); });
  if (plan.craft === 'bead') askOptions({ name: '비즈 크기', button: '이대로 하기', hint, fields: [{ name: 'mm', label: '한 알의 너비', type: 'radio', start: String(gauge.mm), options: [['5', '5mm (보통 비즈)'], ['2.6', '2.6mm (미니 비즈)'], ['10', '10mm (큰 비즈)']] }] }, ({ mm }) => done({ mm: Number(mm) }));
  else if (plan.craft === 'stitch') askOptions({ name: '십자수 천', button: '이대로 하기', hint, fields: [{ name: 'count', label: '천의 카운트 (1인치에 드는 칸)', type: 'radio', start: String(gauge.count), options: [['11', '11카운트 (칸이 큼)'], ['14', '14카운트 (가장 흔함)'], ['16', '16카운트'], ['18', '18카운트 (칸이 작음)']] }] }, ({ count: n }) => done({ count: Number(n) }));
  else askOptions({ name: '뜨개 게이지', button: '이대로 하기', hint: `${hint} 가로세로 10cm를 떠 보고 센 코와 단을 적으면 완성 크기와 비율이 맞아요.`, fields: [
    { name: 'stitches', label: '10cm에 몇 코', type: 'number', start: gauge.stitches, min: 5, max: 60, check: (v) => (v >= 5 && v <= 60 ? '' : '5에서 60 사이로 적어 주세요') },
    { name: 'lines', label: '10cm에 몇 단', type: 'number', start: gauge.lines, min: 5, max: 80, check: (v) => (v >= 5 && v <= 80 ? '' : '5에서 80 사이로 적어 주세요') },
    { name: 'isRound', label: '뜨는 방법', type: 'radio', start: gauge.isRound ? 'yes' : '', options: [['', '평뜨기 (줄마다 되돌아와요)'], ['yes', '원통뜨기 (늘 오른쪽에서)']] },
  ] }, ({ stitches, lines, isRound }) => done({ stitches, lines, isRound: Boolean(isRound) }));
}

/* ---------- 뒤집기·자르기 ---------- */
function reshape() {
  const isIn = (all) => (v) => (all + v > MOST_SIDE ? `한쪽은 ${MOST_SIDE}칸까지예요` : all + v < 1 ? '남는 칸이 없어요' : '');
  const sides = [['left', '왼쪽'], ['right', '오른쪽'], ['top', '위쪽'], ['bottom', '아래쪽']];
  askOptions({ name: '도안 모양 바꾸기', button: '바꾸기', fields: [
    { name: 'how', label: '무엇을 할까요', type: 'radio', start: 'flip', options: [['flip', '좌우 뒤집기'], ['turn', '옆으로 돌리기'], ['trim', '둘레의 빈칸 잘라 내기'], ['grow', '둘레에 칸 더하기·빼기'], ['repeat', '무늬 되풀이하기']] },
    ...sides.map(([name, word]) => ({ name, label: `${word} (빼려면 -3처럼)`, type: 'number', start: 0, min: -MOST_SIDE, max: MOST_SIDE, check: isIn(['left', 'right'].includes(name) ? plan.cols : plan.rows), when: (v) => v.how === 'grow' })),
    { name: 'across', label: '옆으로 몇 번', type: 'number', start: 2, min: 1, max: 20, check: (v) => (v >= 1 && v * plan.cols <= MOST_SIDE ? '' : `한쪽은 ${MOST_SIDE}칸까지예요`), when: (v) => v.how === 'repeat' },
    { name: 'down', label: '아래로 몇 번', type: 'number', start: 1, min: 1, max: 20, check: (v) => (v >= 1 && v * plan.rows <= MOST_SIDE ? '' : `한쪽은 ${MOST_SIDE}칸까지예요`), when: (v) => v.how === 'repeat' },
  ] }, ({ how, left, right, top, bottom, across, down }) => {
    const [cols, rows] = [plan.cols + left + right, plan.rows + top + bottom];
    if (how === 'grow' && (cols < 1 || rows < 1 || cols > MOST_SIDE || rows > MOST_SIDE)) { toast(`한쪽은 1칸에서 ${MOST_SIDE}칸까지예요`); return; }
    const made = { flip: () => flip(plan), turn: () => turn(plan), trim: () => trim(plan), grow: () => grow(plan, { left, right, top, bottom }), repeat: () => repeat(plan, Math.round(across), Math.round(down)) }[how]();
    if (made === plan || (how === 'trim' && made.cols === plan.cols && made.rows === plan.rows)) { toast('둘레에 잘라 낼 빈칸이 없어요'); return; }
    change(() => { Object.assign(plan, { cols: made.cols, rows: made.rows, cells: made.cells, follow: null, isTouched: true }); });
    board.fit();
  });
}

/* ---------- 따라 만들기 ---------- */
const lineWord = () => (plan.craft === 'knit' ? '단' : '줄');
const guide = () => { plan.follow ??= { by: plan.craft === 'bead' ? 'color' : 'row', row: 1, at: legend[0]?.at, done: [] }; return plan.follow; };
function spotNow() {
  const { by, row, at } = guide();
  if (by === 'color') return (i) => plan.cells[i] === at;
  const { r } = lineOf(plan, row);
  return (i) => Math.floor(i / plan.cols) === r;
}
function drawGuide() {
  const go = guide();
  if (!legend.some(({ at }) => at === go.at)) go.at = legend[0]?.at;
  $('byRow').setAttribute('aria-pressed', go.by === 'row');
  $('byColor').setAttribute('aria-pressed', go.by === 'color');
  $('byRow').textContent = `${lineWord()}마다`;
  const chip = (at, words) => { const el = make('span', {}); const one = legend.find((l) => l.at === at); el.append(dyed(make('i', { textContent: at === EMPTY ? (plan.craft === 'knit' ? '바탕' : '비움') : plan.set === 'yarn' ? one.code : one.no }), at === EMPTY ? '#ffffff' : one.hex), words); return el; };
  if (go.by === 'row') {
    const { isBack } = lineOf(plan, go.row);
    const runs = runsOf(plan, go.row);
    $('guideWhere').textContent = `${go.row}${lineWord()} / ${plan.rows} · ${isBack ? '← 오른쪽부터' : '왼쪽부터 →'}`;
    $('guideRuns').replaceChildren(...(runs.length ? runs.map(({ at, n }) => chip(at, String(n))) : ['이 줄은 비어 있어요']));
    $('guideBack').disabled = go.row <= 1;
    $('guideNext').textContent = go.row >= plan.rows ? '다 만들었어요' : `다 했어요, 다음 ${lineWord()}`;
    board.toRow(lineOf(plan, go.row).r);
  } else {
    const i = legend.findIndex(({ at }) => at === go.at);
    const one = legend[i];
    const isDone = go.done.includes(go.at);
    $('guideWhere').textContent = `${legend.length}색 가운데 ${go.done.filter((at) => legend.some((l) => l.at === at)).length}색 끝냄`;
    $('guideRuns').replaceChildren(...(one ? [chip(one.at, `${wordOf(one.at)} ${one.n.toLocaleString()}${CRAFTS[plan.craft].unit}${isDone ? ' · 끝냄' : ''}`)] : ['칠한 칸이 없어요']));
    $('guideBack').disabled = i <= 0;
    $('guideNext').textContent = i >= legend.length - 1 ? '이 색까지 다 했어요' : '다 했어요, 다음 색';
  }
  $('guideBack').textContent = go.by === 'row' ? `앞 ${lineWord()}` : '앞 색';
}
function moveGuide(by) {
  const go = guide();
  const i = legend.findIndex(({ at }) => at === go.at);
  if (by > 0 && go.by === 'color' && !go.done.includes(go.at)) go.done.push(go.at);
  const isEnd = go.by === 'row' ? go.row + by > plan.rows : i + by >= legend.length;
  if (isEnd) toast('끝까지 왔어요. 수고하셨어요!', false, 5000);
  else if (go.by === 'row') go.row = Math.max(1, go.row + by);
  else go.at = legend[Math.max(0, i + by)].at;
  draw();
  keep();
}
/** 도안의 칸을 누르면 그 줄·그 색으로 */
function jumpTo(i) {
  const go = guide();
  if (go.by === 'color') { if (plan.cells[i] === EMPTY) return; go.at = plan.cells[i]; } else { const r = Math.floor(i / plan.cols); go.row = plan.craft === 'knit' ? plan.rows - r : r + 1; }
  draw();
  keep();
}
let awake = null;
async function startGuide(isOn) {
  if (isOn && !legend.length) { toast('먼저 칸을 칠해 주세요'); return; }
  mode = isOn ? 'follow' : '';
  draw();
  try { if (isOn) awake = await navigator.wakeLock?.request('screen'); else { await awake?.release(); awake = null; } } catch { awake = null; } // 만드는 동안 화면이 안 꺼지게. 안 되는 기기도 있음
}

/* ---------- 간직하기 ---------- */
let timer;
function keep() { clearTimeout(timer); timer = setTimeout(saveNow, 600); }
const titleOf = (one) => one.title || `${CRAFTS[one.craft].name} 도안 ${one.cols}×${one.rows}`;
async function saveNow() {
  clearTimeout(timer);
  if (!plan || isSample || !plan.cells.some((at) => at !== EMPTY)) return;
  const one = structuredClone(plan);
  const list = ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id);
  const isKept = await store.put({ list: [{ id: one.id, name: titleOf(one), at: Date.now(), info: `${CRAFTS[one.craft].name} · ${one.cols}×${one.rows}칸 · ${countColors(one.cells).length}색${one.follow?.by === 'row' && one.follow.row > 1 ? ` · ${one.follow.row}${one.craft === 'knit' ? '단' : '줄'}까지` : ''}` }, ...list], [one.id]: one });
  if (!isKept && !saveNow.isTold) { saveNow.isTold = true; toast('이 브라우저에는 남겨 둘 수 없어요. 나가기 전에 저장해 주세요', false, 9000); }
}
async function goHome() {
  const saving = saveNow();
  if (mode === 'follow') startGuide(false);
  await saving;
  plan = photo = null;
  $('desk').hidden = $('pick').hidden = true;
  $('start').hidden = false;
  $('toast').hidden = true;
  document.documentElement.classList.remove('mm-lock');
  await listMine();
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
}
const FEW = 2;
async function listMine(isAll = false) {
  const list = (await store.get('list')) ?? [];
  $('mine').hidden = !list.length;
  $('mineAll').hidden = isAll || list.length <= FEW;
  $('mineAll').textContent = `모두 보기 (${list.length}개)`;
  $('mineList').replaceChildren(...(isAll ? list : list.slice(0, FEW)).map((one) => {
    const go = button('', async () => {
      const [kept, picture] = [await store.get(one.id), await store.get(`${one.id}-photo`)];
      if (!kept) { toast('이 도안을 찾지 못했어요'); return; }
      [plan, photo, isSample] = [kept, picture ?? null, false];
      open();
    });
    go.append(make('b', { textContent: one.name }), make('span', { textContent: `${one.info} · ${dayOf(one.at)}에 고침` }));
    const drop = button('지우기', () => askOptions({ name: `'${one.name}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await store.put({ list: ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id), [one.id]: null, [`${one.id}-photo`]: null }); await listMine(); toast('지웠어요'); }), { ariaLabel: `${one.name} 지우기` });
    return make('li', {}, go, drop);
  }));
}

/* ---------- 사진 넣기 ---------- */
const crop = cropOn($('cropView'));
async function take(file) {
  if (!file) return;
  $('why').hidden = true;
  const got = await busy('사진을 여는 중', () => openPhoto(file));
  if (!got) return;
  $('start').hidden = $('desk').hidden = true;
  $('pick').hidden = false;
  document.documentElement.classList.add('mm-lock');
  crop.open(got.canvas);
}
function fromCrop() {
  const { part, photo: from } = crop;
  const s = Math.min(1, PHOTO / Math.max(part.w, part.h));
  isSample = false;
  fromPicture(redraw(from, part.w * s, part.h * s, { part }), craft);
  crop.close();
}
const askCraft = (run) => askOptions({ name: '무엇을 만드세요?', button: '도안 만들기', fields: [{ name: 'kind', label: '만들 것', type: 'radio', start: craft, options: Object.entries(CRAFTS).map(([id, { name }]) => [id, name]) }] }, run);
const takeAny = (file) => { if (file) askCraft(({ kind }) => { craft = kind; take(file); }); };
function startBlank() {
  const side = (name, label, start) => ({ name, label, type: 'number', start, min: 2, max: MOST_SIDE, check: (v) => (v >= 2 && v <= MOST_SIDE ? '' : `2에서 ${MOST_SIDE} 사이로 적어 주세요`) });
  askOptions({ name: '빈 모눈에 그리기', button: '그리기', fields: [{ name: 'kind', label: '만들 것', type: 'radio', start: craft, options: Object.entries(CRAFTS).map(([id, { name }]) => [id, name]) }, side('cols', '가로 칸', BOARD), side('rows', '세로 칸', BOARD)] }, ({ kind, cols, rows }) => {
    plan = { ...blankPlan(kind), cols: Math.round(cols), rows: Math.round(rows) };
    plan.cells = Array(plan.cols * plan.rows).fill(EMPTY);
    [photo, isSample] = [null, false];
    open();
    toast('색을 고르고 칸을 누르면 칠해져요');
  });
}

/* ---------- 저장 ---------- */
const measure = measurer();
let lastSave = {};
const KINDS = [['pdf', '인쇄할 도안 (PDF, 색 목록 포함)'], ['png', '도안 그림 (번호와 색 목록)'], ['dots', '완성 모습 그림 (번호 없이)'], ['txt', '줄마다 읽는 글 (빨강 3, 흰색 5…)']];
function saveAs() {
  if (!legend.length) { toast('먼저 칸을 칠해 주세요'); return; }
  const start = { kind: isTouch ? 'png' : 'pdf', cells: 'normal', isMono: false, ...lastSave };
  const cells = Object.entries(CELLS).filter(([id]) => id !== 'real' || canBeReal(plan));
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', fields: [
    { name: 'title', label: '도안 이름', type: 'text', start: plan.title, placeholder: titleOf(plan) },
    { name: 'kind', label: '종류', type: 'radio', start: start.kind, options: KINDS },
    { name: 'cells', label: '칸 크기', type: 'select', start: cells.some(([id]) => id === start.cells) ? start.cells : 'normal', options: cells, when: (v) => v.kind === 'pdf' },
    { name: 'isMono', label: '색 없이 번호만 (흑백 인쇄)', type: 'check', start: start.isMono, when: (v) => v.kind === 'pdf' },
  ] }, async (v) => {
    lastSave = v;
    if (v.title.trim() !== plan.title) { plan.title = v.title.trim(); isSample = false; keep(); }
    const file = await busy('만드는 중', () => fileOf(v));
    if (file) showResult([{ ...file, next: { label: '다른 종류로 저장하기', go: () => { $('done').close(); saveAs(); } } }], { save: true });
  });
}
const toPng = (canvas) => new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
/** 번호 없이 색만. 칸이 또렷하게 정수 배로 */
function dots() {
  const k = aspectOf(plan);
  const w = Math.max(4, Math.floor(1200 / Math.max(plan.cols, plan.rows * k)));
  const canvas = make('canvas', { width: plan.cols * w, height: Math.round(plan.rows * w * k) });
  const ctx = canvas.getContext('2d');
  const all = colorsOf(plan);
  plan.cells.forEach((at, i) => { if (at === EMPTY) return; const r = Math.floor(i / plan.cols); const top = Math.round(r * w * k); ctx.fillStyle = all[at].hex; ctx.fillRect((i % plan.cols) * w, top, w, Math.round((r + 1) * w * k) - top); });
  return canvas;
}
function asText() {
  const word = (at) => { const one = legend.find((l) => l.at === at); return plan.set === 'yarn' ? one.code : one.no; };
  const unit = lineWord();
  const lines = Array.from({ length: plan.rows }, (_, i) => `${i + 1}${unit}${plan.craft === 'knit' ? (lineOf(plan, i + 1).isBack ? ' (오른쪽부터)' : ' (왼쪽부터)') : ''}: ${wordsOf(plan, i + 1, word) || '비움'}`);
  return [titleOf(plan), factsOf(plan, legend).join(' · '), '', '[색]', ...legend.map((one) => `${plan.set === 'yarn' || one.no === one.code ? '' : `${one.no} = `}${wordOf(one.at)} ${one.n}${CRAFTS[plan.craft].unit}${one.more ? ` (${one.more})` : ''}`), '', `[${unit}마다]`, ...lines].join('\r\n');
}
async function fileOf({ kind, cells, isMono }) {
  const name = safeName(titleOf(plan));
  if (kind === 'txt') return { name: `${name}.txt`, blob: new Blob([`\ufeff${asText()}`], { type: 'text/plain' }), note: plan.craft === 'knit' ? '아래 단부터 뜨는 차례예요' : '맨 윗줄부터예요' };
  if (kind === 'dots') return { name: `${name}_완성.png`, blob: await toPng(dots()) };
  if (kind === 'png') {
    const { page, ops } = drawSheet(plan, legend, { measure });
    const canvas = make('canvas');
    drawPage(ops, canvas, Math.min(2, 8000 / Math.max(page.width, page.height), Math.sqrt(16e6 / (page.width * page.height))), { page });
    return { name: `${name}.png`, blob: await toPng(canvas) };
  }
  const { page, pages, cell, sheets } = drawBook(plan, legend, { cells, isMono, measure });
  const blob = await makePdf(pages, titleOf(plan), (i) => { progress(i / pages.length, `${i + 1}쪽을 만드는 중 (${pages.length}쪽)`); return true; }, { page });
  return { name: `${name}.pdf`, blob, look: await firstLook(pages, page, 1.2), note: `${pages.length}쪽 (모눈 ${sheets}장)${cells === 'real' ? ". 인쇄할 때 '실제 크기(100%)'로 고르세요" : cell < 7 ? '. 칸이 작아요. 번호가 안 보이면 칸 크기를 보통으로 해 보세요' : ''}` };
}

/* ---------- 단추 잇기 ---------- */
setupUi({ undo: () => step(past, next) });
for (const el of root.querySelectorAll('[data-craft]')) el.addEventListener('click', () => { craft = el.dataset.craft; $('file').click(); });
$('file').addEventListener('change', () => { take($('file').files[0]); $('file').value = ''; });
$('blank').addEventListener('click', startBlank);
$('sample').addEventListener('click', () => { isSample = true; fromPicture(samplePicture(), 'bead', { cols: 40, isClear: true }); });
$('pickNo').addEventListener('click', () => $('file').click());
$('pickGo').addEventListener('click', fromCrop);
$('home').addEventListener('click', goHome);
$('undo').addEventListener('click', () => step(past, next));
$('redo').addEventListener('click', () => step(next, past));
$('size').addEventListener('click', () => { if (mode === 'follow') startGuide(false); mode = mode === 'size' ? '' : 'size'; draw(); });
$('sizesOk').addEventListener('click', () => { mode = ''; draw(); });
$('own').addEventListener('click', chooseOwn);
$('gauge').addEventListener('click', askGauge);
$('shape').addEventListener('click', reshape);
$('follow').addEventListener('click', () => startGuide(mode !== 'follow'));
$('guideEnd').addEventListener('click', () => startGuide(false));
$('byRow').addEventListener('click', () => { guide().by = 'row'; draw(); keep(); });
$('byColor').addEventListener('click', () => { guide().by = 'color'; draw(); keep(); });
$('guideBack').addEventListener('click', () => moveGuide(-1));
$('guideNext').addEventListener('click', () => moveGuide(1));
$('save').addEventListener('click', saveAs);
$('swap').addEventListener('click', swap);
$('closer').addEventListener('click', () => board.scaleBy(1.7));
$('whole').addEventListener('click', () => board.fit());
for (const el of $('tools').querySelectorAll('[data-tool]')) el.addEventListener('click', () => use(el.dataset.tool));
$('shadesFind').addEventListener('input', () => { const want = $('shadesFind').value.trim().toLowerCase(); for (const el of $('shadesList').children) el.hidden = !el.dataset.find.includes(want); });
$('shadesAll').addEventListener('click', () => setAll(true));
$('shadesNone').addEventListener('click', () => setAll(false));
$('shadesClose').addEventListener('click', () => $('shades').close());
$('shadesGo').addEventListener('click', () => { if (picking.many.size < 2) { toast('색을 둘 이상 골라 주세요'); return; } $('shades').close(); picking.run(picking.many); });
document.addEventListener('keydown', (e) => {
  if (!plan || document.querySelector('dialog[open]')) return;
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase();
    if (key === 's') { e.preventDefault(); saveAs(); } else if (key === 'z') { e.preventDefault(); if (e.shiftKey) step(next, past); else step(past, next); } else if (key === 'y') { e.preventDefault(); step(next, past); }
  } else if (mode === 'follow' && !e.target.closest?.('button') && ['ArrowRight', 'ArrowDown', ' ', 'ArrowLeft', 'ArrowUp'].includes(e.key)) { e.preventDefault(); moveGuide(/Left|Up/.test(e.key) ? -1 : 1); }
});
for (const kind of ['dragover', 'drop']) root.addEventListener(kind, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (kind === 'drop' && !plan) takeAny(e.dataTransfer.files[0]); });
document.addEventListener('paste', (e) => { const file = [...(e.clipboardData?.files ?? [])].find(({ type }) => type.startsWith('image/')); if (file && !plan && !document.querySelector('dialog[open]')) { e.preventDefault(); takeAny(file); } });
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
store.get('own').then((kept) => { owned = kept ?? {}; });
listMine();
root.classList.add('is-ready');
