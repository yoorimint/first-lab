// 소리 섞기: 장면들의 소리 + 배경 음악 → 몇 초씩 끊어서 (긴 영상도 메모리를 조금만 씀)
import { squeeze } from '../../voice/js/sound.js';
import { media } from '../../video/js/libs.js';
import { toRate } from '../../video/js/resample.js';
import { both, loudness, musicLoudness, turnOf, valueAt } from './plan.js';

export const RATE = 48000;
export const CHUNK = 5; // 초
const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
const EXTRA = 0.05; // 앞뒤로 조금 더 읽어 이음매를 없앰

/** 소리 줄의 [from, to) 초를 한 덩어리로. 비어 있는 곳은 조용함. 소리가 없으면 null */
async function read(track, start, from, to) {
  const { AudioBufferSink } = await media();
  let out = null;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start + from, start + to)) {
    out ??= new AudioBuffer({ length: Math.ceil((to - from) * buffer.sampleRate), numberOfChannels: Math.min(2, buffer.numberOfChannels), sampleRate: buffer.sampleRate });
    if (buffer.sampleRate !== out.sampleRate) continue;
    const at = Math.round((timestamp - start - from) * out.sampleRate);
    const [skip, put] = [Math.max(0, -at), Math.max(0, at)];
    for (let c = 0; c < out.numberOfChannels; c += 1) if (put < out.length && skip < buffer.length) out.copyToChannel(buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).subarray(skip, skip + out.length - put), c, put);
  }
  return toRate(out, RATE);
}

/** 빠르기를 바꾼 장면은 통째로 만들어 둠 (높이는 그대로) */
async function hurried(movie, { from, to, speed }) {
  const raw = await read(movie.track, movie.start, from, to);
  if (!raw) return null;
  const mono = new Float32Array(raw.length);
  for (let c = 0; c < raw.numberOfChannels; c += 1) raw.getChannelData(c).forEach((v, i) => { mono[i] += v / raw.numberOfChannels; });
  const wave = squeeze(mono, speed);
  const out = new AudioBuffer({ length: Math.max(1, wave.length), numberOfChannels: 1, sampleRate: raw.sampleRate });
  out.copyToChannel(wave, 0);
  return out;
}

const heard = (source) => source?.movie?.sound?.readable;
/** 소리가 나오는 장면인지 (아주 작게 둔 것은 빼고) */
export const talksOf = (sourceOf) => (clip) => clip.volume >= 0.5 && Boolean(heard(sourceOf(clip.key)));
/** 들을 것이 하나라도 있는지 */
export const hasSound = (film, sourceOf) => Boolean(film.music?.volume) || film.clips.some((c) => c.volume && heard(sourceOf(c.key)));

/** 0초부터 끝까지 CHUNK 초씩 AudioBuffer 를 내놓음 */
export async function* mix(film, line, sourceOf) {
  const { spans, total } = line;
  const quick = new Map(); // 빠르기를 바꾼 장면의 소리. 지난 것은 버림
  for (let a = 0; a < total; a += CHUNK) {
    const b = Math.min(total, a + CHUNK);
    const context = new Offline(2, Math.max(1, Math.round((b - a) * RATE)), RATE);
    /** 이 덩어리의 begin 초에 buffer 의 offset 초부터 틂. line: 세기의 꺾은선(전체 시각) */
    const lay = (buffer, begin, offset, long, line) => {
      const gain = context.createGain();
      gain.gain.setValueAtTime(valueAt(line, a), 0);
      for (const [t, v] of line) if (t > a) gain.gain.linearRampToValueAtTime(t > b ? valueAt(line, b) : v, Math.min(t, b) - a);
      const node = new AudioBufferSourceNode(context, { buffer });
      node.connect(gain).connect(context.destination);
      const onDot = (t) => Math.round(Math.max(0, t) * RATE) / RATE; // 점과 점 사이에서 시작하면 높은 소리가 깎임
      node.start(onDot(begin - a), onDot(offset), long);
    };
    for (const [i, span] of spans.entries()) {
      const { clip, start, end } = span;
      const source = sourceOf(clip.key);
      if (end <= a || start >= b || !clip.volume || !heard(source)) { if (end <= a) quick.delete(clip.id); continue; }
      const line = loudness(span, spans[i + 1]);
      const [from, to] = [Math.max(a, start), Math.min(b, end)];
      if (clip.speed === 1) {
        const own = clip.from + from - start;
        const head = Math.min(EXTRA, own);
        const buffer = await read(source.movie.track, source.movie.start, own - head, own + to - from + EXTRA);
        if (buffer) lay(buffer, from, head, to - from, line);
      } else {
        if (!quick.has(clip.id)) quick.set(clip.id, await hurried(source.movie, clip));
        const buffer = quick.get(clip.id);
        if (buffer) lay(buffer, from, from - start, to - from, line);
      }
    }
    const music = film.music?.volume ? sourceOf(film.music.key) : null;
    if (music) {
      const long = music.seconds - film.music.from; // 짧으면 되풀이
      const strength = musicLoudness(line, film.music.volume, talksOf(sourceOf));
      const { step } = turnOf(long, 0);
      for (let k = Math.max(0, Math.floor((a - long) / step)); k * step < b; k += 1) {
        const [from, to] = [Math.max(a, k * step), Math.min(b, k * step + long)];
        if (to - from < 1e-4) continue;
        const own = film.music.from + from - k * step;
        const head = Math.min(EXTRA, own);
        const buffer = await read(music.track, music.start, own - head, own + to - from + EXTRA);
        if (buffer) lay(buffer, from, head, to - from, both(strength, turnOf(long, k).line));
      }
    }
    yield context.startRendering();
  }
}
