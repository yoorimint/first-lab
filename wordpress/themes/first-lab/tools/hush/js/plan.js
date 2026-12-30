// 셈만 하는 곳 (화면 없이 검사할 수 있는 부분 — tests/test_hush_tool.mjs)
export const RATE = 48000;
export const PIECE = 20; // 한 번에 맡기는 길이(초)
const WARM = 2; // 앞을 미리 들려주는 길이(초). 그래야 토막 사이가 안 튐
const TAIL = 0.1;
const TAPS = 48; // 빠르기를 바꿀 때 앞뒤로 더 보는 점

/** 남길 잡음의 몫 */
export const LEAVE = { all: 0, some: 0.1, half: 0.35 };

/** i 번째 토막을 만들려면 원본의 어디부터 어디까지 있어야 하는지 (원본 빠르기의 점으로) */
export function needOf(i, rate) {
  const start = Math.max(0, i * PIECE - WARM);
  const length = Math.round(((i + 1) * PIECE + TAIL - start) * RATE);
  const from = Math.max(0, Math.floor(start * rate) - TAPS);
  return { from, to: Math.ceil(((i + 1) * PIECE + TAIL) * rate) + TAPS, offset: start * rate - from, length, skip: (i * PIECE - start) * RATE };
}

/** 여러 쪽(5.1 등)을 두 쪽으로 */
export function twoSides(sides) {
  if (sides.length < 3) return sides;
  return [0, 1].map((c) => Float32Array.from(sides[c], (v, i) => (v + 0.7 * (sides[2][i] + (sides.length > 4 ? sides[c + sides.length - 2][i] : 0))) / 1.7));
}

/* ---------- 목소리 크기 ---------- */
export const STEP = RATE / 10; // 크기를 재는 간격 (0.1초)
const [GOAL, MOST, LEAST, QUIET] = [-20, 20, -6, -62]; // 맞출 크기, 가장 크게 키우는 정도, 줄이는 정도, 말이 없다고 보는 크기 (dB)
const AROUND = 20; // 앞뒤 2초를 함께 봄
export const loudOf = (power) => 10 * Math.log10(power + 1e-10);

/** 0.1초마다의 크기(dB) → 0.1초마다 키울 정도(dB). 말이 없는 곳은 앞뒤 말소리의 정도를 이어 받음 */
export function gainsOf(louds) {
  const wanted = louds.map((_, i) => {
    const near = louds.slice(Math.max(0, i - AROUND), i + AROUND + 1).sort((a, b) => b - a);
    const voice = near[Math.floor(near.length * 0.2)];
    return voice < QUIET ? null : Math.max(LEAST, Math.min(MOST, GOAL - voice));
  });
  const known = wanted.flatMap((g, i) => (g === null ? [] : [i]));
  if (!known.length) return louds.map(() => 0);
  let k = 0;
  const filled = wanted.map((g, i) => {
    if (g !== null) return g;
    while (k + 1 < known.length && Math.abs(known[k + 1] - i) <= Math.abs(known[k] - i)) k += 1;
    return Math.min(6, wanted[known[k]]);
  });
  const smooth = 5;
  return filled.map((_, i) => { const near = filled.slice(Math.max(0, i - smooth), i + smooth + 1); return near.reduce((a, b) => a + b, 0) / near.length; });
}
/** 말소리가 작아서 키우는 편이 나은 녹음인지 */
export function isFaint(louds) {
  const voice = louds.filter((n) => n > QUIET).sort((a, b) => b - a);
  return voice.length > 0 && voice[Math.floor(voice.length * 0.2)] < GOAL - 7;
}
const top = (list) => [...list].sort((a, b) => b - a)[Math.floor(list.length * 0.05)];
/** 소리가 없는 파일인지. 열어 두면 아무 소리 없는 파일을 저장하고 끝남 */
export const isEmpty = (before, seconds) => seconds < 0.5 || top(before) < -65;
/** 걷어 내고 나서 알릴 말. 말소리가 거의 안 남았으면 까닭을 알려 줌 */
export function noteOf(before, after) {
  if (top(after) < QUIET + 10 || top(before) - top(after) > 25) return '말소리를 거의 찾지 못했어요. 음악이나 자연의 소리는 잡음으로 보고 없애요.';
  return '';
}
/** 넘치는 소리는 찌그러지지 않게 둥글게 눌러 담음 */
const EDGE = 0.8;
const soft = (v) => { const size = Math.abs(v); return size <= EDGE ? v : Math.sign(v) * (EDGE + (1 - EDGE) * Math.tanh((size - EDGE) / (1 - EDGE))); };

/** 들려주거나 저장할 소리. at: 전체에서의 자리, gains: 키울 정도(없으면 그대로) */
export function mix(before, after, { leave, gains }, at) {
  return after.map((line, c) => {
    const out = new Float32Array(line.length);
    const other = before[c];
    for (let i = 0; i < line.length; i += 1) {
      let v = (line[i] + (other[i] - line[i]) * leave) / 32768;
      if (gains) {
        const spot = Math.max(0, (at + i) / STEP - 0.5);
        const k = Math.min(gains.length - 1, Math.floor(spot));
        const next = gains[Math.min(gains.length - 1, k + 1)];
        v = soft(v * 10 ** ((gains[k] + (next - gains[k]) * (spot - k)) / 20));
      }
      out[i] = v;
    }
    return out;
  });
}

/** 0.1초마다의 크기 → 그림의 막대들 [목소리, 없앤 잡음] 0~1 */
export function barsOf(before, after, count = 300) {
  const power = (n) => 10 ** (n / 10);
  const step = after.length / count;
  const bars = Array.from({ length: count }, (_, b) => {
    const [from, to] = [Math.floor(b * step), Math.max(Math.floor(b * step) + 1, Math.floor((b + 1) * step))];
    let [voice, noise] = [0, 0];
    for (let i = from; i < Math.min(to, after.length); i += 1) { voice += power(after[i]); noise += Math.max(0, power(before[i]) - power(after[i])); }
    return [voice, noise].map((n) => Math.sqrt(n / (to - from)));
  });
  const top = Math.max(1e-5, ...bars.flat());
  return bars.map((pair) => pair.map((n) => n / top));
}
