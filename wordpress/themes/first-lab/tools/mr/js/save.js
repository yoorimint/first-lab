// 만든 소리 → MP3·WAV 파일
import { media, readySound } from '../../video/js/libs.js';

export async function toMp3(audio, title, onProgress = () => {}) {
  await readySound('mp3');
  const { AudioBufferSource, BufferTarget, Mp3OutputFormat, Output, Quality } = await media();
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const source = new AudioBufferSource({ codec: 'mp3', quality: new Quality({ bitrate: 192e3 }) });
  output.addAudioTrack(source);
  output.setMetadataTags({ title });
  await output.start();
  const step = audio.sampleRate * 10; // 조금씩 넘겨 진행을 보여 줌
  for (let from = 0; from < audio.length; from += step) {
    await source.add(slice(audio, from, Math.min(audio.length, from + step)));
    onProgress(Math.min(1, (from + step) / audio.length));
  }
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'audio/mpeg' });
}

function slice(audio, from, to) {
  const part = new AudioBuffer({ length: to - from, numberOfChannels: 2, sampleRate: audio.sampleRate });
  for (const c of [0, 1]) part.copyToChannel(audio.getChannelData(c).subarray(from, to), c);
  return part;
}

/** 16비트 WAV (줄이지 않은 소리) */
export function toWav([left, right], rate) {
  const size = left.length * 4;
  const view = new DataView(new ArrayBuffer(44 + size));
  const word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + size, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, size, true);
  const cut = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  for (let i = 0; i < left.length; i += 1) { view.setInt16(44 + i * 4, cut(left[i]), true); view.setInt16(46 + i * 4, cut(right[i]), true); }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
