// 파일 → 모델들이 듣는 목소리 한 줄. 반주가 섞였으면 MR 도구의 부품으로 목소리만 골라냄
import { readSong, sides } from '../../mr/js/desk.js';
import { splitter } from '../../mr/js/libs.js';
import { PIECE } from '../../mr/js/net.js';
import { RATE, takeVoice } from '../../mr/js/split.js';
import { readable } from '../../video/js/amr.js';

const BACKING = 0.25; // 목소리를 뺀 나머지가 목소리의 이만큼이면 반주가 있는 것
const LONG = 60; // 이보다 오래 걸리면 얼마나 할지 물어봄 (초)
const FIRST = 60; // '앞부분만' 의 길이 (초)

const power = (list) => Math.sqrt(list.reduce((a, v) => a + v * v, 0) / Math.max(1, list.length));

/** 한 조각 길이에서 소리가 가장 큰 자리 */
function loudest(left) {
  let best = [0, 0];
  for (let at = 0; at === 0 || at + PIECE <= left.length; at += PIECE / 2) {
    const loud = power(left.subarray(at, at + PIECE));
    if (loud > best[1]) best = [at, loud];
  }
  return best[0];
}

/** 가장 큰 한 조각만 나눠 보고 반주가 있는지 → { mixed, seconds: 전체를 나누는 데 걸릴 시간 } */
async function listenFirst({ left, right }, workers, stopped) {
  const at = loudest(left);
  const [a, b] = [left, right].map((side) => side.subarray(at, at + PIECE));
  const began = performance.now();
  const voice = await takeVoice(a, b, workers.slice(0, 1), { stopped });
  if (!voice) return null;
  const rest = a.map((v, i) => v - voice.left[i]);
  const each = (performance.now() - began) / 1000;
  return { mixed: power(rest) > power(voice.left) * BACKING, seconds: (each * Math.ceil(left.length / PIECE)) / workers.length };
}

async function resample({ left, right }, rate) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  const context = new Offline(1, Math.ceil((left.length * rate) / RATE), rate);
  const buffer = context.createBuffer(1, left.length, RATE);
  buffer.copyToChannel(left.map((v, i) => (v + right[i]) / 2), 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}

/**
 * alone: 목소리뿐인 것을 앎 (방금 부른 녹음). say(비율, 말): 진행 알림. ask(걸릴 초, 앞부분 길이): 앞부분만 할지 물어 true·false, 그만두면 null
 * → { as(초당 점): 목소리 한 줄, seconds: 다룬 길이, whole: 원래 길이, mixed: 반주를 뺐는지 }, 그만두면 null
 */
export async function readVoice(file, { alone = false, say, ask, stopped }) {
  const { song, whole } = await readSong(await readable(file));
  let voice = sides(song);
  let mixed = false;
  if (!alone) {
    const team = await splitter((r) => say(r, '반주가 있는지 듣는 중\n(처음 한 번은 10MB를 받아요)'));
    try {
      const first = await listenFirst(voice, team.workers, stopped);
      if (!first) return null;
      mixed = first.mixed;
      if (mixed) {
        const short = first.seconds > LONG && song.duration > FIRST * 1.5 ? await ask(first.seconds, FIRST) : false;
        if (short === null) return null;
        if (short) voice = { left: voice.left.subarray(0, FIRST * RATE), right: voice.right.subarray(0, FIRST * RATE) };
        voice = await takeVoice(voice.left, voice.right, team.workers, { stopped, progress: (r) => say(r, `반주를 빼는 중 ${Math.round(r * 100)}%`) });
        if (!voice) return null;
      }
    } finally { team.close(); }
  }
  return { as: (rate) => resample(voice, rate), seconds: voice.left.length / RATE, whole, mixed };
}
