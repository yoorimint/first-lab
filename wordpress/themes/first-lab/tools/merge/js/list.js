// 명단: 엑셀에서 붙여 넣은 글·엑셀 파일 → { cols, rows: [[글]] }. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)
import { cellOf, textOf } from '../../excel/js/cells.js';
import { parseCsv } from '../../excel/js/open.js';
import { findHead, toTable } from '../../excel/js/table.js';

export const MOST_PEOPLE = 1000;
const flat = (text) => text.normalize('NFC').replace(/[\u00a0\u200b]/g, ' ').trim();

const HEADS = /^(?:이름|성명|성함|번호|연번|순번|no\.?|소속|부서|학교|학년|반|직위|직책|주소|전화|전화번호|연락처|휴대폰|생년월일|금액|날짜|비고|구분|이메일|회사|회사명|상\s?이름|상명|과정|과정명)$/i;
const PERSON = /^(?:남궁|황보|제갈|선우|독고|[김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모])[가-힣]{1,2}$/;
const PHONE = /^0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}$/;
const mostly = (rows, c, test) => { const own = rows.map((row) => row[c]).filter(Boolean); return own.length > 0 && own.filter((text) => test.test(text)).length >= own.length * 0.8; };
/** 엑셀의 한 시트 → 명단. 제목 줄이 없으면 첫 사람을 제목으로 삼지 않고, 열 이름은 내용을 보고 지음 */
export function fromSheet(sheet) {
  let head = sheet.head ?? findHead(sheet);
  const read = () => { const { cols, rows } = toTable({ ...sheet, head }); return { cols: cols.map(flat), rows: rows.map((row) => row.map((cell) => flat(textOf(cell)))).filter((row) => row.some(Boolean)) }; };
  let list = read();
  if (head.row >= 0 && !list.cols.some((col) => HEADS.test(col)) && list.cols.some((col, c) => PERSON.test(col) && (!list.rows.length || mostly(list.rows, c, PERSON)))) { head = { row: -1, lines: 1 }; list = read(); }
  if (head.row < 0) for (const [name, test] of [['이름', PERSON], ['전화번호', PHONE]]) { const c = list.cols.findIndex((col, i) => /^[A-Z]+열$/.test(col) && mostly(list.rows, i, test)); if (c >= 0) list.cols[c] = name; }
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
/** 이름만 다른 겹치는 이름 붙이기: '김민수', '김민수' → '김민수', '김민수_2' */
export function fileNames(names) {
  const seen = new Map();
  return names.map((name) => { const n = (seen.get(name) ?? 0) + 1; seen.set(name, n); return n > 1 ? `${name}_${n}` : name; });
}
