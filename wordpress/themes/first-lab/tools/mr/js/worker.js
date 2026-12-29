// 화면과 따로 도는 일꾼. 모델 하나를 맡아 크기 그림을 받고 결과를 돌려줌
let session;
let Tensor;

const jobs = {
  async load({ ort: url, wasm, brain }) {
    const ort = await import(url);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    session = await ort.InferenceSession.create(brain, { executionProviders: ['wasm'] });
    Tensor = ort.Tensor;
  },
  async run({ seen, shape }) {
    const out = await session.run({ [session.inputNames[0]]: new Tensor('float32', seen, shape) });
    return out[session.outputNames[0]].data.slice();
  },
};

onmessage = async ({ data: { job, ...rest } }) => {
  try {
    const done = await jobs[job](rest);
    postMessage({ done }, done ? [done.buffer] : []);
  } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
