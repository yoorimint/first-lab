// 영상 차례표: 장면들을 시간 위에 늘어놓고, 자르고 나누고 옮김 (화면 없이 검사하는 부분 — tests/test_film_tool.mjs)
// 작품(film) = { shape, fill, join, motion, clips: [장면], music: { key, volume, from } | null }
// 장면(clip) = { id, key(어느 파일), kind: 'video'|'photo'|'card', from, to(초), speed, volume, turn, color, words: { text, place, look, size } }
export const FPS = 30;
export const LEAST = 0.3; // 가장 짧은 장면(초)
const FADE = 0.7; // 서서히 넘어가는 시간(초)
const MOTION = 0.08; // 사진이 천천히 커지는 만큼

export const NEW_FILM = { shape: 'first', fill: 'blur', join: 'cut', motion: true, clips: [], music: null };
const NO_WORDS = { text: '', place: 'low', look: 'edge', size: 1 };
let count = 0;
const newId = () => `${Date.now().toString(36)}-${(count += 1)}`;
export const newClip = (kind, key, seconds) => ({ id: newId(), key, kind, from: 0, to: seconds, speed: 1, volume: 1, turn: 0, color: '#111318', words: { ...NO_WORDS, ...(kind === 'card' && { place: 'middle', look: 'plain', size: 2 }) } });

export const lengthOf = ({ from, to, speed }) => (to - from) / speed;

/** 장면마다 언제 시작하고 끝나는지 → { spans: [{ clip, start, end, fade }], total } */
export function timeline({ clips, join }) {
  let end = 0;
  const spans = clips.map((clip, i) => {
    const long = lengthOf(clip);
    const fade = join === 'fade' && i ? Math.min(FADE, Math.min(long, lengthOf(clips[i - 1])) * 0.49) : 0;
    const start = end - fade;
    end = start + long;
    return { clip, start, end, fade };
  });
  return { spans, total: end };
}

/** 시각 t 에 보일 장면들 (겹쳐 넘어가는 동안은 둘). alpha: 위에 얹는 세기 */
export function showing({ spans, total }, t) {
  const now = Math.min(Math.max(0, t), total - 1e-6);
  return spans.filter((s) => s.start <= now && now < s.end).map((s) => ({ ...s, alpha: s.fade && now < s.start + s.fade ? (now - s.start) / s.fade : 1, local: s.clip.from + (now - s.start) * s.clip.speed }));
}

const put = (film, clips) => ({ ...film, clips });
export const patch = (film, id, change) => put(film, film.clips.map((c) => (c.id === id ? { ...c, ...change } : c)));
export const drop = (film, id) => put(film, film.clips.filter((c) => c.id !== id));
export function move(film, id, step) {
  const clips = [...film.clips];
  const at = clips.findIndex((c) => c.id === id);
  const [one] = clips.splice(at, 1);
  clips.splice(Math.max(0, Math.min(clips.length, at + step)), 0, one);
  return put(film, clips);
}
/** after 다음에 끼워 넣음 (없으면 맨 뒤, 'first' 면 맨 앞) */
export function insert(film, added, after) {
  if (after === 'first') return put(film, [...added, ...film.clips]);
  const at = film.clips.findIndex((c) => c.id === after);
  const clips = [...film.clips];
  clips.splice(at < 0 ? clips.length : at + 1, 0, ...added);
  return put(film, clips);
}
/** 시각 t 에서 장면을 둘로. 너무 끝이면 null */
export function split(film, t) {
  const span = showing(timeline(film), t).at(-1);
  if (!span || span.local - span.clip.from < LEAST || span.clip.to - span.local < LEAST) return null;
  const { clip, local } = span;
  const second = { ...clip, id: newId(), from: local };
  return { film: put(film, film.clips.flatMap((c) => (c.id === clip.id ? [{ ...c, to: local }, second] : [c]))), id: second.id };
}

/** 돌린 뒤의 가로세로 */
export const facing = ({ width, height }, turn) => (turn % 180 ? { width: height, height: width } : { width, height });
const SHAPES = { wide: 16 / 9, tall: 9 / 16, square: 1, feed: 4 / 5 };
const even = (n) => Math.round(n / 2) * 2;
/** 만들 영상의 크기. side: 짧은 쪽 길이. sizeOf(clip) → 그 파일의 가로세로 */
export function frameSize(film, sizeOf, side = 1080) {
  const first = film.clips.find((c) => c.kind !== 'card');
  const own = first && facing(sizeOf(first), first.turn);
  const ratio = Math.min(2.4, Math.max(1 / 2.4, SHAPES[film.shape] ?? (own ? own.width / own.height : 16 / 9)));
  return ratio >= 1 ? { width: even(side * ratio), height: even(side) } : { width: even(side), height: even(side / ratio) };
}
/** 상자에 놓을 자리. cover 면 꽉 채우고 넘치는 곳은 잘림 */
export function placeIn(own, box, cover, zoom = 1) {
  const scale = (cover ? Math.max : Math.min)(box.width / own.width, box.height / own.height) * zoom;
  const [width, height] = [own.width * scale, own.height * scale];
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height };
}
/** 사진이 커진 정도. 홀수 번째는 커지고 짝수 번째는 작아져서 지루하지 않게 */
export const zoomOf = ({ clip, local }, i) => { const part = (local - clip.from) / (clip.to - clip.from); return 1 + MOTION * (i % 2 ? 1 - part : part); };

/** 소리 세기: 겹쳐 넘어갈 때 서서히. 앞뒤 끝은 아주 짧게 줄여 '톡' 소리를 막음 */
const SOFT = 0.012;
/** → [[시각, 세기]…] 꺾은선 */
export function loudness(span, next) {
  const [inn, out] = [span.fade || SOFT, next?.fade || SOFT];
  const v = span.clip.volume;
  return [[span.start, 0], [span.start + inn, v], [Math.max(span.start + inn, span.end - out), v], [span.end, 0]];
}
/** 꺾은선 둘을 곱함 */
export const both = (one, two) => [...new Set([...one, ...two].map(([t]) => t))].sort((a, b) => a - b).map((t) => [t, valueAt(one, t) * valueAt(two, t)]);
const [UNDER, DOWN, UP] = [0.3, 0.3, 0.7]; // 영상 소리가 나올 때 음악을 줄이는 만큼, 줄이고 되돌리는 시간(초)
/** 배경 음악: 소리가 나오는 영상(talks) 아래에서는 작아지고, 끝에서 서서히 사라짐 */
export function musicLoudness({ spans, total }, volume, talks = () => false) {
  const under = spans.filter((s) => talks(s.clip)).reduce((all, { start, end }) => { if (all.length && start - all.at(-1)[1] < DOWN + UP) all.at(-1)[1] = end; else all.push([start, end]); return all; }, []);
  const line = [[0, volume], ...under.flatMap(([a, b]) => [[Math.max(0, a - DOWN), volume], [a, volume * UNDER], [b, volume * UNDER], [b + UP, volume]])].filter(([t], i, all) => all[i + 1]?.[0] !== t); // 첫 장면부터면 처음부터 작게
  const out = Math.min(2, total / 3);
  return both(line, [[0, 1], [total - out, 1], [total, 0]]).filter(([t]) => t <= total);
}
const CURVE = [0, 0.2, 0.4, 0.6, 0.8, 1]; // 겹치는 동안 두 소리의 힘을 더한 것이 늘 같게
/** 되풀이하는 음악의 k 번째 (이음매를 겹쳐 끊기지 않게) → { step: 되풀이 간격, line } */
export function turnOf(seconds, k) {
  const lap = Math.min(0.2, seconds / 4);
  const step = seconds - lap;
  return { step, line: [...CURVE.map((x) => [k * step + x * lap, k ? Math.sin((x * Math.PI) / 2) : 1]), ...CURVE.map((x) => [k * step + step + x * lap, Math.cos((x * Math.PI) / 2)])] };
}
/** 꺾은선에서 시각 t 의 값 */
export function valueAt(line, t) {
  const i = line.findIndex(([x]) => x > t);
  if (i < 0) return line.at(-1)[1];
  if (!i) return line[0][1];
  const [[a, p], [b, q]] = [line[i - 1], line[i]];
  return p + ((q - p) * (t - a)) / (b - a);
}
/** 저장할 크기마다 알맞은 비트와 어림 용량(바이트) */
export const bitsFor = ({ width, height }) => Math.round(0.115 * width * height * FPS);
export const weightOf = (size, seconds) => ((bitsFor(size) * 0.95 + 160e3) * seconds) / 8;
