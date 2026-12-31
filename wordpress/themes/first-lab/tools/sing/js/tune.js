// 목소리 → 부른 음 [{ pitch, start, end, power }] (초). 한 번에 한 음만 부르므로 '어느 음에서 어느 음으로 넘어갔는지'를 처음부터 끝까지 통째로 봄
import { FINE, KEYS, LOWEST, RATE, STEP } from '../../music/js/listen.js';

const [LOW, HIGH] = [40, 88]; // 사람이 부르는 높이 (음 번호)
const COUNT = HIGH - LOW;
const SECOND = RATE / STEP; // 1초가 몇 칸인지
// 넘어가는 값. 아이가 부른 우리 동요 네 곡에서 고름 (한 곡씩 빼고 골라도 거의 같은 값)
const [CHANGE, AGAIN, REST] = [10, 7, 1]; // 다른 음으로, 같은 음을 다시, 쉬기 시작
const HIT = 8; // 음이 시작된 티가 날수록 넘어가기 쉬움
const [FAINT, QUIET] = [0.02, 0.2]; // 들리지 않는 음, 아무 음도 없을 때의 값
const SHORTEST = 0.09; // 이보다 짧으면 음이 아님 (초)
const SLIDE = 0.22; // 이보다 짧게 아래에서 밀어 올린 소리는 다음 음의 시작 (초)
const STEPS = 3; // 밀어 올리는 폭 (반음)

/** 반주 없이 부르면 건반 사이 높이로 부르기 쉬움. 노래 전체가 건반에서 얼마나 벗어났는지 (결 칸, -1.5~1.5) */
export function drift({ contour, frames }) {
  const wide = KEYS * FINE;
  let [x, y] = [0, 0];
  for (let t = 0; t < frames; t += 1) {
    let top = 1;
    for (let b = 2; b < wide - 1; b += 1) if (contour[t * wide + b] > contour[t * wide + top]) top = b;
    const [a, b, c] = [-1, 0, 1].map((d) => contour[t * wide + top + d]);
    if (b < 0.4) continue;
    const spot = top - 1 + (c - a) / (2 * (2 * b - a - c) || 1); // 봉우리의 진짜 자리
    const turn = (spot / FINE) * 2 * Math.PI;
    x += b * Math.cos(turn);
    y += b * Math.sin(turn);
  }
  return (Math.atan2(y, x) / (2 * Math.PI)) * FINE;
}

/** 소리의 결 세 칸이 반음 하나. 조금 높거나 낮게 불러도 그 음으로 */
function likeness({ contour, frames }, off) {
  const wide = KEYS * FINE;
  const out = new Float32Array(frames * COUNT);
  const [step, part] = [Math.floor(off), off - Math.floor(off)];
  const seen = (at) => contour[at + step] * (1 - part) + contour[at + step + 1] * part;
  for (let t = 0; t < frames; t += 1) {
    for (let k = 0; k < COUNT; k += 1) {
      const from = t * wide + (LOW + k - LOWEST) * FINE;
      const near = Math.max(seen(from), seen(from + 1), seen(from + 2));
      const around = Math.max(near, seen(from - 1), seen(from + 3));
      out[t * COUNT + k] = Math.log(Math.max(FAINT, near * 0.75 + around * 0.25));
    }
  }
  return out;
}

/** 음이 막 시작된 티 (0~1) */
function begins({ onset, frames }) {
  const out = new Float32Array(frames * COUNT);
  for (let t = 0; t < frames; t += 1) {
    for (let k = 0; k < COUNT; k += 1) {
      const at = t * KEYS + LOW + k - LOWEST;
      out[t * COUNT + k] = Math.log(Math.max(0.05, onset[at - 1], onset[at], onset[at + 1]) / 0.05) / 3;
    }
  }
  return out;
}

/** 가장 그럴듯한 길. 칸마다 어디서 왔는지 적어 두고 끝에서 거꾸로 읽음 */
function path(seen, starts, frames) {
  const STAY = -2;
  const SILENCE = -1;
  const from = new Int8Array(frames * COUNT).fill(STAY);
  const fromVoice = new Int8Array(frames).fill(STAY); // 쉬는 칸이 어느 음 뒤인지
  let score = Float64Array.from({ length: COUNT }, (_, k) => seen[k] - CHANGE);
  let silent = Math.log(QUIET);
  for (let t = 1; t < frames; t += 1) {
    const best = score.reduce((top, v, k) => (v > score[top] ? k : top), 0);
    const next = new Float64Array(COUNT);
    for (let k = 0; k < COUNT; k += 1) {
      const at = t * COUNT + k;
      const hit = HIT * starts[at];
      const [moved, again] = [Math.max(silent, score[best]) - CHANGE + hit, score[k] - AGAIN + hit];
      if (Math.max(moved, again) > score[k]) from[at] = again >= moved ? k : silent >= score[best] ? SILENCE : best;
      next[k] = Math.max(score[k], moved, again) + seen[at];
    }
    if (score[best] - REST > silent) { fromVoice[t] = best; silent = score[best] - REST; }
    silent += Math.log(QUIET);
    score = next;
  }
  const notes = [];
  const top = score.reduce((b, v, k) => (v > score[b] ? k : b), 0);
  let now = silent > score[top] ? SILENCE : top;
  let end = frames;
  for (let t = frames - 1; t >= 0; t -= 1) {
    const before = now === SILENCE ? fromVoice[t] : t ? from[t * COUNT + now] : SILENCE;
    if (before === STAY) continue;
    if (now !== SILENCE) notes.push({ pitch: now + LOW, start: t / SECOND, end: end / SECOND });
    end = t;
    now = before;
  }
  return notes.reverse();
}

/** '도'로 가면서 아래에서 살짝 밀어 올린 짧은 음은 버릇이지 음표가 아님 */
function joinSlides(notes) {
  const list = [...notes];
  return list.filter((n, i) => {
    const next = list[i + 1];
    const up = next ? next.pitch - n.pitch : 0;
    const slides = next && next.start - n.end < 0.05 && n.end - n.start < SLIDE && up > 0 && up <= STEPS && n.end - n.start < next.end - next.start;
    if (slides) list[i + 1] = { ...next, start: n.start };
    return !slides;
  });
}

export function toTune(heard) {
  const seen = likeness(heard, drift(heard));
  const power = ({ pitch, start, end }) => { let sum = 0; const [a, b] = [start, end].map((s) => Math.round(s * SECOND)); for (let t = a; t < b; t += 1) sum += Math.exp(seen[t * COUNT + pitch - LOW]); return sum / (b - a); };
  return joinSlides(path(seen, begins(heard), heard.frames).filter(({ start, end }) => end - start >= SHORTEST)).map((n) => ({ ...n, power: power(n) }));
}
