// 소리 파일 열기: 한 번 훑어 파형(1초에 PEAKS 칸)과 크기(LUFS)를 재 둠. 소리 자체는 쓸 때마다 조금씩 풂 (긴 녹음도 메모리를 조금만 씀)
import { readable } from '../../video/js/amr.js';
import { media } from '../../video/js/libs.js';
import { lufs } from './plan.js';

export const PEAKS = 100;
const LONGEST = 4 * 3600;
const BLOCK = 0.4; // 크기를 재는 토막(초)

/** 귀가 느끼는 크기에 맞춘 거르개 둘 (ITU-R BS.1770). 샘플마다 부르면 거른 값을 돌려줌 */
function weigher(rate) {
  const shelf = () => { const [f, g, q] = [1681.974450955533, 3.999843853973347, 0.7071752369554196]; const k = Math.tan((Math.PI * f) / rate); const vh = 10 ** (g / 20); const vb = vh ** 0.4996667741545416; const a0 = 1 + k / q + k * k; return [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]; };
  const high = () => { const [f, q] = [38.13547087602444, 0.5003270373238773]; const k = Math.tan((Math.PI * f) / rate); const a0 = 1 + k / q + k * k; return [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]; };
  const [a, b] = [shelf(), high()];
  let [x1, x2, y1, y2, z1, z2] = [0, 0, 0, 0, 0, 0];
  return (x) => {
    const y = a[0] * x + a[1] * x1 + a[2] * x2 - a[3] * y1 - a[4] * y2;
    const z = b[0] * y + b[1] * y1 + b[2] * y2 - b[3] * z1 - b[4] * z2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
    return z;
  };
}

/** 파일 → { file, name, track, start, seconds, rate, peaks, loud } */
export async function openSound(given, { onProgress = () => {}, stopped = () => false } = {}) {
  if (!given.size) throw new Error('빈 파일이에요');
  const file = await readable(given);
  const { ALL_FORMATS, AudioBufferSink, BlobSource, Input } = await media();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  if (!(await input.canRead().catch(() => false))) throw new Error('읽을 수 없는 파일이에요. MP3·M4A·WAV·FLAC 소리나 동영상을 골라 주세요');
  const track = await input.getPrimaryAudioTrack().catch(() => null);
  if (!track) throw new Error('소리가 없는 파일이에요');
  if (!(await track.canDecode())) throw new Error('이 브라우저가 풀지 못하는 소리예요. MP3나 M4A로 바꿔서 넣어 주세요');
  const start = Math.max(0, await track.getFirstTimestamp());
  const about = Math.max(0, (await track.computeDuration()) - start);
  if (about > LONGEST) throw new Error('네 시간이 넘는 소리는 열 수 없어요');
  const peaks = new Float32Array(Math.ceil(about * PEAKS) + PEAKS);
  const blocks = [];
  let [weigh, end, rate, sum, n] = [null, 0, 0, 0, 0];
  try {
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      if (stopped()) return null;
      rate = buffer.sampleRate;
      const many = Math.min(2, buffer.numberOfChannels);
      weigh ??= Array.from({ length: many }, () => weigher(rate));
      const lines = Array.from({ length: many }, (_, c) => buffer.getChannelData(c));
      const [first, step, size] = [(timestamp - start) * PEAKS, PEAKS / rate, Math.round(BLOCK * rate)];
      for (let i = 0; i < buffer.length; i += 1) {
        const cell = Math.floor(first + i * step);
        for (let c = 0; c < many; c += 1) {
          const v = lines[c][i];
          if (Math.abs(v) > peaks[cell]) peaks[cell] = Math.abs(v);
          const w = weigh[c] ? weigh[c](v) : 0;
          sum += w * w * (many === 1 ? 2 : 1); // 한 줄 소리는 양쪽에서 나므로
        }
        n += 1;
        if (n === size) { blocks.push(sum / n); [sum, n] = [0, 0]; }
      }
      end = timestamp - start + buffer.duration;
      onProgress(Math.min(1, end / about));
    }
  } catch (e) {
    if (end < 0.1) throw new Error('깨졌거나 끝까지 받아지지 않은 파일이에요', { cause: e }); // 뒤가 잘린 파일은 읽은 데까지만 씀
  }
  if (end < 0.05) throw new Error('소리가 너무 짧아요');
  if (n) blocks.push(sum / n);
  return { file, name: file.name.replace(/\.[^.]+$/, '') || '소리', track, start, seconds: end, rate, peaks: peaks.subarray(0, Math.ceil(end * PEAKS)), loud: lufs(blocks) };
}
