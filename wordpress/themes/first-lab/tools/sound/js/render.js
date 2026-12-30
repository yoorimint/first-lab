// 소리 만들기: 조각들을 이어 몇 초씩 내놓음. 듣기와 저장이 같이 씀 (그래서 들은 대로 저장됨)
import { media } from '../../video/js/libs.js';
import { resample } from '../../video/js/resample.js';
import { valueAt } from '../../film/js/plan.js';
import { quieter } from './libs.js';
import { envelope, gainOf, loudness, timeline } from './plan.js';

export const RATE = 48000;
const FRAME = 480; // RNNoise 가 한 번에 듣는 양
const WARM = 0.5; // 잡음을 익히게 앞에서 미리 들려주는 길이(초)
const EDGE = 0.05; // 다시 재는(리샘플) 이음매를 없애려고 앞뒤로 더 읽는 길이(초)

/** 파일의 [from, to) 초 → [왼쪽, 오른쪽] (RATE). 없는 곳은 조용함 */
async function pull({ track, start }, from, to) {
  const { AudioBufferSink } = await media();
  const length = Math.max(1, Math.round((to - from) * RATE));
  const begin = Math.max(0, from - EDGE);
  let whole = null;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start + begin, start + to + EDGE)) {
    whole ??= new AudioBuffer({ length: Math.ceil((to + EDGE - begin) * buffer.sampleRate), numberOfChannels: Math.min(2, buffer.numberOfChannels), sampleRate: buffer.sampleRate });
    if (buffer.sampleRate !== whole.sampleRate) continue;
    const at = Math.round((timestamp - start - begin) * whole.sampleRate);
    const [skip, put] = [Math.max(0, -at), Math.max(0, at)];
    if (put >= whole.length || skip >= buffer.length) continue;
    for (let c = 0; c < whole.numberOfChannels; c += 1) whole.copyToChannel(buffer.getChannelData(c).subarray(skip, skip + whole.length - put), c, put);
  }
  if (!whole) return [new Float32Array(length), new Float32Array(length)];
  const lines = Array.from({ length: whole.numberOfChannels }, (_, c) => whole.getChannelData(c));
  const [left, right = left.slice()] = resample(lines, whole.sampleRate, RATE, (from - begin) * whole.sampleRate, length);
  return [left, right];
}

/** 이어서 부르면 앞의 상태를 이어 쓰는 잡음 줄이개. 모델은 480점 늦게 내놓으므로 그만큼 더 읽어 맞춤 */
async function cleaner(source) {
  const lib = await quieter();
  const box = lib._malloc(FRAME * 4);
  let [states, at] = [[], -1];
  const reset = () => { for (const s of states) lib._rnnoise_destroy(s); states = [0, 1].map(() => lib._rnnoise_create()); };
  function run(state, line) {
    const out = new Float32Array(line.length);
    for (let i = 0; i + FRAME <= line.length; i += FRAME) {
      const heap = lib.HEAPF32.subarray(box / 4, box / 4 + FRAME);
      for (let k = 0; k < FRAME; k += 1) heap[k] = line[i + k] * 32768;
      lib._rnnoise_process_frame(state, box, box);
      const back = lib.HEAPF32.subarray(box / 4, box / 4 + FRAME);
      for (let k = 0; k < FRAME; k += 1) out[i + k] = back[k] / 32768;
    }
    return out;
  }
  return {
    async pull(from, to) {
      const go = Math.abs(from - at) > 1e-6; // 이어지지 않는 곳
      if (go) reset();
      const warm = go ? Math.min(WARM, from) : 0;
      const size = Math.round((to - from) * RATE);
      const lead = Math.round(warm * RATE);
      const need = Math.ceil((lead + size + (go ? FRAME : 0)) / FRAME) * FRAME;
      const begin = go ? from - warm : from + FRAME / RATE;
      const lines = await pull(source, begin, begin + need / RATE);
      at = need === lead + size + (go ? FRAME : 0) ? to : -1;
      return lines.map((line, c) => run(states[c], line).subarray(go ? lead + FRAME : 0, (go ? lead + FRAME : 0) + size));
    },
    close() { for (const s of states) lib._rnnoise_destroy(s); lib._free(box); },
  };
}

/** 넘치는 소리를 부드럽게 눌러 줌 (앞을 조금 미리 보고). 처음 LOOK 점은 늦게 나옴 */
const LOOK = 240;
function limiter(TOP) {
  const hold = [new Float32Array(LOOK), new Float32Array(LOOK)];
  let [gain, first] = [1, true];
  return ([left, right], last) => {
    const more = last ? LOOK : 0;
    const all = [left, right].map((line, c) => { const w = new Float32Array(LOOK + line.length + more); w.set(hold[c]); w.set(line, LOOK); return w; });
    const n = left.length + more;
    const out = all.map(() => new Float32Array(n));
    const want = new Float32Array(n + LOOK); // 그 점이 요구하는 세기
    for (let i = 0; i < want.length; i += 1) { const top = Math.max(Math.abs(all[0][i] ?? 0), Math.abs(all[1][i] ?? 0)); want[i] = top > TOP ? TOP / top : 1; }
    const queue = []; // 앞 LOOK 점 가운데 가장 작은 세기
    for (let i = 0; i < want.length; i += 1) {
      while (queue.length && want[queue.at(-1)] >= want[i]) queue.pop();
      queue.push(i);
      const k = i - LOOK;
      if (k < 0) continue;
      if (queue[0] < k) queue.shift();
      const goal = want[queue[0]];
      gain = goal < gain ? Math.max(goal, gain - (gain - goal) * 0.03) : gain + (goal - gain) * 0.0001;
      for (let c = 0; c < 2; c += 1) out[c][k] = Math.max(-TOP, Math.min(TOP, all[c][k] * gain));
    }
    for (let c = 0; c < 2; c += 1) hold[c].set(all[c].subarray(all[c].length - LOOK - more, all[c].length - more));
    const cut = first ? LOOK : 0;
    first = false;
    return out.map((line) => line.subarray(cut));
  };
}

/** 전체 시각 from 부터 끝까지, chunk 초씩 [왼쪽, 오른쪽] 을 내놓음 */
export async function* render(work, sourceOf, { from = 0, chunk = 5 } = {}) {
  const { spans, total } = timeline(work);
  const whole = envelope(work, total);
  const cleaners = new Map();
  const press = limiter(work.level === 'even' ? 0.89 : 0.97); // 고르게 맞출 때는 유튜브·팟캐스트가 권하는 1dB 를 비움
  try {
    for (let a = from; a < total - 1e-6; a += chunk) {
      const b = Math.min(total, a + chunk);
      const size = Math.round((b - a) * RATE);
      const out = [new Float32Array(size), new Float32Array(size)];
      for (const [i, span] of spans.entries()) {
        const { part, start, end } = span;
        if (end <= a || start >= b) { if (end <= a) { cleaners.get(part.id)?.close(); cleaners.delete(part.id); } continue; }
        const source = sourceOf(part.key);
        const line = loudness(span, spans[i + 1], gainOf(work.level, source.loud));
        const [x, y] = [Math.max(a, start), Math.min(b, end)];
        const noisy = work.clean.includes(part.key);
        if (noisy && !cleaners.has(part.id)) cleaners.set(part.id, await cleaner(source));
        const [p, q] = [part.from + x - start, part.from + y - start];
        const sound = noisy ? await cleaners.get(part.id).pull(p, q) : await pull(source, p, q);
        const put = Math.round((x - a) * RATE);
        add(out, sound, put, a, line);
      }
      shape(out, a, whole);
      yield press(out, b >= total - 1e-6);
    }
  } finally { for (const one of cleaners.values()) one.close(); }
}
const STEP = 48; // 세기는 1000분의 1초마다 셈
function add(out, sound, put, a, line) {
  const n = Math.min(sound[0].length, out[0].length - put);
  for (let i = 0; i < n; i += STEP) {
    const [v, w] = [valueAt(line, a + (put + i) / RATE), valueAt(line, a + (put + i + STEP) / RATE)];
    for (let k = 0; k < STEP && i + k < n; k += 1) { const g = v + ((w - v) * k) / STEP; for (let c = 0; c < 2; c += 1) out[c][put + i + k] += sound[c][i + k] * g; }
  }
}
function shape(out, a, line) {
  if (line.every(([, v]) => v === 1)) return;
  for (let i = 0; i < out[0].length; i += STEP) {
    const [v, w] = [valueAt(line, a + i / RATE), valueAt(line, a + (i + STEP) / RATE)];
    for (let k = 0; k < STEP && i + k < out[0].length; k += 1) { const g = v + ((w - v) * k) / STEP; out[0][i + k] *= g; out[1][i + k] *= g; }
  }
}
export function toBuffer([left, right], mono = false) {
  const buffer = new AudioBuffer({ length: Math.max(1, left.length), numberOfChannels: mono ? 1 : 2, sampleRate: RATE });
  if (mono) { buffer.copyToChannel(left.map((v, i) => (v + right[i]) / 2), 0); return buffer; }
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  return buffer;
}
