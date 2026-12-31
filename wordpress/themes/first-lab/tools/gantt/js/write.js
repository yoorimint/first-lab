// 일정표 → 엑셀(날짜를 고치면 막대가 따라 움직임), 달력 파일(ICS). 화면 없음 (검사: tests/test_gantt_tool.mjs)
import { MAIN_SHEET, MEMO, memoRows } from './memo.js';
import { MAIN, OFFICE, PACK, XML } from '../../excel/js/write.js';
import { letter } from '../../excel/js/table.js';
import { esc, zip } from '../../pdf/js/office.js';
import { dayNo, holidayOf, iso, partsOf } from './dates.js';
import { tableOf } from './layout.js';
import { colorsOf, HEAD_BACK, INK, REST_BACK } from './look.js';

const argb = (hex) => `FF${hex.slice(1).toUpperCase()}`;
const START = dayNo(1899, 12, 30); // 엑셀이 날짜를 세는 첫날
const [DATE, PERCENT] = [164, 9];
const STYLES = {
  title: { size: 16, bold: true, line: false }, head: { back: HEAD_BACK, bold: true, align: 'center' }, rest: { back: HEAD_BACK, bold: true, align: 'center', text: '#b4260f' },
  name: { align: 'left' }, text: { align: 'center' }, date: { align: 'center', format: DATE }, percent: { align: 'center', format: PERCENT },
  groupname: { align: 'left', bold: true, back: '#f5f6f9' }, grouptext: { align: 'center', bold: true, back: '#f5f6f9' }, groupdate: { align: 'center', bold: true, back: '#f5f6f9', format: DATE }, grouppercent: { align: 'center', bold: true, back: '#f5f6f9', format: PERCENT },
  cell: { align: 'center' }, off: { align: 'center', back: REST_BACK }, small: { format: DATE, line: false }, note: { line: false, align: 'left', text: '#5b606b' },
};
const KEYS = Object.keys(STYLES);
const styleOf = (key) => KEYS.indexOf(key) + 1;
function stylesXml(colors) {
  const all = KEYS.map((key) => ({ back: '', text: INK, size: 10, line: true, align: 'left', format: 0, ...STYLES[key] }));
  const edge = ['left', 'right', 'top', 'bottom'].map((side) => `<${side} style="thin"><color rgb="FFB8BDC9"/></${side}>`).join('');
  const font = ({ text, bold, size }) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${argb(text)}"/><name val="맑은 고딕"/></font>`;
  const fill = ({ back }) => (back ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(back)}"/><bgColor indexed="64"/></patternFill></fill>` : '<fill><patternFill patternType="none"/></fill>');
  return `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="${DATE}" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="${all.length + 1}"><font><sz val="10"/><name val="맑은 고딕"/></font>${all.map(font).join('')}</fonts><fills count="${all.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${all.map(fill).join('')}</fills><borders count="2"><border/><border>${edge}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${all.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${all.map(({ line, align, format }, i) => `<xf numFmtId="${format}" fontId="${i + 1}" fillId="${i + 2}" borderId="${line ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center"${align === 'left' && line ? ' wrapText="1"' : ''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${colors.length}">${colors.map((color) => `<dxf><fill><patternFill patternType="solid"><fgColor rgb="${argb(color)}"/><bgColor rgb="${argb(color)}"/></patternFill></fill></dxf>`).join('')}</dxfs></styleSheet>`;
}

const [WHO, FROM, TO, DAYS, DONE, FIRST] = [1, 2, 3, 4, 5, 6]; // 칸 차례: 추진 내용, 담당, 시작, 끝, 일수, 진행, 그 뒤로 막대 칸
const TOP = 6; // 첫 일정의 줄. 4·5줄은 칸마다의 첫날·끝날(숨김)
const HOLIDAYS = '쉬는 날';
export async function toXlsx(plan) {
  const { unit, columns, groups, rows } = tableOf(plan);
  const palette = [];
  const dxf = (color) => { if (!palette.includes(color)) palette.push(color); return palette.indexOf(color); };
  const place = new Map(rows.map(({ id }, i) => [id, TOP + i]));
  const { y: y1 } = partsOf(columns[0].from);
  const { y: y2 } = partsOf(columns.at(-1).to);
  const rests = []; // 다음 해까지: 엑셀에서 일정을 뒤로 밀 수 있게
  for (let day = dayNo(y1, 1, 1); day <= dayNo(y2 + 1, 12, 31); day += 1) if (holidayOf(day)) rests.push([day, holidayOf(day)]);
  const holidays = `'${HOLIDAYS}'!$A$2:$A$${rests.length + 1}`;
  const isSix = plan.isWork === 'six'; // 11: 일요일만 쉼
  const [workday, networkdays] = isSix ? [(a, n) => `WORKDAY.INTL(${a},${n},11,${holidays})`, (a, b) => `NETWORKDAYS.INTL(${a},${b},11,${holidays})`] : [(a, n) => `WORKDAY(${a},${n},${holidays})`, (a, b) => `NETWORKDAYS(${a},${b},${holidays})`];
  const cell = (c, r, key, inner = '', type = '') => `<c r="${letter(c)}${r}" s="${styleOf(key)}"${type}${inner ? `>${inner}</c>` : '/>'}`;
  const text = (c, r, key, value) => cell(c, r, key, value ? `<is><t xml:space="preserve">${esc(value)}</t></is>` : '', value ? ' t="inlineStr"' : '');
  const number = (c, r, key, value, formula = '') => cell(c, r, key, `${formula ? `<f>${esc(formula)}</f>` : ''}<v>${value}</v>`);
  const line = (r, cells, height, more = '') => `<row r="${r}" ht="${height}" customHeight="1"${more}>${cells.join('')}</row>`;
  const kidsOf = (i) => { let end = i + 1; while (rows[end]?.kind === 'job') end += 1; return end > i + 1 ? [TOP + i + 1, TOP + end - 1] : null; };
  const rowCells = (row, i) => {
    const r = TOP + i;
    const isHead = row.kind === 'head';
    const kids = isHead && kidsOf(i);
    const kind = (key) => (isHead ? `group${key}` : key);
    const front = place.get(row.after);
    const range = (c) => `${letter(c)}${kids[0]}:${letter(c)}${kids[1]}`;
    const start = kids ? `MIN(${range(FROM)})` : front ? (plan.isWork ? workday(`${letter(TO)}${front}`, 1) : `${letter(TO)}${front}+1`) : '';
    const n = row.days ?? 0;
    const end = kids ? `MAX(${range(TO)})` : front ? (plan.isWork ? workday(`${letter(FROM)}${r}-1`, n) : `${letter(FROM)}${r}+${n - 1}`) : '';
    const days = plan.isWork ? `MAX(1,${networkdays(`${letter(FROM)}${r}`, `${letter(TO)}${r}`)})` : `${letter(TO)}${r}-${letter(FROM)}${r}+1`;
    const long = `(${range(TO)}-${range(FROM)}+1)`;
    return [
      text(0, r, kind('name'), row.name), text(WHO, r, kind('text'), row.who ?? ''),
      ...(row.start === undefined ? [FROM, TO, DAYS, DONE].map((c) => cell(c, r, kind('text'))) : [
        number(FROM, r, kind('date'), row.start - START, start), number(TO, r, kind('date'), row.end - START, end), number(DAYS, r, kind('text'), n, days),
        number(DONE, r, kind('percent'), (row.done ?? 0) / 100, kids ? `SUMPRODUCT(${long}*${range(DONE)})/SUMPRODUCT(${long})` : ''),
      ]),
      ...columns.map(({ isRest }, k) => cell(FIRST + k, r, isRest ? 'off' : 'cell')),
    ];
  };
  const last = letter(FIRST + columns.length - 1);
  const [from, to] = [`${letter(FIRST)}$4`, `${letter(FIRST)}$5`];
  const rules = rows.flatMap((row, i) => {
    if (row.start === undefined) return [];
    const r = TOP + i;
    const [a, b, done] = [FROM, TO, DONE].map((c) => `$${letter(c)}${r}`);
    const { deep, bar } = colorsOf(row, plan.color);
    const isHead = row.kind === 'head';
    const say = (formula, color, priority) => `<cfRule type="expression" dxfId="${dxf(color)}" priority="${priority}"><formula>${esc(formula)}</formula></cfRule>`;
    return [`<conditionalFormatting sqref="${letter(FIRST)}${r}:${last}${r}">${isHead ? '' : say(`AND(${done}>0,${a}<=${to},${a}+(${b}-${a}+1)*${done}-1>=${from})`, deep, i * 2 + 1)}${say(`AND(${a}<=${to},${b}>=${from})`, isHead ? deep : bar, i * 2 + 2)}</conditionalFormatting>`];
  });
  const heads = ['추진 내용', '담당', '시작', '끝', plan.isWork ? '근무일' : '일수', '진행'];
  const lines = [
    line(1, [text(0, 1, 'title', plan.title || '추진일정표')], 32),
    line(2, [...heads.map((name, c) => text(c, 2, 'head', name)), ...columns.map((_, k) => text(FIRST + k, 2, 'head', groups.find(({ at }) => at === k)?.label ?? ''))], 20),
    line(3, [...heads.map((_, c) => cell(c, 3, 'head')), ...columns.map(({ label, isRest }, k) => text(FIRST + k, 3, isRest ? 'rest' : 'head', label))], 20),
    line(4, columns.map(({ from: day }, k) => number(FIRST + k, 4, 'small', day - START)), 15, unit === 'week' ? '' : ' hidden="1"'),
    line(5, columns.map(({ to: day }, k) => number(FIRST + k, 5, 'small', day - START)), 15, ' hidden="1"'),
    ...rows.map((row, i) => line(TOP + i, rowCells(row, i), 22)),
  ];
  const merge = [`A1:${last}1`, ...heads.map((_, c) => `${letter(c)}2:${letter(c)}3`), ...groups.filter(({ count }) => count > 1).map(({ at, count }) => `${letter(FIRST + at)}2:${letter(FIRST + at + count - 1)}2`)];
  const wide = { day: 3.6, week: 4.6, month: 5.6, quarter: 8 }[unit];
  const nameWide = Math.min(46, Math.max(16, ...rows.map(({ name }) => [...name].reduce((n, ch) => n + (ch > '\u00ff' ? 2.1 : 1.1), 2))));
  const col = (c, width, to2 = c) => `<col min="${c + 1}" max="${to2 + 1}" width="${width}" customWidth="1"/>`;
  const sheet = `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="5" topLeftCell="B6" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${col(0, nameWide)}${col(WHO, 11)}${col(FROM, 11.5, TO)}${col(DAYS, 8)}${col(DONE, 7).replace('/>', plan.shows.done ? '/>' : ' hidden="1"/>')}${col(FIRST, wide, FIRST + columns.length - 1)}</cols><sheetData>${lines.join('')}</sheetData><mergeCells count="${merge.length}">${merge.map((at) => `<mergeCell ref="${at}"/>`).join('')}</mergeCells>${rules.join('')}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const second = `${XML}<worksheet xmlns="${MAIN}"><cols>${col(0, 13)}${col(1, 26)}</cols><sheetData>${line(1, [text(0, 1, 'head', '날짜'), text(1, 1, 'head', '이름')], 20)}${rests.map(([day, name], i) => line(i + 2, [number(0, i + 2, 'date', day - START), text(1, i + 2, 'name', name)], 18)).join('')}</sheetData></worksheet>`;
  const third = `${XML}<worksheet xmlns="${MAIN}"><sheetData>${memoRows(plan).map((row, i) => line(i + 1, row.map((words, c) => text(c, i + 1, 'name', words)), 18)).join('')}</sheetData></worksheet>`;
  const kind = (path, type) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${kind('xl/workbook.xml', 'sheet.main')}${kind('xl/worksheets/sheet1.xml', 'worksheet')}${kind('xl/worksheets/sheet2.xml', 'worksheet')}${kind('xl/worksheets/sheet3.xml', 'worksheet')}${kind('xl/styles.xml', 'styles')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${MAIN_SHEET}" sheetId="1" r:id="rId1"/><sheet name="${HOLIDAYS}" sheetId="2" r:id="rId3"/><sheet name="${MEMO}" sheetId="3" state="hidden" r:id="rId4"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${MAIN_SHEET}'!$A:$A,'${MAIN_SHEET}'!$2:$3</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'worksheet', 'worksheets/sheet1.xml')}${rel('rId2', 'styles', 'styles.xml')}${rel('rId3', 'worksheet', 'worksheets/sheet2.xml')}${rel('rId4', 'worksheet', 'worksheets/sheet3.xml')}</Relationships>`,
    'xl/styles.xml': stylesXml(palette),
    'xl/worksheets/sheet1.xml': sheet,
    'xl/worksheets/sheet2.xml': second,
    'xl/worksheets/sheet3.xml': third,
  });
}

/** 휴대폰·구글 달력에 넣는 파일. 일정마다 종일 일정 하나 */
export function toIcs(plan) {
  const day = (no) => iso(no).replace(/-/g, '');
  const clean = (text) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, ' ');
  const fold = (line) => { const out = []; let now = ''; for (const c of line) { if (new TextEncoder().encode(now + c).length > 73) { out.push(now); now = ' '; } now += c; } return [...out, now].join('\r\n'); }; // 한 줄은 75바이트까지가 규격
  const events = plan.jobs.filter(({ kind }) => kind === 'job').flatMap(({ id, name, who, start, end }) => ['BEGIN:VEVENT', `UID:${id}@gantt`, `DTSTAMP:${day(start)}T000000Z`, `DTSTART;VALUE=DATE:${day(start)}`, `DTEND;VALUE=DATE:${day(end + 1)}`, `SUMMARY:${clean(name)}`, ...(who ? [`DESCRIPTION:${clean(`담당: ${who}`)}`] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT']);
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//gantt//KO', ...(plan.title ? [`X-WR-CALNAME:${clean(plan.title)}`] : []), ...events, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
