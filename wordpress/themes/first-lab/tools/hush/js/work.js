// 파일을 조금씩 읽어 일꾼들에게 나눠 맡기고, 걷어 낸 토막을 모음
import { openSource } from '../../dictation/js/source.js';
import { needOf, PIECE, RATE, twoSides } from './plan.js';
import { openStore } from './store.js';
import { resample } from '../../video/js/resample.js';

export const open = (file) => openSource(file, { ear: (sides, rate) => ({ sides: twoSides(sides), rate }), rate: RATE });

/** 읽은 소리를 이어 붙여 두고, 지나간 앞쪽은 버림 */
function longLine() {
  let [parts, start, end] = [[], 0, 0]; // parts: { at, sides }
  return {
    get end() { return end; },
    add(sides) { parts.push({ at: end, sides }); end += sides[0].length; },
    drop(to) { parts = parts.filter(({ at, sides }) => at + sides[0].length > to); start = to; },
    /** [from, to) 를 한 줄로. 없는 곳은 조용함 */
    cut(from, to, count) {
      const out = Array.from({ length: count }, () => new Float32Array(to - from));
      for (const { at, sides } of parts) {
        const [a, b] = [Math.max(from, at), Math.min(to, at + sides[0].length)];
        if (a < b) out.forEach((line, c) => line.set(sides[c].subarray(a - at, b - at), a - from));
      }
      return out;
    },
    get start() { return start; },
  };
}

/** → 다 걷어 낸 store. 그만두면 null */
export async function cleanAll(source, team, { onProgress, stopped }) {
  const line = longLine();
  let [store, rate, i, failed] = [null, 0, 0, null];
  const going = new Set();
  const send = (piece, take) => {
    const { from, to, offset, length, skip } = needOf(piece, rate);
    const job = team.clean({ sides: line.cut(from, to, store.sides), rate, offset, length, skip, take })
      .then((made) => { if (stopped()) return; store.put(piece, made); onProgress(Math.min(1, store.seconds / source.seconds)); })
      .catch((e) => { failed ??= e; })
      .finally(() => going.delete(job));
    going.add(job);
  };
  for await (const got of source.chunks()) {
    if (stopped()) return null;
    if (failed) throw failed;
    rate ||= got.rate;
    store ??= openStore(got.sides.length);
    let sides = Array.from({ length: store.sides }, (_, c) => got.sides[Math.min(c, got.sides.length - 1)]);
    if (got.rate !== rate) sides = resample(sides, got.rate, rate, 0, Math.round((sides[0].length * rate) / got.rate)); // 중간에 빠르기가 바뀌는 파일
    line.add(sides);
    for (; needOf(i, rate).to <= line.end; i += 1) {
      while (going.size > team.size) await Promise.race(going); // 읽기가 앞서 나가 메모리를 채우지 않게
      send(i, PIECE * RATE);
      line.drop(needOf(i + 1, rate).from);
    }
  }
  if (!store) throw new Error('소리가 들어 있지 않아요. 다른 파일을 골라 주세요');
  const total = Math.round((line.end * RATE) / rate);
  for (; i * PIECE * RATE < total; i += 1) send(i, Math.min(PIECE * RATE, total - i * PIECE * RATE));
  await Promise.all(going);
  if (failed) throw failed;
  return stopped() ? null : store;
}
