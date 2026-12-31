// 뿌리 글자 옆의 ♯·♭ 을 가려 보는 작은 판별기 (글자 인식기는 ♯ 를 모름). 무게는 sign-net.js, 배운 방법은 automation/chord_net/
import { chances, dense, depth, loadNet, normal } from './net.js';
import { WEIGHTS } from './sign-net.js';

const [HIGH, WIDE] = [30, 42]; // 창 크기: 큰 글자 높이의 1.5배 × 2.1배
const LAYERS = [['a', 1, 16], ['b', 16, 32], ['c', 32, 32]];
const net = loadNet(WEIGHTS);

/** 창 하나(0~1, 잉크가 1) → { letters: A~G 의 가능성, signs: [없음, #, b] } */
export function judge(patch) {
  const n = net();
  const deep = depth(n, LAYERS, patch, WIDE, HIGH);
  return { letters: chances(dense(deep, n['r.weight'], n['r.bias'])), signs: chances(dense(deep, n['q.weight'], n['q.bias'])) };
}

/** 그림에서 창을 떠 옴. x: 뿌리 글자의 왼쪽 끝, mid: 글자 가운데 높이, tall: 큰 글자 높이 */
export function patchAt(pen, source, x, mid, tall) {
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, WIDE, HIGH);
  pen.drawImage(source, x - tall * 0.15, mid - tall * 0.75, tall * 2.1, tall * 1.5, 0, 0, WIDE, HIGH);
  const { data } = pen.getImageData(0, 0, WIDE, HIGH);
  return normal(data);
}
export const patchPen = () => Object.assign(new OffscreenCanvas(WIDE, HIGH).getContext('2d', { willReadFrequently: true }), { imageSmoothingQuality: 'high' });

const READ = { '#': [0.03, 0.95, 0.02], b: [0.06, 0.04, 0.9], '': [0.72, 0.22, 0.06] }; // 인식기가 그렇게 읽었을 때 진짜일 가능성
/** 조금씩 옮겨 가며 본 것과 인식기가 읽은 것을 합침 → { sign, sure } */
export function signAt(pen, source, { x, mid, tall }, read, slips = [0]) {
  const seen = slips.map((s) => judge(patchAt(pen, source, x + s * tall, mid, tall)).signs);
  const score = READ[read].map((p, k) => Math.log(p) + seen.reduce((sum, s) => sum + Math.log(s[k] + 1e-4), 0) / seen.length);
  const all = chances(score);
  const best = all.indexOf(Math.max(...all));
  return { sign: ['', '#', 'b'][best], sure: all[best] };
}
