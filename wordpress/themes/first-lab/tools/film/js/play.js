// 미리보기: 영상 태그 셋을 돌려 쓰며 화면에 그림. 시계는 지금 나오는 영상을 따라감 (늦게 열려도 어긋나지 않게)
import { paint } from './draw.js';
import { talksOf } from './mix.js';
import { loudness, musicLoudness, showing, timeline, turnOf, valueAt } from './plan.js';

const SEATS = 3; // 지금 것, 겹쳐 넘어가는 것, 다음 것
const NEAR = 0.04;

/** hooks: { film(), sourceOf(key), onTime(t), onEnd() } */
export function openPlayer(canvas, hooks) {
  const seats = Array.from({ length: SEATS }, () => ({ el: Object.assign(document.createElement('video'), { playsInline: true, preload: 'auto', muted: false }), id: null }));
  const music = Object.assign(new Audio(), { preload: 'auto' });
  const ctx = canvas.getContext('2d', { alpha: false });
  let [now, playing, last, asked] = [0, false, 0, 0];
  let line = { spans: [], total: 0 };
  let under = [[0, 0]]; // 배경 음악의 세기

  /** 소리는 AudioContext 로 내보냄: 아이폰은 영상 태그의 소리 크기를 못 바꾸고, 태그는 원래보다 크게도 못 함 */
  let gains = null;
  function wire() {
    if (gains) { gains.context.resume(); return; }
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // 아이폰이 무음이어도 들리게
    const context = new Context();
    gains = { context, of: new Map([...seats.map((s) => s.el), music].map((el) => { const gain = context.createGain(); context.createMediaElementSource(el).connect(gain).connect(context.destination); return [el, gain.gain]; })) };
  }
  const loud = (el, v) => { if (gains) gains.of.get(el).value = v; else el.volume = Math.min(1, v); };

  /** 이 장면을 맡은 영상 태그. 없으면 놀고 있는 자리에 앉힘 */
  function seat(clip, busy) {
    let one = seats.find((s) => s.id === clip.id);
    if (!one) {
      one = seats.find((s) => !busy.includes(s.id)) ?? seats[0];
      one.id = clip.id;
      const { url } = hooks.sourceOf(clip.key);
      if (one.el.src !== url) one.el.src = url;
      one.el.pause();
    }
    one.el.playbackRate = clip.speed;
    return one.el;
  }
  const videoAt = (scene) => (scene.clip.kind === 'video' ? seats.find((s) => s.id === scene.clip.id)?.el : null);
  const pictureOf = (scene) => {
    const source = hooks.sourceOf(scene.clip.key);
    if (scene.clip.kind === 'photo') return source;
    const el = videoAt(scene);
    return el?.readyState >= 2 && el.videoWidth ? { picture: el, width: source.width, height: source.height } : null;
  };
  function draw(scenes = showing(line, now)) {
    if (scenes.some((s) => s.clip.kind === 'video' && !pictureOf(s))) return; // 아직 안 열린 장면은 앞 그림을 그대로 둠
    paint(ctx, canvas, scenes, hooks.film(), pictureOf);
  }
  /** 다음 장면을 미리 앉혀 둠 */
  function prepare(scenes) {
    const busy = scenes.map((s) => s.clip.id);
    for (const s of scenes) if (s.clip.kind === 'video') seat(s.clip, busy);
    const next = line.spans.find((s) => s.start > now && s.clip.kind === 'video');
    if (next && next.start - now < 8 && !seats.some((s) => s.id === next.clip.id)) seat(next.clip, busy).currentTime = next.clip.from;
  }
  function sound(scenes) {
    for (const scene of scenes) {
      const el = videoAt(scene);
      if (!el) continue;
      const i = line.spans.findIndex((s) => s.clip.id === scene.clip.id);
      el.muted = !scene.clip.volume;
      loud(el, Math.max(0, valueAt(loudness(line.spans[i], line.spans[i + 1]), now + 0.02)));
    }
    const { music: tune } = hooks.film();
    if (!tune) return;
    loud(music, Math.max(0, valueAt(under, now)));
    if (music.ended) { music.currentTime = tuneAt(tune); music.play().catch(() => {}); } // 짧은 음악은 되풀이
  }
  /** 지금 음악의 어디인지 */
  const tuneAt = (tune) => tune.from + (now % turnOf(hooks.sourceOf(tune.key).seconds - tune.from, 0).step);
  function tick(stamp) {
    if (!playing) return;
    const passed = Math.min(0.25, (stamp - last) / 1000);
    last = stamp;
    const scenes = showing(line, now);
    prepare(scenes);
    const lead = scenes.at(-1);
    const el = lead && videoAt(lead);
    for (const s of scenes) { const v = videoAt(s); if (v?.paused && !v.ended) { if (Math.abs(v.currentTime - s.local) > 0.15) v.currentTime = s.local; v.play().catch(() => {}); } }
    if (!el || el.ended || el.currentTime >= el.duration - 0.05) now += passed;
    else if (!el.seeking && el.readyState >= 3) now = Math.max(now, Math.min(lead.end + 0.001, lead.start + (el.currentTime - lead.clip.from) / lead.clip.speed));
    for (const s of seats) if (!s.el.paused && !scenes.some((x) => x.clip.id === s.id)) s.el.pause();
    if (now >= line.total - 1e-3) { stop(); now = line.total; hooks.onTime(now); hooks.onEnd(); return; }
    const next = showing(line, now);
    sound(next);
    draw(next);
    hooks.onTime(now);
    requestAnimationFrame(tick);
  }
  function stop() { playing = false; for (const { el } of seats) el.pause(); music.pause(); }

  return {
    get now() { return now; },
    get playing() { return playing; },
    get total() { return line.total; },
    stop,
    /** 작품이 바뀜 */
    load() {
      line = timeline(hooks.film());
      const { music: tune } = hooks.film();
      if (tune) under = musicLoudness(line, tune.volume, talksOf(hooks.sourceOf));
      for (const s of seats) if (!line.spans.some((x) => x.clip.id === s.id)) s.id = null;
      now = Math.min(now, Math.max(0, line.total - 0.001));
    },
    /** 그 순간의 그림을 보여 줌 */
    async show(t) {
      now = Math.min(Math.max(0, t), Math.max(0, line.total - 0.001));
      asked += 1;
      const mine = asked;
      const scenes = showing(line, now);
      prepare(scenes);
      await Promise.all(scenes.map(async (s) => {
        const el = videoAt(s);
        if (!el) return;
        const there = () => !el.seeking && el.readyState >= 2 && Math.abs(el.currentTime - s.local) < NEAR;
        if (there()) return;
        const wait = new Promise((ok) => { const done = () => { if (there() || mine !== asked) { for (const n of ['seeked', 'loadeddata', 'error']) el.removeEventListener(n, done); ok(); } }; for (const n of ['seeked', 'loadeddata', 'error']) el.addEventListener(n, done); setTimeout(ok, 4000); });
        el.currentTime = s.local;
        await wait;
      }));
      if (mine === asked && !playing) draw(showing(line, now));
    },
    async play() {
      if (!line.total) return;
      if (now >= line.total - 0.05) now = 0;
      asked += 1;
      wire();
      for (const { el } of seats) if (el.src && el.paused) el.play().then(() => { if (!playing || !showing(line, now).some((s) => videoAt(s) === el)) el.pause(); }).catch(() => {}); // 아이폰은 누른 순간에 깨워 둔 것만 소리가 남
      const { music: tune } = hooks.film();
      if (tune) {
        const source = hooks.sourceOf(tune.key);
        if (music.src !== source.url) music.src = source.url;
        music.currentTime = tuneAt(tune);
        music.play().catch(() => {});
      } else music.pause();
      playing = true;
      last = performance.now();
      requestAnimationFrame(tick);
    },
    close() { stop(); for (const s of seats) { s.id = null; s.el.removeAttribute('src'); s.el.load(); } music.removeAttribute('src'); },
  };
}
