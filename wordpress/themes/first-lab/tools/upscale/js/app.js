// 화면 묶기: 사진 고르기 → (한 부분 고르기) → 조각마다 다듬기 → 견주어 보고 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { safeName } from '../../pdf/js/output.js';
import { busy, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { comparer } from '../../photo/js/compare.js';
import { canvasOf, openPhoto, redraw } from '../../shrink/js/open.js';
import { cutter } from './cut.js';
import { ready, refine } from './engine.js';
import { crisp, keepColor, loosenessOf, maskOf, paperSay, spread, wear } from './pixels.js';
import { leftSay, planOf, startTimes, TIMES } from './tiles.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const TYPES = { jpg: 'image/jpeg', png: 'image/png' };
const KINDS = { drawing: 'drawing', letters: 'letters' }; // 하려는 일 → 사진 종류 (나머지는 사진)
const SIZES = { 1: '원래 크기', 2: '2배로', 4: '4배로' };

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
let parts = 0; // 한 부분을 고른 횟수 (저장 이름이 안 겹치게)
let fresh = true; // 새 사진의 첫 결과인지
const touch = matchMedia('(pointer:coarse)').matches;

const comparing = comparer({ box: $('pair'), canvas: $('pairView'), slide: $('slide'), changed: (closer) => {
  $('closer').textContent = closer ? '전체 보기' : '크게 보기';
  $('pairTip').textContent = closer ? '끌면 다른 곳을 볼 수 있어요.' : '크게 볼 곳을 누르세요.';
  $('pair').classList.toggle('is-closer', closer);
} });

/* ---------- 사진 넣기 ---------- */
async function take(file) {
  if (!file) return;
  let problem = '';
  const got = await busy('사진을 여는 중', () => openPhoto(file).catch((e) => { problem = e.message; }));
  if (!got) { toast(problem, false, 7000); return; }
  const before = photo && shown ? [photo, made, shown] : null;
  photo = { name: (file.name || '사진.png').normalize('NFC'), whole: got.canvas, canvas: got.canvas, seeThrough: got.seeThrough };
  parts = 0;
  $('kind').value = KINDS[job] ?? 'photo';
  $('type').value = got.seeThrough ? 'png' : 'jpg';
  $('strong').value = 100;
  if (job === 'part') {
    const part = await choosePart();
    if (!part) { if (before) [photo, made, shown] = before; else photo = null; return; } // 창을 닫으면 넣기 전으로
    usePart(part);
  }
  begin();
}
const choosePart = cutter({ dialog: $('cut'), canvas: $('cutView'), say: $('cutSay'), go: $('cutGo'), all: $('cutAll'), square: $('cutSquare') }, () => photo.whole);
function usePart(part) { parts += 1; photo.part = part.w < photo.whole.width || part.h < photo.whole.height ? `_부분${parts}` : ''; photo.canvas = part.w >= photo.whole.width && part.h >= photo.whole.height ? photo.whole : redraw(photo.whole, part.w, part.h, { part }); }
function begin() {
  const { width, height } = photo.canvas;
  made = null;
  care = false;
  unsaved = fresh = true;
  $('times').value = startTimes(width, height);
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  root.classList.add('has-pages');
  root.scrollIntoView({ block: 'start' });
  shown = null;
  photo.loose = Math.max(1, loosenessOf(pixelsOf(photo.canvas)) / 1.5); // 퍼진 만큼 줄여서 다듬어야 또렷해짐 (12/30 방문자). 덜 줄여야 내용이 안 사라짐
  run();
}

/* ---------- 다듬기 ---------- */
const nameSizes = () => { for (const o of $('times').options) { const { to } = planOf(photo.canvas.width, photo.canvas.height, Number(o.value), engine); o.textContent = `${SIZES[o.value]} (${to.width}×${to.height})`; } };
const say = (text, share = null) => { $('sum').textContent = text; $('share').hidden = share === null; if (share !== null) $('share').value = share; $('save').disabled = share !== null || !made; };
const pixelsOf = (canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
/** 글자 사진은 모델을 안 씀. 모델은 한글 획을 다른 글자로 바꿔 그림 */
function sharpen() {
  plan = planOf(photo.canvas.width, photo.canvas.height, Number($('times').value), 'gpu');
  const canvas = redraw(photo.canvas, plan.to.width, plan.to.height, { white: !photo.seeThrough });
  const { data, width, height } = crisp(pixelsOf(canvas));
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

async function run() {
  round += 1;
  const mine = round;
  const still = () => mine === round;
  const kind = $('kind').value;
  made = made?.kind === kind ? made : null;
  nameSizes();
  $('note').textContent = '';
  $('care').hidden = true;
  $('right').textContent = '오른쪽은 아직 원래 사진';
  say('준비하는 중', 0);
  layout();
  try {
    if (kind === 'letters') {
      await new Promise((ok) => { setTimeout(ok, 30); }); // 화면을 먼저 그림
      if (!still()) return;
      made = { key: '', kind, canvas: sharpen() };
      layout();
      finished();
      return;
    }
    engine = await ready(kind, (p) => { if (still()) say(p < 0.99 ? `처음 한 번만 준비해요. ${Math.floor(p * 100)}%` : '거의 준비됐어요', p); });
    if (!still()) return;
    nameSizes();
    layout();
    const key = [kind, plan.from.width, plan.from.height].join();
    if (made?.key !== key) {
      const old = made?.canvas;
      made = null;
      if (old) { shown.better = null; drop(old); }
      const canvas = redraw(photo.canvas, plan.from.width * TIMES, plan.from.height * TIMES);
      const ctx = canvas.getContext('2d');
      const source = pixelsOf(redraw(photo.canvas, plan.from.width, plan.from.height));
      const steps = photo.seeThrough ? 2 : 1;
      let mask = null;
      const began = performance.now();
      let last = 0;
      say('다듬는 중. 남은 시간을 재고 있어요', 0);
      const tell = (share) => { const spent = (performance.now() - began) / 1000; say(`다듬는 중 ${Math.round(share * 100)}%. ${leftSay((spent / share) * (1 - share))}`, share); };
      if (photo.seeThrough) {
        mask = canvasOf(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true });
        await refine(kind, maskOf(source), { still, done: ({ image, x, y, share }) => { mask.putImageData(new ImageData(image.data, image.width, image.height), x, y); tell(share / steps); } });
        if (!still()) return;
      }
      await refine(kind, mask ? spread(source) : source, { still, done: ({ image, x, y, share }) => {
        if (mask) wear(image, mask.getImageData(x, y, image.width, image.height));
        ctx.putImageData(new ImageData(image.data, image.width, image.height), x, y);
        const now = performance.now();
        tell((share + steps - 1) / steps);
        if (now - last < 700) return;
        last = now;
        comparing.show(shown.plain, canvas, { keep: true, clear: photo.seeThrough }); // 다 될 때까지는 새 그림판을 안 만듦 (휴대폰 메모리)
      } });
      if (!still()) return;
      if (kind === 'drawing') { const { data, width, height } = keepColor(pixelsOf(canvas), pixelsOf(redraw(canvas, plan.from.width, plan.from.height)), source); ctx.putImageData(new ImageData(data, width, height), 0, 0); }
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
  const same = width === photo.canvas.width && height === photo.canvas.height;
  say(`다 됐어요. ${photo.canvas.width}×${photo.canvas.height}${same ? ' 그대로 다듬음' : ` → ${width}×${height}`}`);
  $('right').textContent = '오른쪽은 다듬은 사진';
  const letters = $('kind').value === 'letters';
  $('paper').textContent = letters ? '' : paperSay(Math.min(width, plan.from.width * TIMES), Math.min(height, plan.from.height * TIMES)); // 새로 그린 점까지만 셈
  if (fresh && letters) { $('slide').value = 0; comparing.draw(); } // 글자는 다듬은 것 전체를 읽으러 옴
  fresh = false;
  const more = !letters && plan.slower > 1.05;
  $('care').hidden = !more;
  $('care').textContent = `더 꼼꼼히 다듬기 (${leftSay((took / 1000) * plan.slower).replace(' 남음', '')})`;
  $('note').textContent = letters ? '글자 모양은 그대로 두고 진하게만 했어요.' : more ? '오래 걸리지 않게 빠르게 다듬었어요. 무뎌 보이면 꼼꼼히 다듬어 보세요. 저장되는 크기는 같아요.' : photo.loose > 1 ? '크기만 크고 흐린 사진이라, 줄여서 또렷하게 한 뒤 다시 키웠어요.' : plan.shrunk ? '이미 큰 사진이에요. 원래 또렷했다면 오히려 무뎌질 수 있으니 견주어 보세요.' : plan.capped ? '한 장이 너무 커져서 고른 크기보다 조금 작게 만들었어요.' : '';
}
const [CELLS, BIT] = [8, 72]; // 가로세로 여덟 곳에서 이만한 조각을 견줌
/** 가장 달라진 곳을 크게 보여 줌 */
function lookCloser() {
  const { plain, out } = shown;
  const { width, height } = out;
  if (Math.min(width, height) < BIT * 2 || out === plain) { comparing.toggle(); return; }
  const [a, b] = [plain, out].map((c) => c.getContext('2d', { willReadFrequently: true }));
  let best = { gap: -1 };
  for (let i = 0; i < CELLS * CELLS; i += 1) {
    const [x, y] = [Math.round(((i % CELLS) + 0.5) * (width / CELLS) - BIT / 2), Math.round((Math.floor(i / CELLS) + 0.5) * (height / CELLS) - BIT / 2)].map((v) => Math.max(0, v));
    const [p, q] = [a, b].map((c) => c.getImageData(x, y, BIT, BIT).data);
    let gap = 0;
    for (let n = 0; n < p.length; n += 4) gap += Math.abs(p[n + 1] - q[n + 1]);
    if (gap > best.gap) best = { gap, x: (x + BIT / 2) / width, y: (y + BIT / 2) / height };
  }
  comparing.closeTo(best.x, best.y);
  $('pairTip').textContent = '많이 달라진 곳이에요. 끌면 다른 곳을 볼 수 있어요.';
}
/** 만들 크기에 맞춰 앞뒤 그림을 준비 */
function layout() {
  plan = planOf(photo.canvas.width, photo.canvas.height, Number($('times').value), engine, care, photo.loose);
  const { width, height } = plan.to;
  const same = shown && shown.of === photo.canvas && shown.plain.width === width && shown.plain.height === height;
  const old = shown;
  shown = { of: photo.canvas, plain: same ? old.plain : redraw(photo.canvas, width, height), better: null, out: null };
  drop(old?.better, old?.out === old?.plain ? null : old?.out, same ? null : old?.plain);
  if (made) shown.better = made.canvas.width === width && made.canvas.height === height ? made.canvas : redraw(made.canvas, width, height);
  blend();
  comparing.show(shown.plain, shown.out, { keep: same, clear: photo.seeThrough });
}
/** 다 쓴 그림판을 비움. 아이폰은 그림판 메모리를 늦게 돌려줌 */
const drop = (...list) => { for (const c of list) if (c && c !== made?.canvas && c !== photo?.canvas && c !== photo?.whole) c.width = c.height = 0; };
function blend() {
  const { plain, better } = shown;
  $('strongSay').textContent = `${$('strong').value}%`;
  if (!better) { shown.out = plain; return; }
  const out = shown.out && shown.out !== plain ? shown.out : canvasOf(plain.width, plain.height);
  const ctx = out.getContext('2d');
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, out.width, out.height);
  const share = Number($('strong').value) / 100;
  ctx.globalAlpha = 1 - share;
  ctx.drawImage(plain, 0, 0);
  ctx.globalCompositeOperation = 'lighter'; // 둘을 몫만큼 더함. 비치는 정도까지 함께 섞임
  ctx.globalAlpha = share;
  ctx.drawImage(better, 0, 0);
  if ($('type').value === 'jpg') { // 비칠 수 없는 형식은 흰 바탕
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  shown.out = out;
}

/* ---------- 저장 ---------- */
async function save() {
  const type = $('type').value;
  const blob = await busy('사진 파일을 만드는 중', () => new Promise((ok) => { shown.out.toBlob(ok, TYPES[type], 0.93); }));
  if (!blob) { toast('사진이 너무 커서 저장하지 못했어요. 크기를 줄여 주세요'); return; }
  showResult([{ name: `${safeName(photo.name)}${photo.part ?? ''}_또렷하게.${type}`, blob, note: [`${shown.out.width}×${shown.out.height}, ${fileSize(blob.size)}`, $('paper').textContent].filter(Boolean).join('. ') }], { save: true });
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
for (const [value, textContent] of Object.entries(SIZES)) $('times').append(Object.assign(document.createElement('option'), { value, textContent }));
if (touch) document.querySelector('.up-paste').remove();
for (const b of document.querySelectorAll('[data-job]')) b.addEventListener('click', () => { job = b.dataset.job; $('file').click(); });
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; take(file); });
$('other').addEventListener('click', () => $('file').click());
for (const id of ['times', 'kind']) $(id).addEventListener('change', run);
const reblend = () => { if (!shown?.better) { $('strongSay').textContent = `${$('strong').value}%`; return; } blend(); comparing.show(shown.plain, shown.out, { keep: true, clear: photo.seeThrough }); };
$('strong').addEventListener('input', reblend);
$('type').addEventListener('change', reblend);
$('part').addEventListener('click', async () => { const part = await choosePart(); if (part) { usePart(part); begin(); } });
$('care').addEventListener('click', () => { care = true; run(); });
$('closer').addEventListener('click', () => { if ($('pair').classList.contains('is-closer')) comparing.toggle(); else lookCloser(); });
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
