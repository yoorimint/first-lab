// 화면과 따로 도는 일꾼. 소리 토막을 받아 원래 소리와 잡음을 걷어 낸 소리를 돌려줌
let [clean, resample, RATE, toInts] = [];

const jobs = {
  /** core·stretch·runtime: 불러올 js 주소 (일꾼 안에서는 import map 이 안 통해 주소를 받아 씀) */
  async load({ core, stretch, runtime, wasm, models }) {
    const [main, other, ort] = await Promise.all([import(core), import(stretch), import(runtime)]);
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1 });
    ort.env.logLevel = 'error';
    [resample, RATE, toInts] = [other.resample, main.RATE, main.toInts];
    clean = await main.openCleaner(ort, models);
  },
  /** sides: 파일에서 읽은 그대로의 토막, offset: 그 안에서 시작하는 자리, length: 만들 점 수, skip·take: 남길 자리 */
  async clean({ sides, rate, offset, length, skip, take }) {
    const before = rate === RATE && Number.isInteger(offset) ? sides.map((side) => { const out = new Float32Array(length); out.set(side.subarray(offset, offset + length)); return out; }) : resample(sides, rate, RATE, offset, length);
    const after = await clean(before);
    const keep = (lines) => lines.map((line) => line.subarray(skip, skip + take));
    return toInts(keep(before), keep(after));
  },
};

onmessage = async ({ data: { job, ...rest } }) => {
  try { const done = await jobs[job](rest); postMessage({ done }, done ? [done.before.buffer, done.after.buffer] : []); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
};
