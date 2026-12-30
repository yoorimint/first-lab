// 화면 묶기: 사진 넣기 → 칠하기 → 지우기(묶음마다) → 견주기·되돌리기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { canvasOf, openPhoto } from '../../shrink/js/open.js';
import { groupsOf, squareOf } from './area.js';
import { boardOn } from './board.js';
import { FINE, fill, QUICK, ready, stop } from './engine.js';
import { samplePhoto } from './sample.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const touch = matchMedia('(pointer:coarse)').matches;
const TOOLS = { brush: '지울 것을 덮어 칠하세요. 그림자까지 넉넉히 칠해야 깨끗해요.', loop: '지울 것을 빙 둘러 그리세요. 안쪽이 모두 칠해져요.', rub: '잘못 칠한 곳을 문지르면 칠이 없어져요.', move: '사진을 끌어서 옮기세요.' };

let photo = null; // { name, canvas, type, seeThrough }
let done = []; // 되돌릴 일: { strokes: 그때의 칠 } 또는 { strokes, patches: [{ x, y, before, after }] }
let undone = [];
let note = ''; // 지운 뒤의 안내
let coarse = false; // 방금 지운 것이 작은 그림을 많이 키운 것인지
let unsaved = false;
const took = { [QUICK]: 6000, [FINE]: 25000 }; // 한 번에 걸리는 시간 (ms). 돌려 보고 고침
let engine = 'cpu';

const board = boardOn($('view'), {
  changed: () => { done.push({ strokes: board.strokes.slice(0, -1) }); undone = []; note = ''; show(); },
  moved: show,
  missed: () => toast('누른 채로 빙 둘러 그려야 칠해져요', false, 3000),
});
let tool = 'brush';

/* ---------- 화면 맞추기 ---------- */
const lastErase = () => done.findLast?.(({ patches }) => patches) ?? [...done].reverse().find(({ patches }) => patches);
function show() {
  const painted = board.strokes.length > 0;
  const erased = Boolean(lastErase());
  for (const b of $('tools').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === tool);
  $('rub').hidden = !painted && tool !== 'rub';
  $('move').hidden = board.zoom <= 1;
  if (tool === 'move' && board.zoom <= 1) { use('brush'); return; }
  $('whole').hidden = board.zoom <= 1;
  $('sizeBox').hidden = tool === 'loop' || tool === 'move';
  $('go').hidden = !painted;
  $('save').hidden = painted || !erased;
  $('before').hidden = !erased || painted;
  $('fine').hidden = !coarse || painted;
  $('undo').disabled = !done.length;
  $('redo').hidden = !undone.length;
  $('say').textContent = (!painted && note) || TOOLS[tool];
}
function use(name) { tool = name; board.use(name); show(); }

/* ---------- 사진 넣기 ---------- */
async function take(file) {
  if (!file) return;
  const got = await busy('사진을 여는 중', () => openPhoto(file));
  if (!got) return;
  begin({ name: (file.name || '사진.jpg').normalize('NFC'), canvas: got.canvas, type: got.seeThrough || got.kind === 'png' ? 'png' : 'jpg', seeThrough: got.seeThrough });
  if (got.shrunk) toast('아주 큰 사진이라 조금 줄여서 열었어요', false, 5000);
}
function begin(next) {
  photo = next;
  [done, undone, note, coarse, unsaved] = [[], [], '', false, false];
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  root.classList.add('has-pages');
  board.open(photo.canvas);
  use('brush');
  root.scrollIntoView({ block: 'start' });
  prepare();
}
/** 칠하는 동안 미리 받아 둠 */
function prepare() {
  const said = (r) => { $('load').hidden = r >= 1; $('load').textContent = `지우개를 준비하는 중 ${Math.floor(r * 100)}% (처음 한 번). 먼저 칠하고 있어도 돼요.`; };
  said(0);
  ready((r) => said(Math.min(0.99, r))).then((kind) => { engine = kind; said(1); }, (e) => { console.warn(e); $('load').textContent = '지우개를 받지 못했어요. 인터넷을 확인하세요. 지울 때 다시 받아요.'; });
}

/* ---------- 지우기 ---------- */
const context = (canvas) => { const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high'; return ctx; };
/** 네모 자리를 잘라 냄. 사진 밖은 거울처럼 비춤. white: 비치는 곳은 흰색으로 */
function cut(source, { x, y, side }, size, { white = false } = {}) {
  const canvas = canvasOf(size, size);
  const ctx = context(canvas);
  if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); }
  const [w, h] = [photo.canvas.width, photo.canvas.height];
  const s = size / side;
  for (let j = Math.floor(y / h); j * h < y + side; j += 1) {
    for (let i = Math.floor(x / w); i * w < x + side; i += 1) {
      const [flipX, flipY] = [Math.abs(i % 2) === 1, Math.abs(j % 2) === 1];
      ctx.setTransform(flipX ? -s : s, 0, 0, flipY ? -s : s, ((flipX ? i + 1 : i) * w - x) * s, ((flipY ? j + 1 : j) * h - y) * s);
      ctx.drawImage(source, 0, 0, w, h);
    }
  }
  return ctx.getImageData(0, 0, size, size).data;
}
const cellsOf = (data) => { const cells = new Uint8Array(data.length / 4); for (let i = 0; i < cells.length; i += 1) cells[i] = data[i * 4 + 3] > 24 ? 1 : 0; return cells; };

/** 칠한 곳을 모두 지움. n: 모델에 보여 줄 칸 수 (안 주면 알아서) */
async function erase(size) {
  const { mask, strokes } = board;
  const { width, height } = mask;
  const cells = cellsOf(context(mask).getImageData(0, 0, width, height).data);
  const zoomed = photo.canvas.width / width; // 칠한 판 한 점이 사진 몇 점인지
  const groups = groupsOf(cells, width, height, (QUICK * 0.55) / zoomed);
  if (!groups.boxes.length) { toast('칠한 곳이 없어요. 지울 것을 덮어 칠하세요'); return; }
  let halted = false;
  const patches = [];
  const undo = () => { for (const { x, y, before } of [...patches].reverse()) put(before, x, y); board.fresh(); };
  const ok = await busy('지우는 중', async () => {
    engine = await ready((r) => progress(r * 0.5, `지우개를 준비하는 중 ${Math.floor(r * 100)}%`));
    $('load').hidden = true;
    coarse = false;
    for (const [i, box] of groups.boxes.entries()) {
      const area = squareOf({ x: box.x * zoomed, y: box.y * zoomed, w: box.w * zoomed, h: box.h * zoomed }, photo.canvas.width, photo.canvas.height, QUICK);
      const n = size ?? (engine === 'gpu' && area.side > QUICK * 1.2 ? FINE : QUICK);
      const [own, wait] = [i + 1, i + 2].map((from, later) => stencil(groups.ids, width, height, (id) => (later ? id >= from : id === from)));
      const waited = pretend(i / groups.boxes.length, 1 / groups.boxes.length, took[n], groups.boxes.length > 1 ? `지우는 중 (${i + 1}/${groups.boxes.length})` : '지우는 중');
      try {
        const patch = await redraw(area, n, own, wait);
        patches.push(patch);
        if (area.side > n * 1.8 && n === QUICK) coarse = true;
      } finally { took[n] = waited(); }
    }
    return true;
  }, { stop: () => { halted = true; stop(); } });
  if (!ok) { undo(); if (halted) { $('toast').hidden = true; toast('지우기를 그만뒀어요'); prepare(); } show(); return; }
  done.push({ strokes, patches });
  undone = [];
  board.strokes = [];
  board.fresh();
  unsaved = true;
  note = '지웠어요. 자국이 남았으면 그 자리를 넉넉히 한 번 더 칠하세요.';
  show();
}
/** 얼마나 됐는지는 모델이 알려 주지 않아서, 지난번에 걸린 시간으로 짐작해 막대를 움직임 → 걸린 시간을 주는 함수 */
function pretend(from, share, guess, label) {
  const began = performance.now();
  progress(from, label);
  const timer = setInterval(() => progress(from + share * (1 - Math.exp((-1.6 * (performance.now() - began)) / guess))), 200);
  return () => { clearInterval(timer); return performance.now() - began; };
}
/** 고른 묶음만 칠해진 판 */
function stencil(ids, width, height, wanted) {
  const canvas = canvasOf(width, height);
  const image = new ImageData(width, height);
  for (let i = 0; i < ids.length; i += 1) if (ids[i] && wanted(ids[i])) image.data[i * 4 + 3] = 255;
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}
/** 네모 하나를 새로 그려 사진에 붙임 → 되돌릴 조각 */
async function redraw(area, n, own, wait) {
  const { canvas, seeThrough } = photo;
  const pass = (source) => fill(() => {
    const [big, small] = [area.side, n].map((size) => cut(source, area, size, { white: true }));
    return { big, small, side: area.side, n, hole: cellsOf(cut(own, area, n)), wait: cellsOf(cut(wait, area, n)), move: [big.buffer] };
  });
  const made = await pass(canvas);
  if (seeThrough) clearAgain(made, await pass(alphaOf(canvas)));
  const x = Math.max(0, area.x + made.x);
  const y = Math.max(0, area.y + made.y);
  const w = Math.min(canvas.width, area.x + made.x + made.w) - x;
  const h = Math.min(canvas.height, area.y + made.y + made.h) - y;
  const [before, after] = [canvasOf(w, h), canvasOf(w, h)];
  context(before).drawImage(canvas, -x, -y);
  context(after).putImageData(new ImageData(made.data, made.w, made.h), area.x + made.x - x, area.y + made.y - y);
  put(after, x, y);
  return { x, y, before, after };
}
function put(piece, x, y) { const ctx = context(photo.canvas); ctx.clearRect(x, y, piece.width, piece.height); ctx.drawImage(piece, x, y); }
/** 비치는 정도를 회색 그림으로 */
function alphaOf(canvas) {
  const out = canvasOf(canvas.width, canvas.height);
  const ctx = context(out);
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillRect(0, 0, out.width, out.height);
  return out; // 흰 바탕에 놓으면 비치는 곳일수록 흼
}
/** 흰 바탕에 놓고 그린 것을 다시 비치게 */
function clearAgain({ data }, { data: gray }) {
  for (let i = 0; i < data.length; i += 4) {
    const a = 1 - gray[i] / 255;
    data[i + 3] = a * 255;
    if (a > 0.004) for (let c = 0; c < 3; c += 1) data[i + c] = (data[i + c] - 255 * (1 - a)) / a;
  }
}

/* ---------- 되돌리기 ---------- */
function undo() {
  const last = done.pop();
  if (!last) return;
  if (last.patches) { for (const { x, y, before } of [...last.patches].reverse()) put(before, x, y); board.fresh(); coarse = false; }
  undone.push({ ...last, next: board.strokes });
  board.strokes = last.strokes;
  note = '';
  show();
}
function redo() {
  const next = undone.pop();
  if (!next) return;
  if (next.patches) { for (const { x, y, after } of next.patches) put(after, x, y); board.fresh(); }
  done.push(next);
  board.strokes = next.next;
  note = '';
  show();
}
let looking = false;
function lookBefore(on) {
  looking = on;
  board.cover(on ? done.flatMap(({ patches }) => patches ?? []).reverse() : null);
  $('before').textContent = on ? '지운 사진 보기' : '원래 사진 보기';
}
async function finer() {
  const { strokes } = lastErase();
  while (done.at(-1) && !done.at(-1).patches) undo();
  undo();
  board.strokes = strokes;
  undone = [];
  await erase(FINE);
}

/* ---------- 저장 ---------- */
async function save() {
  const { name, canvas, type } = photo;
  const blob = await busy('사진 파일을 만드는 중', () => new Promise((ok) => { canvas.toBlob(ok, type === 'png' ? 'image/png' : 'image/jpeg', 0.95); }));
  if (!blob) { toast('사진이 너무 커서 저장하지 못했어요'); return; }
  showResult([{ name: `${safeName(name)}_지움.${type}`, blob, note: `${canvas.width}×${canvas.height}, ${fileSize(blob.size)}` }], { save: true });
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; }, undo });
const guarded = (run) => () => { if (looking) lookBefore(false); return run(); };
for (const id of ['open', 'other']) $(id).addEventListener('click', () => $('file').click());
$('sample').addEventListener('click', () => begin({ name: '예시 바닷가.jpg', canvas: samplePhoto(), type: 'jpg' }));
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; take(file); });
for (const b of $('tools').querySelectorAll('[data-tool]')) b.addEventListener('click', guarded(() => use(b.dataset.tool)));
$('size').addEventListener('input', () => board.size(Number($('size').value)));
$('closer').addEventListener('click', () => board.closer(2, middle()));
$('whole').addEventListener('click', () => board.whole());
$('undo').addEventListener('click', guarded(undo));
$('redo').addEventListener('click', guarded(redo));
$('before').addEventListener('click', () => lookBefore(!looking));
$('fine').addEventListener('click', guarded(finer));
$('go').addEventListener('click', guarded(() => erase()));
$('save').addEventListener('click', guarded(save));
/** 처음 크게 볼 때 가운데 둘 곳: 칠한 곳, 없으면 방금 지운 곳 */
function middle() {
  if (board.zoom > 1) return null;
  const points = board.strokes.at(-1)?.points;
  if (points) return [0, 1].map((k) => (Math.min(...points.map((p) => p[k])) + Math.max(...points.map((p) => p[k]))) / 2);
  const patch = lastErase()?.patches.at(-1);
  return patch ? [patch.x + patch.before.width / 2, patch.y + patch.before.height / 2] : null;
}
$('size').value = touch ? 34 : 44;
board.size(Number($('size').value));
if (touch) $('pasteTip').remove();

const free = () => !root.querySelector('dialog[open]');
addEventListener('paste', (e) => { const [file] = e.clipboardData?.files ?? []; if (file && free()) { e.preventDefault(); take(file); } });
addEventListener('keydown', (e) => { if (!free() || !photo || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return; e.preventDefault(); guarded(e.shiftKey ? redo : undo)(); });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); if (free()) take(e.dataTransfer.files[0]); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
