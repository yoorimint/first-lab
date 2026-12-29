// 화면 묶기: 만들 것 고르기 → 글 적기·모양·색·사진 → 그림으로 저장
import { safeName } from '../../pdf/js/output.js';
import { pack } from '../../pdf/js/pack.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawPage, forgetWidths, LOOKS, readyFaces } from './draw.js';
import { cutPerson, isReady, WEIGHT } from './people.js';
import { carry, isCrowded, plain, spread, toggleStrong, toPages } from './text.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const canvasOf = (width, height) => make('canvas', { width, height });

/** 그림 크기와 처음 보여 줄 예시 글 */
const KINDS = {
  feed: { name: '인스타 세로 (1080×1350)', tag: '카드', size: [1080, 1350], look: 'bold', text: '겨울 [난방비]\n이렇게 줄였습니다\n\n보일러는 [끄지 말고]\n잠깐 나갈 때는 외출 모드로 둡니다.\n다시 데우는 데 가스가 더 듭니다.\n\n창문에는 [뽁뽁이]\n유리에 물을 뿌리고 붙이면 됩니다.\n\n도움이 됐다면\n[저장]해 두세요' },
  video: { name: '유튜브 썸네일 (1920×1080)', tag: '썸네일', size: [1920, 1080], look: 'edge', text: '자취 3년차가 [절대]\n안 사는 것 5가지' },
  square: { name: '정사각형 (1080×1080)', tag: '정사각형', size: [1080, 1080], look: 'marker', text: '처음 가는 [제주 동쪽]\n하루에 다 도는 길' },
  tall: { name: '쇼츠·스토리 (1080×1920)', tag: '쇼츠', size: [1080, 1920], look: 'band', text: '3분이면 되는\n[계란 볶음밥]\n불 세기만 지키면 됩니다' },
};
const FIRST = { x: 0.5, y: 0.3, zoom: 1 }; // 얼굴은 대개 위쪽에 있음
const LONGEST = 2000; // 사진은 이만큼으로 줄여 둠
const MOST_PAGES = 30;
const store = shelf('fl-cards', 'work');
const HABIT = 'fl-cards'; // 다음에 와도 그대로 둘 이름표

/** 만드는 것. photos[장 번호] = { image, blob, person, cut, view } (여러 장이 한 사진을 같이 쓰기도 함) */
let work = null;
let pages = [];
let at = 0; // 보고 있는 장
let example = false; // 아직 예시 글인지
let picked = false; // 예시 글 칸을 이미 눌러 봤는지

/* ---------- 그리기 ---------- */
const sizeOf = () => KINDS[work.kind].size;
function pageOf(i) {
  const photo = work.photos[i];
  const own = pages[i] ?? { title: '', body: '' };
  return photo ? { ...own, view: photo.view, [photo.cut ? 'person' : 'photo']: photo.cut ? photo.person : photo.image } : own;
}
function paint(canvas, i, style = work) {
  const page = pageOf(i);
  drawPage(canvas, page, style, { index: i });
  return page.room;
}
/** 높이를 정해 작게 그린 그림 */
function small(i, height, style) {
  const [w, h] = sizeOf();
  const canvas = canvasOf(Math.round((w * height) / h), height);
  paint(canvas, i, style);
  return canvas;
}

let room = null; // 사진을 끌어 옮길 수 있는 폭
let later = 0;
/** 지금 장은 바로, 작은 그림들은 손을 멈추면 */
function render() {
  const view = $('view');
  const [w, h] = sizeOf();
  if (view.width !== w || view.height !== h) [view.width, view.height] = [w, h];
  room = paint(view, at);
  clearTimeout(later);
  later = setTimeout(() => { showStrip(); showLooks(); remember(); }, 180);
}

/** 단추 묶음을 새로 채움. Tab 한 번에 묶음을 지나가고 안에서는 화살표로 고름. 쓰던 자리는 그대로 */
function fill(box, buttons) {
  const inside = box.contains(document.activeElement);
  const { scrollLeft } = box;
  box.replaceChildren(...buttons);
  const on = Math.max(0, buttons.findIndex((b) => b.ariaPressed === 'true'));
  buttons.forEach((b, i) => { b.tabIndex = i === on ? 0 : -1; });
  box.scrollLeft = scrollLeft;
  if (inside) buttons[on]?.focus({ preventScroll: true });
}
function arrows(e) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const list = [...e.currentTarget.children];
  if (!step || !list.length) return;
  e.preventDefault();
  const next = list[(list.indexOf(document.activeElement) + step + list.length) % list.length];
  next.focus();
  next.click();
}

function showStrip() {
  $('strip').hidden = pages.length < 2;
  if (pages.length < 2) return;
  fill($('strip'), pages.map((page, i) => {
    const button = make('button', { type: 'button', ariaPressed: String(i === at), onclick: () => go(i) }, small(i, 184), make('span', { textContent: i + 1 }));
    button.setAttribute('aria-label', `${i + 1}장: ${plain(page.title)}`);
    return button;
  }));
}
function showLooks() {
  fill($('looks'), Object.entries(LOOKS).map(([look, { name }]) => make('button', { type: 'button', ariaPressed: String(look === work.look), onclick: () => change({ look, color: 0 }) }, small(at, 170, { ...work, look, color: look === work.look ? work.color : 0, mark: '' }), name)));
}
function showColors() {
  fill($('colors'), LOOKS[work.look].colors.map((c, i) => {
    const button = make('button', { type: 'button', textContent: '가', ariaPressed: String(i === work.color), onclick: () => change({ color: i }) });
    Object.assign(button.style, { background: c.paper ?? c.band ?? c.back, color: c.ink, borderColor: c.back });
    button.setAttribute('aria-label', `색 ${i + 1}`);
    return button;
  }));
}

/** 설정 하나를 바꿈 */
async function change(more) {
  Object.assign(work, more);
  showColors();
  $('placeBox').hidden = !LOOKS[work.look].over;
  render();
  if (more.look) await fonts();
}
/** 글꼴이 오면 다시 그림. 글에 있는 글자만 받음 */
async function fonts() {
  await Promise.all(Object.keys(LOOKS).map((look) => readyFaces(look, `${work.text}${work.mark}0123456789`)));
  forgetWidths();
  if (work) render();
}

/* ---------- 글 ---------- */
let asking = 0;
function setText(text) {
  const before = pages;
  work.text = text;
  pages = toPages(text).slice(0, MOST_PAGES);
  work.photos = carry(work.photos, before, pages);
  at = Math.min(at, Math.max(0, pages.length - 1));
  $('spread').hidden = !isCrowded(pages);
  render();
  showPhoto();
  clearTimeout(asking);
  asking = setTimeout(fonts, 500); // 새로 적은 글자의 글꼴
}
/** 글 칸의 커서가 있는 장을 보여 줌 */
function followCursor() {
  const seen = toPages($('text').value.slice(0, $('text').selectionStart)).length - 1;
  const next = Math.max(0, Math.min(pages.length - 1, /\n\s*\n\s*$/.test($('text').value.slice(0, $('text').selectionStart)) ? seen + 1 : seen));
  if (next !== at) go(next);
}
function go(i) {
  at = i;
  render();
  showPhoto();
  [...$('strip').children].forEach((el, k) => el.setAttribute('aria-pressed', String(k === at)));
}

/* ---------- 사진 ---------- */
async function openImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(/hei[cf]/i.test(file.type + file.name) ? '아이폰 전용 형식(HEIC) 사진이라 이 브라우저에서 못 열어요. 화면을 캡처해서 넣어 주세요' : '사진 파일(JPG, PNG)이 아니거나 깨졌어요'); });
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const image = canvasOf(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  image.getContext('2d').drawImage(bitmap, 0, 0, image.width, image.height);
  bitmap.close();
  return image;
}
const toBlob = (canvas, type, quality) => new Promise((ok, no) => { canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림이 너무 커서 이 기기에서 못 만들었어요'))), type, quality); });

/** 여러 장을 고르면 보고 있는 장부터 차례로 */
async function addPhotos(files) {
  const got = await busy('사진을 여는 중', async () => {
    const list = [];
    for (const file of files) { const image = await openImage(file); list.push({ image, blob: await toBlob(image, 'image/webp', 0.9), person: null, cut: false, view: { ...FIRST } }); }
    return list;
  });
  if (!got) return;
  const space = Math.max(1, pages.length - at);
  got.slice(0, space).forEach((photo, i) => { work.photos[at + i] = photo; });
  if (got.length === 1 && pages.length > 1) toast(`${at + 1}번째 장에 넣었어요. 다 같은 사진이면 '모든 장에 넣기'를 누르세요`, false, 6000);
  if (got.length > space) toast(`장이 모자라 사진 ${space}장만 넣었어요. 글을 더 적으면 장이 늘어요`, false, 6000);
  render();
  showPhoto();
}
function showPhoto() {
  const photo = work.photos[at];
  for (const id of ['cut', 'drop', 'zoomBox', 'photoTip']) $(id).hidden = !photo;
  $('spreadPhoto').hidden = !photo || pages.length < 2 || pages.every((_, i) => work.photos[i] === photo);
  $('pickPhoto').textContent = photo ? '다른 사진으로' : pages.length > 1 ? `${at + 1}번째 장에 사진 넣기` : '사진 넣기';
  $('view').classList.toggle('can-move', Boolean(photo));
  if (!photo) return;
  $('cut').textContent = photo.cut ? '배경 되살리기' : '사람만 오리기';
  $('zoom').min = photo.cut ? 0.5 : 1; // 사진은 자리를 늘 꽉 채움
  $('zoom').value = photo.view.zoom;
}
async function toggleCut() {
  const photo = work.photos[at];
  if (!photo.cut && !photo.person) {
    const first = !(await isReady());
    photo.person = await busy('사람을 찾는 중', () => cutPerson(photo.image, (r) => progress(r, r < 1 && first ? `오리는 프로그램을 받는 중 ${Math.round((r * WEIGHT) / 1e6)}/${Math.round(WEIGHT / 1e6)}MB\n다음부터는 안 받아요` : '사람을 찾는 중')));
    if (photo.person === undefined) return; // 까닭은 이미 알림
    if (!photo.person) { toast('사람을 찾지 못했어요. 사람이 크게 나온 사진으로 해 보세요', false, 6000); return; }
  }
  photo.cut = !photo.cut;
  photo.view = photo.cut ? { x: 0.5, y: 0.5, zoom: 1 } : { ...FIRST };
  render();
  showPhoto();
}

/** 그림 위에서 끌어 사진 옮기기 */
function drag(e) {
  const photo = work.photos[at];
  if (!photo || !room) return;
  e.preventDefault();
  const view = $('view');
  view.setPointerCapture(e.pointerId);
  const scale = view.width / view.getBoundingClientRect().width;
  const from = { x: e.clientX, y: e.clientY, view: { ...photo.view }, room };
  const range = photo.cut ? [-0.5, 1.5] : [0, 1];
  view.onpointermove = (now) => {
    for (const [axis, moved] of [['x', now.clientX - from.x], ['y', now.clientY - from.y]]) {
      if (Math.abs(from.room[axis]) > 1) photo.view[axis] = Math.min(range[1], Math.max(range[0], from.view[axis] + (moved * scale) / from.room[axis]));
    }
    render();
  };
  view.onpointerup = view.onpointercancel = () => { view.onpointermove = null; };
}

/* ---------- 이어 하기 ---------- */
let waiting = 0;
/** 예시를 구경만 한 것은 남기지 않음 (지난번 것을 덮어씀) */
function keep() {
  clearTimeout(waiting);
  waiting = 0;
  if (!work || (example && !work.photos.some(Boolean)) || (!work.text.trim() && !work.photos.some(Boolean))) return;
  const own = [...new Set(work.photos.filter(Boolean))]; // 같은 사진은 한 번만
  const photos = own.map(({ blob, cut, view }) => ({ blob, cut, view: { ...view } }));
  return store.put({ work: { ...work, photos, uses: Array.from(work.photos, (p) => own.indexOf(p)), day: Date.now() } });
}
function remember() {
  clearTimeout(waiting);
  waiting = setTimeout(keep, 700);
}
async function showLast() {
  const kept = await store.get('work');
  $('last').hidden = $('lastNote').hidden = !kept;
  if (kept) $('lastName').textContent = `${plain(toPages(kept.text)[0]?.title ?? '').slice(0, 14) || '글 없음'} · ${dayOf(kept.day)}`;
}
async function goOn() {
  const kept = await busy('여는 중', async () => {
    const { photos, uses, day, ...rest } = await store.get('work');
    const own = await Promise.all(photos.map(async (p) => { const image = await openImage(p.blob); return { ...p, image, person: p.cut ? await cutPerson(image).catch(() => null) : null }; }));
    own.forEach((p) => { p.cut = Boolean(p.person); });
    return { ...rest, photos: uses.map((n) => own[n]) };
  });
  if (kept) open(kept);
}

/* ---------- 열기와 저장 ---------- */
function open(next, { fresh = false } = {}) {
  [work, pages, at, example, picked] = [next, [], 0, fresh, false];
  const { photos } = work;
  $('text').value = work.text;
  $('mark').value = work.mark;
  $('size').value = work.size;
  $('place').value = work.place;
  $('kind').value = work.kind;
  $('count').checked = Boolean(work.count);
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  setText(work.text);
  work.photos = photos;
  change({});
  showPhoto();
  root.scrollIntoView({ block: 'start' });
  if (matchMedia('(pointer: fine)').matches) $('text').focus({ preventScroll: true }); // 휴대폰은 자판이 그림을 가려서 두지 않음
}
function start(kind) {
  let mark = '';
  try { mark = localStorage.getItem(HABIT) ?? ''; } catch { /* 저장을 막아 둔 브라우저 */ }
  open({ kind, look: KINDS[kind].look, color: 0, mark, size: 1, place: 'bottom', count: false, text: KINDS[kind].text, photos: [] }, { fresh: true });
}

let warned = false; // 예시 글 그대로 저장하려는지 한 번 물었음
const HEAVY = 4e6; // 사진이 크게 들어가 이보다 무거우면 JPG 로
async function save() {
  if (!pages.length) { toast('글을 적어 주세요'); $('text').focus(); return; }
  if (example && !warned) { warned = true; toast('아직 예시 글이에요. 내 글을 적어 주세요. 그대로 받으려면 저장하기를 한 번 더 누르세요', false, 7000); $('text').focus(); return; }
  const files = await busy('그림을 만드는 중', async () => {
    await fonts();
    const [w, h] = sizeOf();
    const title = `${safeName(plain(pages[0].title)).slice(0, 30)}_${KINDS[work.kind].tag}`;
    const made = [];
    for (let i = 0; i < pages.length; i += 1) {
      const canvas = canvasOf(w, h);
      paint(canvas, i);
      let blob = await toBlob(canvas, 'image/png');
      if (blob.size > HEAVY) blob = await toBlob(canvas, 'image/jpeg', 0.92);
      const end = blob.type === 'image/png' ? 'png' : 'jpg';
      made.push({ name: pages.length > 1 ? `${String(i + 1).padStart(2, '0')}.${end}` : `${title}.${end}`, blob });
      progress((i + 1) / pages.length, `그림을 만드는 중 ${i + 1}/${pages.length}`);
    }
    if (made.length === 1) made[0].note = "다른 크기도 필요하면 '그림 크기'만 바꿔 다시 저장하세요";
    return made.length > 1 ? pack(title, made) : made;
  });
  if (files) showResult(files, { save: true });
}

/* ---------- 잇기 ---------- */
let undo = () => {};
setupUi({ undo: () => undo() });
$('kind').replaceChildren(...Object.entries(KINDS).map(([value, { name }]) => make('option', { value, textContent: name })));
for (const button of root.querySelectorAll('[data-kind]')) button.addEventListener('click', () => start(button.dataset.kind));
$('last').addEventListener('click', goOn);
$('home').addEventListener('click', async () => { if (waiting) await keep(); $('start').hidden = false; for (const id of ['work', 'bar']) $(id).hidden = true; showLast(); root.scrollIntoView({ block: 'start' }); });
/** 예시 글은 통째로 골라 둠: 바로 적으면 바뀜. 두 번째 누를 때부터는 누른 자리에서 고침 */
for (const type of ['focus', 'click']) $('text').addEventListener(type, () => { if (example && !(type === 'click' && picked)) setTimeout(() => { if (example) $('text').select(); }); picked = type === 'click'; });
$('text').addEventListener('input', () => { example = false; setText($('text').value); followCursor(); });
for (const type of ['click', 'keyup']) $('text').addEventListener(type, () => { if (!example) followCursor(); });
$('strong').addEventListener('click', () => {
  const box = $('text');
  const next = toggleStrong(box.value, box.selectionStart, box.selectionEnd);
  if (!next) { toast('강조할 말을 글 칸에서 먼저 골라 주세요'); return; }
  example = false;
  box.value = next.text;
  box.focus();
  box.setSelectionRange(next.from, next.to);
  setText(next.text);
});
$('clear').addEventListener('click', () => {
  const { text } = work;
  example = false;
  $('text').value = '';
  setText('');
  $('text').focus();
  undo = () => { $('text').value = text; setText(text); };
  toast('글을 비웠어요', true);
});
$('spread').addEventListener('click', () => { const text = spread(work.text); $('text').value = text; setText(text); go(0); toast(`${pages.length}장으로 나눴어요. 큰 글과 끊은 자리를 봐 주세요`, false, 6000); });
$('pickPhoto').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) addPhotos(files); });
$('cut').addEventListener('click', toggleCut);
$('drop').addEventListener('click', () => { delete work.photos[at]; render(); showPhoto(); });
$('spreadPhoto').addEventListener('click', () => { pages.forEach((_, i) => { work.photos[i] = work.photos[at]; }); render(); showPhoto(); });
$('zoom').addEventListener('input', () => { work.photos[at].view.zoom = Number($('zoom').value); render(); });
$('view').addEventListener('pointerdown', drag);
$('mark').addEventListener('input', () => { try { localStorage.setItem(HABIT, $('mark').value); } catch { /* 저장을 막아 둔 브라우저 */ } change({ mark: $('mark').value }); });
$('mark').addEventListener('change', fonts);
for (const id of ['place', 'kind']) $(id).addEventListener('change', () => change({ [id]: $(id).value }));
$('count').addEventListener('change', () => change({ count: $('count').checked }));
for (const id of ['strip', 'looks', 'colors']) $(id).addEventListener('keydown', arrows);
$('forget').addEventListener('click', async () => { await store.clear(); showLast(); toast('지난번 것을 지웠어요'); });
addEventListener('pagehide', () => { if (waiting) keep(); });
$('size').addEventListener('change', () => change({ size: Number($('size').value) }));
$('save').addEventListener('click', save);
for (const type of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    root.classList.toggle('is-over', type === 'dragover');
    if (type === 'drop' && work && !$('work').hidden && !root.querySelector('dialog[open]')) addPhotos([...e.dataTransfer.files]);
  });
}
showLast();
root.classList.add('is-ready');
