// 화면과 따로 도는 일꾼. 소리 토막을 받아 잡음을 걷어 낸 토막을 돌려줌
let clean;

const jobs = {
  /** core·runtime: 불러올 js 주소 (일꾼 안에서는 import map 이 안 통해 주소를 받아 씀) */
  async load({ core, runtime, wasm, models }) {
    const [{ openCleaner }, ort] = await Promise.all([import(core), import(runtime)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    clean = await openCleaner(ort, models);
  },
  clean: ({ sides }) => clean(sides),
};

onmessage = async ({ data: { job, ...rest } }) => {
  try { postMessage({ done: await jobs[job](rest) }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
