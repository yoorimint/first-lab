// 소리 읽기, 악보 소리 내기
import { readable } from '../../video/js/amr.js';
import { RATE } from './listen.js';

export const LONGEST = 600; // 한 번에 듣는 길이 (초)

/** 소리·동영상 파일 → 모델이 듣는 소리 한 줄 */
export async function readSound(file) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  let audio;
  try { audio = await new Offline(1, 1, RATE).decodeAudioData(await (await readable(file)).arrayBuffer()); } catch { throw new Error('소리를 읽지 못했어요. MP3, M4A, WAV 같은 녹음 파일인지 봐 주세요'); }
  const length = Math.min(audio.length, LONGEST * audio.sampleRate);
  const mono = new Float32Array(length);
  for (let c = 0; c < audio.numberOfChannels; c += 1) {
    const one = audio.getChannelData(c);
    for (let i = 0; i < length; i += 1) mono[i] += one[i] / audio.numberOfChannels;
  }
  return { sound: mono, seconds: audio.duration };
}

/* ---------- 악보 소리 ---------- */
/** 음 목록을 피아노 비슷한 소리로 냄. notes: [{ pitch, start, end }] (초) → { now(): 지금 몇 초, stop() } */
export function play(notes, onEnd) {
  const context = new (window.AudioContext ?? window.webkitAudioContext)();
  const out = context.createDynamicsCompressor();
  out.connect(context.destination);
  const string = context.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, 0.45, 0.22, 0.16, 0.08, 0.05, 0.03, 0.02]));
  const list = [...notes].sort((a, b) => a.start - b.start);
  const begin = context.currentTime + 0.15;
  const last = Math.max(...list.map((n) => n.end)) + 0.4;
  let next = 0;
  const feed = () => {
    const now = context.currentTime - begin;
    while (next < list.length && list[next].start < now + 1) { ring(context, out, string, list[next], begin); next += 1; }
    if (now > last) { stop(); onEnd(); }
  };
  const timer = setInterval(feed, 200);
  const stop = () => { clearInterval(timer); if (context.state !== 'closed') context.close(); };
  context.resume();
  feed();
  return { now: () => context.currentTime - begin, stop };
}

function ring(context, out, string, { pitch, start, end }, begin) {
  const [at, off] = [Math.max(context.currentTime, begin + start), begin + Math.max(end, start + 0.12)];
  const tone = new OscillatorNode(context, { frequency: 440 * 2 ** ((pitch - 69) / 12), periodicWave: string });
  const loud = new GainNode(context, { gain: 0 });
  const fade = 2.2 * 2 ** ((60 - pitch) / 24); // 낮은 음일수록 오래 울림
  loud.gain.setValueAtTime(0, at);
  loud.gain.linearRampToValueAtTime(0.22, at + 0.006);
  loud.gain.setTargetAtTime(0.02, at + 0.006, fade / 3);
  loud.gain.setTargetAtTime(0, off, 0.06);
  tone.connect(loud).connect(out);
  tone.start(at);
  tone.stop(off + 0.4);
}
