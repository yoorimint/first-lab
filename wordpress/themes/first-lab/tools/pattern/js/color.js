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
/** 거리의 제곱. 색깔(빨강·주황…)이 다른 것을 가장 무겁게, 밝기를 가장 가볍게: 빨강이 벽돌색으로, 하늘색이 보라로 가지 않게 */
export function gap(a, b) {
  const strong = Math.hypot(a[1], a[2]) - Math.hypot(b[1], b[2]);
  const hue = Math.max(0, (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 - strong ** 2);
  return 0.6 * (a[0] - b[0]) ** 2 + 1.5 * strong ** 2 + 3 * hue;
}
export function nearest(lab, labs, among = labs.keys()) {
  let [best, least] = [-1, Infinity];
  for (const i of among) { const d = gap(lab, labs[i]); if (d < least) [best, least] = [i, d]; }
  return best;
}
/** 바탕색 위에서 잘 보이는 글자색 */
export const inkOn = (hex) => (toLab(fromHex(hex))[0] > 0.62 ? '#16181d' : '#ffffff');

/** 이름에만 쓰는 색: 실·비즈에는 탁한 색이 많아 '회색'·'연갈색'만으로는 헷갈림 */
const MUTED = '고동색 594937,진회색 444444,진한 회색 5e5f60,보랏빛 회색 8f8496,연보랏빛 회색 b9aebf,분홍빛 갈색 a07a72,분홍빛 회색 b8a3a0,연분홍빛 회색 d9c7c3,푸른 회색 8496a6,연한 푸른 회색 b9c7d3,진한 푸른 회색 4a5a6b,초록빛 회색 8a968a,연한 초록빛 회색 b9c4b5,카키 7a7355,연한 카키 b5ad86,팥색 6e3338,연한 분홍 fbdde2,연한 하늘 d3e7f3,연한 민트 d3ece0,연한 노랑 fff7c8,진한 베이지 b89b78,황토 b5752e,밤색 5c3a2e,탁한 분홍 c98a90,탁한 청록 5f8a8b,진청록 17575c,진한 하늘 5aa9dc,밝은 파랑 3f8fe0,진파랑 1b4a9c,연한 살구 fbdcc2,진한 주황 d85a16,형광 연두 a6e22e,밝은 초록 35c25a,쑥색 6f8060'
  .split(',').map((one) => ({ code: one.slice(0, -7), hex: `#${one.slice(-6)}` }));
const names = [...PALETTES.yarn.colors, ...MUTED];
const nameLabs = names.map(({ hex }) => toLab(fromHex(hex)));
/** 한 도안 안에서 이름이 겹치면 밝은 것부터 가름: 재료를 이름으로 찾으므로 */
export function namesOf(hexes) {
  const list = hexes.map(nameOf);
  return list.map((name, i) => {
    const same = [...list.keys()].filter((at) => list[at] === name).sort((a, b) => toLab(fromHex(hexes[b]))[0] - toLab(fromHex(hexes[a]))[0]);
    const at = same.indexOf(i);
    if (same.length === 1) return name;
    if (same.length === 2) return `${name}(${['밝은 쪽', '어두운 쪽'][at]})`;
    return same.length === 3 ? `${name}(${['밝은 쪽', '중간', '어두운 쪽'][at]})` : `${name}-${at + 1}`;
  });
}
/** 색 번호에 붙일 우리말 이름 */
export function nameOf(hex) {
  const lab = toLab(fromHex(hex));
  if (lab[0] > 0.93 && Math.hypot(lab[1], lab[2]) < 0.02) return '흰색'; // 살짝 푸른 흰 비즈가 '아이보리'로 나오던 것
  return names[nearest(lab, nameLabs)].code;
}
