// 화면 묶기: 할 일 → 사진 넣기 → 얼굴·글자 찾기 → 손으로 고치기 → 저장·복사
import { pack } from '../../pdf/js/pack.js';
import { safeName } from '../../pdf/js/output.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { reader } from '../../photo/js/ocr.js';
import { faceFinder, findFaces } from './face.js';
import { addPages, alsoKeep, book, canRedo, canUndo, cut, drop, keep, newId, openPhoto, page, put, redo, shape, turn, undo } from './pages.js';
import { readWords } from './read.js';
import { countKinds, secretBoxes } from './secrets.js';
import { boxOf, flatten, measured, moved, shown, THICK, turned, unitOf } from './shapes.js';
import { cropArea, fit, isBig, redraw, resetView, setCrop, setupStage, toggleZoom, under } from './stage.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const SIZES = Object.keys(THICK);
const SIZE_NAMES = { thin: ['굵기: 가늘게', '크기: 작게'], normal: ['굵기: 보통', '크기: 보통'], thick: ['굵기: 굵게', '크기: 크게'] };
const DRAWN = ['hide', 'arrow', 'box', 'pen', 'crop'];
const MARKS = ['arrow', 'box', 'number', 'text', 'pen'];
const SAY = {
  pick: '그린 것을 누르면 지우거나 모양을 바꾸고, 끌면 옮겨져요.',
  hide: '가릴 곳을 손가락이나 마우스로 끌어 덮으세요.',
  arrow: '짚어 줄 쪽으로 끌면 화살표가 그려져요.',
  box: '둘러쌀 곳을 끌어서 네모를 그리세요.',
  number: '누르는 곳마다 1, 2, 3 번호가 붙어요. 붙인 번호는 끌어서 옮기세요.',
  text: '글씨 넣을 곳을 누르세요. 넣은 글씨는 끌어서 옮기세요.',
  pen: '끌어서 자유롭게 그리세요.',
  crop: '남길 곳만 네모 안에 들어오게 모서리를 끌어 맞추세요.',
};

let job = 'hide';
let tool = 'hide';
let unsaved = false;
let note = ''; // 찾은 결과. 다른 일을 고를 때까지 안내 자리에 둠
const style = { look: 'mosaic', color: 'red', size: 'normal', back: true };
alsoKeep(() => ({ note, style: { ...style } }), (was) => { note = was.note; Object.assign(style, was.style); });

/* ---------- 화면 맞추기 ---------- */
function show() {
  const picked = shape();
  const kind = picked?.kind ?? tool;
  const looks = picked ?? style;
  $('turnPage').hidden = book.pages.length < 2;
  $('count').textContent = `사진 ${book.now + 1} / ${book.pages.length}`;
  $('prev').disabled = book.now === 0;
  $('next').disabled = book.now === book.pages.length - 1;
  for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === tool);
  const marks = MARKS.includes(kind);
  $('looks').hidden = tool === 'crop' || marks;
  $('marks').hidden = tool === 'crop' || !marks;
  $('crops').hidden = tool !== 'crop';
  for (const b of $('looks').querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', b.dataset.look === looks.look);
  for (const b of $('marks').querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', b.dataset.color === (looks.color ?? style.color));
  $('size').textContent = SIZE_NAMES[looks.size ?? style.size][kind === 'text' || kind === 'number' ? 1 : 0];
  $('back').hidden = kind !== 'text';
  $('back').setAttribute('aria-pressed', looks.back ?? style.back);
  $('erase').hidden = !picked;
  $('edit').hidden = picked?.kind !== 'text';
  $('undo').disabled = !canUndo();
  $('redo').hidden = !canRedo();
  $('zoom').textContent = isBig() ? '전체 보기' : '크게 보기';
  $('copy').hidden = !canCopy || tool === 'crop';
  for (const id of ['zoom', 'more', 'save']) $(id).hidden = tool === 'crop'; // 자르기를 마칠 때까지 빨간 단추는 '이대로 자르기' 하나만
  $('save').textContent = book.pages.length > 1 ? `${book.pages.length}장 저장하기` : '저장하기';
  $('paper').classList.toggle('is-drawing', DRAWN.includes(tool) && tool !== 'crop');
  $('paper').classList.toggle('is-pointing', !DRAWN.includes(tool));
  $('faces').hidden = page().looked?.face ?? false;
  $('secrets').hidden = page().looked?.secret ?? false;
  $('say').textContent = say(picked);
  redraw();
}
const PICKED = { number: '번호는 끌면 옮겨져요. 다른 곳을 누르면 다음 번호가 붙어요.', text: '글씨는 끌면 옮겨져요. 한 번 더 누르면 고칠 수 있어요.', pen: '그린 선은 끌면 옮겨져요.' };
function say(picked) {
  if (picked) return PICKED[picked.kind] ?? '안쪽을 끌면 옮겨지고, 파란 점을 끌면 크기가 바뀌어요.';
  return note || (tool === 'hide' && page().words?.length ? '글줄을 누르거나, 가릴 곳을 끌어서 덮으세요.' : SAY[tool]);
}
function change() { unsaved = true; show(); }

function setTool(next) {
  const refit = (tool === 'crop') !== (next === 'crop'); // 자를 때는 단추 줄이 달라져 사진 자리도 달라짐
  tool = next;
  note = '';
  book.picked = null;
  const { base } = page();
  setCrop(next === 'crop' ? { kind: 'crop', x: base.width * 0.08, y: base.height * 0.08, w: base.width * 0.84, h: base.height * 0.84 } : null);
  show();
  if (refit) fit();
}
function goto(i) {
  book.now = i;
  note = '';
  book.picked = null;
  if (tool === 'crop') tool = 'hide';
  setCrop(null);
  resetView();
  fit();
  show();
}

/* ---------- 사진 넣기 ---------- */
async function take(list) {
  const files = [...list];
  if (!files.length) return;
  const got = await busy('사진을 여는 중', async () => {
    const out = { good: [], bad: [], why: null };
    for (const [i, file] of files.entries()) {
      try { out.good.push(await openPhoto(file)); } catch (e) { out.bad.push(file.name); out.why = e; }
      progress((i + 1) / files.length);
    }
    if (!out.good.length) throw out.why;
    return out;
  });
  if (!got) return;
  const first = !book.pages.length;
  const from = book.pages.length;
  addPages(got.good);
  root.classList.add('has-pages');
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  if (first) tool = { arrow: 'arrow', face: 'pick' }[job] ?? 'hide';
  goto(from);
  $('work').scrollIntoView({ block: 'start' });
  if (got.bad.length) toast(`${got.bad.join(', ')}: 열 수 없는 사진이라 뺐어요`, false, 7000);
  if (job === 'face') await coverFaces(got.good);
  if (job === 'secret') await coverSecrets(got.good);
}

/* ---------- 찾아서 가리기 ---------- */
const newHide = (box, look, base) => ({ id: newId(), kind: 'hide', look, color: 'black', unit: unitOf(base), ...box });
/** 이미 가린 곳은 또 가리지 않음 */
const isCovered = (p, b, withOff = false) => p.shapes.some((s) => { if (s.kind !== 'hide' || (s.off && !withOff)) return false; const a = boxOf(s); const [x, y] = [b.x + b.w / 2, b.y + b.h / 2]; return x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h; });

function addAll(found, look, what) {
  const n = found.reduce((sum, { boxes }) => sum + boxes.length, 0);
  if (n) {
    keep();
    for (const { of: p, boxes } of found) { const live = book.pages.find((q) => q.id === p.id); live.shapes = [...live.shapes, ...boxes.map((b) => ({ ...newHide(b, look, live.base), auto: true }))]; }
    unsaved = true;
  }
  for (const { of: p } of found) { const live = book.pages.find((q) => q.id === p.id); live.looked = { ...live.looked, [what]: true }; }
  return n;
}
const tell = (text) => { note = text; show(); };
const where = (found) => { const none = found.filter((f) => !f.boxes.length && !f.old).length; return none && found.length > 1 ? ` ${none}장에서는 못 찾았으니 넘겨서 확인하세요.` : ''; };

async function coverFaces(pages) {
  const found = await busy('얼굴을 찾는 중', async () => {
    await faceFinder((r) => progress(r * 0.3, '얼굴 찾을 준비를 하는 중 (처음 한 번)'));
    const out = [];
    for (const [i, p] of pages.entries()) {
      progress(i / pages.length, pages.length > 1 ? `얼굴을 찾는 중 (${i + 1}/${pages.length})` : '얼굴을 찾는 중');
      const faces = await findFaces(p.base, (r) => progress((i + r) / pages.length));
      const boxes = faces.map(({ x, y, w, h }) => ({ x: x - w * 0.12, y: y - h * 0.12, w: w * 1.24, h: h * 1.2 }));
      out.push({ of: p, boxes: boxes.filter((b) => !isCovered(p, b, true)), old: boxes.length });
    }
    return out;
  });
  if (!found) return;
  if (style.look === 'solid') style.look = 'mosaic'; // 까만 네모는 글자용
  const n = addAll(found, style.look, 'face');
  setTool(n ? 'pick' : 'hide');
  if (n) tell(`얼굴 ${n}개를 가렸어요.${where(found)} 안 가릴 얼굴은 누르세요. 다시 누르면 가려져요.`);
  else tell(found.some((f) => f.old) ? '찾은 얼굴은 모두 이미 가려져 있어요.' : '얼굴을 찾지 못했어요. 가릴 곳을 끌어서 덮으세요.');
}

async function coverSecrets(pages) {
  const found = await busy('글자를 읽는 중', async () => {
    await reader((r) => progress(r * 0.5, '글자 읽을 준비를 하는 중 (처음 한 번)'));
    const out = [];
    for (const [i, p] of pages.entries()) {
      progress(i / pages.length, pages.length > 1 ? `글자를 읽는 중 (${i + 1}/${pages.length})` : '글자를 읽는 중');
      const words = p.words ?? await readWords(p.base, (r) => progress((i + r) / pages.length));
      book.pages.find((q) => q.id === p.id).words = words;
      const boxes = secretBoxes(words);
      out.push({ of: p, boxes: boxes.filter((b) => !isCovered(p, b, true)), old: boxes.length, words: words.length });
    }
    return out;
  });
  if (!found) return;
  const kinds = countKinds(found.flatMap((f) => f.boxes));
  style.look = 'solid';
  const n = addAll(found.map((f) => ({ ...f, boxes: f.boxes.map(({ kind, ...b }) => b) })), 'solid', 'secret');
  setTool(found.some((f) => f.words) ? 'pick' : 'hide');
  if (n) tell(`${kinds}을 가렸어요.${where(found)} 점선 글줄을 누르면 가려지고, 다시 누르면 풀려요.`);
  else tell(!found.some((f) => f.words) ? '글자를 찾지 못했어요. 가릴 곳을 끌어서 덮으세요.' : found.some((f) => f.old) ? '찾은 곳은 모두 이미 가려져 있어요.' : '번호나 주소로 보이는 글자가 없어요. 가릴 글줄을 누르세요.');
}

const NAME = 8; // 이보다 긴 글은 이름이 아닌 것으로 봄
/** 글줄을 누르면 가림. 이름처럼 짧은 글이 여러 번 나오면 함께 */
function coverWord(x, y) {
  const word = page().words?.find((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
  if (!word) return false;
  const isName = !/\s/.test(word.text) && [...word.text].length <= NAME;
  const same = isName ? page().words.filter((b) => b.text === word.text && !isCovered(page(), b, true)) : [word];
  keep();
  page().shapes = [...page().shapes, ...same.map(({ x: left, y: top, w, h }) => ({ ...newHide({ x: left, y: top, w, h }, 'solid', page().base), auto: true }))];
  change();
  if (same.length > 1) toast(`'${word.text.slice(0, 20)}' ${same.length}곳을 함께 가렸어요`, true);
  return true;
}

/* ---------- 손으로 그리기 ---------- */
const base = () => ({ id: newId(), kind: tool, color: style.color, size: style.size, unit: unitOf(page().base) });
const make = (x, y) => {
  if (tool === 'hide') return { ...newHide({ x, y, w: 0, h: 0 }, style.look, page().base) };
  if (tool === 'pen') return { ...base(), points: [[x, y]] };
  return { ...base(), x, y, w: 0, h: 0 };
};
function done(made) {
  if (made.kind !== 'pen' && made.kind !== 'arrow' && (made.w < 3 || made.h < 3)) { redraw(); return; }
  keep();
  put(made);
  book.picked = made.kind === 'pen' ? null : made.id;
  change();
}
/** 지금 도구로 잡을 수 있는 것. 찾아서 가린 곳(auto)은 끌지 않고 눌러서 풀고 가림 */
const mine = (s) => !s.off && !s.auto && (tool === 'pick' || s.kind === tool);
function tap(x, y) {
  if (tool === 'crop') return;
  const hit = under(x, y, mine);
  if (tool === 'text' && !hit) { write(null, x, y); return; }
  if (tool === 'text' && book.picked === hit.id) { write(hit); return; }
  if (tool === 'number' && !hit) { addNumber(x, y); return; }
  if (!hit && (tool === 'pick' || tool === 'hide')) {
    const found = under(x, y, (s) => s.auto);
    if (found) { keep(); put({ ...found, off: !found.off }); book.picked = null; change(); return; }
    if (coverWord(x, y)) return;
  }
  book.picked = hit?.id ?? null;
  show();
  if (!hit && DRAWN.includes(tool)) toast('누른 채로 끌어야 그려져요', false, 2500);
}
function addNumber(x, y) {
  const n = Math.max(0, ...page().shapes.filter((s) => s.kind === 'number').map((s) => s.n)) + 1;
  const made = { ...base(), x, y, n };
  done({ ...made, w: 9, h: 9 });
}

let writing = null; // { was, x, y }
function write(was, x, y) {
  writing = { was, x, y };
  $('words').value = was?.text ?? '';
  $('write').returnValue = '';
  $('write').showModal();
  $('words').focus();
}
function written() {
  const text = $('words').value.replace(/\s+$/, '');
  const { was, x, y } = writing;
  if ($('write').returnValue !== 'ok' || (!text && !was) || text === was?.text) return;
  keep();
  if (!text) { drop(was.id); change(); return; }
  const pen = $('view').getContext('2d');
  const next = into(measured({ ...(was ?? { ...base(), x, y, back: style.back }), text }, pen), pen);
  if (!was) next.y = Math.max(0, next.y - next.th / 2);
  put(next);
  book.picked = next.id;
  change();
}
/** 사진 밖으로 삐져나가지 않게. 글이 길면 글씨를 줄임 */
function into(s, pen) {
  const { width, height } = page().base;
  const fits = Math.min(1, width / s.tw, height / s.th);
  const small = fits < 1 ? measured({ ...s, unit: s.unit * fits * 0.99 }, pen) : s;
  return { ...small, x: Math.max(0, Math.min(width - small.tw, s.x)), y: Math.max(0, Math.min(height - small.th, s.y)) };
}

/** 모양·색·굵기: 고른 것이 있으면 그것만. 없으면 다음에 그릴 것에. '고르기'일 때 가리는 모양은 이미 가린 곳 모두 */
function restyle(change1) {
  const picked = shape();
  const all = !picked && change1.look && tool === 'pick';
  const n = all ? book.pages.flatMap((p) => p.shapes).filter((s) => s.kind === 'hide' && !s.off && s.look !== change1.look).length : 0;
  if (picked || n) keep();
  Object.assign(style, change1);
  const fix = (s) => { const next = { ...s, ...change1 }; return next.kind === 'text' ? into(measured(next, $('view').getContext('2d')), $('view').getContext('2d')) : next; };
  if (picked) { put(fix(picked)); change(); return; }
  if (n) {
    for (const p of book.pages) p.shapes = p.shapes.map((s) => (s.kind === 'hide' ? fix(s) : s));
    toast(`가린 곳 ${n}곳을 모두 바꿨어요`, true);
    unsaved = true;
  }
  show();
}

/* ---------- 자르기·돌리기 ---------- */
function cropNow() {
  const area = cropArea();
  const { base: from, shapes, words } = page();
  const box = { x: Math.round(area.x), y: Math.round(area.y), w: Math.round(area.w), h: Math.round(area.h) };
  keep();
  const off = (b) => ({ ...b, x: b.x - box.x, y: b.y - box.y, xs: b.xs?.map((v) => v - box.x) });
  Object.assign(page(), { base: cut(from, box), shapes: shapes.map((s) => moved(s, -box.x, -box.y)), words: words?.map(off) ?? null });
  setTool('hide');
  resetView();
  fit();
  change();
  toast('사진을 잘랐어요', true);
}
function squareNow() {
  const { width, height } = page().base;
  const { x, y, w, h } = cropArea();
  const side = Math.min(width, height, Math.max(w, h));
  const [cx, cy] = [x + w / 2, y + h / 2];
  setCrop({ kind: 'crop', x: Math.max(0, Math.min(width - side, cx - side / 2)), y: Math.max(0, Math.min(height - side, cy - side / 2)), w: side, h: side });
  redraw();
}
function turnNow() {
  const { base: from, shapes } = page();
  keep();
  Object.assign(page(), { base: turn(from), shapes: shapes.map((s) => turned(s, from.height)), words: null });
  page().shapes = page().shapes.map((s) => (s.kind === 'text' ? into(s, $('view').getContext('2d')) : s));
  setTool('crop');
  note = "돌렸어요. 자를 곳이 없으면 '안 자르기'를 누르세요.";
  fit();
  change();
}

/* ---------- 저장·복사 ---------- */
const canCopy = !!(navigator.clipboard?.write && globalThis.ClipboardItem);
const toBlob = (canvas, type) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했어요. 사진을 조금 잘라서 다시 해 보세요'))), type, 0.93); });

const did = ({ shapes }) => (shown(shapes).some((s) => s.kind === 'hide') ? '가림' : shown(shapes).length ? '표시' : '편집');
async function save() {
  const files = await busy('사진을 만드는 중', async () => {
    const made = [];
    const used = new Set();
    for (const [i, p] of book.pages.entries()) {
      const blob = await toBlob(flatten(p), p.type);
      const end = blob.type === 'image/png' ? 'png' : 'jpg';
      const stem = `${safeName(p.name.replace(/\.\w{2,5}$/, '')) || '사진'}_${did(p)}`;
      let name = `${stem}.${end}`;
      for (let n = 2; used.has(name); n += 1) name = `${stem}_${n}.${end}`;
      used.add(name);
      made.push({ name, blob, note: `${fileSize(blob.size)}. 찍은 곳·시각 정보는 빠진 사진이에요${p.shrunk ? `. 아주 큰 사진이라 ${p.base.width}×${p.base.height}로 줄였어요` : ''}` });
      progress((i + 1) / book.pages.length);
    }
    if (made.length < 2) return made;
    const which = (ok) => book.pages.flatMap((p, i) => (ok(p) ? [i + 1] : [])).join('·');
    const bare = which((p) => !shown(p.shapes).some((s) => s.kind === 'hide'));
    const shrunk = which((p) => p.shrunk);
    const [zip] = await pack(`가린사진_${made.length}장`, made);
    return [{ ...zip, note: `${zip.note}${bare ? `. ${bare}번째 사진에는 가린 곳이 없어요` : ''}${shrunk ? `. ${shrunk}번째 사진은 아주 커서 줄였어요` : ''}` }];
  });
  if (files) showResult(files, { save: true });
}
async function copy() {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(flatten(page()), 'image/png') })]);
    toast('사진을 복사했어요. 카톡이나 문서에 붙여 넣으세요');
  } catch (e) { console.warn(e); toast('이 브라우저에서는 복사가 막혀 있어요. 저장해서 쓰세요'); }
}

/* ---------- 이벤트 ---------- */
function goBack(step = undo) {
  const was = book.now;
  if (!step()) return;
  if (book.now !== was) toast(`${book.now + 1}번째 사진에서 ${step === redo ? '다시 했어요' : '되돌렸어요'}`, true);
  setCrop(null); if (tool === 'crop') tool = 'hide';
  show(); // 단추 줄이 먼저 바뀌어야 사진 자리를 바르게 잼
  fit();
  change();
}
setupUi({ saved: () => { unsaved = false; }, undo: () => goBack() });
setupStage({ canDraw: () => DRAWN.includes(tool) && tool !== 'crop', make, tap, done, begin: keep, change, over: (x, y) => ['pick', 'number', 'text'].includes(tool) && !!under(x, y, mine), grab: (x, y) => { const hit = under(x, y, mine); if (hit) book.picked = hit.id; return !!hit; }, openWords: () => (['pick', 'hide'].includes(tool) ? (page().words ?? []).filter((b) => !isCovered(page(), b)) : []) });

const touch = matchMedia('(pointer:coarse)').matches;
if (touch) document.querySelector('.mk-paste').hidden = true;
for (const b of document.querySelectorAll('[data-job]')) b.addEventListener('click', () => { job = b.dataset.job; $('file').click(); });
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('more').addEventListener('click', () => $('file').click());
$('prev').addEventListener('click', () => goto(book.now - 1));
$('next').addEventListener('click', () => goto(book.now + 1));
for (const b of $('tools').children) b.addEventListener('click', () => setTool(b.dataset.tool));
for (const b of $('looks').querySelectorAll('[data-look]')) b.addEventListener('click', () => restyle({ look: b.dataset.look }));
for (const b of $('marks').querySelectorAll('[data-color]')) b.addEventListener('click', () => restyle({ color: b.dataset.color }));
$('size').addEventListener('click', () => { const was = shape()?.size ?? style.size; restyle({ size: SIZES[(SIZES.indexOf(was) + 1) % SIZES.length] }); });
$('back').addEventListener('click', () => restyle({ back: !(shape()?.back ?? style.back) }));
$('faces').addEventListener('click', () => coverFaces([page()]));
$('secrets').addEventListener('click', () => coverSecrets([page()]));
$('cropGo').addEventListener('click', cropNow);
$('cropNo').addEventListener('click', () => setTool('hide'));
$('turn').addEventListener('click', turnNow);
$('undo').addEventListener('click', () => goBack());
$('redo').addEventListener('click', () => goBack(redo));
$('square').addEventListener('click', squareNow);
$('zoom').addEventListener('click', () => { toggleZoom(); show(); });
const erase = () => { keep(); drop(book.picked); change(); };
$('erase').addEventListener('click', erase);
$('edit').addEventListener('click', () => write(shape()));
$('write').addEventListener('close', written);
$('writeNo').addEventListener('click', () => $('write').close(''));
$('save').addEventListener('click', save);
$('copy').addEventListener('click', copy);

const free = () => page() && !document.querySelector('.pt dialog[open]') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
addEventListener('keydown', (e) => {
  if (!free()) return;
  const key = e.ctrlKey || e.metaKey ? e.key.toLowerCase() : '';
  if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); goBack(redo); } else if (key === 'z') { e.preventDefault(); goBack(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && shape()) { e.preventDefault(); erase(); } else if (e.key === 'Escape' && (shape() || tool === 'crop')) setTool(tool === 'crop' ? 'hide' : tool);
});
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/')); if (files.length && !document.querySelector('.pt dialog[open]')) { e.preventDefault(); take(files); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); take(e.dataTransfer.files); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
