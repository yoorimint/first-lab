// 문장 소리 안에서 낱말 하나를 찾아 들려주기
import { isReady, listeners } from '../../dictation/js/libs.js';
import { wordStarts } from './match.js';
import { EAR, resample } from './sound.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const PAD = 0.3; // 초. 앞뒤에 조용한 틈이 있어야 첫 낱말을 안 놓침
const [BEFORE, AFTER] = [0.05, 0.06]; // 재어 둔 때보다 조금 넉넉히
let ready = null; // 준비된 대화의 것

/** 조용한 틈을 붙여 받아씀 → [{ text, from, to }] (그 소리의 처음부터 초) */
export async function hearSentence(sound, signal = new AbortController().signal) {
  const ear = await listeners(() => {}, signal);
  const pad = new Float32Array(EAR * PAD);
  const words = await ear.hear(Float32Array.from([...pad, ...await resample(sound, EAR), ...pad]), 'en');
  return words.map((w) => ({ ...w, from: w.from - PAD, to: w.to - PAD }));
}
/** 낱말마다 시작하는 때 */
export const startsIn = async (sound, text) => wordStarts(text, await hearSentence(sound), sound.wave.length / sound.rate);

/** 문장의 낱말 시작들. 준비된 대화는 재어 둔 것, 내 자료는 받아쓰기 부품이 있을 때만 (없으면 null) */
export async function startsOf(id, line, sound, text) {
  ready ??= fetch(at(`sounds/words.json`)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const kept = (await ready)[id]?.at[line];
  if (kept) return kept;
  return await isReady() ? startsIn(sound, text) : null;
}
/** i 번째 낱말만 잘라 낸 소리 */
export function cutWord({ wave, rate }, starts, i) {
  const [from, to] = [Math.max(0, starts[i] - BEFORE), Math.min(wave.length / rate, (starts[i + 1] ?? Infinity) + AFTER)];
  const cut = wave.slice(Math.round(from * rate), Math.round(to * rate));
  const edge = Math.min(Math.round(rate * 0.015), cut.length >> 1); // 끊긴 자리에서 '틱' 소리가 나지 않게
  for (let n = 0; n < edge; n += 1) { cut[n] *= n / edge; cut[cut.length - 1 - n] *= n / edge; }
  return { wave: cut, rate };
}
