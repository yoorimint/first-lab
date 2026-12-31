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
  ["(?:'?(20\\d\\d|\\d\\d)\\s*년\\s*)?([상하])반기", ([y, h]) => ({ y, h })],
  ['(\\d{1,2})\\s*월(?!\\s*\\d)', ([m]) => ({ m })],
  ['[Dd]\\s*([-+])\\s*(\\d{1,3})(?!\\d)', ([sign, n]) => ({ dday: sign === '-' ? -n : n })],
  ['(?:[Dd]-?[Dd][Aa][Yy]|디데이)', () => ({ dday: 0 })],
  ['(\\d{1,2})\\s*개월\\s*차', ([rm]) => ({ rm })],
  ['(\\d{1,2})\\s*주\\s*차', ([rw]) => ({ rw })],
  ['[Mm]\\s*\\+\\s*(\\d{1,2})', ([rm]) => ({ rm })],
  ['[Ww](?:eek\\s*)?(\\d{1,2})(?![\\dA-Za-z])', ([rw]) => ({ rw })],
  ['[Dd](?:ay\\s*)?(\\d{1,3})(?![\\dA-Za-z])', ([rd]) => ({ rd })],
  ['(\\d{1,3})\\s*일\\s*차', ([rd]) => ({ rd })],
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
  [`[Ww]eek\\s*(\\d{1,2})${TO}(\\d{1,2})(?!\\d)`, (a, b) => [{ rw: a }, { rw: b }]],
  [`[Dd]ay\\s*(\\d{1,3})${TO}(\\d{1,3})(?!\\d)`, (a, b) => [{ rd: a }, { rd: b }]],
  [`(\\d{1,3})${TO}(\\d{1,3})\\s*일\\s*차`, (a, b) => [{ rd: a }, { rd: b }]],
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
export function findSpan(text) {
  for (let from = 0; from < text.length; from += 1) {
    if (!/[\d'MmWwDd상하디]/.test(text[from]) || (from && /[\d.A-Za-z]/.test(text[from - 1]) && text[from] !== "'")) continue;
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
/** 달력에 없는 날(13월 40일, 2/30)이 적혔으면 그 글자, 없으면 '' */
export function wrongDay(text) {
  const isReal = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= partsOf(monthEnd(2028, m)).d; // 2028: 윤년이라 2월 29일까지
  for (const [said, m, d] of text.matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)) if (!isReal(Number(m), Number(d))) return said;
  for (const [, , said, m, d] of text.matchAll(/(^|[^\d/.-])((\d{1,2})\/([0-3]?\d))(?![\d/%])/g)) if (m <= 12 && !isReal(Number(m), Number(d))) return said;
  return '';
}
/** 같은 달인데 끝이 시작보다 빠르게 적힌 글(1/10~1/3)인지 */
export const isBackward = (text) => { const [, m1, d1, m2, d2] = /(\d{1,2})\/(\d{1,2})\s*[~-]\s*(\d{1,2})\/(\d{1,2})/.exec(text)?.map(Number) ?? []; return m1 !== undefined && m1 === m2 && d2 < d1; };
/** 며칠 동안인지 → { from, to, n, unit: 'd'|'w'|'m' } */
export function findLong(text) {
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
function daysOf(spot, { near, base, first = null, dday = near }) {
  if (spot.dday !== undefined) return [dday + spot.dday, dday + spot.dday];
  if (spot.rm) return [addMonths(base, spot.rm - 1), addMonths(base, spot.rm) - 1];
  if (spot.rd) return [base + spot.rd - 1, base + spot.rd - 1];
  if (spot.rw) { const monday = mondayOf(base) + (spot.rw - 1) * 7; return [monday, monday + 4]; }
  const inYear = (y) => {
    if (spot.h) return spot.h === '상' ? [dayNo(y, 1, 1), monthEnd(y, 6)] : [dayNo(y, 7, 1), monthEnd(y, 12)];
    if (spot.q) return [dayNo(y, spot.q * 3 - 2, 1), monthEnd(y, spot.q * 3)];
    if (spot.w) { const monday = weekOf(y, spot.m, spot.w); return [monday, monday + 4]; }
    if (spot.part) return { 초: [dayNo(y, spot.m, 1), dayNo(y, spot.m, 10)], 중: [dayNo(y, spot.m, 11), dayNo(y, spot.m, 20)] }[spot.part] ?? [dayNo(y, spot.m, 21), monthEnd(y, spot.m)];
    if (spot.d) { const day = Math.min(dayNo(y, spot.m, spot.d), monthEnd(y, spot.m)); return [day, day]; }
    return [dayNo(y, spot.m, 1), monthEnd(y, spot.m)];
  };
  if (spot.y) return inYear(spot.y < 100 ? 2000 + spot.y : spot.y);
  if (first !== null) { const { y } = partsOf(first); return [y, y + 1].map(inYear).find(([day]) => day >= monthOf(first)) ?? inYear(y + 1); }
  const { y } = partsOf(near);
  const all = [y - 1, y, y + 1, y + 2].map(inYear);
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
export const endOf = (start, { n, unit }, isWork) => (unit === 'm' ? addMonths(start, n) - 1 : unit === 'w' ? start + n * 7 - (isWork && partsOf(start).week === 1 ? (isWork === 'six' ? 2 : 3) : 1) : endAfter(start, n, isWork));

const PERCENT = /(?:^|[\s(])(\d{1,3})\s*%\)?/;
const clean = (text) => text.replace(/[\s:,·|(\-–~/]+$/, '').replace(/^([^()]*)\)$/, '$1').replace(/^[\s:,·|)\-–~/]+/, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
/** 한 줄 → { name, who, done, when } */
function readLine(raw, where) {
  let text = raw;
  const percent = PERCENT.exec(text);
  if (percent) text = `${text.slice(0, percent.index)} ${text.slice(percent.index + percent[0].length)}`;
  let span = findSpan(text);
  if (span && span.a.m === undefined && !span.a.y && !span.a.q && !span.a.h) { // '1주차 (1/4~1/8)': 진짜 날짜가 따로 있으면 그것으로
    const [front, back] = [text.slice(0, span.to), text.slice(span.to)];
    const real = findSpan(back);
    if (real?.a.m) { if (span.a.dday !== undefined) { text = `${front.slice(0, span.from)}${back}`; span = findSpan(text); } else span = { ...real, from: real.from + span.to, to: real.to + span.to }; }
  }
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
  const year = yearBy(lines, { today, near, base });
  const read = lines.map((line) => { const one = readLine(bare(line), { ...year, isWork }); year.seen(one.when); return { ...one, line, deep: deepOf(line) }; });
  const isDated = read.some(({ when }) => when);
  const out = [];
  let parent = null; // 아래에 딸린 줄이 있는 줄. 날짜를 안 적은 줄은 이 기간을 물려받음
  read.forEach(({ line, name, who, done, when, deep }, i) => {
    const detail = i && deep >= read[i - 1].deep ? DETAIL.exec(bare(line)) : null;
    if (detail) { tellMore(out.at(-1), detail, { who: name || who, when }); return; }
    if (parent && deep <= parent.deep) parent = null;
    const said = HEAD.exec(line);
    const kid = read[i + 1];
    const isParent = kid && kid.deep > deep && read.slice(i + 1).find((one) => one.deep <= deep || !DETAIL.test(bare(one.line)))?.deep > deep;
    if (isParent || (!when && (said || (isDated && !parent && kid?.when)))) {
      if (isParent) parent = { deep, when };
      out.push({ kind: 'head', name: (when ? name : bare(said?.slice(1).find(Boolean) ?? line).replace(/\s*[:：]$/, '')) || bare(line) });
      return;
    }
    let own = when;
    if (parent?.when?.start !== undefined && !own) own = parent.when;
    else if (parent?.when?.start !== undefined && own.long && out.at(-1).kind === 'head') own = { start: parent.when.start, end: endOf(parent.when.start, own.long, isWork) };
    out.push({ kind: 'job', name: name || '이름 없는 일정', who, done, ...(own ?? { long: { n: 1, unit: 'w' } }) });
  });
  return out;
}
/** 줄이 얼마나 안으로 들어갔는지: 앞 빈칸 + 줄머리표 */
const deepOf = (line) => { const [, space, mark = ''] = /^(\s*)([-*•·○◦▷]\s+)?/.exec(line); return space.replace(/\t/g, '    ').length * 2 + (mark ? 1 : 0) - (/^\s*#/.test(line) ? 9 - /#+/.exec(line)[0].length : 0); };
/** 새 일정이 아니라 위의 줄을 설명하는 줄: '기간: 1/4~1/8', '담당: 김민수', '산출물: …' */
const DETAIL = /^(기간|일정|일시|날짜|담당자?|책임자?|산출물|결과물|비고|목표|목적|설명|주요\s?내용|예산|장소|상태)\s*[:：]/;
function tellMore(job, [, key], { who, when }) {
  if (!job) return;
  if (/^(?:기간|일정|일시|날짜)/.test(key) && when) { delete job.long; delete job.start; delete job.end; Object.assign(job, when, { kind: 'job', who: job.who ?? '', done: job.done ?? 0 }); }
  if (/^(?:담당|책임)/.test(key) && job.kind === 'job') job.who = who.replace(/^[^:：]*[:：]\s*/, '').slice(0, 40);
}
/** 해를 안 적은 날짜를 어느 해로 볼지. 읽어 가며 가장 이른 날을 기억함 */
function yearBy(lines, { today, near = null, base = null }) {
  let start = base;
  for (const line of base === null ? lines : []) { const span = findSpan(line); if (span) { start = span.a.rm || span.a.rw || span.a.rd ? baseFor(span.a, today) : daysOf(span.a, { near: today })[0]; break; } }
  return { dday: ddayOf(lines, today), near: near ?? today, first: near, base: start ?? today, seen(when) { if (when?.start !== undefined) this.first = Math.min(this.first ?? Infinity, when.start); } };
}

/** 'D-30' 이 있는 글의 D-day: 'D-day 3/20' 처럼 적힌 날, 없으면 가장 먼 것이 오늘이 되게 */
function ddayOf(lines, today) {
  let far = 0;
  for (const line of lines) {
    if (/D-?day|디데이|D-0(?!\d)/i.test(line)) { const span = findSpan(line.replace(/D-?day|디데이|D-0(?!\d)/gi, ' ')); if (span?.a.m) return daysOf(span.a, { near: today })[0]; }
    for (const [, n] of line.matchAll(/(?:^|[^A-Za-z])D\s*-\s*(\d{1,3})/gi)) far = Math.max(far, Number(n));
  }
  return today + far;
}

/* ---------- 표 ---------- */
const COLS = [
  ['group', /^(?:단계|구분|대분류|분류|공종|부문|단위과제)$/], ['name', /작업|업무|내용|항목|일정명|할일|과업|활동|세부|공정|추진|과제|^일정$|^이름$|task/i],
  ['start', /시작|착수|개시|착공|start/i], ['end', /종료|완료일|^완료(?:예정)?$|끝|마감|준공|end/i], ['span', /기간|일시|날짜|^일정$|언제/], ['days', /일수|소요/],
  ['who', /담당|책임|주관|수행|작업자|who/i], ['done', /진행률|진행율|진행도|진척|공정률|달성|완료율|%/], ['state', /상태|진행|현황/],
];
const flat = (cell) => String(cell ?? '').replace(/\s+/g, ' ').trim();
/** 시간이 늘어선 제목 줄을 알아보는 법: [무엇, 모양, 몇 다음에 1로 돌아오는지] */
const TIMES = [['m', /^(?:'?(20\d\d|\d\d)\s*[년.\-/]\s*)?(\d{1,2})\s*월?$/, 12], ['q', /^(?:'?(20\d\d|\d\d)\s*[년.\-/]?\s*)?([1-4])\s*(?:\/\s*4\s*)?(?:분기|Q)$/i, 4], ['q', /^()Q([1-4])$/i, 4], ['rw', /^()(?:W|Week\s*)?(\d{1,2})\s*(?:주차?|W)?$/i, 0], ['rm', /^()M(\d{1,2})$/i, 0], ['rm', /^()(\d{1,2})\s*개월\s*차?$/, 0], ['rd', /^()(?:D|Day\s*)?(\d{1,2})\s*(?:일차?)?$/i, 0]];
/** 월·분기·주차가 늘어선 제목 줄 → 칸마다 { c, from, to } (날 번호). 셋은 이어져야. under: 그 아랫줄 ('1월' 밑의 1·2·3·4주) */
function timeHeads(row, under, { year: said, today, base }) {
  for (const [kind, form, turn] of TIMES) {
    const out = [];
    row.forEach((cell, c) => { const found = form.exec(flat(cell)); if (found && Number(found[2])) out.push({ c, y: found[1] ? Number(found[1]) % 2000 + 2000 : null, n: Number(found[2]), isSaid: /\D/.test(flat(cell)) }); });
    const weeks = under ? under.map((cell) => Number(/^(?:W)?([1-6])\s*(?:주차?)?$/i.exec(flat(cell))?.[1]) || 0) : [];
    const isSplit = kind === 'm' && out.length && weeks.filter(Boolean).length >= 3 && weeks[out[0].c] === 1; // 달마다 주로 나뉜 표
    const isRun = out.length >= (isSplit ? 1 : 3) && out.every(({ n }, i) => !i || n === (turn ? out[i - 1].n % turn : out[i - 1].n) + 1) && (out[0].n === 1 || out.every((one) => one.isSaid));
    if (!isRun) continue;
    if (!turn) { const start = base ?? baseFor({ [kind]: 1 }, today); return out.map(({ c, n }) => { const [from, to] = daysOf({ [kind]: n }, { base: start }); return { c, from, to }; }); }
    let year = out[0].y ?? said ?? partsOf(daysOf({ [kind]: out[0].n }, { near: today })[0]).y;
    const all = out.map(({ c, y, n }, i) => { if (y) year = y; else if (i && n === 1) year += 1; return { c, y: year, n }; });
    if (!isSplit) return all.map(({ c, y, n }) => { const [from, to] = daysOf({ [kind]: n, y }, {}); return { c, from, to }; });
    return weeks.flatMap((w, c) => { const own = all.findLast((one) => one.c <= c); if (!w || !own) return []; const [from, to] = daysOf({ m: own.n, y: own.y, w }, {}); return [{ c, from, to, isSplit: true }]; });
  }
  return [];
}
/** 표 → 일정들. 못 알아보면 null */
export function readGrid(given, { today, base = null, isWork = true }) {
  const grid = given.map((row) => Array.from(row ?? [], flat)).filter((row) => row.some(Boolean) && !row.every((cell) => /^:?-*:?$/.test(cell)));
  const kindsOf = (row) => row.map((cell) => (cell && cell.length < 20 ? COLS.find(([, test]) => test.test(cell.replace(/\s/g, '')))?.[0] : undefined));
  const thisYear = { today, base, year: Number(/20\d\d/.exec(grid.slice(0, 4).flat().join(' '))?.[0]) || null };
  let [head, months, cols] = [-1, [], []];
  for (let r = 0; r < Math.min(grid.length, 12) && head < 0; r += 1) {
    const kinds = kindsOf(grid[r]);
    const found = timeHeads(grid[r], grid[r + 1], thisYear);
    if (new Set(kinds.filter(Boolean)).size >= 2 && !grid[r].some((cell) => findSpan(cell)?.a.d)) [head, cols, months] = [r, kinds, found];
    else if (found.length) { // 월이 아랫줄에 따로 있는 표
      const up = r ? kindsOf(grid[r - 1]) : [];
      [head, months, cols] = [r, found, kinds.some(Boolean) ? kinds : up];
    }
  }
  if (head >= 0 && !months.length && grid[head + 1]) { const under = timeHeads(grid[head + 1], grid[head + 2], thisYear); if (under.length) { months = under; head += 1; } }
  if (months[0]?.isSplit) head += 1;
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
  /** '1' 밑에 '1.1'이 있는 번호 표에서 위쪽 줄 */
  const codeOf = (row) => /^(\d+(?:\.\d+)*)\.?(?=\s|$)/.exec(row?.find((cell, c) => cell && c <= cols.indexOf('name')) ?? '')?.[1];
  const isUpper = (i) => { const [code, below] = [codeOf(body[i]), codeOf(body[i + 1])]; return Boolean(code && below?.startsWith(`${code}.`)); };
  for (const [i, row] of body.entries()) {
    if (isUpper(i)) { out.push({ kind: 'head', name: cellOf(row, 'name') || cellOf(row, 'group') }); continue; }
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
    if (!when && marked.length) when = { start: marked[0].from, end: marked.at(-1).to };
    year.seen(when);
    if (title && title !== group && (name || !when)) { group = title; out.push({ kind: 'head', name: title }); if (!name) continue; }
    if (!name && !title) continue;
    if (/^(?:합계|계|총계)$/.test(name)) continue;
    const share = /^(\d{1,3}(?:\.\d+)?)\s*%?$/.exec(cellOf(row, 'done'));
    const isOver = /^(?:완료|끝|done|complete)/i.test((cellOf(row, 'state') || cellOf(row, 'done')).replace(/^[^\p{L}]+/u, '').replace(/\s/g, ''));
    const done = share ? Math.round(Math.min(100, share[0].includes('%') || Number(share[1]) > 1 ? Number(share[1]) : Number(share[1]) * 100)) : isOver ? 100 : 0;
    if (!when && row.filter(Boolean).length === 1) { out.push({ kind: 'head', name: name || title }); continue; }
    out.push({ kind: 'job', name: name || title, who: cellOf(row, 'who').slice(0, 40), done, isSaid: Boolean(when), ...(when ?? { long: { n: 1, unit: 'w' } }) });
  }
  while (out.length && out.at(-1).kind === 'head') out.pop(); // 표 밑에 적힌 설명
  return out.length ? out : null;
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
