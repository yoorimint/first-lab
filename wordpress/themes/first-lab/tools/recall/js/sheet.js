// 카드 → 종이 (시험지, 답안지, 단어장, 오려 쓰는 카드). 그릴 것 목록을 만들고 그리기는 chat/js/paper.js
import { PAGE } from '../../chat/js/layout.js';

const INK = '#17191e';
const SOFT = '#5b606b';
const LINE = '#aab0bc';
const EDGE = 44; // 종이 둘레
const HEAD = 62; // 제목 자리
const GAP = 22; // 두 단 사이
const rect = (x, y, w, h, fill = LINE) => ({ op: 'rect', x, y, w, h, fill });

/** 너비에 맞춰 줄을 나눔. 낱말이 너무 길면 글자에서 끊음 */
export function wrap(text, width, size, measure, bold = false) {
  const lines = [''];
  for (const word of text.match(/\S+\s*|\s+/g) ?? []) {
    if (measure((lines.at(-1) + word).trimEnd(), size, bold) <= width) { lines[lines.length - 1] += word; continue; }
    if (lines.at(-1)) lines.push('');
    for (const c of word) { if (measure(lines.at(-1) + c, size, bold) > width) lines.push(''); lines[lines.length - 1] += c; }
  }
  return lines.map((line) => line.trimEnd());
}
const write = (lines, x, y, size, measure, { bold = false, color = INK, center = 0 } = {}) => lines.flatMap((text, i) => {
  if (!text.trim()) return [];
  const width = measure(text, size, bold);
  return { op: 'text', text, x: center ? x + (center - width) / 2 : x, y: y + i * size * 1.32, size, bold, color, width };
});

function header(title, right, page, all, measure) {
  const [name] = wrap(title, 300, 17, measure, true);
  return [
    ...write([name], EDGE, EDGE + 14, 17, measure, { bold: true }),
    ...write([right], PAGE.width - EDGE - measure(right, 11.5), EDGE + 13, 11.5, measure, { color: SOFT }),
    rect(EDGE, EDGE + 28, PAGE.width - EDGE * 2, 1.2, INK),
    ...(all > 1 ? write([`${page} / ${all}`], PAGE.width / 2 - 12, PAGE.height - 22, 10, measure, { color: SOFT }) : []),
  ];
}

/** 앞뒤 가운데 긴 쪽에 자리를 더 줌 (앞쪽 몫 0.36~0.62) */
function splitOf(rows, size, measure) {
  const long = (side) => { const all = rows.map((r) => measure(r[side], size)).sort((a, b) => a - b); return all[Math.floor(all.length * 0.8)] + 12; };
  return Math.min(0.62, Math.max(0.36, long('left') / (long('left') + long('right'))));
}

const LOOSE = 24; // 줄 사이를 이만큼까지 더 벌림
/** 두 단짜리 표. rows: [{ left, right }] (빈 글이면 적을 줄). 번호는 이어짐. 마지막 쪽이 휑하지 않게 쪽수가 안 느는 만큼 줄 사이를 벌림 */
function table(rows, { title, right, full = rows }, measure) {
  const column = (PAGE.width - EDGE * 2 - GAP) / 2;
  const size = 12.5;
  const big = full.every((r) => r.left.length <= 2) ? 21 : size; // 한자·글자 하나짜리는 크게
  const half = 26 + (column - 26) * splitOf(full, size, measure);
  const cells = rows.map((row) => {
    const [a, b] = [wrap(row.left, half - 34, big, measure, true), wrap(row.right, column - half - 8, size, measure)];
    return { ...row, a, b, height: Math.max(a.length * big, b.length * size, big) * 1.32 + 15 };
  });
  const flow = (extra) => {
    let [side, page, y] = [0, 0, EDGE + HEAD - 14];
    return cells.map((cell) => {
      const height = cell.height + extra;
      if (y + height > PAGE.height - EDGE) { side += 1; y = EDGE + HEAD - 14; }
      if (side > 1) { side = 0; page += 1; }
      const at = { page, x: EDGE + side * (column + GAP), y, height };
      y += height;
      return at;
    });
  };
  const count = flow(0).at(-1).page;
  let extra = LOOSE;
  while (extra > 0 && flow(extra).at(-1).page > count) extra -= 1;
  const pages = Array.from({ length: count + 1 }, () => []);
  flow(extra).forEach(({ page, x, y, height }, i) => {
    const { a, b, left, right: back } = cells[i];
    const base = y + big + 6 + (left && back ? extra / 2 : extra * 0.7); // 쓸 줄이 있으면 글을 줄 가까이
    const line = y + height - 5;
    pages[page].push(
      ...write([`${i + 1}`], x, base - 0.5, 10, measure, { color: SOFT }),
      ...write(a, x + 26, base, big, measure, { bold: true }),
      ...write(b, x + half + 4, base, size, measure),
      ...(back ? [] : [rect(x + half, line, column - half, 0.8, '#6b7180')]),
      ...(left ? [] : [rect(x + 26, line, half - 34, 0.8, '#6b7180')]),
      ...(back && left ? [rect(x, y + height, column, 0.5)] : []),
    );
  });
  return pages.map((ops, i) => [...header(title, right, i + 1, pages.length, measure), ...ops]);
}

/** 가운데를 접어 풀로 붙이거나 접은 채 쓰는 카드. 왼쪽 앞면, 오른쪽 뒷면 */
function folding(cards, measure) {
  const PER = 8;
  const [w, h] = [(PAGE.width - EDGE * 2) / 2, (PAGE.height - EDGE * 2) / PER];
  const dashes = (x, y, length, down) => Array.from({ length: Math.floor(length / 7) }, (_, i) => (down ? rect(x, y + i * 7, 0.7, 3.5) : rect(x + i * 7, y, 3.5, 0.7)));
  const face = (text, x, y, big) => {
    let size = big;
    let lines = wrap(text, w - 24, size, measure, true);
    while (size > 9 && lines.length * size * 1.32 > h - 14) { size -= 1; lines = wrap(text, w - 24, size, measure, true); }
    return write(lines, x + 12, y + h / 2 - (lines.length * size * 1.32) / 2 + size, size, measure, { bold: true, center: w - 24 });
  };
  return Array.from({ length: Math.ceil(cards.length / PER) }, (_, p) => cards.slice(p * PER, (p + 1) * PER).flatMap((c, i) => {
    const y = EDGE + i * h;
    return [...face(c.front, EDGE, y, 22), ...face(c.back, EDGE + w, y, 18), ...dashes(EDGE + w, y, h, true), rect(EDGE, y, w * 2, 0.8, INK), rect(EDGE, y + h, w * 2, 0.8, INK), rect(EDGE, y, 0.8, h, INK), rect(EDGE + w * 2, y, 0.8, h, INK)];
  }));
}

/** kind: 'test' 시험지 | 'list' 단어장 | 'cut' 오리는 카드. ask: 'back' 뒤를 쓰기, 'front' 앞을 쓰기, 'mix' 섞기 */
export function sheets(cards, { kind, ask = 'back', answers = true, title }, measure, random = Math.random) {
  if (kind === 'cut') return folding(cards, measure);
  if (kind === 'list') return table(cards.map((c) => ({ left: c.front, right: c.back })), { title, right: `${cards.length}개` }, measure);
  const hidden = cards.map(() => (ask === 'mix' ? (random() < 0.5 ? 'front' : 'back') : ask));
  const both = cards.map((c) => ({ left: c.front, right: c.back }));
  const test = cards.map((c, i) => ({ left: hidden[i] === 'front' ? '' : c.front, right: hidden[i] === 'back' ? '' : c.back }));
  const paper = table(test, { title, right: `이름 ____________   맞은 개수 ____ / ${cards.length}`, full: both }, measure);
  return answers ? [...paper, ...table(both, { title: `${title} 답`, right: `${cards.length}개` }, measure)] : paper;
}
