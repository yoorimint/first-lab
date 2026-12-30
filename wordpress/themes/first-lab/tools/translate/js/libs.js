// 번역 부품. 버전을 올리면 여기 주소만 바꾼다.
import { crewSize, hire, lineUp, partsBox, realUrl } from '../../pdf/js/parts.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const ENGINE = 'vendor/bergamot-0.6.0';
const MODELS = 'vendor/firefox-models-3.1.0';
const ENGINE_WEIGHT = 1880394;
/** 말마다 거쳐 가는 모델. 일본어·중국어는 한국어로 바로 가는 모델이 없어 영어를 거침 */
const ROUTES = { en: ['en-ko'], ja: ['ja-en', 'en-ko'], zh: ['zh-en', 'en-ko'] };

const modelInfo = (() => { let p; return () => (p ??= fetch(at(`${MODELS}/models.json`)).then((r) => r.json()).catch((e) => { p = null; throw e; })); })();

/** 부품 상자: 엔진과 모델을 따로 넣어 둬서, 영어를 쓰다가 일본어를 고르면 모자란 것만 받음 */
async function boxes(lang) {
  const info = await modelInfo();
  return [
    { name: 'engine', weight: ENGINE_WEIGHT, paths: [at(`${ENGINE}/bergamot.wasm.gz.bin`)] },
    ...ROUTES[lang].map((pair) => ({ name: pair, weight: info[pair].weight, files: info[pair].files, paths: Array.from({ length: info[pair].pieces }, (_, i) => at(`${MODELS}/${pair}-${i}.gz.bin`)) })),
  ].map((one) => ({ ...one, box: partsBox({ store: `fl-translate-${one.name}/3.1.0`, weight: one.weight, parts: { all: one.paths } }) }));
}

/** 이 말을 옮기려면 새로 받아야 하는 크기 (모두 받아 뒀으면 0) */
export async function toFetch(lang) {
  const list = await boxes(lang);
  const ready = await Promise.all(list.map(({ box }) => box.isReady()));
  return list.reduce((sum, { weight }, i) => sum + (ready[i] ? 0 : weight), 0);
}

let team = null; // { lang, size, give, close }
/** 옮기는 이들 → { size, say(글 묶음): 옮긴 글 묶음 }. 같은 말이면 계속 씀 */
export async function translators(lang, progress, signal) {
  if (team?.lang === lang) return team;
  team?.close();
  team = null;
  const list = await boxes(lang);
  const total = list.reduce((sum, { weight }) => sum + weight, 0);
  let before = 0;
  const parts = {};
  for (const { name, weight, files, box } of list) {
    const done = before;
    const { all } = await box.load((ratio) => progress((done + ratio * weight) / total), signal);
    parts[name] = { data: all, files };
    before += weight;
  }
  const crew = Array.from({ length: crewSize() }, () => hire(realUrl(at('js/worker.js'))));
  const close = () => crew.forEach(({ worker }) => worker.terminate());
  try {
    for (const { send } of crew) await send({ job: 'load', loader: at(`${ENGINE}/bergamot.js`), parts, route: ROUTES[lang] }); // 하나씩: 한꺼번에 열면 메모리가 모자람
  } catch (e) { close(); throw e; }
  const give = lineUp(crew);
  team = { lang, size: crew.length, close, say: (texts, dropped = () => false) => give((send) => (dropped() ? null : send({ job: 'say', texts }))) };
  return team;
}

export const sample = async () => (await fetch(at('images/sample.pdf'))).blob();

/** 중국어 번체 → 간체 글자표 (모델이 간체만 배웠음) */
let simple = null;
export async function toSimple() {
  if (!simple) {
    const rows = await fetch(at('vendor/opencc-data-1.4.2/TSCharacters.txt')).then((r) => r.text());
    simple = new Map(rows.split('\n').map((row) => row.trim().split(/[\t ]/)).filter(([from, to]) => to && from !== to));
  }
  return (text) => [...text].map((c) => simple.get(c) ?? c).join('');
}
