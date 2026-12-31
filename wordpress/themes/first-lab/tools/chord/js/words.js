// 가사와 코드가 적힌 글 → 줄마다의 토막, 토막 → 종이에 놓을 자리
import { parse } from './theory.js';

const cells = (c) => (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/.test(c) ? 2 : 1); // 한글은 두 칸 폭
const BESIDE = /^(?:\||\|\||:\||\|:|[-–—~.·,]+|N\.?C\.?|[xX×]\s?\d+|\(?\d+번?\)?|\/|%)$/; // 코드 줄에 같이 적는 표시
const OF = /^\{\s*(\w+)\s*:?\s*(.*?)\s*\}$/; // {title: …}

const isChordLine = (line) => {
  const words = line.trim().split(/\s+/).filter(Boolean);
  const chords = words.filter((w) => parse(bare(w)));
  return chords.length > 0 && chords.length + words.filter((w) => BESIDE.test(w)).length >= words.length * 0.75;
};
const bare = (word) => word.replace(/^[([|]+(?=[A-G])|[)\]|,]+$/g, (part, at, whole) => (part.startsWith(')') && whole.includes('(') ? part : ''));

/** → { title, lines: [{ label } | { parts: [{ chord: 'F#m'|null, text }] }] }. 빈 줄은 { parts: [] } */
export function readWords(source) {
  const rows = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u00a0\u3000]/g, ' ').split('\n').map((r) => r.trimEnd());
  let title = '';
  const lines = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const order = OF.exec(row.trim());
    if (order) {
      const [, name, value] = order;
      if (/^(?:title|t)$/i.test(name)) title = value; else if (/^(?:comment|c|ci|start_of_\w+|so[cvb])$/i.test(name)) lines.push({ label: value || (/ch|soc/i.test(name) ? '후렴' : '') });
      continue;
    }
    if (/\[[^\]]+\]/.test(row)) { lines.push(...inBrackets(row)); continue; }
    if (isChordLine(row)) {
      const next = rows[i + 1];
      const hasWords = next?.trim() && !isChordLine(next) && !/\[[^\]]+\]/.test(next) && !OF.test(next.trim());
      lines.push({ parts: over(row, hasWords ? next : '') });
      if (hasWords) i += 1;
      continue;
    }
    lines.push({ parts: row.trim() ? [{ chord: null, text: row.trim() }] : [] });
  }
  while (lines.length && isBlank(lines[0])) lines.shift();
  while (lines.length && isBlank(lines.at(-1))) lines.pop();
  const [first, second] = lines;
  if (!title && first?.parts?.length === 1 && !first.parts[0].chord && first.parts[0].text.length <= 40 && second && (second.label !== undefined || isBlank(second))) { title = first.parts[0].text; lines.shift(); if (isBlank(lines[0])) lines.shift(); } // 맨 윗줄만 떨어져 있으면 곡 이름
  return { title, lines: lines.filter((l, i) => !(isBlank(l) && isBlank(lines[i - 1] ?? {}))) };
}
const isBlank = ({ parts }) => parts?.length === 0;

/** '[G]주님의 [C]크신' 한 줄. 대괄호 안이 코드가 아니면 '[후렴]' 같은 이름표 */
function inBrackets(row) {
  const out = [];
  let parts = [];
  let from = 0;
  for (const found of row.matchAll(/\[([^\]]+)\]/g)) {
    const text = row.slice(from, found.index);
    if (text) { if (parts.length) parts.at(-1).text += text; else if (text.trim()) parts.push({ chord: null, text }); }
    from = found.index + found[0].length;
    if (parse(found[1])) parts.push({ chord: found[1].trim(), text: '' }); else { if (parts.length) out.push({ parts }); parts = []; out.push({ label: found[1].trim() }); }
  }
  const rest = row.slice(from);
  if (rest.trim() || (rest && parts.length)) { if (parts.length) parts.at(-1).text += rest; else parts.push({ chord: null, text: rest.trim() }); }
  if (parts.length) out.push({ parts });
  return out;
}

/** 코드 줄과 그 아래 가사 줄. 코드의 칸 자리에서 가사를 끊음 */
function over(chords, words) {
  const spots = [...chords.matchAll(/\S+/g)].map((m) => ({ at: [...chords.slice(0, m.index)].reduce((n, c) => n + cells(c), 0), word: m[0] }));
  const cut = (at) => { let [n, i] = [0, 0]; const letters = [...words]; while (i < letters.length && n < at) { n += cells(letters[i]); i += 1; } return letters.slice(0, i).join('').length; };
  const marks = spots.map(({ at, word }) => ({ at: cut(at), chord: parse(bare(word)) ? bare(word) : null, word }));
  const parts = [];
  if (marks[0].at > 0 && words.slice(0, marks[0].at).trim()) parts.push({ chord: null, text: words.slice(0, marks[0].at) });
  marks.forEach((m, i) => { const text = words.slice(m.at, marks[i + 1]?.at ?? words.length); parts.push(m.chord ? { chord: m.chord, text } : { chord: null, note: m.word, text }); });
  return parts;
}

/** 다시 글로: 가사 위에 코드 줄 ('over') 또는 [G]가사 ('inline'). nameAt(번째) → 지금 코드 이름 */
export function writeWords({ title, lines }, nameAt, style = 'over') {
  let n = 0;
  const out = lines.flatMap(({ label, parts }) => {
    if (label !== undefined) return [`[${label}]`];
    if (!parts.length) return [''];
    if (style === 'inline') return [parts.map((p) => (p.chord ? `[${nameAt(n++)}]` : p.note ?? '') + p.text).join('')];
    let [top, low] = ['', ''];
    const width = (t) => [...t].reduce((sum, c) => sum + cells(c), 0);
    const hasChords = parts.some((p) => p.chord || p.note);
    for (const p of parts) {
      const name = p.chord ? nameAt(n++) : p.note ?? '';
      const at = Math.max(width(top), width(low));
      if (name) { top = top.padEnd(top.length + at - width(top)); low = low.padEnd(low.length + at - width(low)); top += `${name} `; }
      low += p.text;
    }
    return [...(hasChords ? [top.trimEnd()] : []), ...(low.trim() ? [low.trimEnd()] : [])];
  });
  return [...(title ? [title, ''] : []), ...out].join('\n');
}

const GAP = 0.45; // 코드와 다음 코드 사이 (글자 크기의 몇 배)
/** 쪽마다 놓을 것 → [{ title?, items: [{ x, y, text, kind: 'chord'|'words'|'label'|'note'|'title', i }] }], y 는 글자의 밑줄.
    첫 쪽의 isWrapped: 한 줄에 안 들어가 넘긴 줄이 있음. size: 가사 글자 크기, measure(글, 크기, 굵게) → 폭 */
export function placeWords({ title, lines }, nameAt, measure, { width, height, margin, size }) {
  const pages = [{ items: [] }];
  const [chordSize, room] = [size * 0.92, width - margin * 2];
  let [y, n, isWrapped] = [margin, 0, false];
  const need = (tall) => { if (y + tall > height - margin && pages.at(-1).items.length) { pages.push({ items: [] }); y = margin; } };
  const add = (item) => pages.at(-1).items.push(item);
  if (title) { for (const text of wrap(title, room, (t) => measure(t, size * 1.35, true))) { y += size * 1.6; add({ x: margin, y, text, kind: 'title', size: size * 1.35 }); } y += size * 0.7; }
  for (const { label, parts } of lines) {
    if (label !== undefined) { if (label) { need(size * 3.6); y += size * 1.9; add({ x: margin, y, text: label, kind: 'label', size: size * 0.86 }); y += size * 0.3; } continue; }
    if (!parts.length) { y += size * 0.8; continue; }
    // 한 줄에 안 들어가면 낱말 자리에서 다음 줄로
    const rows = [[]];
    let x = 0;
    for (const p of parts) {
      const name = p.chord ? nameAt(n) : p.note ?? '';
      const top = name ? measure(name, chordSize, true) + size * GAP : 0;
      const bits = p.text.match(/\s*\S+\s*|\s+/g) ?? [''];
      bits.forEach((bit, k) => {
        if (x && x + Math.max(measure(bit.trimEnd(), size, false), k ? 0 : top - size * GAP) > room) { rows.push([]); x = 0; isWrapped = true; }
        rows.at(-1).push({ x, bit: x ? bit : bit.trimStart(), name: k ? '' : name, i: p.chord && !k ? n : -1 });
        x += measure(bit, size, false);
      });
      const [last] = rows.at(-1).filter((r) => r.name).slice(-1);
      if (last && x < last.x + top) x = last.x + top;
      if (p.chord) n += 1;
    }
    const hasChords = parts.some((p) => p.chord || p.note);
    const hasWords = parts.some((p) => p.text.trim());
    for (const row of rows) {
      const tall = (hasChords ? size * 1.25 : 0) + (hasWords ? size * 1.45 : 0) + size * 0.25;
      need(tall);
      if (hasChords) { y += size * 1.25; for (const r of row) if (r.name) add({ x: margin + r.x, y, text: r.name, kind: r.i < 0 ? 'note' : 'chord', i: r.i, size: chordSize }); }
      if (hasWords) { y += size * 1.35; for (const r of row) if (r.bit.trim()) add({ x: margin + r.x, y, text: r.bit, kind: 'words', size }); }
      y += size * 0.35;
    }
  }
  pages[0].isWrapped = isWrapped;
  return pages;
}
function wrap(text, room, measure) {
  const out = [''];
  for (const c of text) { if (measure(out.at(-1) + c) > room && out.at(-1)) out.push(''); out[out.length - 1] += c; }
  return out;
}
