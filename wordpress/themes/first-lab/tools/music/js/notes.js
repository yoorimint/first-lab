// 건반마다의 가능성 → 친 음 [{ pitch, start, end, power }] (초)
import { isPlayed } from './judge.js';
import { KEYS, LOWEST, RATE, STEP } from './listen.js';

const SECOND = RATE / STEP; // 1초가 몇 칸인지
const HIT = 0.3; // 누른 순간일 수 있는 가장 낮은 값
const APART = 8; // 같은 건반을 이보다 빨리 두 번 치지 않음 (칸)
const RING = 0.18; // 이보다 크면 아직 울리는 중
const GAP = 8; // 이만큼 조용하면 끝난 것 (칸)
const SURE = 0.6;
const OVERTONES = [12, 19, 24, 28, 31, 34, 36]; // 한 음에 섞여 울리는 배음까지의 거리 (반음)
const ALONE = 15; // 이웃 음보다 이만큼 넘게 높이 홀로 떨어진 음은 더 까다롭게

export function toNotes({ note, onset, frames }, sure = SURE) {
  const most = (from, start, stop, key) => {
    let top = 0;
    if (key >= 0 && key < KEYS) for (let t = Math.max(0, start); t < Math.min(frames, stop); t += 1) top = Math.max(top, from[t * KEYS + key]);
    return top;
  };
  /** 판별기에 주는 재료. 차례를 바꾸면 judge.js 의 숫자도 다시 배워야 함 */
  const clues = (t, key, loudest) => {
    const beside = (step) => most(onset, t - 3, t + 4, key + step);
    let after = 0;
    const stop = Math.min(frames, t + 12);
    for (let k = t; k < stop; k += 1) after += note[k * KEYS + key];
    return [onset[t * KEYS + key], most(note, t, t + 16, key), after / (stop - t), most(note, t - 6, t - 1, key), beside(-12), most(note, t, t + 12, key - 12), beside(-19), beside(-24), beside(12), Math.max(beside(-1), beside(1)), loudest(t), key / KEYS, Math.max(beside(-7), beside(-5), beside(-28)), most(note, t + 12, t + 30, key)];
  };
  const tops = Float32Array.from({ length: frames }, (_, t) => onset.subarray(t * KEYS, (t + 1) * KEYS).reduce((a, b) => Math.max(a, b), 0));
  const loudest = (t) => tops.subarray(Math.max(0, t - 3), t + 4).reduce((a, b) => Math.max(a, b), 0);

  const out = [];
  const doubtful = []; // 아깝게 떨어진 음
  for (let key = 0; key < KEYS; key += 1) {
    const heard = peaks((t) => onset[t * KEYS + key], frames).map((t) => ({ t, chance: isPlayed(clues(t, key, loudest)) }));
    const played = heard.filter(({ chance }) => chance > sure);
    heard.forEach(({ t, chance }) => {
      const end = ringEnd((k) => note[k * KEYS + key], t, played.find((p) => p.t > t)?.t ?? frames);
      (chance > sure ? out : doubtful).push({ pitch: key + LOWEST, start: t / SECOND, end: end / SECOND, power: onset[t * KEYS + key] * most(note, t, t + 16, key), chance, onset: onset[t * KEYS + key] });
    });
  }
  return fillTune(dropOvertones(out.sort(byStart)), doubtful);
}
const byStart = (a, b) => a.start - b.start || a.pitch - b.pitch;

/** 가락(맨 위 음)이 빈 자리에 들렸던 음이 있으면 되살림. 앞뒤 가락과 높이가 비슷할 때만 */
export function fillTune(notes, doubtful) {
  const tops = notes.filter((n) => !notes.some((m) => m.pitch > n.pitch && Math.abs(m.start - n.start) < 0.06));
  const back = doubtful.filter((n) => {
    if (n.chance < 0.2 || n.onset < 0.5) return false;
    if (notes.some((m) => m.pitch >= n.pitch - 9 && Math.abs(m.start - n.start) < 0.3)) return false; // 이미 가락이 있음
    const near = tops.filter((m) => Math.abs(m.start - n.start) < 1.6 && m.pitch > n.pitch - 12);
    const sides = [near.filter((m) => m.start < n.start).at(-1), near.find((m) => m.start > n.start)];
    return sides.every((m) => m && Math.abs(m.pitch - n.pitch) <= 5);
  });
  return back.length ? [...notes, ...back].sort(byStart) : notes;
}

/** 같이 친 음에서 홀로 높이 떨어져 있고 딱 배음 자리이면, 아주 뚜렷할 때만 남김 */
function dropOvertones(notes) {
  return notes.filter((n, i) => {
    const lower = notes.slice(Math.max(0, i - 12), i + 12).filter((m) => m.pitch < n.pitch && Math.abs(m.start - n.start) < 0.06);
    if (!lower.length || n.pitch - Math.max(...lower.map((m) => m.pitch)) < ALONE) return true;
    return !lower.some((m) => OVERTONES.includes(n.pitch - m.pitch) && n.power < m.power * 0.4);
  });
}

/** 봉우리 자리들. 너무 붙어 있으면 높은 쪽만 */
function peaks(at, frames) {
  const out = [];
  for (let t = 1; t < frames - 1; t += 1) {
    if (at(t) < HIT || at(t) < at(t - 1) || at(t) <= at(t + 1)) continue;
    if (!out.length || t - out.at(-1) >= APART) out.push(t);
    else if (at(t) > at(out.at(-1))) out[out.length - 1] = t;
  }
  return out;
}

function ringEnd(hum, start, stop) {
  let end = Math.min(start + APART, stop);
  for (let t = start + 1, quiet = 0; t < stop && quiet < GAP; t += 1) if (hum(t) >= RING) { end = t + 1; quiet = 0; } else quiet += 1;
  return Math.max(end, start + 1);
}
