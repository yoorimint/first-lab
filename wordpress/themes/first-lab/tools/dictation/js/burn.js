// 영상 위에 자막 그리기
import { wrap } from '../../video/js/gif.js';

const FONT = '"IBM Plex Sans KR", sans-serif';
const LOOKS = {
  plain: { fill: '#fff' },
  edge: { fill: '#fff', edge: '#000' },
  yellow: { fill: '#ffe14d', edge: '#000' },
  band: { fill: '#fff', band: 'rgb(0 0 0 / .72)' },
};
/** 한 번에 보이는 글자 수. 세로 영상은 좁아서 짧게 */
export const lettersFor = ({ width, height }, size = 1) => Math.round((width < height ? 15 : 28) / size);
export const readyFont = (text) => document.fonts.load(`700 40px ${FONT}`, text).catch(() => {}); // 못 받으면 기기 글씨로

/** 시각 t 에 보일 자막 */
export function captionAt(captions, t) {
  let [low, high] = [0, captions.length - 1];
  while (low <= high) {
    const middle = (low + high) >> 1;
    const one = captions[middle];
    if (t < one.from) high = middle - 1; else if (t >= one.to) low = middle + 1; else return one.text;
  }
  return '';
}

export function drawCaption(ctx, text, { width, height }, { look, place, size }) {
  if (!text) return;
  const tall = width < height;
  const { fill, edge, band } = LOOKS[look];
  const letter = Math.max(12, Math.round((tall ? width * 0.066 : Math.min(height * 0.066, width * 0.045)) * Number(size)));
  Object.assign(ctx, { font: `700 ${letter}px ${FONT}`, textAlign: 'center', textBaseline: 'middle', lineJoin: 'round', lineWidth: letter * 0.24 });
  const rows = wrap(text, width * 0.88, (t) => ctx.measureText(t).width);
  const step = letter * 1.32;
  const all = rows.length * step;
  // 세로 영상 아래쪽은 쇼츠·릴스의 제목과 단추가 가리므로 더 올림
  const top = { low: height * (tall ? 0.78 : 0.94) - all, middle: (height - all) / 2, high: height * (tall ? 0.12 : 0.06) }[place];
  rows.forEach((row, i) => {
    const y = top + step * (i + 0.5);
    if (band) { const w = ctx.measureText(row).width + letter * 0.7; ctx.fillStyle = band; ctx.fillRect((width - w) / 2, top + step * i, w, step + 0.5); }
    if (edge) { ctx.strokeStyle = edge; ctx.strokeText(row, width / 2, y); }
    ctx.fillStyle = fill;
    ctx.fillText(row, width / 2, y);
  });
}
