// 화면 묶기: 사진 고르기 → (한 부분 고르기) → 조각마다 다듬기 → 견주어 보고 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { safeName } from '../../pdf/js/output.js';
import { busy, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { comparer } from '../../photo/js/compare.js';
import { canvasOf, openPhoto, redraw } from '../../shrink/js/open.js';
import { cutter } from './cut.js';
import { ready, refine } from './engine.js';
import { leftSay, planOf, startTimes, TIMES } from './tiles.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const TYPES = { jpg: 'image/jpeg', png: 'image/png' };
const SIZES = { 1: '원래 크기 그대로', 2: '2배로', 4: '4배로' };

let job = 'photo';
let photo = null; // { name, whole, canvas, seeThrough, noted }: whole 은 넣은 사진, canvas 는 그 가운데 다듬을 부분
let made = null; // { key, canvas }: 모델이 만든 4배짜리. 크기·세기만 바꾸면 다시 안 만듦
let shown = null; // { plain, better, out }: 만들 크기의 그냥 키운 것, 다듬은 것, 둘을 세기만큼 섞은 것
let plan = null;
let engine = 'cpu';
let care = false; // 오래 걸려도 덜 줄여서
let took = 0; // 다듬는 데 걸린 시간 (ms)
let round = 0; // 설정이 바뀔 때마다 하나씩. 앞서 하던 일은 그만둠
let unsaved = false;
const touch = matchMedia('(pointer:coarse)').matches;

const comparing = comparer({ box: $('pair'), canvas: $('pairView'), slide: $('slide'), changed: (closer) => {
  $('closer').textContent = closer ? '전체 보기' : '크게 보기';
  $('pairTip').textContent = closer ? '사진을 끌면 다른 곳을 볼 수 있어요.' : '크게 볼 곳을 누르세요.';
  $('pair').classList.toggle('is-closer', closer);
} });

/* ---------- 사진 넣기 ---------- */
async function take(file) {
  if (!file) return;
  let problem = '';
  const got = await busy('사진을 여는 중', () => openPhoto(file).catch((e) => { problem = e.message; }));
  if (!got) { toast(problem, false, 7000); return; }
  photo = { name: (file.name || '사진.png').normalize('NFC'), whole: got.canvas, canvas: got.canvas, seeThrough: got.seeThrough };
  $('kind').value = job === 'drawing' ? 'drawing' : 'photo';
  $('type').value = got.seeThrough ? 'png' : 'jpg';
  $('strong').value = 100;
  if (job === 'part') { const part = await choosePart(); if (part) usePart(part); }
  begin();
}
const choosePart = cutter({ dialog: $('cut'), canvas: $('cutView'), say: $('cutSay'), go: $('cutGo'), all: $('cutAll') }, () => photo.whole);
function usePart(part) { photo.canvas = part.w >= photo.whole.width && part.h >= photo.whole.height ? photo.whole : redraw(photo.whole, part.w, part.h, { part }); }
function begin() {
  const { width, height } = photo.canvas;
  made = null;
  care = false;
  unsaved = true;
  $('times').value = startTimes(width, height);
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  root.classList.add('has-pages');
  root.scrollIntoView({ block: 'start' });
  shown = null;
  run();
}

/* ---------- 다듬기 ---------- */
const nameSizes = () => { for (const o of $('times').options) { const { to } = planOf(photo.canvas.width, photo.canvas.height, Number(o.value), engine); o.textContent = `${SIZES[o.value]} (${to.width}×${to.height})`; } };
const say = (text, share = null) => { $('sum').textContent = text; $('share').hidden = share === null; if (share !== null) $('share').value = share; $('save').disabled = share !== null || !made; };
/** 비치는 곳은 흰 바탕에 놓고 다듬은 뒤, 저장할 때 도로 비치게 함 */
const inputOf = ({ width, height }) => redraw(photo.canvas, width, height, { white: true }).getContext('2d').getImageData(0, 0, width, height);

async function run() {
  round += 1;
  const mine = round;
  const still = () => mine === round;
  const kind = $('kind').value;
  made = made?.kind === kind ? made : null;
  nameSizes();
  $('note').textContent = '';
  $('care').hidden = true;
  say('준비하는 중', 0);
  layout();
  try {
    engine = await ready(kind, (p) => { if (still()) say(`처음 한 번, 부품을 받는 중 ${Math.round(p * 100)}%`, p); });
    if (!still()) return;
    nameSizes();
    layout();
    const key = [kind, plan.from.width, plan.from.height].join();
    if (made?.key !== key) {
      const canvas = redraw(photo.canvas, plan.from.width * TIMES, plan.from.height * TIMES, { white: true });
      const ctx = canvas.getContext('2d');
      const began = performance.now();
      let last = 0;
      say('다듬는 중', 0);
      await refine(kind, inputOf(plan.from), { still, done: ({ image, x, y, share }) => {
        ctx.putImageData(new ImageData(image.data, image.width, image.height), x, y);
        const now = performance.now();
        say(`다듬는 중 ${Math.round(share * 100)}%. ${leftSay(((now - began) / 1000 / share) * (1 - share))}`, share);
        if (now - last < 700) return;
        last = now;
        made = { key: '', kind, canvas };
        layout();
      } });
      if (!still()) return;
      took = performance.now() - began;
      made = { key, kind, canvas };
    }
    layout();
    finished();
  } catch (e) {
    if (!still()) return;
    if (e.again) { made = null; run(); return; }
    console.warn(e);
    made = null;
    say('다듬지 못했어요. 인터넷을 확인하고 크기를 다시 골라 주세요');
  }
}
function finished() {
  const { width, height } = plan.to;
  say(`다 됐어요. ${photo.canvas.width}×${photo.canvas.height} → ${width}×${height}`);
  const more = plan.slower > 1.05;
  $('care').hidden = !more;
  $('care').textContent = `더 꼼꼼히 다듬기 (${leftSay((took / 1000) * plan.slower).replace(' 남음', '')})`;
  $('note').textContent = more ? '빨리 보여 드리려고 줄여서 다듬었어요. 무뎌 보이면 꼼꼼히 다듬어 보세요.' : plan.shrunk ? '이미 큰 사진이라 줄여서 다듬었어요. 원래 또렷했다면 오히려 무뎌질 수 있으니 견주어 보세요.' : plan.capped ? '한 장이 너무 커져서 고른 크기보다 조금 작게 만들었어요.' : '';
}
/** 만들 크기에 맞춰 앞뒤 그림을 준비 */
function layout() {
  plan = planOf(photo.canvas.width, photo.canvas.height, Number($('times').value), engine, care);
  const { width, height } = plan.to;
  const same = shown && shown.of === photo.canvas && shown.plain.width === width && shown.plain.height === height;
  shown = { of: photo.canvas, plain: same ? shown.plain : redraw(photo.canvas, width, height), better: made ? redraw(made.canvas, width, height) : null };
  blend();
  comparing.show(shown.plain, shown.out, { keep: same, clear: photo.seeThrough });
}
function blend() {
  const { plain, better } = shown;
  $('strongSay').textContent = `${$('strong').value}%`;
  if (!better) { shown.out = plain; return; }
  const out = canvasOf(plain.width, plain.height);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(plain, 0, 0);
  ctx.globalAlpha = Number($('strong').value) / 100;
  ctx.drawImage(better, 0, 0);
  if (photo.seeThrough && $('type').value === 'png') seeThrough(ctx, plain);
  shown.out = out;
}
/** 흰 바탕에 놓았던 것을 도로 비치게. 가장자리에 밴 흰색도 뺌 */
function seeThrough(ctx, plain) {
  const { width, height } = plain;
  const picture = ctx.getImageData(0, 0, width, height);
  const from = plain.getContext('2d').getImageData(0, 0, width, height).data;
  const { data } = picture;
  for (let i = 3; i < data.length; i += 4) {
    const a = from[i] / 255;
    data[i] = from[i];
    if (a > 0 && a < 1) for (let c = i - 3; c < i; c += 1) data[c] = (data[c] - 255 * (1 - a)) / a;
  }
  ctx.putImageData(picture, 0, 0);
}

/* ---------- 저장 ---------- */
async function save() {
  const type = $('type').value;
  const blob = await busy('사진 파일을 만드는 중', () => new Promise((ok) => { shown.out.toBlob(ok, TYPES[type], 0.93); }));
  if (!blob) { toast('사진이 너무 커서 저장하지 못했어요. 크기를 줄여 주세요'); return; }
  showResult([{ name: `${safeName(photo.name)}_또렷하게.${type}`, blob, note: `${shown.out.width}×${shown.out.height}, ${fileSize(blob.size)}` }], { save: true });
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
for (const [value, textContent] of Object.entries(SIZES)) $('times').append(Object.assign(document.createElement('option'), { value, textContent }));
if (touch) document.querySelector('.up-paste').remove();
for (const b of document.querySelectorAll('[data-job]')) b.addEventListener('click', () => { job = b.dataset.job; $('file').click(); });
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; take(file); });
$('other').addEventListener('click', () => $('file').click());
for (const id of ['times', 'kind']) $(id).addEventListener('change', run);
const reblend = () => { blend(); comparing.show(shown.plain, shown.out, { keep: true, clear: photo.seeThrough }); };
$('strong').addEventListener('input', reblend);
$('type').addEventListener('change', reblend);
$('part').addEventListener('click', async () => { const part = await choosePart(); if (part) { usePart(part); begin(); } });
$('care').addEventListener('click', () => { care = true; run(); });
$('closer').addEventListener('click', comparing.toggle);
$('save').addEventListener('click', save);
new ResizeObserver(() => comparing.draw()).observe($('pair'));

const free = () => !root.querySelector('dialog[open]');
addEventListener('paste', (e) => { const [file] = e.clipboardData?.files ?? []; if (file && free()) { e.preventDefault(); take(file); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); if (free()) take(e.dataTransfer.files[0]); });
addEventListener('beforeunload', (e) => { if (unsaved && photo) e.preventDefault(); });
root.classList.add('is-ready');
