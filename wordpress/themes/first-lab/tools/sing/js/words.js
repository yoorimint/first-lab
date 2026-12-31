// 가사 ↔ 음표. 가사 한 글자를 음표 하나에. 들은 때를 알면 때로, 모르면 차례와 쉬는 곳으로 맞춤
const HANGUL = /[가-힣]/;

/** 가사 글 → 글자들 [{ text, ends }]. 한글은 한 글자씩, 영어·숫자는 낱말째. ends: 줄 끝 */
export function toSyllables(text) {
  return text.split('\n').flatMap((line) => {
    const list = [...line.matchAll(/[가-힣]|[\p{L}\p{N}'’]+/gu)].flatMap(([piece]) => (HANGUL.test(piece) ? piece.match(/[가-힣]|[^가-힣]+/g) : [piece])).map((piece) => ({ text: piece, ends: false }));
    if (list.length) list.at(-1).ends = true;
    return list;
  });
}

/** 들은 낱말 [{ text, from, to }] → 글자마다의 때 [{ text, at, gap: 뒤를 띄어 씀 }] */
export function toTimes(words) {
  const heard = words.map((w) => ({ ...w, list: toSyllables(w.text) }));
  const split = (k) => !(heard[k].list.length === 1 && heard[k + 1]?.list.length === 1); // 느린 노래는 한 글자씩 들림 → 띄우지 않음
  return heard.flatMap(({ list, from, to }, k) => {
    return list.map((s, i) => ({ text: s.text, gap: i === list.length - 1 && split(k), at: from + ((to - from) * i) / Math.max(1, list.length - 1) }));
  });
}

const [LINE, SLOW] = [1.1, 2.5]; // 다음 글자까지 LINE 초, 그리고 보통 사이의 SLOW 배가 비면 줄을 바꿈
/** 받아 적은 글자에 줄 끝과 띄어쓰기를 붙임 */
export function linesOf(times) {
  const gaps = times.slice(1).map((s, i) => s.at - times[i].at);
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0;
  return times.map((s, i) => ({ ...s, ends: i === times.length - 1 || gaps[i] > Math.max(LINE, usual * SLOW) }));
}

/** 글자가 얼마나 다른지 0(같음)~1. 받침만 다르면 조금 */
function unlike(a, b) {
  if (a === b) return 0;
  if (!HANGUL.test(a) || !HANGUL.test(b)) return 1;
  const [x, y] = [a, b].map((s) => { const n = s.charCodeAt(0) - 0xac00; return [Math.floor(n / 588), Math.floor(n / 28) % 21, n % 28]; });
  return (x[0] !== y[0]) * 0.4 + (x[1] !== y[1]) * 0.4 + (x[2] !== y[2]) * 0.2;
}

/** 두 줄을 차례를 지키며 짝지음. pair(i, j)·left(i, 앞의 j)·right(j, 양 끝인가) 는 드는 값 → a 마다의 짝 번호 또는 -1 */
function align(a, b, pair, left, right) {
  const wide = b + 1;
  const cost = new Float64Array((a + 1) * wide).fill(Infinity);
  const how = new Uint8Array((a + 1) * wide);
  cost[0] = 0;
  for (let i = 0; i <= a; i += 1) {
    for (let j = 0; j <= b; j += 1) {
      const at = i * wide + j;
      const tries = [i && j ? cost[at - wide - 1] + pair(i - 1, j - 1) : Infinity, i ? cost[at - wide] + left(i - 1, j - 1) : Infinity, j ? cost[at - 1] + right(j - 1, i === 0 || i === a) : Infinity];
      tries.forEach((v, k) => { if (v < cost[at]) { cost[at] = v; how[at] = k; } });
    }
  }
  const out = new Array(a).fill(-1);
  for (let i = a, j = b; i || j;) {
    const k = how[i * wide + j];
    if (k === 0) { out[i - 1] = j - 1; i -= 1; j -= 1; } else if (k === 1) i -= 1; else j -= 1;
  }
  return out;
}

const AWAY = 1; // 적은 가사의 앞뒤로 이만큼(초) 떨어진 음은 가사에 없는 부분
const OUTSIDE = 0.05; // 가사를 1절만 적었으면 나머지 노래는 거저 버림 (안 그러면 뒤쪽 글자가 2절로 끌려감)
/** 사람이 적은 가사에 들은 때를 옮겨 적음. 못 들은 글자는 이웃 사이를 고르게 나눔 */
export function withTimes(syllables, times) {
  if (!times?.length) return syllables;
  const match = align(syllables.length, times.length, (i, j) => unlike(syllables[i].text, times[j].text) * 1.6, () => 0.7, (j, edge) => (edge ? OUTSIDE : 0.7));
  const list = syllables.map((s, i) => ({ ...s, at: match[i] < 0 ? null : times[match[i]].at }));
  list.forEach((s, i) => {
    if (s.at !== null) return;
    let before = i - 1;
    while (before >= 0 && list[before].at === null) before -= 1;
    const after = list.findIndex((x, k) => k > i && x.at !== null);
    if (before >= 0 && after >= 0) s.near = list[before].at + ((list[after].at - list[before].at) * (i - before)) / (after - before);
  });
  return list.map(({ near, ...s }) => ({ ...s, at: s.at ?? near ?? null }));
}

// 우리 동요 네 곡에서 고른 값. 글자가 음보다 늦게 들리는 만큼(초), 어긋남을 셈하는 끝(초)과 무게, 못 들은 글자·버리는 글자의 값
const [LATE, FAR, WEIGHT, UNHEARD, SPARE] = [0.15, 0.5, 3, 0.4, 1.5];
/**
 * 글자를 음에 얹음 → 음마다의 글자. 음이 남으면 앞 글자를 끌며 부르는 것으로 보고 비우고, 글자가 남으면 한 음에 붙여 적음
 * notes: [{ start, end }] 부른 차례
 */
export function place(syllables, notes) {
  const timed = syllables.some(({ at }) => at !== null && at !== undefined);
  const rest = notes.map((n, i) => (i + 1 < notes.length ? notes[i + 1].start - n.end : 9));
  const pair = (i, j) => {
    const { at, ends } = syllables[i];
    const off = at === null || at === undefined ? (timed ? UNHEARD : 0) : Math.min(FAR, Math.abs(at - LATE - notes[j].start)) * WEIGHT;
    return off + (ends && rest[j] < 0.15 ? 0.5 : !ends && rest[j] > 0.5 ? 0.35 : 0);
  };
  /** 글자를 앞 음에 붙여 적는 값. 그 음이 끝난 지 오래면 비쌈 */
  const spare = (i, j) => SPARE + (j >= 0 && timed && syllables[i].at != null ? Math.min(FAR, Math.max(0, syllables[i].at - LATE - notes[j].end)) * WEIGHT * 0.5 : 0);
  const known = syllables.map((s) => s.at).filter((at) => at != null);
  /** 가사가 없는 앞뒤 노래 (전주 허밍, 안 적은 2절) */
  const outside = ({ start, end }) => timed && (end < known[0] - AWAY || start > known.at(-1) + AWAY);
  const drag = (j) => (outside(notes[j]) ? OUTSIDE : (j && rest[j - 1] < 0.08 ? 0.3 : 1.4) + Math.min(0.5, notes[j].end - notes[j].start) * 1.2); // 짧고 앞 음에 붙은 음일수록 글자가 없을 만함
  const match = align(syllables.length, notes.length, pair, spare, drag);
  const out = notes.map(() => '');
  let last = Math.max(0, match.find((j) => j >= 0) ?? 0);
  syllables.forEach(({ text }, i) => { if (match[i] >= 0) last = match[i]; out[last] += text; });
  return out;
}

const BREATH = 0.3; // 이만큼(초) 쉬면 다음 소절
/**
 * from 번째 음의 가사를 한 칸 밀거나(by 1) 당김(-1). 빈 음이나 소절 끝을 만나면 거기서 멈추고, 글자는 버리지 않음
 * 밀기: 한 음에 몰린 글자면 첫 글자를 남기고 나머지만 옆으로. 당기기: 앞 음으로
 */
export function shifted(words, notes, from, by) {
  const out = [...words];
  const end = notes.findIndex((n, i) => i >= from && (i === notes.length - 1 || notes[i + 1].start - n.end > BREATH));
  const [stay, go] = HANGUL.test(out[from]) && out[from].length > 1 ? [out[from][0], out[from].slice(1)] : ['', out[from]];
  if (by > 0) {
    const empty = out.findIndex((w, i) => i > from && i <= end && !w);
    if (empty > 0) out.splice(from, empty - from + 1, stay, go, ...out.slice(from + 1, empty));
    else if (stay && from + 1 < notes.length) [out[from], out[from + 1]] = [stay, go + out[from + 1]]; // 빈 음이 없으면 옆 음에만
  } else if (from > 0) {
    const next = out.findIndex((w, i) => i > from && !w);
    const last = Math.min(end, next < 0 ? end : next - 1); // 이어진 글자들만
    out[from - 1] += out[from];
    out.splice(from, last - from + 1, ...out.slice(from + 1, last + 1), '');
  }
  return out;
}
