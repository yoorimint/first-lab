// 모델을 돌리는 일꾼. 화면이 멈추지 않게 따로 돌림
let session = null;
let ort = null;

const ACTS = {
  async load({ library, wasm, model, gpu }) {
    if (gpu) {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter || adapter.info?.isFallbackAdapter) throw new Error('그래픽 칩 없음');
    }
    ort = await import(library);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    session = await ort.InferenceSession.create(model, { executionProviders: [gpu ? 'webgpu' : 'wasm'], graphOptimizationLevel: 'all' });
    return {};
  },
  async run({ input, side }) {
    const { y } = await session.run({ x: new ort.Tensor('float32', input, [1, 3, side, side]) });
    const output = Float32Array.from(await y.getData());
    y.dispose?.();
    return { input, output };
  },
};

onmessage = async ({ data: { id, act, ...args } }) => {
  try {
    const got = await ACTS[act](args);
    postMessage({ id, ...got }, Object.values(got).map((v) => v.buffer));
  } catch (e) { postMessage({ id, failed: String(e?.message ?? e) }); }
};
