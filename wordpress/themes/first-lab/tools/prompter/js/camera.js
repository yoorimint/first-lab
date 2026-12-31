// 마이크·카메라 켜기와 내 얼굴 찍기
import { cut, openMovie } from '../../video/js/movie.js';

const KINDS = ['video/mp4;codecs=avc1.64002a,mp4a.40.2', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
const BITS = 8e6; // 1분에 60MB

/** 마이크(+앞 카메라) → 소리·영상 줄기 */
export async function openMe({ isFilming }) {
  const what = isFilming ? '카메라와 마이크' : '마이크';
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(`이 브라우저에서는 ${what}를 쓸 수 없어요. 크롬이나 사파리에서 이 페이지를 열어 주세요`);
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      video: isFilming && { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    });
  } catch (e) {
    throw new Error({
      NotAllowedError: `${what}가 막혀 있어요. 주소 왼쪽 그림을 눌러 허용한 뒤 다시 해 주세요`,
      NotReadableError: `${what}를 다른 프로그램이 쓰고 있어요. 화상 회의나 카메라 앱을 끄고 다시 해 주세요`,
      NotFoundError: `${what}를 찾지 못했어요. 꽂혀 있는지 보고 다시 해 주세요`,
    }[e.name] ?? `${what}를 켜지 못했어요. 브라우저를 껐다 켜고 다시 해 주세요`);
  }
}
export const letGo = (stream) => stream?.getTracks().forEach((track) => track.stop());
export const canFilm = () => typeof MediaRecorder === 'function' && Boolean(navigator.mediaDevices?.getUserMedia);

/** 찍기 시작 → { finish(): 찍은 그대로의 파일, cancel() } */
export function film(stream) {
  const type = KINDS.find((kind) => MediaRecorder.isTypeSupported(kind));
  const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), videoBitsPerSecond: BITS, audioBitsPerSecond: 128e3 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.start(1000);
  const stop = () => new Promise((ok) => { if (recorder.state === 'inactive') { ok(); return; } recorder.onstop = ok; recorder.stop(); });
  return {
    async finish() { await stop(); const kind = recorder.mimeType.split(';')[0]; return new File(parts, `film.${kind.endsWith('webm') ? 'webm' : 'mp4'}`, { type: kind }); },
    cancel: stop,
  };
}

/** 가운데를 shape(가로÷세로) 모양으로 자를 네모. 이미 그 모양이면 undefined */
export function cropTo({ width, height }, shape) {
  if (Math.abs(width / height / shape - 1) < 0.02) return undefined;
  const even = (n) => Math.floor(n / 2) * 2;
  const [w, h] = [even(Math.min(width, height * shape)), even(Math.min(height, width / shape))];
  return { left: even((width - w) / 2), top: even((height - h) / 2), width: w, height: h };
}

/** 찍은 것 → 찍을 때 보이던 모양(shape)의, from~to 초의, 어디서나 열리는 MP4. 길이가 안 적힌 녹화 파일을 다시 옮겨 담음. 못 바꾸면 찍은 그대로 */
export async function toMp4(file, { shape, from = 0, to = Infinity }, watch) {
  try {
    const movie = await openMovie(file);
    const made = await cut(movie, { from, to: Math.min(movie.seconds, to), exact: false, sound: true, crop: cropTo(movie, shape) }, watch);
    if (made?.blob?.size) return made.blob;
  } catch (e) { if (watch.stopped?.()) throw e; console.warn(e); }
  return file;
}
