// 글자를 글쇠로 풀기 (두벌식). 화면 없이 계산만 (검사: tests/test_typing_tool.mjs)
export const FIRSTS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
export const MIDDLES = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
export const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** 혼자 있는 겹낱자 (치는 도중에 잠깐 나옴) */
const LONE = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ', ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };

/** 글자 하나 → 누르는 글쇠들. '값' → ['ㄱ', 'ㅏ', 'ㅂ', 'ㅅ'] */
export function strokes(char) {
  const code = char.codePointAt(0) - 0xac00;
  if (code < 0 || code > 11171) return [...(LONE[char] ?? char)];
  return [FIRSTS[Math.floor(code / 588)], ...MIDDLES[Math.floor((code % 588) / 28)], ...FINALS[code % 28]];
}
export const strokesOf = (text) => [...text].flatMap(strokes);

/** 글쇠들 → 글자 (자리 익히기에서 낱말을 만들 때) */
export const syllable = (first, middle, last = '') => String.fromCharCode(0xac00 + FIRSTS.indexOf(first) * 588 + MIDDLES.indexOf(middle) * 28 + FINALS.indexOf(last));

/** 틀린 글자에서 바르게 눌러야 했던 글쇠 */
function slipKey(want, got) {
  const [a, b] = [strokes(want), strokes(got)];
  return a.find((k, i) => b[i] !== k) ?? a.at(-1);
}

/** 친 글을 따라 칠 글에 맞춰 봄. 한 글자를 빼먹거나 더 쳐도 그 한 곳만 틀린 것으로 하고 뒤는 다시 맞춤 (편집 거리)
 * whole: 줄을 다 친 뒤라 끝까지 맞춰 볼 때
 * → { states: [{ char, state, key }], end } end 는 어디까지 쳤는지
 *   state: ok 맞음, bad 틀림, half 치는 중('가나'를 치는 도중의 '간'도), wait 아직. key 는 틀린 글자에서 눌러야 했던 글쇠 */
export function align(target, typed, whole = false) {
  const want = [...target];
  const got = [...typed].slice(0, want.length * 2 + 20);
  const [m, n] = [want.length, got.length];
  const isHalf = (j) => { const rest = strokesOf(want.slice(j, j + 2).join('')); return got[n - 1] !== want[j] && strokes(got[n - 1]).every((k, i) => rest[i] === k); };
  const cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_v, j) => (i ? 0 : j)));
  const pair = (i, j) => (got[i] === want[j] || (i === n - 1 && isHalf(j)) ? 0 : 1);
  for (let i = 1; i <= n; i += 1) {
    cost[i][0] = i;
    for (let j = 1; j <= m; j += 1) cost[i][j] = Math.min(cost[i - 1][j - 1] + pair(i - 1, j - 1), cost[i][j - 1] + 1, cost[i - 1][j] + 1);
  }
  let end = 0;
  const price = (j) => (cost[n][j] + (whole ? m - j : 0)) * 1000 + Math.abs(n - j);
  for (let j = 1; j <= m; j += 1) if (price(j) < price(end)) end = j;
  const states = want.map((char) => ({ char, state: 'wait', key: null }));
  for (let [i, j] = [n, end]; i || j;) {
    const twice = i > 1 && j && got[i - 1] === got[i - 2] && got[i - 1] === want[j - 1] && cost[i][j] === cost[i - 1][j] + 1; // 같은 글자를 두 번 침: 뒤엣것이 더 친 것
    if (!twice && i && j && cost[i][j] === cost[i - 1][j - 1] + pair(i - 1, j - 1)) {
      [i, j] = [i - 1, j - 1];
      if (states[j].state === 'bad') continue; // 뒤에 한 글자를 더 친 곳
      if (got[i] === want[j]) states[j].state = 'ok';
      else if (!pair(i, j)) states[j].state = 'half';
      else Object.assign(states[j], { state: 'bad', key: slipKey(want[j], got[i]) });
    } else if (!twice && j && cost[i][j] === cost[i][j - 1] + 1) { j -= 1; Object.assign(states[j], { state: 'bad', key: strokes(want[j])[0] }); } // 빼먹음
    else { i -= 1; states[Math.max(0, j - 1)].state = 'bad'; } // 더 침
  }
  return { states, end };
}

/** 다음에 누를 글쇠. 틀린 글자가 있으면 'back' (지우기) */
export function nextKey(target, typed) {
  const { states, end } = align(target, typed);
  if (states.some((s) => s.state === 'bad')) return 'back';
  if (end && states[end - 1].state === 'half') return strokesOf([...target].slice(end - 1, end + 1).join(''))[strokes([...typed].at(-1)).length] ?? 'enter';
  return end < states.length ? strokes(states[end].char)[0] : 'enter';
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
export const FINGER_NAMES = ['왼손 새끼손가락', '왼손 넷째 손가락', '왼손 가운뎃손가락', '왼손 집게손가락', '오른손 집게손가락', '오른손 가운뎃손가락', '오른손 넷째 손가락', '오른손 새끼손가락'];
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
