// 가계부 셈: 겹친 줄 빼기, 취소 맞추기, 달마다 더하기, 매달 나가는 돈 찾기. 화면과 상관없음
import { guess, whoKey } from './sorts.js';

/* ---------- 넣기 ---------- */
/** 카드 명세서는 가게 이름을 뒤에서 자르기도 해서, 한쪽이 다른 쪽의 앞부분이면 같은 곳으로 봄 */
const samePlace = (a, b) => { const [x, y] = [whoKey(a), whoKey(b)].sort((p, q) => p.length - q.length); return x === y || (x.length >= 4 && y.startsWith(x)); };
const agree = (a, b) => !a || !b || a === b;
const number = (text) => text.replace(/\D/g, '').replace(/^0+/, '');
/** 다른 파일에서 온 두 줄이 같은 거래인지 */
function isSame(a, b) {
  if (a.day !== b.day || a.amount !== b.amount || a.way !== b.way || Boolean(a.off) !== Boolean(b.off)) return false;
  if (a.approve && b.approve && a.bank === b.bank) return number(a.approve) === number(b.approve);
  if (!agree(a.time, b.time) && !a.bank === !b.bank) return false;
  if (samePlace(a.who, b.who)) return true;
  return a.bank !== b.bank && /체크/.test((a.bank ? a : b).note); // 체크카드는 통장과 카드 파일에 한 번씩 나옴
}

/** 있던 줄에 새 파일의 줄을 더함. 같은 파일 안의 같은 줄은 정말 두 번 쓴 것이라 그대로 둠 → { rows, added, twice } */
export function merge(rows, fresh, from) {
  const byDay = new Map();
  for (const row of rows) (byDay.get(row.day) ?? byDay.set(row.day, []).get(row.day)).push(row);
  const used = new Set();
  const out = [...rows];
  let twice = 0;
  for (const row of fresh) {
    const old = byDay.get(row.day)?.find((r) => !used.has(r) && isSame(r, row));
    if (old) {
      used.add(old);
      twice += 1;
      for (const field of ['time', 'approve', 'trade']) old[field] ||= row[field];
      continue;
    }
    out.push({ ...row, from: row.from || (row.card && !row.card.includes(from) ? `${from} ${row.card}` : from) });
  }
  return { rows: out, added: fresh.length - twice, twice };
}

/* ---------- 셈하기 ---------- */
/** 취소된 줄과 그 짝을 뺌. 취소가 따로 한 줄로 나오는 곳도, 원래 줄에 '취소' 라고만 적는 곳도 있음 */
function settle(rows) {
  const dropped = new Set();
  const open = rows.filter((r) => !r.off && r.way === 'out' && r.amount > 0);
  for (const row of rows.filter((r) => r.off)) {
    const pair = open.filter((r) => !dropped.has(r) && r.amount === Math.abs(row.amount) && r.day <= row.day && (row.approve && r.approve ? number(r.approve) === number(row.approve) : samePlace(r.who, row.who))).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    if (pair) dropped.add(pair).add(row); else if (row.off === 'gone') dropped.add(row);
  }
  return { kept: rows.filter((r) => !dropped.has(r)).map((r) => (r.off === 'refund' ? { ...r, base: r, amount: -Math.abs(r.amount) } : r)), gone: rows.filter((r) => dropped.has(r) && r.off).length };
}

/** 통장끼리 옮긴 돈: 같은 날 한 통장에서 나가고 다른 통장에 들어온 같은 금액 */
function moved(rows) {
  const out = new Set();
  const into = rows.filter((r) => r.bank && r.way === 'in');
  for (const row of rows) {
    if (!row.bank || row.way !== 'out') continue;
    const pair = into.find((r) => !out.has(r) && r.amount === row.amount && r.day === row.day && r.from !== row.from);
    if (pair) out.add(row).add(pair);
  }
  return out;
}

/** 한 달을 며칠부터 셀지. start 25 → 12월 25일은 '1월' 이 아니라 12월분의 첫날 */
export function monthOf(day, start = 1) {
  if (Number(day.slice(8)) >= start) return day.slice(0, 7);
  const [y, m] = day.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
/** 볼 수 있는 달 이름. 25일부터 세면 '12월 (12/25~1/24)' */
export function monthName(month, start = 1, short = false) {
  const [y, m] = month.split('-').map(Number);
  if (short) return `${m}월`;
  return `${y}년 ${m}월${start > 1 ? ` (${m}/${start}~${(m % 12) + 1}/${start - 1})` : ''}`;
}
export const nextMonth = (month, by = 1) => { const [y, m] = month.split('-').map(Number); const n = y * 12 + m - 1 + by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`; };

/** 넣은 줄 + 사람이 고친 것 → 화면과 엑셀에 쓰는 가계부
 * rules: { 가게: 분류 }, own: { 줄 번호: 분류 }, start: 한 달 시작일, bills: 통장에서 나간 카드값도 셀지(정하지 않으면 카드 내역이 없을 때만) */
export function tally(all, { rules = {}, start = 1, bills } = {}) {
  const { kept, gone } = settle(all);
  const own = moved(kept);
  const cards = new Set(kept.filter((r) => !r.bank && !r.hand).map((r) => maker(r.from)));
  /** 통장에서 나간 카드값은 그 카드의 내역이 있을 때만 뺌. 어느 카드인지 모르면 카드 내역이 하나라도 있을 때 */
  const covered = (r) => cards.size > 0 && (cards.has(maker(r.who)) || !maker(r.who) || cards.has(''));
  const rows = kept.map((r) => {
    const sort = r.own ?? rules[ruleKey(r)] ?? (own.has(r) ? 'move' : guess(r));
    const counted = sort !== 'move' && (sort !== 'bill' || (bills ?? !covered(r)));
    return { base: r, ...r, sort, counted, month: monthOf(r.day, start) };
  }).sort((a, b) => (a.day + a.time < b.day + b.time ? 1 : -1));
  const months = new Map();
  for (const row of rows) {
    const month = months.get(row.month) ?? { spent: 0, earned: 0, sorts: {}, count: 0 };
    months.set(row.month, month);
    month.count += 1;
    if (!row.counted) continue;
    if (row.way === 'in') { month.earned += row.amount; continue; }
    month.spent += row.amount;
    month.sorts[row.sort] = (month.sorts[row.sort] ?? 0) + row.amount;
  }
  return { rows, months, gone };
}
/** 카드 회사. 같은 회사의 다른 말을 하나로 */
const MAKERS = [['신한'], ['삼성'], ['현대'], ['롯데'], ['하나'], ['우리'], ['국민', 'kb'], ['농협', 'nh'], ['비씨', 'bc'], ['기업', 'ibk'], ['씨티'], ['카카오'], ['토스']];
export const maker = (text = '') => MAKERS.find((names) => names.some((n) => text.toLowerCase().includes(n)))?.[0] ?? '';
export const ruleKey = (row) => (row.way === 'in' ? 'in:' : '') + whoKey(row.who);

/** 매달 나가는 돈: 같은 곳에서 한 달에 한 번, 비슷한 날에 비슷한 금액으로 두 달 넘게 이어진 것 */
export function steady(rows) {
  const places = new Map();
  for (const row of rows) if (row.counted && row.way === 'out' && row.amount > 0 && row.sort !== 'bill') (places.get(ruleKey(row)) ?? places.set(ruleKey(row), []).get(ruleKey(row))).push(row);
  const last = rows.reduce((m, r) => (r.month > m ? r.month : m), '');
  const found = [];
  for (const list of places.values()) {
    const months = [...new Set(list.map((r) => r.month))].sort();
    if (months.length < 2 || months.length !== list.length || months.at(-1) < nextMonth(last, -1)) continue; // 지난달에도 이번 달에도 없으면 끊은 것
    if (nextMonth(months[0], months.length - 1) !== months.at(-1)) continue;
    const amounts = list.map((r) => r.amount);
    const spread = (Math.max(...amounts) - Math.min(...amounts)) / Math.max(...amounts);
    const loose = ['home', 'phone', 'money'].includes(list[0].sort); // 전기·가스·통신비는 달마다 달라짐
    const often = ['food', 'cafe', 'mart', 'shop', 'ride'].includes(list[0].sort); // 어쩌다 매달 한 번씩 간 곳
    if (spread > (loose ? 0.6 : often ? 0 : 0.1) || (often && months.length < 3)) continue;
    const dates = list.map((r) => Number(r.day.slice(8))).sort((a, b) => a - b);
    const near = dates.at(-1) - dates[0] <= 6 || dates.every((d) => d <= 4 || d >= 27);
    if (!near) continue;
    const newest = list.reduce((a, b) => (a.day > b.day ? a : b));
    found.push({ who: newest.who, sort: newest.sort, amount: newest.amount, date: Number(newest.day.slice(8)), months: months.length, before: list.length > 1 ? list.filter((r) => r !== newest).reduce((a, b) => (a.day > b.day ? a : b)).amount : null });
  }
  return found.sort((a, b) => b.amount - a.amount);
}
