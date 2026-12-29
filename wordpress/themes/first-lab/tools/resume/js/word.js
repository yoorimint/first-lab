// 이력서 → 워드 본문 (한글에서도 열어 고칠 수 있게 표와 글로)
import { COLORS, birthLine, schoolName } from './layout.js';
import { careerMonths, period, spanText, tidyMonth } from './model.js';

const FONT = '<w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic"/>';
const WIDE = 9638; // 종이 안쪽 너비 (1/20pt)
const [PHOTO_W, PHOTO_H] = [1080000, 1440000]; // 3 × 4cm (EMU)

/** d: toPaper() 결과, esc: XML 에 넣을 글로, hasPhoto: 첫 그림(rId1)이 있는지 */
export function wordBody(d, esc, { hasPhoto = false, today = new Date() } = {}) {
  const color = (COLORS[d.color] ?? COLORS.black).slice(1);
  const run = (text, { size = 20, bold = false, tone = '' } = {}) => {
    const look = `<w:rPr>${FONT}${bold ? '<w:b/>' : ''}${tone ? `<w:color w:val="${tone}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`;
    return `<w:r>${look}${String(text).split('\n').map((l) => `<w:t xml:space="preserve">${esc(l)}</w:t>`).join('<w:br/>')}</w:r>`;
  };
  const para = (text, { align = 'left', before = 0, after = 0, line = 252, keep = false, ...look } = {}) => `<w:p><w:pPr>${keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/><w:jc w:val="${align}"/></w:pPr>${text ? run(text, look) : ''}</w:p>`;
  const side = (name) => `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="8B919D"/>`;
  const cell = ({ w, text = '', head = false, center = false, merge = '', raw = '' }) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${merge}${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF0F4"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>${raw || para(text, { bold: head, align: head || center ? 'center' : 'left' })}</w:tc>`;
  const table = (widths, rows, headed) => `<w:tbl><w:tblPr><w:tblW w:w="${WIDE}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="45" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="45" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((cells, i) => `<w:tr><w:trPr>${headed && !i ? '<w:tblHeader/>' : '<w:cantSplit w:val="0"/>'}</w:trPr>${cells.join('')}</w:tr>`).join('')}</w:tbl>`;
  const grid = (title, note, columns, rows) => {
    if (!rows.length) return '';
    const last = WIDE - columns.slice(0, -1).reduce((n, [, w]) => n + w, 0);
    const widths = columns.map(([, w], i) => (i === columns.length - 1 ? last : w));
    return para(note ? `${title}  ${note}` : title, { bold: true, size: 23, before: 200, after: 60, line: 240, keep: true, tone: color })
      + table(widths, [columns.map(([name], i) => cell({ w: widths[i], text: name, head: true })), ...rows.map((r) => columns.map(([, , value, center], i) => cell({ w: widths[i], text: value(r), center })))], true);
  };
  const picture = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${PHOTO_W}" cy="${PHOTO_H}"/><wp:docPr id="1" name="사진"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="photo.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${PHOTO_W}" cy="${PHOTO_H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

  const out = [];
  if (d.resume) {
    out.push(para('이 력 서', { bold: true, size: 48, align: 'center', after: 240 }));
    const facts = [['이름', d.name], ['생년월일', birthLine(d.birth, today)], ['휴대폰', d.phone], ['이메일', d.email], ['주소', d.address], ['지원 분야', d.goal], ['병역', d.army]].filter(([, v]) => v.trim());
    if (facts.length) {
      const widths = hasPhoto ? [2000, 1500, WIDE - 3500] : [1500, WIDE - 1500];
      out.push(table(widths, facts.map(([name, value], i) => [...(hasPhoto ? [cell({ w: 2000, merge: i ? '<w:vMerge/>' : '<w:vMerge w:val="restart"/>', raw: i ? '<w:p/>' : picture })] : []), cell({ w: 1500, text: name, head: true }), cell({ w: widths.at(-1), text: value })])));
    }
    const months = careerMonths(d.jobs, today);
    out.push(
      grid('학력', '', [['기간', 2300, period, true], ['학교', 3000, (s) => schoolName(s, d.hide)], ['전공', 2900, (s) => s.major], ['구분', 0, (s) => s.state, true]], d.schools),
      grid('경력', months ? `총 ${spanText(months)}` : '', [['기간', 2300, period, true], ['회사', 2000, (j) => j.name], ['부서·직위', 1700, (j) => j.role], ['한 일', 0, (j) => j.work]], d.jobs),
      grid('자격증·어학', '', [['취득일', 2300, (p) => tidyMonth(p.date), true], ['이름', 4300, (p) => p.name], ['발급 기관·점수', 0, (p) => p.by]], d.papers),
      grid('교육·활동·수상', '', [['기간', 2300, period, true], ['이름', 2800, (o) => o.name], ['내용', 0, (o) => o.work]], d.others),
    );
    if (d.sign) out.push(para('위에 적은 내용은 사실과 다름이 없습니다.', { align: 'center', before: 320, after: 100, keep: true }), para(`${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`, { align: 'center', after: 100, keep: true }), para(`지원자  ${d.name}  (서명)`, { align: 'right', size: 22 }));
  }
  if (d.essays.length) {
    if (d.resume) out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    out.push(para('자 기 소 개 서', { bold: true, size: 42, align: 'center', after: 240 }));
    for (const e of d.essays) {
      if (e.ask.trim()) out.push(para(e.ask.trim(), { bold: true, size: 24, before: 200, after: 80, keep: true, tone: color }));
      for (const p of e.text.trim().split('\n')) out.push(para(p, { size: 21, line: 340 }));
    }
  }
  return out.join('') || '<w:p/>';
}
