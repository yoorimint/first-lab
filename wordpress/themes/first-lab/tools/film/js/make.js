// MP4 만들기: 1초에 30장씩 그려 담고 소리를 섞어 넣음
import { media, readySound } from '../../video/js/libs.js';
import { pieces } from '../../video/js/pieces.js';
import { paint } from './draw.js';
import { hasSound, mix } from './mix.js';
import { bitsFor, FPS, frameSize, showing, timeline, weightOf } from './plan.js';

const FRONT_LOAD = 100 * 1024 * 1024;

/** 이 기기가 만들 수 있는 가장 큰 크기 (side 부터 아래로) */
async function possible(film, sizeOf, side) {
  const { canEncodeVideo, Quality } = await media();
  for (const one of [side, 720, 540, 360].filter((s) => s <= side)) {
    const size = frameSize(film, sizeOf, one);
    if (await canEncodeVideo('avc', { ...size, quality: new Quality({ bitrate: bitsFor(size) }) })) return size;
  }
  throw new Error('이 브라우저는 영상을 새로 만들지 못해요. 크롬이나 사파리를 최신으로 바꿔 열어 주세요');
}

/** 장면 하나의 그림을 차례로 */
async function reader({ movie }, clip, times) {
  const { CanvasSink } = await media();
  const last = movie.start + movie.seconds - 0.001;
  const run = new CanvasSink(movie.picture, { poolSize: 2 }).canvasesAtTimestamps(times.map((t) => Math.min(last, movie.start + clip.from + t * clip.speed)));
  let held = null;
  return {
    async next() { const { value } = await run.next(); if (value) held = { picture: value.canvas, width: movie.width, height: movie.height }; return held; },
    close: () => run.return?.(),
  };
}

/** film → { blob, size }. stopped() 가 참이면 그만두고 null */
export async function makeFilm(film, sourceOf, { side, onProgress, stopped }) {
  const { AudioBufferSource, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget } = await media();
  const line = timeline(film);
  const size = await possible(film, (c) => sourceOf(c.key), side);
  const canvas = Object.assign(document.createElement('canvas'), size);
  const ctx = canvas.getContext('2d', { alpha: false });
  const box = pieces();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: weightOf(size, line.total) < FRONT_LOAD ? 'in-memory' : false }), target: new StreamTarget(box.writable, { chunked: true }) });
  const video = new CanvasSource(canvas, { codec: 'avc', quality: new Quality({ bitrate: bitsFor(size) }), keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: FPS });
  let sounds = null;
  if (hasSound(film, sourceOf)) {
    await readySound('aac');
    const audio = new AudioBufferSource({ codec: 'aac', quality: new Quality({ bitrate: 160e3 }) });
    output.addAudioTrack(audio);
    sounds = { audio, run: mix(film, line, sourceOf), until: 0 };
  }
  await output.start();
  const frames = Math.max(1, Math.round(line.total * FPS));
  const readers = new Map();
  try {
    for (let i = 0; i < frames; i += 1) {
      if (stopped()) { await output.cancel(); return null; }
      const t = i / FPS;
      while (sounds && sounds.until <= t) { // 그림보다 조금 앞서 소리를 담음
        const { value, done } = await sounds.run.next();
        if (done) { sounds.audio.close(); sounds = null; break; }
        await sounds.audio.add(value);
        sounds.until += value.duration;
      }
      const scenes = showing(line, t);
      const got = new Map();
      for (const { clip, start, end } of scenes) {
        const source = sourceOf(clip.key);
        if (clip.kind === 'photo') got.set(clip.id, source);
        if (clip.kind !== 'video') continue;
        if (!readers.has(clip.id)) {
          const times = [];
          for (let k = i; k < frames && k / FPS < end; k += 1) times.push(k / FPS - start);
          readers.set(clip.id, await reader(source, clip, times));
        }
        got.set(clip.id, await readers.get(clip.id).next());
      }
      for (const [id, one] of readers) if (!scenes.some((s) => s.clip.id === id)) { one.close(); readers.delete(id); }
      paint(ctx, size, scenes, film, ({ clip }) => got.get(clip.id));
      await video.add(t, 1 / FPS);
      if (i % 6 === 0) onProgress(i / frames);
    }
    while (sounds) { const { value, done } = await sounds.run.next(); if (done) { sounds.audio.close(); sounds = null; } else await sounds.audio.add(value); }
    video.close();
    await output.finalize();
  } finally { for (const one of readers.values()) one.close(); }
  return { blob: box.blob('video/mp4'), size };
}
