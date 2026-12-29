// 소리 한 조각 → 목소리. 주파수 그림으로 바꿔 모델(scnet.wasm)에 보여 주고 다시 소리로 되돌림. 일꾼 안에서 돎
import { SIZE, fft } from './fft.js';

const STEP = SIZE / 4;
const TIME = 476; // 모델이 한 번에 보는 칸. scnet.c 의 숫자와 같아야 함
const BINS = SIZE / 2 + 1;
const WAVES = TIME / 2 + 1;
const SCALE = 2 * Math.sqrt(SIZE); // 모델이 배운 크기 (2 는 섞어 둔 왼쪽·오른쪽을 풀 때 나누는 몫)
/** 한 조각의 길이 (소리 알갱이 수) */
export const PIECE = (TIME - 1) * STEP;

/** engine: scnet.wasm, weights: 가중치 파일 → (왼쪽, 오른쪽) → [왼쪽 목소리, 오른쪽 목소리]. 넣는 길이는 PIECE. tick(0~1) 은 하는 동안 불림 */
export async function openNet(engine, weights, tick = () => {}) {
  const { instance: { exports: net } } = await WebAssembly.instantiate(engine, { page: { tick } });
  const floats = (at, length) => new Float32Array(net.memory.buffer, at, length);
  const waves = floats(net.waves(), 2 * TIME * WAVES);
  for (let t = 0; t < TIME; t += 1) {
    for (let k = 0; k < WAVES; k += 1) {
      const turn = (2 * Math.PI * ((t * k) % TIME)) / TIME;
      const size = (k === 0 || k === WAVES - 1 ? 1 : 2) / Math.sqrt(TIME);
      waves[t * WAVES + k] = Math.cos(turn) * size;
      waves[(TIME + t) * WAVES + k] = -Math.sin(turn) * size;
    }
  }
  const room = net.room(weights.length);
  new Uint8Array(net.memory.buffer).set(weights, room);
  net.load(room);

  return (left, right) => {
    look(left, right, floats(net.input(), BINS * TIME * 4));
    net.run();
    return listen(floats(net.output(), BINS * TIME * 4), left.length);
  };
}

const startOf = (frame) => (frame - 2) * STEP; // 첫 칸의 가운데가 소리의 맨 앞

/** 소리 → 그림 [주파수][시간][왼쪽 실·허, 오른쪽 실·허] */
function look(left, right, seen) {
  const [re, im] = [new Float32Array(SIZE), new Float32Array(SIZE)];
  for (let t = 0; t < TIME; t += 1) {
    const start = startOf(t);
    for (let i = 0; i < SIZE; i += 1) { re[i] = left[start + i] ?? 0; im[i] = right[start + i] ?? 0; }
    fft(re, im);
    for (let k = 0; k < BINS; k += 1) {
      const m = (SIZE - k) % SIZE; // 섞여 있는 왼쪽·오른쪽을 풂
      const at = (k * TIME + t) * 4;
      seen[at] = (re[k] + re[m]) / SCALE; seen[at + 1] = (im[k] - im[m]) / SCALE;
      seen[at + 2] = (im[k] + im[m]) / SCALE; seen[at + 3] = (re[m] - re[k]) / SCALE;
    }
  }
}

/** 그림 → 소리. 칸이 네 겹으로 겹치므로 겹친 수로 나눔 */
function listen(seen, length) {
  const [left, right] = [new Float32Array(length), new Float32Array(length)];
  const [re, im] = [new Float32Array(SIZE), new Float32Array(SIZE)];
  const back = Math.sqrt(SIZE);
  for (let t = 0; t < TIME; t += 1) {
    for (let k = 0; k < BINS; k += 1) {
      const m = (SIZE - k) % SIZE;
      const at = (k * TIME + t) * 4;
      const real = k === m; // 맨 아래와 맨 위 주파수에는 허수가 없음
      const [lr, li, rr, ri] = [seen[at], real ? 0 : seen[at + 1], seen[at + 2], real ? 0 : seen[at + 3]];
      re[k] = lr - ri; im[k] = li + rr;
      re[m] = lr + ri; im[m] = rr - li;
    }
    fft(re, im, true);
    const start = startOf(t);
    for (let i = Math.max(0, -start); i < SIZE && start + i < length; i += 1) { left[start + i] += re[i] * back; right[start + i] += im[i] * back; }
  }
  for (let i = 0; i < length; i += 1) {
    const block = Math.floor(i / STEP);
    const layers = Math.min(TIME - 1, block + 2) - Math.max(0, block - 1) + 1;
    left[i] /= layers; right[i] /= layers;
  }
  return [left, right];
}
