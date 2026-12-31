// 들린 말이 대본의 어디인지 찾음 (화면 없음). 대본과 들린 말을 소리 나는 대로 풀어 글자끼리 견줌
import { reading } from '../../voice/js/read.js';

const [FIRST, MIDDLE, LAST] = [0xac00, 21, 28];
/** 읽지 않는 글: (웃으며) [화면 바꾸기] <음악>. 괄호 안에서만 줄이 안 바뀜 */
export const ASIDE = /\([^()\n]*\)|\[[^[\]\n]*\]|<[^<>\n]*>|【[^】\n]*】/g;

/** 비슷하게 들리는 정도: 같은 글자 2, 첫소리·가운뎃소리까지 같으면 1, 하나만 같으면 0, 다르면 -1 */
function alike(a, b) {
  if (a === b) return 2;
  const [x, y] = [a, b].map((c) => c.charCodeAt(0) - FIRST);
  if (x < 0 || y < 0 || x > 11171 || y > 11171) return -1;
  const vowel = (v) => Math.floor(v / LAST) % MIDDLE;
  const start = (v) => Math.floor(v / LAST / MIDDLE);
  const same = (start(x) === start(y)) + (NEAR.get(vowel(x)) ?? vowel(x) === (NEAR.get(vowel(y)) ?? vowel(y)));
  return same - 1;
}
/** 말로는 가리기 어려운 가운뎃소리: ㅐ=ㅔ, ㅙ=ㅚ=ㅞ, ㅒ=ㅖ */
const NEAR = new Map([[1, 5], [3, 7], [10, 15], [11, 15]]);

const sounds = (text) => [...reading(text).toLowerCase().replace(/[^가-힣a-z0-9]/g, '')];

/** 대본 → { words: [{ text, aside, line }], units: [{ c: 소리 한 글자, word: 몇 번째 낱말 }] } */
export function scriptOf(text) {
  const words = [];
  const units = [];
  text.replace(/\r/g, '').split('\n').forEach((row, line) => {
    const hidden = [...row.matchAll(ASIDE)].map((m) => [m.index, m.index + m[0].length]);
    const said = [];
    for (const m of row.matchAll(/\S+/g)) {
      const at = [...m[0]].map((c, i) => (hidden.some(([a, b]) => m.index + i >= a && m.index + i < b) ? '' : c)).join('');
      words.push({ text: m[0], line, aside: !at });
      if (at) said.push({ word: words.length - 1, text: at });
    }
    // 숫자는 앞뒤를 봐야 제대로 읽히므로 줄째로 읽고, 낱말 수가 그대로일 때만 나눠 줌
    const whole = reading(said.map((s) => s.text).join(' ')).split(/\s+/);
    said.forEach((s, i) => { for (const c of sounds(whole.length === said.length ? whole[i] : s.text)) units.push({ c, word: s.word }); });
  });
  return { words, units };
}

const [GAP, FAR, LEAST] = [-1, 0.012, 7]; // 빠지거나 더 말한 글자, 떨어진 글자마다 깎는 점수, 이만큼은 닮아야 그곳
const [BACK, AHEAD] = [40, 160]; // 보통은 이 안에서만 찾음

/** 들린 말의 끝이 대본의 몇 번째 소리인지. at: 지금 자리. 못 찾으면 null → { at, score }. wide: 대본 전체에서 찾음 */
export function locate(units, heardText, at, { wide = false } = {}) {
  const heard = sounds(heardText).slice(-36);
  if (heard.length < 3) return null;
  const from = wide ? 0 : Math.max(0, at - BACK);
  const to = wide ? units.length : Math.min(units.length, at + AHEAD);
  let before = new Float32Array(to - from + 1);
  let best = null;
  for (let h = 1; h <= heard.length; h += 1) {
    const row = new Float32Array(to - from + 1);
    for (let s = 1; s <= to - from; s += 1) {
      row[s] = Math.max(0, before[s - 1] + alike(heard[h - 1], units[from + s - 1].c), before[s] + GAP, row[s - 1] + GAP);
      const left = heard.length - h; // 뒤에 못 맞춘 말
      if (left > 6 || row[s] <= 0) continue;
      const score = row[s] - left * 0.7 - Math.abs(from + s - at) * FAR;
      if (!best || score > best.score) best = { at: from + s, score, left };
    }
    before = row;
  }
  return best && best.score >= (wide ? LEAST * 2 : LEAST) ? { at: Math.min(units.length, best.at + Math.min(2, best.left)), score: best.score } : null;
}
