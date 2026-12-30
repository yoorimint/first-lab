// 색과 크기. 여덟 색의 차례는 색약인 사람도 이웃한 색을 가려낼 수 있게 맞춘 것이라 바꾸지 말 것
export const HUES = [
  { name: '파랑', light: '#257de0', dark: '#338ced' },
  { name: '주황', light: '#f47230', dark: '#e76624' },
  { name: '청록', light: '#00b894', dark: '#00a888' },
  { name: '노랑', light: '#f2a600', dark: '#d28e05' },
  { name: '분홍', light: '#ee7fac', dark: '#e24d8b' },
  { name: '초록', light: '#008a17', dark: '#0aac23' },
  { name: '보라', light: '#6a4ce2', dark: '#9887ef' },
  { name: '빨강', light: '#ec4647', dark: '#eb6263' },
];
const PAPER = {
  light: { bg: '#ffffff', ink: '#191919', soft: '#5f636b', faint: '#e3e5ea', axis: '#a5aab4', calm: '#c3c7cf' },
  dark: { bg: '#191919', ink: '#efefef', soft: '#a8a8a8', faint: '#343434', axis: '#6b6b6b', calm: '#55585e' },
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
/** 칠 위에 얹을 글씨 색: 칠이 밝으면 검정 */
export const inkOn = (fill) => { const [r, g, b] = rgb(fill).map((v) => { const c = v / 255; return c <= 0.04 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#191919' : '#ffffff'; };

export const TONES = { many: '여러 색', one: '한 색을 진하고 옅게', gray: '흑백' };
/** 종이 색과 계열 n 개의 색. hue: 몇째 색부터 */
export function themeOf({ paper = 'light', hue = 0, tone = 'many' }, n) {
  const base = PAPER[paper];
  const first = tone === 'gray' ? (paper === 'light' ? '#3a3d44' : '#e6e6e6') : HUES[hue][paper];
  const colors = Array.from({ length: Math.max(1, n) }, (_, i) => {
    if (tone === 'many') return HUES[(hue + i) % HUES.length][paper];
    const t = n < 2 ? 0 : i / (n - 1);
    return t < 0.35 ? mix(first, '#000000', paper === 'light' && n > 2 ? 0.32 * (1 - t / 0.35) : 0) : mix(first, base.bg, ((t - 0.35) / 0.65) * 0.62);
  });
  return { ...base, colors };
}

/** 글씨 크기. 휴대폰으로 보는 사람이 많아 보통도 넉넉하게 */
export const SIZES = { 1: '작게', 1.25: '보통', 1.55: '크게' };
export const SHAPES = {
  wide: { name: '가로 (발표·블로그)', W: 1280, H: 720 },
  box: { name: '문서용 (4:3)', W: 1200, H: 900 },
  square: { name: '정사각형', W: 1080, H: 1080 },
  tall: { name: '세로 (쇼츠·스토리)', W: 1080, H: 1920 },
};
