// 노래를 겹치는 조각으로 나눠 일꾼들에게 맡기고, 돌아온 목소리를 이어 붙임
import { PIECE } from './net.js';

export const RATE = 44100;
const OVER = 24 * 1024; // 조각끼리 겹치는 길이. 조각의 끝은 앞뒤를 몰라 덜 정확하므로 서서히 넘김
const HOP = PIECE - OVER;
const LOUD = 0.3; // 모델이 가장 잘 알아듣는 크기 (평균). 작게 녹음된 노래도 여기에 맞춰 넣음

/**
 * left·right: Float32Array (44.1kHz). workers: (왼쪽 조각, 오른쪽 조각, 한 만큼 알림) → [왼쪽 목소리, 오른쪽 목소리] 를 하는 함수들. 저마다 빈 조각을 가져감
 * → 목소리 { left, right } (into 를 주면 거기에 담음), 그만두면 null. 반주는 원래 소리에서 빼면 됨 (둘을 더하면 원래 소리 그대로)
 */
export async function takeVoice(left, right, workers, { progress = () => {}, stopped = () => false, into = null } = {}) {
  const voice = into ?? { left: new Float32Array(left.length), right: new Float32Array(left.length) };
  const count = Math.max(1, Math.ceil((left.length - OVER) / HOP));
  const size = LOUD / Math.max(1e-4, average(left, right));
  const parts = new Float32Array(count); // 조각마다 한 만큼 (0~1)
  const tick = (i, part) => { parts[i] = part; progress(parts.reduce((a, b) => a + b) / count); };
  let next = 0;
  await Promise.all(workers.map(async (run) => {
    while (next < count && !stopped()) {
      const i = next;
      next += 1;
      const at = i * HOP;
      const piece = (side) => { const p = new Float32Array(PIECE); side.subarray(at, at + PIECE).forEach((v, n) => { p[n] = v * size; }); return p; };
      const made = await run(piece(left), piece(right), (part) => tick(i, part));
      if (stopped()) return;
      [voice.left, voice.right].forEach((side, c) => join(side, made[c], at, size, { first: i === 0, last: i === count - 1 }));
      tick(i, 1);
    }
  }));
  return stopped() ? null : voice;
}

const average = (...all) => Math.sqrt(all.reduce((a, side) => a + side.reduce((b, v) => b + v * v, 0) / side.length, 0) / all.length);

/** 넣을 때 키운 크기를 되돌려 더함. 겹치는 양 끝은 옆 조각과 합쳐 1 이 되게 줄임 */
function join(side, made, at, size, { first, last }) {
  const length = Math.min(PIECE, side.length - at);
  for (let i = 0; i < length; i += 1) {
    const share = Math.min(first ? 1 : (i + 0.5) / OVER, last ? 1 : (PIECE - i - 0.5) / OVER, 1);
    side[at + i] += (made[i] * share) / size;
  }
}
