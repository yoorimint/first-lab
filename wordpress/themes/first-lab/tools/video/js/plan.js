// 용량·화질·시간 계산 (화면 없이 검사할 수 있는 부분만 — tests/test_video_tool.mjs)
const MB = 1024 * 1024;
/** 보낼 수 있는 크기. 카톡은 한 번에 300MB(카카오 고객센터), 메일은 붙이면서 커지므로 25MB 보다 넉넉히 작게 */
export const LIMITS = { kakao: 285 * MB, mail: 18 * MB };

const SIDES = [1080, 720, 540, 480, 360, 240]; // 짧은 쪽 길이
const GOOD = 0.075; // 한 점에 쓰는 비트: 휴대폰 화면에서 차이가 거의 안 보이는 정도
const LEAST = 0.045; // 이보다 적으면 뭉개지므로 화면 크기를 줄이는 편이 나음
const MAX_FPS = 30;
const LEAST_VIDEO = 60e3;

const even = (n) => Math.max(2, Math.round(n / 2) * 2);
export function fit({ width, height }, side) {
  const scale = Math.min(1, side / Math.min(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}

/** 소리 비트: 원본보다 크게 만들지 않고, 자리가 모자라면 줄임 */
function soundBits(movie, sound, total) {
  if (!sound || !movie.sound) return 0;
  return Math.min(movie.sound.bits || 128e3, total < 400e3 ? 48e3 : 128e3);
}

function withVideo(movie, seconds, video, audio) {
  const fps = Math.min(movie.fps || MAX_FPS, MAX_FPS);
  const own = Math.min(movie.width, movie.height);
  const sides = [...new Set([Math.min(own, SIDES[0]), ...SIDES.filter((s) => s < own)])];
  const side = sides.find((s) => { const { width, height } = fit(movie, s); return video / (width * height * fps) >= LEAST; }) ?? sides.at(-1);
  return { ...fit(movie, side), side, fps, video: Math.round(video), audio, bytes: ((video + audio) * seconds * 1.01) / 8 };
}

/** 원본의 그림 비트 (파일 크기에서 소리를 뺀 것) */
const sourceBits = (movie) => Math.max(LEAST_VIDEO, (movie.size * 8) / movie.seconds - (movie.sound?.bits ?? 0));

/** 화질을 거의 지키며 줄이기. share 를 낮추면 그만큼 더 작게 */
export function easyPlan(movie, seconds, sound = true, share = 1) {
  const { width, height } = fit(movie, SIDES[0]);
  const video = Math.min(GOOD * width * height * Math.min(movie.fps || MAX_FPS, MAX_FPS), sourceBits(movie) * 0.6) * share;
  return withVideo(movie, seconds, Math.max(LEAST_VIDEO, video), soundBits(movie, sound, video));
}

/** 정한 크기 아래로. 너무 길어서 알아볼 수 없게 되면 null */
export function planUnder(movie, seconds, bytes, sound = true) {
  const total = (bytes * 8 * 0.95) / seconds;
  const audio = soundBits(movie, sound, total);
  if (total - audio < LEAST_VIDEO) return null;
  const best = easyPlan(movie, seconds, sound);
  return total - audio >= best.video ? best : withVideo(movie, seconds, total - audio, audio);
}

/** 이용자에게 할 말: 화질이 얼마나 달라지나 */
export function quality({ side }, movie) {
  if (side >= Math.min(1080, movie.width, movie.height)) return '화질 차이가 거의 없어요';
  if (side >= 720) return '휴대폰으로 보기에 충분해요';
  return side >= 480 ? '조금 흐려져요' : '많이 흐려져요';
}

/** 화면에 띄울 고르기 목록. plan 이 null 이면 너무 길어서 안 되는 것 */
export function choices(movie, seconds, sound = true) {
  const easy = easyPlan(movie, seconds, sound);
  const list = [
    { id: 'easy', name: '화질은 거의 그대로', plan: easy },
    { id: 'small', name: '더 작게', plan: easyPlan(movie, seconds, sound, 0.4) },
  ];
  if (easy.bytes > LIMITS.kakao) list.unshift({ id: 'kakao', name: '카톡으로 보낼 수 있게', limit: LIMITS.kakao, plan: planUnder(movie, seconds, LIMITS.kakao, sound) });
  if (easy.bytes > LIMITS.mail) list.push({ id: 'mail', name: '메일에 붙일 수 있게', limit: LIMITS.mail, plan: planUnder(movie, seconds, LIMITS.mail, sound) });
  const [first, ...rest] = list; // 큰 것부터
  return [first, ...rest.sort((a, b) => (b.plan?.bytes ?? 0) - (a.plan?.bytes ?? 0))];
}

/** 넘치게 나왔을 때 다시 만들 비트 */
export const lower = (plan, got, limit) => Math.round(plan.video * Math.min(0.9, (limit / got) * 0.93));

/** 순간에 딱 맞춰 다시 만들 때의 비트: 원본만큼, 다만 원본이 아주 작으면 넉넉히 */
export const keepBits = (movie) => Math.round(Math.max(sourceBits(movie), 0.05 * movie.width * movie.height * Math.min(movie.fps || 30, 60)));

/* ---------- 시간 ---------- */
/** 83.42 → "1:23.4" */
export function clock(seconds) {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const [h, m, s] = [Math.floor(tenths / 36000), Math.floor(tenths / 600) % 60, (tenths % 600) / 10];
  const tail = s.toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`;
}

/** "1:23.4", "83", "1분 23초" → 초. 못 읽으면 null */
export function seconds(text) {
  const parts = String(text).trim().replace(/시간|분/g, ':').replace(/초/g, '').replace(/\s/g, '').split(':');
  if (parts.length > 3 || !parts.some(Boolean) || parts.some((p) => !/^\d*(\.\d+)?$/.test(p))) return null;
  return parts.reduce((sum, p) => sum * 60 + Number(p || 0), 0);
}

/** 83 → "1분 23초", 14.7 → "14.7초" */
export function length(sec) {
  if (sec < 59.95) return `${Math.max(0, Math.round(sec * 10) / 10)}초`;
  const all = Math.round(sec);
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  return [h && `${h}시간`, m && `${m}분`, (s || all < 60) && `${s}초`].filter(Boolean).join(' ');
}

/** 남은 시간. 시작하자마자는 어림이 안 맞으므로 빈 글 */
export function remaining(ratio, passed) {
  if (ratio < 0.03 || passed < 2) return '';
  const left = (passed / ratio) * (1 - ratio);
  return left < 5 ? '곧 끝나요' : left < 60 ? `약 ${Math.ceil(left / 10) * 10}초 남았어요` : `약 ${Math.ceil(left / 60)}분 남았어요`;
}
