// 듣기와 저장이 같이 쓰는 소리 줄: 원래 노래 + 목소리 → 크기 맞추기 → 키·빠르기
import { stretcher } from './libs.js';
import { RATE } from './split.js';

const Context = window.AudioContext ?? window.webkitAudioContext;
const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
export const LONGEST = 600; // 초

const blank = (length) => new AudioBuffer({ length, numberOfChannels: 2, sampleRate: RATE });
/** AudioBuffer 의 두 쪽. 한 쪽뿐인 노래는 같은 것을 두 번 */
export const sides = (audio) => ({ left: audio.getChannelData(0), right: audio.getChannelData(audio.numberOfChannels > 1 ? 1 : 0) });

/** 못 읽은 까닭: 노래가 아닌 파일인지, 노래인데 못 여는지 */
export const whyNot = ({ type, name }) => (/^(audio|video)\//.test(type) || /\.(mp3|m4a|wav|ogg|flac|aac|mp4|mov|webm)$/i.test(name)
  ? '이 파일은 깨졌거나, 소리가 없거나, 이 브라우저가 못 여는 종류예요. 다른 파일을 골라 주세요'
  : `${/^image\//.test(type) ? '이건 사진이에요' : '노래 파일이 아니에요'}. MP3, M4A, WAV 같은 파일을 골라 주세요`);

/** 노래 파일의 from 초부터 길어도 LONGEST 초 → { song, voice: 목소리를 담을 빈 자리, whole: 원래 길이(초) } */
export async function readSong(file, from = 0) {
  let audio;
  try { audio = await new Offline(2, 1, RATE).decodeAudioData(await file.arrayBuffer()); } catch { throw new Error(whyNot(file)); }
  const whole = audio.duration;
  if (whole < 1) throw new Error('너무 짧은 소리예요. 노래 파일을 골라 주세요');
  if (whole > LONGEST) {
    const start = from * RATE;
    const cut = blank(Math.min(LONGEST * RATE, audio.length - start));
    Object.values(sides(audio)).forEach((side, c) => cut.copyToChannel(side.subarray(start, start + cut.length), c));
    audio = cut;
  }
  return { song: audio, voice: blank(audio.length), whole };
}

/** sound: { voice: 0~1, music: 0~1, key: 반음, speed: 배 } */
const shiftOf = ({ key, speed }) => key - 12 * Math.log2(speed); // 빨리 틀면 높아지는 만큼 되돌림
const needsShift = (sound) => Math.abs(shiftOf(sound)) > 0.01;

/** 반주 = 원래 노래 - 목소리. 그래서 노래에 '반주 크기'를, 목소리에 '목소리 크기 - 반주 크기'를 곱해 더함 */
async function wire(context, buffers, sound, out) {
  const [song, voice] = buffers.map((buffer) => new AudioBufferSourceNode(context, { buffer, playbackRate: sound.speed }));
  const [a, b] = [context.createGain(), context.createGain()];
  const level = ({ voice: v, music: m }) => { a.gain.value = m; b.gain.value = v - m; };
  level(sound);
  let last = out;
  let late = 0; // 키를 바꾸는 부품이 늦게 내놓는 만큼 (초)
  if (needsShift(sound)) {
    const make = await stretcher();
    last = await make(context, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    await last.schedule({ active: true, semitones: shiftOf(sound), output: 0 });
    late = await last.latency();
    last.connect(out);
  }
  song.connect(a).connect(last);
  voice.connect(b).connect(last);
  return { song, voice, level, late, close: () => { for (const n of [song, voice, a, b]) n.disconnect(); if (last !== out) last.disconnect(); } };
}

/** 노래 하나를 틀고 저장하는 책상 */
export function openDesk(song, voice) {
  const buffers = [song, voice];
  const seconds = song.duration;
  let context;
  let playing = null; // { line, began, from, speed }
  let at = 0;
  let turn = 0; // 겹쳐 누른 재생은 마지막 것만

  const now = () => (playing ? Math.min(seconds, Math.max(playing.from, playing.from + (context.currentTime - playing.began - playing.line.late) * playing.speed)) : at);
  const pause = () => {
    turn += 1;
    at = now();
    if (playing) { playing.line.song.onended = null; playing.line.song.stop(); playing.line.voice.stop(); playing.line.close(); }
    playing = null;
  };
  return {
    seconds, now, pause,
    isPlaying: () => Boolean(playing),
    seek(to) { at = Math.min(seconds, Math.max(0, to)); },
    level: (sound) => playing?.line.level(sound),
    async play(sound, onEnd) {
      pause();
      const mine = turn;
      context ??= new Context({ sampleRate: RATE });
      context.resume();
      const from = at >= seconds - 0.05 ? 0 : at;
      const line = await wire(context, buffers, sound, context.destination);
      if (mine !== turn) { line.close(); return; }
      const began = context.currentTime + 0.03;
      line.song.start(began, from);
      line.voice.start(began, from);
      playing = { line, began, from, speed: sound.speed };
      line.song.onended = () => setTimeout(() => { if (playing?.line === line) { pause(); at = 0; onEnd(); } }, line.late * 1000);
    },
    /** 지금 설정 그대로 새 소리로 → AudioBuffer. 넘치면 소리 크기를 줄여 찢어지지 않게 */
    async render(sound) {
      const length = Math.ceil((seconds / sound.speed) * RATE);
      const extra = needsShift(sound) ? RATE : 0;
      const offline = new Offline(2, length + extra, RATE);
      const line = await wire(offline, buffers, sound, offline.destination);
      line.song.start(0);
      line.voice.start(0);
      const made = await offline.startRendering();
      const skip = Math.round(line.late * RATE);
      const out = blank(length);
      let top = 0;
      for (const c of [0, 1]) {
        out.copyToChannel(made.getChannelData(c).subarray(skip, skip + length), c);
        for (const v of out.getChannelData(c)) top = Math.max(top, Math.abs(v));
      }
      if (top > 0.99) for (const c of [0, 1]) { const side = out.getChannelData(c); for (let i = 0; i < length; i += 1) side[i] *= 0.99 / top; }
      return out;
    },
    close() { pause(); context?.close(); },
  };
}
