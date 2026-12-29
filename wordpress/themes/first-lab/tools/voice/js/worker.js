// 화면과 따로 도는 일꾼. 문장을 받아 소리를 돌려줌
let say;

const jobs = {
  /** speaker·runtime: 불러올 js 주소 (일꾼 안에서는 import map 이 안 통해 주소를 받아 씀) */
  async load({ speaker, runtime, wasm, models, alphabet }) {
    const [{ openVoice }, ort] = await Promise.all([import(speaker), import(runtime)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    say = await openVoice(ort, models, alphabet);
  },
  say: ({ text, style, ...how }) => say(text, style, how),
};

onmessage = async ({ data: { job, ...rest } }) => {
  try {
    const done = await jobs[job](rest);
    postMessage({ done }, done ? [done.buffer] : []);
  } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
