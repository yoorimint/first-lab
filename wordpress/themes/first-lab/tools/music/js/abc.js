// 악보 → ABC 글 (그림은 abcjs 가 그림)
import { callOf, keyCode, signOf, spell } from './key.js';

const SIGN = { '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' };

/** options: { title, names: 계이름 ('fixed' 건반 자리, 'movable' 으뜸음이 도, false 안 적음), words: 가사 적기, width: 한 줄에 들어가는 만큼 } → { abc, where: 음표 차례마다의 음 } */
export function toAbc(score, { title = '', names = false, words = false, width = 60 } = {}) {
  const { staves, meter, key, tempo, beat } = score;
  const head = ['X:1', title && `T:${title.replace(/[\n%\\]/g, ' ')}`, `M:${meter}`, 'L:1/16', `Q:${beat === 6 ? '3/8' : '1/4'}=${tempo}`, '%%stretchlast 0.7', staves.length > 1 && '%%staves {1 2}', `K:${keyCode(key)}`, ...staves.map((s, i) => `V:${i + 1} clef=${s.clef}`)];
  const lines = toLines(score, width, names || words);
  const under = [words && lyricOf, names && ((e) => callOf(e.notes.at(-1).pitch, key, names === 'movable'))].filter(Boolean); // 음표 밑에 적을 줄
  const body = lines.flatMap(([from, to]) => staves.flatMap((s, i) => {
    const bars = s.bars.slice(from, to);
    const end = to === s.bars.length ? '|]' : '|';
    const music = `[V:${i + 1}] ${bars.map((bar) => barText(bar, score)).join(' | ')} ${end}`;
    return [music, ...under.map((of) => `w: ${bars.map((bar) => rowOf(bar, of)).join(' | ')} |`)];
  }));
  return [...head, ...body].filter(Boolean).join('\n');
}

function barText(bar, { key, beat }) {
  const seen = {}; // 이 마디에서 이미 붙인 올림·내림표
  let out = '';
  for (const e of bar) {
    if (out && e.at % beat === 0) out += ' '; // 박마다 꼬리를 끊음
    out += e.notes.length ? sound(e, key, seen) : `z${e.len}`;
  }
  return out;
}

function sound({ notes, len, tie }, key, seen) {
  const heads = notes.map((n) => {
    const { letter, sharp, octave } = spell(n.pitch, key);
    const id = `${letter}${octave}`;
    const now = seen[id] ?? signOf(letter, key);
    seen[id] = sharp;
    const tone = octave >= 5 ? letter.toLowerCase() + "'".repeat(octave - 5) : letter + ','.repeat(4 - octave);
    return `${now === sharp ? '' : SIGN[sharp]}${tone}`;
  });
  return `${heads.length > 1 ? `[${heads.join('')}]` : heads[0]}${len}${tie ? '-' : ''}`;
}

/** 음표마다 of(음) 을 적음. 이어진 음의 뒤쪽과 적을 것이 없는 음은 비움 */
const rowOf = (bar, of) => bar.filter((e) => e.notes.length).map((e) => (e.held ? '*' : of(e) || '*')).join(' ');
const lyricOf = (e) => (e.notes.at(-1).word ?? '').replace(/[-*_~|\\\s]/g, ''); // ABC 에서 뜻이 있는 글자는 뺌

/** 음이 많은 마디는 한 줄에 적게 */
function toLines({ staves, lead }, width, under) {
  const count = staves[0].bars.length;
  const need = Array.from({ length: count }, (_, b) => 5 + (under ? 3.4 : 2.6) * new Set(staves.flatMap((s) => s.bars[b].map((e) => e.at))).size);
  const lines = [];
  let from = 0; // 못갖춘마디는 다음 마디와 한 줄에
  let used = 0;
  need.forEach((n, b) => {
    if (b > (from || !lead ? from : 1) && (used + n > width || b - from >= 6)) { lines.push([from, b]); from = b; used = 0; }
    used += n;
  });
  lines.push([from, count]);
  return lines;
}
