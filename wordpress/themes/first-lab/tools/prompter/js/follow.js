// 들린 말이 대본의 어디인지 찾음 (화면 없음). 대본과 들린 말을 소리 나는 대로 풀어 글자끼리 견줌
import { reading } from '../../voice/js/read.js';

const [FIRST, MIDDLE, LAST] = [0xac00, 21, 28];
/** 읽지 않는 글: (웃으며) [화면 바꾸기] <음악>. 괄호 안에서만 줄이 안 바뀜 */
export const ASIDE = /\([^()\n]*\)|\[[^[\]\n]*\]|<[^<>\n]*>|【[^】\n]*】/g;

/** 비슷하게 들리는 정도: 같은 글자 2, 첫소리·가운뎃소리까지 같으면 1, 하나만 같으면 0, 다르면 -1 */
export function alike(a, b) {
  if (a === b) return 2;
  const [x, y] = [a, b].map((c) => c.charCodeAt(0) - FIRST);
  if (x < 0 || y < 0 || x > 11171 || y > 11171) return -1;
  const vowel = (v) => { const n = Math.floor(v / LAST) % MIDDLE; return NEAR.get(n) ?? n; };
  const start = (v) => Math.floor(v / LAST / MIDDLE);
  const same = Number(start(x) === start(y)) + Number(vowel(x) === vowel(y));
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
const [JUMP, SURE] = [22, 12]; // 이보다 멀리 뛰려면 이만큼 닮아야 함 (딴말이 우연히 비슷한 것을 막음)
const [BACK, AHEAD] = [160, 160]; // 보통은 이 안에서만 찾음
const [FADE, LATELY] = [0.8, 4.5]; // 바로 앞 몇 글자가 얼마나 닮았는지. 맞게 읽다가 딴말로 넘어간 것을 가림
const [LONGEST, TAIL] = [36, 6]; // 견줄 말의 길이, 끝에서 못 맞춰도 되는 글자

const empty = (n) => ({ score: new Float32Array(n), from: new Int32Array(n), late: new Float32Array(n) });
/** 들린 말의 끝이 대본의 몇 번째 소리인지. at: 지금 자리, wide: 대본 전체에서 찾음 → { from: 맞은 첫 소리, at: 끝, score }, 못 찾으면 null */
export function locate(units, heardText, at, { wide = false } = {}) {
  const heard = sounds(heardText).slice(-LONGEST);
  if (heard.length < 3) return null;
  const first = wide ? 0 : Math.max(0, at - BACK);
  const size = (wide ? units.length : Math.min(units.length, at + AHEAD)) - first;
  let before = empty(size + 1);
  let best = null;
  for (let h = 1; h <= heard.length; h += 1) {
    const row = empty(size + 1);
    const left = heard.length - h;
    for (let s = 1; s <= size; s += 1) {
      const same = alike(heard[h - 1], units[first + s - 1].c);
      const pair = before.score[s - 1] + same;
      const [extra, missed] = [before.score[s] + GAP, row.score[s - 1] + GAP];
      const top = Math.max(0, pair, extra, missed);
      row.score[s] = top;
      if (!top) { row.from[s] = s; continue; }
      const [last, i, gain] = top === pair ? [before, s - 1, same] : top === extra ? [before, s, GAP] : [row, s - 1, GAP];
      row.from[s] = last.score[i] ? last.from[i] : i;
      row.late[s] = Math.max(0, last.late[i] * FADE + gain);
      if (left > TAIL || row.late[s] < LATELY) continue;
      const score = top - left * 0.7 - Math.abs(first + s - at) * FAR;
      if (!best || score > best.score) best = { from: first + row.from[s], at: first + s, score, left };
    }
    before = row;
  }
  if (!best || best.score < (wide ? LEAST * 2 : Math.abs(best.at - at) > JUMP ? SURE : LEAST)) return null;
  return { from: best.from, at: Math.min(units.length, best.at + Math.min(2, best.left)), score: best.score };
}

const STILL = 3;
const PATIENCE = 4; // 이만큼 이어서 못 찾으면 대본 전체에서 찾음
const [CERTAIN, ONWARD, NEARBY] = [18, 3, 45]; // 멀리 옮기려면 아홉 자가 맞거나, 다음 말이 그 뒤로 이만큼은 이어져야 함
const [SLOWEST, FASTEST] = [2.5, 9]; // 1초에 말하는 소리 수

/** 읽는 자리를 따라감. hear(들린 말, 그 소리가 끝난 때(초)) 를 계속 불러 줌 */
export function tracker(units, start = 0) {
  let [at, rate, lost] = [start, 5, 0];
  let last = null;
  let guess = null; // 멀리 떨어진, 아직 한 번만 맞은 자리
  let said = 0; // 소리 내어 읽은 소리 수. 다시 읽으면 또 셈, 건너뛴 곳은 안 셈
  let still = 0; // 들어도 나아가지 않은 횟수. 이어지면 딴말이거나 쉬는 중
  const read = new Uint8Array(units.length);
  return {
    get at() { return at; }, get said() { return said; }, get rate() { return rate; }, get lost() { return lost; }, get time() { return last; }, get isMoving() { return !lost && still < STILL; }, read,
    hear(text, time) {
      const got = locate(units, text, at) ?? (lost >= PATIENCE ? locate(units, text, at, { wide: true }) : null);
      if (!got) { if (sounds(text).length > 2) lost += 1; return false; }
      const away = Math.abs(got.at - at);
      if (away > JUMP && got.score + away * FAR < CERTAIN) { // 비슷한 말이 대본의 다른 곳에도 있음
        const on = guess === null ? -1 : got.at - guess;
        if (on < ONWARD || on > NEARBY) { if (on < 0 || on > NEARBY) guess = got.at; lost += 1; return false; }
      }
      guess = null;
      if (last && got.at > at && got.at - at < 40 && time > last) rate += (Math.min(FASTEST, Math.max(SLOWEST, (got.at - at) / (time - last))) - rate) * 0.25;
      said += Math.max(0, Math.min(got.at - at, last === null ? NEARBY : FASTEST * (time - last) + ONWARD));
      read.fill(1, got.from, got.at);
      still = got.at > at ? 0 : still + 1;
      [at, last, lost] = [got.at, time, 0];
      return true;
    },
    jump(to) { [at, last, lost, guess, still] = [Math.max(0, Math.min(units.length, Math.round(to))), null, 0, null, 0]; },
  };
}

/** i 번째 낱말에서 문장이 끝나는지 */
const isStop = (words, i) => /[.!?…。]["'”’)\]]*$/.test(words[i].text) || words[i + 1]?.line !== words[i].line;
/** 문장마다 끝나는 자리 (소리 번호) */
export const stops = ({ words, units }) => units.flatMap(({ word }, u) => (units[u + 1]?.word !== word && isStop(words, word) ? [u + 1] : []));

/** 읽지 않고 지나간 문장들. until: 여기까지만 봄 */
export function skipped({ words, units }, read, until) {
  const lines = [];
  let line = { text: [], all: 0, read: 0 };
  let u = 0;
  words.forEach((word, i) => {
    line.text.push(word.text);
    for (; u < units.length && units[u].word === i; u += 1) if (u < until) { line.all += 1; line.read += read[u]; }
    if (isStop(words, i)) { lines.push(line); line = { text: [], all: 0, read: 0 }; }
  });
  return lines.filter(({ all, read: n }) => all > 5 && n < all * 0.35).map(({ text }) => text.join(' '));
}
