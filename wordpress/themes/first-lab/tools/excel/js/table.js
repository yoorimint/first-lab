// 시트 → 표: 제목 줄 찾기, 병합된 칸 채우기, 빈 줄·합계 줄 빼기
import { isBlank, isDate, numberOf, textOf } from './cells.js';

const LOOK = 30; // 제목 줄은 이 안에 있다고 봄
export const letter = (c) => (c < 26 ? '' : letter(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
/** 열 이름 견주기: 띄어쓰기·줄바꿈·대소문자·맥에서 풀린 한글은 무시 */
export const same = (name) => String(name).normalize('NFC').replace(/[\s\u00a0_]+/g, '').toLowerCase();

/** 병합된 칸을 채운 사본. down 이면 아래로만 (옆으로 넓힌 합계 줄은 그대로) */
function filled(grid, merges, from, to, down) {
  const out = grid.slice(from, to).map((row) => [...row]);
  for (const [r1, c1, r2, c2] of merges) {
    if (r2 < from || r1 >= to || !grid[r1] || isBlank(grid[r1][c1])) continue;
    for (let r = Math.max(r1, from); r <= Math.min(r2, to - 1); r++) for (let c = c1; c <= (down ? c1 : c2); c++) if (out[r - from]) out[r - from][c] = grid[r1][c1];
  }
  return out;
}

const filledCount = (row) => row.reduce((n, c) => n + (isBlank(c) ? 0 : 1), 0);
const wordy = (row) => row.every((c) => isBlank(c) || (typeof c === 'string' && !/^[\d,.\s%-]+$/.test(c)));

/** '지점, 2024, 2025, 2026'이나 '이름, 1월 1일, 1월 2일'처럼 글자 뒤에 연도·날짜·차례가 이어지는 제목 줄 */
function runs(row) {
  const cells = row.filter((c) => !isBlank(c));
  const from = cells.findIndex((c) => numberOf(c) !== null);
  if (from < 1) return false;
  const rest = cells.slice(from);
  const values = rest.map(numberOf);
  if (rest.length < 2 || values.includes(null)) return false;
  const kind = rest.every(isDate) || values.every((v) => Number.isInteger(v) && v >= 1950 && v <= 2100) || (values.length > 3 && values[0] === 1);
  return kind && values.every((v, i) => !i || (v > values[i - 1] && (rest.every(isDate) || v === values[i - 1] + 1)));
}

/** 제목 줄 → { row, lines }. 못 찾으면 row -1 (제목 없는 표) */
export function findHead({ grid, merges }) {
  const top = filled(grid, merges, 0, Math.min(LOOK, grid.length));
  const counts = grid.slice(0, 300).map(filledCount).sort((a, b) => a - b);
  const width = counts[Math.floor(counts.length * 0.8)] ?? 0; // 표의 보통 너비
  const need = Math.max(Math.min(2, width), Math.ceil(width * 0.6));
  for (let r = 0; r < top.length; r++) {
    const row = top[r];
    if (!need || filledCount(row) < need || !(wordy(row) || (runs(row) && !(top[r + 1] && runs(top[r + 1]))))) continue;
    const names = row.filter((c) => !isBlank(c)).map(same);
    const wide = merges.some(([r1, c1, r2, c2]) => r1 === r && c2 > c1 && r2 === r);
    if (new Set(names).size < (wide ? 2 : names.length * 0.5)) continue; // 한 칸으로 넓힌 큰 제목
    if (grid.length > 1 && r === grid.length - 1) continue;
    const under = top[r + 1];
    return { row: r, lines: wide && under && wordy(under) && filledCount(under) >= need ? 2 : 1 };
  }
  return { row: -1, lines: 1 };
}

const TOTAL = /(?:^|\s)(?:합\s*계|총\s*계|소\s*계|누\s*계|총\s*합\s*계|총\s*합)$|^(?:계|total|sub\s*total|sum)$/i;
/** 글자가 '합계' 하나뿐이거나 '서울 소계'처럼 붙은 줄 */
function isTotal(row) {
  const words = row.filter((c) => typeof c === 'string' && c.trim() && !/^[\d,.\s%₩원-]+$/.test(c));
  return words.length > 0 && words.length <= 2 && words.some((w) => TOTAL.test(w.replace(/[[\]()<>*:]/g, '').trim()));
}

/** → { cols: [이름], rows: [[칸]], totals: 뺀 합계 줄 수 } */
export function toTable(sheet, { keepTotals = false } = {}) {
  const { grid, merges, head } = sheet;
  const from = head.row + (head.row < 0 ? 1 : head.lines);
  const names = head.row < 0 ? [] : filled(grid, merges, head.row, from);
  const body = filled(grid, merges, from, grid.length, true);
  const wide = Math.max(0, ...names.map((r) => r.length), body.reduce((n, r) => Math.max(n, r.length), 0));
  const title = (c) => [...new Set(names.map((r) => textOf(r[c]).replace(/\s+/g, ' ').trim()).filter(Boolean))].join(' ');
  const used = Array.from({ length: wide }, (_, c) => c).filter((c) => title(c) || body.some((r) => !isBlank(r[c])));
  const seen = new Map();
  const cols = used.map((c) => {
    const name = title(c) || `${letter(c)}열`;
    const n = (seen.get(same(name)) ?? 0) + 1;
    seen.set(same(name), n);
    return n > 1 ? `${name} (${n})` : name;
  });
  const heads = used.map((c) => same(title(c))).join('|');
  let totals = 0;
  const rows = [];
  for (const [i, full] of body.entries()) {
    if (!filledCount(grid[from + i])) continue;
    if (!keepTotals && isTotal(grid[from + i])) { totals += 1; continue; }
    const row = used.map((c) => full[c] ?? null);
    if (head.row >= 0 && row.map((c) => same(textOf(c))).join('|') === heads) continue; // 쪽마다 되풀이된 제목 줄
    rows.push(row);
  }
  return { cols, rows, totals };
}
