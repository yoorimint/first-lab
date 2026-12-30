// 움직이는 그래프: 한 장씩 그려 MP4·GIF 로. 화면에서 트는 것과 같은 layout() 을 씀
import { gifLib, media } from '../../video/js/libs.js';
import { pieces } from '../../video/js/pieces.js';
import { changed, showFor } from '../../video/js/gif.js';
import { bitsFor } from '../../film/js/plan.js';
import { measure, paint } from './draw.js';
import { layout, secondsOf } from './shape.js';

const HOLD = 0.45; // 영상에서 다 그려진 채로 보여 주는 몫 (순위 경주는 제 안에서 멈춤)
/** 영상의 어느 때(0..1) → 그림의 움직인 정도 */
export const motion = (chart, x) => (chart.kind === 'race' ? x : Math.min(1, x / (1 - HOLD)));
const even = (n) => Math.round(n / 2) * 2;
function sizes({ W, H }, short) { const k = short / Math.min(W, H); return { width: even(W * k), height: even(H * k) }; }
const board = (size) => { const canvas = Object.assign(document.createElement('canvas'), size); return { canvas, ctx: canvas.getContext('2d', { alpha: false, willReadFrequently: false }) }; };
const rest = () => new Promise((r) => { setTimeout(r); });

/** → Blob, 그만두면 null */
export async function toMp4(chart, data, { onProgress, stopped }) {
  const { canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget } = await media();
  const frame = layout(chart, data, measure, 1);
  let size = null;
  for (const short of [1080, 720, 540]) { const one = sizes(frame, short); if (await canEncodeVideo('avc', { ...one, quality: new Quality({ bitrate: bitsFor(one) }) })) { size = one; break; } }
  if (!size) throw new Error('이 브라우저는 영상을 만들지 못해요. 움짤(GIF)로 저장하거나 크롬·사파리 새 판에서 열어 주세요');
  const { canvas, ctx } = board(size);
  const fps = 30;
  const count = Math.round(secondsOf(chart, data) * fps);
  const box = pieces();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new StreamTarget(box.writable, { chunked: true }) });
  const video = new CanvasSource(canvas, { codec: 'avc', quality: new Quality({ bitrate: bitsFor(size) }), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  for (let i = 0; i < count; i += 1) {
    if (stopped()) { await output.cancel(); return null; }
    paint(ctx, layout(chart, data, measure, motion(chart, i / (count - 1))), size.width, size.height);
    await video.add(i / fps, 1 / fps);
    if (i % 10 === 0) { onProgress(i / count); await rest(); }
  }
  video.close();
  await output.finalize();
  return box.blob('video/mp4');
}

const CLEAR = 255;
/** 카톡·블로그용 움짤. 긴 것은 장수를 줄여 파일을 작게 */
export async function toGif(chart, data, { onProgress, stopped }) {
  const { GIFEncoder, applyPalette, quantize } = await gifLib();
  const size = sizes(layout(chart, data, measure, 1), 480);
  const { ctx } = board(size);
  const seconds = secondsOf(chart, data);
  const fps = seconds > 30 ? 8 : seconds > 12 ? 10 : 15;
  const count = Math.round(seconds * fps);
  const read = (x) => { paint(ctx, layout(chart, data, measure, motion(chart, x)), size.width, size.height); return ctx.getImageData(0, 0, size.width, size.height).data; };
  const samples = [0.15, 0.4, 0.7, 1].map((x) => read(x).filter((_, i) => (i >> 2) % 3 === 0));
  const all = new Uint8Array(samples.reduce((n, s) => n + s.length, 0));
  samples.reduce((at, s) => { all.set(s, at); return at + s.length; }, 0);
  const palette = quantize(all, 255);
  const colors = [...palette];
  while (colors.length < 256) colors.push([0, 0, 0]);
  const gif = GIFEncoder();
  let before = null;
  const from = chart.kind === 'race' ? 0 : Math.ceil((1 - HOLD) * (count - 1)); // 되풀이되므로 다 그려진 모습부터: 멈춘 그림으로 보여 주는 곳에서 빈 그림이 되지 않게
  for (let i = 0; i < count; i += 1) {
    if (stopped()) return null;
    const now = applyPalette(read(((i + from) % count) / (count - 1)), palette);
    gif.writeFrame(changed(now, before), size.width, size.height, { palette: i ? undefined : colors, delay: showFor(i, fps), transparent: i > 0, transparentIndex: CLEAR, dispose: 1 });
    before = now;
    if (i % 3 === 0) { onProgress(i / count); await rest(); }
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
