// 화면 묶기: 할 일 → 사진 넣기 → 정한 대로 뒤에서 바꾸기 → 견주어 보고 저장
import { pack } from '../../pdf/js/pack.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { comparer } from '../../photo/js/compare.js';
import { faceFinder, findFaces } from '../../mark/js/face.js';
import { bare, withDpi, withExif } from './info.js';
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
let working = null; // 지금 바꾸는 사진
let left = []; // 못 연 파일과 까닭
const touch = matchMedia('(pointer:coarse)').matches;

/* ---------- 사진 넣기 ---------- */
async function take(files) {
  const list = [...files];
  if (!list.length) return;
  const wrong = [];
  const good = await busy('사진을 여는 중', async () => {
    const got = [];
    for (const [i, file] of list.entries()) {
      try {
        const { canvas, kind, shrunk, seeThrough } = await openPhoto(file);
        count += 1;
        const view = small(canvas, VIEW);
        got.push({ id: count, file, name: (file.name || '사진.png').normalize('NFC'), kind, shrunk, width: canvas.width, height: canvas.height, view, seeThrough, thumb: small(canvas, THUMB, !seeThrough).toDataURL(seeThrough ? 'image/png' : 'image/jpeg', 0.8), spot: {}, state: 'wait' });
      } catch (e) { wrong.push(`${file.name}: ${e.message}`); }
      progress((i + 1) / list.length, `사진을 여는 중 ${i + 1}/${list.length}`);
    }
    return got;
  });
  left = items.length ? [...left, ...wrong] : wrong;
  $('leftSay').hidden = !left.length || !good?.length;
  $('leftSay').textContent = `빠진 파일 ${left.length}개. ${left.join(', ')}`;
  if (!good?.length) { if (wrong.length) toast(wrong.length === 1 ? wrong[0] : `${wrong.length}개 모두 못 열었어요. ${wrong[0]}`, false, 7000); return; }
  const first = !items.length;
  items = [...items, ...good];
  unsaved = true;
  if (first) { $('start').hidden = true; $('work').hidden = $('bar').hidden = false; root.classList.add('has-pages'); drawFields(); root.scrollIntoView({ block: 'start' }); }
  drawFace();
  if (job === 'id') await centerFaces(good);
  run();
}
const small = (canvas, long, white = true) => { const { width, height } = resized(canvas.width, canvas.height, { by: 'long', to: long }); return redraw(canvas, width, height, { white }); };

/* ---------- 정하는 칸 ---------- */
function setJob(next) { job = next; set = { ...JOBS[next].start }; now = 0; $('jobPick').value = next; $('extra').open = false; }
/** 넣은 사진은 그대로 두고 할 일만 바꿈 */
async function switchJob(next) {
  setJob(next);
  drawFields();
  drawFace();
  if (next === 'id') await centerFaces(items.filter((i) => !i.spot.zoom));
  run();
}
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
  const { main, extra } = JOBS[job];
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
  if (photo.noted && photo.kind !== 'jpg' && !set.info) return false; // 적힌 정보를 떼려면 새로 만들어야 함
  return (plan.type === photo.kind || (set.type === 'keep' && COMMON.includes(photo.kind))) && (!plan.limit || item.file.size <= plan.limit + plan.room);
}
async function run() {
  round += 1;
  const mine = round;
  const still = () => mine === round;
  for (const item of items) Object.assign(item, { state: 'wait', out: null });
  if (limitOf(set) === null) { root.querySelector('[data-key=ownLimit]')?.setAttribute('aria-invalid', 'true'); drawList(set.ownLimit.trim() ? '용량을 5 이상의 숫자로 적어 주세요. 예: 300' : '몇 KB 이하로 할지 적어 주세요. 예: 300'); return; }
  root.querySelector('[data-key=ownLimit]')?.removeAttribute('aria-invalid');
  drawList();
  for (const item of items) {
    if (!still()) return;
    if (!items.includes(item)) continue;
    working = item;
    drawList();
    try {
      const photo = await openPhoto(item.file);
      if (!still()) return;
      const plan = planFor(item, photo);
      const got = await build(photo.canvas, plan, still);
      if (!still()) return;
      let blob = finish(got, plan, photo);
      const kept = keeps(item, plan, photo, got, blob.size);
      if (kept) blob = set.info || photo.kind !== 'jpg' ? item.file : new Blob([bare(new Uint8Array(await item.file.arrayBuffer()))], { type: item.file.type });
      Object.assign(item, { state: 'done', out: { blob, type: plan.type, width: got.width, height: got.height, over: got.over && !kept, kept, blurry: !!plan.part && plan.part.w < plan.width * 0.8, still: photo.moving && !kept, filled: photo.seeThrough && plan.type === 'jpg', clear: photo.seeThrough && plan.type !== 'jpg', fitted: !!plan.limit && got.width < plan.width },
        info: !photo.noted ? '' : set.info && (kept || (photo.exif && plan.type === 'jpg')) ? 'left' : 'gone' });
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
function gotText(item, problem) {
  const p = make('span', { className: 'sk-got' });
  if (problem) { p.append(`${fileSize(item.file.size)}, ${item.width}×${item.height}`); return p; }
  if (item.state === 'wait') { p.append(item === working ? '바꾸는 중… 큰 사진은 10초쯤 걸려요' : '차례를 기다리는 중'); return p; }
  if (item.state === 'bad') { p.append(make('em', { textContent: '이 사진은 바꾸지 못했어요' })); return p; }
  const { blob, width, height, over, kept } = item.out;
  const less = cut(item.file.size, blob.size);
  p.append(`${fileSize(item.file.size)} → `, make('strong', { textContent: fileSize(blob.size) }), job === 'light' && less >= 1 ? ` (${less}% 줄어듦)` : '', make('br'), width === item.width && height === item.height ? `${width}×${height}` : `${item.width}×${item.height} → ${width}×${height}`);
  const note = [
    [over, '이보다 더 줄일 수 없어요. 규격이나 용량을 바꿔 주세요'], [item.out.still, '움직이는 그림은 첫 장면만 남아요'], [item.out.blurry, '얼굴이 작게 찍혀 흐려요. 가까이서 다시 찍는 편이 좋아요'],
    [item.out.type === 'png' && !kept && blob.size > item.file.size * 1.3 && item.kind !== 'png', '사진을 PNG로 바꾸면 커져요. 작게 하려면 JPG를 고르세요'], [item.out.clear, '비치는 곳은 그대로예요'], [item.out.filled, '비치던 곳은 흰색이 돼요. 그대로 두려면 PNG나 WebP를 고르세요'], [kept, '이미 충분히 작아서 화질을 그대로 두었어요'], [item.out.fitted, '용량을 맞추려고 크기도 줄였어요'], [item.shrunk, '아주 큰 사진이라 줄여서 열었어요'],
  ].find(([when]) => when);
  if (note) p.append(make('br'), over || item.out.blurry ? make('em', { textContent: note[1] }) : note[1]);
  return p;
}
/** 증명사진은 잘린 모습을 작게 */
function cutThumb({ view, spot }) {
  const { width, height } = idSizeOf(set);
  const k = THUMB / Math.max(width, height);
  return redraw(view, width * k, height * k, { part: frame(view.width, view.height, width / height, spot), white: true }).toDataURL('image/jpeg', 0.8);
}
function drawList(problem = '') {
  const done = items.filter((i) => i.out);
  const waiting = items.some((i) => i.state === 'wait');
  const called = new Map(outNames(done).map((name, i) => [done[i], name])); // 저장될 이름
  const gone = done.some((i) => i.info === 'gone');
  $('infoSay').hidden = !gone && !done.some((i) => i.info === 'left');
  $('infoSay').textContent = gone ? '사진 속 찍은 날·장소 정보는 지웠어요.' : '찍은 날과 장소 정보를 남겨 두었어요.';
  $('list').replaceChildren(...items.map((item, i) => {
    const thumb = make('div', { className: `sk-thumb${item.out?.clear ? ' is-clear' : ''}` });
    thumb.style.setProperty('--picture', `url(${job === 'id' ? cutThumb(item) : item.thumb})`);
    const look = make('button', { type: 'button', textContent: '화질 보기', hidden: item.state === 'bad', disabled: !item.out, onclick: () => compare(item) });
    const out = make('button', { type: 'button', textContent: '빼기', onclick: () => remove(item) });
    out.setAttribute('aria-label', `${item.name} 빼기`);
    return make('li', { className: job === 'id' && items.length > 1 && i === now ? 'is-now' : '' }, thumb, make('b', { textContent: called.get(item) ?? item.name, title: item.name }), gotText(item, problem), make('span', { className: 'sk-do' }, look, out));
  }));
  const [from, to] = [done.reduce((n, i) => n + i.file.size, 0), done.reduce((n, i) => n + i.out.blob.size, 0)];
  $('sum').textContent = problem || (waiting ? `바꾸는 중 ${done.length}/${items.length}` : !done.length ? '바꾼 사진이 없어요' : job === 'light' && cut(from, to) >= 1 ? `${items.length > 1 ? `${done.length}장 모두 ` : ''}${fileSize(from)} → ${fileSize(to)} (${cut(from, to)}% 줄어듦)` : `${done.length}장을 바꿨어요. ${fileSize(to)}`);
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
  root.scrollIntoView({ block: 'start' });
}

/* ---------- 증명사진 자리 맞추기 ---------- */
// 여권 사진의 머리 길이(정수리~턱)는 4.5cm 가운데 3.2~3.6cm. 가운데 값 3.4cm 를 위에서 0.45cm 띄움
const [CROWN, CHIN] = [0.1, 0.1 + 3.4 / 4.5];
const FACE_SHARE = 0.7; // 얼굴 찾기가 주는 네모(이마~턱)가 머리 길이의 몇인지
const MOST_ZOOM = 40;
const zoomOf = (slide) => MOST_ZOOM ** (Number(slide) / 100); // 막대 0~100 → 1~40배. 어디서 밀어도 같은 느낌으로 커짐
const slideOf = (zoom) => (Math.log(zoom) / Math.log(MOST_ZOOM)) * 100;
/** 머리 끝과 턱 끝 자리. 저장한 사진에는 안 들어감 */
function drawGuide(ctx, { width, height }) {
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.font = '600 17px sans-serif';
  for (const [at, text] of [[CROWN, '머리 끝'], [CHIN, '턱 끝']]) {
    const y = Math.round(at * height);
    ctx.strokeStyle = '#fff'; ctx.lineDashOffset = 7; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    ctx.strokeStyle = '#1746b8'; ctx.lineDashOffset = 0; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeText(text, 6, y - 7);
    ctx.fillStyle = '#1746b8'; ctx.fillText(text, 6, y - 7);
    ctx.setLineDash([8, 6]); ctx.lineWidth = 2;
  }
  ctx.setLineDash([]);
}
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
  drawGuide(ctx, canvas);
  $('zoom').value = slideOf(item.spot.zoom ?? 1);
  const poor = p.w * (item.width / item.view.width) < width * 0.8; // 잘라 낼 곳에 실제로 있는 픽셀이 모자람
  $('faceSay').classList.toggle('sk-left', poor);
  $('faceSay').textContent = poor ? '얼굴이 작게 찍혀 흐려요. 가까이서 다시 찍는 편이 좋아요.' : item.spot.found ? '얼굴을 가운데로 맞췄어요. 끌어서 옮길 수 있어요.' : '사진을 끌어 얼굴을 가운데로 맞추세요.';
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
/** 얼굴 둘레만 크게 떠서 한 번 더 찾음. 멀리 찍힌 얼굴은 처음 네모가 들쭉날쭉함 */
async function closely(view, face) {
  const side = Math.max(face.w, face.h) * 2.4;
  const part = { x: face.x + face.w / 2 - side / 2, y: face.y + face.h / 2 - side / 2, w: side, h: side };
  const near = redraw(view, 640, 640, { part, white: true });
  const [found] = (await findFaces(near)).sort((a, b) => b.w * b.h - a.w * a.h);
  const scale = side / 640;
  return found ? { x: part.x + found.x * scale, y: part.y + found.y * scale, w: found.w * scale, h: found.h * scale } : face;
}
/** 얼굴을 찾아 가운데로. 못 찾으면 손으로 맞추면 되므로 조용히 넘어감 */
async function centerFaces(list) {
  const { width, height } = idSizeOf(set);
  await busy('얼굴 찾을 준비를 하는 중 (처음 한 번)', async () => {
    await faceFinder((p) => progress(p));
    for (const item of list) {
      const [first] = (await findFaces(item.view)).sort((a, b) => b.w * b.h - a.w * a.h);
      if (!first) continue;
      const face = await closely(item.view, first);
      const full = frame(item.view.width, item.view.height, width / height, {});
      item.spot = { zoom: Math.min(MOST_ZOOM, Math.max(1, (full.h * (CHIN - CROWN) * FACE_SHARE) / face.h)), found: true };
      const cut = frame(item.view.width, item.view.height, width / height, item.spot);
      aim(item.spot, item.view, cut, face.x + face.w / 2, face.y + face.h - (CHIN - 0.5) * cut.h); // 턱이 점선에 오게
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
  $('zoom').addEventListener('input', () => move(0, 0, zoomOf($('zoom').value)));
  const turn = (by) => { now += by; drawFace(); drawList(); };
  $('prev').addEventListener('click', () => turn(-1));
  $('next').addEventListener('click', () => turn(1));
}

/* ---------- 견주기 ---------- */
const comparing = comparer({ box: $('pair'), canvas: $('pairView'), slide: $('slide'), changed: (closer) => {
  $('closer').textContent = closer ? '전체 보기' : '크게 보기';
  $('pairTip').textContent = closer ? '사진을 끌면 다른 곳을 볼 수 있어요.' : '크게 볼 곳을 누르세요.';
  $('pair').classList.toggle('is-closer', closer);
} });
async function compare(item) {
  const [photo, after] = await Promise.all([openPhoto(item.file), createImageBitmap(item.out.blob).catch(() => null)]);
  const { width, height } = after ?? photo.canvas;
  const part = job === 'id' ? frame(photo.canvas.width, photo.canvas.height, width / height, item.spot) : null;
  $('pairSay').textContent = `왼쪽은 원래 사진(${fileSize(item.file.size)}), 오른쪽은 바꾼 사진(${fileSize(item.out.blob.size)})`;
  $('compare').showModal();
  comparing.show(redraw(photo.canvas, width, height, { part }), after ?? photo.canvas, { clear: photo.seeThrough });
}

/* ---------- 저장 ---------- */
const outNames = (done) => names(done.map((i) => (i.out.kept ? { name: i.name, type: i.kind } : { name: i.name, type: i.out.type })));
async function save() {
  const done = items.filter((i) => i.out);
  const called = outNames(done);
  const files = done.map((i, n) => ({ name: called[n], blob: i.out.blob, note: `${i.out.width}×${i.out.height}, ${fileSize(i.out.blob.size)}${i.out.blurry ? '. 작게 찍혀 흐려요' : ''}` }));
  if (files.length === 1) { showResult(files, { save: true }); return; }
  const packed = await busy('묶는 중', () => pack(`사진_${files.length}장`, files));
  if (packed) showResult(packed, { save: !touch }); // 휴대폰은 사진첩으로 보낼지 하나씩 받을지 고르게
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
setupFace();
$('jobPick').append(...Object.entries(JOBS).map(([value, { name }]) => make('option', { value, textContent: name })));
$('jobPick').addEventListener('change', () => switchJob($('jobPick').value));
if (touch) document.querySelector('.sk-paste').textContent = '여러 장을 한꺼번에 골라도 돼요.';
for (const b of document.querySelectorAll('[data-job]')) b.addEventListener('click', () => { setJob(b.dataset.job); $('file').click(); });
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('more').addEventListener('click', () => $('file').click());
$('home').addEventListener('click', home);
$('save').addEventListener('click', save);
$('closer').addEventListener('click', comparing.toggle);
$('pairClose').addEventListener('click', () => $('compare').close());
$('compare').addEventListener('close', comparing.clear);
$('compare').addEventListener('wheel', (e) => e.preventDefault(), { passive: false }); // 뒤에 있는 글이 내려가지 않게

const ready = () => { if ($('start').hidden) return; setJob('light'); };
addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length && !root.querySelector('dialog[open]')) { e.preventDefault(); ready(); take(files); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); if (!root.querySelector('dialog[open]')) { ready(); take(e.dataTransfer.files); } });
addEventListener('beforeunload', (e) => { if (unsaved && items.length) e.preventDefault(); });
root.classList.add('is-ready');
