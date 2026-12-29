// 큰 부품은 쓸 때만 불러온다. 버전을 올리면 여기 주소만 바꾼다.
import { zipLib } from '../../pdf/js/libs.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const once = (load) => { let p; return (...args) => (p ??= load(...args).catch((e) => { p = null; throw e; })); };
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
const BRAINS = 'vendor/spleeter-2stems-1.4.0';
const SHAPE = [2, 1, 512, 1024];
const WEIGHT = 20.5e6; // 내려받는 전체 크기 (진행 막대용)

/** 목소리·반주 모델을 일꾼 둘에게 맡김 → { run(크기 그림) → { voice, music }, close }. 둘이 같이 돌아 두 배쯤 빠름. 메모리를 많이 쓰므로 다 쓰면 close */
export async function splitter(progress) {
  let got = 0;
  const pull = async (path) => bytes(await fetch(at(path)), (n) => { got += n; progress(Math.min(1, got / WEIGHT)); });
  const [{ gunzip }, ...packed] = await Promise.all([zipLib(), pull(`${RUNTIME}/ort.wasm.gz.bin`), pull(`${BRAINS}/voice.onnx.gz.bin`), pull(`${BRAINS}/music.onnx.gz.bin`)]);
  const [wasm, ...brains] = await Promise.all(packed.map((p) => new Promise((ok, no) => { gunzip(p, (e, out) => (e ? no(e) : ok(out))); })));
  const team = brains.map(hire);
  const close = () => team.forEach(({ worker }) => worker.terminate());
  try { await Promise.all(team.map(({ send }, i) => send({ job: 'load', ort: at(`${RUNTIME}/ort.js`), wasm, brain: brains[i] }))); } catch (e) { close(); throw e; }
  return {
    close,
    async run(seen) {
      const [voice, music] = await Promise.all(team.map(({ send }) => send({ job: 'run', seen, shape: SHAPE })));
      return { voice, music };
    },
  };
}

/** 일꾼 하나. send(일) 은 끝나면 결과를 줌 */
function hire() {
  const file = new URL('./worker.js', import.meta.url).href;
  const worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
  const fail = '이 기기에서 돌리지 못했어요. 다른 창을 닫고 다시 하거나 PC에서 해 보세요';
  const send = (message) => new Promise((ok, no) => {
    worker.onmessage = ({ data }) => { if (data.failed) { console.warn(data.failed); no(new Error(fail)); } else ok(data.done); };
    worker.onerror = () => no(new Error(fail));
    worker.postMessage(message);
  });
  return { worker, send };
}

async function bytes(answer, onPart) {
  if (!answer.ok) throw new Error('필요한 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요');
  const parts = [];
  const reader = answer.body.getReader();
  for (let step = await reader.read(); !step.done; step = await reader.read()) { parts.push(step.value); onPart(step.value.length); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** 빠르기는 두고 키만 바꾸는 부품 */
export const stretcher = once(async () => (await import(at('vendor/signalsmith-stretch-1.3.2/stretch.js'))).default);
export const sample = async () => new File([await bytes(await fetch(at('images/sample.mp3')), () => {})], '예시.mp3', { type: 'audio/mpeg' });
