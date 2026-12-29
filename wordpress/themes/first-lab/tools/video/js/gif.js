// 움짤(GIF) 만들기
import { gifLib } from './libs.js';
import { frames } from './movie.js';

export const MAX_GIF = 15; // 초. 더 길면 파일이 너무 커짐
export const SIZES = { small: { long: 320, fps: 10 }, normal: { long: 480, fps: 12 }, big: { long: 640, fps: 15 } };
const CLEAR = 255; // 앞 장면과 같은 점 (색 번호 하나를 비워 둠)

export function gifSize({ width, height }, long) {
  const scale = Math.min(1, long / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 앞 장면에서 달라진 점만 남김 → 파일이 훨씬 작아짐 */
export function changed(now, before) {
  if (!before) return now;
  const out = new Uint8Array(now.length);
  for (let i = 0; i < now.length; i++) out[i] = now[i] === before[i] ? CLEAR : now[i];
  return out;
}

/** 장면 차례. 되감기를 켜면 갔다가 돌아옴 */
export const order = (n, back) => [...Array(n).keys(), ...(back ? [...Array(Math.max(0, n - 2)).keys()].map((i) => n - 2 - i) : [])];

/** i번째 장면을 보여 줄 시간(ms). 움짤은 0.01초 단위라, 반올림한 나머지를 다음 장면에 넘겨 전체 길이를 맞춤 */
export const showFor = (i, fps) => (Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)) * 10;

/** 글을 폭에 맞게 나눔. measure(글) → 폭 */
export function wrap(text, width, measure) {
  return String(text).split('\n').flatMap((line) => {
    const rows = [''];
    for (const ch of line.trim()) {
      if (rows.at(-1) && measure(rows.at(-1) + ch) > width) {
        const space = rows.at(-1).lastIndexOf(' ');
        if (ch !== ' ' && space > 0) { const tail = rows.at(-1).slice(space + 1); rows[rows.length - 1] = rows.at(-1).slice(0, space); rows.push(tail); } else rows.push('');
      }
      if (ch !== ' ' || rows.at(-1)) rows[rows.length - 1] += ch;
    }
    return rows.map((r) => r.trim()).filter(Boolean);
  });
}

/** 아래쪽 가운데에 흰 글씨 + 검은 테두리 */
export function caption(ctx, text, { width, height }) {
  if (!text.trim()) return;
  const size = Math.max(14, Math.round(width * 0.085));
  Object.assign(ctx, { font: `700 ${size}px "IBM Plex Sans KR", sans-serif`, textAlign: 'center', textBaseline: 'alphabetic', lineJoin: 'round', lineWidth: size * 0.22, strokeStyle: '#000', fillStyle: '#fff' });
  const rows = wrap(text, width * 0.92, (t) => ctx.measureText(t).width);
  rows.forEach((row, i) => {
    const y = height - size * 0.55 - (rows.length - 1 - i) * size * 1.2;
    ctx.strokeText(row, width / 2, y);
    ctx.fillText(row, width / 2, y);
  });
}

export async function makeGif(movie, { from, to, size, text = '', back = false, turn = 0 }, { onProgress, stopped }) {
  const { GIFEncoder, applyPalette, quantize } = await gifLib();
  const { long, fps } = SIZES[size];
  const box = gifSize(turn % 180 ? { width: movie.height, height: movie.width } : movie, long);
  const count = Math.max(2, Math.round((to - from) * fps));
  const times = Array.from({ length: count }, (_, i) => from + i / fps);
  const canvas = new OffscreenCanvas(box.width, box.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const read = (picture) => { if (picture) ctx.drawImage(picture, 0, 0, box.width, box.height); caption(ctx, text, box); return ctx.getImageData(0, 0, box.width, box.height).data; };
  const option = { ...box, fit: 'fill', rotation: turn ? (((await movie.picture.getRotation()) + turn) % 360) : undefined, poolSize: 1 };

  const samples = []; // 색 고르기: 여덟 장면에서 골고루
  for await (const picture of frames(movie, times.filter((_, i) => i % Math.ceil(count / 8) === 0), option)) samples.push(read(picture).filter((_, i) => (i >> 2) % 5 === 0));
  const all = new Uint8Array(samples.reduce((n, s) => n + s.length, 0));
  samples.reduce((at, s) => { all.set(s, at); return at + s.length; }, 0);
  const palette = quantize(all, 255);

  const drawn = [];
  for await (const picture of frames(movie, times, option)) {
    if (stopped()) return null;
    drawn.push(applyPalette(read(picture), palette));
    onProgress(drawn.length / count * 0.85);
    await new Promise((r) => { setTimeout(r); });
  }
  const gif = GIFEncoder();
  const colors = [...palette];
  while (colors.length < 256) colors.push([0, 0, 0]); // 비워 둔 번호까지 256색
  let before = null;
  for (const [i, at] of order(count, back).entries()) {
    gif.writeFrame(changed(drawn[at], before), box.width, box.height, { palette: i ? undefined : colors, delay: showFor(i, fps), transparent: i > 0, transparentIndex: CLEAR, dispose: 1 });
    before = drawn[at];
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
