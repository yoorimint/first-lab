// 지우개 모델을 받아 일꾼에게 맡김. 그래픽 칩(WebGPU)이 되면 그것으로, 안 되면 그냥 함
import { takeAll } from '../../photo/js/engine.js';

const at = (path) => new URL(`../../${path}`, import.meta.url).href;
const ORT = 'photo/vendor/onnxruntime-1.31.1/';
const LIBRARY = { gpu: { js: `${ORT}ort.webgpu.js`, wasm: [`${ORT}ort.webgpu.wasm.gz.bin`, 7.1e6] }, cpu: { js: `${ORT}ort.js`, wasm: [`${ORT}ort.wasm.gz.bin`, 3.8e6] } };
const HOME = 'erase/vendor/lama-1.0.0/';
const MODEL = [[`${HOME}weights.bin.gz.bin`, 45.2e6], [`${HOME}graph-256.onnx.gz.bin`, 0.2e6], [`${HOME}graph-512.onnx.gz.bin`, 0.2e6]];
export const [QUICK, FINE] = [256, 512];

let hand = null; // { worker, waiting, engine }
let hiring = null;
let noGpu = !navigator.gpu;
let count = 0;

function start() {
  const file = at('erase/js/worker.js');
  const worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
  const waiting = new Map();
  worker.onmessage = ({ data }) => { const { ok, no } = waiting.get(data.id) ?? {}; waiting.delete(data.id); if (data.failed) no?.(new Error(data.failed)); else ok?.(data); };
  worker.onerror = (e) => { for (const { no } of waiting.values()) no(new Error(e.message || '일꾼이 멈춤')); waiting.clear(); };
  return { worker, waiting };
}
function ask({ worker, waiting }, act, args, move = []) {
  count += 1;
  const id = count;
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, act, ...args }, move); });
}
const end = ({ worker, waiting }) => { worker.terminate(); for (const { no } of waiting.values()) no(Object.assign(new Error('그만'), { stopped: true })); waiting.clear(); };

async function hire(progress) {
  for (const engine of noGpu ? ['cpu'] : ['gpu', 'cpu']) {
    if (engine === 'gpu' && !(await navigator.gpu.requestAdapter().catch(() => null))) { noGpu = true; continue; } // 큰 부품을 헛받지 않게 먼저 봄
    const { js, wasm } = LIBRARY[engine];
    const [part, weights, quick, fine] = await takeAll([wasm, ...MODEL], progress);
    const made = start();
    try {
      await ask(made, 'load', { library: at(js), wasm: part, weights, graphs: { [QUICK]: quick, [FINE]: fine }, gpu: engine === 'gpu', n: QUICK });
      hand = { ...made, engine };
      return engine;
    } catch (e) {
      end(made);
      if (engine === 'cpu') throw e;
      console.warn(e);
      noGpu = true;
    }
  }
  throw new Error('돌릴 수 없음');
}
/** 모델을 받아 준비함 → 'gpu' | 'cpu'. 여러 번 불러도 한 번만 받음 */
let tell = () => {};
export function ready(progress = () => {}) {
  tell = progress;
  if (hand) return Promise.resolve(hand.engine);
  hiring ??= hire((r) => tell(r)).finally(() => { hiring = null; });
  return hiring;
}
/** 하던 일을 그만둠. 다음에 다시 준비됨 */
export function stop() { if (hand) end(hand); hand = null; }

/** 네모 하나를 채움 → { x, y, w, h, data }. 그래픽 칩이 틀리면 그냥 다시 함 */
export async function fill(make) {
  const engine = await ready(tell);
  const { move, ...args } = make(engine);
  try { return await ask(hand, 'run', args, move); } catch (e) {
    if (e.stopped || engine !== 'gpu') { if (!e.stopped) stop(); throw e; }
    console.warn(e);
    noGpu = true;
    stop();
    return fill(make);
  }
}
