// 통째로 붙인 글(챗GPT 답·보고서·머메이드 간트) → { title, isWork, found }. 설명 글을 걷어내고 일정만 read.js 로 넘김. 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { addMonths, endAfter, fromIso, openDay } from './dates.js';
import { findLong, findSpan, readGrid, readText } from './read.js';

const isJob = ({ kind }) => kind === 'job';
const plain = (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/\*\*|__|`/g, '').trim();

/** 통째로 붙인 글 → { title, isWork(머메이드에 적힌 대로, 없으면 undefined), found: 읽은 일정들 } */
export function readPaste(raw, where) {
  const text = raw.normalize('NFC').replace(/\u00a0/g, ' ');
  const drawn = readMermaid(text, where);
  if (drawn) return drawn;
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() && !/^\s*(?:```.*|~~~.*|[-*_=]{3,})\s*$/.test(line));
  const found = readTables(lines, where) ?? readText(lines.filter((line) => !isTalk(line, lines)).map((line) => plain(line.replace(/^\s*>\s?/, '')) && line.replace(/^\s*>\s?/, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/`/g, '')).join('\n'), where);
  const isEmpty = (i) => !isJob(found[i]) && (!found[i + 1] || !isJob(found[i + 1])); // 아래에 일정이 없는 소제목
  return { title: titleOf(lines) || (found.length > 1 && isEmpty(0) ? wordsOf(found[0].name) : ''), found: found.filter((_, i) => !isEmpty(i)) };
}
const wordsOf = (text) => plain(text).replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 60);
/** 글의 맨 위 큰 제목 */
const titleOf = (lines) => { const said = /^\s*#\s+(.+)$/.exec(lines[0] ?? '')?.[1]; return said ? wordsOf(said) : ''; };
/** 일정이 아니라 설명하는 줄: 문장으로 끝나고 언제인지가 없음. 줄이 몇 개뿐이면 그대로 둠 */
const isTalk = (line, lines) => lines.length > 2 && !findSpan(line) && !findLong(line) && /(?:다|요|까|죠|니다|세요)\s*[.!?:]?\s*$/.test(plain(line)) && plain(line).split(/\s+/).length > 3;

/* ---------- 글 속의 표 ---------- */
const isRow = (line) => /\t/.test(line) || (line.match(/\|/g) ?? []).length >= 2;
const cellsOf = (line) => (/\t/.test(line) ? line.split('\t') : line.trim().replace(/^\||\|$/g, '').split('|')).map(plain);
/** 언제인지 적힌 표만 골라 이음. 묶음 칸이 없는 표가 여럿이면 바로 위의 소제목을 묶음으로 */
function readTables(lines, where) {
  const tables = [];
  let head = '';
  lines.forEach((line, i) => {
    if (!isRow(line)) { const said = /^\s*#{1,6}\s+(.+)$/.exec(line); if (said) head = plain(said[1]); return; }
    if (i && isRow(lines[i - 1])) tables.at(-1).rows.push(cellsOf(line)); else tables.push({ head, rows: [cellsOf(line)] });
  });
  const all = tables.map(({ head: name, rows }) => ({ name, jobs: readGrid(rows, where) ?? [] })).filter(({ jobs }) => jobs.length);
  const dated = all.filter(({ jobs }) => { const own = jobs.filter(isJob); return own.length && own.filter(({ isSaid }) => isSaid).length >= own.length / 2; });
  const read = dated.length || lines.filter(isRow).length < lines.length / 2 ? dated : all; // 언제인지 안 적힌 표뿐이면 이름만이라도
  if (!read.length) return null;
  const isSplit = read.length > 1;
  return read.flatMap(({ name, jobs }) => (isSplit && name && isJob(jobs[0]) ? [{ kind: 'head', name }, ...jobs] : jobs));
}

/* ---------- 머메이드 간트 (챗GPT 가 자주 내놓는 모양) ---------- */
const LONG = /^(\d+(?:\.\d+)?)(ms|s|m|h|d|w|M|y)$/;
const TAGS = new Set(['active', 'done', 'crit', 'milestone', 'vert']);
/** dateFormat 대로 읽음 (YYYY MM DD 자리만) */
function dayBy(format, text) {
  const spots = ['YYYY', 'MM', 'DD'].map((key) => [key, format.indexOf(key)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]);
  const numbers = text.match(/\d+/g) ?? [];
  if (spots.length < 3 || (numbers.length < 3 && !/^\d{8}$/.test(text))) return null;
  const parts = Object.fromEntries(spots.map(([key], i) => [key, numbers.length >= 3 ? numbers[i] : text.slice(format.indexOf(key), format.indexOf(key) + key.length)]));
  return fromIso(`${parts.YYYY.padStart(4, '20')}-${parts.MM.padStart(2, '0')}-${parts.DD.padStart(2, '0')}`) ?? null;
}
function readMermaid(text, { today }) {
  const [, body] = /(?:^|\n)\s*gantt\b[^\n]*\n([\s\S]*?)(?:\n\s*```|$)/.exec(text) ?? [];
  if (!body) return null;
  let [title, format, isWork] = ['', 'YYYY-MM-DD', false];
  const [found, ends] = [[], new Map()];
  let last = null;
  const longer = (start, long) => {
    const [, n, unit] = LONG.exec(long);
    if (unit === 'M' || unit === 'y') return addMonths(start, n * (unit === 'y' ? 12 : 1)) - 1;
    const days = Math.max(1, Math.ceil(n * ({ w: 7, d: 1, h: 1 / 24 }[unit] ?? 0)));
    return isWork ? endAfter(start, unit === 'w' ? n * 5 : days, true) : start + days - 1;
  };
  for (const line of body.split('\n').map((one) => one.replace(/%%.*$/, '').trim()).filter(Boolean)) {
    const [, key, rest] = /^(title|dateFormat|excludes|section|axisFormat|tickInterval|todayMarker|weekday|weekend|includes|inclusiveEndDates|click|topAxis|accTitle|accDescr)\b\s*(.*)$/.exec(line) ?? [];
    if (key === 'title') title = plain(rest).slice(0, 60);
    else if (key === 'dateFormat') format = rest;
    else if (key === 'excludes') isWork ||= /weekend|sat|sun/i.test(rest);
    else if (key === 'section') found.push({ kind: 'head', name: plain(rest) });
    if (key) continue;
    const [, name, said] = /^(.+?)\s*:\s*([^:]*(?::\d\d[^:]*)*)$/.exec(line) ?? [];
    if (!name) continue;
    const parts = said.split(',').map((one) => one.trim()).filter(Boolean);
    const tags = [];
    while (TAGS.has(parts[0])) tags.push(parts.shift());
    const isWhen = (one) => LONG.test(one) || /^(?:after|until)\s/.test(one) || dayBy(format, one) !== null;
    const id = parts.length && !isWhen(parts[0]) ? parts.shift() : null;
    const [from, to] = parts.length > 1 ? parts : LONG.test(parts[0] ?? '') || !parts.length ? [null, parts[0]] : [parts[0], null];
    const fronts = /^after\s+(.+)$/.exec(from ?? '')?.[1].split(/\s+/).map((ref) => ends.get(ref)).filter(Boolean) ?? (from ? [] : [last].filter(Boolean));
    const front = fronts.length ? fronts.reduce((a, b) => (b.end > a.end ? b : a)) : null;
    const start = front ? openDay(front.end + 1, isWork) : dayBy(format, from ?? '') ?? last?.start ?? today;
    const end = tags.includes('milestone') || !to ? start : LONG.test(to) ? longer(start, to) : Math.max(start, dayBy(format, to) ?? start);
    const job = { kind: 'job', name: plain(name), who: '', done: tags.includes('done') ? 100 : 0, start, end, front };
    if (id) ends.set(id, job);
    found.push(job);
    last = job;
  }
  return found.some(isJob) ? { title, isWork, found } : null;
}
