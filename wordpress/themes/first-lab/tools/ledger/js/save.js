// 가계부 → 엑셀. '내역' 시트는 이 도구에 다시 넣으면 분류까지 그대로 읽힘 (read.js 의 열 이름과 맞춤)
import { dateOf } from '../../excel/js/cells.js';
import { toXlsx } from '../../excel/js/write.js';
import { changeOf, monthName, steady } from './book.js';
import { ASIDE, nameOf, SORTS } from './sorts.js';

const won = (v) => ({ v, z: '#,##0', w: v.toLocaleString('ko-KR') });

/** 한 칸도 안 적힌 열을 뺌 */
function trim({ cols, rows, ...sheet }) {
  const used = cols.map((name, c) => name === '쓴 돈' || rows.some((r) => r[c] !== null)); // '쓴 돈'은 다시 읽을 때 우리 엑셀인지 알아보는 열
  const pick = (list) => list.filter((_, c) => used[c]);
  return { ...sheet, cols: pick(cols), rows: rows.map(pick) };
}

export function toBook({ rows, months, start }) {
  const all = [...months.keys()].sort();
  const used = Object.keys({ ...SORTS, ...ASIDE }).filter((id) => all.some((m) => months.get(m).sorts[id]));
  const earned = all.some((m) => months.get(m).earned);
  const many = all.length > 1;
  const total = (name, pick) => { const each = all.map((m) => pick(months.get(m))); return [name, ...each.map(won), ...(many ? [won(each.reduce((a, b) => a + b, 0))] : [])]; };
  const sums = used.map((id) => total(nameOf(id), (m) => m.sorts[id] ?? 0));
  const money = (row, way, counted) => (row.way === way && row.counted === counted ? won(row.amount) : null);
  const fixed = steady(rows);
  return [
    { name: '달마다 합계', cols: ['분류', ...all.map((m) => monthName(m, start)), ...(many ? ['모두'] : [])], rows: [...sums, total('쓴 돈 모두', (m) => m.spent), ...(earned ? [total('들어온 돈', (m) => m.earned)] : [])] },
    // 카드값·옮긴 돈처럼 세지 않은 것은 열을 따로 둠: '쓴 돈' 열을 더하면 합계 시트와 같아야 함
    trim({ name: '내역', cols: ['날짜', '시간', '쓴 곳', '분류', '쓴 돈', '들어온 돈', '어디서', '메모', '세지 않은 나간 돈', '세지 않은 들어온 돈'], rows: [...rows].reverse().map((r) => [dateOf(r.day), r.time || null, r.who, nameOf(r.sort), money(r, 'out', true), money(r, 'in', true), r.from ?? null, r.note || null, money(r, 'out', false), money(r, 'in', false)]) }),
    ...(fixed.length ? [trim({ name: '매달 나가는 돈', cols: ['쓴 곳', '분류', '최근 금액', '나가는 날', '이어진 달 수', '1년이면', '바뀐 것'], rows: fixed.map((f) => [f.who, nameOf(f.sort), won(f.amount), `${f.date}일쯤`, f.months, won(f.amount * 12), changeOf(f) || null]) })] : []),
  ];
}
export const toFile = (book) => toXlsx(toBook(book));
