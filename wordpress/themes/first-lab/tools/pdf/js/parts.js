// 큰 부품(AI 모델)을 처음 한 번만 받아 브라우저에 넣어 두고, 화면과 따로 도는 일꾼을 부림. 목소리·받아쓰기 도구가 같이 씀
import { zipLib } from './libs.js';

const LOST = '부품을 받다가 끊겼어요. 인터넷 연결을 보고 다시 눌러 주세요. 받은 데까지는 남아 있어요';

/** parts: { 이름: [gzip 조각 주소, …] }, weight: 내려받는 크기, store: 넣어 둘 칸 이름 '무리/판' (같은 무리의 옛 판은 지움) */
export function partsBox({ store, parts, weight }) {
  const files = Object.entries(parts).flatMap(([name, list]) => list.map((path, i) => ({ name, path, i })));
  const open = () => (globalThis.caches ? caches.open(store).catch(() => null) : null); // 비공개 창 등 못 쓰는 곳에서는 그냥 받음
  const family = store.slice(0, store.indexOf('/') + 1);

  /** 이미 받아 두었는지 */
  async function isReady() {
    const kept = await open();
    return Boolean(kept) && (await Promise.all(files.map(({ path }) => kept.match(path)))).every(Boolean);
  }

  /** 부품 전부 → { 이름: 압축을 푼 것 } */
  async function load(progress, signal) {
    const [{ gunzip }, kept] = await Promise.all([zipLib(), open()]);
    for (const name of await globalThis.caches?.keys().catch(() => []) ?? []) if (name.startsWith(family) && name !== store) caches.delete(name);
    let got = 0;
    const onPart = (n) => { got += n; progress(Math.min(1, got / weight)); };
    const packed = Object.fromEntries(Object.keys(parts).map((name) => [name, []]));
    const queue = files.map(({ name, path, i }) => async () => { packed[name][i] = await pull(path, kept, onPart, signal); });
    await Promise.all([1, 2, 3].map(async () => { while (queue.length) await queue.shift()(); }));
    const out = {};
    for (const name of Object.keys(parts)) {
      const whole = new Uint8Array(await new Blob(packed[name]).arrayBuffer());
      delete packed[name];
      out[name] = await new Promise((ok, no) => { gunzip(whole, { consume: true }, (e, data) => (e ? no(e) : ok(data))); });
    }
    return out;
  }
  return { isReady, load };
}

/** 우리 서버에 둔 파일만 받음 */
function at(path) {
  if (new URL(path, document.baseURI).origin !== new URL(import.meta.url).origin) throw new Error(LOST);
  return path;
}

async function pull(path, kept, onPart, signal) {
  const old = await kept?.match(path);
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
      await kept?.put(path, new Response(data)).catch(() => {}); // 저장 공간이 모자라면 다음에 또 받음
      return data;
    } catch (e) {
      onPart(-got);
      if (signal?.aborted || !left) throw signal?.aborted ? e : new Error(LOST);
    }
  }
}

/** 일꾼 수. 하나가 메모리를 400MB 쯤 써서 휴대폰은 하나만 */
export function crewSize(most = 3) {
  if (matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory ?? 8) < 8) return 1;
  return Math.max(1, Math.min(most, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
}

/** 일꾼 하나 → { worker, send(할 일): 답 } */
export function hire(file) {
  const worker = new Worker(file, { type: 'module' });
  const fail = '이 기기에서 돌리지 못했어요. 다른 창과 앱을 닫고 다시 하거나 PC에서 해 보세요';
  const send = (message) => new Promise((ok, no) => {
    worker.onmessage = ({ data }) => { if (data.failed) { console.warn(data.failed); no(new Error(fail)); } else ok(data.done); };
    worker.onerror = () => no(new Error(fail));
    worker.postMessage(message);
  });
  return { worker, send };
}
/** 일꾼 안에서는 import map 이 안 통해, 버전이 붙은 주소로 바꿔서 넘김 */
export const realUrl = (file) => import.meta.resolve?.(file) ?? file;

/** 놀고 있는 일꾼에게 차례로 맡김 → give((send) => …) */
export function lineUp(crew) {
  const free = [...crew];
  const waiting = [];
  const next = () => { while (free.length && waiting.length) waiting.shift()(free.pop()); };
  return async (work) => {
    const one = await new Promise((ok) => { waiting.push(ok); next(); });
    try { return await work(one.send); } finally { free.push(one); next(); }
  };
}
