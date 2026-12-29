// 가계부 → 엑셀. '내역' 시트는 이 도구에 다시 넣으면 분류까지 그대로 읽힘 (read.js 의 열 이름과 맞춤)
import { dateOf } from '../../excel/js/cells.js';
import { toXlsx } from '../../excel/js/write.js';
import { monthName, steady } from './book.js';
import { nameOf, SORTS } from './sorts.js';

const won = (v) => ({ v, z: '#,##0', w: v.toLocaleString('ko-KR') });

export function toBook({ rows, months }) {
  const all = [...months.keys()].sort();
  const used = Object.keys(SORTS).filter((id) => all.some((m) => months.get(m).sorts[id]));
  const earned = all.some((m) => months.get(m).earned);
  const sums = used.map((id) => { const each = all.map((m) => months.get(m).sorts[id] ?? 0); return [SORTS[id], ...each.map(won), won(each.reduce((a, b) => a + b, 0))]; });
  const total = (name, pick) => { const each = all.map((m) => pick(months.get(m))); return [name, ...each.map(won), won(each.reduce((a, b) => a + b, 0))]; };
  const fixed = steady(rows);
  return [
    { name: '달마다 합계', cols: ['분류', ...all.map((m) => monthName(m)), '모두'], rows: [...sums, total('쓴 돈 모두', (m) => m.spent), ...(earned ? [total('들어온 돈', (m) => m.earned)] : [])] },
    { name: '내역', cols: ['날짜', '시간', '쓴 곳', '분류', '쓴 돈', '들어온 돈', '어디서', '메모'], rows: [...rows].reverse().map((r) => [dateOf(r.day), r.time || null, r.who, nameOf(r.sort), r.way === 'out' ? won(r.amount) : null, r.way === 'in' ? won(r.amount) : null, r.from ?? null, r.note || null]) },
    ...(fixed.length ? [{ name: '매달 나가는 돈', cols: ['쓴 곳', '분류', '최근 금액', '나가는 날', '이어진 달 수', '1년이면'], rows: fixed.map((f) => [f.who, nameOf(f.sort), won(f.amount), `${f.date}일쯤`, f.months, won(f.amount * 12)]) }] : []),
  ];
}
export const toFile = (book) => toXlsx(toBook(book));
