// 빈칸에 쓰기: 쪽을 크게 띄우고, 누른 자리에 글자를 넣는다
import { drawPage } from './convert.js';
import { isCut, writeSpot } from './model.js';

const $ = (id) => document.getElementById(id);
const CHECK = { '□': '☑', '☐': '☑', '☑': '□', '■': '□' };
let doc;
let at = 0;
let zoom = 1;
let spot = null; // 지금 쓰는 자리 {sec, para, path, offset, lead: 글자 앞에 띄울 칸}
let typed = 0; // 이번에 넣은 글자 수
let changed = false; // 창을 연 뒤 바뀐 것이 있나
let kept = false; // 이번 자리의 되돌리기 지점을 남겼나
const past = [];
let pagesBefore = 0;
let hooks;

/* ---------- 문서에 넣고 빼기 (표 안이면 path 로) ---------- */
const insert = (s, text) => (s.path ? doc.insertTextInCellByPath(s.sec, s.para, s.path, s.offset, text) : doc.insertText(s.sec, s.para, s.offset, text));
const remove = (s, from, n) => (s.path ? doc.deleteTextInCellByPath(s.sec, s.para, s.path, from, n) : doc.deleteText(s.sec, s.para, from, n));
const read = (s, from, n) => (s.path ? doc.getTextInCellByPath(s.sec, s.para, s.path, from, n) : doc.getTextRange(s.sec, s.para, from, n));
const lengthOf = (s) => (s.path ? doc.getCellParagraphLengthByPath(s.sec, s.para, s.path) : doc.getParagraphLength(s.sec, s.para));
const caretAt = (s, offset) => JSON.parse(s.path ? doc.getCursorRectByPath(s.sec, s.para, s.path, offset) : doc.getCursorRect(s.sec, s.para, offset));

function keep() {
  past.push(doc.saveSnapshot());
  if (past.length > 40) doc.discardSnapshot(past.shift());
  $('wrUndo').disabled = false;
  changed = true;
  $('wrClose').textContent = '완료';
}

/* ---------- 그리기 ---------- */
const cutAt = (i) => isCut(JSON.parse(doc.getPageInfo(i)), JSON.parse(doc.getPageControlLayout(i)), JSON.parse(doc.getPageTextLayout(i)));

function draw() {
  const paper = $('wrPaper');
  const { width, height } = JSON.parse(doc.getPageInfo(at));
  const fit = Math.min(1.25, ($('wrStage').clientWidth - 24) / width) * zoom;
  drawPage(doc, at, fit * Math.min(devicePixelRatio || 1, 2), paper.querySelector('canvas'));
  Object.assign(paper.style, { width: `${width * fit}px`, height: `${height * fit}px` });
  paper.scale = fit;
  $('wrNo').textContent = `${at + 1} / ${doc.pageCount()}`;
  $('wrCut').hidden = !past.length || !cutAt(at);
  $('wrPrev').disabled = at === 0;
  $('wrNext').disabled = at >= doc.pageCount() - 1;
  $('wrHint').textContent = `${width * fit > $('wrStage').clientWidth ? '옆으로 밀어서 볼 수 있어요. ' : ''}빈칸을 누르면 글자를 쓰고, □ 는 누르면 ☑ 가 돼요.`;
  drawCaret();
}

function drawCaret() {
  const caret = $('wrCaret');
  for (const id of ['wrText', 'wrBack', 'wrLine']) $(id).hidden = !spot;
  $('wrHint').hidden = !!spot;
  caret.hidden = !spot;
  if (!spot) return;
  const r = caretAt(spot, spot.offset + typed);
  if (r.pageIndex !== at) { at = r.pageIndex; draw(); return; } // 글이 길어져 다음 쪽으로 넘어감
  Object.assign(caret.style, { height: `${r.height * $('wrPaper').scale}px`, transform: `translate(${r.x * $('wrPaper').scale}px,${r.y * $('wrPaper').scale}px)` });
  follow(caret);
}

/** 쓰는 자리가 화면 밖으로 나가지 않게 따라감 */
function follow(caret) {
  const stage = $('wrStage');
  const [c, s] = [caret.getBoundingClientRect(), stage.getBoundingClientRect()];
  const push = (low, high, min, max) => (low < min ? low - min : high > max ? high - max : 0);
  stage.scrollBy(push(c.left, c.right, s.left + 24, s.right - 60), push(c.top, c.bottom, s.top + 24, s.bottom - 40));
}

let waiting = 0;
const drawSoon = () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(draw); };

/* ---------- 누르고 쓰기 ---------- */
function move(next) {
  spot = next;
  typed = 0;
  kept = false;
  $('wrText').value = '';
}

function tap(e) {
  const box = $('wrPaper').getBoundingClientRect();
  const [x, y] = [(e.clientX - box.left) / $('wrPaper').scale, (e.clientY - box.top) / $('wrPaper').scale];
  let hit;
  try { hit = JSON.parse(doc.hitTest(at, x, y)); } catch { hooks.toast('여기에는 쓸 수 없어요. 다른 곳을 눌러 주세요'); return; }
  const next = { sec: hit.sectionIndex, para: hit.cellPath ? hit.parentParaIndex : hit.paragraphIndex, path: hit.cellPath ? JSON.stringify(hit.cellPath) : null, offset: hit.charOffset };
  if (toggle(next, x)) return;
  move({ ...next, ...writeSpot(read(next, 0, lengthOf(next)), next.offset, !!next.path) });
  drawCaret();
  $('wrText').focus({ preventScroll: true });
}

/** 네모칸을 바로 눌렀으면 체크를 켜고 끔 */
function toggle(s, x) {
  for (const from of [s.offset, s.offset - 1]) {
    if (from < 0) continue;
    const mark = [...read(s, from, 1)][0];
    if (!CHECK[mark]) continue;
    const [left, right] = [caretAt(s, from).x, caretAt(s, from + 1).x];
    if (x < left - 6 || x > right + 6) continue;
    keep();
    remove(s, from, 1);
    insert({ ...s, offset: from }, CHECK[mark]);
    move(null);
    draw();
    return true;
  }
  return false;
}

/** 넣는 칸의 글자를 문서에 그대로 옮김 (한글 조합 중에도 바로 보이게 넣은 만큼 지우고 다시 넣음) */
function type() {
  if (!spot) return;
  if (!kept) { keep(); kept = true; }
  if (typed) remove(spot, spot.offset, typed);
  const { value } = $('wrText');
  const text = value && !/^\s/.test(value) ? (spot.lead ?? '') + value : value;
  typed = 0;
  if (text) { insert(spot, text); typed = [...text].length; }
  drawSoon();
}

function back() {
  if (!spot) return;
  $('wrText').focus({ preventScroll: true });
  if ($('wrText').value) { $('wrText').value = [...$('wrText').value].slice(0, -1).join(''); type(); return; }
  if (!spot.offset) return;
  keep();
  remove(spot, spot.offset - 1, 1);
  spot.offset -= 1;
  spot.lead = '';
  draw();
}

function newLine() {
  if (!spot) return;
  keep();
  const offset = spot.offset + typed;
  if (spot.path) {
    doc.splitParagraphInCellByPath(spot.sec, spot.para, spot.path, offset);
    const path = JSON.parse(spot.path);
    path.at(-1).cellParaIndex += 1;
    move({ ...spot, path: JSON.stringify(path), offset: 0, lead: '' });
  } else {
    doc.splitParagraph(spot.sec, spot.para, offset);
    move({ ...spot, para: spot.para + 1, offset: 0, lead: '' });
  }
  draw();
  $('wrText').focus({ preventScroll: true });
}

function undo() {
  const id = past.pop();
  doc.restoreSnapshot(id);
  doc.discardSnapshot(id);
  $('wrUndo').disabled = !past.length;
  move(null);
  at = Math.min(at, doc.pageCount() - 1);
  draw();
}

/* ---------- 열고 닫기 ---------- */
/** spotAt: 목록에서 누른 자리 (0~1). 크게 띄울 때 그곳이 가운데 오게 */
export function openWriter(target, page = 0, spotAt = { x: 0, y: 0 }) {
  if (doc !== target) past.length = 0;
  doc = target;
  at = page;
  pagesBefore = doc.pageCount();
  zoom = $('work').clientWidth < 600 ? 1.7 : 1; // 휴대폰에서는 글자가 읽히는 크기부터
  move(null);
  changed = false;
  $('wrClose').textContent = '닫기';
  $('wrUndo').disabled = !past.length;
  $('writer').showModal();
  draw();
  const [stage, paper] = [$('wrStage'), $('wrPaper')];
  stage.scrollTo(spotAt.x * paper.offsetWidth - stage.clientWidth / 2, spotAt.y * paper.offsetHeight - stage.clientHeight / 2);
}

function close() {
  move(null);
  $('writer').close();
  const count = doc.pageCount();
  const cut = Array.from({ length: count }, (_, i) => i).find(cutAt);
  hooks.done(changed, cut !== undefined ? `${cut + 1}쪽 글이 종이 밖으로 넘쳐 잘려요. 글을 줄여 주세요` : count > pagesBefore && `글이 길어져 ${count}쪽이 됐어요. 한 장짜리 서식이면 글을 줄여 주세요`);
}

export function setupWriter(next) {
  hooks = next;
  const safe = (fn) => (e) => { try { fn(e); } catch (err) { console.warn(err); hooks.toast('여기에는 쓸 수 없어요. 다른 곳을 눌러 주세요'); } };
  const go = (step) => () => { at += step; move(null); draw(); $('wrStage').scrollTo(0, 0); };
  const size = (k) => () => { zoom = Math.max(1, Math.min(4, zoom * k)); draw(); };
  $('wrPaper').addEventListener('click', safe(tap));
  $('wrText').addEventListener('input', safe(type));
  $('wrText').addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); safe(newLine)(); } else if (e.key === 'Backspace' && !$('wrText').value) { e.preventDefault(); safe(back)(); } });
  $('wrBack').addEventListener('click', safe(back));
  $('wrLine').addEventListener('click', safe(newLine));
  for (const id of ['wrBack', 'wrLine']) $(id).addEventListener('mousedown', (e) => e.preventDefault()); // 자판이 내려가지 않게
  $('wrUndo').addEventListener('click', undo);
  $('wrPrev').addEventListener('click', go(-1));
  $('wrNext').addEventListener('click', go(1));
  $('wrSmall').addEventListener('click', size(1 / 1.4));
  $('wrBig').addEventListener('click', size(1.4));
  $('wrClose').addEventListener('click', close);
  $('writer').addEventListener('cancel', (e) => { e.preventDefault(); close(); });
}
