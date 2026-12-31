// 색 견주기: 눈에 보이는 차이로 가장 가까운 실·비즈 고르기 (OKLab). 화면 없음 (검사: tests/test_pattern_tool.mjs)
import { PALETTES } from './palettes.js';

const linear = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
/** 빨강·초록·파랑(0~255) → OKLab. 두 색의 거리가 눈에 보이는 차이와 비슷함 (1 = 검정과 흰색) */
export function toLab([r, g, b]) {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const fromHex = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
/** 거리의 제곱. 색깔 차이를 밝기 차이보다 조금 무겁게: 살색이 회색으로 가지 않게 */
export const gap = (a, b) => (a[0] - b[0]) ** 2 + 2 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
export function nearest(lab, labs, among = labs.keys()) {
  let [best, least] = [-1, Infinity];
  for (const i of among) { const d = gap(lab, labs[i]); if (d < least) [best, least] = [i, d]; }
  return best;
}
/** 바탕색 위에서 잘 보이는 글자색 */
export const inkOn = (hex) => (toLab(fromHex(hex))[0] > 0.62 ? '#16181d' : '#ffffff');

const names = PALETTES.yarn.colors;
const nameLabs = names.map(({ hex }) => toLab(fromHex(hex)));
/** 색 번호에 붙일 우리말 이름 */
export function nameOf(hex) {
  const lab = toLab(fromHex(hex));
  if (lab[0] > 0.93 && Math.hypot(lab[1], lab[2]) < 0.02) return '흰색'; // 살짝 푸른 흰 비즈가 '아이보리'로 나오던 것
  return names[nearest(lab, nameLabs)].code;
}
