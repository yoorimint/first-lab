// 못 미더운 곳 다시 듣기. 모델이 여러 문장이 이어진 소리에서 한두 문장을 건너뛰거나 '5천만 원'의 '만'을 놓치므로,
// 숨 쉬는 데마다 나눠서 글자가 비었거나 자신 없어 한 토막만 따로 다시 들려줌
import { RATE } from './hear.js';

const LOOK = RATE / 50; // 0.02초씩 크기를 봄
const HOLE = 1.1; // 이만큼 글자가 없으면 의심 (초)
const [SHORTEST, LONGEST, REST] = [2.5, 8, 0.2]; // 다시 들을 토막의 길이와 숨 쉬는 틈 (초)
const UNSURE = 0.6; // 이보다 덜 확실한 낱말이 있으면 다시 들어 봄
const EDGE = 0.1; // 앞뒤로 조금 더 넣어 들려줌 (초)
const letters = (words) => words.reduce((n, { text }) => n + (text.match(/[가-힣a-zA-Z0-9]/g)?.length ?? 0), 0);

/** 0.02초마다 말소리가 나는지. 가장 큰 말소리와 바탕 소음 사이에서 가름 */
export function speech(wave) {
  const size = Array.from({ length: Math.floor(wave.length / LOOK) }, (_, i) => { let sum = 0; for (let k = i * LOOK; k < (i + 1) * LOOK; k += 1) sum += Math.abs(wave[k]); return sum / LOOK; });
  const order = [...size].sort((a, b) => a - b);
  const [low, high] = [order[Math.floor(order.length * 0.1)] ?? 0, order[Math.floor(order.length * 0.9)] ?? 0];
  const line = Math.max(0.0015, Math.min(low * 2.5, high * 0.4), high * 0.08); // 쉼 없이 말해 조용한 때가 거의 없으면 low 도 말소리임
  return size.map((v) => v > line);
}

/** 말소리는 나는데 글자가 없는 곳 [{ from, to }] (초) */
export function holes(words, talking) {
  const end = (talking.length * LOOK) / RATE;
  const spots = [];
  let at = 0;
  for (const word of [...words, { from: end, to: end, gap: 0 }]) {
    if (word.from - at >= HOLE) spots.push({ from: at, to: word.from });
    if (word.gap >= HOLE * 0.75) spots.push({ from: word.from, to: word.to }); // 낱말 가운데가 빈 것은 그 낱말째 다시
    at = word.to;
  }
  const joined = spots.reduce((out, spot) => { if (out.length && spot.from - out.at(-1).to < 0.01) out.at(-1).to = spot.to; else out.push({ ...spot }); return out; }, []);
  return joined.filter(({ from, to }) => {
    const some = talking.slice(Math.round((from * RATE) / LOOK), Math.round((to * RATE) / LOOK));
    return some.filter(Boolean).length * LOOK > RATE * 0.5; // 말소리가 0.5초는 넘어야
  });
}

/** 숨 쉬는 곳마다 끊은 자리 [[시작, 끝]] (알갱이). talking 은 speech(그 소리) */
export function breaths(talking) {
  const [least, most, rest] = [SHORTEST, LONGEST, REST].map((sec) => Math.round((sec * RATE) / LOOK));
  const cuts = [0];
  let quiet = 0;
  talking.forEach((on, i) => {
    const begun = cuts.at(-1);
    if (on) {
      if (quiet >= rest && i - quiet / 2 - begun >= least) cuts.push(Math.round(i - quiet / 2));
      else if (i - begun >= most) cuts.push(i);
      quiet = 0;
    } else quiet += 1;
  });
  if (talking.length - cuts.at(-1) < least / 2 && cuts.length > 1) cuts.pop();
  return cuts.map((from, i) => [from * LOOK, (cuts[i + 1] ?? talking.length) * LOOK]);
}

/** '45원', '3251원': '만'을 놓쳤을 때 나오는 금액 */
const isOdd = ({ text }) => /(^|\D)(\d|\d?[1-9]\d|\d*[1-9])원/.test(text);
/** 숫자를 놓쳤는지: '38000원' 을 '3 800원' 으로 다시 들으면 처음 것이 맞음 */
const digits = (words) => words.reduce((n, { text }) => n + (text.match(/\d/g)?.length ?? 0), 0);
const losesDigits = (more, old) => !old.some(isOdd) && old.some(({ text }) => /\d{3,}/.test(text)) && digits(more) < digits(old);
const certainty = (words) => words.reduce((n, { sure, text }) => n + sure * text.length, 0) / words.reduce((n, { text }) => n + text.length, 0);

/** 다시 들은 것이 나은지. 비었던 곳은 글자가 늘어야, 자신 없던 곳은 더 확실하고 띄어쓰기가 깨지지 않아야 ('클릭 하고 싶 어야') */
function better(more, old, empty) {
  if (!old.length) return true;
  if (empty) return letters(more) > letters(old);
  return !losesDigits(more, old) && letters(more) >= letters(old) * 0.8 && certainty(more) > certainty(old) + 0.03 && (old.some(isOdd) || letters(more) / more.length > (letters(old) / old.length) * 0.85);
}

/** hear(소리) → 낱말들. 한 번 듣고, 못 미더운 토막만 다시 */
export async function hearWell(hear, wave) {
  let words = await hear(wave);
  if (!words) return null;
  if (letters(words) < (wave.length / RATE) * 0.5 && words.every(({ sure }) => sure < 0.85)) words = []; // 긴 소리에서 한두 마디만 어렴풋이: 노래·잡음
  const talking = speech(wave);
  const empty = holes(words, talking);
  const cuts = breaths(talking);
  if (cuts.length === 1) return words; // 나눌 데가 없으면 들은 그대로임
  for (const [a, b] of cuts) {
    const [from, to] = [a / RATE, b / RATE];
    const inside = (w) => { const middle = (w.from + w.to) / 2; return middle >= from && middle < to; };
    const old = words.filter(inside);
    const hole = empty.some((h) => Math.min(h.to, to) - Math.max(h.from, from) > 0.5);
    if (!hole && !old.some((w) => w.sure < UNSURE || isOdd(w))) continue;
    const begin = Math.max(0, a - Math.round(EDGE * RATE));
    const heard = await hear(wave.slice(begin, b + Math.round(EDGE * RATE)));
    if (!heard) return null;
    const more = heard.filter(({ text }) => /[^.,?!]/.test(text)).map((w) => ({ ...w, from: w.from + begin / RATE, to: w.to + begin / RATE }));
    if (letters(more) < Math.max(3, to - from)) continue; // 노래·잡음을 억지로 들은 것 ('이. 마. The.')
    if (better(more, old, hole)) words = [...words.filter((w) => !inside(w)), ...more].sort((x, y) => x.from - y.from);
  }
  return words;
}
