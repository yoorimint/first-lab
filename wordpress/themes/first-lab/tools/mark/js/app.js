// 화면 묶기: 할 일 → 사진 넣기 → 얼굴·글자 찾기 → 손으로 고치기 → 저장·복사
import { pack } from '../../pdf/js/pack.js';
import { safeName } from '../../pdf/js/output.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { reader } from '../../photo/js/ocr.js';
import { faceFinder, findFaces } from './face.js';
import { book, canUndo, cut, drop, keep, newId, openPhoto, page, put, shape, turn, undo } from './pages.js';
import { readWords } from './read.js';
import { countKinds, secretBoxes } from './secrets.js';
import { boxOf, flatten, measured, moved, THICK, turned, unitOf } from './shapes.js';
import { cropArea, fit, isBig, redraw, resetView, setCrop, setupStage, toggleZoom, under } from './stage.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const SIZES = Object.keys(THICK);
const SIZE_NAMES = { thin: '가는 굵기', normal: '보통 굵기', thick: '굵은 굵기' };
const DRAWN = ['hide', 'arrow', 'box', 'pen', 'crop'];
const MARKS = ['arrow', 'box', 'number', 'text', 'pen'];
const SAY = {
  pick: '가린 곳이나 그린 것을 누르면 옮기고 지울 수 있어요.',
  hide: '가릴 곳을 손가락이나 마우스로 끌어 덮으세요.',
  arrow: '짚어 줄 쪽으로 끌면 화살표가 그려져요.',
  box: '둘러쌀 곳을 끌어서 네모를 그리세요.',
  number: '누르는 곳마다 1, 2, 3 번호가 붙어요.',
  text: '글씨 넣을 곳을 누르세요.',
  pen: '끌어서 자유롭게 그리세요.',
  crop: '남길 곳만 네모 안에 들어오게 모서리를 끌어 맞추세요.',
};

let job = 'hide';
let tool = 'hide';
let unsaved = false;
let note = ''; // 찾은 결과. 다른 일을 고를 때까지 안내 자리에 둠
const style = { look: 'mosaic', color: 'red', size: 'normal', back: true };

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
  $('size').textContent = kind === 'text' || kind === 'number' ? SIZE_NAMES[looks.size ?? style.size].replace('가는 굵기', '작은 크기').replace('굵은 굵기', '큰 크기').replace('보통 굵기', '보통 크기') : SIZE_NAMES[looks.size ?? style.size];
  $('back').hidden = kind !== 'text';
  $('back').setAttribute('aria-pressed', looks.back ?? style.back);
  $('erase').hidden = !picked;
  $('edit').hidden = picked?.kind !== 'text';
  $('undo').disabled = !canUndo();
  $('zoom').textContent = isBig() ? '전체 보기' : '크게 보기';
  $('copy').hidden = !canCopy;
  $('save').textContent = book.pages.length > 1 ? `${book.pages.length}장 저장하기` : '저장하기';
  $('paper').classList.toggle('is-drawing', DRAWN.includes(tool) && tool !== 'crop');
  $('paper').classList.toggle('is-pointing', !DRAWN.includes(tool));
  $('faces').hidden = page().looked?.face ?? false;
  $('secrets').hidden = page().looked?.secret ?? false;
  $('say').textContent = note || (tool === 'hide' && page().words?.length ? '파란 점선 글줄은 누르면 가려지고, 다시 누르면 풀려요. 나머지는 끌어서 덮으세요.' : SAY[tool]);
  redraw();
}
function change() { unsaved = true; show(); }

function setTool(next) {
  tool = next;
  note = '';
  book.picked = null;
  const { base } = page();
  setCrop(next === 'crop' ? { kind: 'crop', x: base.width * 0.08, y: base.height * 0.08, w: base.width * 0.84, h: base.height * 0.84 } : null);
  show();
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
  if (!first) keep();
  book.pages = [...book.pages, ...got.good];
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
const isCovered = (p, b) => p.shapes.some((s) => { if (s.kind !== 'hide') return false; const a = boxOf(s); const [x, y] = [b.x + b.w / 2, b.y + b.h / 2]; return x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h; });

function addAll(found, look, what) {
  const n = found.reduce((sum, { boxes }) => sum + boxes.length, 0);
  if (n) {
    keep();
    for (const { of: p, boxes } of found) { const live = book.pages.find((q) => q.id === p.id); live.shapes = [...live.shapes, ...boxes.map((b) => newHide(b, look, live.base))]; }
    unsaved = true;
  }
  for (const { of: p } of found) { const live = book.pages.find((q) => q.id === p.id); live.looked = { ...live.looked, [what]: true }; }
  return n;
}
const tell = (text) => { note = text; show(); };
const where = (found) => { const none = found.filter((f) => !f.boxes.length && !f.old).length; return none && found.length > 1 ? ` ${none}장에서는 못 찾았으니 넘겨서 확인하세요.` : ''; };

async function coverFaces(pages) {
  const found = await busy('얼굴을 찾는 중', async () => {
    await faceFinder((r) => progress(r * 0.3, '얼굴을 찾는 부품을 받는 중 (처음 한 번)'));
    const out = [];
    for (const [i, p] of pages.entries()) {
      progress(i / pages.length, pages.length > 1 ? `얼굴을 찾는 중 (${i + 1}/${pages.length})` : '얼굴을 찾는 중');
      const faces = await findFaces(p.base, (r) => progress((i + r) / pages.length));
      const boxes = faces.map(({ x, y, w, h }) => ({ x: x - w * 0.12, y: y - h * 0.12, w: w * 1.24, h: h * 1.2 }));
      out.push({ of: p, boxes: boxes.filter((b) => !isCovered(p, b)), old: boxes.length });
    }
    return out;
  });
  if (!found) return;
  if (style.look === 'solid') style.look = 'mosaic'; // 까만 네모는 글자용
  const n = addAll(found, style.look, 'face');
  setTool(n ? 'pick' : 'hide');
  if (n) tell(`얼굴 ${n}개를 가렸어요.${where(found)} 안 가릴 얼굴은 눌러서 지우세요.`);
  else tell(found.some((f) => f.old) ? '찾은 얼굴은 모두 이미 가려져 있어요.' : '얼굴을 찾지 못했어요. 가릴 곳을 끌어서 덮으세요.');
}

async function coverSecrets(pages) {
  const found = await busy('글자를 읽는 중', async () => {
    await reader((r) => progress(r * 0.5, '글자를 읽는 부품을 받는 중 (처음 한 번)'));
    const out = [];
    for (const [i, p] of pages.entries()) {
      progress(i / pages.length, pages.length > 1 ? `글자를 읽는 중 (${i + 1}/${pages.length})` : '글자를 읽는 중');
      const words = p.words ?? await readWords(p.base, (r) => progress((i + r) / pages.length));
      book.pages.find((q) => q.id === p.id).words = words;
      const boxes = secretBoxes(words);
      out.push({ of: p, boxes: boxes.filter((b) => !isCovered(p, b)), old: boxes.length, words: words.length });
    }
    return out;
  });
  if (!found) return;
  const kinds = countKinds(found.flatMap((f) => f.boxes));
  style.look = 'solid';
  const n = addAll(found.map((f) => ({ ...f, boxes: f.boxes.map(({ kind, ...b }) => b) })), 'solid', 'secret');
  setTool('hide');
  if (n) tell(`${kinds}을 가렸어요.${where(found)} 빠진 글줄은 누르면 가려지고, 다시 누르면 풀려요.`);
  else tell(!found.some((f) => f.words) ? '글자를 찾지 못했어요. 가릴 곳을 끌어서 덮으세요.' : found.some((f) => f.old) ? '찾은 곳은 모두 이미 가려져 있어요.' : '번호나 주소로 보이는 글자가 없어요. 가릴 글줄을 누르세요.');
}

/** 글줄을 누르면 가림. 같은 글(대화방 이름 등)이 여러 번 나오면 함께 */
function coverWord(x, y) {
  const word = page().words?.find((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
  if (!word) return false;
  const same = page().words.filter((b) => b.text === word.text && !isCovered(page(), b));
  keep();
  page().shapes = [...page().shapes, ...same.map(({ x: left, y: top, w, h }) => newHide({ x: left, y: top, w, h }, 'solid', page().base))];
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
function tap(x, y, onPicked) {
  if (tool === 'crop') return;
  if (tool === 'number') { if (onPicked && shape()?.kind === 'number') return; addNumber(x, y); return; }
  const kinds = tool === 'pick' ? null : [tool];
  const hit = under(x, y, kinds);
  if (tool === 'text') { if (hit) { if (book.picked === hit.id) write(hit); else { book.picked = hit.id; show(); } } else write(null, x, y); return; }
  if (tool === 'hide' && !onPicked && page().words) {
    const line = hit && page().words.some((b) => Math.abs(b.x - hit.x) < 1 && Math.abs(b.y - hit.y) < 1 && Math.abs(b.w - hit.w) < 1);
    if (line) { keep(); drop(hit.id); change(); return; } // 누른 글줄은 다시 누르면 풀림
    if (!hit && coverWord(x, y)) return;
  }
  book.picked = hit?.id ?? null;
  show();
  if (!hit && DRAWN.includes(tool) && tool !== 'crop') toast('누른 채로 끌어야 그려져요', false, 2500);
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
  let next = measured({ ...(was ?? { ...base(), x, y, back: style.back }), text }, pen);
  if (!was) next = into(next);
  put(next);
  book.picked = next.id;
  change();
}
/** 사진 밖으로 삐져나가지 않게 안으로 */
function into(s) {
  const { width, height } = page().base;
  return { ...s, x: Math.max(0, Math.min(width - s.tw, s.x)), y: Math.max(0, Math.min(height - s.th, s.y - s.th / 2)) };
}

/** 모양·색·굵기: 고른 것이 있으면 그것만, 가리는 모양은 고른 것이 없으면 모두 */
function restyle(change1) {
  Object.assign(style, change1);
  const picked = shape();
  const fix = (s) => { const next = { ...s, ...change1 }; return next.kind === 'text' ? measured(next, $('view').getContext('2d')) : next; };
  if (picked) { keep(); put(fix(picked)); change(); return; }
  if (!change1.look) { show(); return; }
  const n = book.pages.flatMap((p) => p.shapes).filter((s) => s.kind === 'hide' && s.look !== change1.look).length;
  if (n) {
    keep();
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
function turnNow() {
  const { base: from, shapes } = page();
  keep();
  Object.assign(page(), { base: turn(from), shapes: shapes.map((s) => turned(s, from.height)), words: null });
  setTool('crop');
  fit();
  change();
}

/* ---------- 저장·복사 ---------- */
const canCopy = !!(navigator.clipboard?.write && globalThis.ClipboardItem);
const toBlob = (canvas, type) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했어요. 사진을 조금 잘라서 다시 해 보세요'))), type, 0.93); });

async function save() {
  const files = await busy('사진을 만드는 중', async () => {
    const made = [];
    const used = new Set();
    for (const [i, p] of book.pages.entries()) {
      const blob = await toBlob(flatten(p), p.type);
      const end = blob.type === 'image/png' ? 'png' : 'jpg';
      const stem = `${safeName(p.name.replace(/\.\w{2,5}$/, '')) || '사진'}_가림`;
      let name = `${stem}.${end}`;
      for (let n = 2; used.has(name); n += 1) name = `${stem}_${n}.${end}`;
      used.add(name);
      made.push({ name, blob, note: `${fileSize(blob.size)}. 찍은 곳·시각 정보는 빠진 사진이에요` });
      progress((i + 1) / book.pages.length);
    }
    return made.length > 1 ? pack(`가린사진_${made.length}장`, made) : made;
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
function goBack() { if (!undo()) return; if (!book.pages.length) return; setCrop(null); if (tool === 'crop') tool = 'hide'; fit(); change(); }
setupUi({ saved: () => { unsaved = false; }, undo: goBack });
setupStage({ canDraw: () => DRAWN.includes(tool) && tool !== 'crop', make, tap, done, begin: keep, change, openWords: () => (tool === 'hide' ? (page().words ?? []).filter((b) => !isCovered(page(), b)) : []) });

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
$('undo').addEventListener('click', goBack);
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
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); goBack(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && shape()) { e.preventDefault(); erase(); } else if (e.key === 'Escape' && (shape() || tool === 'crop')) setTool(tool === 'crop' ? 'hide' : tool);
});
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/')); if (files.length && !document.querySelector('.pt dialog[open]')) { e.preventDefault(); take(files); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); take(e.dataTransfer.files); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
