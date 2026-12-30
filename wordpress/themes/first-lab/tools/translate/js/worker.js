// 화면과 따로 도는 일꾼. 글 묶음을 받아 한국어로 옮겨 돌려줌
const SETTINGS = Object.entries({
  'beam-size': 1, normalize: 1.0, 'word-penalty': 0, 'max-length-break': 128, 'mini-batch-words': 1024, workspace: 128, 'max-length-factor': 2.0,
  'skip-cost': true, 'cpu-threads': 0, quiet: true, 'quiet-translation': true, 'gemm-precision': 'int8shiftAlphaAll', alignment: 'soft',
}).map(([key, value]) => `${key}: ${value}\n`).join('');
const ALIGN = { model: 256 }; // 나머지는 64
const MEMORY = 234291200;
let engine;
let service;
let models;

const start = (load, wasmBinary) => new Promise((ok, no) => {
  addEventListener('unhandledrejection', ({ reason }) => no(reason), { once: true }); // 엔진이 안에서 넘어지면 끝없이 기다리지 않게
  const module = load({ INITIAL_MEMORY: MEMORY, print() {}, printErr() {}, wasmBinary, onAbort: no, onRuntimeInitialized: async () => { await null; ok(module); } });
});

/** 한 덩어리로 이어 둔 파일들을 엔진 메모리에 올림 */
function open(pair, { data, files }) {
  let from = 0;
  const put = {};
  for (const [name, size] of Object.entries(files)) {
    put[name] = new engine.AlignedMemory(size, ALIGN[name] ?? 64);
    put[name].getByteArrayView().set(data.subarray(from, from + size));
    from += size;
  }
  const words = new engine.AlignedMemoryList();
  for (const name of ['vocab', 'srcvocab', 'trgvocab']) if (put[name]) words.push_back(put[name]);
  return new engine.TranslationModel(...pair.split('-'), SETTINGS, put.model, put.lex, words, null);
}

const jobs = {
  async load({ loader, parts, route }) {
    const { default: load } = await import(loader);
    engine = await start(load, parts.engine.data);
    service = new engine.BlockingService({ cacheSize: 0 });
    models = route.map((pair) => open(pair, parts[pair]));
  },
  /** texts: [{ text, html }]. html 이면 안의 꼬리표를 옮긴 글의 맞는 자리로 데려감 */
  say({ texts }) {
    const words = new engine.VectorString();
    const ways = new engine.VectorResponseOptions();
    for (const { text, html } of texts) { words.push_back(text); ways.push_back({ qualityScores: false, alignment: html, html }); }
    const said = models.length > 1 ? service.translateViaPivoting(...models, words, ways) : service.translate(models[0], words, ways);
    const out = Array.from({ length: said.size() }, (_, i) => said.get(i).getTranslatedText());
    for (const one of [said, words, ways]) one.delete();
    return out;
  },
};

onmessage = async ({ data: { job, ...rest } }) => {
  try { postMessage({ done: await jobs[job](rest) }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
