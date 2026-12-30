// 근무마다의 색. 화면(tool.css 의 .rs-0…)·그림·엑셀이 같은 색을 씀
export const HUES = [
  { back: '#ffe9a8', text: '#4a3500' }, // 낮
  { back: '#ffc9ad', text: '#5c1f00' }, // 오후
  { back: '#33427a', text: '#ffffff' }, // 밤
  { back: '#bfe8c9', text: '#0d3d1c' },
  { back: '#d9c9f5', text: '#2d1260' },
  { back: '#b9e3f2', text: '#06384a' },
];
export const REST = { back: '#ffffff', text: '#626877' };
export const AWAY = { back: '#e7e9ef', text: '#3a3f4b' }; // 연차·교육
export const RED = '#c4261d';
export const BLUE = '#1747b8';
/** 칸에 적힌 말 → 색 */
export function hueOf(value, shifts, off) {
  const one = shifts.find(({ code }) => code === value);
  return one ? HUES[one.hue % HUES.length] : !value || value === off ? REST : AWAY;
}
