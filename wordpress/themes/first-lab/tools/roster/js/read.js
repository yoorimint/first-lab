// 쓰던 근무표(엑셀, 복사한 표) → { people: [{ name, row }], year, month }. 화면 없음 (검사: tests/test_roster_tool.mjs)
import { isDate, numberOf, textOf } from '../../excel/js/cells.js';
import { LEAVE, OFF } from './rules.js';

const flat = (cell) => textOf(cell).normalize('NFC').replace(/[\s\u00a0\u200b]+/g, ' ').trim();
/** 날짜 칸 → 며칠. '1', '1일', '1(월)', '2/1', 날짜 */
function dayIn(cell) {
  if (isDate(cell)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.v) * 86400000).getUTCDate();
  const n = numberOf(cell);
  if (n !== null) return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 0;
  const found = /^(?:\d{1,2}[/.월]\s?)?(\d{1,2})\s?일?\s?(?:\(?[일월화수목금토]\)?)?$/.exec(flat(cell));
  return found && found[1] >= 1 && found[1] <= 31 ? Number(found[1]) : 0;
}
/** 1, 2, 3 …이 이어지는 줄 → { row, cols: 날마다의 열 } */
function findDays(grid) {
  let best = null;
  grid.slice(0, 40).forEach((cells, row) => {
    let cols = [];
    (cells ?? []).forEach((cell, c) => {
      const day = dayIn(cell);
      if (day === cols.length + 1) cols.push(c); else if (day === 1 && cols.length < 7) cols = [c];
    });
    if (cols.length >= 7 && cols.length > (best?.cols.length ?? 0)) best = { row, cols };
  });
  return best;
}
const NOT_NAME = /^(?:성명|이름|성함|번호|연번|직위|직급|구분|비고|합계|계|소계|요일|날짜|일자|총계|인원|평균|D|E|N|데이|이브닝|나이트|주간|야간|오픈|마감|OFF|휴무|[일월화수목금토]|\d+)$/i;
const isName = (text) => /^[가-힣A-Za-z][가-힣A-Za-z0-9 ().·]{0,19}$/.test(text) && !NOT_NAME.test(text.replace(/\s/g, '')) && !/합계|인원|필요|근무표/.test(text);

const OFFS = /^(?:o|of|off|오프|오|휴|휴무|비|비번|x|\/|-|—|주휴|쉼|공휴)$/i;
const LEAVES = /^(?:v|y|al|연|연차|년차|휴가|반차|월차)$/i;
const ALIKE = [[/^(?:d|day|데|데이|주|주간|일|낮|오전|a)$/i, 0], [/^(?:e|eve|이|이브|이브닝|오후|마|마감|m|중)$/i, 1], [/^(?:n|night|나|나이트|야|야간|밤|당|당직)$/i, 2]];
/** 쓰던 표의 말 → 우리 말. 모르는 말은 그대로 (교육, 출장 등) */
export function valueOf(text, shifts) {
  const word = flat(text);
  if (!word) return '';
  const own = shifts.find(({ code, name }) => [code, name].some((one) => one.toLowerCase() === word.toLowerCase()));
  if (own) return own.code;
  if (OFFS.test(word)) return OFF;
  if (LEAVES.test(word)) return LEAVE;
  const hue = ALIKE.find(([test]) => test.test(word))?.[1];
  return shifts.find((one) => one.hue === hue)?.code ?? word.slice(0, 4);
}

/** 표에서 사람과 날마다의 근무. 못 찾으면 null */
export function readRoster(grid, shifts) {
  const head = findDays(grid);
  if (!head) return null;
  const people = [];
  for (const cells of grid.slice(head.row + 1)) {
    const left = (cells ?? []).slice(0, head.cols[0]).map(flat);
    const name = left.findLast(isName);
    if (!name) { if (people.length && !cells?.some((cell) => flat(cell ?? null))) continue; if (people.length > 1 && left.some((text) => /합계|인원|계$/.test(text))) break; continue; }
    const row = head.cols.map((c) => valueOf(cells[c] ?? null, shifts));
    people.push({ name, row });
  }
  if (!people.length) return null;
  const title = grid.slice(0, head.row + 2).flat().map(flat).join(' ');
  const [, year, month] = /(20\d\d)\s?[년.\-/]\s?(\d{1,2})/.exec(title) ?? [];
  const only = /(\d{1,2})\s?월/.exec(title)?.[1];
  return { people, year: year ? Number(year) : 0, month: Number(month ?? only ?? 0) };
}
/** 근무 한 줄: 'D 데이 07:00~15:00' → { code, name, start, end }. 아니면 null */
export function readShift(line) {
  const found = /^(\S{1,3})\s+(\S.*?)\s+(\d{1,2}):?(\d{2})\s*[~\-–]\s*(\d{1,2}):?(\d{2})$/.exec(line.trim());
  if (!found) return null;
  const [, code, name, h1, m1, h2, m2] = found;
  if (h1 > 24 || h2 > 24 || m1 > 59 || m2 > 59) return null;
  const time = (h, m) => `${String(h % 24).padStart(2, '0')}:${m}`;
  return { code, name, start: time(h1, m1), end: time(h2, m2) };
}
/** 표 아래에 적힌 근무 시간들 (이 도구로 저장한 엑셀) */
export const readShifts = (grid) => grid.map((cells) => readShift((cells ?? []).slice(0, 2).map(flat).join(' '))).filter(Boolean);

/** 이름만 적은 글 → 이름들. 줄·쉼표로 나눔, 겹친 이름은 번호를 붙임 */
export function readNames(text) {
  const seen = new Map();
  return text.normalize('NFC').split(/[\n,;\t/]+/).map((one) => one.replace(/^\s*\d+[.)]\s*/, '').replace(/\s+/g, ' ').trim()).filter((one) => one && !/^(?:이름|성명)$/.test(one)).map((name) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return (n > 1 ? `${name}${n}` : name).slice(0, 20);
  });
}
