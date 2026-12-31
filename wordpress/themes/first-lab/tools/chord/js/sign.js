// 뿌리 글자 옆의 ♯·♭ 을 가려 보는 작은 판별기 (글자 인식기는 ♯ 를 모름). 무게는 sign-net.js, 배운 방법은 automation/chord_net/
import { WEIGHTS } from './sign-net.js';

const [HIGH, WIDE] = [30, 42]; // 창 크기: 큰 글자 높이의 1.5배 × 2.1배
const LAYERS = [['a', 1, 16], ['b', 16, 32], ['c', 32, 32]];
let net;
function load() {
  const bytes = Uint8Array.from(atob(WEIGHTS.data), (c) => c.charCodeAt(0));
  const whole = new Int8Array(bytes.buffer);
  let from = 0;
  net = Object.fromEntries(WEIGHTS.shape.map(([name, size, step]) => { const part = Float32Array.from(whole.subarray(from, from + size), (v) => v * step); from += size; return [name, part]; }));
  return net;
}

/** 3×3, 두 칸씩 건너뛰며 훑기 */
function sweep(input, w, h, inside, outside, weight, bias) {
  const [ow, oh] = [(w + 1) >> 1, (h + 1) >> 1];
  const out = new Float32Array(outside * ow * oh);
  for (let o = 0; o < outside; o += 1) for (let y = 0; y < oh; y += 1) for (let x = 0; x < ow; x += 1) {
    let sum = bias[o];
    for (let i = 0; i < inside; i += 1) for (let dy = 0; dy < 3; dy += 1) for (let dx = 0; dx < 3; dx += 1) {
      const [px, py] = [x * 2 + dx - 1, y * 2 + dy - 1];
      if (px >= 0 && py >= 0 && px < w && py < h) sum += input[(i * h + py) * w + px] * weight[((o * inside + i) * 3 + dy) * 3 + dx];
    }
    out[(o * oh + y) * ow + x] = Math.max(0, sum);
  }
  return [out, ow, oh];
}
const dense = (input, weight, bias) => Float32Array.from(bias, (b, o) => { let sum = b; for (let i = 0; i < input.length; i += 1) sum += input[i] * weight[o * input.length + i]; return sum; });
const chances = (v) => { const top = Math.max(...v); const e = [...v].map((x) => Math.exp(x - top)); const all = e.reduce((a, b) => a + b, 0); return e.map((x) => x / all); };

/** 창 하나(0~1, 잉크가 1) → { letters: A~G 의 가능성, signs: [없음, #, b] } */
export function judge(patch) {
  const n = net ?? load();
  let [now, w, h] = [patch, WIDE, HIGH];
  for (const [name, inside, outside] of LAYERS) [now, w, h] = sweep(now, w, h, inside, outside, n[`${name}.weight`], n[`${name}.bias`]);
  const deep = dense(now, n['d.weight'], n['d.bias']).map((v) => Math.max(0, v));
  return { letters: chances(dense(deep, n['r.weight'], n['r.bias'])), signs: chances(dense(deep, n['q.weight'], n['q.bias'])) };
}

/** 그림에서 창을 떠 옴. x: 뿌리 글자의 왼쪽 끝, mid: 글자 가운데 높이, tall: 큰 글자 높이 */
export function patchAt(pen, source, x, mid, tall) {
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, WIDE, HIGH);
  pen.drawImage(source, x - tall * 0.15, mid - tall * 0.75, tall * 2.1, tall * 1.5, 0, 0, WIDE, HIGH);
  const { data } = pen.getImageData(0, 0, WIDE, HIGH);
  const gray = Float32Array.from({ length: WIDE * HIGH }, (_, i) => (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) / 256);
  const order = [...gray].sort((a, b) => a - b);
  const [low, high] = [order[Math.floor(order.length * 0.02)], order[Math.floor(order.length * 0.85)]];
  return gray.map((v) => Math.min(1, Math.max(0, (high - v) / Math.max(12, high - low))));
}
export const patchPen = () => Object.assign(new OffscreenCanvas(WIDE, HIGH).getContext('2d', { willReadFrequently: true }), { imageSmoothingQuality: 'high' });

const READ = { '#': [0.03, 0.95, 0.02], b: [0.06, 0.04, 0.9], '': [0.72, 0.22, 0.06] }; // 인식기가 그렇게 읽었을 때 진짜일 가능성
/** 조금씩 옮겨 가며 본 것과 인식기가 읽은 것을 합침 → { sign, sure } */
export function signAt(pen, source, { x, mid, tall }, read, slips = [0]) {
  const seen = slips.map((s) => judge(patchAt(pen, source, x + s * tall, mid, tall)).signs);
  const score = READ[read].map((p, k) => Math.log(p) + seen.reduce((sum, s) => sum + Math.log(s[k] + 1e-4), 0) / seen.length);
  const all = chances(score);
  const best = all.indexOf(Math.max(...all));
  return { sign: ['', '#', 'b'][best], sure: all[best] };
}
