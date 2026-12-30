// 화면 묶기: 할 일 → 사진 넣기 → 정한 대로 뒤에서 바꾸기 → 견주어 보고 저장
import { pack } from '../../pdf/js/pack.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { faceFinder, findFaces } from '../../mark/js/face.js';
import { withDpi, withExif } from './info.js';
import { FIELDS, idSizeOf, JOBS, limitOf } from './jobs.js';
import { build, openPhoto, redraw } from './open.js';
import { DPI, frame, names, resized, TYPES, typeFor } from './size.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const THUMB = 160;
const VIEW = 1400; // 자리를 맞추고 견줄 때 쓰는 작은 사본의 긴 쪽

let job = 'light';
let set = {};
let items = []; // { id, file, name, kind, width, height, thumb, view, spot, out, state, more }
let now = 0; // 증명사진에서 자리를 맞추는 사진
let round = 0; // 설정이 바뀔 때마다 하나씩. 앞서 하던 일은 그만둠
let count = 0;
let unsaved = false;

/* ---------- 사진 넣기 ---------- */
async function take(files) {
  const list = [...files];
  if (!list.length) return;
  const wrong = [];
  const good = await busy('사진을 여는 중', async () => {
    const got = [];
    for (const [i, file] of list.entries()) {
      try {
        const { canvas, kind, shrunk } = await openPhoto(file);
        count += 1;
        const view = small(canvas, VIEW);
        got.push({ id: count, file, name: (file.name || '사진.png').normalize('NFC'), kind, shrunk, width: canvas.width, height: canvas.height, view, thumb: small(canvas, THUMB).toDataURL('image/jpeg', 0.8), spot: {}, state: 'wait' });
      } catch (e) { wrong.push(`${file.name}: ${e.message}`); }
      progress((i + 1) / list.length, `사진을 여는 중 ${i + 1}/${list.length}`);
    }
    return got;
  });
  if (wrong.length) toast(wrong.length === 1 ? wrong[0] : `${wrong.length}개는 뺐어요. ${wrong[0]}`, false, 7000);
  if (!good?.length) return;
  const first = !items.length;
  items = [...items, ...good];
  unsaved = true;
  if (first) { $('start').hidden = true; $('work').hidden = $('bar').hidden = false; root.classList.add('has-pages'); drawFields(); root.scrollIntoView({ block: 'start' }); }
  drawFace();
  if (job === 'id') await centerFaces(good);
  run();
}
const small = (canvas, long) => { const { width, height } = resized(canvas.width, canvas.height, { by: 'long', to: long }); return redraw(canvas, width, height, { white: true }); };

/* ---------- 정하는 칸 ---------- */
function setJob(next) { job = next; set = { ...JOBS[next].start }; now = 0; }
function control(key) {
  const f = FIELDS[key];
  const change = (value) => { set[key] = value; drawFields(); run(); };
  if (f.type === 'tick') return make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', checked: set[key], onchange: (e) => change(e.target.checked) }), make('span', {}, f.label, make('br'), make('small', { textContent: f.note })));
  const el = f.options ? make('select', {}, ...f.options.map(([value, textContent]) => make('option', { value, textContent }))) : make('input', { type: f.type, placeholder: f.placeholder ?? '', inputMode: f.type === 'number' ? 'numeric' : 'text', min: 1, max: 20000 });
  el.value = set[key];
  el.dataset.key = key;
  if (f.options) el.onchange = () => change(el.value);
  else el.oninput = () => { set[key] = f.type === 'number' ? Number(el.value) : el.value; later(); };
  return make('label', { className: 'pt-field' }, f.label, el);
}
function drawFields() {
  const at = document.activeElement?.dataset?.key;
  const { name, main, extra } = JOBS[job];
  $('jobName').textContent = name;
  for (const [box, keys] of [[$('main'), main], [$('extraFields'), extra]]) {
    const shown = keys.filter((k) => !FIELDS[k].when || FIELDS[k].when(set));
    const pair = shown.filter((k) => FIELDS[k].pair);
    box.replaceChildren(...shown.filter((k) => !FIELDS[k].pair || k === pair[0]).map((k) => (FIELDS[k].pair ? make('div', { className: 'sk-two' }, ...pair.map(control)) : control(k))));
  }
  if (at) root.querySelector(`[data-key="${at}"]`)?.focus({ preventScroll: true });
}
let timer = 0;
const later = () => { clearTimeout(timer); timer = setTimeout(() => { drawFace(); run(); }, 450); };

/* ---------- 바꾸기 ---------- */
/** 이 사진을 어떻게 만들지 */
function planFor(item, photo) {
  const type = typeFor(set.type, photo.kind, photo.seeThrough);
  const limit = limitOf(set) || 0;
  const room = 100 + (set.info ? photo.exif?.length ?? 0 : 0); // 나중에 덧붙일 정보의 자리
  if (job === 'id') { const size = idSizeOf(set); return { type, ...size, part: frame(photo.canvas.width, photo.canvas.height, size.width / size.height, item.spot), limit, room, quality: Number(set.look), fixed: true }; }
  return { type, ...resized(photo.canvas.width, photo.canvas.height, { by: set.by, to: set.to }), limit, room, quality: Number(set.look) };
}
function finish(got, plan, photo) {
  let { bytes } = got;
  if (plan.type === 'jpg' && job === 'id') bytes = withDpi(bytes, DPI);
  if (plan.type === 'jpg' && set.info && photo.exif) bytes = withExif(bytes, photo.exif);
  return new Blob([bytes], { type: TYPES[plan.type].mime });
}
const COMMON = ['jpg', 'png', 'webp', 'gif']; // 다른 곳에서도 잘 열리는 형식
/** 원래 파일을 그대로 두는 편이 나은지: 형식·크기를 바꾸지 않았는데 더 커졌을 때 */
function keeps(item, plan, photo, got, size) {
  if (job === 'id' || item.shrunk || got.width !== item.width || got.height !== item.height || size < item.file.size) return false;
  return (plan.type === photo.kind || (set.type === 'keep' && COMMON.includes(photo.kind))) && (!plan.limit || item.file.size <= plan.limit + plan.room);
}
async function run() {
  round += 1;
  const mine = round;
  const still = () => mine === round;
  for (const item of items) Object.assign(item, { state: 'wait', out: null });
  if (limitOf(set) === null) { drawList('용량은 5KB부터 적을 수 있어요. 예: 300'); return; }
  drawList();
  for (const item of items) {
    if (!still()) return;
    if (!items.includes(item)) continue;
    try {
      const photo = await openPhoto(item.file);
      if (!still()) return;
      const plan = planFor(item, photo);
      const got = await build(photo.canvas, plan, still);
      if (!still()) return;
      let blob = finish(got, plan, photo);
      const kept = keeps(item, plan, photo, got, blob.size);
      if (kept) blob = item.file;
      Object.assign(item, { state: 'done', out: { blob, type: plan.type, width: got.width, height: got.height, over: got.over && !kept, kept, blurry: !!plan.part && plan.part.w < plan.width * 0.8, still: photo.moving && !kept } });
    } catch (e) {
      if (!still()) return;
      console.warn(e);
      Object.assign(item, { state: 'bad', out: null });
    }
    drawList();
  }
}

/* ---------- 목록 ---------- */
const cut = (from, to) => Math.round((1 - to / from) * 100);
function gotText(item) {
  const p = make('span', { className: 'sk-got' });
  if (item.state === 'wait') { p.append('바꾸는 중…'); return p; }
  if (item.state === 'bad') { p.append(make('em', { textContent: '이 사진은 바꾸지 못했어요' })); return p; }
  const { blob, width, height, over, kept } = item.out;
  const less = cut(item.file.size, blob.size);
  p.append(`${fileSize(item.file.size)} → `, make('strong', { textContent: fileSize(blob.size) }), less >= 1 ? ` (${less}% 줄어듦)` : '', make('br'), width === item.width && height === item.height ? `${width}×${height}` : `${item.width}×${item.height} → ${width}×${height}`);
  if (over) p.append(make('br'), make('em', { textContent: '이보다 더 줄일 수 없어요. 규격이나 용량을 바꿔 주세요' }));
  else if (item.out.still) p.append(make('br'), '움직이는 그림은 첫 장면만 남아요');
  else if (item.out.blurry) p.append(make('br'), '얼굴이 작게 찍혀 흐릴 수 있어요. 더 가까이 찍은 사진이 좋아요');
  else if (kept) p.append(make('br'), '이미 충분히 작아서 원래 파일 그대로예요');
  else if (item.shrunk) p.append(make('br'), '아주 큰 사진이라 줄여서 열었어요');
  return p;
}
function drawList(problem = '') {
  const done = items.filter((i) => i.out);
  const waiting = items.some((i) => i.state === 'wait');
  $('list').replaceChildren(...items.map((item, i) => {
    const thumb = make('div', { className: 'sk-thumb' });
    thumb.style.backgroundImage = `url(${item.thumb})`;
    const look = make('button', { type: 'button', textContent: '화질 보기', hidden: item.state === 'bad', disabled: !item.out, onclick: () => compare(item) });
    const out = make('button', { type: 'button', textContent: '빼기', onclick: () => remove(item) });
    out.setAttribute('aria-label', `${item.name} 빼기`);
    return make('li', { className: job === 'id' && items.length > 1 && i === now ? 'is-now' : '' }, thumb, make('b', { textContent: item.name, title: item.name }), gotText(item), make('span', { className: 'sk-do' }, look, out));
  }));
  const [from, to] = [done.reduce((n, i) => n + i.file.size, 0), done.reduce((n, i) => n + i.out.blob.size, 0)];
  $('sum').textContent = problem || (waiting ? `바꾸는 중 ${done.length}/${items.length}` : !done.length ? '바꾼 사진이 없어요' : cut(from, to) >= 1 ? `${items.length > 1 ? `${done.length}장 모두 ` : ''}${fileSize(from)} → ${fileSize(to)} (${cut(from, to)}% 줄어듦)` : `${done.length}장을 바꿨어요. ${fileSize(to)}`);
  $('save').disabled = waiting || !done.length || !!problem;
  $('save').textContent = done.length > 1 ? `${done.length}장 저장하기` : '저장하기';
  $('turnFace').hidden = items.length < 2;
  $('count').textContent = `${now + 1} / ${items.length}`;
}
function remove(item) {
  items = items.filter((i) => i !== item);
  now = Math.max(0, Math.min(now, items.length - 1));
  if (!items.length) { home(); return; }
  drawFace();
  if (items.some((i) => i.state === 'wait')) run(); else drawList();
}
function home() {
  round += 1;
  items = [];
  unsaved = false;
  $('work').hidden = $('bar').hidden = true;
  $('start').hidden = false;
  root.classList.remove('has-pages');
}

/* ---------- 증명사진 자리 맞추기 ---------- */
function drawFace() {
  const item = items[now];
  $('faceBox').hidden = job !== 'id' || !item;
  if ($('faceBox').hidden) return;
  const { width, height } = idSizeOf(set);
  const canvas = $('face');
  const scale = 480 / Math.max(width, height);
  Object.assign(canvas, { width: Math.round(width * scale), height: Math.round(height * scale) });
  const p = frame(item.view.width, item.view.height, width / height, item.spot);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(item.view, p.x, p.y, p.w, p.h, 0, 0, canvas.width, canvas.height);
  $('zoom').value = item.spot.zoom ?? 1;
  $('faceSay').textContent = item.spot.found ? '얼굴을 가운데로 맞췄어요. 끌어서 옮길 수 있어요.' : '사진을 끌어 얼굴을 가운데로 맞추세요.';
  $('prev').disabled = now === 0;
  $('next').disabled = now === items.length - 1;
}
function move(dx, dy, zoom = null) {
  const { spot, view } = items[now];
  const { width, height } = idSizeOf(set);
  const was = frame(view.width, view.height, width / height, spot);
  if (zoom) spot.zoom = zoom;
  const p = zoom ? frame(view.width, view.height, width / height, spot) : was;
  const [cx, cy] = [was.x + was.w / 2 - dx * was.w, was.y + was.h / 2 - dy * was.h];
  aim(spot, view, p, cx, cy);
  drawFace();
  later();
}
/** 네모의 가운데가 (cx, cy) 에 오게 */
function aim(spot, view, { w, h }, cx, cy) {
  const place = (center, side, all) => (all - side < 0.5 ? 0.5 : Math.min(1, Math.max(0, (center - side / 2) / (all - side))));
  spot.x = place(cx, w, view.width);
  spot.y = place(cy, h, view.height);
}
const HEAD = 0.56; // 이마에서 턱까지가 사진 높이의 몇인지 (여권 사진 머리 길이 3.2~3.6cm / 4.5cm 에 맞춘 값)
/** 얼굴을 찾아 가운데로. 못 찾으면 손으로 맞추면 되므로 조용히 넘어감 */
async function centerFaces(list) {
  const { width, height } = idSizeOf(set);
  await busy('얼굴 찾을 준비를 하는 중 (처음 한 번)', async () => {
    await faceFinder((p) => progress(p));
    for (const item of list) {
      const [face] = (await findFaces(item.view)).sort((a, b) => b.w * b.h - a.w * a.h);
      if (!face) continue;
      const full = frame(item.view.width, item.view.height, width / height, {});
      item.spot = { zoom: Math.min(6, Math.max(1, (full.h * HEAD) / face.h)), found: true };
      aim(item.spot, item.view, frame(item.view.width, item.view.height, width / height, item.spot), face.x + face.w / 2, face.y + face.h * 0.46);
    }
  }).catch(() => {});
  drawFace();
}
function setupFace() {
  const canvas = $('face');
  let held = null;
  canvas.addEventListener('pointerdown', (e) => { held = e; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!held) return; const box = canvas.getBoundingClientRect(); items[now].spot.found = false; move((e.clientX - held.clientX) / box.width, (e.clientY - held.clientY) / box.height); held = e; });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { held = null; });
  const KEYS = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };
  canvas.addEventListener('keydown', (e) => { const by = KEYS[e.key]; if (by) { e.preventDefault(); items[now].spot.found = false; move(...by); } });
  $('zoom').addEventListener('input', () => move(0, 0, Number($('zoom').value)));
  const turn = (by) => { now += by; drawFace(); drawList(); };
  $('prev').addEventListener('click', () => turn(-1));
  $('next').addEventListener('click', () => turn(1));
}

/* ---------- 견주기 ---------- */
let pair = null; // { before, after, closer }
async function compare(item) {
  const [photo, after] = await Promise.all([openPhoto(item.file), createImageBitmap(item.out.blob).catch(() => null)]);
  const { width, height } = after ?? photo.canvas;
  const part = job === 'id' ? frame(photo.canvas.width, photo.canvas.height, width / height, item.spot) : null;
  pair = { before: redraw(photo.canvas, width, height, { part }), after: after ?? photo.canvas, closer: false };
  $('pairSay').textContent = `왼쪽은 원래 사진(${fileSize(item.file.size)}), 오른쪽은 바꾼 사진(${fileSize(item.out.blob.size)})`;
  $('slide').value = 50;
  $('compare').showModal();
  drawPair();
}
function drawPair() {
  const canvas = $('pairView');
  const box = $('pair').getBoundingClientRect();
  const ratio = devicePixelRatio || 1;
  Object.assign(canvas, { width: Math.round(box.width * ratio), height: Math.round(box.height * ratio) });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const { width, height } = pair.after;
  const whole = Math.min(canvas.width / width, canvas.height / height);
  const scale = pair.closer ? Math.max(whole * 2, ratio) : whole;
  const [x, y] = [(canvas.width - width * scale) / 2, (canvas.height - height * scale) / 2];
  const [left, right] = [Math.max(0, x), Math.min(canvas.width, x + width * scale)];
  const at = left + ((right - left) * Number($('slide').value)) / 100;
  for (const [picture, from, to] of [[pair.before, 0, at], [pair.after, at, canvas.width]]) {
    ctx.save();
    ctx.beginPath(); ctx.rect(from, 0, to - from, canvas.height); ctx.clip();
    ctx.drawImage(picture, x, y, width * scale, height * scale);
    ctx.restore();
  }
  ctx.fillStyle = '#fff'; ctx.fillRect(at - 2 * ratio, 0, 4 * ratio, canvas.height);
  ctx.fillStyle = '#1746b8'; ctx.fillRect(at - ratio, 0, 2 * ratio, canvas.height);
  $('closer').textContent = pair.closer ? '전체 보기' : '크게 보기';
}

/* ---------- 저장 ---------- */
async function save() {
  const done = items.filter((i) => i.out);
  const called = names(done.map((i) => ({ name: i.name, type: i.out.type === 'jpg' ? 'jpg' : i.out.type })));
  const files = done.map((i, n) => ({ name: called[n], blob: i.out.blob, note: `${i.out.width}×${i.out.height}, ${fileSize(i.out.blob.size)}` }));
  if (files.length === 1) { showResult(files, { save: true }); return; }
  const packed = await busy('묶는 중', () => pack(`사진_${files.length}장`, files));
  if (packed) showResult(packed, { save: true });
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
setupFace();
if (matchMedia('(pointer:coarse)').matches) document.querySelector('.sk-paste').textContent = '여러 장을 한꺼번에 골라도 돼요.';
for (const b of document.querySelectorAll('[data-job]')) b.addEventListener('click', () => { setJob(b.dataset.job); $('file').click(); });
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('more').addEventListener('click', () => $('file').click());
$('home').addEventListener('click', home);
$('save').addEventListener('click', save);
$('slide').addEventListener('input', drawPair);
$('closer').addEventListener('click', () => { pair.closer = !pair.closer; drawPair(); });
$('pairClose').addEventListener('click', () => $('compare').close());
$('compare').addEventListener('close', () => { pair = null; });
const slide = (e) => { if (e.buttons || e.type === 'pointerdown') { const box = $('pair').getBoundingClientRect(); $('slide').value = ((e.clientX - box.left) / box.width) * 100; drawPair(); } };
$('pair').addEventListener('pointerdown', (e) => { $('pair').setPointerCapture(e.pointerId); slide(e); });
$('pair').addEventListener('pointermove', slide);

const ready = () => { if ($('start').hidden) return; setJob('light'); };
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length && !root.querySelector('dialog[open]')) { e.preventDefault(); ready(); take(files); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); if (!root.querySelector('dialog[open]')) { ready(); take(e.dataTransfer.files); } });
addEventListener('beforeunload', (e) => { if (unsaved && items.length) e.preventDefault(); });
root.classList.add('is-ready');
