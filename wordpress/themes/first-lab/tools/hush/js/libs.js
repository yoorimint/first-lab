// 잡음 없애는 부품. 버전을 올리면 여기 주소만 바꾼다.
import { crewSize, hire, lineUp, partsBox, realUrl } from '../../pdf/js/parts.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
const MODEL = 'vendor/deepfilternet-3.0.0';
export const WEIGHT = 11.4e6; // 내려받는 크기 (안내·진행 막대용)
const box = partsBox({
  store: 'fl-hush/deepfilternet-3', weight: WEIGHT,
  parts: { wasm: [at(`${RUNTIME}/ort.wasm.gz.bin`)], enc: [at(`${MODEL}/enc.gz.bin`)], erb: [at(`${MODEL}/erb_dec.gz.bin`)], df: [at(`${MODEL}/df_dec.gz.bin`)] },
});
export const { isReady } = box;
export const sample = async () => new File([await (await fetch(at('images/sample.m4a'))).blob()], '예시.m4a', { type: 'audio/mp4' });

let team = null;
/** 잡음을 걷어 내는 일꾼들 → { size, clean(일): 결과 }. 한 번 열면 계속 씀 */
export async function cleaners(progress, signal) {
  if (team) return team;
  const { wasm, ...models } = await box.load(progress, signal);
  const crew = Array.from({ length: crewSize(4) }, () => hire(realUrl(at('js/worker.js'))));
  try {
    for (const { send } of crew) await send({ job: 'load', core: realUrl(at('js/clean.js')), stretch: realUrl(at('../video/js/resample.js')), runtime: at(`${RUNTIME}/ort.js`), wasm, models }); // 하나씩
  } catch (e) { crew.forEach(({ worker }) => worker.terminate()); throw e; }
  const give = lineUp(crew);
  team = { size: crew.length, clean: (piece) => give((send) => send({ job: 'clean', ...piece })) };
  return team;
}
