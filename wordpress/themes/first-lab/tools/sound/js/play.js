// 듣기: 저장할 때와 같은 소리를 조금씩 만들어 이어 틂
import { RATE, render, toBuffer } from './render.js';

const AHEAD = 6; // 미리 만들어 둘 길이(초)

/** hooks: { onTime(전체 시각), onEnd() }, make: 소리 만드는 함수 (render 와 같은 꼴) */
export function openPlayer({ onTime, onEnd, make = render }) {
  let context = null;
  let run = 0; // 지금 트는 차례. 바뀌면 앞의 것은 그만둠
  let nodes = [];
  const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  function stop() {
    run += 1;
    for (const n of nodes) { try { n.stop(); } catch { /* 아직 안 틂 */ } n.disconnect(); }
    nodes = [];
  }
  return {
    get playing() { return nodes.length > 0 || this.waiting; },
    waiting: false,
    stop() { stop(); this.waiting = false; },
    /** from 부터 to 까지. 다 틀면 onEnd */
    async play(work, sourceOf, from, to) {
      stop();
      const mine = run;
      this.waiting = true;
      context ??= new (window.AudioContext ?? window.webkitAudioContext)({ sampleRate: RATE });
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // 아이폰이 무음이어도 들리게
      await context.resume();
      let [begin, made] = [0, from]; // begin: 첫 소리를 튼 시계 시각
      const tick = () => {
        if (mine !== run) return;
        if (begin) {
          const now = from + Math.max(0, context.currentTime - begin);
          if (now >= to - 0.01) { stop(); this.waiting = false; onTime(to); onEnd(); return; }
          onTime(now);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      for await (const lines of make(work, sourceOf, { from, chunk: 1.5 })) {
        if (mine !== run) return;
        if (!lines[0].length) continue;
        const buffer = toBuffer(lines);
        if (!begin) begin = context.currentTime + 0.08;
        else if (begin + made - from < context.currentTime) begin = context.currentTime + 0.05 - (made - from); // 만드는 것이 늦으면 잠깐 쉬고 이어감
        const node = new AudioBufferSourceNode(context, { buffer });
        node.connect(context.destination);
        node.start(begin + made - from);
        nodes = [...nodes.slice(-8), node];
        made += buffer.duration;
        if (made >= to) node.stop(begin + to - from);
        if (made >= to) return;
        while (mine === run && begin + made - from - context.currentTime > AHEAD) await wait(200);
      }
    },
  };
}
