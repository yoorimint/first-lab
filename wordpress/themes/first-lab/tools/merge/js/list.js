// 명단: 엑셀에서 붙여 넣은 글·엑셀 파일 → { cols, rows: [[글]] }. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)
import { cellOf, textOf } from '../../excel/js/cells.js';
import { parseCsv } from '../../excel/js/open.js';
import { findHead, toTable } from '../../excel/js/table.js';
import { mostly, PERSON } from './words.js';

export const MOST_PEOPLE = 1000;
const flat = (text) => text.normalize('NFC').replace(/[\u00a0\u200b]/g, ' ').trim();

const HEADS = /^(?:이름|성명|성함|번호|연번|순번|no\.?|소속|부서|학교|학년|반|직위|직책|주소|전화|전화번호|연락처|휴대폰|생년월일|금액|날짜|비고|구분|이메일|회사|회사명|상\s?이름|상명|과정|과정명)$/i;
const KINDS = [ // 제목 줄이 없을 때 내용을 보고 짓는 열 이름
  ['이름', PERSON],
  ['전화번호', /^0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}$/],
  ['이메일', /^\S+@\S+\.\S+$/],
  ['주소', /^(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청?[남북]|전라?[남북]|경상?[남북]|제주)\S*\s.*\d/],
  ['우편번호', /^\d{5}$/],
  ['금액', /^\d{1,3}(?:,\d{3})+$/],
];
const columnOf = (rows, c) => rows.map((row) => row[c]);
/** 엑셀의 한 시트 → 명단. 제목 줄이 없으면 첫 사람을 제목으로 삼지 않고, 열 이름은 내용을 보고 지음 */
export function fromSheet(sheet) {
  let head = sheet.head ?? findHead(sheet);
  const read = () => { const { cols, rows } = toTable({ ...sheet, head }); return { cols: cols.map(flat), rows: rows.map((row) => row.map((cell) => flat(textOf(cell)))).filter((row) => row.some(Boolean)) }; };
  let list = read();
  if (head.row >= 0 && !list.cols.some((col) => HEADS.test(col)) && list.cols.some((col, c) => PERSON.test(col) && (!list.rows.length || mostly(columnOf(list.rows, c), PERSON)))) { head = { row: -1, lines: 1 }; list = read(); }
  if (head.row < 0) for (const [name, test] of KINDS) { const c = list.cols.findIndex((col, i) => /^[A-Z]+열$/.test(col) && mostly(columnOf(list.rows, i), test)); if (c >= 0) list.cols[c] = name; }
  return list;
}
/** 복사한 글 → 칸들. 탭이 없으면 줄마다 한 칸 (이름만 적은 목록) */
export function cellsOf(text) {
  const body = text.replace(/^\ufeff/, '').replace(/[\r\n]+$/, '');
  if (!body.trim()) return [];
  return parseCsv(body, body.includes('\t') ? '\t' : /^[^,\n]+(?:,[^,\n]*)+(?:\n|$)/.test(body) ? ',' : '\t').map((row) => row.map(flat));
}
/** 붙여 넣은 글 → 명단. 제목 줄이 없으면 이름을 지어 줌 */
export function fromText(text) {
  const grid = cellsOf(text);
  if (!grid.length) return { cols: [], rows: [] };
  if (grid.some((row) => row.length > 1)) return fromSheet({ grid: grid.map((row) => row.map((cell) => cellOf(cell))), merges: [] });
  const rows = grid.filter(([cell]) => cell);
  const head = HEADS.test(rows[0][0]);
  return { cols: [head ? rows[0][0] : '이름'], rows: rows.slice(head ? 1 : 0) };
}
/** 겹치는 이름에 번호 붙이기: '김민수', '김민수' → '김민수', '김민수_2' */
export function fileNames(names) {
  const seen = new Map();
  return names.map((name) => { const n = (seen.get(name) ?? 0) + 1; seen.set(name, n); return n > 1 ? `${name}_${n}` : name; });
}
