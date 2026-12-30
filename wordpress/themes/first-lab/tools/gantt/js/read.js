// 적은 글·표 → 일정들. '시장조사 1/4~1/15 김민수', '설계 2주', '1월~3월', 표, 칸을 칠한 월별 표까지. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { addMonths, dayNo, endAfter, mondayOf, monthEnd, partsOf } from './dates.js';

const TO = '\\s*(?:~|∼|〜|～|–|—|―|→|->|-|부터)\\s*';
const WEEK_NAMES = { 첫째: 1, 둘째: 2, 셋째: 3, 넷째: 4, 다섯째: 5 };
const DAY_NAME = '(?:\\s*[(（][월화수목금토일][)）])?';
/** 날짜 하나를 적는 여러 방법. 앞의 것부터 맞춰 봄. weak: 숫자만으로는 날짜인지 모르는 것 (범위일 때만 인정) */
const FORMS = [
  [`'?(20\\d\\d|\\d\\d)\\s*(?:[.\\-/]|년)\\s*(\\d{1,2})\\s*(?:[.\\-/]|월)\\s*(\\d{1,2})(?!\\d)\\s*(?:일|\\.(?!\\d))?${DAY_NAME}`, ([y, m, d]) => ({ y, m, d })],
  ['(20\\d\\d)(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])(?!\\d)', ([y, m, d]) => ({ y, m, d })],
  ["(?:'?(20\\d\\d|\\d\\d)\\s*년\\s*)?(\\d{1,2})\\s*월\\s*(?:제\\s*)?([1-5]|첫째|둘째|셋째|넷째|다섯째)\\s*주차?", ([y, m, w]) => ({ y, m, w: WEEK_NAMES[w] ?? w })],
  ["(?:'?(20\\d\\d|\\d\\d)\\s*년\\s*)?(\\d{1,2})\\s*월\\s*(초순?|중순?|하순|말)", ([y, m, part]) => ({ y, m, part: part[0] })],
  [`(\\d{1,2})\\s*월\\s*(\\d{1,2})(?!\\d)(?!\\s*주)\\s*일?${DAY_NAME}`, ([m, d]) => ({ m, d })],
  [`(\\d{1,2})\\/(\\d{1,2})(?![\\d/])${DAY_NAME}`, ([m, d]) => ({ m, d })],
  ["'?(20\\d\\d|\\d\\d)\\s*년\\s*(\\d{1,2})\\s*월", ([y, m]) => ({ y, m })],
  ['(20\\d\\d)\\s*[.\\-/]\\s*(\\d{1,2})(?!\\d)(?:\\s*월|\\.(?!\\d))?', ([y, m]) => ({ y, m })],
  ["(?:'?(20\\d\\d|\\d\\d)\\s*년\\s*)?([1-4])\\s*(?:\\/\\s*4\\s*)?분기", ([y, q]) => ({ y, q })],
  ['(\\d{1,2})\\s*월(?!\\s*\\d)', ([m]) => ({ m })],
  ['(\\d{1,2})\\s*개월\\s*차', ([rm]) => ({ rm })],
  ['(\\d{1,2})\\s*주\\s*차', ([rw]) => ({ rw })],
  ['[Mm]\\s*\\+\\s*(\\d{1,2})', ([rm]) => ({ rm })],
  [`(\\d{1,2})[.\\-](\\d{1,2})(?!\\d)(?:\\.(?!\\d))?${DAY_NAME}`, ([m, d]) => ({ m, d, weak: true })],
].map(([form, read]) => ({ test: new RegExp(form, 'y'), read }));
/** 끝나는 쪽에서 앞의 것을 물려받아 숫자만 적은 것 */
const REST = [
  ['([1-5])\\s*주차?', (from, w) => (from.w ? { ...from, w } : null)],
  ['(\\d{1,2})\\s*일?(?!\\s*(?:주|개월|월|%|\\d|[./]))', (from, n) => (from.d ? { ...from, d: n } : null)],
].map(([form, read]) => ({ test: new RegExp(form, 'y'), read }));
/** 앞에는 숫자만 적고 뒤에 단위를 한 번 적은 것: 1~3월, 1~2분기, 1월 2~4주, 1~3주차, 1~3개월차 */
const PAIRS = [
  [`(\\d{1,2})${TO}(\\d{1,2})\\s*월(?!\\s*\\d)`, (a, b) => [{ m: a }, { m: b }]],
  [`([1-4])${TO}([1-4])\\s*(?:\\/\\s*4\\s*)?분기`, (a, b) => [{ q: a }, { q: b }]],
  [`(\\d{1,2})${TO}(\\d{1,2})\\s*개월\\s*차?`, (a, b) => [{ rm: a }, { rm: b }]],
  [`(\\d{1,2})${TO}(\\d{1,2})\\s*주\\s*차`, (a, b) => [{ rw: a }, { rw: b }]],
].map(([form, read]) => ({ test: new RegExp(form, 'y'), read }));
const WEEKS = new RegExp(`(\\d{1,2})\\s*월\\s*([1-5])${TO}([1-5])\\s*주차?`, 'y');
const LONG = /(\d{1,3})\s*(일(?:간|동안)?|주(?:일|간|동안)?|개월(?:간|동안)?|달(?:간|동안)?)(?![가-힣\d])/g;

const at = (test, text, from) => { test.lastIndex = from; return test.exec(text); };
const numbers = (list) => list.map((one) => (/^\d+$/.test(one ?? '') ? Number(one) : one));
const isReal = ({ m = 1, d = 1, w = 1 }) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && w >= 1;
function oneAt(text, from) {
  for (const { test, read } of FORMS) {
    const found = at(test, text, from);
    if (!found) continue;
    const spot = read(numbers(found.slice(1)));
    if (isReal(spot)) return { spot, to: from + found[0].length };
  }
  return null;
}

/** 글에서 언제인지 찾음 → { from, to: 글에서의 자리, a, b: 적힌 시작과 끝 } */
function findSpan(text) {
  for (let from = 0; from < text.length; from += 1) {
    if (!/[\d'Mm]/.test(text[from]) || (from && /[\d.A-Za-z]/.test(text[from - 1]) && /[\dMm]/.test(text[from]))) continue;
    const weeks = at(WEEKS, text, from);
    if (weeks) { const [, m, a, b] = numbers(weeks); if (isReal({ m })) return { from, to: from + weeks[0].length, a: { m, w: a }, b: { m, w: b } }; }
    for (const { test, read } of PAIRS) {
      const found = at(test, text, from);
      if (!found) continue;
      const [a, b] = read(...numbers(found.slice(1)));
      if (isReal(a) && isReal(b)) return { from, to: from + found[0].length, a, b };
    }
    const first = oneAt(text, from);
    if (!first) continue;
    const mark = at(new RegExp(TO, 'y'), text, first.to);
    if (mark) {
      const next = first.to + mark[0].length;
      const tail = (to) => to + (/^\s*까지/.exec(text.slice(to))?.[0].length ?? 0);
      const second = oneAt(text, next);
      if (second) return { from, to: tail(second.to), a: first.spot, b: { ...(second.spot.y || !first.spot.y ? {} : { after: first.spot }), ...second.spot } };
      for (const { test, read } of REST) {
        const found = at(test, text, next);
        const b = found && read(first.spot, Number(found[1]));
        if (b && isReal(b)) return { from, to: tail(next + found[0].length), a: first.spot, b };
      }
      if (!first.spot.weak && !text.slice(next).trim()) return { from, to: text.length, a: first.spot, b: null }; // '1/4~' 끝을 안 정함
    }
    if (!first.spot.weak) return { from, to: first.to + (/^\s*(?:부터|까지)/.exec(text.slice(first.to))?.[0].length ?? 0), a: first.spot, b: null };
  }
  return null;
}
/** 며칠 동안인지 → { from, to, n, unit: 'd'|'w'|'m' } */
function findLong(text) {
  LONG.lastIndex = 0;
  const found = LONG.exec(text);
  if (!found || !Number(found[1])) return null;
  return { from: found.index, to: found.index + found[0].length, n: Number(found[1]), unit: { 일: 'd', 주: 'w' }[found[2][0]] ?? 'm' };
}

/** 그달 n째 주의 월요일 (목요일이 든 달로 셈) */
function weekOf(y, m, w) {
  const first = dayNo(y, m, 1);
  return mondayOf(first + ((4 - partsOf(first).week + 7) % 7)) + (w - 1) * 7;
}
const monthOf = (day) => day - partsOf(day).d + 1;
/** 날짜를 안 적은 '1개월차·1주차' 의 시작: 다가오는 1일·월요일 */
const baseFor = (spot, today) => (spot.rm ? (partsOf(today).d === 1 ? today : addMonths(monthOf(today), 1)) : mondayOf(today + 6));
/** 적힌 날짜를 진짜 날로. near: 이 언저리의 해로, first: 이미 읽은 것 가운데 가장 이른 날 (해를 안 적었으면 그 달보다 앞으로 안 감), base: 사업을 시작하는 날 → [첫날, 끝날] */
function daysOf(spot, { near, base, first = null }) {
  if (spot.rm) return [addMonths(base, spot.rm - 1), addMonths(base, spot.rm) - 1];
  if (spot.rw) { const monday = mondayOf(base) + (spot.rw - 1) * 7; return [monday, monday + 4]; }
  const inYear = (y) => {
    if (spot.q) return [dayNo(y, spot.q * 3 - 2, 1), monthEnd(y, spot.q * 3)];
    if (spot.w) { const monday = weekOf(y, spot.m, spot.w); return [monday, monday + 4]; }
    if (spot.part) return { 초: [dayNo(y, spot.m, 1), dayNo(y, spot.m, 10)], 중: [dayNo(y, spot.m, 11), dayNo(y, spot.m, 20)] }[spot.part] ?? [dayNo(y, spot.m, 21), monthEnd(y, spot.m)];
    if (spot.d) { const day = Math.min(dayNo(y, spot.m, spot.d), monthEnd(y, spot.m)); return [day, day]; }
    return [dayNo(y, spot.m, 1), monthEnd(y, spot.m)];
  };
  if (spot.y) return inYear(spot.y < 100 ? 2000 + spot.y : spot.y);
  const { y } = partsOf(near);
  const all = [y - 1, y, y + 1, y + 2].map(inYear);
  if (first !== null) return all.find(([day]) => day >= monthOf(first));
  return all.sort((p, q) => Math.abs(p[0] - near) - Math.abs(q[0] - near))[0];
}

/** 일정 하나의 언제: { start, end } 또는 이어서 할 길이 { long }. where: { near, base, isWork } */
function whenOf(span, long, where) {
  if (!span) return long ? { long } : null;
  const [start, first] = daysOf(span.a, where);
  if (!span.b) return { start, end: long ? endOf(start, long, where.isWork) : first };
  let [, end] = daysOf(span.b, { ...where, first: start });
  return end < start ? { start: end, end: start } : { start, end };
}
export const endOf = (start, { n, unit }, isWork) => (unit === 'm' ? addMonths(start, n) - 1 : unit === 'w' ? start + n * 7 - (isWork && partsOf(start).week === 1 ? 3 : 1) : endAfter(start, n, isWork));

const PERCENT = /(?:^|[\s(])(\d{1,3})\s*%\)?/;
const clean = (text) => text.replace(/[\s:,·|()\-–~/]+$/, '').replace(/^[\s:,·|)\-–~/]+/, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
/** 한 줄 → { name, who, done, when } */
function readLine(raw, where) {
  let text = raw;
  const percent = PERCENT.exec(text);
  if (percent) text = `${text.slice(0, percent.index)} ${text.slice(percent.index + percent[0].length)}`;
  const span = findSpan(text);
  let [before, after] = span ? [text.slice(0, span.from), text.slice(span.to)] : [text, ''];
  let long = null;
  for (const side of [after, before]) {
    long = findLong(side);
    if (!long) continue;
    const [left, right] = [side.slice(0, long.from), side.slice(long.to)];
    if (side === after && span) after = `${left} ${right}`; else [before, after] = [left, `${right} ${after}`];
    break;
  }
  let [name, who] = [clean(before), clean(after.replace(/[()]/g, ' '))];
  if (!name) [name, who] = [who, ''];
  const said = /(?:담당자?\s*[:：]?\s*)([^\s,]+.*)$/.exec(name);
  if (!who && said && said.index) { who = clean(said[1]); name = clean(name.slice(0, said.index)); }
  return { name, who: who.replace(/^담당자?\s*[:：]?\s*/, '').slice(0, 40), done: percent ? Math.min(100, Number(percent[1])) : 0, when: whenOf(span, long, where) };
}

const MARK = /^\s*(?:[-*•·▶▷○●□■◦※]\s+|#{1,6}\s+|\d{1,2}[)]\s+)/;
const bare = (line) => line.replace(/\*\*/g, '').replace(MARK, '').trim();
const HEAD = /^\s*(?:\[(.+)\]|#{1,6}\s+(.+?)|(.+?)[:：])\s*$/;

/** 글 → [{ kind: 'head'|'job', name, who, done, start, end, long }]. today: 오늘, isWork: 쉬는 날을 빼고 셈 */
export function readText(raw, { today, base = null, isWork = true, near = null }) {
  const lines = raw.normalize('NFC').replace(/\u00a0/g, ' ').split(/\r\n|\r|\n/).filter((line) => line.trim());
  const isTable = (line) => /\t/.test(line) || (line.match(/\|/g) ?? []).length >= 2;
  if (lines.filter(isTable).length >= Math.max(1, lines.length / 2) && !lines.some((line) => /^\s*\[.+\]\s*$/.test(line))) {
    const grid = lines.map((line) => (/\t/.test(line) ? line.split('\t') : line.trim().replace(/^\||\|$/g, '').split('|')).map((cell) => cell.replace(/\*\*/g, '').trim()));
    const found = readGrid(grid, { today, base, isWork });
    if (found) return found;
  }
  const year = yearBy(lines, { today, near, base });
  const read = lines.map((line) => { const one = readLine(bare(line).replaceAll('|', ' '), { ...year, isWork }); year.seen(one.when); return { ...one, line }; });
  const isDated = read.some(({ when }) => when);
  return read.map(({ line, name, who, done, when }, i) => {
    const said = HEAD.exec(line);
    const isHead = !when && (said || (isDated && read[i + 1]?.when));
    if (isHead) return { kind: 'head', name: bare(said?.slice(1).find(Boolean) ?? line) };
    return { kind: 'job', name: name || '이름 없는 일정', who, done, ...(when ?? { long: { n: 1, unit: 'w' } }) };
  });
}
/** 해를 안 적은 날짜를 어느 해로 볼지. 읽어 가며 가장 이른 날을 기억함 */
function yearBy(lines, { today, near = null, base = null }) {
  let start = base;
  for (const line of base === null ? lines : []) { const span = findSpan(line); if (span) { start = span.a.rm || span.a.rw ? baseFor(span.a, today) : daysOf(span.a, { near: today })[0]; break; } }
  return { near: near ?? today, first: near, base: start ?? today, seen(when) { if (when?.start !== undefined) this.first = Math.min(this.first ?? Infinity, when.start); } };
}

/* ---------- 표 ---------- */
const COLS = [
  ['group', /^(?:단계|구분|대분류|분류|공종|부문|단위과제)$/], ['name', /작업|업무|내용|항목|일정명|할일|과업|활동|세부|공정|추진|과제|^일정$|^이름$|task/i],
  ['start', /시작|착수|개시|착공|start/i], ['end', /종료|완료일|끝|마감|준공|end/i], ['span', /기간|일시|날짜|^일정$|언제/], ['days', /일수|소요/],
  ['who', /담당|책임|주관|수행|작업자|who/i], ['done', /진행|진척|공정률|달성|완료율|%/],
];
const flat = (cell) => String(cell ?? '').replace(/\s+/g, ' ').trim();
const MONTH_HEAD = /^(?:'?(20\d\d|\d\d)\s*[년.\-/]\s*)?(\d{1,2})\s*월?$/;
/** 월이 늘어선 제목 줄 → 칸마다 { c, y, m }. 셋은 이어져야 */
function monthHeads(row, { year: said, today }) {
  const out = [];
  row.forEach((cell, c) => { const found = MONTH_HEAD.exec(flat(cell)); if (!found || Number(found[2]) < 1 || Number(found[2]) > 12) return; if (!/월/.test(flat(cell)) && !out.length && Number(found[2]) !== 1) return; out.push({ c, y: found[1] ? Number(found[1]) % 2000 + 2000 : null, m: Number(found[2]) }); });
  const isRun = out.length >= 3 && out.every(({ m }, i) => !i || m === (out[i - 1].m % 12) + 1);
  if (!isRun) return [];
  let year = out[0].y ?? said ?? partsOf(daysOf({ m: out[0].m }, { near: today })[0]).y;
  return out.map((one, i) => { if (one.y) year = one.y; else if (i && one.m === 1) year += 1; return { ...one, y: year }; });
}
/** 표 → 일정들. 못 알아보면 null */
export function readGrid(given, { today, base = null, isWork = true }) {
  const grid = given.map((row) => Array.from(row ?? [], flat)).filter((row) => row.some(Boolean) && !row.every((cell) => /^:?-*:?$/.test(cell)));
  const kindsOf = (row) => row.map((cell) => (cell && cell.length < 20 ? COLS.find(([, test]) => test.test(cell.replace(/\s/g, '')))?.[0] : undefined));
  const thisYear = { today, year: Number(/20\d\d/.exec(grid.slice(0, 4).flat().join(' '))?.[0]) || null };
  let [head, months, cols] = [-1, [], []];
  for (let r = 0; r < Math.min(grid.length, 12) && head < 0; r += 1) {
    const kinds = kindsOf(grid[r]);
    const found = monthHeads(grid[r], thisYear);
    if (new Set(kinds.filter(Boolean)).size >= 2 && !grid[r].some((cell) => findSpan(cell)?.a.d)) [head, cols, months] = [r, kinds, found];
    else if (found.length) { // 월이 아랫줄에 따로 있는 표
      const up = r ? kindsOf(grid[r - 1]) : [];
      [head, months, cols] = [r, found, kinds.some(Boolean) ? kinds : up];
    }
  }
  if (head >= 0 && !months.length && grid[head + 1]) { const under = monthHeads(grid[head + 1], thisYear); if (under.length) { months = under; head += 1; } }
  const body = grid.slice(head + 1);
  if (!body.length) return null;
  const before = months[0]?.c ?? Infinity;
  if (cols.filter(Boolean).length < 1 || (!cols.includes('name') && !cols.includes('group'))) cols = guess(body, before);
  if (!cols) return null;
  for (const months1 of months) cols[months1.c] = undefined;
  if (!cols.includes('name')) { if (cols.includes('group')) cols[cols.indexOf('group')] = 'name'; else return null; }
  if (cols.indexOf('name') !== cols.lastIndexOf('name') && !cols.includes('group')) { cols[cols.indexOf('name')] = 'group'; } // 이름 칸이 둘이면 앞의 것이 묶음
  const cellOf = (row, kind) => { const c = cols.indexOf(kind); return c < 0 ? '' : row[c] ?? ''; };
  const out = [];
  let group = '';
  const year = yearBy(body.map((row) => row.join(' ')), { today, base });
  for (const row of body) {
    const [name, title] = [cellOf(row, 'name'), cellOf(row, 'group')];
    const where = { ...year, isWork };
    const spanAt = (text) => { const span = findSpan(text); return span && whenOf(span, null, where); };
    let when = null;
    const marked = months.filter(({ c }) => row[c] && !/^[-xX0]$/.test(row[c]));
    const [a, b] = [spanAt(cellOf(row, 'start')), spanAt(cellOf(row, 'end'))];
    if (a) { const till = b ? (b.end < a.start ? whenOf(findSpan(cellOf(row, 'end')), null, { ...where, first: a.start })?.end ?? a.end : b.end) : null; when = { start: a.start, end: Math.max(a.start, till ?? a.end) }; } else if (b) when = { start: b.start, end: b.end };
    when ??= whenOf(findSpan(cellOf(row, 'span')), findLong(cellOf(row, 'span')), where);
    const count = findLong(cellOf(row, 'days')) ?? (/^\d{1,3}$/.test(cellOf(row, 'days')) ? { n: Number(cellOf(row, 'days')), unit: 'd' } : null);
    if (count?.n && a && !b) when = { start: a.start, end: endOf(a.start, count, isWork) };
    if (!when && count?.n) when = { long: count };
    if (!when && marked.length) when = { start: dayNo(marked[0].y, marked[0].m, 1), end: monthEnd(marked.at(-1).y, marked.at(-1).m) };
    year.seen(when);
    if (title && title !== group && (name || !when)) { group = title; out.push({ kind: 'head', name: title }); if (!name) continue; }
    if (!name && !title) continue;
    if (/^(?:합계|계|총계)$/.test(name)) continue;
    const share = /^(\d{1,3}(?:\.\d+)?)\s*%?$/.exec(cellOf(row, 'done'));
    const done = share ? Math.round(Math.min(100, share[0].includes('%') || Number(share[1]) > 1 ? Number(share[1]) : Number(share[1]) * 100)) : /완료|끝/.test(cellOf(row, 'done')) ? 100 : 0;
    if (!when && row.filter(Boolean).length === 1) { out.push({ kind: 'head', name: name || title }); continue; }
    out.push({ kind: 'job', name: name || title, who: cellOf(row, 'who').slice(0, 40), done, ...(when ?? { long: { n: 1, unit: 'w' } }) });
  }
  return out.some(({ kind }) => kind === 'job') ? out : null;
}
/** 제목 줄이 없는 표: 칸에 든 것을 보고 짐작 */
function guess(body, before) {
  const wide = Math.max(...body.map((row) => row.length));
  const cols = [];
  for (let c = 0; c < Math.min(wide, before); c += 1) {
    const cells = body.map((row) => row[c] ?? '').filter(Boolean);
    const share = (test) => cells.length && cells.filter(test).length / cells.length > 0.6;
    const spans = (cell) => { const span = findSpan(cell); return span && span.from === 0 ? span : null; };
    if (share((cell) => spans(cell)?.b)) cols[c] = 'span';
    else if (share((cell) => spans(cell))) cols[c] = cols.includes('start') ? 'end' : 'start';
    else if (share((cell) => findLong(cell)?.from === 0)) cols[c] = 'days';
    else if (share((cell) => /^\d{1,3}\s*%$/.test(cell))) cols[c] = 'done';
    else if (share((cell) => !/^[\d.,]+$/.test(cell))) cols[c] = cols.includes('name') ? (cols.some((kind) => ['start', 'span', 'days'].includes(kind)) || cols.includes('who') ? 'who' : 'text') : 'name';
  }
  const text = cols.indexOf('text');
  if (text >= 0) { // 날짜 앞에 글 칸이 둘: 앞이 드문드문하면 묶음, 아니면 담당
    const blanks = body.filter((row) => !row[cols.indexOf('name')]).length;
    const repeats = new Set(body.map((row) => row[cols.indexOf('name')]).filter(Boolean)).size < body.length - blanks;
    if (blanks || repeats) { cols[cols.indexOf('name')] = 'group'; cols[text] = 'name'; } else cols[text] = cols.includes('who') ? undefined : 'who';
  }
  return cols.includes('name') && (cols.length > 1 || before < Infinity) ? cols : null;
}
