// 색과 글씨. 가지 색은 맨 위 가지마다 하나씩 (흰 바탕의 글씨로도, 흰 글씨의 바탕으로도 읽히는 진하기)
export const HUES = ['#1746b8', '#b4260f', '#0b7a4b', '#8a5300', '#6b2fb3', '#0b6b84', '#a81b66', '#4a5160'];
export const HUE_NAMES = ['파랑', '빨강', '초록', '갈색', '보라', '청록', '분홍', '회색'];
export const INK = '#17191e';
export const SOFT = '#5b606b';
/** 바탕색을 흰색과 섞음 */
export const tint = (hex, part) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * part).toString(16).padStart(2, '0')).join('')}`;

/** 옷: 가운데·첫 가지·나머지를 어떻게 칠하는지 */
export const THEMES = {
  line: { name: '가지 색', isLine: true, root: () => ({ fill: INK, color: '#ffffff' }), first: (hue) => ({ fill: hue, color: '#ffffff' }), rest: () => ({ color: INK }), link: (hue) => hue },
  box: { name: '상자', root: () => ({ fill: INK, color: '#ffffff' }), first: (hue) => ({ fill: tint(hue, 0.2), stroke: hue, color: INK }), rest: (hue) => ({ fill: '#ffffff', stroke: tint(hue, 0.55), color: INK }), link: (hue) => tint(hue, 0.7) },
  soft: { name: '옅은 색', root: () => ({ fill: '#ffe14d', color: INK }), first: (hue) => ({ fill: tint(hue, 0.24), color: INK }), rest: (hue) => ({ fill: tint(hue, 0.1), color: INK }), link: (hue) => tint(hue, 0.5) },
  mono: { name: '흑백 (인쇄)', root: () => ({ fill: '#ffffff', stroke: INK, color: INK }), first: () => ({ fill: '#ffffff', stroke: INK, color: INK }), rest: () => ({ color: INK }), isLine: true, link: () => INK },
};
/** 가지에 붙이는 표시. xmind: XMind 의 표시 이름 */
export const MARKS = [
  { id: 'p1', text: '①', name: '첫째', xmind: 'priority-1' }, { id: 'p2', text: '②', name: '둘째', xmind: 'priority-2' }, { id: 'p3', text: '③', name: '셋째', xmind: 'priority-3' },
  { id: 'star', text: '★', name: '중요', xmind: 'star-red' }, { id: 'done', text: '✔', name: '끝냄', xmind: 'task-done' }, { id: 'ask', text: '?', name: '모르겠음', xmind: 'symbol-question' }, { id: 'warn', text: '!', name: '조심', xmind: 'symbol-exclam' },
];
export const markText = (id) => MARKS.find((one) => one.id === id)?.text ?? '';
