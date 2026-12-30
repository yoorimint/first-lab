// 한영 자판을 잘못 두고 친 글 되돌리기 (dkssud → 안녕, ㅗ디ㅣㅐ → hello). 두벌식
import { FINALS, FIRSTS, KEYS, MIDDLES, strokes } from '../../typing/js/hangul.js';

const TO_KO = Object.fromEntries(KEYS.flat().filter((k) => /[a-z]/.test(k.en)).map((k) => [k.en, k.ko]));
Object.assign(TO_KO, { Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ' });
const TO_EN = Object.fromEntries(Object.entries(TO_KO).map(([en, ko]) => [ko, en]));
const isVowel = (k) => /[ㅏ-ㅣ]/.test(k);
const LONE = { ㅗㅏ: 'ㅘ', ㅗㅐ: 'ㅙ', ㅗㅣ: 'ㅚ', ㅜㅓ: 'ㅝ', ㅜㅔ: 'ㅞ', ㅜㅣ: 'ㅟ', ㅡㅣ: 'ㅢ' };

/** 글쇠들을 글자로 모음 */
function gather(keys) {
  let out = '';
  let i = 0;
  while (i < keys.length) {
    if (isVowel(keys[i])) { const two = LONE[keys[i] + keys[i + 1]]; out += two ?? keys[i]; i += two ? 2 : 1; continue; }
    if (i + 1 >= keys.length || !isVowel(keys[i + 1])) { out += keys[i]; i += 1; continue; }
    const first = FIRSTS.indexOf(keys[i]);
    let middle = keys[i + 1];
    i += 2;
    if (MIDDLES.includes(middle + keys[i])) { middle += keys[i]; i += 1; }
    let last = '';
    // 뒤에 모음이 오면 그 자음은 다음 글자의 첫소리
    while (i < keys.length && !isVowel(keys[i]) && FINALS.includes(last + keys[i]) && !(i + 1 < keys.length && isVowel(keys[i + 1]))) { last += keys[i]; i += 1; }
    out += String.fromCharCode(0xac00 + first * 588 + MIDDLES.indexOf(middle) * 28 + FINALS.indexOf(last));
  }
  return out;
}
export const toKorean = (text) => text.replace(/[A-Za-z]+/g, (run) => gather([...run].map((c) => TO_KO[c] ?? TO_KO[c.toLowerCase()])));
export const toEnglish = (text) => text.replace(/[가-힣ㄱ-ㅣ]+/g, (run) => [...run].flatMap(strokes).map((k) => TO_EN[k] ?? k).join(''));
/** 어느 쪽으로 바꿀지: 한글이 더 많으면 영어로 */
export const turnKeys = (text) => ((text.match(/[가-힣ㄱ-ㅣ]/g)?.length ?? 0) > (text.match(/[A-Za-z]/g)?.length ?? 0) / 2 ? toEnglish(text) : toKorean(text));
