// 목소리 부품. 버전을 올리면 여기 주소만 바꾼다.
import { crewSize, hire, lineUp, partsBox, realUrl } from '../../pdf/js/parts.js';
import { styleAt } from './speak.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const MODEL = 'vendor/supertonic-3.0.0';
const RUNTIME = '../photo/vendor/onnxruntime-1.31.1'; // 사진 도구와 같이 씀
const PIECES = { length: 1, letters: 1, voice: 5, wave: 3 }; // 부품마다 나눈 조각 수
export const WEIGHT = 73e6; // 내려받는 크기 (안내·진행 막대용)
const box = partsBox({
  store: `fl-voice-${MODEL}`, weight: WEIGHT,
  parts: { wasm: [at(`${RUNTIME}/ort.wasm.gz.bin`)], ...Object.fromEntries(Object.entries(PIECES).map(([name, n]) => [name, Array.from({ length: n }, (_, i) => at(`${MODEL}/${name}-${i}.gz.bin`))])) },
});
export const { isReady } = box;

let team = null;
/** 읽어 주는 이들 → { say(글, 목소리 이름, { speed, seed, lang, steps, dropped }) }. 한 번 열면 계속 씀. dropped() 가 참이 되면 차례가 와도 건너뛰고 null */
export async function speakers(progress, signal) {
  if (team) return team;
  const [{ wasm, ...models }, { voices, letters }, styles] = await Promise.all([box.load(progress, signal), fetch(at(`${MODEL}/model.json`)).then((r) => r.json()), fetch(at(`${MODEL}/voices.bin`)).then((r) => r.arrayBuffer())]);
  const crew = Array.from({ length: crewSize() }, () => hire(realUrl(at('js/worker.js'))));
  try {
    for (const { send } of crew) await send({ job: 'load', speaker: realUrl(at('js/speak.js')), runtime: at(`${RUNTIME}/ort.js`), wasm, models, alphabet: letters }); // 하나씩
  } catch (e) { crew.forEach(({ worker }) => worker.terminate()); throw e; }
  const give = lineUp(crew);
  const bytes = new Uint8Array(styles);
  team = { say: (text, voice, { dropped = () => false, ...how }) => give((send) => (dropped() ? null : send({ job: 'say', text, style: styleAt(bytes, voices.indexOf(voice)), ...how }))) };
  return team;
}

export const sampleOf = (voice) => at(`samples/${voice}.mp3`);
