// 코드 이름의 뜻: 글자 ↔ { root, kind, bass }, 키 옮기기, 키 짐작. 음은 모두 0~11 (C = 0)
const PLACE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const FIFTHS = ['F', 'C', 'G', 'D', 'A', 'E', 'B']; // 5도씩 올라가는 차례
/** 적는 모양 → 뜻. 뜻이 같은 것은 앞의 것이 대표 (운지표·쉬운 정도를 이것으로 찾음) */
const SAME = {
  '': ['M', 'maj', 'major'], m: ['min', 'mi', '-'], 7: [], m7: ['min7', 'mi7', '-7'], maj7: ['M7', 'Maj7', 'ma7', '△7', '△', 'Δ', 'Δ7', 'j7'], mM7: ['mmaj7', 'mMaj7', 'm(maj7)', 'm(M7)', 'm△7'],
  sus4: ['sus', '4'], sus2: [], '7sus4': ['7sus', 'sus7'], 6: ['M6', 'maj6'], m6: ['min6'], 69: ['6/9', '6(9)', '6add9'], 9: ['7(9)'], m9: ['min9', 'm7(9)'], maj9: ['M9', 'Maj9', 'maj7(9)', 'M7(9)'], add9: ['(add9)', 'add2', '2', '(9)', 'M(add9)'], madd9: ['m(add9)', 'madd2'],
  dim: ['°', 'o', 'º'], dim7: ['°7', 'o7', 'º7'], m7b5: ['m7(b5)', 'ø', 'ø7', 'm7-5', 'min7b5'], aug: ['+', '(#5)', '#5', '+5'], aug7: ['7#5', '7(#5)', '+7', '7aug', '7+5'], '7b5': ['7(b5)', '7-5'], '7b9': ['7(b9)', '7-9'], '7#9': ['7(#9)', '7+9'], '9sus4': ['9sus', '7sus4(9)'],
  11: ['7(11)', 'add11'], m11: ['m7(11)'], 13: ['7(13)'], '7#11': ['7(#11)'], maj13: ['M13'], 5: ['(no3)', '(omit3)', 'no3'], add4: [], '7b13': ['7(b13)'], m7add11: ['m7(add11)'], '9b5': [], 'maj7#11': ['M7(#11)', 'maj7(#11)'],
};
export const KINDS = Object.keys(SAME);
const MEANS = new Map(KINDS.flatMap((k) => [k, ...SAME[k]].map((w) => [w, k])));
export const SPELLINGS = [...MEANS.keys()];

const signed = (t) => (t === '#' ? 1 : t === 'b' ? -1 : 0);
export const plain = (text) => text.replace(/[♯＃]/g, '#').replace(/[♭]/g, 'b').replace(/\s+/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')');
const note = (name) => ({ letter: name[0], sharp: signed(name[1]) });
export const pitchOf = ({ letter, sharp }) => (PLACE[letter] + sharp + 12) % 12;
export const nameOf = ({ letter, sharp }) => letter + ['b', '', '#'][sharp + 1];

/** 'F#m7/C#' → { root, tail: 적힌 그대로의 꼬리, bass }. 코드가 아니면 null */
export function parse(text) {
  const found = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(plain(text));
  if (!found || !MEANS.has(found[2])) return null;
  return { root: note(found[1]), tail: found[2], bass: found[3] ? note(found[3]) : null };
}
export const kindOf = (chord) => MEANS.get(chord.tail);
export const isMinor = (chord) => /^m(?!aj)/.test(kindOf(chord));
export const textOf = (chord) => nameOf(chord.root) + chord.tail + (chord.bass ? `/${nameOf(chord.bass)}` : '');

/** 키 { tonic: 0~11, minor }. signs: 올림표(+)·내림표(-) 개수. 여섯 개 넘는 키는 반대쪽으로 적음 */
export function keyOf(tonic, minor = false) {
  const major = (tonic + (minor ? 3 : 0)) % 12;
  const signs = ((major * 7) % 12 + 12) % 12;
  return { tonic: (tonic + 12) % 12, minor, signs: signs > 6 ? signs - 12 : signs };
}
export const keyName = (key) => nameOf(spell(key.tonic, key)) + (key.minor ? 'm' : '');
/** 음을 그 키에 맞는 이름으로 (D 키에서는 Gb 가 아니라 F#) */
export function spell(pitch, { signs }) {
  let line = ((pitch * 7) % 12 + 12) % 12; // C 에서 5도로 몇 번
  while (line > signs + 6) line -= 12;
  while (line < signs - 5) line += 12;
  const at = line + 1;
  const sharp = Math.floor(at / 7);
  if (Math.abs(sharp) > 1) return spell(pitch, { signs: 0 });
  return { letter: FIFTHS[((at % 7) + 7) % 7], sharp };
}
/** by 반음 옮긴 코드. to: 옮긴 뒤의 키 */
export const move = (chord, by, to) => ({ ...chord, root: spell((pitchOf(chord.root) + by + 120) % 12, to), bass: chord.bass && spell((pitchOf(chord.bass) + by + 120) % 12, to) });
export const moveKey = (key, by) => keyOf((key.tonic + by + 120) % 12, key.minor);

const INSIDE = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim']]; // 장조에서 자주 나오는 코드
const WEIGHT = { 0: 1.35, 5: 1.1, 7: 1.15 };
/** 코드들에 가장 어울리는 키 (처음과 끝 코드는 으뜸 코드일 때가 많음) */
export function guessKey(chords) {
  let best = { score: -Infinity };
  for (let tonic = 0; tonic < 12; tonic += 1) {
    const fit = (c, home, minor) => {
      const third = isMinor(c) ? 'm' : /dim|b5/.test(kindOf(c)) ? 'dim' : '';
      const step = (pitchOf(c.root) - tonic + 12) % 12;
      const inside = INSIDE.some(([s, t]) => s === step && (t === third || (s === 4 && minor && !third)));
      return (inside ? WEIGHT[(step - home + 12) % 12] ?? 1 : -0.6);
    };
    for (const minor of [false, true]) {
      const home = minor ? 9 : 0;
      const isHome = (c) => c && (pitchOf(c.root) - tonic + 12) % 12 === home && isMinor(c) === minor;
      const score = chords.reduce((sum, c) => sum + fit(c, home, minor), 0) / (chords.length || 1) + (isHome(chords[0]) ? 0.12 : 0) + (isHome(chords.at(-1)) ? 0.3 : 0) - (minor ? 0.1 : 0);
      if (score > best.score) best = { score, key: keyOf((tonic + home) % 12, minor) };
    }
  }
  return best.key;
}
