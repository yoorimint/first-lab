// 긴 소리를 말이 쉬는 곳에서 토막 냄. 모델은 한 번에 30초까지만 들음
import { RATE } from './hear.js';

const [SHORTEST, LONGEST] = [6 * RATE, 24 * RATE];
const LOOK = RATE / 50; // 0.02초씩 크기를 봄
const REST = 15; // 0.3초는 조용해야 쉬는 곳
const SILENT = 0.0012; // 이보다 작으면 아무 말도 없는 토막

/** wave 에서 가장 조용한 곳 (알갱이 자리). 비슷하면 뒤쪽 */
function quietest(wave, from, to) {
  const size = [];
  for (let at = from; at + LOOK <= to; at += LOOK) { let sum = 0; for (let i = at; i < at + LOOK; i += 1) sum += Math.abs(wave[i]); size.push(sum / LOOK); }
  let best = [Infinity, to];
  let sum = 0;
  size.forEach((v, i) => {
    sum += v - (size[i - REST] ?? 0);
    if (i < REST - 1) return;
    const score = sum / REST * (1.25 - 0.25 * (i / size.length)); // 토막이 너무 잘지 않게 뒤쪽을 조금 더 좋게 봄
    if (score <= best[0]) best = [score, from + (i + 1 - REST / 2) * LOOK];
  });
  return Math.round(best[1]);
}

const loudest = (wave) => { let most = 0; for (let at = 0; at < wave.length; at += LOOK) { let sum = 0; for (let i = at; i < Math.min(at + LOOK, wave.length); i += 1) sum += Math.abs(wave[i]); most = Math.max(most, sum / LOOK); } return most; };

/** 차례로 들어오는 소리 → 토막 { wave, from(초), quiet: 말이 없음 } */
export async function* toPieces(chunks) {
  let rest = new Float32Array(0);
  let start = 0;
  const cut = (at) => {
    const wave = rest.slice(0, at);
    const piece = { wave, from: start / RATE, quiet: loudest(wave) < SILENT };
    rest = rest.slice(at);
    start += at;
    return piece;
  };
  for await (const chunk of chunks) {
    const both = new Float32Array(rest.length + chunk.length);
    both.set(rest); both.set(chunk, rest.length);
    rest = both;
    while (rest.length > LONGEST) yield cut(quietest(rest, SHORTEST, LONGEST));
  }
  if (rest.length > RATE / 5) yield cut(rest.length);
}
