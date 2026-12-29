// 문장마다 만든 소리를 다듬고 하나로 이음
import { RATE } from './speak.js';

const QUIET = 0.006; // 이보다 작으면 말이 없는 곳
const EDGE = 0.04; // 말 앞뒤에 남기는 틈 (초)
const LOUD = 0.1; // 문장마다 크기가 들쭉날쭉하지 않게 맞추는 평균 크기
const PEAK = 0.95;

/** 앞뒤의 빈 곳을 자르고 크기를 맞춤 */
export function tidy(wave) {
  let from = 0;
  let to = wave.length;
  while (from < to && Math.abs(wave[from]) < QUIET) from += 1;
  while (to > from && Math.abs(wave[to - 1]) < QUIET) to -= 1;
  const edge = Math.round(EDGE * RATE);
  const out = wave.slice(Math.max(0, from - edge), Math.min(wave.length, to + edge));
  let sum = 0;
  let n = 0;
  let peak = 1e-9;
  for (const v of out) { const size = Math.abs(v); if (size > QUIET) { sum += v * v; n += 1; } if (size > peak) peak = size; }
  const gain = Math.min(LOUD / Math.sqrt(sum / Math.max(1, n) || 1), PEAK / peak);
  const fade = Math.min(edge, out.length >> 1);
  return out.map((v, i) => v * gain * Math.min(1, i / fade, (out.length - 1 - i) / fade));
}

/** [{ wave, text, end }] → { wave, spoken: [{ text, from, to }] }. gap: 문장 사이(초), 문단 사이는 두 배 */
export function joinAll(lines, gap) {
  const rest = lines.map(({ end }, i) => (i === lines.length - 1 ? 0 : Math.round((end ? gap * 2 : gap) * RATE)));
  const wave = new Float32Array(lines.reduce((n, line, i) => n + line.wave.length + rest[i], 0));
  let at = 0;
  const spoken = lines.map(({ wave: part, text }, i) => {
    wave.set(part, at);
    const from = at / RATE;
    at += part.length;
    const to = at / RATE;
    at += rest[i];
    return { text, from, to };
  });
  return { wave, spoken };
}
