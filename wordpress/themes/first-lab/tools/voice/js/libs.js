// 목소리 부품: 처음 한 번만 받아 브라우저에 넣어 두고, 일꾼들에게 나눠 줌. 버전을 올리면 여기 주소만 바꾼다.
import { zipLib } from '../../pdf/js/libs.js';
import { styleAt } from './speak.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const MODEL = 'vendor/supertonic-3.0.0';
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
const PARTS = { wasm: [`${RUNTIME}/ort.wasm.gz.bin`], length: [0], letters: [0], voice: [0, 1, 2, 3, 4], wave: [0, 1, 2] };
const FILES = Object.entries(PARTS).flatMap(([name, list]) => list.map((p) => [name, typeof p === 'number' ? `${MODEL}/${name}-${p}.gz.bin` : p]));
export const WEIGHT = 73e6; // 내려받는 크기 (안내·진행 막대용)
const STORE = `fl-voice-${MODEL}`;
const LOST = '부품을 받다가 끊겼어요. 인터넷 연결을 보고 다시 눌러 주세요. 받은 데까지는 남아 있어요';

/* ---------- 받기 ---------- */
const store = () => (globalThis.caches ? caches.open(STORE).catch(() => null) : null); // 비공개 창 등 못 쓰는 곳에서는 그냥 받음

/** 이미 받아 두었는지 */
export async function isReady() {
  const kept = await store();
  return Boolean(kept) && (await Promise.all(FILES.map(([, path]) => kept.match(at(path))))).every(Boolean);
}

async function pull(path, kept, onPart, signal) {
  const old = await kept?.match(at(path));
  if (old) { const data = new Uint8Array(await old.arrayBuffer()); onPart(data.length); return data; }
  for (let left = 2; ; left -= 1) {
    let got = 0;
    try {
      const answer = await fetch(at(path), { signal });
      if (!answer.ok) throw new Error(LOST);
      const parts = [];
      const reader = answer.body.getReader();
      for (let step = await reader.read(); !step.done; step = await reader.read()) { parts.push(step.value); got += step.value.length; onPart(step.value.length); }
      const data = new Uint8Array(await new Blob(parts).arrayBuffer());
      await kept?.put(at(path), new Response(data)).catch(() => {}); // 저장 공간이 모자라면 다음에 또 받음
      return data;
    } catch (e) {
      onPart(-got);
      if (signal?.aborted || !left) throw signal?.aborted ? e : new Error(LOST);
    }
  }
}

/** 부품 전부 → { wasm, length, letters, voice, wave } (압축을 푼 것) */
async function parts(progress, signal) {
  const [{ gunzip }, kept] = await Promise.all([zipLib(), store()]);
  for (const name of await globalThis.caches?.keys().catch(() => []) ?? []) if (name.startsWith('fl-voice-') && name !== STORE) caches.delete(name);
  let got = 0;
  const onPart = (n) => { got += n; progress(Math.min(1, got / WEIGHT)); };
  const packed = {};
  const queue = FILES.map(([name, path], i) => async () => { (packed[name] ??= [])[FILES.slice(0, i).filter(([n]) => n === name).length] = await pull(path, kept, onPart, signal); });
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await queue.shift()(); }));
  const out = {};
  for (const name of Object.keys(PARTS)) {
    const whole = new Uint8Array(await new Blob(packed[name]).arrayBuffer());
    delete packed[name];
    out[name] = await new Promise((ok, no) => { gunzip(whole, { consume: true }, (e, data) => (e ? no(e) : ok(data))); });
  }
  return out;
}

/* ---------- 일꾼 ---------- */
/** 일꾼 수. 하나가 메모리를 400MB 쯤 써서 휴대폰은 하나만 */
function crew() {
  if (matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) < 8) return 1;
  return Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

let team = null;
/** 읽어 주는 이들 → { say(글, 목소리 이름, { speed, seed, dropped }) }. 한 번 열면 계속 씀. dropped() 가 참이 되면 차례가 와도 건너뛰고 null */
export async function speakers(progress, signal) {
  if (team) return team;
  const [{ wasm, ...models }, { voices, letters }, styles] = await Promise.all([parts(progress, signal), fetch(at(`${MODEL}/model.json`)).then((r) => r.json()), fetch(at(`${MODEL}/voices.bin`)).then((r) => r.arrayBuffer())]);
  const url = (path) => { const file = at(path); return import.meta.resolve?.(file) ?? file; };
  const free = Array.from({ length: crew() }, () => hire(url('js/worker.js')));
  try {
    for (const { send } of free) await send({ job: 'load', speaker: url('js/speak.js'), runtime: at(`${RUNTIME}/ort.js`), wasm, models, alphabet: letters }); // 하나씩 열어 메모리가 한꺼번에 몰리지 않게
  } catch (e) { free.forEach(({ worker }) => worker.terminate()); throw e; }
  const waiting = [];
  const next = () => { while (free.length && waiting.length) waiting.shift()(free.pop()); };
  const bytes = new Uint8Array(styles);
  team = {
    async say(text, voice, { speed, seed, dropped = () => false }) {
      const one = await new Promise((ok) => { waiting.push(ok); next(); });
      try { return dropped() ? null : await one.send({ job: 'say', text, style: styleAt(bytes, voices.indexOf(voice)), speed, seed }); } finally { free.push(one); next(); }
    },
  };
  return team;
}

function hire(file) {
  const worker = new Worker(file, { type: 'module' });
  const fail = '이 기기에서 돌리지 못했어요. 다른 창과 앱을 닫고 다시 하거나 PC에서 해 보세요';
  const send = (message) => new Promise((ok, no) => {
    worker.onmessage = ({ data }) => { if (data.failed) { console.warn(data.failed); no(new Error(fail)); } else ok(data.done); };
    worker.onerror = () => no(new Error(fail));
    worker.postMessage(message);
  });
  return { worker, send };
}

export const sampleOf = (voice) => at(`samples/${voice}.mp3`);
