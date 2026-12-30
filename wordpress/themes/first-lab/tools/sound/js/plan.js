// 소리 차례표: 어느 파일의 어디부터 어디까지를 차례로 잇는지 (화면 없이 검사하는 부분 — tests/test_sound_tool.mjs)
// 작품(work) = { parts: [조각], join: 'none'|'gap'|'fade', fadeIn, fadeOut(초), level: 'keep'|'even'|'loud', clean: [잡음을 줄일 파일의 key] }
// 조각(part) = { id, key(어느 파일), from, to(초), volume }
export const LEAST = 0.05; // 가장 짧은 조각(초)
export const GAP = 1.5; // '사이를 띄우기'의 조용한 시간(초)
const FADE = 2; // '겹쳐 잇기'의 겹치는 시간(초)
const SOFT = 0.006; // 자른 자리에서 '톡' 소리가 나지 않게 살짝 줄이는 시간(초)

export const NEW_WORK = { parts: [], join: 'none', fadeIn: 0, fadeOut: 0, level: 'keep', clean: [] };
let count = 0;
export const newPart = (key, seconds, from = 0) => ({ id: `${Date.now().toString(36)}-${(count += 1)}`, key, from, to: seconds, volume: 1 });
const long = (p) => p.to - p.from;
/** 앞 조각과 원래부터 이어진 곳인지 (가운데를 지우거나 나눈 자리에는 사이를 띄우거나 겹치지 않음) */
const sameFile = (a, b) => a?.key === b.key;

/** 조각마다 놓이는 자리 → { spans: [{ part, start, end, fade }], total } */
export function timeline({ parts, join }) {
  let end = 0;
  const spans = parts.map((part, i) => {
    const before = parts[i - 1];
    const meets = before && !sameFile(before, part);
    const fade = meets && join === 'fade' ? Math.min(FADE, Math.min(long(part), long(before)) * 0.49) : 0;
    const start = end - fade + (meets && join === 'gap' ? GAP : 0);
    end = start + long(part);
    return { part, start, end, fade };
  });
  return { spans, total: end };
}

/** 전체 시각 [a, b) 만 남김. 조각의 차례와 크기는 그대로 */
export function keepRange(work, a, b) {
  const parts = timeline(work).spans.flatMap(({ part, start, end }) => {
    const [from, to] = [Math.max(a, start), Math.min(b, end)];
    return to - from < LEAST ? [] : [{ ...part, from: part.from + from - start, to: part.from + to - start }];
  });
  return { ...work, parts };
}
/** 전체 시각 [a, b) 를 들어냄 */
export function cutRange(work, a, b) {
  const parts = timeline(work).spans.flatMap(({ part, start, end }) => {
    if (b <= start || a >= end) return [part];
    const left = { ...part, to: part.from + Math.max(0, a - start) };
    const right = { ...part, id: newPart().id, from: part.from + Math.min(end, b) - start };
    return [left, right].filter((p) => long(p) >= LEAST);
  });
  return { ...work, parts };
}

/** 이어 붙인 파일들 (같은 파일에서 나온 조각은 한 묶음) → [{ key, parts, seconds }] */
export const files = ({ parts }) => parts.reduce((all, p) => { if (all.at(-1)?.key === p.key) all.at(-1).parts.push(p); else all.push({ key: p.key, parts: [p] }); return all; }, []).map((f) => ({ ...f, seconds: f.parts.reduce((n, p) => n + long(p), 0) }));
const flat = (work, list) => ({ ...work, parts: list.flatMap((f) => f.parts) });
export function moveFile(work, at, step) {
  const list = files(work);
  const [one] = list.splice(at, 1);
  list.splice(Math.max(0, Math.min(list.length, at + step)), 0, one);
  return flat(work, list);
}
export const dropFile = (work, at) => flat(work, files(work).filter((_, i) => i !== at));

/** 조용한 곳을 줄임. peaksOf(key) → 1초에 rate 칸씩 잰 소리 크기(0~1). keep: 남길 숨(초) */
export function tighten(work, peaksOf, { rate, quiet = 0.02, shortest = 0.8, keep = 0.35 }) {
  const parts = work.parts.flatMap((part) => {
    const peaks = peaksOf(part.key);
    const [a, b] = [Math.floor(part.from * rate), Math.min(peaks.length, Math.ceil(part.to * rate))];
    const out = [];
    let from = part.from;
    let still = -1; // 조용해지기 시작한 칸
    const push = (to) => { if (to - from >= LEAST) out.push({ ...part, id: out.length ? newPart().id : part.id, from, to }); };
    for (let i = a; i <= b; i += 1) {
      const hush = i < b && peaks[i] < quiet;
      if (hush) { if (still < 0) still = i; continue; }
      if (still >= 0 && (i - still) / rate > shortest) {
        const [begin, end] = [still / rate, i / rate];
        if (still > a) push(Math.min(part.to, begin + keep / 2)); // 맨 앞의 조용함은 통째로 뺌
        from = i < b ? Math.max(part.from, end - keep / 2) : part.to;
      }
      still = -1;
    }
    push(part.to);
    return out.length ? out : [part];
  });
  return { ...work, parts };
}

/* ---------- 세기 ---------- */
/** 한 조각의 세기 꺾은선 [[전체 시각, 세기]…] */
export function loudness(span, next, volume = 1) {
  const v = span.part.volume * volume;
  const [inn, out] = [span.fade || SOFT, next?.fade || SOFT].map((s) => Math.min(s, (span.end - span.start) / 2));
  return [[span.start, 0], [span.start + inn, v], [span.end - out, v], [span.end, 0]];
}
/** 전체에 거는 처음·끝 서서히 */
export function envelope({ fadeIn, fadeOut }, total) {
  const [a, b] = [Math.min(fadeIn, total / 2), Math.min(fadeOut, total / 2)];
  return [[0, a ? 0 : 1], [a, 1], [total - b, 1], [total, b ? 0 : 1]];
}
const LOUD = { even: -16, loud: -11 }; // 맞출 크기 (LUFS). 유튜브·팟캐스트가 쓰는 크기 언저리, 벨소리처럼 크게
const MOST = 24; // 이보다 많이 키우면 잡음만 커짐 (dB)
/** 파일을 얼마나 키울지(배). loud: 그 파일의 크기(LUFS) */
export function gainOf(level, loud) {
  if (level === 'keep' || !Number.isFinite(loud)) return 1;
  return 10 ** (Math.max(-MOST, Math.min(MOST, LOUD[level] - loud)) / 20);
}
/** 들쭉날쭉한 크기의 평균 (ITU-R BS.1770 의 문 두 개). blocks: 0.4초마다의 힘 */
export function lufs(blocks) {
  const db = (z) => -0.691 + 10 * Math.log10(z);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const heard = blocks.filter((z) => z > 0 && db(z) > -70);
  if (!heard.length) return -Infinity;
  const gate = db(mean(heard)) - 10;
  return db(mean(heard.filter((z) => db(z) > gate)));
}

/* ---------- 저장 ---------- */
export const KINDS = { mp3: { ext: 'mp3', bits: 192e3 }, small: { ext: 'mp3', bits: 64e3, mono: true }, m4a: { ext: 'm4a', bits: 192e3 }, wav: { ext: 'wav', bits: 1536e3 }, m4r: { ext: 'm4r', bits: 192e3 } };
export const weightOf = (kind, seconds) => (KINDS[kind].bits * seconds) / 8;
export const RING = 29; // 벨소리로 고르는 길이(초). 아이폰은 30초보다 짧아야 바로 벨소리로 정할 수 있음
