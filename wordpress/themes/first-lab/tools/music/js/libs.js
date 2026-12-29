// 큰 부품은 쓸 때만 불러온다. 버전을 올리면 여기 주소만 바꾼다.
import { zipLib } from '../../pdf/js/libs.js';
import { model } from './listen.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const once = (load) => { let p; return () => (p ??= load().catch((e) => { p = null; throw e; })); };
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀

/** 소리를 듣는 모델 → run(소리) */
export const listener = once(async () => {
  const [ort, { gunzip }, ...packed] = await Promise.all([
    import(at(`${RUNTIME}/ort.js`)), zipLib(),
    fetch(at(`${RUNTIME}/ort.wasm.gz.bin`)).then(bytes), fetch(at('vendor/basic-pitch-0.4.0/listen.onnx.gz.bin')).then(bytes),
  ]);
  const [wasm, brain] = await Promise.all(packed.map((p) => new Promise((ok, no) => { gunzip(p, (e, out) => (e ? no(e) : ok(out))); })));
  Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1, proxy: true }); // 따로 돌려서 화면이 멈추지 않게
  ort.env.logLevel = 'error';
  return model(ort, brain);
});

async function bytes(answer) {
  if (!answer.ok) throw new Error('필요한 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요');
  return new Uint8Array(await answer.arrayBuffer());
}

/** 악보를 그리는 부품 (옛날 방식이라 script 로 부름) */
export const drawer = once(() => new Promise((ok, no) => {
  const tag = Object.assign(document.createElement('script'), { src: at('vendor/abcjs-6.7.3/abcjs.js'), onload: () => ok(window.ABCJS), onerror: () => { tag.remove(); no(new Error('필요한 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요')); } });
  document.head.append(tag);
}));

export const sample = async () => new File([await fetch(at('images/sample.m4a')).then(bytes)], '예시.m4a', { type: 'audio/mp4' });
