// 막대 색. 흰 바탕의 글씨로도 읽히는 진하기
import { INK, tint } from '../../mind/js/look.js';

export { INK, tint };
export const HUES = ['#1746b8', '#0b7a4b', '#b4260f', '#6b2fb3', '#8a5300', '#0b6b84', '#a81b66', '#4a5160'];
export const HUE_NAMES = ['파랑', '초록', '빨강', '보라', '갈색', '청록', '분홍', '회색'];
export const SOFT = '#5b606b';
export const LINE = '#c9cdd6';
export const REST_BACK = '#f3f4f7';
export const HEAD_BACK = '#eceff5';
/** 한 줄의 색: { deep 묶음 막대·끝낸 부분, bar 일정 막대 } */
export function colorsOf({ hue, kind }, color) {
  const deep = color === 'mono' ? '#3c414c' : HUES[(color === 'one' ? 0 : hue) % HUES.length];
  return { deep, bar: kind === 'head' ? deep : tint(deep, color === 'mono' ? 0.55 : 0.72), pale: tint(deep, 0.34) };
}
