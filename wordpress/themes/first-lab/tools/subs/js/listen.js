// 영상 → 사람 말이 들리는 때. 부품을 받고 일꾼을 부리는 일
import { hire, partsBox, realUrl } from '../../pdf/js/parts.js';
import { openSource } from '../../dictation/js/source.js';
import { STEP } from './match.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
const TICK = 512 / 16000; // 모델이 내놓는 한 칸 (초)
export const WEIGHT = 5e6; // 내려받는 크기
const box = partsBox({
  store: 'fl-subs/silero-vad-6.3', weight: WEIGHT,
  parts: { wasm: [at(`${RUNTIME}/ort.wasm.gz.bin`)], model: [at('vendor/silero-vad-6.3.0/voice.gz.bin')] },
});
export const sample = async (name) => (await fetch(at(`images/${name}`))).blob();

async function worker(more = {}) {
  const one = hire(realUrl(at('js/worker.js')));
  try { await one.send({ job: 'load', fit: realUrl(at('js/match.js')), ...more }); } catch (e) { one.worker.terminate(); throw e; }
  return one;
}

/** 자막을 말소리 자취에 맞춤 (계산이 몇 초 걸려 일꾼이 함) */
export async function fit(voice, cues) {
  const { worker: made, send } = await worker();
  try { return await send({ job: 'match', voice, cues: cues.map(({ from, to }) => ({ from, to })) }); } finally { made.terminate(); }
}

/** 영상·소리 파일 → { voice: STEP 초마다 말소리일 가능성, cut: 중간에 끊긴 파일인지 }. 그만두면 null */
export async function voiceIn(file, { onProgress, signal }) {
  const { wasm, model } = await box.load((r) => onProgress(0, r), signal);
  const source = await openSource(file);
  const { worker: made, send } = await worker({ ear: realUrl(at('js/hear.js')), runtime: at(`${RUNTIME}/ort.js`), wasm, model });
  const heard = [];
  let done = 0;
  try {
    let job = null; // 푸는 일과 듣는 일을 겹쳐서 함
    for await (const wave of source.chunks()) {
      if (signal.aborted) return null;
      if (job) heard.push(await job);
      done += wave.length / 16000;
      onProgress(Math.min(1, done / source.seconds), 1);
      job = send({ job: 'hear', wave });
    }
    if (job) heard.push(await job);
    heard.push(await send({ job: 'hear', wave: new Float32Array(0), last: true }));
  } finally { made.terminate(); }
  const ticks = new Float32Array(heard.reduce((n, a) => n + a.length, 0));
  heard.reduce((n, a) => { ticks.set(a, n); return n + a.length; }, 0);
  const voice = Float32Array.from({ length: Math.floor((ticks.length * TICK) / STEP) }, (_, i) => {
    const spot = Math.max(0, ((i + 0.5) * STEP) / TICK - 0.5);
    const [a, more] = [Math.floor(spot), spot % 1];
    return ticks[a] * (1 - more) + (ticks[a + 1] ?? ticks[a]) * more;
  });
  return { voice, cut: done < source.seconds * 0.9 };
}

/** 싱크가 맞는 다른 자막 → 말소리 자취처럼 */
export function voiceOf(cues) {
  const voice = new Float32Array(Math.ceil(Math.max(...cues.map(({ to }) => to)) / STEP) + 1);
  for (const { from, to } of cues) voice.fill(1, Math.max(0, Math.round(from / STEP)), Math.round(to / STEP));
  return voice;
}
