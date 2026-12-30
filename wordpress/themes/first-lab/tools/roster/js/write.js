// 근무표 → 엑셀(색·합계 식까지), 휴대폰 달력 파일(ICS). 화면 없음 (검사: tests/test_roster_tool.mjs)
import { MAIN, OFFICE, PACK, XML } from '../../excel/js/write.js';
import { letter } from '../../excel/js/table.js';
import { esc, zip } from '../../pdf/js/office.js';
import { WEEK } from './days.js';
import { AWAY, BLUE, HUES, RED, REST } from './look.js';
import { countRow, lengthOf, OFF, ON_RED, printed, sumIn, sumsOf, TOTAL } from './rules.js';

const argb = (hex) => `FF${hex.slice(1).toUpperCase()}`;
/** 칸 모양: 이름마다 { back, text, bold, size, line } → styles.xml */
function book(looks) {
  const keys = Object.keys(looks);
  const all = keys.map((key) => ({ back: '#ffffff', text: '#17191e', size: 10, line: true, ...looks[key] }));
  const edge = ['left', 'right', 'top', 'bottom'].map((side) => `<${side} style="thin"><color rgb="FFB8BDC9"/></${side}>`).join('');
  return {
    of: (key) => keys.indexOf(key) + 1,
    xml: `${XML}<styleSheet xmlns="${MAIN}"><fonts count="${all.length + 1}"><font><sz val="10"/><name val="맑은 고딕"/></font>${all.map(({ text, bold, size }) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${argb(text)}"/><name val="맑은 고딕"/></font>`).join('')}</fonts><fills count="${all.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${all.map(({ back }) => `<fill><patternFill patternType="solid"><fgColor rgb="${argb(back)}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="2"><border/><border>${edge}<diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${all.length + 1}"><xf/>${all.map(({ line }, i) => `<xf numFmtId="0" fontId="${i + 1}" fillId="${i + 2}" borderId="${line ? 1 : 0}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" shrinkToFit="1"/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
}

/** 다시 넣었을 때 규칙과 신청까지 살아나게, 엑셀 안에 넣어 두는 시트 (칸 하나에 3만 자까지) */
export const KEPT = '근무표 설정';
const keptSheet = (text) => `${XML}<worksheet xmlns="${MAIN}"><sheetData>${(text.match(/[\s\S]{1,30000}/g) ?? []).map((part, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(part)}</t></is></c></row>`).join('')}</sheetData></worksheet>`;

/** 가로 한 장에 맞춰 인쇄되는 엑셀. 근무 수와 날마다의 사람 수는 식이라 고치면 다시 셈 */
export function toXlsx({ title, plan, rows, days, names = plan.people.map(({ name }) => name), kept = '' }) {
  const { shifts, people } = plan;
  const style = book({
    title: { size: 16, bold: true, line: false }, head: { back: '#eef1f7', bold: true }, red: { back: '#fdeceb', text: RED, bold: true }, sat: { back: '#fdeceb', text: BLUE, bold: true },
    name: { bold: true }, sum: {}, note: { line: false }, off: REST, away: AWAY, ...Object.fromEntries(HUES.map((hue, i) => [`hue${i}`, { ...hue, bold: true }])),
  });
  const [first, last] = [letter(1), letter(days.length)];
  const [top, bottom] = [4, 3 + people.length];
  const text = (c, r, value, key) => `<c r="${letter(c)}${r}" s="${style.of(key)}"${value ? ` t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>` : '/>'}`;
  const number = (c, r, value, key) => `<c r="${letter(c)}${r}" s="${style.of(key)}"><v>${value}</v></c>`;
  const formula = (c, r, code, value) => `<c r="${letter(c)}${r}" s="${style.of('sum')}"><f>${esc(code)}</f><v>${value}</v></c>`;
  const line = (r, cells, height) => `<row r="${r}" ht="${height}" customHeight="1">${cells.join('')}</row>`;
  const headKey = ({ week, holiday, isRed }) => (holiday || week === 0 ? 'red' : week === 6 && isRed ? 'sat' : 'head');
  const keyOf = (value) => { const one = shifts.find(({ code }) => code === value); return one ? `hue${one.hue % HUES.length}` : !value || value === OFF ? 'off' : 'away'; };
  const quote = (code) => `"${code.replace(/"/g, '""')}"`;
  const counts = sumsOf(plan);
  const reds = days.flatMap(({ isRed }, d) => (isRed ? [d] : []));
  const sumCode = (code, i, r) => {
    if (code === TOTAL) return `SUM(${letter(days.length + 1)}${r}:${letter(days.length + i)}${r})`;
    if (code === ON_RED) return reds.flatMap((d) => shifts.map((one) => `COUNTIF(${letter(d + 1)}${r},${quote(one.code)})`)).join('+') || '0';
    return `COUNTIF(${first}${r}:${last}${r},${quote(code)})`;
  };
  const lines = [
    line(1, [text(0, 1, title, 'title')], 30),
    line(2, [text(0, 2, '이름', 'head'), ...days.map((day, d) => number(d + 1, 2, day.day, headKey(day))), ...counts.map((code, i) => text(days.length + 1 + i, 2, code, 'head'))], 20),
    line(3, [text(0, 3, '', 'head'), ...days.map((day, d) => text(d + 1, 3, WEEK[day.week], headKey(day))), ...counts.map((_, i) => text(days.length + 1 + i, 3, '', 'head'))], 18),
    ...people.map((_, p) => line(top + p, [text(0, top + p, names[p], 'name'), ...rows[p].map((value, d) => text(d + 1, top + p, printed(value, plan), keyOf(value))), ...counts.map((code, i) => formula(days.length + 1 + i, top + p, sumCode(code, i, top + p), sumIn(countRow(rows[p], plan, days), code)))], 22)),
    ...shifts.map(({ code, name }, i) => { const r = bottom + 2 + i; return line(r, [text(0, r, `${name} 인원`, 'head'), ...days.map((_, d) => formula(d + 1, r, `COUNTIF(${letter(d + 1)}${top}:${letter(d + 1)}${bottom},${quote(code)})`, rows.filter((row) => row[d] === code).length))], 18); }),
    ...shifts.map((one, i) => { const r = bottom + 3 + shifts.length + i; return line(r, [text(0, r, one.code, 'head'), text(1, r, `${one.name} ${one.start}~${one.end}`, 'note')], 18); }),
  ];
  const merge = [`A1:${letter(days.length + counts.length)}1`, 'A2:A3', ...counts.map((_, i) => `${letter(days.length + 1 + i)}2:${letter(days.length + 1 + i)}3`), ...shifts.map((_, i) => `B${bottom + 3 + shifts.length + i}:K${bottom + 3 + shifts.length + i}`)];
  const sheet = `${XML}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="13" customWidth="1"/><col min="2" max="${days.length + 1}" width="4.2" customWidth="1"/><col min="${days.length + 2}" max="${days.length + 1 + counts.length}" width="5" customWidth="1"/></cols><sheetData>${lines.join('')}</sheetData><mergeCells count="${merge.length}">${merge.map((at) => `<mergeCell ref="${at}"/>`).join('')}</mergeCells><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const kind = (path, type) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${kind('xl/workbook.xml', 'sheet.main')}${kind('xl/worksheets/sheet1.xml', 'worksheet')}${kind('xl/worksheets/sheet2.xml', 'worksheet')}${kind('xl/styles.xml', 'styles')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="근무표" sheetId="1" r:id="rId1"/><sheet name="${KEPT}" sheetId="2" state="veryHidden" r:id="rId3"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'근무표'!$A:$A,'근무표'!$2:$3</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'worksheet', 'worksheets/sheet1.xml')}${rel('rId2', 'styles', 'styles.xml')}${rel('rId3', 'worksheet', 'worksheets/sheet2.xml')}</Relationships>`,
    'xl/styles.xml': style.xml,
    'xl/worksheets/sheet1.xml': sheet,
    'xl/worksheets/sheet2.xml': keptSheet(kept),
  });
}

/** 한 사람의 근무 → 휴대폰·구글 달력에 넣는 파일. 시각은 그 기기의 시각 */
export function toIcs({ name, plan, row, days }) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (time) => { const t = new Date(time); return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`; };
  const clean = (text) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, ' ');
  const events = row.flatMap((value, d) => {
    const one = plan.shifts.find(({ code }) => code === value);
    if (!one) return [];
    const from = Date.parse(`${days[d].key}T${one.start}:00Z`);
    return ['BEGIN:VEVENT', `UID:${days[d].key}-${encodeURIComponent(name).replace(/%/g, '')}@roster`, `DTSTAMP:${days[d].key.replace(/-/g, '')}T000000Z`, `DTSTART:${stamp(from)}`, `DTEND:${stamp(from + lengthOf(one) * 60000)}`, `SUMMARY:${clean(one.name)}`, 'END:VEVENT'];
  });
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//roster//KO', ...events, 'END:VCALENDAR'].join('\r\n')}\r\n`;
}
