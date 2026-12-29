// 악보 → ABC 글 (그림은 abcjs 가 그림)
import { keyCode, nameOf, signOf, spell } from './key.js';

const SIGN = { '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' };

/** options: { title, names: 계이름 적기, perLine: 한 줄 마디 수 정하기 } → { abc, where: 음표 차례마다의 음 } */
export function toAbc(score, { title = '', names = false, width = 60 } = {}) {
  const { staves, meter, key, tempo, beat } = score;
  const head = ['X:1', title && `T:${title.replace(/[\n%\\]/g, ' ')}`, `M:${meter}`, 'L:1/16', `Q:${beat === 6 ? '3/8' : '1/4'}=${tempo}`, '%%stretchlast 0.7', staves.length > 1 && '%%staves {1 2}', `K:${keyCode(key)}`, ...staves.map((s, i) => `V:${i + 1} clef=${s.clef}`)];
  const lines = toLines(score, width, names);
  const body = lines.flatMap(([from, to]) => staves.flatMap((s, i) => {
    const bars = s.bars.slice(from, to);
    const end = to === s.bars.length ? '|]' : '|';
    const music = `[V:${i + 1}] ${bars.map((bar) => barText(bar, score)).join(' | ')} ${end}`;
    return names ? [music, `w: ${bars.map((bar) => wordsOf(bar, key)).join(' | ')} |`] : [music];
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

/** 계이름: 맨 위 음. 이어진 음의 뒤쪽은 비움 */
function wordsOf(bar, key) {
  return bar.filter((e) => e.notes.length).map((e) => (e.held ? '*' : nameOf(spell(e.notes.at(-1).pitch, key)))).join(' ');
}

/** 음이 많은 마디는 한 줄에 적게 */
function toLines({ staves, lead }, width, names) {
  const count = staves[0].bars.length;
  const need = Array.from({ length: count }, (_, b) => 5 + (names ? 3.4 : 2.6) * new Set(staves.flatMap((s) => s.bars[b].map((e) => e.at))).size);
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
