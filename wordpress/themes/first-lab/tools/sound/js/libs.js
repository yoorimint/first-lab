// 큰 부품은 쓸 때만 불러온다
const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
let ready = null;

/** 말소리에서 잡음을 덜어 내는 작은 모델 (RNNoise). 48000Hz, 한 번에 480점 */
export function quieter() {
  ready ??= (async () => {
    const [{ default: create }, wasmBinary] = await Promise.all([import(at('rnnoise-wasm-0.2.1/rnnoise.js')), fetch(at('rnnoise-wasm-0.2.1/rnnoise.wasm')).then((r) => { if (!r.ok) throw new Error('잡음 줄이는 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요'); return r.arrayBuffer(); })]);
    return create({ wasmBinary });
  })().catch((e) => { ready = null; throw e; });
  return ready;
}
