// 마이크로 녹음하기 (악보·받아쓰기 도구가 같이 씀)
export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && (document.featurePolicy?.allowsFeature('microphone') ?? true));

/** 마이크로 녹음 시작 → { stop(): 녹음 파일, cancel(), level(): 0~1 소리 크기 }. speech: 말소리 (작은 소리를 키우고 잡음을 줄임. 악기 소리는 깎이므로 끔) */
export async function record({ name, speech = false }) {
  let mic;
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: speech, autoGainControl: speech } }); } catch (e) { throw new Error(e.name === 'NotAllowedError' ? '마이크가 막혀 있어요. 주소 옆 자물쇠를 눌러 마이크를 허용하거나, 휴대폰 녹음 앱으로 녹음한 파일을 골라 주세요' : '마이크를 켜지 못했어요. 휴대폰 녹음 앱으로 녹음한 파일을 골라 주세요'); }
  const context = new (window.AudioContext ?? window.webkitAudioContext)();
  const meter = context.createAnalyser();
  context.createMediaStreamSource(mic).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const recorder = new MediaRecorder(mic, { audioBitsPerSecond: speech ? 64000 : 160000 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.start(1000);
  const close = () => { mic.getTracks().forEach((t) => t.stop()); context.close(); };
  return {
    level() { meter.getFloatTimeDomainData(wave); return Math.min(1, 4 * wave.reduce((a, v) => Math.max(a, Math.abs(v)), 0)); },
    stop: () => new Promise((ok) => { recorder.onstop = () => { close(); ok(new File(parts, name, { type: recorder.mimeType })); }; recorder.stop(); }),
    cancel() { recorder.onstop = close; recorder.stop(); },
  };
}
