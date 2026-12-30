// 장면 띠: 앞뒤 손잡이로 남길 곳을 고름
import { frames } from './movie.js';

const $ = (id) => document.getElementById(id);
const LEAST = 0.3; // 남길 수 있는 가장 짧은 길이(초)
const SNAP = 10; // 손잡이가 끝에서 이만큼(px) 안이면 맨 끝으로
let seconds = 1;
let range = { from: 0, to: 1 };
let on = { seek() {}, change() {} };

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export const picked = () => ({ ...range });
export const isWhole = () => range.from <= 0 && range.to >= seconds;

function draw() {
  const at = (t) => `${(t / seconds) * 100}%`;
  $('strip').style.setProperty('--from', at(range.from));
  $('strip').style.setProperty('--to', at(range.to));
  for (const [id, value] of [['from', range.from], ['to', range.to]]) {
    const el = $('strip').querySelector(`[data-edge=${id}]`);
    el.setAttribute('aria-valuenow', value.toFixed(1));
    el.setAttribute('aria-valuemax', seconds.toFixed(1));
  }
}

/** 길이는 그대로 두고 통째로 옮김 */
export function slide(from) {
  const long = range.to - range.from;
  const start = clamp(from, 0, seconds - long);
  pick({ from: start, to: start + long });
}

/** 고른 곳을 바꿈. 시작과 끝이 엇갈리면 옮기는 쪽을 멈춤 */
export function pick(next, moved) {
  let { from, to } = { ...range, ...next };
  from = clamp(from, 0, seconds);
  to = clamp(to, 0, seconds);
  if (to - from < LEAST) { if (moved === 'to') to = Math.min(seconds, from + LEAST); else from = Math.max(0, to - LEAST); }
  range = { from, to };
  draw();
  on.change();
}

export const playhead = (t) => $('strip').style.setProperty('--now', `${clamp(t / seconds, 0, 1) * 100}%`);

export async function showStrip(movie) {
  seconds = movie.seconds;
  range = { from: 0, to: seconds };
  draw();
  playhead(0);
  const canvas = $('film');
  canvas.width = 1200;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2b2f38';
  ctx.fillRect(0, 0, 1200, 112);
  const wide = Math.max(60, Math.round((112 * movie.width) / movie.height));
  const count = Math.ceil(1200 / wide);
  let i = 0;
  for await (const picture of frames(movie, Array.from({ length: count }, (_, k) => ((k + 0.5) / count) * seconds), { height: 112, poolSize: 1 })) {
    if (movie.closed) return;
    if (picture) ctx.drawImage(picture, i * wide, 0, wide, 112);
    i++;
  }
}

export function setupStrip(hooks) {
  on = hooks;
  const strip = $('strip');
  const spot = (e) => { const box = strip.getBoundingClientRect(); return ((e.clientX - box.left) / box.width) * seconds; }; // 띠 바깥도 셈 (손잡이는 띠 밖으로 튀어나와 있음)
  const timeAt = (e) => clamp(spot(e), 0, seconds);
  const follow = (e, move) => {
    e.preventDefault();
    strip.setPointerCapture(e.pointerId);
    const stop = () => { strip.removeEventListener('pointermove', move); };
    strip.addEventListener('pointermove', move);
    strip.addEventListener('pointerup', stop, { once: true });
    strip.addEventListener('pointercancel', stop, { once: true });
  };
  strip.addEventListener('pointerdown', (e) => {
    const edge = e.target.closest('[data-edge]')?.dataset.edge;
    if (!edge) { // 움짤은 고른 부분을 잡고 통째로 옮기고, 다른 일은 그 장면을 봄
      const at = timeAt(e);
      const carry = strip.classList.contains('is-carry') && !isWhole() && at > range.from && at < range.to;
      const start = range.from;
      if (!carry) on.seek(at);
      follow(e, (m) => { if (carry) { slide(start + timeAt(m) - at); on.seek(range.from); } else on.seek(timeAt(m)); });
      return;
    }
    e.target.closest('[data-edge]').focus({ preventScroll: true });
    const gap = range[edge] - spot(e); // 손잡이 가운데가 아닌 곳을 잡아도 튀지 않게
    const near = (SNAP / strip.clientWidth) * seconds;
    follow(e, (m) => {
      const t = clamp(spot(m) + gap, 0, seconds);
      pick({ [edge]: t < near ? 0 : t > seconds - near ? seconds : t }, edge);
      on.seek(range[edge]);
    });
  });
  strip.addEventListener('keydown', (e) => {
    const edge = e.target.dataset?.edge;
    const step = { ArrowLeft: -0.1, ArrowRight: 0.1, PageDown: -1, PageUp: 1 }[e.key];
    if (!edge || !step) return;
    e.preventDefault();
    pick({ [edge]: range[edge] + step }, edge);
    on.seek(range[edge]);
  });
}
