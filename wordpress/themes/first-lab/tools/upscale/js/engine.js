// 일꾼들을 부려 사진 한 장을 다듬음. 그래픽 칩(WebGPU)이 되면 그것으로, 안 되면 일꾼 여럿이 나눠 함
import { takeAll } from '../../photo/js/engine.js';
import { cutTile, looksRight, TILE, tileImage, tilesOf, TIMES } from './tiles.js';

const at = (path) => new URL(`../../${path}`, import.meta.url).href;
const ORT = 'photo/vendor/onnxruntime-1.31.1/';
const LIBRARY = { gpu: { js: `${ORT}ort.webgpu.js`, wasm: [`${ORT}ort.webgpu.wasm.gz.bin`, 7.1e6] }, cpu: { js: `${ORT}ort.js`, wasm: [`${ORT}ort.wasm.gz.bin`, 3.8e6] } };
const MODELS = { photo: ['upscale/vendor/realesrgan-0.2.5/photo.onnx.gz.bin', 2.28e6], drawing: ['upscale/vendor/realesrgan-0.2.5/drawing.onnx.gz.bin', 1.17e6] };
const HANDS = Math.min(4, Math.max(1, Math.ceil((navigator.hardwareConcurrency || 2) / 2))); // 일꾼 수. 절반은 다른 일을 하게 남김

class Hand {
  constructor() {
    this.waiting = new Map();
    this.count = 0;
    const file = at('upscale/js/worker.js');
    this.worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
    this.worker.onmessage = ({ data }) => { const { ok, no } = this.waiting.get(data.id) ?? {}; this.waiting.delete(data.id); if (data.failed) no?.(new Error(data.failed)); else ok?.(data); };
    this.worker.onerror = (e) => { for (const { no } of this.waiting.values()) no(new Error(e.message || '일꾼이 멈춤')); this.waiting.clear(); };
  }
  ask(act, args, move = []) {
    this.count += 1;
    const id = this.count;
    return new Promise((ok, no) => { this.waiting.set(id, { ok, no }); this.worker.postMessage({ id, act, ...args }, move); });
  }
  stop() { this.worker.terminate(); for (const { no } of this.waiting.values()) no(new Error('그만')); }
}

let crew = null; // { kind, engine, hands }
let noGpu = !navigator.gpu;
async function hire(kind, progress) {
  if (crew?.kind === kind) return crew;
  fire();
  for (const engine of noGpu ? ['cpu'] : ['gpu', 'cpu']) {
    const hands = [];
    try {
      if (engine === 'gpu' && !(await navigator.gpu.requestAdapter().catch(() => null))) { noGpu = true; continue; } // 큰 부품을 헛받지 않게 먼저 봄
      const { js, wasm } = LIBRARY[engine];
      const [part, model] = await takeAll([wasm, MODELS[kind]], progress);
      hands.push(...Array.from({ length: engine === 'gpu' ? 1 : HANDS }, () => new Hand()));
      await Promise.all(hands.map((hand) => hand.ask('load', { library: at(js), wasm: part, model, gpu: engine === 'gpu' })));
      crew = { kind, engine, hands };
      return crew;
    } catch (e) {
      for (const hand of hands) hand.stop();
      if (engine === 'cpu') throw e;
      console.warn(e);
      noGpu = true;
    }
  }
  throw new Error('돌릴 수 없음');
}
/** 하던 일을 그만두고 일꾼을 보냄. 다음에 다시 부름 */
export function fire() { crew?.hands.forEach((hand) => hand.stop()); crew = null; }

/** 쓸 수 있는 방법: 'gpu' | 'cpu' */
export async function ready(kind, progress = () => {}) { return (await hire(kind, progress)).engine; }

/** picture(ImageData) → 조각이 될 때마다 done({ image, x, y, share }) 를 부름. still(): 그만두려면 false */
export async function refine(kind, picture, { done, still }) {
  const { engine, hands } = await hire(kind);
  const tiles = tilesOf(picture.width, picture.height);
  let [next, made] = [0, 0];
  const work = async (hand) => {
    while (next < tiles.length && still()) {
      const n = next;
      next += 1;
      const tile = tiles[n];
      const piece = cutTile(picture, tile);
      const { input, output } = await hand.ask('run', { input: piece, side: TILE }, [piece.buffer]);
      if (!still()) return;
      if (n === 0 && !looksRight(input, output)) throw new Error('엉뚱한 값');
      made += 1;
      done({ image: tileImage(output, tile), x: tile.x * TIMES, y: tile.y * TIMES, share: made / tiles.length });
    }
  };
  try { await Promise.all(hands.map(work)); } catch (e) {
    fire();
    if (engine === 'gpu') { noGpu = true; e.again = true; } // 부른 쪽이 그래픽 칩 없이 다시 하게
    throw e;
  }
}
