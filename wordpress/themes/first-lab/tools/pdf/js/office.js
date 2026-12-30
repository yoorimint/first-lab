// 워드·엑셀·파워포인트 파일 만들기 (꼭 필요한 조각만 직접 씀)
import { zipLib } from './libs.js';
import { asNumber, toGrid } from './text.js';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
// eslint-disable-next-line no-control-regex
export const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const rels = (list) => `${XML}<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${OD}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const types = (overrides) => `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>${overrides.map(([part, type]) => `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('')}</Types>`;

export async function zip(files) {
  const { zipSync, strToU8 } = await zipLib();
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, data]) => {
    const packed = /\.(jpg|png|pdf|zip)$/.test(name);
    return [name, [typeof data === 'string' ? strToU8(data) : data, { level: packed ? 0 : 6 }]];
  })));
}

/** pages: [{ width, paragraphs: [{cells, size, gap}] }] */
export function docx(pages) {
  const run = (text, size) => `<w:r><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic"/><w:sz w:val="${Math.max(12, Math.round(size * 2))}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const body = pages.map(({ paragraphs }, n) => {
    const out = [];
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if (p.cells.length > 1) { // 칸이 나뉜 줄이 이어지면 표로
        const rows = [];
        while (paragraphs[i]?.cells.length > 1) rows.push(paragraphs[i++]);
        i--;
        const grid = toGrid(rows.map((r) => r.cells));
        const cols = grid[0].length;
        const line = (side) => `<w:${side} w:val="single" w:sz="4" w:color="999999"/>`;
        out.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol/>'.repeat(cols)}</w:tblGrid>${grid.map((row, r) => `<w:tr>${row.map((text) => `<w:tc><w:p>${text ? run(text, rows[r].size) : ''}</w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p/>`);
      } else out.push(`<w:p><w:pPr><w:spacing w:before="${p.gap > p.size * 2.1 ? 160 : 0}" w:after="60"/></w:pPr>${run(p.cells[0].text, p.size)}</w:p>`);
    }
    return out.join('') + (n < pages.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '');
  }).join('');
  return docxFile(body);
}

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const MATH = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
/** 본문 XML → 워드 파일 (A4). images: 본문에서 rId1, rId2 … 로 부르는 JPG. how: { side 좌우 여백(1/20pt), number 쪽 번호 } */
export function docxFile(body, images = [], how = {}) {
  const { side = 1134, number = false } = how;
  const parts = [...images.map((_, i) => ['image', `media/image${i + 1}.jpg`]), ...(number ? [['footer', 'footer1.xml']] : [])];
  return zip({
    '[Content_Types].xml': types([['word/document.xml', 'wordprocessingml.document.main'], ...(number ? [['word/footer1.xml', 'wordprocessingml.footer']] : [])]),
    '_rels/.rels': rels([['officeDocument', 'word/document.xml']]),
    ...(parts.length && { 'word/_rels/document.xml.rels': rels(parts) }),
    ...(number && { 'word/footer1.xml': `${XML}<w:ftr xmlns:w="${WORD}"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>` }),
    ...Object.fromEntries(images.map((bytes, i) => [`word/media/image${i + 1}.jpg`, bytes])),
    'word/document.xml': `${XML}<w:document xmlns:w="${WORD}"${parts.length ? ` xmlns:r="${OD}"` : ''}${body.includes('<m:') ? ` xmlns:m="${MATH}"` : ''}${images.length ? ` xmlns:wp="${DRAWING}/wordprocessingDrawing" xmlns:a="${DRAWING}/main" xmlns:pic="${DRAWING}/picture"` : ''}><w:body>${body}<w:sectPr>${number ? `<w:footerReference w:type="default" r:id="rId${parts.length}"/>` : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="${side}" w:bottom="1134" w:left="${side}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}

const column = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));

const [NUMBER, LINED, LINED_NUMBER] = [1, 2, 3]; // 아래 styles.xml 의 cellXfs 차례
/** sheets: [{ name, rows: [[글자, …], …], plain }]. plain 이면 숫자로 바꾸지 않고 적힌 그대로 (대화 글) */
export function xlsx(sheets) {
  const sheet = ({ rows, plain }) => {
    const cols = rows.reduce((n, r) => Math.max(n, r.length), 1); // 줄이 십만 개여도 되게 펼치지 않음
    const width = (c) => Math.min(50, rows.filter((r) => r.length > 1 && r.filter(Boolean).length > 1).flatMap((r) => (r[c] ?? '').split('\n').map((t) => [...t].reduce((n, ch) => n + (ch > '\u00ff' ? 2 : 1), 2))).reduce((a, b) => Math.max(a, b), 9));
    const cell = (text, c, r, line) => {
      const at = `r="${column(c)}${r + 1}"`;
      const n = plain ? null : asNumber(text);
      if (!text) return line ? `<c ${at} s="${LINED}"/>` : '';
      return n === null ? `<c ${at} s="${line ? LINED : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>` : `<c ${at} s="${line ? LINED_NUMBER : NUMBER}"><v>${n}</v></c>`;
    };
    const line = (row, r) => { // 두 칸 넘게 찬 줄은 표로 보고 선을 그음 (제목 줄에는 안 그음)
      const lined = row.filter(Boolean).length > 1;
      return `<row r="${r + 1}">${Array.from({ length: lined ? cols : row.length }, (_, c) => cell(row[c] ?? '', c, r, lined)).join('')}</row>`;
    };
    return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${Array.from({ length: cols }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${width(c)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map(line).join('')}</sheetData></worksheet>`;
  };
  return zip({
    '[Content_Types].xml': types([['xl/workbook.xml', 'spreadsheetml.sheet.main'], ['xl/styles.xml', 'spreadsheetml.styles'], ...sheets.map((_, i) => [`xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'])]),
    '_rels/.rels': rels([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OD}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels([...sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']]),
    'xl/styles.xml': `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border/><border>${['left', 'right', 'top', 'bottom'].map((side) => `<${side} style="thin"><color rgb="FF888888"/></${side}>`).join('')}</border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" numFmtId="3" applyNumberFormat="1"/><xf xfId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf xfId="0" numFmtId="3" borderId="1" applyNumberFormat="1" applyBorder="1"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)])),
  });
}

/** slides: [{ jpg, w, h }] (pt). 쪽마다 그림 한 장짜리 슬라이드 */
export function pptx(slides) {
  const EMU = 12700;
  const [W, H] = [Math.round(slides[0].w * EMU), Math.round(slides[0].h * EMU)];
  const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${OD}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
  const tree = (inner = '') => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld>`;
  const slide = ({ w, h }) => {
    const s = Math.min(W / (w * EMU), H / (h * EMU));
    const [cx, cy] = [Math.round(w * EMU * s), Math.round(h * EMU * s)];
    return `${XML}<p:sld ${NS}>${tree(`<p:pic><p:nvPicPr><p:cNvPr id="2" name="page"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((W - cx) / 2)}" y="${Math.round((H - cy) / 2)}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`)}</p:sld>`;
  };
  const map = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const color = (name, hex) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const theme = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="t"><a:themeElements><a:clrScheme name="c">${[['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '222222'], ['lt2', 'EEEEEE'], ['accent1', '1746B8'], ['accent2', 'C4281C'], ['accent3', '888888'], ['accent4', '555555'], ['accent5', '338855'], ['accent6', 'AA7700'], ['hlink', '1746B8'], ['folHlink', '555555']].map((c) => color(...c)).join('')}</a:clrScheme><a:fontScheme name="f"><a:majorFont><a:latin typeface="Malgun Gothic"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Malgun Gothic"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="m"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="6350">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const P = 'presentationml';
  return zip({
    '[Content_Types].xml': types([['ppt/presentation.xml', `${P}.presentation.main`], ['ppt/slideMasters/slideMaster1.xml', `${P}.slideMaster`], ['ppt/slideLayouts/slideLayout1.xml', `${P}.slideLayout`], ['ppt/theme/theme1.xml', 'theme'], ...slides.map((_, i) => [`ppt/slides/slide${i + 1}.xml`, `${P}.slide`])]),
    '_rels/.rels': rels([['officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`])]),
    'ppt/slideMasters/slideMaster1.xml': `${XML}<p:sldMaster ${NS}>${tree()}${map}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${XML}<p:sldLayout ${NS} type="blank">${tree()}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': theme,
    ...Object.fromEntries(slides.flatMap((s, i) => [
      [`ppt/slides/slide${i + 1}.xml`, slide(s)],
      [`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['image', `../media/page${i + 1}.jpg`]])],
      [`ppt/media/page${i + 1}.jpg`, s.jpg],
    ])),
  });
}
