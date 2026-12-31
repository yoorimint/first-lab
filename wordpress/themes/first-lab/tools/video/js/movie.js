// 영상 열기·줄이기·자르기·소리 꺼내기 (읽고 쓰는 일은 mediabunny, 그림을 바꾸는 일은 브라우저가 함)
import { media, readySound } from './libs.js';
import { pieces } from './pieces.js';
import { keepBits, lower } from './plan.js';

const FRONT_LOAD = 100 * 1024 * 1024; // 이보다 작으면 사이트에 올렸을 때 바로 재생되게 정보를 앞에 둠
const NO_SHIFT = 0.05; // 소리·그림 조각을 그대로 옮길 때 봐주는 어긋남(초)

/** 파일 → { file, name, input, picture, seconds, width, height, fps, size, sound, hdr, readable } */
export async function openMovie(file) {
  try { return await readMovie(file); } catch (e) {
    if (/[가-힣]/.test(e.message)) throw e;
    throw new Error('파일이 끝까지 받아지지 않았거나 깨진 영상이에요. 원본을 다시 받아서 넣어 주세요', { cause: e });
  }
}

async function readMovie(file) {
  const { ALL_FORMATS, BlobSource, Input } = await media();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  if (!(await input.canRead())) throw new Error('읽을 수 없는 파일이에요. MP4·MOV·WebM·MKV 동영상을 골라 주세요');
  const picture = await input.getPrimaryVideoTrack();
  if (!picture) throw new Error('그림이 없는 파일이에요. 동영상 파일을 골라 주세요');
  const track = await input.getPrimaryAudioTrack();
  const [start, end] = [Math.max(0, await input.getFirstTimestamp()), await input.computeDuration()];
  const rate = await picture.computeFrameRateMetrics().catch(() => null);
  return {
    file, input, picture, track, start,
    name: file.name.replace(/\.[^.]+$/, '') || '동영상',
    seconds: end - start,
    width: await picture.getDisplayWidth(),
    height: await picture.getDisplayHeight(),
    fps: Math.min(rate?.bestGuessFrameRate || 30, 240),
    size: file.size,
    codec: await picture.getCodec(),
    readable: await picture.canDecode(),
    hdr: await picture.hasHighDynamicRange().catch(() => false),
    sound: track && { codec: await track.getCodec(), readable: await track.canDecode(), bits: Math.round((await track.computePacketStats(200)).averageBitrate) },
  };
}

export const UNREADABLE = '이 브라우저가 풀지 못하는 영상이에요. 크롬이나 사파리를 최신으로 바꿔 열거나, 찍은 휴대폰에서 바로 해 보세요';

/** 새 파일로 옮겨 적음. part = { from, to, video, audio, copy, format, type, expect(어림 크기) }, watch = { onProgress, onCancel } */
async function remake(movie, part, watch = {}) {
  const { Conversion, Output, StreamTarget } = await media();
  const box = pieces();
  const output = new Output({ format: part.format, target: new StreamTarget(box.writable, { chunked: true }) });
  const whole = part.from <= 0 && part.to >= movie.seconds - 0.01;
  const conversion = await Conversion.init({
    input: movie.input, output, tracks: 'primary', video: part.video, audio: part.audio, copy: part.copy ?? { shiftTolerance: NO_SHIFT },
    ...(!whole && { trim: { start: movie.start + part.from, end: movie.start + part.to } }),
    tags: {}, // 찍은 곳(위치)·기기 이름은 옮기지 않음
    showWarnings: false,
  });
  const lost = conversion.discardedTracks.map(({ track }) => track.type);
  if (!conversion.isValid || (lost.includes('video') && !part.video?.discard)) throw new Error(UNREADABLE);
  conversion.onProgress = (ratio) => watch.onProgress?.(ratio);
  watch.onCancel?.(() => conversion.cancel());
  await conversion.execute();
  return { blob: box.blob(part.type), silent: lost.includes('audio') && !part.audio?.discard };
}

async function mp4(expect) {
  const { Mp4OutputFormat } = await media();
  return new Mp4OutputFormat({ fastStart: expect < FRONT_LOAD ? 'in-memory' : false });
}

/** 장면을 보통 화면 색으로 다시 그림 (밝기 범위가 넓은 HDR 을 그대로 넘기면 물 빠진 색이 됨). over(ctx, 초, canvas) 로 그 위에 덧그림 */
function painter(over) {
  let canvas;
  return (sample) => {
    if (canvas?.width !== sample.displayWidth || canvas.height !== sample.displayHeight) canvas = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
    const ctx = canvas.getContext('2d', { alpha: false });
    sample.draw(ctx, 0, 0, canvas.width, canvas.height);
    over?.(ctx, sample.timestamp, canvas);
    return canvas;
  };
}

/** 이 브라우저가 만들 수 있는 크기인지. 큰 화면을 못 만들면 작은 쪽으로 */
async function drawable(size, video) {
  const { canEncodeVideo, Quality } = await media();
  for (const scale of [1, 2 / 3, 1 / 2, 1 / 3]) {
    const [width, height] = [size.width, size.height].map((n) => Math.round((n * scale) / 2) * 2);
    if (await canEncodeVideo('avc', { width, height, quality: new Quality({ bitrate: video }) })) return { width, height };
  }
  throw new Error('이 브라우저는 영상을 새로 만들지 못해요. 크롬이나 사파리를 최신으로 바꿔 열어 주세요');
}

const soundPart = async (movie, keep, bits) => {
  if (!keep || !movie.sound) return { discard: true };
  await readySound('aac');
  const { Quality } = await media();
  return { codec: 'aac', ...(bits && bits < movie.sound.bits * 0.8 && { quality: new Quality({ bitrate: bits }), forceTranscode: true }) };
};

async function redraw(movie, { from, to, width, height, fps, video, audio, sound, turn = 0, crop, over, voice }, watch) {
  if (!movie.readable) throw new Error(UNREADABLE);
  const { Quality } = await media();
  const size = await drawable({ width, height }, video);
  const [w, h] = turn % 180 ? [size.height, size.width] : [size.width, size.height];
  const expect = ((video + (audio ?? 128e3)) * (to - from)) / 8;
  return remake(movie, {
    from, to, type: 'video/mp4', format: await mp4(expect), audio: voice ?? await soundPart(movie, sound, audio),
    video: {
      codec: 'avc', width: w, height: h, fit: 'contain', rotate: turn, quality: new Quality({ bitrate: video }), keyFrameInterval: 2, forceTranscode: true, allowTransformationMetadata: false, ...(crop && { crop }),
      ...(movie.fps > fps * 1.1 && { frameRate: fps }), ...((movie.hdr || over) && { process: painter(over) }),
    },
  }, watch);
}

/** 용량 줄이기. limit 이 있으면 넘치지 않을 때까지 다시 만듦 */
export async function shrink(movie, { from, to, plan, limit, sound, turn = 0 }, watch) {
  let { video } = plan;
  for (let round = 0; ; round++) {
    const made = await redraw(movie, { from, to, ...plan, video, sound, turn }, watch);
    if (!limit || made.blob.size <= limit) return made;
    if (round === 2) throw new Error('그 크기까지는 줄이지 못했어요. 앞뒤를 더 잘라 내거나 크기를 조금 크게 적어 주세요');
    video = lower({ video }, made.blob.size, limit);
  }
}

/** 화질 그대로 자르면 실제로 시작하는 곳: 고른 순간 바로 앞의 온전한 장면 */
export async function cleanStart(movie, from) {
  if (from <= 0) return 0;
  const { EncodedPacketSink } = await media();
  const packet = await new EncodedPacketSink(movie.picture).getKeyPacket(movie.start + from, { verifyKeyPackets: true });
  return Math.max(0, (packet?.timestamp ?? movie.start) - movie.start);
}

export const canCopy = (movie) => ['avc', 'hevc'].includes(movie.codec);

/** 자르기. exact 면 고른 순간에 딱 맞추고(새로 만듦), 아니면 화질 그대로 옮겨 담음. crop: { left, top, width, height } 이면 화면도 그만큼만 (새로 만듦) */
export async function cut(movie, { from, to, exact, sound, turn = 0, crop }, watch) {
  const { width, height } = crop ?? movie;
  if (exact || crop || !canCopy(movie)) return redraw(movie, { from, to, width, height, fps: movie.fps, video: keepBits(movie), sound, turn, crop }, watch);
  return remake(movie, {
    from, to, type: 'video/mp4', format: await mp4((movie.size * (to - from)) / movie.seconds),
    video: { rotate: turn }, audio: await soundPart(movie, sound), copy: { shiftTolerance: Infinity },
  }, watch);
}

/** 장면마다 over(ctx, 초, canvas) 로 덧그린 새 영상 (자막 넣기) */
export const paintOver = (movie, over, watch) => redraw(movie, { from: 0, to: movie.seconds, width: movie.width, height: movie.height, fps: movie.fps, video: keepBits(movie), sound: true, over }, watch);

/** 그림은 그대로 두고 소리만 바꿈. soundOf(시작 초, 점 수) → 쪽마다의 점들 */
export async function swapSound(movie, { rate, sides, bits, soundOf }, watch) {
  await readySound('aac');
  const { AudioSample, Quality } = await media();
  const process = async (sample) => {
    const lines = await soundOf(sample.timestamp - movie.start, sample.numberOfFrames);
    const data = new Float32Array(sample.numberOfFrames * sides);
    lines.forEach((line, c) => data.set(line, c * sample.numberOfFrames));
    return new AudioSample({ data, format: 'f32-planar', numberOfChannels: sides, sampleRate: rate, timestamp: sample.timestamp });
  };
  const voice = { codec: 'aac', numberOfChannels: sides, sampleRate: rate, quality: new Quality({ bitrate: bits }), forceTranscode: true, process, processedNumberOfChannels: sides, processedSampleRate: rate };
  const whole = { from: 0, to: movie.seconds };
  if (!canCopy(movie)) return redraw(movie, { ...whole, width: movie.width, height: movie.height, fps: movie.fps, video: keepBits(movie), voice }, watch);
  return remake(movie, { ...whole, type: 'video/mp4', format: await mp4(movie.size), video: {}, audio: voice, copy: { shiftTolerance: Infinity } }, watch);
}

/** 소리만 꺼내기 */
export async function takeSound(movie, { from, to, kind }, watch) {
  if (!movie.sound) throw new Error('소리가 없는 영상이에요');
  const { Mp3OutputFormat, Mp4OutputFormat, Quality } = await media();
  await readySound(kind === 'mp3' ? 'mp3' : 'aac');
  const made = await remake(movie, {
    from, to, video: { discard: true }, ...(kind === 'mp3'
      ? { type: 'audio/mpeg', format: new Mp3OutputFormat(), audio: { codec: 'mp3', numberOfChannels: 2, sampleRate: 44100, quality: new Quality({ bitrate: 192e3 }) } }
      : { type: 'audio/mp4', format: new Mp4OutputFormat({ fastStart: 'in-memory' }), audio: { codec: 'aac' } }),
  }, watch);
  if (made.silent) throw new Error('이 브라우저가 풀지 못하는 소리예요. 다른 브라우저로 열어 주세요');
  return made;
}

/** 여러 순간의 장면을 차례로 그려 줌 (띠·움짤·사진) */
export async function* frames(movie, times, options) {
  if (!movie.readable) throw new Error(UNREADABLE);
  const { CanvasSink } = await media();
  const last = movie.start + movie.seconds;
  for await (const got of new CanvasSink(movie.picture, options).canvasesAtTimestamps(times.map((t) => Math.min(movie.start + t, last - 0.001)))) yield got?.canvas ?? null;
}
