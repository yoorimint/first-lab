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

/** 높이는 그대로 두고 rate 배 빠르게. 짧은 조각을 파형이 가장 잘 맞는 자리에서 겹쳐 이음 (WSOLA) */
export function squeeze(wave, rate) {
  const HOP = Math.round(0.015 * RATE);
  const SEEK = Math.round(0.008 * RATE);
  if (rate === 1 || wave.length < HOP * 6) return wave;
  const at = (i) => wave[i] ?? 0;
  const out = new Float32Array(Math.round(wave.length / rate));
  let from = 0; // 지금 놓는 조각이 원래 소리에서 시작하는 곳
  for (let put = 0; put < out.length; put += HOP) {
    const tail = from + HOP; // 앞 조각이 이어졌을 자리
    let best = 0;
    if (put) {
      const want = Math.round(put * rate);
      let most = -Infinity;
      for (let shift = -SEEK; shift <= SEEK; shift += 2) {
        let match = 0;
        for (let i = 0; i < HOP; i += 4) match += at(tail + i) * at(want + shift + i);
        if (match > most) { most = match; best = want + shift; }
      }
    }
    for (let i = 0; i < HOP && put + i < out.length; i++) { const mix = put ? i / HOP : 1; out[put + i] = at(best + i) * mix + at(tail + i) * (1 - mix); }
    from = best;
  }
  return out;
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

/** 이은 소리를 times 번 되풀이. 사이는 2초 */
export function repeat({ wave, spoken }, times) {
  const step = wave.length + 2 * RATE;
  const out = new Float32Array(step * times - 2 * RATE);
  for (let i = 0; i < times; i++) out.set(wave, i * step);
  return { wave: out, spoken: Array.from({ length: times }, (_, i) => spoken.map((line) => ({ ...line, from: line.from + (i * step) / RATE, to: line.to + (i * step) / RATE }))).flat() };
}
