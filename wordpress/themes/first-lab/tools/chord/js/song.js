// 곡 하나의 자료와 거기서 나오는 것들: 지금 코드 이름, 키, 확인할 코드
import { guessKey, keyName, keyOf, move, moveKey, parse, pitchOf, plain, textOf } from './theory.js';

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** kind: 'sheet' 악보 그림(pages: 그림 파일들, chords 에 자리가 있음) | 'words' 가사 글(lines). by: 옮긴 반음, capo: 끼운 플랫 */
export function newSong(kind, more) {
  const song = { id: newId(), kind, title: '', by: 0, capo: 0, isOther: false, look: { size: 1, color: 'ink' }, pages: [], lines: [], chords: [], ...more };
  song.key ??= guessKey(song.chords.map((c) => parse(c.text)).filter(Boolean), song.signs ?? null);
  delete song.signs;
  song.isOther ||= isOtherHome(song);
  for (const c of song.chords) c.id ??= newId();
  return song;
}
/** 원래 키가 흔치 않은 쪽 이름으로 적힌 악보인지 (F# 이 아니라 Gb) */
const isOtherHome = ({ key }) => keyName(key) !== keyName(keyOf(key.tonic, key.minor));
/** 줄에 적힌 코드들을 번호 붙은 목록으로 (가사 글) */
export const chordsIn = (lines) => lines.flatMap(({ parts }) => (parts ?? []).filter((p) => p.chord).map((p) => ({ id: newId(), text: plain(p.chord) })));

/** 귀에 들리는 키와 손으로 잡는 모양의 키 (카포를 끼우면 다름) */
export const heardKey = (song) => moveKey(song.key, song.by, song.isOther);
export const handKey = (song) => moveKey(song.key, song.by - song.capo, song.isOther);
export const isMoved = (song) => (song.by - song.capo) % 12 !== 0 || (!song.capo && keyName(handKey(song)) !== keyName(song.key));
export function nowOf(song, chord) {
  const parsed = parse(chord.text);
  if (!parsed || !isMoved(song)) return chord.text;
  return textOf(move(parsed, song.by - song.capo, handKey(song)));
}
/** 쓰인 코드 이름들, 나온 차례대로 한 번씩 */
export const namesOf = (song) => [...new Set(song.chords.map((c) => nowOf(song, c)).filter(parse))];

/** '반음 5개 올림' */
export const byText = (by) => (by ? `반음 ${Math.abs(by)}개 ${by > 0 ? '올림' : '내림'}` : '');
const near = (by) => ((((by + 5) % 12) + 12) % 12) - 5; // -5 ~ 6
export function stepTo(song, by) {
  song.by = near(by);
  song.isOther = song.by === 0 && isOtherHome(song);
}

/** 키 고르는 목록 [값, 이름]. 이름이 둘인 키는 둘 다 ('1' = Db, '1o' = C#) */
export function keyList(minor) {
  return Array.from({ length: 12 }, (_, t) => { const [one, two] = [keyOf(t, minor), keyOf(t, minor, true)]; return [[String(t), keyName(one)], ...(keyName(one) === keyName(two) ? [] : [[`${t}o`, keyName(two)]])]; }).flat()
    .sort((a, b) => parseInt(a[0], 10) - parseInt(b[0], 10));
}
export const keyValue = (key, isOther) => `${key.tonic}${isOther && keyName(keyOf(key.tonic, key.minor)) !== keyName(keyOf(key.tonic, key.minor, true)) ? 'o' : ''}`;

const SURE = 0.62; // 이보다 자신 없게 읽었으면 물어봄
const HALF = 0.93; // 키에 안 어울리는 코드는 더 까다롭게
/** 키에 자주 나오는 음인지 */
const fits = (chord, key) => { const step = (pitchOf(chord.root) - key.tonic + (key.minor ? 9 : 0) + 24) % 12; return [0, 2, 4, 5, 7, 9, 11].includes(step); };
/** 쪽마다 읽은 것 [{ chords, signs }] → 키가 다른 곳에서 나눈 쪽 번호 묶음 [[0, 1], [2]]. 조표를 못 읽은 쪽은 코드로 짐작하고, 코드도 적으면 앞 쪽과 같은 곡으로 봄 */
export function splitByKey(pages) {
  const keys = pages.map(({ chords, signs }) => signs ?? (chords.length >= ENOUGH ? guessKey(chords.map((c) => parse(c.text)).filter(Boolean)).signs : null));
  const groups = [];
  let last = null;
  for (const [p, signs] of keys.entries()) {
    if (!groups.length || (signs !== null && last !== null && signs !== last)) groups.push([p]); else groups.at(-1).push(p);
    last = signs ?? last;
  }
  return groups;
}
const ENOUGH = 8;

export function isDoubt(song, chord) {
  if (song.kind !== 'sheet' || chord.isSeen) return false;
  const parsed = parse(chord.text);
  if (!parsed || chord.sure < SURE) return true;
  return chord.sure < HALF && !fits(parsed, song.key);
}
export const doubtsOf = (song) => song.chords.filter((c) => isDoubt(song, c));
/** 위에서 아래로, 왼쪽에서 오른쪽으로 */
export function inOrder(chords) {
  const tall = chords[0]?.tall ?? 20;
  return [...chords].sort((a, b) => a.page - b.page || (Math.abs(a.mid - b.mid) > tall * 1.3 ? a.mid - b.mid : a.x - b.x));
}
