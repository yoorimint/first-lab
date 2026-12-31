// 마이크 소리를 계속 듣고, 방금 말한 몇 초를 거듭 글로 바꿔 알려 줌. 글로 바꾸는 일은 받아쓰기 도구의 모델이 함
import { listeners } from '../../dictation/js/libs.js';
import { realUrl } from '../../pdf/js/parts.js';

const RATE = 16000; // 모델이 듣는 소리
const LONG = 3 * RATE; // 한 번에 듣는 길이. 길면 느려지고 짧으면 헷갈림 (사람 말로 견줘 정함)
const FRESH = 0.35 * RATE; // 새로 이만큼은 들어와야 다시 들음
const SILENT = 0.004; // 이보다 작으면 말하지 않는 것
const SLOW = 4; // 초. 한 번 듣는 데 이보다 오래 걸리면 따라가기 어려움
const SPOKE = 1.2; // 초. 말이 끊긴 뒤에도 이만큼은 말하는 중으로 봄
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const now = () => performance.now() / 1000;

/** 소리 줄기 → 들은 소리 { level(): 0~1, spokeAt, last(n): 마지막 n 알갱이, count, close() } */
export async function openMic(stream) {
  const context = new (window.AudioContext ?? window.webkitAudioContext)();
  context.resume();
  await context.audioWorklet.addModule(realUrl(new URL('tap.js', import.meta.url).href));
  const tap = new AudioWorkletNode(context, 'fl-tap', { numberOfOutputs: 0 });
  const low = context.createBiquadFilter(); // 줄여 담을 때 높은 소리가 접혀 들어오지 않게
  [low.type, low.frequency.value] = ['lowpass', 7000];
  context.createMediaStreamSource(stream).connect(low).connect(tap);
  const ring = new Float32Array(LONG);
  const step = context.sampleRate / RATE;
  const mic = {
    count: 0, spokeAt: 0, loud: 0,
    level: () => Math.min(1, mic.loud * 9),
    get isSpeaking() { return now() - mic.spokeAt < SPOKE; },
    last(n) { const out = new Float32Array(n); for (let i = 0; i < n; i += 1) out[i] = ring[(mic.count - n + i) % LONG]; return out; },
    close() { tap.port.onmessage = null; context.close(); },
  };
  let left = 0; // 다음에 담을 자리 (앞 덩어리의 끝에서부터)
  tap.port.onmessage = ({ data }) => {
    let sum = 0;
    for (; left < data.length - 1; left += step) {
      const i = Math.floor(left);
      ring[mic.count % LONG] = data[i] + (data[i + 1] - data[i]) * (left - i);
      mic.count += 1;
    }
    left -= data.length - 1;
    for (const v of data) sum += v * v;
    mic.loud = Math.max(Math.sqrt(sum / data.length), mic.loud * 0.8);
    if (mic.loud > SILENT) mic.spokeAt = now();
  };
  return mic;
}

/** 계속 들으며 onHeard(들린 말, 소리가 끝난 때(초)) 를 부름. 이 기기가 너무 느리면 onSlow() 한 번 → { forget(): 지금까지 들은 것을 버림, stop() } */
export async function follow(mic, { onHeard, onTrouble, onSlow }) {
  const team = await listeners(() => {});
  let isOn = true;
  let from = mic.count; // 여기부터의 소리만 씀
  let done = 0;
  let slow = 0; // 이어서 오래 걸린 횟수
  (async () => {
    while (isOn) {
      const size = Math.min(LONG, mic.count - from);
      if (!mic.isSpeaking || mic.count - done < FRESH || size < RATE * 0.6) { await wait(60); continue; }
      done = mic.count;
      const [began, time] = [from, now()];
      const words = await team.hear(mic.last(size), 'ko', () => !isOn);
      slow = now() - time > SLOW ? slow + 1 : 0;
      if (isOn && slow === 3) onSlow();
      if (isOn && began === from && words?.length) onHeard(words.map((w) => w.text).join(' '), time);
    }
  })().catch((e) => { if (isOn) onTrouble(e); });
  return { forget() { from = mic.count; }, stop() { isOn = false; } };
}
