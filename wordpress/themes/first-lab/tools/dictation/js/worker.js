// 화면과 따로 도는 일꾼. 소리 토막을 받아 낱말을 돌려줌
let hear;

const jobs = {
  /** ear·runtime: 불러올 js 주소 (일꾼 안에서는 import map 이 안 통해 주소를 받아 씀) */
  async load({ ear, runtime, wasm, model, info }) {
    const [{ openEar }, ort] = await Promise.all([import(ear), import(runtime)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    hear = await openEar(ort, model, info);
  },
  hear: ({ wave, language }) => hear(wave, language),
};

onmessage = async ({ data: { job, ...rest } }) => {
  try { postMessage({ done: await jobs[job](rest) }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
