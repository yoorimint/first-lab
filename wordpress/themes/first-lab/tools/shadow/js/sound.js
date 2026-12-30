// 듣기와 녹음 (브라우저). 빠르기를 바꿔도 목소리 높이는 그대로
import { record } from '../../music/js/record.js';
import { squeeze } from '../../voice/js/sound.js';
import { even, trim } from './wave.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
export const RATE = 24000; // 준비된 대화의 소리
export const EAR = 16000; // 받아쓰기 모델이 듣는 소리
const Context = window.AudioContext ?? window.webkitAudioContext;
const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;

const decode = async (data, rate) => (await new Offline(1, 1, rate).decodeAudioData(data)).getChannelData(0);
let times = null;
const kept = new Map();
/** 준비된 대화의 문장 소리들 */
export async function lessonSounds(id) {
  times ??= await (await fetch(at('sounds/times.json'))).json();
  if (!kept.has(id)) {
    const response = await fetch(at(`sounds/${id}.mp3`));
    if (!response.ok) throw new Error('소리를 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요');
    const whole = await decode(await response.arrayBuffer(), RATE);
    kept.set(id, times[id].at.map(([from, to]) => ({ wave: whole.slice(Math.round((from - 0.04) * RATE), Math.round((to + 0.1) * RATE)), rate: RATE })));
  }
  return kept.get(id);
}

/** 다른 초당 점수로 */
export async function resample({ wave, rate }, to) {
  if (rate === to || !wave.length) return wave;
  const context = new Offline(1, Math.max(1, Math.round((wave.length * to) / rate)), to);
  const buffer = new AudioBuffer({ length: wave.length, numberOfChannels: 1, sampleRate: rate });
  buffer.copyToChannel(wave, 0);
  const node = new AudioBufferSourceNode(context, { buffer });
  node.connect(context.destination);
  node.start();
  return (await context.startRendering()).getChannelData(0);
}

/* ---------- 듣기 ---------- */
let context = null;
let now = null; // 지금 나오는 소리 { node, end }
export const isPlaying = () => Boolean(now);
export function hush() {
  const { node, end } = now ?? {};
  now = null;
  if (node) { node.onended = null; node.stop(); end(false); }
}
/** 소리를 틀고, 끝까지 들었으면 true. 다른 소리를 틀거나 hush() 하면 false. onTime(0~1) */
export async function play({ wave, rate }, { speed = 1, onTime } = {}) {
  hush();
  context ??= new Context();
  if (context.state !== 'running') await context.resume().catch(() => {});
  const slow = speed === 1 ? wave : squeeze(wave, speed);
  const buffer = context.createBuffer(1, slow.length, rate);
  buffer.copyToChannel(slow, 0);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(context.destination);
  return new Promise((end) => {
    const mine = { node, end };
    now = mine;
    node.onended = () => { if (now === mine) now = null; end(true); };
    const began = context.currentTime;
    node.start();
    const tick = () => { if (now !== mine) return; onTime?.(Math.min(1, (context.currentTime - began) / buffer.duration)); requestAnimationFrame(tick); };
    tick();
  });
}

/* ---------- 말하기 ---------- */
const HEARD = 0.12; // 이만큼 크면 말하는 중 (record 의 level)
const REST = 1300; // 말을 시작한 뒤 이만큼 조용하면 다 말한 것 (ms)
const NOTHING = 7000; // 이만큼 아무 말도 없으면 그만둠
/** 마이크를 켜고 한 문장을 받음 → { stop(), cancel(), done: 소리 {wave, rate} 또는 null(말이 없음·그만둠) }. expect: 문장 길이(초), onLevel(0~1) */
export async function listen(expect, onLevel) {
  hush();
  const mic = await record({ name: '내 목소리', speech: true });
  const began = performance.now();
  let [spoke, last, over] = [false, began, null];
  let floor = 1; // 둘레의 소음: 시끄러운 곳에서도 말이 끝난 것을 알게
  const done = new Promise((ok, fail) => {
    over = async (keep) => {
      over = () => {};
      if (!keep) { mic.cancel(); ok(null); return; }
      try {
        const file = await mic.stop();
        const wave = trim(await decode(await file.arrayBuffer(), EAR), EAR);
        ok(wave.length > EAR * 0.25 ? { wave: even(wave), rate: EAR } : null);
      } catch (e) { if (!spoke) ok(null); else fail(new Error('녹음한 소리를 읽지 못했어요. 다시 말해 주세요. 되풀이되면 브라우저를 새로 열어 보세요', { cause: e })); }
    };
    const most = 1000 * Math.max(8, expect * 4 + 4);
    const watch = setInterval(() => {
      const [time, level] = [performance.now(), mic.level()];
      onLevel(level);
      floor = Math.min(floor * 1.01 + 0.0005, level + 0.01);
      if (level > Math.max(HEARD, floor * 3)) { if (time - began > 150) spoke = true; last = time; }
      if ((spoke && time - last > REST) || time - began > most || (!spoke && time - began > NOTHING)) { clearInterval(watch); over(true); }
    }, 50);
    const finish = over;
    over = (keep) => { clearInterval(watch); finish(keep); };
  });
  return { stop: () => over(true), cancel: () => over(false), done };
}
