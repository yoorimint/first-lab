// 사진에서 사람만 오리기 (MODNet 을 브라우저에서 돌림). 부품은 처음 한 번만 받음
import { partsBox } from '../../pdf/js/parts.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
export const WEIGHT = 9.8e6;
const box = partsBox({ store: 'fl-cards/modnet-1', weight: WEIGHT, parts: { wasm: [at(`${RUNTIME}/ort.wasm.gz.bin`)], person: [at('vendor/modnet-1.0.0/person.onnx.gz.bin')] } });
export const { isReady } = box;
const SHORT = 512; // 모델이 배운 짧은 변
let loading;

function cutter(progress) {
  loading ??= (async () => {
    const [ort, { wasm, person }] = await Promise.all([import(at(`${RUNTIME}/ort.js`)), box.load(progress)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1, proxy: true }); // 따로 돌려서 화면이 멈추지 않게
    ort.env.logLevel = 'error';
    return { ort, session: await ort.InferenceSession.create(person, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/** 사진(그림) → 사람만 남기고 둘레를 잘라 낸 그림 (cutOff: 사진 끝에 닿아 잘린 쪽). 사람이 없으면 null */
export async function cutPerson(photo, progress = () => {}) {
  const { ort, session } = await cutter(progress);
  const ratio = SHORT / Math.min(photo.width, photo.height);
  const [w, h] = [photo.width, photo.height].map((v) => Math.min(1536, Math.max(32, Math.round((v * ratio) / 32) * 32)));
  const small = canvasOf(w, h).getContext('2d', { willReadFrequently: true });
  small.imageSmoothingQuality = 'high';
  small.drawImage(photo, 0, 0, w, h);
  const { data } = small.getImageData(0, 0, w, h);
  const input = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i += 1) for (let c = 0; c < 3; c += 1) input[c * w * h + i] = data[i * 4 + c] / 127.5 - 1;
  const chance = Object.values(await session.run({ input: new ort.Tensor('float32', input, [1, 3, h, w]) }))[0].data;

  const mask = small.createImageData(w, h);
  let [left, top, right, bottom, sure] = [w, h, 0, 0, 0];
  for (let i = 0; i < w * h; i += 1) {
    mask.data[i * 4 + 3] = Math.max(0, Math.min(1, (chance[i] - 0.03) / 0.94)) * 255; // 아주 옅은 얼룩은 지움
    if (chance[i] < 0.5) continue;
    sure += 1;
    const [x, y] = [i % w, Math.floor(i / w)];
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (sure < w * h * 0.01) return null;
  small.putImageData(mask, 0, 0);
  const [sx, sy] = [photo.width / w, photo.height / h];
  const [x, y] = [Math.max(0, left - 3) * sx, Math.max(0, top - 3) * sy];
  const out = canvasOf(Math.ceil(Math.min(w, right + 4) * sx - x), Math.ceil(Math.min(h, bottom + 4) * sy - y));
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small.canvas, -x, -y, photo.width, photo.height);
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(photo, -x, -y);
  out.cutOff = { left: left < 3, top: top < 3, right: right > w - 4, bottom: bottom > h - 4 };
  return out;
}
