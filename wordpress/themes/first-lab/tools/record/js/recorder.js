// 화면(+목소리+얼굴)을 MP4 하나로. 화면 단추와 상관없는 녹화만 있음
// 그림: 화면 조각과 카메라 조각을 받는 대로 캔버스에 합쳐 바로 압축함 (다른 창을 보고 있어 이 탭이 가려져도 멈추지 않음)
import { media, readySound } from '../../video/js/libs.js';
import { pieces } from '../../video/js/pieces.js';

const FPS = 30;
export const SIDES = { full: 1920, hd: 1280 }; // 긴 쪽
/** 안드로이드는 단추가 있는 척만 하고 안 되니 휴대폰은 기종으로 가름 (아이패드는 맥이라고 알려 옴) */
const onPhone = () => /Android|iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canShare = () => Boolean(navigator.mediaDevices?.getDisplayMedia) && !onPhone();
/** 얼굴 합치기·MP4 바로 만들기가 되는 브라우저 (크롬·엣지·웨일). 아니면 브라우저의 기본 녹화기로 */
export const canMix = () => typeof MediaStreamTrackProcessor === 'function' && typeof VideoEncoder === 'function';

const stop = (...streams) => streams.forEach((s) => s?.getTracks().forEach((t) => t.stop()));
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** 마이크·카메라 → 스트림. 둘 다 안 쓰면 null */
export async function askMe({ voice, face }) {
  if (!voice && !face) return null;
  try { return await navigator.mediaDevices.getUserMedia({ audio: voice && { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: face && { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: 'user' } }); } catch (e) {
    const what = [voice && '마이크', face && '카메라'].filter(Boolean).join('나 ');
    throw new Error(e.name === 'NotAllowedError' ? `${what}가 막혀 있어요. 주소 왼쪽 그림을 눌러 허용한 뒤 다시 해 주세요` : e.name === 'NotReadableError' ? `${what}를 다른 프로그램이 쓰고 있어요. 화상 회의를 끄고 다시 해 주세요` : `${what}를 찾지 못했어요. 컴퓨터에 꽂혀 있는지 보고 다시 해 주세요`);
  }
}
/** 녹화할 화면을 고르게 함 → 스트림, 취소하면 null, 누른 지 오래되어 브라우저가 창을 안 띄우면 'again' */
export async function askScreen({ sound }) {
  try {
    return await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: FPS }, audio: sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: sound ? 'include' : 'exclude', windowAudio: sound ? 'system' : 'exclude', surfaceSwitching: 'include', selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'include' });
  } catch (e) {
    if (e.name === 'InvalidStateError') return 'again';
    if (e.name === 'NotAllowedError' && !/system/i.test(e.message)) return null;
    throw new Error(/system/i.test(e.message) ? '컴퓨터가 화면 녹화를 막고 있어요. 맥이면 시스템 설정의 개인정보 보호에서 이 브라우저의 화면 녹화를 켜 주세요' : '화면을 가져오지 못했어요. 브라우저를 껐다 켜고 다시 해 주세요');
  }
}
export const letGo = (...streams) => stop(...streams);

/** 소리를 하나로 섞음 → { track, level(): 목소리 0~1, close() } 또는 null */
function mix({ screen, me }) {
  const streams = [screen, me].filter((s) => s?.getAudioTracks().length);
  if (!streams.length) return null;
  const context = new AudioContext({ sampleRate: 48000 });
  context.resume();
  const out = context.createMediaStreamDestination();
  const meter = context.createAnalyser();
  for (const s of streams) {
    const node = context.createMediaStreamSource(new MediaStream(s.getAudioTracks()));
    const volume = new GainNode(context, { gain: s === screen && streams.length > 1 ? 0.5 : 1 }); // 목소리가 묻히거나 둘이 겹쳐 찢어지지 않게
    node.connect(volume).connect(out);
    if (s === me) node.connect(meter);
  }
  const wave = new Float32Array(meter.fftSize);
  return { track: out.stream.getAudioTracks()[0], close: () => context.close(), level() { meter.getFloatTimeDomainData(wave); return Math.min(1, 4 * wave.reduce((a, v) => Math.max(a, Math.abs(v)), 0)); } };
}

/** 녹화 시작. onEnd: 브라우저의 '공유 중지'를 눌렀을 때. view: 지금 모습을 보여 줄 canvas
 * → { seconds(), size(), level(), pause(), resume(), paused, corner('left'|'right'|'none'), face(얼굴을 담는지), finish(): Blob, cancel() } */
export async function start({ screen, me }, { side = SIDES.full, corner = 'right', view = null, onEnd }) {
  const sound = mix({ screen, me });
  const clock = watch();
  const [picture] = screen.getVideoTracks();
  picture.addEventListener('ended', () => onEnd());
  const kit = { me, picture, sound, clock, side, corner, view };
  const box = (canMix() && await mixed(kit)) || await plain(kit);
  const close = () => { stop(screen, me); sound?.close(); };
  return {
    seconds: clock.now, size: box.size, face: box.face, level: () => sound?.level() ?? 0, corner: (where) => { kit.corner = where; },
    pause() { clock.pause(); box.pause?.(); }, resume() { clock.resume(); box.resume?.(); }, get paused() { return clock.paused; },
    async finish() { clock.pause(); try { return await box.finish(); } finally { close(); } },
    cancel() { box.cancel(); close(); },
  };
}
/** 멈춘 동안은 안 가는 시계(초) */
export function watch(tick = () => performance.now()) {
  let from = tick();
  let kept = 0;
  let paused = false;
  return {
    now: () => kept + (paused ? 0 : (tick() - from) / 1000),
    pause() { if (!paused) { kept = this.now(); paused = true; } },
    resume() { if (paused) { from = tick(); paused = false; } },
    reset() { kept = 0; from = tick(); },
    get paused() { return paused; },
  };
}

/** 그림을 합쳐 MP4 로. 이 브라우저가 못 만들면 null */
async function mixed(kit) {
  const { me, picture, sound, clock, side, view } = kit;
  const { canEncodeVideo, AudioSample, AudioSampleSource, CanvasSource, Mp4OutputFormat, Output, StreamTarget } = await media();
  const { width: w = 1920, height: h = 1080 } = picture.getSettings();
  const scale = Math.min(1, side / Math.max(w, h));
  const canvas = new OffscreenCanvas(even(w * scale), even(h * scale));
  const bitrate = Math.round(Math.max(1.5e6, canvas.width * canvas.height * 2));
  if (!await canEncodeVideo('avc', { width: canvas.width, height: canvas.height, bitrate }).catch(() => false)) return null;
  if (sound) await readySound('aac');
  const ctx = canvas.getContext('2d', { alpha: false });
  const box = pieces();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(box.writable, { chunked: true }) });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 1, latencyMode: 'realtime' });
  output.addVideoTrack(video, { frameRate: FPS });
  const audio = sound && new AudioSampleSource({ codec: 'aac', bitrate: 128e3 });
  if (audio) output.addAudioTrack(audio);
  await output.start();

  const [camera] = me?.getVideoTracks() ?? [];
  let [seen, face] = [null, null];
  let last = -1;
  let shown = -1;
  let busy = false;
  let ready = false; // 얼굴 첫 장이 온 뒤부터 담음 (첫 장면에 얼굴이 빠지지 않게)
  let over = false;
  let failed = null;
  /** 지금 모습 한 장. 압축이 밀리면 그 장은 건너뜀 */
  const shoot = async () => {
    const now = clock.now();
    if (over || !ready || clock.paused || busy || !seen || now - last < 0.9 / FPS) return;
    busy = true;
    paint(ctx, canvas, seen, face, kit.corner);
    if (view && !document.hidden && now - shown > 0.15) { shown = now; view.width = Math.min(960, canvas.width); view.height = Math.round((view.width * canvas.height) / canvas.width); view.getContext('2d').drawImage(canvas, 0, 0, view.width, view.height); }
    try { await video.add(now, 1 / FPS); last = now; } catch (e) { failed ??= e; } finally { busy = false; }
  };
  const frames = (track, take) => { const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }).readable.getReader(); (async () => { for (;;) { const { value, done } = await reader.read(); if (done || over) { value?.close(); return; } take(value); } })().catch(() => {}); return reader; };
  const readers = [frames(picture, (f) => { seen?.close(); seen = f; shoot(); })];
  if (camera) readers.push(frames(camera, (f) => { face?.close(); face = f; shoot(); }));
  for (let i = 0; camera && !face && i < 40; i++) await sleep(50);
  clock.reset();
  ready = true;
  shoot();
  // 화면이 가만히 있으면 새 조각이 안 와서, 소리가 오는 박자(또는 1초)마다 한 장씩 채워 줌
  const beat = setInterval(shoot, 500);
  if (audio) {
    let at = null;
    readers.push(frames(sound.track, (data) => {
      if (clock.paused) { data.close(); at = null; return; }
      const now = clock.now();
      if (at === null || Math.abs(now - at) > 0.2) at = Math.max(at ?? 0, now);
      const sample = new AudioSample(data);
      sample.setTimestamp(at);
      at += sample.duration;
      audio.add(sample).catch((e) => { failed ??= e; }).finally(() => sample.close());
      if (now - last > 0.4) shoot();
    }));
  }
  const end = () => { over = true; clearInterval(beat); readers.forEach((r) => r.cancel().catch(() => {})); seen?.close(); face?.close(); };
  return {
    face: Boolean(camera), size: () => box.size,
    async finish() {
      while (busy) await sleep(10);
      if (seen && clock.now() - last > 0.05) { paint(ctx, canvas, seen, face, kit.corner); await video.add(Math.max(last + 0.01, clock.now() - 1 / FPS), 1 / FPS); }
      end();
      if (last < 0) { await output.cancel(); throw new Error('화면이 한 장도 안 들어왔어요. 창을 작게 접어 두지 말고 다시 해 주세요'); }
      await output.finalize();
      if (failed) throw failed;
      return box.blob('video/mp4');
    },
    cancel() { end(); output.cancel(); },
  };
}

/** 화면을 꽉 차게(비율은 그대로), 얼굴은 구석의 동그라미로 */
function paint(ctx, { width, height }, screen, face, corner) {
  const [w, h] = [screen.displayWidth, screen.displayHeight];
  const s = Math.min(width / w, height / h);
  if (Math.abs(w * s - width) > 2 || Math.abs(h * s - height) > 2) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); }
  ctx.drawImage(screen, (width - w * s) / 2, (height - h * s) / 2, w * s, h * s);
  if (!face || corner === 'none') return;
  const r = Math.round(Math.min(width, height) * 0.13);
  const [x, y] = [corner === 'left' ? r * 1.25 : width - r * 1.25, height - r * 1.25];
  const cut = Math.min(face.displayWidth, face.displayHeight);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.scale(-1, 1); // 거울처럼
  ctx.drawImage(face, (face.displayWidth - cut) / 2, (face.displayHeight - cut) / 2, cut, cut, -r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.lineWidth = Math.max(3, r * 0.05); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
}

/** 브라우저의 기본 녹화기 (사파리·파이어폭스): 화면과 소리만 */
async function plain({ picture, sound }) {
  const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(new MediaStream([picture, ...(sound ? [sound.track] : [])]), { ...(type && { mimeType: type }), videoBitsPerSecond: 5e6 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.start(1000);
  const done = () => new Promise((ok) => { if (recorder.state === 'inactive') { ok(); return; } recorder.onstop = ok; recorder.stop(); });
  return {
    face: false, size: () => parts.reduce((n, p) => n + p.size, 0),
    pause: () => recorder.state === 'recording' && recorder.pause(), resume: () => recorder.state === 'paused' && recorder.resume(),
    async finish() { await done(); const blob = new Blob(parts, { type: recorder.mimeType.split(';')[0] }); return /webm/.test(blob.type) ? tidy(blob) : blob; },
    cancel: done,
  };
}
/** 기본 녹화기의 WebM 에는 길이가 안 적혀 있어 앞뒤로 못 넘김 → 그대로 옮겨 담으며 길이를 적음 */
async function tidy(blob) {
  const { ALL_FORMATS, BlobSource, Conversion, Input, Output, StreamTarget, WebMOutputFormat } = await media();
  const box = pieces();
  const conversion = await Conversion.init({ input: new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }), output: new Output({ format: new WebMOutputFormat(), target: new StreamTarget(box.writable, { chunked: true }) }), showWarnings: false });
  if (!conversion.isValid) return blob;
  await conversion.execute();
  return box.blob('video/webm');
}
