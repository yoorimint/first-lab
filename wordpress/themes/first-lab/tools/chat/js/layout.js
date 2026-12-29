// A4 쪽 나누기: 고른 말을 표나 말풍선으로 놓음. 그리는 것은 paper.js, 여기는 자리 계산만 (단위 pt, 화면 없이 검사)
import { clock, dayText, isoDay } from './pick.js';

export const PAGE = { width: 595, height: 842 };
const EDGE = 46; // 바깥 여백
const TOP = 48;
const BOTTOM = PAGE.height - 50;
const ROOM = PAGE.width - EDGE * 2;
export const INK = '#17191e';
export const SOFT = '#5b606b';
const LINE = '#c9ced8';
const HIT = '#ffc04d'; // 찾은 낱말 바탕
const MARK = '#fff0a8'; // 형광펜
const RED = '#c4281c';
export const SIZES = { normal: 10.5, big: 13 };

/** 글을 너비에 맞춰 나눔. 띄어쓰기에서, 긴 낱말은 글자에서. 돌려주는 줄을 이으면 원래 글 */
export function wrap(text, room, measure) {
  const out = [];
  for (const raw of text.split('\n')) {
    let line = '';
    let width = 0;
    for (const word of raw.match(/\S+\s*|\s+/g) ?? []) {
      const long = measure(word.trimEnd());
      if (line && width + long > room) { out.push(line); [line, width] = ['', 0]; }
      if (long <= room) { line += word; width += measure(word); continue; }
      for (const ch of word) { // 주소처럼 한 줄보다 긴 낱말
        const w = measure(ch);
        if (line && width + w > room) { out.push(line); [line, width] = ['', 0]; }
        line += ch;
        width += w;
      }
    }
    out.push(line);
  }
  return out;
}

/** 줄 안에서 찾은 말의 자리 [[처음, 끝]]. words 는 소문자 낱말이나 정규식 */
export function found(line, words) {
  const low = line.toLowerCase();
  const spots = [];
  for (const w of words) {
    if (w instanceof RegExp) for (const m of line.matchAll(new RegExp(w.source, `g${w.flags.replace('g', '')}`))) spots.push([m.index, m.index + m[0].length]);
    else for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) spots.push([i, i + w.length]);
  }
  return spots;
}

/**
 * items: 넣을 말 [{ index, at, who, text, kind, marked, mine }] (index 는 원래 차례, 사이가 뜨면 '넣지 않음' 표시)
 * head: { title, lines: [글] }, style: 'table' | 'bubble', measure(글, 크기, 굵게) → 너비
 */
export function layout(items, { head, style = 'table', size = SIZES.normal, words = [], measure }) {
  const pages = [];
  let ops;
  let y;
  const tall = size * 1.55;
  const small = size * 0.82;
  const text = (t, x, base, s = size, more = {}) => { if (t) ops.push({ op: 'text', text: t, x, y: base, size: s, color: INK, ...more, width: measure(t, s, more.bold) }); };
  const center = (t, base, s, more) => text(t, (PAGE.width - measure(t, s, more?.bold)) / 2, base, s, more);
  const box = (x, top, w, h, fill, more = {}) => ops.push({ op: 'box', x, y: top, w, h, fill, r: 0, ...more });
  const rule = (at) => box(EDGE, at, ROOM, 0.6, LINE);

  const COLS = style === 'table' ? columns(items, measure, small) : null;
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = TOP;
    if (COLS && pages.length > 1) heading();
  };
  const heading = () => {
    box(EDGE, y, ROOM, tall + 6, '#e9ecf2');
    for (const [name, x] of [['번호', COLS.no], ['시각', COLS.time], ['이름', COLS.who], ['내용', COLS.said]]) text(name, x, y + tall * 0.72 + 3, small, { bold: true });
    y += tall + 6;
  };
  const need = (h) => { if (y + h > BOTTOM) newPage(); };

  newPage();
  for (const line of wrap(head.title, ROOM, (t) => measure(t, 19, true))) { text(line, EDGE, y + 18, 19, { bold: true }); y += 27; }
  y += 2;
  for (const line of head.lines.flatMap((t) => wrap(t, ROOM, (s) => measure(s, 9.5)))) { text(line, EDGE, y + 11, 9.5, { color: SOFT }); y += 15; }
  y += 8;
  if (!COLS) { rule(y); y += 6; }

  /** 글 줄들을 쪽에 맞춰 토막 내어 놓음. draw(줄들, 위, 처음인지, 끝인지) */
  const pour = (lines, pad, draw) => {
    let at = 0;
    while (at < lines.length) {
      const fits = Math.floor((BOTTOM - y - pad * 2) / tall);
      const left = lines.length - at;
      if (fits < Math.min(left, 2)) { newPage(); continue; }
      const part = lines.slice(at, at + fits);
      draw(part, y, at === 0, at + part.length === lines.length);
      at += part.length;
      y += part.length * tall + pad * 2;
      if (at < lines.length) newPage();
    }
  };
  const said = (line, x, base, color) => {
    for (const [a, b] of found(line, words)) box(x + measure(line.slice(0, a), size), base - size * 0.95, measure(line.slice(a, b), size), size * 1.25, HIT);
    text(line.trimEnd(), x, base, size, { color });
  };

  let day = '';
  let before = null;
  if (COLS) heading();
  for (const m of items) {
    const skipped = before ? m.index - before.index - 1 : 0;
    if (skipped > 0) {
      need(tall + 4);
      center(`(이 사이 대화 ${skipped.toLocaleString('ko-KR')}개는 넣지 않음)`, y + tall * 0.75 + 2, small, { color: SOFT });
      y += tall + 4;
      if (COLS) rule(y);
    }
    const newDay = isoDay(m.at) !== day;
    if (newDay) {
      day = isoDay(m.at);
      need(tall * 3 + 10); // 날짜만 쪽 끝에 남지 않게
      y += COLS ? 0 : 8;
      if (COLS) { box(EDGE, y, ROOM, tall + 4, '#f5f6f9'); text(dayText(m.at), COLS.no, y + tall * 0.72 + 2, small, { bold: true }); y += tall + 4; rule(y); } else { center(dayText(m.at), y + tall * 0.75, small, { color: SOFT, bold: true }); y += tall + 6; }
    }
    if (COLS) row(m); else bubble(m, newDay || skipped > 0 ? null : before);
    before = m;
  }

  function row(m) {
    const notice = m.kind === 'notice';
    const color = m.kind === 'text' ? INK : SOFT;
    const lines = wrap(shown(m), COLS.end - COLS.said, (t) => measure(t, size));
    const name = wrap(m.who ?? '', COLS.said - COLS.who - 8, (t) => measure(t, small));
    while (lines.length < name.length) lines.push('');
    pour(lines, 4, (part, top, first) => {
      if (m.marked) box(EDGE, top, ROOM, part.length * tall + 8, MARK);
      part.forEach((line, i) => said(line, COLS.said, top + 4 + tall * (i + 0.72), color));
      if (first) {
        text(String(m.index + 1), COLS.no, top + 4 + tall * 0.72, small, { color: SOFT });
        text(clock(m.at), COLS.time, top + 4 + tall * 0.72, small, { color: SOFT });
        if (!notice) name.slice(0, part.length).forEach((t, i) => text(t.trimEnd(), COLS.who, top + 4 + tall * (i + 0.72), small, { bold: true }));
      }
      rule(top + part.length * tall + 8);
    });
  }

  function bubble(m, prev) {
    if (m.kind === 'notice') {
      const lines = wrap(m.text, ROOM - 40, (t) => measure(t, small));
      need(lines.length * tall + 6);
      for (const line of lines) { center(line.trimEnd(), y + tall * 0.75, small, { color: SOFT }); y += tall; }
      y += 6;
      return;
    }
    const same = prev && prev.who === m.who && prev.kind !== 'notice' && prev.at === m.at;
    if (!same) {
      y += 4;
      need(tall * 2 + 14);
      if (!m.mine) { text(m.who, EDGE, y + tall * 0.7, small, { color: SOFT, bold: true }); y += tall; }
    }
    const lines = wrap(shown(m), ROOM * 0.66, (t) => measure(t, size));
    const wide = Math.max(...lines.map((t) => measure(t.trimEnd(), size)), 4) + 18;
    const x = m.mine ? EDGE + ROOM - wide : EDGE;
    pour(lines, 5, (part, top, first, end) => {
      box(x, top, wide, part.length * tall + 7, m.mine ? '#ffe95c' : '#eef0f4', { r: 7, ...(m.marked && { stroke: RED }) });
      part.forEach((line, i) => said(line, x + 9, top + 3.5 + tall * (i + 0.72), m.kind === 'text' ? INK : SOFT));
      const t = clock(m.at);
      if (end) text(t, m.mine ? x - measure(t, small * 0.95) - 5 : x + wide + 5, top + part.length * tall + 3, small * 0.95, { color: SOFT });
    });
  }

  pages.forEach((page, i) => {
    ops = page;
    center(`${i + 1} / ${pages.length}`, PAGE.height - 26, 9, { color: SOFT });
  });
  return pages;
}

const shown = (m) => (m.kind === 'media' ? `[${m.text.replace(/^<|>$/g, '')}]` : m.text);

/** 표의 칸 자리: 번호와 이름의 실제 길이에 맞춤 */
function columns(items, measure, small) {
  const widest = (list, least, most) => Math.min(most, Math.max(least, list.reduce((n, t) => Math.max(n, measure(t, small, true)), 0))) + 10;
  const no = EDGE + 6;
  const time = no + widest([String((items.at(-1)?.index ?? 0) + 1), '번호'], 0, 60);
  const who = time + widest(['오전 12:00'], 0, 80);
  const said = who + widest([...new Set(items.map((m) => m.who ?? ''))], measure('이름', small, true), 92);
  return { no, time, who, said, end: EDGE + ROOM - 6 };
}
