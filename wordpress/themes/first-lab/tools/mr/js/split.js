// 노래 → 목소리와 반주. 소리를 주파수 그림으로 바꿔 모델 둘(목소리·반주)에 보여 주고, 큰 쪽에 나눠 줌
import { SIZE, fft, hann } from './fft.js';

export const RATE = 44100;
const STEP = SIZE / 4;
const FRAMES = 512; // 모델이 한 번에 보는 칸
const BINS = 1024; // 모델이 보는 높이 (11kHz 까지)
const HIGH = 64; // 그 위는 바로 아래 이만큼을 보고 같은 몫으로 나눔
const ALL = SIZE / 2 + 1;
const EDGE = 32; // 조각의 양 끝은 앞뒤를 몰라 덜 정확하므로 버리고 겹쳐 씀
const KEEP = FRAMES - EDGE * 2;

/**
 * left·right: Float32Array (44.1kHz). run(크기 그림 [2, 512, 1024]) → { voice, music } 크기 그림
 * → 목소리 { left, right } (into 를 주면 거기에 담음). 반주는 원래 소리에서 빼면 됨 (둘을 더하면 원래 소리 그대로)
 */
export async function takeVoice(left, right, run, { progress = () => {}, stopped = () => false, into = null } = {}) {
  const voice = into ?? { left: new Float32Array(left.length), right: new Float32Array(left.length) };
  const total = Math.ceil(left.length / STEP) + 3; // 첫 칸의 가운데가 소리의 맨 앞에 오게 앞뒤로 넉넉히
  const waves = Array.from({ length: FRAMES }, () => [new Float32Array(SIZE), new Float32Array(SIZE)]);
  for (let from = 0; from < total; from += KEEP) {
    if (stopped()) return null;
    const seen = new Float32Array(2 * FRAMES * BINS);
    for (let f = 0; f < FRAMES; f += 1) { look(left, right, from - EDGE + f, waves[f], seen, f); if (f % 64 === 63) await breathe(); }
    const out = await run(seen);
    const last = Math.min(KEEP, total - from);
    for (let f = EDGE; f < EDGE + last; f += 1) { put(voice, from - EDGE + f, waves[f], out, f); if (f % 64 === 63) await breathe(); }
    progress(Math.min(1, (from + KEEP) / total));
  }
  return voice;
}

const breathe = () => new Promise((ok) => { setTimeout(ok); }); // 화면이 굳지 않게 틈을 줌
const startOf = (frame) => (frame - 3) * STEP;

/** 한 칸을 주파수로 바꿔 wave 에 두고, 크기를 seen 에 적음 */
function look(left, right, frame, [re, im], seen, f) {
  const start = startOf(frame);
  for (let i = 0; i < SIZE; i += 1) { const w = hann[i]; re[i] = (left[start + i] ?? 0) * w; im[i] = (right[start + i] ?? 0) * w; }
  fft(re, im);
  for (let k = 0; k < BINS; k += 1) {
    const m = (SIZE - k) % SIZE; // 섞여 있는 왼쪽·오른쪽을 풂
    seen[f * BINS + k] = Math.hypot(re[k] + re[m], im[k] - im[m]) / 2;
    seen[(FRAMES + f) * BINS + k] = Math.hypot(im[k] + im[m], re[m] - re[k]) / 2;
  }
}

/** 목소리 몫만 남겨 소리로 되돌리고 더함 */
function put(voice, frame, [re, im], out, f) {
  const [a, b] = [0, FRAMES].map((side) => shares(out, (side + f) * BINS));
  const [x, y] = [new Float32Array(SIZE), new Float32Array(SIZE)];
  for (let k = 0; k < ALL; k += 1) {
    const m = (SIZE - k) % SIZE;
    const [lr, li] = [((re[k] + re[m]) / 2) * a[k], ((im[k] - im[m]) / 2) * a[k]];
    const [rr, ri] = [((im[k] + im[m]) / 2) * b[k], ((re[m] - re[k]) / 2) * b[k]];
    x[k] = lr - ri; y[k] = li + rr;
    x[m] = lr + ri; y[m] = rr - li;
  }
  fft(x, y, true);
  const start = startOf(frame);
  for (let i = Math.max(0, -start); i < SIZE && start + i < voice.left.length; i += 1) {
    const w = hann[i] / 1.5; // 네 겹으로 겹친 hann² 의 합
    voice.left[start + i] += x[i] * w;
    voice.right[start + i] += y[i] * w;
  }
}

/** 높이마다 목소리의 몫 (0~1) */
function shares({ voice, music }, at) {
  const share = new Float32Array(ALL);
  let [highVoice, highAll] = [0, 1e-20];
  for (let k = 0; k < BINS; k += 1) {
    const [v, m] = [voice[at + k] ** 2, music[at + k] ** 2];
    share[k] = v / (v + m + 1e-20);
    if (k >= BINS - HIGH) { highVoice += v; highAll += v + m; }
  }
  share.fill(highVoice / highAll, BINS);
  return share;
}
