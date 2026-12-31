// 운지: 코드 → 기타·우쿨렐레에서 누를 곳, 피아노 건반. 쉬운 정도와 카포 자리 고르기
import { SHAPES } from './shapes-data.js';
import { kindOf, keyName, move, moveKey, pitchOf } from './theory.js';

export const PLAYERS = { guitar: '기타', ukulele: '우쿨렐레', piano: '피아노' };
/** 자료에 없는 꼬리는 비슷한 것으로 */
const NEAR = { '9sus4': '7sus4', add4: 'sus4', 5: '', '7b13': 'aug7', '7#11': '7b5', m7add11: 'm7', 'maj7#11': 'maj7' };
const NOTES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], mM7: [0, 3, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], 69: [0, 2, 4, 7, 9], 9: [0, 2, 4, 7, 10], m9: [0, 2, 3, 7, 10], maj9: [0, 2, 4, 7, 11], add9: [0, 2, 4, 7], madd9: [0, 2, 3, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], aug7: [0, 4, 8, 10], '7b5': [0, 4, 6, 10], '7b9': [0, 1, 4, 7, 10], '7#9': [0, 3, 4, 7, 10], '9sus4': [0, 2, 5, 7, 10], 11: [0, 5, 7, 10], m11: [0, 3, 5, 7, 10], 13: [0, 4, 7, 9, 10], '7#11': [0, 4, 6, 7, 10], maj13: [0, 4, 7, 9, 11], 5: [0, 7], add4: [0, 4, 5, 7], '7b13': [0, 4, 8, 10], m7add11: [0, 3, 5, 7, 10], '9b5': [0, 2, 4, 6, 10], 'maj7#11': [0, 4, 6, 7, 11] };

/** 줄 악기의 운지 { base: 시작 플랫, frets: [-1 안 침, 0 그냥, 1~], fingers, bar: 한꺼번에 누르는 플랫, isNear: 비슷한 코드의 것, noBass: 낮은음은 따로 } */
export function shapeOf(chord, player) {
  const kind = kindOf(chord);
  const root = pitchOf(chord.root);
  const { plain, slash } = SHAPES[player];
  const low = chord.bass && slash[`${kind}/${pitchOf(chord.bass)}`]?.[root];
  const found = low ?? plain[kind]?.[root] ?? plain[NEAR[kind]]?.[root];
  if (!found) return null;
  const [base, frets, fingers, bar] = found.split(':');
  return { base: Number(base), frets: [...frets].map((f) => (f === 'x' ? -1 : Number(f))), fingers: [...fingers].map(Number), bar: Number(bar), isNear: !low && !plain[kind], noBass: Boolean(chord.bass) && !low };
}
/** 피아노에서 누를 건반 0~23 (낮은음이 있으면 맨 왼쪽) */
export function pianoOf(chord) {
  const root = pitchOf(chord.root);
  const hand = (NOTES[kindOf(chord)] ?? NOTES['']).map((n) => root + n);
  if (!chord.bass) return hand;
  const bass = pitchOf(chord.bass);
  return [bass, ...hand.map((n) => (n <= bass ? n + 12 : n))].filter((n, i, all) => all.indexOf(n) === i).map((n) => n % 24);
}

/** 잡기 어려운 정도 0~3: 한 손가락으로 여러 줄을 누르는 코드가 어려움 */
export function hardness(chord, player) {
  const shape = shapeOf(chord, player);
  if (!shape) return 2;
  const pressed = shape.frets.filter((f) => f > 0);
  if (shape.bar && !shape.frets.includes(0)) return shape.frets.filter((f) => f === shape.bar).length > (player === 'guitar' ? 3 : 2) || shape.base > 1 ? 3 : 2;
  return (shape.base > 1 ? 1.5 : 0) + (pressed.length > 3 ? 0.4 : 0) + (Math.max(0, ...pressed) > 3 ? 0.5 : 0);
}
export const isHard = (chord, player) => hardness(chord, player) >= 2;

const MOST_CAPO = 7; // 이보다 위는 플랫이 좁아 치기 어려움
/** 소리(by 반음 옮긴 키)는 그대로 두고 카포를 끼웠을 때, 자리마다 { capo, key: 잡는 모양의 키, hard: 어려운 코드들(여러 번 나와도 하나), score }. 쉬운 차례 */
export function capoPlans(chords, key, by, player) {
  return Array.from({ length: MOST_CAPO + 1 }, (_, capo) => {
    const to = moveKey(key, by - capo);
    const now = chords.map((c) => move(c, by - capo, to));
    const hard = [...new Set(now.filter((c) => isHard(c, player)).map((c) => keyless(c)))];
    return { capo, key: keyName(to), hard, score: now.reduce((sum, c) => sum + hardness(c, player), 0) / (now.length || 1) + capo * 0.06 };
  }).sort((a, b) => a.score - b.score);
}
const keyless = (c) => `${c.root.letter}${['b', '', '#'][c.root.sharp + 1]}${c.tail}`;
