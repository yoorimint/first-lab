// 받아쓰기 부품. 버전을 올리면 여기 주소만 바꾼다.
import { crewSize, hire, lineUp, partsBox, realUrl } from '../../pdf/js/parts.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const MODEL = 'vendor/sensevoice-small-1.0.0';
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
export const PIECES = 11; // 나눠 둔 조각 수
export const WEIGHT = 107e6; // 내려받는 크기 (안내·진행 막대용)
const box = partsBox({
  store: 'fl-dictation/sensevoice-small-1', weight: WEIGHT,
  parts: { wasm: [at(`${RUNTIME}/ort.wasm.gz.bin`)], model: Array.from({ length: PIECES }, (_, i) => at(`${MODEL}/ear-${String(i).padStart(2, '0')}.gz.bin`)) },
});
export const { isReady } = box;
export const sample = async () => (await fetch(at('images/sample.m4a'))).blob();

let team = null;
/** 듣는 이들 → { size, hear(소리 토막, 'ko'·'en', dropped): 낱말들 }. 한 번 열면 계속 씀 */
export async function listeners(progress, signal) {
  if (team) return team;
  const [{ wasm, model }, info] = await Promise.all([box.load(progress, signal), fetch(at(`${MODEL}/model.json`)).then((r) => r.json())]);
  const crew = Array.from({ length: crewSize() }, () => hire(realUrl(at('js/worker.js'))));
  try {
    for (const { send } of crew) await send({ job: 'load', ear: realUrl(at('js/hear.js')), runtime: at(`${RUNTIME}/ort.js`), wasm, model, info }); // 하나씩
  } catch (e) { crew.forEach(({ worker }) => worker.terminate()); throw e; }
  const give = lineUp(crew);
  team = { size: crew.length, hear: (wave, language, dropped = () => false) => give((send) => (dropped() ? null : send({ job: 'hear', wave, language }))) };
  return team;
}
