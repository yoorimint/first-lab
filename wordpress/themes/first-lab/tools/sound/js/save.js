// 파일로: MP3·M4A·WAV·아이폰 벨소리(M4R)
import { media, readySound } from '../../video/js/libs.js';
import { pieces } from '../../video/js/pieces.js';
import { KINDS, timeline } from './plan.js';
import { render, toBuffer } from './render.js';

const TYPE = { mp3: 'audio/mpeg', small: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', m4r: 'audio/mp4' };
const CODEC = { mp3: 'mp3', small: 'mp3', m4a: 'aac', wav: 'pcm-s16', m4r: 'aac' };

/** → Blob. stopped() 가 참이면 그만두고 null */
export const saveSound = (work, sourceOf, { kind, title }, watch) => writeSound(render(work, sourceOf), { kind, title, total: timeline(work).total }, watch);

/** 소리 토막(chunks: [왼쪽, 오른쪽] 들) → Blob */
export async function writeSound(chunks, { kind, title, total, bits = KINDS[kind].bits, mono = KINDS[kind].mono }, { onProgress, stopped }) {
  const { AudioBufferSource, Mp3OutputFormat, Mp4OutputFormat, Output, Quality, StreamTarget, WavOutputFormat } = await media();
  if (kind !== 'wav') await readySound(CODEC[kind]);
  const format = { mp3: () => new Mp3OutputFormat(), small: () => new Mp3OutputFormat(), wav: () => new WavOutputFormat() }[kind]?.() ?? new Mp4OutputFormat({ fastStart: 'in-memory' });
  const box = pieces();
  const output = new Output({ format, target: new StreamTarget(box.writable, { chunked: true }) });
  const audio = new AudioBufferSource({ codec: CODEC[kind], ...(kind !== 'wav' && { quality: new Quality({ bitrate: bits }) }) });
  output.addAudioTrack(audio);
  if (title) output.setMetadataTags({ title });
  await output.start();
  let done = 0;
  for await (const lines of chunks) {
    if (stopped()) { await output.cancel(); return null; }
    if (!lines[0].length) continue;
    const buffer = toBuffer(lines, mono);
    await audio.add(buffer);
    done += buffer.duration;
    onProgress(Math.min(1, done / total));
  }
  audio.close();
  await output.finalize();
  return box.blob(TYPE[kind]);
}
