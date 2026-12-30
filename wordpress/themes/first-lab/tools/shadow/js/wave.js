// 소리의 모양 (화면 없음): 말의 앞뒤 자르기, 크기 막대, 높낮이
const LOOK = 0.02; // 초씩 크기를 봄
const [LOWEST, HIGHEST] = [70, 400]; // 사람 목소리의 높이 (Hz)
const CLEAR = 0.55; // 이보다 덜 닮았으면 높이가 없는 소리 (ㅅ, ㅍ, 쉼)

const loudness = (wave, rate) => {
  const step = Math.round(rate * LOOK);
  return Array.from({ length: Math.floor(wave.length / step) }, (_, i) => { let sum = 0; for (let n = i * step; n < (i + 1) * step; n += 1) sum += wave[n] * wave[n]; return Math.sqrt(sum / step); });
};

/** 말하기 전후의 조용한 곳을 잘라 냄. 말이 없으면 빈 것 */
export function trim(wave, rate) {
  const sizes = loudness(wave, rate);
  const most = Math.max(0, ...sizes);
  if (most < 0.004) return new Float32Array(0);
  const quiet = [...sizes].sort((a, b) => a - b)[Math.floor(sizes.length * 0.1)] ?? 0;
  const line = Math.max(most * 0.08, Math.min(quiet * 2.5, most * 0.35), 0.003);
  const loud = (i) => sizes[i] > line && (sizes[i - 1] > line || sizes[i + 1] > line); // 한 번 '톡' 하는 소리는 말이 아님
  const spots = sizes.map((_, i) => i);
  const first = spots.find(loud);
  const last = spots.findLast(loud);
  if (first === undefined) return new Float32Array(0);
  const step = Math.round(rate * LOOK);
  const edge = Math.round(rate * 0.12);
  return wave.slice(Math.max(0, first * step - edge), Math.min(wave.length, (last + 1) * step + edge));
}

/** 크기를 비슷하게: 마이크 소리가 작아도 견주기 쉽게 */
export function even(wave, goal = 0.09) {
  let [sum, n, peak] = [0, 0, 1e-6];
  for (const v of wave) { const size = Math.abs(v); if (size > 0.004) { sum += v * v; n += 1; } if (size > peak) peak = size; }
  const gain = Math.min(goal / Math.sqrt(sum / Math.max(1, n) || 1), 0.95 / peak, 12);
  return wave.map((v) => v * gain);
}

/** count 개의 막대 (0~1) */
export function bars(wave, count) {
  const out = Array.from({ length: count }, (_, i) => { let most = 0; for (let n = Math.floor((i * wave.length) / count); n < Math.floor(((i + 1) * wave.length) / count); n += 1) most = Math.max(most, Math.abs(wave[n])); return most; });
  const top = Math.max(1e-6, ...out);
  return out.map((v) => v / top);
}

/** 0.02초마다 목소리 높이(Hz). 높이가 없는 곳은 0 */
export function pitches(wave, rate) {
  const step = Math.round(rate * LOOK);
  const [short, long] = [Math.floor(rate / HIGHEST), Math.ceil(rate / LOWEST)];
  const size = long * 2;
  const sizes = loudness(wave, rate);
  const most = Math.max(0, ...sizes);
  const skip = Math.max(1, Math.round(rate / 8000)); // 높이를 재는 데는 초당 8천 점이면 넉넉함
  const raw = sizes.map((loud, i) => {
    const from = i * step - Math.round(size / 2);
    if (loud < most * 0.08 || from < 0 || from + size + long > wave.length) return 0;
    const alike = (lag) => { let [xy, xx, yy] = [0, 1e-9, 1e-9]; for (let n = from; n < from + size; n += skip) { const [a, b] = [wave[n], wave[n + lag]]; xy += a * b; xx += a * a; yy += b * b; } return xy / Math.sqrt(xx * yy); };
    let best = [0, 0];
    const all = [];
    for (let lag = short; lag <= long; lag += 1) { const v = alike(lag); all.push(v); if (v > best[0]) best = [v, lag]; }
    if (best[0] < CLEAR) return 0;
    const first = all.findIndex((v, k) => v > best[0] * 0.92 && v >= (all[k - 1] ?? 0) && v >= (all[k + 1] ?? 0)); // 한 옥타브 낮게 잡는 것을 막음
    return rate / (first < 0 ? best[1] : first + short);
  });
  return raw.map((hz, i) => { // 앞뒤와 동떨어진 한 칸은 잘못 잰 것
    const near = [raw[i - 2], raw[i - 1], raw[i + 1], raw[i + 2]].filter(Boolean).sort((a, b) => a - b);
    if (!hz || !near.length) return 0;
    const middle = near[near.length >> 1];
    return Math.abs(Math.log2(hz / middle)) > 0.45 ? 0 : hz;
  });
}
/** 높이 → 제 목소리의 가운데에서 몇 반음 위인지. 사람마다 목소리 높이가 달라도 오르내림만 견줌. 없는 곳은 null */
export function melody(hz) {
  const voiced = hz.filter(Boolean).sort((a, b) => a - b);
  if (voiced.length < 4) return hz.map(() => null);
  const middle = voiced[voiced.length >> 1];
  const ups = hz.map((v) => { const up = v ? 12 * Math.log2(v / middle) : 99; return Math.abs(up) > 8 ? null : up; }); // 너무 동떨어진 것은 한 옥타브 잘못 잰 것
  let from = 0;
  while (from < ups.length) { // 0.06초도 안 이어진 토막은 잘못 잰 것
    let to = from;
    while (to < ups.length && ups[to] !== null) to += 1;
    if (to - from < 3) ups.fill(null, from, to);
    from = to + 1;
  }
  return ups;
}
/** 오르내린 폭 (반음). 양 끝의 튀는 값은 뺌. 잴 것이 모자라면 null */
const FEW = 12;
export function swing(ups) {
  const all = ups.filter((v) => v !== null).sort((a, b) => a - b);
  return all.length < FEW ? null : all[Math.floor(all.length * 0.9)] - all[Math.floor(all.length * 0.1)];
}
/** 내 목소리가 원래보다 밋밋한지: 'flat' · 'alive' · null(말할 수 없음) */
export function liveliness(first, mine) {
  const [want, got] = [first, mine].map(({ wave, rate }) => swing(melody(pitches(wave, rate))));
  if (want === null || got === null || want < 4) return null; // 원래 소리도 평평하면 견줄 것이 없음
  return got < 3 ? 'flat' : got > want * 0.8 ? 'alive' : null;
}
