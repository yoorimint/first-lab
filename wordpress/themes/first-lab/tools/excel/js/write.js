// 표 → 엑셀 파일. 제목 줄 고정·거르기 단추·칸 너비·숫자와 날짜 모양까지
import { esc, zip } from '../../pdf/js/office.js';
import { isBlank, textOf } from './cells.js';
import { letter } from './table.js';

export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const PACK = 'http://schemas.openxmlformats.org/package/2006';
const MOST = 1048576; // 엑셀 한 시트의 줄 수

/** 시트 이름: 못 쓰는 글자를 빼고 31자까지, 겹치면 번호 */
export function sheetNames(names) {
  const used = new Set();
  return names.map((name) => {
    const base = String(name).normalize('NFC').replace(/[\\/:*?[\]\u0000-\u001f]/g, ' ').replace(/^'+|'+$/g, '').trim() || '시트';
    let out = base.slice(0, 31);
    for (let n = 2; used.has(out.toLowerCase()); n++) out = `${base.slice(0, 28 - String(n).length)} (${n})`;
    used.add(out.toLowerCase());
    return out;
  });
}

const wide = (text) => text.split('\n').reduce((most, line) => Math.max(most, [...line].reduce((n, c) => n + (c > '\u10ff' ? 2 : 1), 0)), 0);
const [PLAIN, HEAD, MARK] = [0, 1, 2]; // 바탕: 없음, 제목 줄, 노란 칸

/** 쓰는 모양을 모아 번호를 매김 */
function styleBook() {
  const forms = new Map([['General', 0]]);
  const list = [`${PLAIN}|0|0`];
  return {
    of(paint, z = 'General', wrap = false) {
      if (!forms.has(z)) forms.set(z, 163 + forms.size);
      const key = `${paint}|${forms.get(z)}|${wrap ? 1 : 0}`;
      const at = list.indexOf(key);
      return at >= 0 ? at : list.push(key) - 1;
    },
    xml: () => {
      const line = `<border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FFB8BDC9"/></${s}>`).join('')}<diagonal/></border>`;
      const fill = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
      const xf = (key) => {
        const [paint, form, wrap] = key.split('|').map(Number);
        const align = paint === HEAD ? '<alignment horizontal="center" vertical="center" wrapText="1"/>' : wrap ? '<alignment vertical="center" wrapText="1"/>' : '';
        return `<xf numFmtId="${form}" fontId="${paint === HEAD ? 1 : 0}" fillId="${paint ? paint + 1 : 0}" borderId="${paint === HEAD ? 1 : 0}" xfId="0"${form ? ' applyNumberFormat="1"' : ''}${paint ? ' applyFill="1"' : ''}${paint === HEAD ? ' applyFont="1" applyBorder="1"' : ''}${align ? ` applyAlignment="1">${align}</xf>` : '/>'}`;
      };
      const own = [...forms].slice(1);
      return `${XML}<styleSheet xmlns="${MAIN}">${own.length ? `<numFmts count="${own.length}">${own.map(([z, id]) => `<numFmt numFmtId="${id}" formatCode="${esc(z)}"/>`).join('')}</numFmts>` : ''}<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FFE3E9F6')}${fill('FFFFF1A8')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${line}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${list.length}">${list.map(xf).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    },
  };
}

function cellXml(cell, at, styles, paint) {
  if (isBlank(cell)) return paint ? `<c r="${at}" s="${styles.of(paint)}"/>` : '';
  if (typeof cell === 'number') return `<c r="${at}"${paint ? ` s="${styles.of(paint)}"` : ''}><v>${cell}</v></c>`;
  if (typeof cell === 'boolean') return `<c r="${at}" t="b"${paint ? ` s="${styles.of(paint)}"` : ''}><v>${cell ? 1 : 0}</v></c>`;
  if (typeof cell === 'object') return `<c r="${at}" s="${styles.of(paint, cell.z)}"><v>${cell.v}</v></c>`;
  const s = styles.of(paint, undefined, cell.includes('\n'));
  return `<c r="${at}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t xml:space="preserve">${esc(cell.slice(0, 32767).replace(/_x[\da-f]{4}_/gi, '_x005F$&'))}</t></is></c>`;
}

/** 시트 하나. head: 첫 줄이 제목(고정·거르기 단추), merges: 병합 자리 */
function sheetXml({ rows, head, marks, merges = [] }, styles) {
  if (rows.length > MOST) throw new Error(`엑셀은 한 시트에 ${MOST.toLocaleString('ko-KR')}줄까지만 돼요. 나누기로 나눠서 저장해 주세요`);
  const cols = rows.reduce((n, r) => Math.max(n, r.length), 1);
  const letters = Array.from({ length: cols }, (_, c) => letter(c));
  const width = Array(cols).fill(8);
  for (const [r, row] of rows.entries()) if (r < 2000) row.forEach((cell, c) => { if (!isBlank(cell)) width[c] = Math.min(46, Math.max(width[c], wide(textOf(cell)) + (head && r === 0 ? 5 : 2))); });
  const lines = rows.map((row, r) => {
    const marked = marks?.get(head ? r - 1 : r);
    const paint = (c) => (head && r === 0 ? HEAD : marked && (marked === 'all' || marked.includes(c)) ? MARK : PLAIN);
    let out = '';
    for (let c = 0; c < (marked || (head && !r) ? cols : row.length); c++) out += cellXml(row[c], letters[c] + (r + 1), styles, paint(c));
    return out ? `<row r="${r + 1}">${out}</row>` : '';
  });
  const last = letters.at(-1) + rows.length;
  return `${XML}<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0">${head ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${width.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${lines.join('')}</sheetData>${head && rows.length > 1 ? `<autoFilter ref="A1:${last}"/>` : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.map(([r1, c1, r2, c2]) => `<mergeCell ref="${letter(c1)}${r1 + 1}:${letter(c2)}${r2 + 1}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
}

/** sheets: [{ name, cols, rows, marks }] 또는 있는 그대로 [{ name, grid, merges }] → 파일(bytes) */
export function toXlsx(sheets) {
  const styles = styleBook();
  const names = sheetNames(sheets.map((s) => s.name));
  const bodies = sheets.map((s) => sheetXml(s.grid ? { rows: s.grid, merges: s.merges } : { rows: [s.cols, ...s.rows], head: true, marks: s.marks }, styles));
  const part = (i) => `xl/worksheets/sheet${i + 1}.xml`;
  const kind = (path, type) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${kind('xl/workbook.xml', 'sheet.main')}${kind('xl/styles.xml', 'styles')}${bodies.map((_, i) => kind(part(i), 'worksheet')).join('')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${definedNames(sheets, names)}</workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACK}/relationships">${names.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${rel(`rId${names.length + 1}`, 'styles', 'styles.xml')}</Relationships>`,
    'xl/styles.xml': styles.xml(),
    ...Object.fromEntries(bodies.map((xml, i) => [part(i), xml])),
  });
}

/** 거르기 단추 자리와, 인쇄할 때 쪽마다 되풀이할 제목 줄 */
function definedNames(sheets, names) {
  const list = sheets.flatMap((s, i) => {
    if (s.grid || !s.rows.length) return [];
    const at = `'${esc(names[i].replace(/'/g, "''"))}'!`;
    return [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${at}$A$1:$${letter(s.cols.length - 1)}$${s.rows.length + 1}</definedName>`, `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${at}$1:$1</definedName>`];
  });
  return list.length ? `<definedNames>${list.join('')}</definedNames>` : '';
}

/** 엑셀에서 열어도 한글이 안 깨지는 CSV */
export function toCsv(rows) {
  const one = (cell) => { const t = textOf(cell); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return `\ufeff${rows.map((row) => row.map(one).join(',')).join('\r\n')}\r\n`;
}
