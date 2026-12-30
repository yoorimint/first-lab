// 글자를 글쇠로 풀기 (두벌식). 화면 없이 계산만 (검사: tests/test_typing_tool.mjs)
const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const MIDDLE = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const LAST = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** 혼자 있는 겹낱자 (치는 도중에 잠깐 나옴) */
const LONE = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ', ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };

/** 글자 하나 → 누르는 글쇠들. '값' → ['ㄱ', 'ㅏ', 'ㅂ', 'ㅅ'] */
export function strokes(char) {
  const code = char.codePointAt(0) - 0xac00;
  if (code < 0 || code > 11171) return [...(LONE[char] ?? char)];
  return [FIRST[Math.floor(code / 588)], ...MIDDLE[Math.floor((code % 588) / 28)], ...LAST[code % 28]];
}
export const strokesOf = (text) => [...text].flatMap(strokes);

/** 글쇠들 → 글자 (자리 익히기에서 낱말을 만들 때) */
export const syllable = (first, middle, last = '') => String.fromCharCode(0xac00 + FIRST.indexOf(first) * 588 + MIDDLE.indexOf(middle) * 28 + LAST.indexOf(last));

/** 치고 있는 글이 여기까지 맞는지. 마지막 글자는 아직 덜 쳤을 수 있고, '가나'를 치는 도중의 '간'도 맞는 것
 *  → [{ char, state }] state: ok 맞음, bad 틀림, half 치는 중, wait 아직 */
export function judge(target, typed) {
  const [want, got] = [[...target], [...typed]];
  const states = want.map((char, i) => ({ char, state: i >= got.length ? 'wait' : got[i] === char ? 'ok' : 'bad' }));
  const last = got.length - 1;
  if (last < 0 || last >= want.length || got[last] === want[last]) return states;
  const [mine, rest] = [strokes(got[last]), strokesOf(want.slice(last, last + 2).join(''))];
  if (mine.every((k, i) => rest[i] === k)) states[last].state = 'half';
  return states;
}

/** 다음에 누를 글쇠. 틀린 글자가 있으면 'back' (지우기) */
export function nextKey(target, typed) {
  const states = judge(target, typed);
  if (states.some((s) => s.state === 'bad') || [...typed].length > states.length) return 'back';
  const got = [...typed];
  const i = got.length - 1;
  if (i >= 0 && states[i]?.state === 'half') { const done = strokes(got[i]).length; return strokesOf([...target].slice(i, i + 2).join(''))[done] ?? 'enter'; }
  return got.length < states.length ? strokes(states[got.length].char)[0] : 'enter';
}

/* ---------- 자판 ---------- */
const ROWS = [
  ['`1234567890-=', '`1234567890-=', '~!@#$%^&*()_+'],
  ['qwertyuiop[]\\', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ[]\\', 'QWERTYUIOP{}|'],
  ["asdfghjkl;'", "ㅁㄴㅇㄹㅎㅗㅓㅏㅣ;'", 'ASDFGHJKL:"'],
  ['zxcvbnm,./', 'ㅋㅌㅊㅍㅠㅜㅡ,./', 'ZXCVBNM<>?'],
];
const DOUBLE = { ㅃ: 'ㅂ', ㅉ: 'ㅈ', ㄸ: 'ㄷ', ㄲ: 'ㄱ', ㅆ: 'ㅅ', ㅒ: 'ㅐ', ㅖ: 'ㅔ' };
/** 어느 손가락: 왼손 새끼 0 ~ 왼손 검지 3, 오른손 검지 4 ~ 오른손 새끼 7 */
const FINGERS = ['0012333445677', '0123344567777', '01233445677', '0123344567'];
export const FINGER_NAMES = ['왼손 새끼손가락', '왼손 약손가락', '왼손 가운뎃손가락', '왼손 집게손가락', '오른손 집게손가락', '오른손 가운뎃손가락', '오른손 약손가락', '오른손 새끼손가락'];
export const KEYS = ROWS.map(([en, ko, shift], r) => [...en].map((k, i) => ({ en: k, ko: [...ko][i], shift: shift[i], finger: Number(FINGERS[r][i]) })));

/** 글쇠 이름 → { key, shift } (자판에 없는 것이면 null) */
export function findKey(name) {
  if (name === ' ') return { key: { en: ' ', ko: ' ', finger: 8 }, shift: false };
  const base = DOUBLE[name] ?? name;
  for (const row of KEYS) for (const key of row) {
    if (key.ko === base || key.en === base) return { key, shift: base !== name };
    if (key.shift === base) return { key, shift: true };
  }
  return null;
}
