// 연습마다 칠 줄 만들기. 화면 없이 계산만
import { strokesOf } from './hangul.js';
import { ENGLISH, LONG, PROVERBS, SHORT, STEPS, WORDS } from './texts.js';

export const MODES = { minute: '1분 타수', short: '짧은 글', long: '긴 글', word: '낱말', step: '자리 익히기', english: '영어', mine: '내 글', weak: '자주 틀리는 글쇠' };
const LINE = 42; // 한 줄에 들어가는 글자 수

export function shuffled(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** 긴 문단을 띄어쓰기에서 나눔. 한 낱말이 너무 길면 그냥 자름 */
export function wrap(text, most = LINE) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ').flatMap((w) => [...w].length > most ? [...w].join('').match(new RegExp(`.{1,${most}}`, 'gu')) : [w])) {
    if (line && [...line].length + [...word].length + 1 > most) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return line ? [...lines, line] : lines;
}

/** 자판으로 못 치는 따옴표·긴 줄표는 칠 수 있는 것으로 */
export const typeable = (text) => text.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[\u200b\ufeff]/g, '').replace(/[^\S\n]+/g, ' ');
export const myLines = (text) => typeable(text).split('\n').map((l) => l.trim()).filter(Boolean).flatMap((l) => wrap(l));

const inRows = (words, each = 5) => Array.from({ length: Math.ceil(words.length / each) }, (_, i) => words.slice(i * each, i * each + each).join(' '));

/** 자주 틀리는 글쇠가 많이 들어간 낱말부터 30개 */
/** 자주 틀리는 글쇠가 많이 든 낱말. 낱말이 없는 글쇠(부호·숫자)는 그 글쇠가 든 문장 */
export function weakLines(weak, random) {
  const pool = [...WORDS, ...STEPS.flatMap((s) => s.words)];
  const amount = (w) => strokesOf(w).filter((k) => weak.includes(k)).length;
  const found = shuffled([...new Set(pool)], random).filter(amount).sort((a, b) => amount(b) - amount(a)).slice(0, 30);
  if (found.length) return inRows(shuffled(found, random));
  const lines = ENGLISH.join(' ').toLowerCase().match(/[a-z]+/g); // 영어 글쇠
  const english = shuffled([...new Set(lines)], random).filter((w) => [...w].some((c) => weak.includes(c))).slice(0, 30);
  if (english.length) return inRows(english);
  const all = shuffled([...SHORT, ...PROVERBS, ...ENGLISH], random);
  const some = all.filter((l) => strokesOf(l).some((k) => weak.includes(k)));
  return (some.length ? some : all).slice(0, 8);
}

/** → { lines, english, title } */
export function make(mode, { no = 0 } = {}, { weak = [], mine = '' } = {}, random = Math.random) {
  const english = mode === 'english';
  const lines = {
    minute: () => shuffled([...SHORT, ...PROVERBS], random),
    short: () => shuffled([...SHORT, ...PROVERBS], random).slice(0, 10),
    long: () => myLines(LONG[no].text),
    word: () => inRows(shuffled(WORDS, random).slice(0, 30)),
    step: () => { const { words } = STEPS[no]; return inRows([...shuffled(words, random), ...shuffled(words, random)].slice(0, 40)); },
    english: () => shuffled(ENGLISH, random).slice(0, 10),
    mine: () => myLines(mine),
    weak: () => weakLines(weak, random),
  }[mode]();
  return { lines, english: english || (mode === 'mine' && !/[가-힣]/.test(mine)) || (mode === 'weak' && !lines.some((l) => /[가-힣]/.test(l))) };
}
