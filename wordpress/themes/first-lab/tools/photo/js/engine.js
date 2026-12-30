// 사진 속 글자·얼굴을 찾는 모델을 브라우저에서 돌리는 부품. 처음 한 번만 받음
import { zipLib } from '../../pdf/js/libs.js';

const at = (path) => new URL(`../../${path}`, import.meta.url).href;
const WASM = ['photo/vendor/onnxruntime-1.31.1/ort.wasm.gz.bin', 3.8e6];
const kept = new Map(); // 주소 → 푼 내용

async function take(path, tell) {
  const response = await fetch(at(path));
  if (!response.ok) throw new Error('Failed to fetch');
  const parts = [];
  for (const stream = response.body.getReader(); ;) {
    const { done, value } = await stream.read();
    if (done) break;
    parts.push(value);
    tell(value.length);
  }
  const packed = new Uint8Array(await new Blob(parts).arrayBuffer());
  const { gunzip } = await zipLib();
  return new Promise((ok, no) => { gunzip(packed, (e, out) => (e ? no(e) : ok(out))); });
}

/** files: [[주소, 크기], …] 를 한꺼번에 받아 풂. 이미 받은 것은 다시 받지 않음 */
export function takeAll(files, progress) {
  const missing = files.filter(([path]) => !kept.has(path));
  const all = missing.reduce((n, [, size]) => n + size, 0);
  let got = 0;
  for (const [path] of missing) {
    kept.set(path, take(path, (n) => { got += n; progress(Math.min(1, got / all)); }).catch((e) => { kept.delete(path); throw e; }));
  }
  return Promise.all(files.map(([path]) => kept.get(path)));
}

/** models: [[주소, 크기], …] → { ort, sessions } */
export async function engine(models, progress = () => {}) {
  const [ort, [wasm, ...bytes]] = await Promise.all([import(at('photo/vendor/onnxruntime-1.31.1/ort.js')), takeAll([WASM, ...models], progress)]);
  Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1, proxy: true }); // 따로 돌려서 화면이 멈추지 않게
  ort.env.logLevel = 'error';
  const sessions = [];
  for (const b of bytes) sessions.push(await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }));
  return { ort, sessions };
}
