// 일정표 → 한글 문서의 표 (rhwp). 기간 칸을 색으로 칠함
import { blankHwp, newHwpFile } from '../../hwp/js/engine.js';
import { cellsOf } from './columns.js';
import { tableOf } from './layout.js';
import { colorsOf, REST_BACK } from './look.js';
import { isOff, isPoint } from './plan.js';

const MM = 283.465; // 1mm = 283.465 HWPUNIT
const LINE = { type: 1, width: 1, color: '#7d838f' };
const EDGES = { borderLeft: LINE, borderRight: LINE, borderTop: LINE, borderBottom: LINE };
const SIDE_MM = { who: 17, span: 25, done: 12 };
const [TALL, WIDE] = [170, 257]; // 여백 20mm 를 뺀 A4 세로·가로의 너비
const NAME_MM = 42;
const NARROW = { day: 4.2, week: 5.4, month: 7, quarter: 11 };
const ROW = Math.round(7 * MM); // 줄 높이. 칸 속성으로 줘야 표 전체 높이까지 맞음 (resizeTableCells 의 heightDelta 는 마지막 줄을 늘려 놓음)

/** 칸 너비(mm)들과, 가로로 놓을지 */
export function widthsFor({ unit, columns, sides }) {
  const fixed = sides.slice(1).reduce((n, { id }) => n + SIDE_MM[id], 0);
  const isWide = NAME_MM + fixed + columns.length * NARROW[unit] > TALL;
  const all = isWide ? WIDE : TALL;
  const cell = Math.min(14, (all - NAME_MM - fixed) / columns.length);
  const name = Math.min(75, all - fixed - cell * columns.length);
  return { isWide, widths: [name, ...sides.slice(1).map(({ id }) => SIDE_MM[id]), ...columns.map(() => cell)] };
}

/** end: 'hwp' | 'hwpx' → 파일의 바이트 */
export async function toHwp(plan, end, { load, rest = async () => {} } = {}) {
  const table = tableOf(plan);
  const { columns, groups, rows, sides, unit } = table;
  const title = plan.title || '추진일정표';
  const { isWide, widths } = widthsFor(table);
  const words = [title, ...rows.flatMap((row) => sides.map((side) => side.of(row))), ...columns.map(({ label }) => label), ...groups.map(({ label }) => label), ...sides.map((side) => side.title), '◆'].join('');
  const doc = await blankHwp(words, load);
  const call = (name, ...args) => JSON.parse(doc[name](...args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg))) || '{}');
  try {
    const margin = Math.round(20 * MM);
    call('setPageDef', 0, { ...JSON.parse(doc.getPageDef(0)), landscape: isWide, marginLeft: margin, marginRight: margin, marginTop: margin, marginBottom: margin, marginHeader: 0, marginFooter: 0 });
    const wide = sides.length + columns.length;
    const HEADS = unit === 'week' && widths.at(-1) >= 6.4 ? 3 : 2; // 자리가 되면 그 주의 첫날도
    call('insertText', 0, 0, 0, title);
    call('insertParagraph', 0, 1);
    const { paraIdx: at, controlIdx: no } = call('createTableEx', { sectionIdx: 0, paraIdx: 1, charOffset: 0, rowCount: rows.length + HEADS, colCount: wide, treatAsChar: false });
    const one = JSON.parse(doc.getCellProperties(0, at, no, 0));
    call('applyCharFormat', 0, 0, 0, title.length, { bold: true, fontSize: 1600 });
    call('applyParaFormat', 0, 0, { alignment: 'center', spacingAfter: 12 });
    call('resizeTableCells', 0, at, no, Array.from({ length: (rows.length + HEADS) * wide }, (_, cellIdx) => ({ cellIdx, widthDelta: Math.round(widths[cellIdx % wide] * MM) - one.width, heightDelta: 0 })));
    call('beginBatch');
    const put = (r, c, text, { size = 1000, bold = false, align = 'center', color = '#000000', back = '' } = {}) => {
      const cell = r * wide + c;
      if (text) {
        call('insertTextInCell', 0, at, no, cell, 0, 0, text);
        call('applyCharFormatInCell', 0, at, no, cell, 0, 0, [...text].length, { fontSize: size, bold, textColor: color });
        call('applyParaFormatInCell', 0, at, no, cell, 0, { alignment: align, lineSpacing: 120, lineSpacingType: 'Percent' });
      }
      const pad = Math.round((c < sides.length ? 1 : 0.1) * MM);
      call('setCellProperties', 0, at, no, cell, { ...EDGES, height: ROW, verticalAlign: 1, applyInnerMargin: true, paddingLeft: pad, paddingRight: pad, paddingTop: 0, paddingBottom: 0, ...(r < HEADS && { isHeader: true }), ...(back && { fillType: 'solid', fillColor: back }) });
    };
    const HEAD = { bold: true, back: '#e8edf7' };
    const small = unit === 'day' ? 700 : unit === 'week' ? 800 : 900;
    sides.forEach((side, c) => { put(0, c, side.title, HEAD); for (let r = 1; r < HEADS; r += 1) put(r, c, '', HEAD); });
    columns.forEach(({ label, sub, isRest }, k) => {
      if (HEADS === 3) put(2, sides.length + k, sub, { back: HEAD.back, size: 700 });
      put(0, sides.length + k, groups.find((group) => group.at === k)?.label ?? '', HEAD);
      put(1, sides.length + k, unit === 'quarter' ? label : label.replace(/월$/, ''), { ...HEAD, size: small, color: isRest ? '#c4291c' : '#000000' });
    });
    for (const [i, row] of rows.entries()) {
      const isHead = row.kind === 'head';
      const r = i + HEADS;
      sides.forEach((side, c) => put(r, c, side.of(row), { bold: isHead, align: side.align, size: side.id === 'name' ? 1000 : 900, back: isHead ? '#f3f5f9' : '' }));
      const spot = row.start === undefined ? { from: -1, to: -2 } : cellsOf(columns, row);
      const { deep, bar } = colorsOf(row, plan.color);
      const isMark = isPoint(row, unit);
      columns.forEach((column, k) => {
        const isOn = k >= spot.from && k <= spot.to && !isOff(column, row, plan.isWork);
        put(r, sides.length + k, isOn && isMark ? '◆' : '', { color: deep, back: isOn && !isMark ? (isHead ? deep : bar) : column.isRest ? REST_BACK : '' });
      });
      if (i % 8 === 7) await rest(i / rows.length);
    }
    call('setTableProperties', 0, at, no, { pageBreak: 1, repeatHeader: true });
    call('endBatch');
    for (const { at: from, count } of [...groups].reverse()) if (count > 1) call('mergeTableCells', 0, at, no, 0, sides.length + from, 0, sides.length + from + count - 1);
    for (let c = sides.length - 1; c >= 0; c -= 1) call('mergeTableCells', 0, at, no, 0, c, HEADS - 1, c);
    return await newHwpFile(doc, end);
  } finally { doc.free(); }
}
