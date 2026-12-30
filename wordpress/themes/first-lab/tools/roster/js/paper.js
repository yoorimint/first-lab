// 근무표 → 가로 A4 (PDF·그림), 사람마다 한 달 달력. 그릴 것 목록만 만들고 그리기는 chat/js/paper.js
import { WEEK } from './days.js';
import { BLUE, hueOf, RED } from './look.js';
import { countDay, countRow, needOf, OFF, printed, sumIn, sumsOf } from './rules.js';

export const WIDE = { width: 842, height: 595 };
export const CARD = { width: 360, height: 420 };
const INK = '#17191e';
const LINE = '#b8bdc9';
const SIDE = 24;
const SIGN = 52; // 결재 칸 너비
const rect = (x, y, w, h, fill, stroke) => ({ op: 'rect', x, y, w, h, fill, ...(stroke ? { stroke } : {}) });
/** 칸 가운데에 글. 넘치면 글씨를 줄임 */
function words(measure, text, x, y, w, h, { size, bold = false, color = INK, left = false }) {
  const full = measure(text, size, bold);
  const fit = Math.min(size, (size * (w - 2)) / Math.max(full, 1));
  const width = (full * fit) / size;
  return { op: 'text', text, x: left ? x : x + (w - width) / 2, y: y + h / 2 + fit * 0.36, size: fit, bold, color, width };
}
const dayColor = ({ week, holiday, isRed }) => (holiday || week === 0 ? RED : week === 6 && isRed ? BLUE : INK);

/** 그림으로 저장할 때: 그린 데까지만 남긴 크기 */
export const trim = (ops) => ({ width: WIDE.width, height: Math.ceil(Math.max(...ops.map(({ y, h = 0 }) => y + h))) + SIDE - 6 });
/** 한 달 표 → 쪽들. 사람이 많으면 쪽을 나눔. isWall: 벽에 붙이는 종이라 줄과 글씨를 키워 한 장을 채움, sign: 결재 칸 이름들 */
export function tablePages({ title, plan, rows, days, names = plan.people.map(({ name }) => name) }, measure, { isWall = false, sign = [] } = {}) {
  const { shifts, people } = plan;
  const counts = sumsOf(plan);
  const [name, sum] = [62, plan.rules.isBlank ? 32 : 19];
  const cell = (WIDE.width - SIDE * 2 - name - sum * counts.length) / days.length;
  const [top, head] = [sign.length ? 82 : 58, 30];
  const isPlain = plan.rules.isBlank && days.every((day, d) => shifts.every(({ code }) => countDay(rows, d, code) === needOf(plan, day, code))); // 날마다 '1' 만 늘어서는 줄은 뺌
  const times = isWall ? 20 : 0;
  const room = WIDE.height - top - head - SIDE - (isPlain ? 0 : shifts.length * 14) - times - 8;
  const signs = sign.length * SIGN;
  const tall = Math.max(14, Math.min(isWall ? 62 : 26, room / Math.max(1, Math.min(people.length, Math.floor(room / 14)))));
  const per = Math.max(1, Math.floor(room / tall));
  const size = Math.min(17, Math.max(9.5, tall * 0.42));
  const pages = [];
  for (let from = 0; from < people.length; from += per) {
    const ops = [];
    const box = (x, y, w, h, fill, text, how) => { ops.push(rect(x, y, w, h, LINE), rect(x + 0.4, y + 0.4, w - 0.4, h - 0.4, fill)); if (text) ops.push(words(measure, text, x, y, w, h, how)); };
    ops.push(words(measure, title, SIDE, sign.length ? 34 : 22, WIDE.width - SIDE * 2 - signs, 26, { size: 18, bold: true }));
    sign.forEach((who, i) => { const x = WIDE.width - SIDE - signs + i * SIGN; box(x, 18, SIGN, 16, '#eef1f7', who, { size: 10 }); box(x, 34, SIGN, 40, '#fff'); });
    if (signs) ops.push(rect(WIDE.width - SIDE, 18, 0.5, 56, LINE), rect(WIDE.width - SIDE - signs, 74, signs + 0.5, 0.5, LINE));
    if (people.length > per) ops.push(words(measure, `${from / per + 1} / ${Math.ceil(people.length / per)}`, sign.length ? SIDE : WIDE.width - SIDE - 60, 26, 60, 20, { size: 10 }));
    box(SIDE, top, name, head, '#eef1f7', '이름', { size: 10, bold: true });
    days.forEach((day, d) => {
      const x = SIDE + name + d * cell;
      ops.push(rect(x, top, cell, head, LINE), rect(x + 0.4, top + 0.4, cell - 0.4, head - 0.4, day.isRed ? '#fdeceb' : '#eef1f7'));
      ops.push(words(measure, String(day.day), x, top + 2, cell, 14, { size: 12, bold: true, color: dayColor(day) }), words(measure, WEEK[day.week], x, top + 15, cell, 12, { size: 9.5, color: dayColor(day) }));
    });
    counts.forEach((code, i) => box(SIDE + name + days.length * cell + i * sum, top, sum, head, '#eef1f7', code, { size: 9, bold: true }));
    people.slice(from, from + per).forEach((_, i) => {
      const y = top + head + i * tall;
      const row = rows[from + i];
      const count = countRow(row, plan, days);
      box(SIDE, y, name, tall, '#fff', names[from + i], { size: Math.min(15, size), bold: true });
      row.forEach((value, d) => { const { back, text } = hueOf(value, shifts, OFF); box(SIDE + name + d * cell, y, cell, tall, value === OFF && days[d].isRed ? '#fdf6f5' : back, printed(value, plan), { size, bold: value !== OFF, color: text }); });
      counts.forEach((code, c) => box(SIDE + name + days.length * cell + c * sum, y, sum, tall, '#fff', String(sumIn(count, code)), { size: Math.min(13, size) }));
    });
    const under = top + head + Math.min(per, people.length - from) * tall + 6;
    if (isWall) ops.push(words(measure, shifts.map((one) => `${one.code === one.name ? '' : `${one.code} `}${one.name} ${one.start}~${one.end}`).join('     '), SIDE, under + (isPlain ? 0 : shifts.length * 14), WIDE.width - SIDE * 2, times, { size: 13, bold: true, left: true }));
    if (!isPlain) shifts.forEach((one, i) => {
      const y = under + i * 14;
      ops.push(words(measure, isWall ? `${one.name} 인원` : `${one.name} ${one.start}~${one.end}`, SIDE, y, name, 13, { size: 8, left: true }));
      days.forEach((day, d) => { const n = countDay(rows, d, one.code); ops.push(words(measure, String(n), SIDE + name + d * cell, y, cell, 13, { size: 9.5, bold: n < needOf(plan, day, one.code), color: n < needOf(plan, day, one.code) ? RED : '#5b6170' })); });
    });
    const end = SIDE + name + days.length * cell + counts.length * sum;
    const tallest = Math.min(per, people.length - from) * tall;
    ops.push(rect(end, top, 0.5, head + tallest, LINE), rect(SIDE, top + head + tallest, end - SIDE + 0.5, 0.5, LINE)); // 오른쪽과 아래 끝 줄
    pages.push(ops);
  }
  return pages;
}

/** 한 사람의 한 달 달력 (카톡으로 보내는 그림) */
export function cardOf({ month, name, plan, row, days }, measure) {
  const ops = [rect(0, 0, CARD.width, 62, BLUE), words(measure, `${name} ${month}월 근무`, 16, 12, CARD.width - 32, 38, { size: 21, bold: true, color: '#ffffff' })];
  const w = (CARD.width - 24) / 7;
  WEEK.forEach((text, i) => ops.push(words(measure, text, 12 + i * w, 68, w, 20, { size: 11, bold: true, color: i === 0 ? RED : i === 6 ? BLUE : INK })));
  const weeks = Math.ceil((days[0].week + days.length) / 7);
  const h = Math.min(58, 284 / weeks);
  days.forEach((day, d) => {
    const n = days[0].week + d;
    const [x, y] = [12 + (n % 7) * w, 92 + Math.floor(n / 7) * h];
    const value = row[d];
    const { back, text } = hueOf(value, plan.shifts, OFF);
    ops.push(rect(x + 1, y + 1, w - 2, h - 2, value === OFF ? '#f4f5f8' : back), words(measure, String(day.day), x + 5, y + 3, 16, 13, { size: 9.5, color: value === OFF || !value ? dayColor(day) : text, left: true }), ...(printed(value, plan) ? [words(measure, value, x + 2, y + 13, w - 4, h - 16, { size: 19, bold: value !== OFF, color: text })] : []));
  });
  const { by, off } = countRow(row, plan, days);
  ops.push(words(measure, [...plan.shifts.filter(({ code }) => by[code]).map((one) => `${one.name} ${by[one.code]}번`), ...(plan.rules.isBlank ? [] : [`쉬는 날 ${off}일`])].join('  ·  '), 12, 382, CARD.width - 24, 16, { size: 12, bold: true }));
  ops.push(words(measure, plan.shifts.filter(({ code }) => by[code]).map((one) => `${one.code} ${one.start}~${one.end}`).join('   '), 12, 398, CARD.width - 24, 14, { size: 10, color: '#5b6170' }));
  return ops;
}
