// 파형: 소리 크기를 그리고, 끌어서 고른 곳을 정함
import { valueAt } from '../../film/js/plan.js';
import { clock } from '../../video/js/plan.js';
import { envelope, loudness, timeline } from './plan.js';
import { PEAKS } from './source.js';

const $ = (id) => document.getElementById(id);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const LEAST = 0.1; // 고를 수 있는 가장 짧은 길이(초)
const NARROW = 2; // 가장 크게 봤을 때 한 화면의 길이(초)
let [total, view, range, on] = [1, { a: 0, b: 1 }, { from: 0, to: 1 }, {}];
let shape = null; // 그릴 때마다 다시 셈하지 않게 { spans, gains, whole, peaksOf }

export const chosen = () => ({ ...range });
export const isWhole = () => range.from <= 0.01 && range.to >= total - 0.01;
export const zoomed = () => view.b - view.a < total - 0.01;

/** 그 시각 언저리의 크기 */
function peakBetween(x, y) {
  let top = 0;
  for (const [i, { part, start, end }] of shape.spans.entries()) {
    if (end <= x || start >= y) continue;
    const peaks = shape.peaksOf(part.key);
    const [from, to] = [Math.floor((part.from + Math.max(x, start) - start) * PEAKS), Math.ceil((part.from + Math.min(y, end) - start) * PEAKS)];
    let one = 0;
    for (let k = Math.max(0, from); k < to; k += Math.max(1, Math.floor((to - from) / 60))) one = Math.max(one, peaks[k] ?? 0);
    top = Math.max(top, one * valueAt(shape.lines[i], clamp((x + y) / 2, start, end)));
  }
  return Math.min(1, top * valueAt(shape.whole, (x + y) / 2));
}
/** 아래쪽 시간 눈금. 글자가 겹치지 않는 간격으로 */
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
function drawRuler(ctx, w, h, at) {
  const step = STEPS.find((s) => (s / (view.b - view.a)) * w >= 64) ?? 7200;
  ctx.font = '12px Pretendard, sans-serif';
  for (let n = Math.ceil(view.a / step); n * step <= view.b; n += 1) {
    const x = at(n * step);
    const text = step < 1 ? clock(n * step) : clock(n * step).replace(/\.0$/, '');
    if (x + ctx.measureText(text).width + 6 > w) break;
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillRect(x, h - 17, ctx.measureText(text).width + 7, 17);
    ctx.fillStyle = '#5b606b';
    ctx.fillRect(x, h - 17, 1, 17);
    ctx.fillText(text, x + 4, h - 4);
  }
}
function draw() {
  const canvas = $('picture');
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !shape) return;
  const sharp = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * sharp)) Object.assign(canvas, { width: Math.round(w * sharp), height: Math.round(h * sharp) });
  const ctx = canvas.getContext('2d');
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const at = (t) => ((t - view.a) / (view.b - view.a)) * w;
  ctx.fillStyle = '#fff';
  ctx.fillRect(at(range.from), 0, at(range.to) - at(range.from), h);
  const wide = 3;
  for (let x = 0; x < w; x += wide) {
    const [t, u] = [x, x + wide].map((p) => view.a + (p / w) * (view.b - view.a));
    const tall = Math.max(1, peakBetween(t, u) * (h - 12));
    ctx.fillStyle = t >= range.from - 1e-6 && t < range.to ? '#1746b8' : '#a9b1c0';
    ctx.fillRect(x, (h - tall) / 2, wide - 1, tall);
  }
  drawRuler(ctx, w, h, at);
  ctx.fillStyle = '#5b606b';
  for (const { start } of shape.spans.slice(1)) if (start > view.a && start < view.b) ctx.fillRect(at(start), 0, 1, h);
  ctx.font = '600 12px Pretendard, sans-serif';
  for (const { start, end, name } of shape.names) {
    const [x, room] = [Math.max(0, at(start)), Math.min(w, at(end)) - Math.max(0, at(start)) - 10];
    if (room < 30) continue;
    let text = name;
    while (text.length > 1 && ctx.measureText(text).width > room) text = `${text.replace('…', '').slice(0, -1)}…`;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.fillRect(x + 2, 2, ctx.measureText(text).width + 6, 17);
    ctx.fillStyle = '#24272e';
    ctx.fillText(text, x + 5, 15);
  }
  for (const [id, t] of [['from', range.from], ['to', range.to]]) {
    const el = $('wave').querySelector(`[data-edge=${id}]`);
    $('wave').style.setProperty(`--${id}`, `${clamp(at(t) / w, 0, 1) * 100}%`);
    el.classList.toggle('is-out', t < view.a - 0.001 || t > view.b + 0.001);
    el.setAttribute('aria-valuenow', t.toFixed(1));
    el.setAttribute('aria-valuemax', total.toFixed(1));
  }
}

/** 파일이 둘 이상이면 어디부터 어느 파일인지 [{ start, end, name }] */
function namesOn(spans, nameOf) {
  const list = [];
  for (const { part, start, end } of spans) { if (list.at(-1)?.key === part.key) list.at(-1).end = end; else list.push({ key: part.key, start, end, name: nameOf(part.key) }); }
  return list.length > 1 ? list : [];
}
/** 작품이 바뀜. gainFor(part) → 배. whole 이면 모두 고름 */
export function showWave(work, { peaksOf, gainFor, nameOf, all = false }) {
  const line = timeline(work);
  const before = total;
  total = Math.max(0.1, line.total);
  shape = { spans: line.spans, names: namesOn(line.spans, nameOf), whole: envelope(work, total), peaksOf, lines: line.spans.map((s, i) => loudness(s, line.spans[i + 1], gainFor(s.part))) };
  if (all || Math.abs(before - total) > 0.01) { range = { from: 0, to: total }; view = { a: 0, b: total }; }
  draw();
}
export function pick(next, moved) {
  let { from, to } = { ...range, ...next };
  [from, to] = [clamp(from, 0, total), clamp(to, 0, total)];
  if (to - from < LEAST) { if (moved === 'to') to = Math.min(total, from + LEAST); else from = Math.max(0, to - LEAST); }
  range = { from, to };
  draw();
  on.change();
}
/** 배율: more 가 참이면 반으로 좁혀 봄. 고른 곳의 시작(또는 듣는 곳)이 가운데에 */
export function zoom(more, center) {
  const long = clamp((view.b - view.a) * (more ? 0.4 : 2.5), Math.min(NARROW, total), total);
  look(center - long / 2, long);
}
export function look(a, long = view.b - view.a) { const start = clamp(a, 0, total - long); view = { a: start, b: start + long }; draw(); }
/** 크게 본 채로 손잡이가 화면 밖에 있으면 그쪽으로 넘김 */
export function reveal(edge) {
  const [t, long] = [range[edge], view.b - view.a];
  if (t < view.a - 0.001 || t > view.b + 0.001) look(t - long * (edge === 'from' ? 0.2 : 0.8));
}
export const seen = () => ({ ...view, total });
export function playhead(t) {
  const inside = t >= view.a && t <= view.b;
  $('now').hidden = !inside;
  $('wave').style.setProperty('--now', `${((t - view.a) / (view.b - view.a)) * 100}%`);
}

export function setupWave(hooks) {
  on = hooks;
  const wave = $('wave');
  const spot = (e) => { const box = wave.getBoundingClientRect(); return view.a + ((e.clientX - box.left) / box.width) * (view.b - view.a); };
  wave.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    wave.setPointerCapture(e.pointerId);
    const edge = e.target.closest('[data-edge]')?.dataset.edge;
    const [begin, x] = [spot(e), e.clientX];
    let dragged = false;
    const gap = edge ? range[edge] - begin : 0; // 손잡이 가운데가 아닌 곳을 잡아도 튀지 않게
    if (edge) e.target.closest('[data-edge]').focus({ preventScroll: true });
    let [last, roll] = [e, 0];
    /** 크게 본 채로 끝까지 끌면 그림이 따라 넘어감 */
    const push = () => { const box = wave.getBoundingClientRect(); const x = (last.clientX - box.left) / box.width; const way = x > 0.985 ? 1 : x < 0.015 ? -1 : 0; if (dragged && way && zoomed()) { look(view.a + way * (view.b - view.a) * 0.03); move(last); } };
    if (zoomed()) roll = setInterval(push, 60);
    const move = (m) => {
      last = m;
      if (!dragged && Math.abs(m.clientX - x) < 5) return;
      dragged = true;
      const near = (8 / wave.clientWidth) * (view.b - view.a);
      let t = spot(m) + gap;
      if (t < near) t = 0; else if (t > total - near) t = total;
      if (edge) pick({ [edge]: t }, edge); else pick({ from: Math.min(begin, t), to: Math.max(begin, t) });
    };
    const done = () => { clearInterval(roll); wave.removeEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel']) wave.removeEventListener(n, done); if (!dragged && !edge) on.seek(clamp(begin, 0, total)); else if (dragged) { if (edge) reveal(edge); on.picked(edge); } };
    wave.addEventListener('pointermove', move);
    for (const n of ['pointerup', 'pointercancel']) wave.addEventListener(n, done);
  });
  wave.addEventListener('keydown', (e) => {
    const edge = e.target.dataset?.edge;
    const step = { ArrowLeft: -0.1, ArrowRight: 0.1, PageDown: -1, PageUp: 1 }[e.key];
    if (!edge || !step) return;
    e.preventDefault();
    pick({ [edge]: range[edge] + step }, edge);
    reveal(edge);
    on.picked(edge);
  });
  wave.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible') && e.target.dataset.edge) { reveal(e.target.dataset.edge); on.change(); } });
  new ResizeObserver(draw).observe($('picture'));
}
