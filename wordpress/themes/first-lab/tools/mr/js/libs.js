// 큰 부품은 쓸 때만 불러온다. 버전을 올리면 여기 주소만 바꾼다.
import { zipLib } from '../../pdf/js/libs.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const once = (load) => { let p; return (...args) => (p ??= load(...args).catch((e) => { p = null; throw e; })); };
const MODEL = 'vendor/scnet-1.0.0';
const WEIGHT = 9.7e6; // 내려받는 크기 (진행 막대용)

/** 일꾼 수. 많을수록 빠르지만 하나가 메모리를 250MB 쯤 씀 */
const crew = () => {
  const cores = navigator.hardwareConcurrency || 2;
  return matchMedia('(pointer: coarse)').matches ? Math.min(2, cores) : Math.min(6, cores);
};

/** 목소리를 골라내는 일꾼들 → { workers: takeVoice 에 줄 함수들, close }. 메모리를 많이 쓰므로 다 쓰면 close */
export async function splitter(progress) {
  let got = 0;
  const pull = async (path) => bytes(await fetch(at(`${MODEL}/${path}`)), (n) => { got += n; progress(Math.min(1, got / WEIGHT)); });
  const [{ gunzip }, packed, fast, plain] = await Promise.all([zipLib(), pull('weights.gz.bin'), pull('scnet-relaxed.wasm'), pull('scnet-simd.wasm')]);
  const weights = await new Promise((ok, no) => { gunzip(packed, (e, out) => (e ? no(e) : ok(out))); });
  const engine = WebAssembly.validate(fast) ? fast : plain; // 새 브라우저는 더 빠른 것으로
  const team = Array.from({ length: crew() }, hire);
  const close = () => team.forEach(({ worker }) => worker.terminate());
  try { await Promise.all(team.map(({ send }) => send({ job: 'load', engine, weights }))); } catch (e) { close(); throw e; }
  return { close, workers: team.map(({ send }) => (left, right, tick) => send({ job: 'run', left, right }, tick)) };
}

/** 일꾼 하나. send(일) 은 끝나면 결과를 줌 */
function hire() {
  const file = new URL('./worker.js', import.meta.url).href;
  const worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
  const fail = '이 기기에서 돌리지 못했어요. 다른 창을 닫고 다시 하거나 PC에서 해 보세요';
  const send = (message, tick) => new Promise((ok, no) => {
    worker.onmessage = ({ data }) => { if ('part' in data) tick?.(data.part); else if (data.failed) { console.warn(data.failed); no(new Error(fail)); } else ok(data.done); };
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
