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
import { aspectOf, BOARD, boardsOf, colorsOf, colsFor, colsOnBoards, CRAFTS, flip, grow, legendOf, lineOf, moveTo, orderOf, repeat, runsOf, sizeOf, sizeText, trim, turn, unitPlan, wordsOf } from './plan.js';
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
let source = null; // 자르기 전 사진 (다시 연 도안이면 잘라 둔 사진)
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
const wordOf = (at) => { const { code, hex } = colorsOf(plan)[at]; const name = legend.find((one) => one.at === at)?.name ?? nameOf(hex); return code === name ? name : `${code} ${name}`; };

/* ---------- 그리기 ---------- */
const board = boardOn($('board'), {
  stroke, moved: () => { $('whole').disabled = board.zoom <= 1; },
  end: () => { if (mode === 'follow') return; draw(); keep(); },
  tap: (i) => { if (mode === 'follow') jumpTo(i); },
  cancel: () => { if (mode !== 'follow' && past.length && lastKind === 'stroke') { put(past.pop()); lastKind = null; draw(); } },
});
let legend = [];
function draw() {
  plan.order = orderOf(plan.cells, plan.order);
  legend = legendOf(plan);
  showBoard();
  drawColors();
  drawFacts();
  $('again').hidden = !photo;
  $('undo').disabled = !past.length;
  $('redo').disabled = !next.length;
  $('size').setAttribute('aria-pressed', mode === 'size');
  $('follow').setAttribute('aria-pressed', mode === 'follow');
  $('tools').hidden = $('colors').hidden = Boolean(mode);
  $('sizes').hidden = mode !== 'size';
  $('guide').hidden = mode !== 'follow';
  if (mode === 'size') drawSizes();
  if (mode === 'follow') drawGuide();
  $('guideZoom').textContent = board.zoom > 1 ? '전체 보기' : '크게 보기';
}
function showBoard() {
  const all = colorsOf(plan);
  const no = new Map(legend.map((one) => [one.at, one.no]));
  board.show({ cols: plan.cols, rows: plan.rows, cells: plan.cells, aspect: aspectOf(plan), isUp: CRAFTS[plan.craft].first === 'bottom', hexOf: (at) => all[at].hex, wordOf: (at) => no.get(at) ?? '', longest: Math.max(1, ...legend.map((one) => one.no.length)), spot: mode === 'follow' ? spotNow() : null, line: mode === 'follow' && guide().by === 'row' ? lineOf(plan, guide().row).r : null });
}
function drawFacts() {
  const [cells, size, , n] = factsOf(plan, legend);
  const boards = plan.craft === 'bead' && plan.gauge.mm === 5 ? `네모 판 ${boardsOf(plan)}장` : plan.craft === 'stitch' ? `${plan.gauge.count}카운트` : '';
  $('facts').textContent = [cells, `완성 ${size}`, `${legend.length}색`, n, boards].filter(Boolean).join(' · ');
}
function drawColors() {
  const { unit } = CRAFTS[plan.craft];
  const kept = $('colors').scrollLeft;
  const chip = ({ at }) => dyed(button('', () => { brush = at; if (['rub', 'move'].includes(board.tool)) use('pen'); drawColors(); }, { ariaPressed: String(brush === at), title: wordOf(at) }), colorsOf(plan)[at].hex);
  const placed = plan.order.map((at) => legend.find((one) => one.at === at)).filter(Boolean); // 칠하는 동안 자리가 안 바뀌게 처음 차례대로
  const list = brush === EMPTY || placed.some(({ at }) => at === brush) ? placed : [...placed, { ...colorsOf(plan)[brush], at: brush, no: colorsOf(plan)[brush].code, n: 0 }];
  const blank = button('빈칸', () => { brush = EMPTY; if (['rub', 'move'].includes(board.tool)) use('pen'); drawColors(); }, { ariaPressed: String(brush === EMPTY), title: '채우기로 바탕을 비울 때' });
  const more = button('+ 다른 색', () => chooseColor('칠할 색 고르기', (at) => { brush = at; if (['rub', 'move'].includes(board.tool)) use('pen'); drawColors(); $('colors').scrollLeft = 1e6; }));
  $('colors').replaceChildren(blank, more, ...list.map((one) => { const el = chip(one); el.dataset.at = one.at; el.append(make('span', { textContent: plan.set === 'yarn' ? one.code : one.no }), make('small', { textContent: [plan.set === 'yarn' ? '' : nameOf(one.hex), one.n ? `${one.n.toLocaleString()}${unit}` : '고른 색'].filter(Boolean).join(' ') })); return el; }));
  $('colors').scrollLeft = kept;
}
function use(name) {
  board.tool = name;
  for (const el of $('tools').querySelectorAll('[data-tool]')) el.setAttribute('aria-pressed', el.dataset.tool === name);
}

/* ---------- 바꾸기와 되돌리기 ---------- */
const PAST = 60;
const shot = () => { const { cols, rows, cells, set, order, gauge, made, isTouched } = plan; return { of: photo, own: owned, cols, rows, cells, set, order, gauge, made, isTouched }; };
function put({ of, own, ...was }) { if (of !== photo) keepPhoto(of); if (own !== owned) keepOwn(own); Object.assign(plan, was); if (brush !== EMPTY && !colorsOf(plan)[brush]) brush = EMPTY; }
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
  if (plan.order.length && !plan.order.includes(brush)) brush = plan.order[0]; // 되돌려 없어진 색을 쥐고 있지 않게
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
  if (isFirst) { past = [...past, shot()].slice(-PAST); next = []; lastKind = 'stroke'; isSample = false; plan.isTouched = true; plan.cells = [...plan.cells]; }
  const spots = tool === 'pour' ? patch(plan.cells, plan.cols, plan.rows, list[0]) : list;
  for (const i of spots) plan.cells[i] = want;
  plan.order = orderOf(plan.cells, plan.order);
  if (isFirst && want !== EMPTY && !legend.some(({ at }) => at === want)) legend = legendOf(plan);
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
const count = () => { $('shadesGo').textContent = { [$('shadesList').children.length]: '모든 색 쓰기', 0: '색을 골라 주세요', 1: '한 색 더 골라 주세요' }[picking.many.size] ?? `${picking.many.size}색만 쓰기`; };
const chooseColor = (title, run) => openShades({ title, hint: `${PALETTES[plan.set].name}. 화면의 색은 실물과 조금 다를 수 있어요.`, list: sorted(plan.set).filter((i) => usable(plan.set).includes(i)), run });
const setAll = (isOn) => { for (const el of $('shadesList').children) { if (el.hidden) continue; const i = Number(el.dataset.at); if (isOn) picking.many.add(i); else picking.many.delete(i); el.setAttribute('aria-pressed', isOn); } count(); };
function chooseOwn() {
  const { set } = plan;
  openShades({
    title: '가진 색만 쓰기', hint: '집에 있는 색을 모두 눌러 주세요. 다음에 와도 기억해요.', list: sorted(set), many: new Set(owned[set]?.length ? usable(set) : []),
    run: (many) => {
      const all = colorsOf(plan);
      change(() => { keepOwn({ ...owned, [set]: many.size === all.length ? null : [...many].map((i) => all[i].code) }); if (photo) remake(); else plan.cells = moveTo(plan, set, pickIn); });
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
const keepOwn = (own) => { owned = own; store.put({ own }); };
const keepPhoto = (one) => { photo = one; store.put({ [`${plan.id}-photo`]: one }); };
const pointsOf = (canvas) => { const { data, width, height } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); return { data, width, height }; };
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blankPlan = (kind) => { const { sets: [set], cols, most, gauge } = CRAFTS[kind]; return { id: newId(), title: '', craft: kind, set, cols, rows: cols, cells: [], order: [], gauge, made: { cols, most, tone: 'plain', isClear: false }, follow: null, isTouched: false }; };
function fromPicture(canvas, kind, more = {}) {
  plan = blankPlan(kind);
  Object.assign(plan.made, more);
  keepPhoto(pointsOf(canvas));
  remake();
  open(isSample ? '' : 'size'); // 사진을 넣고 처음 할 일은 크기와 색 수 정하기
}
function open(first = '', isNew = true) {
  mode = first;
  [past, next, lastKind] = [[], [], null];
  brush = legendOf(plan)[0]?.at ?? pickIn('#d3222f', plan.set);
  $('start').hidden = $('pick').hidden = true;
  $('desk').hidden = false;
  document.documentElement.classList.add('mm-lock');
  use(plan.cells.some((one) => one !== EMPTY) ? 'move' : 'pen');
  draw();
  board.fit();
  if (isNew) keep(); // 열어 보기만 했으면 목록의 차례가 안 바뀌게
}

/* ---------- 크기·색 수 ---------- */
function drawSizes() {
  const { most, tone, isClear } = plan.made;
  for (const id of ['colsBox', 'mostBox', 'toneBox', 'backBox']) $(id).hidden = !photo;
  if (document.activeElement !== $('cols')) $('cols').value = plan.cols;
  if (document.activeElement !== $('colsNow')) $('colsNow').value = plan.cols;
  const all = Math.min(60, usable(plan.set).length);
  $('most').max = all;
  if (document.activeElement !== $('most')) $('most').value = most;
  $('mostNow').textContent = Math.min(most, all);
  $('fitTo').hidden = !photo;
  $('fitTo').textContent = plan.craft === 'bead' ? '판에 맞추기' : 'cm로 맞추기';
  $('gauge').textContent = { bead: '비즈 크기', stitch: '천 카운트', knit: '게이지' }[plan.craft];
  $('set').replaceChildren(...CRAFTS[plan.craft].sets.map((value) => make('option', { value, textContent: PALETTES[value].name.split(' (')[0], selected: value === plan.set })));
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
$('back').addEventListener('change', () => {
  const isClear = $('back').checked;
  const was = plan.cells.length;
  remade({ isClear });
  const gone = was - plan.cells.filter((at) => at !== EMPTY).length;
  if (isClear) toast(gone ? `가장자리와 이어진 비슷한 색 ${gone.toLocaleString()}칸을 비웠어요` : '비울 바탕을 찾지 못했어요. 지우개로 지워 주세요', Boolean(gone));
});
$('set').addEventListener('change', () => {
  const set = $('set').value;
  change(() => {
    if (photo && !plan.isTouched) { plan.set = set; remake(); return; }
    const cells = moveTo(plan, set, pickIn); // 손으로 고친 도안은 칸마다 가까운 색으로만
    Object.assign(plan, { set, cells, order: orderOf(cells) });
    brush = plan.order[0] ?? pickIn('#d3222f', set);
  });
});
$('colsNow').addEventListener('change', () => { const n = Math.round(Number($('colsNow').value)); if (n >= LEAST_SIDE && n <= MOST_SIDE) remade({ cols: n }); else toast(`${LEAST_SIDE}에서 ${MOST_SIDE} 사이로 적어 주세요`); $('colsNow').value = plan.cols; });
$('colsNow').addEventListener('wheel', () => $('colsNow').blur(), { passive: true });
/** 판 수나 cm 로 가로 칸을 정함 */
function askFit() {
  const tall = photo.height / photo.width / aspectOf(plan);
  if (plan.craft === 'bead') {
    askOptions({ name: '판에 맞추기', button: '맞추기', hint: `네모난 판 한 장은 ${BOARD}×${BOARD}칸이에요. 그 안에서 가장 크게 만들어요.`, fields: [{ name: 'most', label: '판을 모두 몇 장까지 쓸까요', type: 'radio', start: '1', options: [1, 2, 4, 6, 9].map((n) => [n, Math.min(MOST_SIDE, colsOnBoards(tall, n, LEAST_SIDE))]).reduce((kept, one) => (kept.length && one[1] < kept.at(-1)[1] * 1.1 ? kept : [...kept, one]), []).map(([n, cols]) => [String(n), `${n}장까지 (가로 ${cols} × 세로 ${Math.max(1, Math.round(cols * tall))}칸)`]) }] }, ({ most }) => remade({ cols: Math.min(MOST_SIDE, colsOnBoards(tall, Number(most), LEAST_SIDE)) }));
    return;
  }
  askOptions({ name: '완성 크기로 맞추기', button: '맞추기', hint: `지금은 ${sizeText(plan)}예요.`, fields: [{ name: 'cm', label: '가로 몇 cm', type: 'number', start: Math.round(sizeOf(plan)[0]), min: 1, max: 300, check: (v) => { const n = colsFor(plan, v); return n >= LEAST_SIDE && n <= MOST_SIDE ? '' : n > MOST_SIDE ? `${MOST_SIDE}칸이 넘어요. 더 작게 적어 주세요` : '너무 작아요. 더 크게 적어 주세요'; } }] }, ({ cm }) => remade({ cols: colsFor(plan, cm) }));
}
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
    { name: 'how', label: '무엇을 할까요', type: 'radio', start: plan.craft === 'knit' ? 'repeat' : 'flip', options: [['flip', '좌우 뒤집기'], ['turn', '옆으로 돌리기'], ['trim', '둘레의 빈칸 잘라 내기'], ['grow', '둘레에 칸 더하기·빼기'], ['repeat', '무늬 되풀이하기']] },
    ...sides.map(([name, word]) => ({ name, label: `${word} (빼려면 -3처럼)`, type: 'number', start: 0, min: -MOST_SIDE, max: MOST_SIDE, check: isIn(['left', 'right'].includes(name) ? plan.cols : plan.rows), when: (v) => v.how === 'grow' })),
    { name: 'across', label: '옆으로 몇 번', type: 'number', start: plan.craft === 'knit' && !plan.gauge.isRound ? 1 : 2, min: 1, max: 20, check: (v) => (v >= 1 && v * plan.cols <= MOST_SIDE ? '' : `한쪽은 ${MOST_SIDE}칸까지예요`), when: (v) => v.how === 'repeat' },
    { name: 'down', label: plan.craft === 'knit' ? '위로 몇 번' : '아래로 몇 번', type: 'number', start: plan.craft === 'knit' && !plan.gauge.isRound && plan.rows * 2 <= MOST_SIDE ? 2 : 1, min: 1, max: 20, check: (v) => (v >= 1 && v * plan.rows <= MOST_SIDE ? '' : `한쪽은 ${MOST_SIDE}칸까지예요`), when: (v) => v.how === 'repeat' },
    { name: 'between', label: `사이에 띄울 ${lineWord()}`, type: 'number', start: 0, min: 0, max: 50, check: (v) => (v >= 0 ? '' : '0부터 적어 주세요'), when: (v) => v.how === 'repeat' && v.down > 1 },
  ] }, ({ how, left, right, top, bottom, across, down, between }) => {
    const [cols, rows] = [plan.cols + left + right, plan.rows + top + bottom];
    if (how === 'grow' && (cols < 1 || rows < 1 || cols > MOST_SIDE || rows > MOST_SIDE)) { toast(`한쪽은 1칸에서 ${MOST_SIDE}칸까지예요`); return; }
    if (how === 'repeat' && (plan.rows + between) * down - between > MOST_SIDE) { toast(`띄운 ${lineWord()}까지 더해 한쪽은 ${MOST_SIDE}칸까지예요`); return; }
    const made = { flip: () => flip(plan), turn: () => turn(plan), trim: () => trim(plan), grow: () => grow(plan, { left, right, top, bottom }), repeat: () => repeat(plan, Math.round(across), Math.round(down), Math.round(between)) }[how]();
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
    const { wide, times: all } = unitPlan(plan);
    const runs = runsOf(plan, go.row, wide);
    const times = runs.length > 1 ? all : 1;
    if (runs.length === 1 && wide < plan.cols) runs[0].n = plan.cols;
    $('guideWhere').textContent = `${go.row}${lineWord()} / ${plan.rows} · ${isBack ? '← 오른쪽부터' : '왼쪽부터 →'}`;
    $('guideRuns').replaceChildren(...(runs.length ? [...runs.map(({ at, n }) => chip(at, `${n}${CRAFTS[plan.craft].unit}`)), ...(times > 1 ? [make('span', { className: 'pn-times', textContent: `이대로 ${times}번` })] : [])] : ['이 줄은 비어 있어요']));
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
const LEAST_CELL = 12; // 칸을 셀 수 있는 너비(px)
function zoomGuide() { const { r, isBack } = guide().by === 'row' ? lineOf(plan, guide().row) : { r: plan.rows / 2, isBack: false }; board.close(r, isBack); draw(); }
let awake = null;
async function startGuide(isOn) {
  if (isOn && !legend.length) { toast('먼저 칸을 칠해 주세요'); return; }
  mode = isOn ? 'follow' : '';
  draw();
  if (!isOn) board.fit(); else if (board.cell < LEAST_CELL && guide().by === 'row') zoomGuide(); // 작은 화면에서는 줄이 실금처럼 보여서
  try { if (isOn) awake = await navigator.wakeLock?.request('screen'); else { await awake?.release(); awake = null; } } catch { awake = null; } // 만드는 동안 화면이 안 꺼지게. 안 되는 기기도 있음
}

/* ---------- 간직하기 ---------- */
let timer;
let isDirty = false; // 열어 보기만 한 도안은 다시 적지 않음: 목록의 차례가 바뀌지 않게
function keep() { isDirty = true; clearTimeout(timer); timer = setTimeout(saveNow, 600); }
const titleOf = (one) => one.title || `${CRAFTS[one.craft].name} 도안 ${one.cols}×${one.rows}`;
async function saveNow() {
  clearTimeout(timer);
  if (!plan || !isDirty || isSample || !plan.cells.some((at) => at !== EMPTY)) return;
  isDirty = false;
  const one = structuredClone(plan);
  const list = ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id);
  const isKept = await store.put({ list: [{ id: one.id, name: titleOf(one), at: Date.now(), info: `${one.follow?.by === 'row' && one.follow.row > 1 ? `${one.follow.row}${one.craft === 'knit' ? '단' : '줄'}째 · ` : ''}${CRAFTS[one.craft].name} · ${one.cols}×${one.rows}칸 · ${countColors(one.cells).length}색` }, ...list], [one.id]: one });
  if (!isKept && !saveNow.isTold) { saveNow.isTold = true; toast('이 브라우저에는 남겨 둘 수 없어요. 나가기 전에 저장해 주세요', false, 9000); }
}
async function goHome() {
  const saving = saveNow();
  if (mode === 'follow') startGuide(false);
  await saving;
  plan = photo = source = null;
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
      [plan, photo, source, isSample] = [kept, picture ?? null, null, false];
      open('', false);
      if (kept.follow && (kept.follow.row > 1 || kept.follow.done.length)) startGuide(true); // 하던 줄부터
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
  source = got.canvas;
  showCrop();
}
/** 만들던 도안이 있으면 그 설정 그대로 사진만 다시 자름 */
function showCrop() {
  if (mode === 'follow') startGuide(false);
  if (!source) { source = make('canvas', { width: photo.width, height: photo.height }); source.getContext('2d').putImageData(new ImageData(photo.data, photo.width, photo.height), 0, 0); } // 다시 연 도안은 잘라 둔 사진에서
  $('start').hidden = $('desk').hidden = true;
  $('pick').hidden = false;
  $('pickNo').textContent = plan ? '그만두기' : '다른 사진';
  document.documentElement.classList.add('mm-lock');
  crop.open(source);
}
function hideCrop() { crop.close(); $('pick').hidden = true; $('desk').hidden = false; draw(); board.fit(); }
function fromCrop() {
  const { part, photo: from } = crop;
  const s = Math.min(1, PHOTO / Math.max(part.w, part.h));
  const canvas = redraw(from, part.w * s, part.h * s, { part });
  if (plan) { change(() => { keepPhoto(pointsOf(canvas)); remake(); }); hideCrop(); return; }
  isSample = false;
  fromPicture(canvas, craft);
  crop.close();
}
const askCraft = (run) => askOptions({ name: '무엇을 만드세요?', button: '도안 만들기', fields: [{ name: 'kind', label: '만들 것', type: 'radio', start: craft, options: Object.entries(CRAFTS).map(([id, { name }]) => [id, name]) }] }, run);
const takeAny = (file) => { if (file) askCraft(({ kind }) => { craft = kind; take(file); }); };
function startBlank() {
  const side = (name, label, start) => ({ name, label, type: 'number', start, min: 2, max: MOST_SIDE, check: (v) => (v >= 2 && v <= MOST_SIDE ? '' : `2에서 ${MOST_SIDE} 사이로 적어 주세요`) });
  askOptions({ name: '빈 모눈에 그리기', button: '그리기', fields: [{ name: 'kind', label: '만들 것', type: 'radio', start: craft, options: Object.entries(CRAFTS).map(([id, { name }]) => [id, name]) }, side('cols', '가로 칸', BOARD), side('rows', '세로 칸', BOARD)] }, ({ kind, cols, rows }) => {
    plan = { ...blankPlan(kind), cols: Math.round(cols), rows: Math.round(rows) };
    plan.cells = Array(plan.cols * plan.rows).fill(EMPTY);
    [photo, source, isSample] = [null, null, false];
    open();
    toast('색을 고르고 칸을 누르면 칠해져요');
  });
}

/* ---------- 저장 ---------- */
const measure = measurer();
let lastSave = {};
const KINDS = [['pdf', '인쇄할 도안 (PDF, 색 목록 포함)'], ['real', '실물 크기 5mm 도안 (PDF, 투명한 판 밑에 깔기)'], ['png', '도안 그림 (번호와 색 목록)'], ['dots', '완성 모습 그림 (번호 없이)'], ['txt', '줄마다 읽는 글 (빨강 3, 흰색 5…)']];
function saveAs() {
  if (!legend.length) { toast('먼저 칸을 칠해 주세요'); return; }
  const start = { kind: isTouch ? 'png' : 'pdf', cells: 'normal', isMono: false, ...lastSave };
  const kinds = KINDS.filter(([id]) => id !== 'real' || canBeReal(plan));
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', fields: [
    { name: 'title', label: '도안 이름', type: 'text', start: plan.title, placeholder: titleOf(plan) },
    { name: 'kind', label: '종류', type: 'radio', start: kinds.some(([id]) => id === start.kind) ? start.kind : 'pdf', options: kinds },
    { name: 'cells', label: '칸 크기', type: 'select', start: start.cells, options: Object.entries(CELLS), when: (v) => v.kind === 'pdf' },
    { name: 'isMono', label: plan.craft === 'stitch' ? '색 없이 기호로 (흑백 인쇄)' : '색 없이 번호만 (흑백 인쇄)', type: 'check', start: start.isMono, when: (v) => ['pdf', 'real'].includes(v.kind) },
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
  const { wide, times } = unitPlan(plan);
  const lines = Array.from({ length: plan.rows }, (_, i) => `${i + 1}${unit}${plan.craft === 'knit' ? (lineOf(plan, i + 1).isBack ? ' (오른쪽부터)' : ' (왼쪽부터)') : ''}: ${wordsOf(plan, i + 1, word, wide) || '비움'}`);
  return [titleOf(plan), factsOf(plan, legend).join(' · '), '', '[색]', ...legend.map((one) => `${plan.set === 'yarn' || one.no === one.code ? '' : `${one.no} = `}${wordOf(one.at)} ${one.n}${CRAFTS[plan.craft].unit}${one.more ? ` (${one.more})` : ''}`), '', times > 1 ? `[${unit}마다] 적힌 대로 ${times}번 되풀이` : `[${unit}마다]`, ...lines].join('\r\n');
}
async function fileOf({ kind, cells: chosen, isMono }) {
  const cells = kind === 'real' ? 'real' : chosen;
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
  return { name: `${name}${cells === 'real' ? '_실물크기' : ''}${isMono ? '_흑백' : ''}.pdf`, blob, look: await firstLook(pages, page, 1.2), note: `${pages.length}쪽 (모눈 ${sheets}장)${cells === 'real' ? ". 인쇄할 때 '실제 크기(100%)'로 고르세요" : cell < 7 ? '. 칸이 작아요. 번호가 안 보이면 칸 크기를 보통으로 해 보세요' : ''}` };
}

/* ---------- 단추 잇기 ---------- */
setupUi({ undo: () => step(past, next) });
for (const el of root.querySelectorAll('[data-craft]')) el.addEventListener('click', () => { craft = el.dataset.craft; $('file').click(); });
$('file').addEventListener('change', () => { take($('file').files[0]); $('file').value = ''; });
$('blank').addEventListener('click', startBlank);
$('sample').addEventListener('click', () => { isSample = true; fromPicture(samplePicture(), 'bead', { cols: 40, isClear: true }); });
$('pickNo').addEventListener('click', () => { if (plan) hideCrop(); else $('file').click(); });
$('pickGo').addEventListener('click', fromCrop);
$('again').addEventListener('click', showCrop);
$('home').addEventListener('click', goHome);
$('undo').addEventListener('click', () => step(past, next));
$('redo').addEventListener('click', () => step(next, past));
$('size').addEventListener('click', () => { if (mode === 'follow') startGuide(false); mode = mode === 'size' ? '' : 'size'; draw(); });
$('sizesOk').addEventListener('click', () => { mode = ''; draw(); });
$('own').addEventListener('click', chooseOwn);
$('gauge').addEventListener('click', askGauge);
$('fitTo').addEventListener('click', askFit);
$('shape').addEventListener('click', reshape);
$('follow').addEventListener('click', () => startGuide(mode !== 'follow'));
$('guideZoom').addEventListener('click', () => { if (board.zoom > 1) { board.fit(); draw(); } else zoomGuide(); });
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
