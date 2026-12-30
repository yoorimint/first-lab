// 소리·동영상 파일 → 모델이 듣는 소리(한 줄, 초당 16000점)를 조금씩
import { readable } from '../../video/js/amr.js';
import { media, readyToHear } from '../../video/js/libs.js';
import { RATE } from './hear.js';

export const LONGEST = 3 * 3600; // 초
const CHUNK = 30; // 초씩 읽음
const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
const WHOLE = 1500; // 조금씩 못 읽는 브라우저에서 한 번에 풀 수 있는 크기 (MB 가 아니라 파일 크기 / 1e6)

const isMedia = ({ type, name }) => /^(audio|video)\//.test(type) || /\.(mp3|m4a|wav|ogg|opus|flac|aac|amr|awb|3gp|3ga|mp4|mov|webm|mkv|avi|wma)$/i.test(name);
const NO_SOUND = '소리가 없는 영상이에요. 말소리가 들어 있는 파일을 골라 주세요';
function whyNot(file) {
  if (/\.(wma|avi)$/i.test(file.name)) return `${file.name.split('.').pop().toUpperCase()} 파일은 브라우저가 열지 못해요. 녹음 앱에서 M4A나 MP3로 저장해서 넣어 주세요`;
  if (isMedia(file)) return '이 파일은 깨졌거나, 소리가 없거나, 이 브라우저가 못 여는 종류예요. 다른 파일을 골라 주세요';
  return `${/^image\//.test(file.type) ? '이건 사진이에요' : '녹음이나 영상 파일이 아니에요'}. MP3, M4A, WAV, MP4 같은 파일을 골라 주세요`;
}

/** 여러 쪽·아무 빠르기 → 한 줄, 초당 16000점 */
async function toEar(sides, rate) {
  const { length } = sides[0];
  if (rate === RATE && sides.length === 1) return sides[0];
  const mono = new Float32Array(length);
  for (const side of sides) for (let i = 0; i < length; i += 1) mono[i] += side[i] / sides.length;
  if (rate === RATE) return mono;
  const context = new Offline(1, Math.max(1, Math.round((length * RATE) / rate)), RATE);
  const buffer = new AudioBuffer({ length, numberOfChannels: 1, sampleRate: rate });
  buffer.copyToChannel(mono, 0);
  const node = new AudioBufferSourceNode(context, { buffer });
  node.connect(context.destination);
  node.start();
  return (await context.startRendering()).getChannelData(0);
}

/** 조금씩 풀면서 읽음 (몇 시간짜리도 됨) */
async function* bit(track, start, ear, late) { // late: 가운데부터
  const { AudioBufferSink } = await media();
  let [sides, rate, filled] = [null, 0, 0];
  let begun = false;
  let next = start; // 다음에 와야 할 시각. 비어 있으면 조용한 소리로 메움 (자막 시각이 밀리지 않게)
  const out = async (length) => { const got = await ear(sides.map((s) => s.slice(0, length)), rate); filled = 0; return got; };
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(late ? start : undefined)) {
    if (!sides || buffer.sampleRate !== rate || buffer.numberOfChannels !== sides.length) {
      if (filled) yield await out(filled);
      rate = buffer.sampleRate;
      sides = Array.from({ length: buffer.numberOfChannels }, () => new Float32Array(CHUNK * rate));
    }
    const off = Math.round((timestamp - next) * rate); // 비었으면 +, 앞과 겹치면 -
    const real = Math.abs(off) >= rate / 20 || !begun; // 아주 작은 어긋남은 모였을 때 한 번에 고침
    begun = true;
    let gap = real ? Math.max(0, off) : 0;
    next += gap / rate;
    while (gap) { const n = Math.min(gap, CHUNK * rate - filled); sides.forEach((s) => s.fill(0, filled, filled + n)); filled += n; gap -= n; if (filled === CHUNK * rate) yield await out(filled); }
    const early = real && off < 0 && off > -rate ? Math.min(buffer.length, -off) : 0; // 압축할 때 앞에 덧붙는 조용한 조각 (안 버리면 소리가 0.02초 늦어짐)
    next += (buffer.length - early) / rate;
    for (let at = early; at < buffer.length;) {
      const n = Math.min(buffer.length - at, CHUNK * rate - filled);
      sides.forEach((s, c) => s.set(buffer.getChannelData(c).subarray(at, at + n), filled));
      filled += n; at += n;
      if (filled === CHUNK * rate) yield await out(filled);
    }
  }
  if (filled) yield await out(filled);
}

/** 한 번에 모두 풀어서 읽음 (조금씩 못 읽는 브라우저·파일) */
async function* all(audio, ear, from) {
  const sides = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
  for (let at = Math.round(from * audio.sampleRate); at < audio.length; at += CHUNK * audio.sampleRate) yield ear(sides.map((s) => s.slice(at, at + CHUNK * audio.sampleRate)), audio.sampleRate);
}

/** 파일 → { seconds, picture: 영상인지, soundOnly: 옛 휴대폰의 영상이라 소리만 쓸 수 있음, file: 틀 수 있게 바꾼 파일(옛 녹음만), chunks(몇 초부터): 소리 조각들 }. ear(쪽들, 빠르기): 읽은 조각을 어떤 꼴로 줄지, rate: 한 번에 풀 때의 빠르기 */
export async function openSource(given, { ear = toEar, rate = RATE } = {}) {
  if (!given.size) throw new Error('빈 파일이에요. 다른 파일을 골라 주세요');
  const file = await readable(given);
  const { ALL_FORMATS, BlobSource, Input } = await media();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  let [track, picture, seconds, start] = [null, false, 0, 0];
  const known = await input.canRead().catch(() => false);
  if (known) {
    try {
      picture = Boolean(await input.getPrimaryVideoTrack());
      track = await input.getPrimaryAudioTrack();
      [seconds, start] = [await input.computeDuration(), Math.max(0, await input.getFirstTimestamp())];
    } catch { throw new Error('파일이 끝까지 받아지지 않았거나 깨졌어요. 원본을 다시 받아서 넣어 주세요'); }
    if (!track) throw new Error(picture ? NO_SOUND : whyNot(file));
  }
  if (seconds > LONGEST) throw new Error(`${LONGEST / 3600}시간까지만 돼요. 녹음 앱이나 동영상 도구에서 나눈 뒤 하나씩 넣어 주세요`);
  if (track) await readyToHear(track);
  if (track && await track.canDecode().catch(() => false)) return { seconds: seconds - start, picture, soundOnly: Boolean(file.film), ...(file !== given && { file }), chunks: (from = 0) => bit(track, start + from, ear, from > 0) };
  if (file.size > WHOLE * 1e6) throw new Error('이 브라우저에서 열기에는 파일이 너무 커요. 크롬을 최신으로 바꿔 열어 주세요');
  let audio;
  try { audio = await new Offline(1, 1, rate).decodeAudioData(await file.arrayBuffer()); } catch { throw new Error(whyNot(file)); }
  if (audio.duration > LONGEST) throw new Error(`${LONGEST / 3600}시간까지만 돼요. 녹음을 나눈 뒤 하나씩 넣어 주세요`);
  return { seconds: audio.duration, picture, chunks: (from = 0) => all(audio, ear, from) };
}
