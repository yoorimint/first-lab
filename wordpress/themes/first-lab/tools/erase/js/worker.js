// 모델을 돌리고 사진에 맞게 채우는 일꾼. 화면이 멈추지 않게 따로 돌림
import { grow } from './area.js';
import { fillIn } from './fill.js';

let ort = null;
let kit = null; // { graphs, weights, gpu }
const sessions = new Map(); // 칸 수 → 모델

const WEIGHTS = 'weights.bin'; // 설계도에 적힌 가중치 파일 이름
async function sessionOf(n) {
  if (!sessions.has(n)) sessions.set(n, await ort.InferenceSession.create(kit.graphs[n], { executionProviders: [kit.gpu ? 'webgpu' : 'wasm'], graphOptimizationLevel: 'all', externalData: [{ path: WEIGHTS, data: kit.weights }] }));
  return sessions.get(n);
}
const ACTS = {
  async load({ library, wasm, graphs, weights, gpu, n }) {
    if (gpu) {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter || adapter.info?.isFallbackAdapter) throw new Error('그래픽 칩 없음');
    }
    ort = await import(library);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    kit = { graphs, weights, gpu };
    await sessionOf(n);
    return {};
  },
  /** big: 네모 자리의 사진, small: n×n 으로 줄인 것, hole: 지울 칸, wait: 아직 안 지운 다른 묶음의 칸 */
  async run({ big, side, small, hole, wait, n }) {
    const session = await sessionOf(n);
    const all = n * n;
    const blind = grow(hole, n, Math.round(n / 85) + 1); // 덜 칠한 테두리의 색이 배경으로 번지지 않게 모델에게는 조금 넓게 가림. 사진에서 바꾸는 것은 칠한 곳과 거기서 이어지는 테두리만
    const [image, mask] = [new Float32Array(all * 3), new Float32Array(all)];
    for (let i = 0; i < all; i += 1) { mask[i] = blind[i] || wait[i] ? 1 : 0; for (let c = 0; c < 3; c += 1) image[c * all + i] = small[i * 4 + c] / 255; }
    const { output } = await session.run({ image: new ort.Tensor('float32', image, [1, 3, n, n]), mask: new ort.Tensor('float32', mask, [1, 1, n, n]) });
    const out = await output.getData();
    checkSame(out, image, mask);
    const { x, y, w, h, data } = fillIn({ big, side, small, out, hole, wait, n });
    output.dispose?.();
    return { x, y, w, h, data };
  },
};
/** 그래픽 칩이 엉뚱한 값을 내는지: 안 지울 곳은 넣은 그림과 비슷해야 함 */
function checkSame(out, image, mask) {
  const all = mask.length;
  let [sum, count] = [0, 0];
  for (let i = 0; i < all; i += 7) if (!mask[i]) { sum += Math.abs(out[i] - image[i] * 255); count += 1; }
  if (!(count === 0 || sum / count < 14)) throw new Error('엉뚱한 값');
}

onmessage = async ({ data: { id, act, ...args } }) => {
  try {
    const got = await ACTS[act](args);
    postMessage({ id, ...got }, got.data ? [got.data.buffer] : []);
  } catch (e) { postMessage({ id, failed: String(e?.message ?? e) }); }
};
