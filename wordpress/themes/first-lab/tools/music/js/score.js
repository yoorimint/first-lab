// 친 음 + 박자 → 악보 { meter, size, beat, tempo, key, lead, staves: [{ clef, bars: [[{ at, len, notes, tie }]] }] }
// at·len 은 16분음표로 센 칸. notes 가 비면 쉼표. tie: 다음 음과 이음, held: 앞 음에서 이어짐
import { METERS, chords, findBeats } from './beat.js';
import { splitHands } from './hands.js';
import { findKey } from './key.js';

/** 음마다 자리를 정함 → { meter, tempo, events: [{ id, pitch, at, len, left }], … }. 고치기는 이 목록에서 함 */
export function arrange(notes, options = {}) {
  const list = chords(trim([...notes].sort((a, b) => a.start - b.start)));
  const found = findBeats(list, options);
  if (!found) return null;
  const { places } = found;
  const { size } = METERS[found.name];
  const left = splitHands(list);
  const cellAt = clock(list, places);
  const events = list.flatMap((c, k) => c.notes.map((n, i) => ({ id: n.id, pitch: n.pitch, at: places[k], ring: Math.max(1, cellAt(n.end) - places[k]), left: left ? left[k][i] : false, start: n.start, end: n.end, power: n.power })));
  const once = new Map(); // 같은 자리에 같은 음이 두 번 잡히면 하나로
  for (const e of events) { const spot = `${e.at}:${e.pitch}`; if (!once.has(spot) || once.get(spot).ring < e.ring) once.set(spot, e); }
  const kept = [...once.values()];
  const middle = [...found.tempos].sort((a, b) => a - b)[found.tempos.length >> 1];
  return { meter: found.name, size, tempo: Math.round(middle), twoHands: Boolean(left), key: findKey(kept.map((e) => ({ pitch: e.pitch, at: e.at, len: e.ring }))), events: kept, scores: found.scores };
}

/** 앞뒤에 홀로 떨어진 약한 소리(건반 뚜껑, 기척)는 악보에 안 적음. 사람이 넣은 음은 손대지 않음 */
function trim(notes) {
  const list = [...notes];
  const usual = list.map((n) => n.power).sort((a, b) => a - b)[list.length >> 1];
  const stray = (n, gap) => !n.added && gap > 1.2 && n.power < usual * 0.6;
  while (list.length > 4 && stray(list.at(-1), list.at(-1).start - list.at(-2).start)) list.pop();
  while (list.length > 4 && stray(list[0], list[1].start - list[0].start)) list.shift();
  return list;
}

/** 초 → 칸. 친 자리 사이는 고르게 나눔 */
function clock(list, places) {
  return (sec) => {
    let k = list.findIndex((c) => c.at > sec);
    if (k === 0) k = 1;
    if (k < 0) k = list.length - 1;
    if (k < 1) return places[0] + 4;
    const [a, b] = [list[k - 1], list[k]];
    return places[k - 1] + ((sec - a.at) / (b.at - a.at)) * (places[k] - places[k - 1]);
  };
}

/** 고친 목록 → 그릴 악보 */
export function toScore({ meter, events, twoHands, key, tempo }) {
  const { size, beat } = METERS[meter];
  const first = Math.min(...events.map((e) => e.at));
  const from = Math.floor(first / size) * size;
  const lead = first - from >= size / 2 ? size - (first - from) : 0; // 못갖춘마디: 앞의 빈 곳은 안 그림
  const last = Math.max(...events.map((e) => e.at));
  const bars = Math.floor((last - from) / size) + 1;
  const staves = (twoHands ? [false, true] : [null]).map((side) => {
    const own = events.filter((e) => side === null || e.left === side);
    return { clef: clefOf(own, side), bars: toBars(lengths(own, from, size, beat, from + bars * size), from, bars, size, beat, lead) };
  });
  return { meter, size, beat, tempo, key, lead, staves };
}

function clefOf(own, side) {
  const sorted = own.map((e) => e.pitch).sort((a, b) => a - b);
  const middle = sorted[sorted.length >> 1] ?? (side ? 48 : 72);
  if (side === true) return middle > 64 ? 'treble' : 'bass';
  return middle < 55 ? 'bass' : 'treble';
}

const FULL = 0.8; // 다음 음까지의 이만큼을 울렸으면 이어 부른 음
/** 한 손의 음을 자리마다 묶고 길이를 정함. 다음 음까지 거의 이어지면 꽉 채우고, 많이 비면 쉼표를 둠 */
function lengths(own, from, size, beat, end) {
  const spots = [...new Set(own.map((e) => e.at))].sort((a, b) => a - b);
  return spots.map((at, i) => {
    const notes = own.filter((e) => e.at === at).sort((a, b) => a.pitch - b.pitch);
    const room = (spots[i + 1] ?? end) - at;
    const ring = Math.max(...notes.map((e) => e.ring));
    let len = room;
    if (room > beat && ring < room * 0.6) { // 먼저 끊긴 음은 가까운 박에서 끝내고 쉼표
      const inBar = at - from;
      const stop = Math.max(Math.floor(inBar / beat) + 1, Math.round((inBar + ring) / beat)) * beat;
      len = stop - inBar;
    }
    const barEnd = from + (Math.floor((at - from) / size) + 1) * size;
    if (at + len > barEnd && ring < room * FULL && ring < barEnd - at + 3) len = barEnd - at; // 살짝 넘친 울림은 마디 안에서 끝냄. 다음 음까지 이어진 음은 붙임줄로
    return { at, len: Math.min(len, room), notes };
  });
}

function toBars(list, from, count, size, beat, lead) {
  const bars = Array.from({ length: count }, () => []);
  const put = (at, len, notes) => {
    let [a, left] = [at, len];
    while (left > 0) {
      const inBar = (a - from) % size;
      const len1 = Math.min(left, size - inBar);
      const parts = cut(inBar, len1, size, beat, notes.length > 0);
      parts.forEach((v, i) => {
        bars[Math.floor((a - from) / size)].push({ at: a, len: v, notes, held: a > at && notes.length > 0, tie: notes.length > 0 && (i < parts.length - 1 || left > len1) });
        a += v;
      });
      left -= len1;
    }
  };
  let now = from + (lead ? size - lead : 0);
  for (const e of list) {
    if (e.at > now) put(now, e.at - now, []);
    put(e.at, e.len, e.notes);
    now = e.at + e.len;
  }
  if (now < from + count * size) put(now, from + count * size - now, []);
  return bars;
}

/** 한 마디 안의 길이를 읽기 쉬운 음표로 자름 (예: 5칸 → 4+1). 박이 어디서 시작하는지 보이게 */
export function cut(at, len, size, beat, sounding = true) {
  const out = [];
  let [a, left] = [at, len];
  while (left > 0) {
    const v = [16, 12, 8, 6, 4, 3, 2, 1].find((x) => x <= left && fits(a, x, size, beat, sounding));
    out.push(v);
    a += v;
    left -= v;
  }
  return out;
}

function fits(a, x, size, beat, sounding) {
  if (a === 0 && x === size) return true;
  if (beat === 6) { // 6/8
    if (x === 16 || x === 8) return false;
    if (a % 6 + x > 6) return false;
    return x <= 2 || (x === 3 && a % 3 === 0 && a % 6 === 0) || (x === 4 && a % 2 === 0) || x === 6;
  }
  if (x > size) return false;
  if (a % 4 === 0) {
    if (!sounding && size === 16 && a % 8 === 4 && x > 4) return false; // 쉼표는 마디 가운데를 넘지 않음
    return x === 12 ? a === 0 || a === 4 : true;
  }
  if (a % 2 === 0) return x <= 2 || (sounding && x === 4 && (size === 12 || a !== 6)) || (sounding && x === 6 && (a === 2 || a === 10) && size === 16);
  return x === 1 || (x === 3 && a % 4 === 1) || (sounding && x === 2 && a % 4 === 1);
}
