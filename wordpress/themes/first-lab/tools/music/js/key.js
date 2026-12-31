// 조표와 음 이름 (같은 검은 건반을 올림표로 적을지 내림표로 적을지)
const MAJOR = [5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4];
const MINOR = [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4];
export const LETTERS = ['F', 'C', 'G', 'D', 'A', 'E', 'B']; // 5도씩 올라가는 차례
const LOW = 1.5; // 가장 낮은 음은 화음의 뿌리일 때가 많아 더 셈
const ENDING = 0.05; // 대개 으뜸음으로 끝남
const DO = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };

/** 조 하나. line: 으뜸음이 도(0)에서 5도로 몇 번 떨어졌는지, signs: 올림표(+)·내림표(-) 개수 */
function keyOf(tonic, minor) {
  let line = ((tonic * 7) % 12 + 12) % 12; // 0~11
  if (line - (minor ? 3 : 0) > 6) line -= 12;
  return { tonic, minor, line, signs: line - (minor ? 3 : 0) };
}

/** 오래 울린 음일수록 크게 쳐서 가장 어울리는 조를 고름. notes: [{ pitch, len }] */
export function findKey(notes) {
  const sum = new Array(12).fill(0);
  const lows = new Map(); // 자리마다 가장 낮은 음
  for (const n of notes) if ((lows.get(n.at)?.pitch ?? 60) > n.pitch) lows.set(n.at, n);
  for (const n of notes) sum[n.pitch % 12] += Math.sqrt(n.len) * (lows.get(n.at) === n ? LOW : 1);
  const last = notes.length ? Math.max(...notes.map((n) => n.at)) : 0;
  const ending = notes.filter((n) => n.at === last).map((n) => n.pitch).sort((a, b) => a - b)[0] % 12;
  let best = null;
  for (const minor of [false, true]) {
    for (let tonic = 0; tonic < 12; tonic += 1) {
      const fit = alike(sum, (i) => (minor ? MINOR : MAJOR)[(i - tonic + 12) % 12]) + (tonic === ending ? ENDING : 0);
      if (!best || fit > best.fit) best = { ...keyOf(tonic, minor), fit };
    }
  }
  return best;
}
export const moveKey = (key, by) => keyOf((key.tonic + by + 120) % 12, key.minor);

function alike(sum, profile) {
  const a = sum.reduce((x, y) => x + y, 0) / 12;
  const b = MAJOR.reduce((x, y) => x + y, 0) / 12;
  let [ab, aa, bb] = [0, 0, 0];
  sum.forEach((v, i) => { const w = profile(i) - b; ab += (v - a) * w; aa += (v - a) ** 2; bb += w ** 2; });
  return ab / Math.sqrt(aa * bb || 1);
}

/** 음 번호 → { letter, sharp: -2~2, octave } */
export function spell(pitch, key) {
  let line = (((pitch % 12) * 7) % 12 + 12) % 12;
  while (line > key.line + 6) line -= 12;
  while (line < key.line - 5) line += 12;
  const at = line + 1; // F=0
  const letter = LETTERS[((at % 7) + 7) % 7];
  const sharp = Math.floor(at / 7);
  const plain = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter];
  return { letter, sharp, octave: Math.round((pitch - sharp - plain) / 12) - 1 };
}

/** 조표 때문에 그 글자가 원래 갖는 올림(+1)·내림(-1) */
export function signOf(letter, key) {
  const i = LETTERS.indexOf(letter);
  if (key.signs > 0) return i < key.signs ? 1 : 0;
  return i >= 7 + key.signs ? -1 : 0;
}

export const nameOf = ({ letter, sharp }) => `${DO[letter]}${{ 1: '♯', '-1': '♭', 2: '𝄪', '-2': '𝄫' }[sharp] ?? ''}`;
/** 음의 계이름. movable: 조의 으뜸음을 도로 (단조는 라로), 아니면 건반 자리의 이름 */
export function callOf(pitch, key, movable = false) {
  if (!movable) return nameOf(spell(pitch, key));
  const home = key.minor ? 9 : 0;
  return nameOf(spell(pitch - key.tonic + home, keyOf(home, key.minor)));
}
export function keyName(key) {
  const { letter, sharp } = spell(60 + key.tonic, key);
  const KO = { C: '다', D: '라', E: '마', F: '바', G: '사', A: '가', B: '나' };
  return `${sharp > 0 ? '올림' : sharp < 0 ? '내림' : ''}${KO[letter]}${key.minor ? '단조' : '장조'}`;
}
/** ABC·MusicXML 에 적는 이름 (예: 'Eb', 'F#m') */
export function keyCode(key) {
  const { letter, sharp } = spell(60 + key.tonic, key);
  return `${letter}${{ 1: '#', '-1': 'b' }[sharp] ?? ''}${key.minor ? 'm' : ''}`;
}
