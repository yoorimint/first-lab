// 화면과 따로 도는 일꾼: 소리에서 말이 들리는 때 찾기, 자막 맞추기 계산
let hear;
let match;

const jobs = {
  /** ear·fit·runtime: 불러올 js 주소 (일꾼 안에서는 import map 이 안 통해 주소를 받아 씀) */
  async load({ fit, ear, runtime, wasm, model }) {
    ({ match } = await import(fit));
    if (!ear) return;
    const [{ openEar }, ort] = await Promise.all([import(ear), import(runtime)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    hear = await openEar(ort, model);
  },
  hear: ({ wave, last }) => hear(wave, last),
  match: ({ voice, cues }) => match(voice, cues),
};

onmessage = async ({ data: { job, ...rest } }) => {
  try { postMessage({ done: await jobs[job](rest) }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
