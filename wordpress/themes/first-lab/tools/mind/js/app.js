// 화면 묶기: 시작 → 마인드맵 고치기(가지 뻗기·옮기기·글로 고치기) → 외우기 → 저장
import { drawPage, FAMILY, firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { zip } from '../../pdf/js/office.js';
import { zipLib } from '../../pdf/js/libs.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { ACCEPT, named, picInfo, readMap, xmindFiles } from './files.js';
import { bestSheets, layout, onPaper, opsOf, SHAPES, svgOf, toSheets, withNameLine } from './layout.js';
import { HUE_NAMES, HUES, MARKS, THEMES } from './look.js';
import { SAMPLES } from './samples.js';
import { count, find, fromOutline, fromText, has, leaf, MOST, move, newId, settle, toList, toText, walk } from './tree.js';
import { makeView } from './view.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });
const isTouch = matchMedia('(pointer:coarse)').matches;
const store = shelf('fl-mind', 'maps');
const measure = measurer();

let map = null; // { id, root, shape, theme, isSlim 줄을 짧게, quiz 외우던 것 { from, hidden, missed } }
let chosen = null; // 고른 가지 id
let [past, next] = [[], []]; // 되돌리기: [{ text: 그때의 지도, chosen: 고른 가지 }]
let pics = new Map(); // 사진 id → { blob, url }
let recall = null; // 외우는 중이면 { hidden: 가린 것, missed: 몰랐던 것, folded, from: 몇 째 단계부터, deep: 가장 깊은 단계 }
let isStyling = false; // 모양을 고르는 중
let pen = null; // 글을 고치는 중이면 { id, isNew, back }

const nodeAt = (id) => find(map.root, id);
const here = () => nodeAt(chosen);

/* ---------- 그리기 ---------- */
const view = makeView({ stage: $('stage'), group: $('view'), measure, urlOf: (id) => pics.get(id)?.url, on: {
  moved: placePen,
  canDrag: (id) => !recall && !pen && id !== map.root.id,
  tap(id) {
    if (recall) { if (id) flip(id); return; }
    endPen();
    if (id && nodeAt(id)) choose(id); else rest();
  },
  open(id) { if (recall) flip(id); else { endPen(); if (nodeAt(id)) { choose(id); startPen(); } } },
  unfold(id) { choose(id); change(() => { nodeAt(id).node.folded = false; }); },
  drop(id, { id: toId, where }) {
    const to = nodeAt(toId);
    change(() => {
      if (where === 'in') { move(map.root, id, toId); return; }
      if (move(map.root, id, to.up.id, to.up.kids.indexOf(to.node) + (where === 'after' ? 1 : 0)) && to.up === map.root) nodeAt(id).node.side = to.node.side; // 놓은 쪽으로
    });
    choose(id);
  },
} });
/** still: 화면에서 제자리에 둘 가지 (없으면 고른 가지) */
function draw(still) {
  view.draw(map, { chosen, hidden: recall?.hidden, missed: recall?.missed, isRecall: Boolean(recall), still });
  $('undo').disabled = !past.length;
  $('redo').disabled = !next.length;
  $('tools').hidden = Boolean(recall) || isStyling;
  $('cards').hidden = !recall;
  $('looks').hidden = !isStyling;
  if (recall) drawCards(); else if (isStyling) drawLooks(); else drawTools();
}
function choose(id) { chosen = id; draw(); view.show(id); rest(); }

/* ---------- 바꾸기와 되돌리기 ---------- */
const PAST = 200;
const shot = () => JSON.stringify({ root: map.root, shape: map.shape, theme: map.theme, isSlim: Boolean(map.isSlim) });
/** still: 화면에서 제자리에 둘 가지 (없으면 고른 가지) */
function change(act, still) {
  const was = shot();
  const before = { text: was, chosen };
  act();
  settle(map.root, HUES.length);
  if (shot() === was) { draw(); return; }
  past = [...past, before].slice(-PAST);
  next = [];
  draw(still);
  keep();
}
function step(from, to) {
  endPen();
  if (!from.length) return;
  to.push({ text: shot(), chosen });
  const { text, chosen: id } = from.pop();
  Object.assign(map, JSON.parse(text));
  chosen = nodeAt(id) ? id : nodeAt(chosen) ? chosen : map.root.id; // 되살아난 가지가 골라져 있게
  draw();
  view.show(chosen);
  rest();
  keep();
}

/* ---------- 가지 ---------- */
function addKid(id = chosen) {
  const { node } = nodeAt(id);
  const kid = leaf();
  addAt(node, node.kids.length, kid);
}
function addNext(id = chosen) {
  const { node, up } = nodeAt(id);
  if (!up) { addKid(id); return; }
  addAt(up, up.kids.indexOf(node) + 1, leaf());
}
function addAt(up, at, kid) {
  if (count(map.root) >= MOST) { toast(`가지는 ${MOST}개까지 넣을 수 있어요`); return; }
  const back = { chosen, was: shot() };
  up.kids.splice(at, 0, kid);
  up.folded = false;
  settle(map.root, HUES.length);
  chosen = kid.id;
  draw(up.id);
  view.show(kid.id);
  startPen(back);
}
function remove() {
  const { node, up } = here();
  if (!up) { toast('가운데 주제는 지울 수 없어요. 글만 고칠 수 있어요'); return; }
  const at = up.kids.indexOf(node);
  const n = count(node);
  change(() => { up.kids.splice(at, 1); chosen = (up.kids[at] ?? up.kids[at - 1] ?? up).id; });
  view.show(chosen);
  rest();
  if (n > 1) toast(`가지 ${n}개를 지웠어요`, true);
}
/** 고른 가지를 꾸밈: 표시, 색, 메모, 주소 */
function dress() {
  const { node, depth } = here();
  askOptions({
    name: `'${(node.text || '빈 가지').split('\n')[0].slice(0, 20)}' 꾸미기`, button: '이대로 하기',
    fields: [
      { name: 'mark', label: '앞에 붙일 표시', type: 'select', start: node.mark ?? '', options: [['', '없음'], ...MARKS.map(({ id, text, name }) => [id, `${text} ${name}`])] },
      ...(depth ? [{ name: 'color', label: '색 (아래 가지까지 같이 바뀌어요)', type: 'select', start: String(node.color ?? ''), options: [['', '자동'], ...HUE_NAMES.map((name, i) => [String(i), name])] }] : []),
      { name: 'note', label: '메모 (가지 아래에 작은 글씨로)', type: 'area', start: node.note ?? '' },
    ],
  }, ({ mark, color = '', note }) => {
    change(() => { node.mark = mark || undefined; node.color = color === '' ? undefined : Number(color); node.note = note.trim() || undefined; });
    rest();
  });
}
function fold() { change(() => { const { node } = here(); node.folded = !node.folded; }); rest(); }
async function addPhoto(file) {
  if (!file) return;
  const shrunk = await busy('사진을 넣는 중', () => shrink(file));
  if (!shrunk) return;
  const id = newId();
  pics.set(id, { blob: shrunk.blob, url: URL.createObjectURL(shrunk.blob) });
  change(() => { here().node.pic = { id, w: shrunk.w, h: shrunk.h }; });
  view.show(chosen);
}
const BIG = 900; // 가지에 넣는 사진의 긴 쪽
async function shrink(file) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('이 사진은 열지 못했어요. JPG 나 PNG 사진을 골라 주세요'); });
  const k = Math.min(1, BIG / Math.max(image.width, image.height));
  const canvas = make('canvas', { width: Math.max(1, Math.round(image.width * k)), height: Math.max(1, Math.round(image.height * k)) });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((ok) => { canvas.toBlob(ok, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88); });
  return { blob, w: canvas.width, h: canvas.height };
}

/* ---------- 글 고치는 칸 ---------- */
// 컴퓨터에서는 고르기만 해도 안 보이는 칸이 자판을 받고 있어, 치는 글자가 첫 자부터 들어감
const penEl = $('pen');
const SIZES = [22, 17, 15];
function placePen() {
  const at = view.placeOf(chosen);
  if (!at) return;
  const size = Math.max(isTouch ? 16 : 13, SIZES[Math.min(at.depth, 2)] * at.k); // 휴대폰에서 16px 보다 작으면 화면이 저절로 커짐
  const w = Math.min($('stage').clientWidth - 16, Math.max(at.w + 8, 150, ...penEl.value.split('\n').map((line) => measure(line, size, at.depth < 2) + 34)));
  Object.assign(penEl.style, { left: `${Math.max(8, Math.min(at.x - 4, $('stage').clientWidth - w - 8))}px`, top: `${at.y - 4}px`, width: `${w}px`, minHeight: '0', fontSize: `${size}px`, fontWeight: at.depth < 2 ? 700 : 400, padding: '3px 10px' });
  penEl.style.height = 'auto';
  const spare = Math.max(0, at.h + 8 - penEl.scrollHeight - 4); // 글이 상자 가운데에 오게
  penEl.style.paddingTop = `${3 + spare / 2}px`;
  penEl.style.height = `${Math.max(at.h + 8, penEl.scrollHeight + 4)}px`;
}
/** back: 새 가지라서, 비워 두고 나가면 되돌릴 곳. text: 바로 친 글자로 갈아 넣을 때 */
function startPen(back = null, text = null) {
  pen = { id: chosen, back };
  root.classList.add('is-writing');
  if (text === null) penEl.value = here().node.text;
  penEl.placeholder = here().up ? '적고 엔터' : '가운데 주제';
  placePen();
  penEl.focus({ preventScroll: true });
  if (text === null) penEl.setSelectionRange(0, penEl.value.length);
}
/** 다 고침. isDropped: 고친 것을 버림 → 글이 남았는지 */
function endPen(isDropped = false) {
  if (!pen) return false;
  const { id, back } = pen;
  const text = penEl.value.normalize('NFC').trim();
  pen = null;
  penEl.value = '';
  root.classList.remove('is-writing');
  if (back) { // 새 가지
    const { node, up } = nodeAt(id);
    if (!text || isDropped) { up.kids.splice(up.kids.indexOf(node), 1); chosen = nodeAt(back.chosen) ? back.chosen : up.id; draw(); return false; }
    node.text = text;
    past = [...past, { text: back.was, chosen: back.chosen }].slice(-PAST);
    next = [];
    draw();
    keep();
    return true;
  }
  if (!isDropped && text) change(() => { nodeAt(id).node.text = text; }); else draw();
  return Boolean(text);
}
/** 자판을 받을 준비 (컴퓨터만. 휴대폰은 자판이 튀어나옴) */
function rest() {
  if (pen || recall) return;
  if (isTouch) { penEl.blur(); return; }
  penEl.value = penEl.placeholder = '';
  placePen();
  if (!document.querySelector('dialog[open]')) penEl.focus({ preventScroll: true });
}
penEl.addEventListener('compositionstart', () => { if (!pen && !recall) startPen(null, ''); });
penEl.addEventListener('input', () => { if (!pen) startPen(null, ''); else placePen(); });
penEl.addEventListener('beforeinput', (e) => { // 줄 바꿈은 여기 한 곳에서: 한글을 치던 중의 Enter 와 휴대폰 자판까지
  if (!/^insert(?:LineBreak|Paragraph)$/.test(e.inputType) || isShift) return;
  e.preventDefault();
  if (!pen) return;
  const isNew = Boolean(pen.back);
  if (endPen() && isNew && isTouch) { addNext(); return; } // 휴대폰: 이어서 적기
  view.show(chosen);
  rest();
});
let isShift = false;
penEl.addEventListener('blur', () => { setTimeout(() => { if (pen && document.activeElement !== penEl) endPen(); }, 0); });
const KEYS = {
  Enter: () => addNext(), Tab: () => addKid(), F2: () => startPen(), Delete: () => remove(), Backspace: () => remove(), ' ': () => { if (here().node.kids.length) fold(); },
};
penEl.addEventListener('keydown', (e) => {
  isShift = e.shiftKey;
  if (e.isComposing) return;
  const isCtrl = e.ctrlKey || e.metaKey;
  if (pen) {
    if (e.key === 'Escape') { e.preventDefault(); endPen(true); rest(); } else if (e.key === 'Tab') { e.preventDefault(); if (endPen()) addKid(); else rest(); }
    return;
  }
  const key = e.key.toLowerCase();
  if (isCtrl && key === 'z') { e.preventDefault(); if (e.shiftKey) step(next, past); else step(past, next); return; }
  if (isCtrl && key === 'y') { e.preventDefault(); step(next, past); return; }
  if (isCtrl && key === 's') { e.preventDefault(); saveAs(); return; }
  if (isCtrl) return;
  if (/^Arrow/.test(e.key)) {
    e.preventDefault();
    if (e.altKey) { nudge(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1); return; }
    const id = view.next(chosen, e.key);
    if (id) choose(id);
    return;
  }
  if (KEYS[e.key]) { e.preventDefault(); KEYS[e.key](); }
});
/** 나란한 가지 사이에서 앞뒤로 */
function nudge(by) {
  const { node, up } = here();
  if (!up) return;
  const row = up === map.root && map.shape === 'both' ? up.kids.filter(({ side }) => side === node.side) : up.kids; // 양쪽으로 뻗었으면 같은 쪽끼리
  const other = row[row.indexOf(node) + by] ?? up.kids[up.kids.indexOf(node) + by];
  if (!other) return;
  change(() => { up.kids.splice(up.kids.indexOf(node), 1); up.kids.splice(up.kids.indexOf(other) + (by > 0 ? 1 : 0), 0, node); [node.side, other.side] = [other.side, node.side]; }, up.id);
  view.show(chosen);
}
penEl.addEventListener('copy', (e) => { if (!pen) { e.preventDefault(); e.clipboardData.setData('text/plain', toText(here().node)); toast('가지를 복사했어요. 붙일 가지를 고르고 Ctrl+V'); } });
penEl.addEventListener('cut', (e) => { if (!pen && here().up) { e.preventDefault(); e.clipboardData.setData('text/plain', toText(here().node)); remove(); } });
penEl.addEventListener('paste', (e) => {
  if (pen) return;
  e.preventDefault();
  const photo = [...e.clipboardData.files].find(({ type }) => /^image\//.test(type));
  if (photo) { addPhoto(photo); return; }
  const text = e.clipboardData.getData('text/plain');
  if (!text.trim()) return;
  const top = fromText(text, '');
  const kids = top.text ? [top] : top.kids;
  if (count(map.root) + count(top) > MOST) { toast(`가지는 ${MOST}개까지 넣을 수 있어요`); return; }
  change(() => { const { node } = here(); node.kids.push(...kids); node.folded = false; });
  toast(`가지 ${kids.reduce((n, kid) => n + count(kid), 0)}개를 붙였어요`, true);
  rest();
});

function drawTools() {
  const { node, up } = here();
  $('tools').replaceChildren(
    button('가지 더하기', () => addKid(), { className: 'mm-key' }),
    button('나란히 더하기', () => addNext(), { disabled: !up }),
    button('글 고치기', () => startPen()),
    button('지우기', remove, { disabled: !up }),
    button(node.folded ? '펴기' : '접기', fold, { disabled: !node.kids.length || !up }),
    button('꾸미기·메모', dress),
    button(node.pic ? '사진 빼기' : '사진 넣기', () => { if (node.pic) change(() => { delete node.pic; }); else $('photo').click(); }),
    ...(node.link ? [button('링크 열기', () => window.open(node.link, '_blank', 'noopener'))] : []),
  );
  const isSmall = count(map.root) < 8;
  $('tip').textContent = isTouch ? (isSmall ? "가지를 누르고 '가지 더하기'. 적고 엔터를 치면 이어서 적고, 빈 칸에서 엔터를 치면 끝나요" : '가지를 길게 눌러 끌면 다른 곳으로 옮겨져요') : 'Tab 아래 가지 · Enter 나란히 · 글자를 치면 바로 고쳐져요 · 끌면 옮겨져요';
}

/* ---------- 모양 고르기: 누르는 대로 바로 바뀜 ---------- */
function drawLooks() {
  const pick = (words, now, more) => button(words, () => { change(() => Object.assign(map, more)); view.fit(); }, { ariaPressed: String(now) });
  $('looks').replaceChildren(
    ...Object.entries(SHAPES).map(([id, name]) => pick(name, map.shape === id, { shape: id })),
    ...Object.entries(THEMES).map(([id, { name }]) => pick(name, map.theme === id, { theme: id })),
    pick('글 줄 짧게', Boolean(map.isSlim), { isSlim: !map.isSlim }),
    button('다 골랐어요', () => style(false), { className: 'mm-key' }),
  );
  $('tip').textContent = '누르면 바로 바뀌어요';
}
function style(isOn) { endPen(); isStyling = isOn; draw(); if (isOn) penEl.blur(); else rest(); }

/* ---------- 외우기: 가린 칸을 누르면 열리고, 연 칸을 한 번 더 누르면 몰랐다고 표시 ---------- */
/** 가릴 수 있는 가지들과 가장 깊은 단계 */
function cardsFrom(from) {
  const all = [];
  let deep = 0;
  walk(map.root, (node, depth) => { deep = Math.max(deep, depth); if (node.text && depth) all.push([node.id, depth]); });
  const level = from ?? (deep > 1 ? 2 : 1);
  return { deep, level, ids: all.filter(([, depth]) => depth >= level).map(([id]) => id) };
}
function startRecall() {
  endPen();
  isStyling = false;
  const { quiz } = map;
  const { deep, level, ids } = cardsFrom(quiz?.from);
  if (!ids.length) { toast('가지를 먼저 적어 주세요. 적은 가지를 가리고 외우는 곳이에요'); return; }
  const left = (list) => new Set(ids.filter((id) => list?.includes(id)));
  const isGoing = quiz && (quiz.hidden.some((id) => ids.includes(id)) || quiz.missed.some((id) => ids.includes(id)));
  recall = { deep, from: level, hidden: isGoing ? left(quiz.hidden) : new Set(ids), missed: left(quiz?.missed), folded: new Set() };
  penEl.blur();
  walk(map.root, (node) => { if (node.folded) { recall.folded.add(node.id); node.folded = false; } }); // 접은 것도 펴서. 나갈 때 되돌림
  draw();
  view.fit(isTouch ? 0.42 : 0.5, isTouch ? 0.85 : 0.5);
  if (isGoing) toast('지난번에 외우던 데서 이어 가요');
}
function endRecall() {
  for (const id of recall.folded) nodeAt(id).node.folded = true;
  recall = null;
  draw();
  rest();
}
/** 외운 데까지를 남기고 다시 그림 */
function marked() { map.quiz = { from: recall.from, hidden: [...recall.hidden], missed: [...recall.missed] }; draw(map.root.id); keep(); }
function flip(id) {
  const { depth, node } = nodeAt(id);
  if (depth < recall.from || !node.text) return;
  if (!recall.hidden.delete(id) && !recall.missed.delete(id)) recall.missed.add(id);
  marked();
}
function cover(from) { const { level, ids } = cardsFrom(from); Object.assign(recall, { from: level, hidden: new Set(ids), missed: new Set() }); marked(); }
function drawCards() {
  const { hidden, missed, from, deep } = recall;
  $('cards').replaceChildren(
    make('output', { textContent: `${hidden.size ? `${hidden.size}개 남았어요` : '모두 열었어요'}${missed.size ? ` · 몰랐던 것 ${missed.size}개` : ''}` }),
    ...(missed.size ? [button('몰랐던 것만 다시', () => { Object.assign(recall, { hidden: new Set(missed), missed: new Set() }); marked(); }, { className: hidden.size ? '' : 'mm-key' })] : []),
    button('처음부터 모두 가리기', () => cover(from)),
    button('모두 보기', () => { hidden.clear(); marked(); }),
    ...(deep > 1 ? [button(from === 1 ? '첫 가지는 보이기' : '첫 가지도 가리기', () => cover(from === 1 ? 2 : 1))] : []),
    button('빈칸 종이로 저장', () => saveAs()),
    button('그만 외우기', endRecall, { className: missed.size && !hidden.size ? '' : 'mm-key' }),
  );
  $('tip').textContent = '떠올린 뒤 회색 칸을 누르세요. 몰랐으면 한 번 더 눌러 표시해요';
}

/* ---------- 글로 고치기, 붙여넣기 ---------- */
let writing = null; // { run, isOutline }
function openWrite({ title, hint, text, go, run, isOutline = false }) {
  writing = { run, isOutline };
  $('writeTitle').textContent = title;
  $('writeHint').textContent = hint;
  $('writeGo').textContent = go;
  $('text').value = text;
  $('write').showModal();
  if (!isTouch || !text) $('text').focus({ preventScroll: true });
  $('text').setSelectionRange(0, 0);
  $('text').scrollTop = 0;
}
const tellCut = (why) => { $('cut').textContent = `${why} 앞의 가지 ${MOST}개만 넣었어요. 나머지는 나눠서 따로 만들어 주세요.`; $('cut').hidden = false; };
const openPaste = (text = '') => openWrite({
  title: '글을 붙여넣으세요', go: '마인드맵으로 만들기', text,
  hint: '제목, 번호(1. 가.), 점(-), 들여 쓴 칸을 단계로 읽어요. 엑셀에서 복사한 칸도 돼요.',
  run: (words) => {
    const top = fromText(words, '');
    if (!top.text) top.text = '가운데 주제';
    open({ root: top });
    if (count(top) >= MOST) tellCut('글이 길어');
    else if (top.text === '가운데 주제') { chosen = top.id; startPen(); }
  },
});
const openOutline = () => {
  endPen();
  openWrite({
    isOutline: true, title: '글로 보고 한꺼번에 고치기', go: '이대로 바꾸기', text: toText(map.root), hint: '한 줄이 가지 하나예요. 앞에 빈칸 두 개를 넣으면 한 단계 아래로 가요. 메모와 색, 사진은 그대로 남아요.',
    run: (words) => { const top = fromOutline(words, map.root); if (count(top) > MOST) { toast(`가지는 ${MOST}개까지 넣을 수 있어요`); return; } change(() => { map.root = top; if (!here()) chosen = top.id; }); view.fit(0.5); rest(); },
  });
};
$('text').addEventListener('keydown', (e) => { // Tab: 고른 줄들을 한 단계 안으로, Shift+Tab: 밖으로
  if (e.key !== 'Tab' || e.isComposing) return;
  e.preventDefault();
  const el = $('text');
  const from = el.value.lastIndexOf('\n', el.selectionStart - 1) + 1;
  const end = el.value.indexOf('\n', el.selectionEnd);
  const to = end < 0 ? el.value.length : end;
  const lines = el.value.slice(from, to).split('\n').map((line) => (e.shiftKey ? line.replace(/^ {1,2}/, '') : `  ${line}`)).join('\n');
  el.setRangeText(lines, from, to, lines.includes('\n') ? 'select' : 'end');
});
$('text').addEventListener('beforeinput', (e) => { // 엔터: 윗줄의 들여쓰기를 이어감 (휴대폰 자판까지). 처음 적는 창에서는 빈칸을 손으로 치는 사람과 부딪쳐 안 함
  if (!writing.isOutline || !/^insert(?:LineBreak|Paragraph)$/.test(e.inputType)) return;
  const el = $('text');
  const [space] = /^[ \t]*/.exec(el.value.slice(el.value.lastIndexOf('\n', el.selectionStart - 1) + 1, el.selectionStart));
  if (!space) return;
  e.preventDefault();
  document.execCommand('insertText', false, `\n${space}`); // 되돌리기(Ctrl+Z)가 되게
});
$('writeGo').addEventListener('click', () => {
  if (!$('text').value.trim()) { toast('글을 적거나 붙여넣어 주세요'); $('text').focus(); return; }
  $('write').close();
  writing.run($('text').value);
});

/* ---------- 열기, 간직하기 ---------- */
const isNarrow = matchMedia('(max-width:760px)').matches; // 좁은 화면에서는 한쪽으로 뻗어야 가지가 안 잘림
function open({ id = newId(), root: top, shape = isNarrow ? 'right' : 'both', theme = 'line', isSlim = isNarrow, quiz = null }, photos = new Map()) {
  for (const { url } of pics.values()) URL.revokeObjectURL(url);
  pics = photos;
  map = { id, root: settle(top, HUES.length), shape: SHAPES[shape] ? shape : 'both', theme: THEMES[theme] ? theme : 'line', isSlim, quiz };
  isStyling = false;
  [past, next, recall, pen] = [[], [], null, null];
  chosen = top.id;
  $('start').hidden = true;
  $('desk').hidden = false;
  $('why').hidden = $('cut').hidden = true;
  document.documentElement.classList.add('mm-lock');
  draw();
  view.fit(0.6, isTouch ? 0.85 : 0.6);
  rest();
  keep();
}
let timer;
function keep() { clearTimeout(timer); timer = setTimeout(saveNow, 600); }
const nameOf = (one) => one.root.text.split('\n')[0] || '이름 없는 마인드맵';
async function saveNow() {
  clearTimeout(timer);
  if (!map || (!map.root.kids.length && !past.length)) return; // 열어만 본 빈 것
  const used = new Set();
  const top = JSON.parse(JSON.stringify(map.root));
  walk(top, (node) => { if (node.pic) used.add(node.pic.id); if (recall?.folded.has(node.id)) node.folded = true; });
  const one = { ...map, root: top, pics: Object.fromEntries([...pics].filter(([id]) => used.has(id)).map(([id, { blob }]) => [id, blob])) }; // 넣는 사이에 다른 것을 열어도 섞이지 않게 미리 떠 둠
  const list = ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id);
  const isKept = await store.put({ list: [{ id: one.id, name: nameOf(one), at: Date.now(), count: count(top) - 1 }, ...list], [one.id]: one });
  if (!isKept && !saveNow.isTold) { saveNow.isTold = true; toast('이 브라우저에는 남겨 둘 수 없어요. 나가기 전에 저장해 주세요', false, 9000); }
}
async function goHome() {
  endPen();
  if (recall) endRecall();
  const saving = saveNow();
  map = null;
  penEl.blur();
  $('desk').hidden = true;
  $('start').hidden = false;
  $('toast').hidden = true;
  document.documentElement.classList.remove('mm-lock');
  await saving;
  await listMine();
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView(); // 아래쪽 단추로 들어왔어도 '이어서 하기'부터 보이게
}
const FEW = 2;
async function listMine(isAll = false) {
  const list = (await store.get('list')) ?? [];
  $('mine').hidden = !list.length;
  $('mineAll').hidden = isAll || list.length <= FEW;
  $('mineAll').textContent = `모두 보기 (${list.length}개)`;
  $('mineList').replaceChildren(...(isAll ? list : list.slice(0, FEW)).map((one) => {
    const go = button('', async () => {
      const kept = await store.get(one.id);
      if (!kept) { toast('이 마인드맵을 찾지 못했어요'); return; }
      open(kept, new Map(Object.entries(kept.pics ?? {}).map(([id, blob]) => [id, { blob, url: URL.createObjectURL(blob) }])));
    });
    go.append(make('b', { textContent: one.name }), make('span', { textContent: `가지 ${one.count}개 · ${dayOf(one.at)}에 고침` }));
    const drop = button('지우기', () => askOptions({ name: `'${one.name}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await store.put({ list: ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id), [one.id]: null }); await listMine(); toast('지웠어요'); }), { ariaLabel: `${one.name} 지우기` });
    return make('li', {}, go, drop);
  }));
}
async function openFile(file) {
  if (!file) return;
  $('why').hidden = true;
  const maps = await busy('파일을 여는 중', async () => readMap(file.name, new Uint8Array(await file.arrayBuffer()), { parser: new DOMParser(), unzip: async (bytes) => (await zipLib()).unzipSync(bytes) })).catch(() => null);
  if (!maps) return;
  const show = (one) => {
    named(one);
    const all = count(one.root);
    if (all > MOST) { let left = MOST; const cut = (node) => { node.kids = node.kids.filter(() => (left -= 1) > 0); node.kids.forEach(cut); }; cut(one.root); }
    open(one, new Map(Object.entries(one.pics ?? {}).map(([id, { bytes, type }]) => { const blob = new Blob([bytes], { type }); return [id, { blob, url: URL.createObjectURL(blob) }]; })));
    if (all > MOST) tellCut(`가지가 ${all}개라`);
    if (one.lost.length) toast(`${one.lost.join(', ')}은 옮기지 못했어요`, false, 9000);
  };
  if (maps.length === 1) { show(maps[0]); return; }
  askOptions({ name: `마인드맵이 ${maps.length}장 들어 있어요`, button: '열기', fields: [{ name: 'at', label: '어느 것을 열까요?', type: maps.length > 5 ? 'select' : 'radio', start: '0', options: maps.map((one, i) => [String(i), `${one.name || one.root.text || `${i + 1}번째`} (가지 ${count(one.root)}개)`]) }] }, ({ at }) => show(maps[Number(at)]));
}

/* ---------- 저장 ---------- */
const PAPERS = { a4: [595, 842], a3: [842, 1191] };
const KINDS = [['png', '그림 (카톡·과제·PPT에 넣기)'], ['pdf', 'PDF (인쇄하기)'], ['sheet', '빈칸 학습지 (PDF)'], ['text', '글 (복사해서 붙여넣기)'], ['xmind', 'XMind 파일 (XMind에서 고치기)'], ['svg', 'SVG (키워도 깨끗한 그림)']];
const isPdf = ({ kind }) => kind === 'pdf' || kind === 'sheet';
let lastSave = {}; // 다시 저장할 때 앞서 고른 것부터
function saveAs() {
  endPen();
  const start = { kind: 'png', paper: 'a4', tiles: '1', ...lastSave, ...(recall ? { kind: 'sheet' } : {}) };
  askOptions({
    name: recall ? '빈칸 종이로 저장하기' : '무엇으로 저장할까요?', button: '저장하기', hint: recall ? '지금 가려 둔 가지가 손으로 적을 빈칸으로 나와요.' : '',
    fields: [
      ...(recall ? [] : [{ name: 'kind', label: '종류', type: 'radio', start: start.kind, options: KINDS }]),
      { name: 'paper', label: '종이', type: 'select', start: start.paper, options: [['a4', 'A4'], ['a3', 'A3']], when: (v) => recall || isPdf(v) },
      { name: 'tiles', label: '크기', type: 'select', start: start.tiles, options: [['1', '한 장에 다 담기'], ['4', '4장까지 나눠 크게 (이어 붙이기)'], ['9', '9장까지 나눠 크게 (이어 붙이기)']], when: (v) => recall || isPdf(v) },
      { name: 'isMono', label: '흑백으로 (복사기에 좋아요)', type: 'check', start: Boolean(start.isMono), when: (v) => recall || isPdf(v) },
    ],
  }, async (v) => {
    lastSave = recall ? { ...lastSave, ...v } : v;
    const file = await busy('만드는 중', () => fileOf({ kind: 'sheet', ...v }));
    if (!file) return;
    showResult([{ ...file, next: { label: '다르게 저장하기', go: () => { $('done').close(); saveAs(); } } }], { save: file.text === undefined });
  });
}
async function fileOf({ kind, paper, tiles, isMono }) {
  const isSheet = kind === 'sheet';
  const name = safeName([nameOf(map), isSheet && '빈칸', isPdf({ kind }) && tiles !== '1' && '크게'].filter(Boolean).join(' '));
  if (kind === 'xmind') {
    const used = {};
    for (const [id, { blob }] of pics) { const bytes = new Uint8Array(await blob.arrayBuffer()); used[id] = { bytes, type: picInfo(bytes)?.type ?? blob.type }; }
    return { name: `${name}.xmind`, note: 'XMind 에서 열리고, 여기에 다시 넣으면 그대로 이어서 고칠 수 있어요', blob: new Blob([await zip(xmindFiles(map, used))], { type: 'application/x-xmind' }) };
  }
  if (kind === 'text') { const text = toList(map.root); return { name: `${name}.txt`, text, words: { title: '글로 정리했어요' }, blob: new Blob(['\ufeff', text], { type: 'text/plain' }) }; }
  const theme = isMono && isPdf({ kind }) ? 'mono' : map.theme;
  const plan = layout(map.root, { shape: map.shape, isSlim: map.isSlim, measure, isSheet, hidden: recall?.hidden ?? (isSheet ? new Set(cardsFrom().ids) : undefined) });
  const { page, ops } = onPaper(plan, opsOf(plan, { theme, measure, isPaper: true }));
  let isFolded = false;
  walk(map.root, (node) => { isFolded ||= Boolean(node.folded && node.kids.length); });
  const notes = isFolded ? ['접어 둔 가지는 +로 펴야 나와요'] : [];
  if (kind === 'svg') {
    const urls = {};
    for (const op of ops) if (op.op === 'photo' && !urls[op.pic]) urls[op.pic] = await asUrl(pics.get(op.pic)?.blob);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" viewBox="0 0 ${page.width} ${page.height}" font-family='${FAMILY.replaceAll("'", '')}'><rect width="100%" height="100%" fill="#ffffff"/>${ops.map((op) => svgOf(op, (id) => urls[id])).join('')}</svg>`;
    return { name: `${name}.svg`, note: notes[0], blob: new Blob([svg], { type: 'image/svg+xml' }) };
  }
  const ready = await withPhotos(ops);
  if (kind === 'png') {
    const canvas = document.createElement('canvas');
    drawPage(ready, canvas, Math.min(2.5, 8000 / Math.max(page.width, page.height), Math.sqrt(16e6 / (page.width * page.height))), { page }); // 휴대폰이 그릴 수 있는 크기까지
    const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
    return { name: `${name}.png`, note: notes[0], blob };
  }
  const drawn = isSheet ? withNameLine({ page, ops: ready }, measure) : { page, ops: ready };
  const way = bestSheets(drawn.page, PAPERS[paper], Number(tiles));
  const sheets = toSheets(drawn, way);
  const isMany = sheets.length > 1;
  const pages = sheets.map((one) => (isMany ? one.ops.map((op) => (op.op === 'photo' ? trimPhoto(op, one.frame) : op)) : one.ops));
  if (isMany) notes.unshift('회색 선을 따라 자르고, 옆 장의 흰 여백 위에 붙이면 이어져요');
  else if (SIZES[2] * way.k < 7) notes.unshift('글씨가 작아요. 여러 장에 나눠 크게 저장하면 잘 보여요');
  const onePage = isMany ? toSheets(drawn, bestSheets(drawn.page, PAPERS[paper], 1)).map(({ ops: all }) => all) : pages;
  const lookPaper = isMany ? bestSheets(drawn.page, PAPERS[paper], 1).paper : way.paper;
  return { name: `${name}.pdf`, note: [`${paper.toUpperCase()} ${pages.length}장`, ...notes].join('. '), blob: await makePdf(pages, nameOf(map), () => true, { page: way.paper }), look: await firstLook(onePage, lookPaper, 1.4) };
}
/** 이어 붙이는 종이에서 그림 자리(frame)를 넘은 사진은 잘라 냄 (넘은 곳은 옆 종이에 나옴) */
function trimPhoto(op, frame) {
  const [x, y] = [Math.max(op.x, frame.x), Math.max(op.y, frame.y)];
  const [w, h] = [Math.min(op.x + op.w, frame.x + frame.w) - x, Math.min(op.y + op.h, frame.y + frame.h) - y];
  const [kx, ky] = [op.image.width / op.w, op.image.height / op.h];
  const image = make('canvas', { width: Math.max(1, Math.round(w * kx)), height: Math.max(1, Math.round(h * ky)) });
  image.getContext('2d').drawImage(op.image, (x - op.x) * kx, (y - op.y) * ky, image.width, image.height, 0, 0, image.width, image.height);
  return { ...op, x, y, w, h, image, jpeg: Uint8Array.from(atob(image.toDataURL('image/jpeg', 0.9).split(',')[1]), (c) => c.charCodeAt(0)) };
}
const asUrl = (blob) => new Promise((ok) => { if (!blob) { ok(''); return; } const reader = new FileReader(); reader.onload = () => ok(reader.result); reader.readAsDataURL(blob); });
/** 종이에 그릴 수 있게 사진을 풀어 둠 (PDF 에는 JPG 로) */
async function withPhotos(ops) {
  const known = new Map();
  for (const { pic } of ops.filter(({ op }) => op === 'photo')) {
    if (known.has(pic) || !pics.has(pic)) continue;
    const image = await createImageBitmap(pics.get(pic).blob).catch(() => null);
    if (!image) continue;
    const canvas = make('canvas', { width: image.width, height: image.height });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    known.set(pic, { image: canvas, jpeg: await (await new Promise((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.9); })).arrayBuffer() });
  }
  return ops.flatMap((op) => (op.op === 'photo' ? (known.has(op.pic) ? [{ ...op, ...known.get(op.pic) }] : []) : [op]));
}

/* ---------- 단추 잇기 ---------- */
setupUi({ close: rest });
$('map').style.fontFamily = FAMILY;
$('file').accept = isTouch ? '' : ACCEPT; // 휴대폰은 모르는 확장자를 고르지 못하게 막음
$('blank').addEventListener('click', () => { open({ root: leaf('') }); startPen(); });
$('paste').addEventListener('click', () => openPaste());
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { openFile($('file').files[0]); $('file').value = ''; });
$('photo').addEventListener('change', () => { addPhoto($('photo').files[0]); $('photo').value = ''; });
for (const el of root.querySelectorAll('[data-sample]')) el.addEventListener('click', () => open({ root: fromOutline(SAMPLES[el.dataset.sample], leaf()) }));
$('home').addEventListener('click', goHome);
$('mineAll').addEventListener('click', () => listMine(true));
$('undo').addEventListener('click', () => step(past, next));
$('redo').addEventListener('click', () => step(next, past));
$('outline').addEventListener('click', () => { if (recall) endRecall(); openOutline(); });
$('recall').addEventListener('click', () => (recall ? endRecall() : startRecall()));
$('shape').addEventListener('click', () => { if (recall) endRecall(); style(!isStyling); });
$('save').addEventListener('click', saveAs);
$('smaller').addEventListener('click', () => view.zoom(0.8));
$('bigger').addEventListener('click', () => view.zoom(1.25));
$('fit').addEventListener('click', () => view.fit());
$('writeClose').addEventListener('click', () => $('write').close());
for (const id of ['ask', 'write']) $(id).addEventListener('close', () => { if (map && !pen) rest(); });
for (const kind of ['dragover', 'drop']) root.addEventListener(kind, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (kind === 'drop') openFile(e.dataTransfer.files[0]); });
const toKeyboard = () => { const box = visualViewport; if (!map || !box || box.scale > 1.05) return; $('desk').style.height = `${box.height}px`; $('desk').style.top = `${box.offsetTop}px`; if (pen) view.show(pen.id); }; // 휴대폰 자판이 올라오면 그만큼 줄임
visualViewport?.addEventListener('resize', toKeyboard);
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
listMine();
root.classList.add('is-ready');
