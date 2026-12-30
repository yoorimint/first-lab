// 그릴 것 → 고칠 수 있는 파워포인트 파일. 글은 글 상자, 표는 표, 그래프는 엑셀 자료가 든 진짜 그래프로
import { esc, xlsx, zip } from '../../pdf/js/office.js';
import { DOT } from './layout.js';
import { digitsOf, FEW, scaleOf, sideOf } from './flat.js';
import { cropOf } from './photo.js';
import { runsOf } from './read.js';
import { TALL, WIDE } from './theme.js';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';
const PML = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const NS = `xmlns:a="${DRAWING}/main" xmlns:r="${OD}" xmlns:p="${PML}"`;
const E = (pt) => Math.round(pt * 12700);
const hex = (color) => color.replace('#', '').toUpperCase();
const solid = (color) => `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>`;
const FONT = '<a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/>';
const frame = (o, tag = 'a:xfrm') => `<${tag}><a:off x="${E(o.x)}" y="${E(o.y)}"/><a:ext cx="${E(o.w)}" cy="${E(o.h)}"/></${tag}>`;

const run = (r, size, color) => `<a:r><a:rPr lang="ko-KR" altLang="en-US" sz="${Math.round(size * 100)}" b="${r.bold ? 1 : 0}" dirty="0">${solid(r.color ?? color)}${FONT}</a:rPr><a:t>${esc(r.text)}</a:t></a:r>`;
const ALIGN = { left: 'l', center: 'ctr', right: 'r' };
const ANCHOR = { top: 't', middle: 'ctr', bottom: 'b' };
/** gap 은 글자 크기의 배수. 파워포인트의 줄 간격 100% 는 맑은 고딕에서 1.33배쯤 */
const spacing = (gap) => `<a:lnSpc><a:spcPct val="${Math.round((gap / 1.33) * 100000)}"/></a:lnSpc>`;
function paragraphs(o) {
  return o.paras.map((p, i) => {
    const size = o.size * (p.size ?? 1);
    const left = (p.indent ?? 0) + (p.dot ? DOT(size) : 0);
    const bullet = p.dot ? `<a:buFont typeface="Arial"/><a:buChar char="•"/>` : '<a:buNone/>';
    return `<a:p><a:pPr marL="${E(left)}" indent="${p.dot ? -E(DOT(size)) : 0}" algn="${ALIGN[o.align]}" latinLnBrk="0">${spacing(o.gap)}<a:spcBef><a:spcPts val="${i ? Math.round((p.before ?? 0) * o.size * 100) : 0}"/></a:spcBef>${bullet}</a:pPr>${p.runs.map((r) => run(r, size, o.color)).join('')}</a:p>`;
  }).join('');
}
const textBody = (tag, inner, { anchor = 't', single = false } = {}) => `<${tag}><a:bodyPr wrap="${single ? 'none' : 'square'}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${inner}</${tag}>`;

/** 쪽 번호는 파워포인트에서 장을 옮기면 저절로 바뀌는 칸으로 */
const asNumber = (xml) => xml.replace('<a:r>', '<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">').replace('</a:r>', '</a:fld>');
const SHAPES = {
  rect: (o, id) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="색 ${id}"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr>${frame(o)}<a:prstGeom prst="${o.r && o.r * 2 >= Math.min(o.w, o.h) ? 'ellipse' : 'rect'}"><a:avLst/></a:prstGeom>${solid(o.fill)}<a:ln><a:noFill/></a:ln></p:spPr>${textBody('p:txBody', '<a:p><a:endParaRPr lang="ko-KR"/></a:p>')}</p:sp>`,
  text: (o, id) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${o.role === 'title' ? '제목' : '글'} ${id}"/><p:cNvSpPr${o.role === 'title' ? '' : ' txBox="1"'}/><p:nvPr>${o.role === 'title' ? '<p:ph type="title"/>' : ''}</p:nvPr></p:nvSpPr><p:spPr>${frame(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${textBody('p:txBody', o.role === 'number' ? asNumber(paragraphs(o)) : paragraphs(o), { anchor: ANCHOR[o.valign], single: o.single })}</p:sp>`,
  photo: (o, id, part) => `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="사진 ${id}" descr="${esc(o.photo.name ?? '')}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${part}"/>${crop(o)}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${frame(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`,
  table: (o, id) => {
    const t = o.theme;
    const none = ['lnL', 'lnR', 'lnT', 'lnB'].map((side) => `<a:${side} w="0"><a:noFill/></a:${side}>`).join('');
    const cell = (text, r) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${text ? runsOf(text).map((x) => run({ ...x, bold: x.bold || !r }, o.size, r ? t.ink : t.on)).join('') : `<a:endParaRPr lang="ko-KR" sz="${o.size * 100}"/>`}</a:p></a:txBody><a:tcPr marL="${E(8)}" marR="${E(8)}" marT="${E(4)}" marB="${E(4)}" anchor="ctr">${none}${solid(r ? (r % 2 ? t.bg : t.tint) : t.main)}</a:tcPr></a:tc>`;
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="표 ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${frame(o, 'p:xfrm')}<a:graphic><a:graphicData uri="${DRAWING}/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${o.widths.map((w) => `<a:gridCol w="${E(w)}"/>`).join('')}</a:tblGrid>${o.rows.map((row, r) => `<a:tr h="${E(o.h / o.rows.length)}">${row.map((c) => cell(c, r)).join('')}</a:tr>`).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  },
  chart: (o, id, part) => `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="그래프 ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${frame(o, 'p:xfrm')}<a:graphic><a:graphicData uri="${DRAWING}/chart"><c:chart xmlns:c="${DRAWING}/chart" r:id="${part}"/></a:graphicData></a:graphic></p:graphicFrame>`,
};
const crop = (o) => { const c = cropOf(o); return `<a:srcRect l="${Math.round(c.left * 1e5)}" t="${Math.round(c.top * 1e5)}" r="${Math.round(c.right * 1e5)}" b="${Math.round(c.bottom * 1e5)}"/>`; };

const letter = (i) => String.fromCharCode(65 + i);
function chartXml(o) {
  const t = o.theme;
  const n = o.labels.length;
  const font = (size, color, bold = 0) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${Math.round(size * o.big * 100)}" b="${bold}">${solid(color)}${FONT}</a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr>`;
  const strs = (ref, list) => `<c:strRef><c:f>${ref}</c:f><c:strCache><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
  const few = o.series.length * n <= FEW;
  const { low, high, step } = scaleOf(o.series.flatMap((s) => s.values)); // 화면에서 본 눈금 그대로
  const shows = '<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>';
  const code = (values) => { const n = digitsOf(values); return `#,##0${n ? `.${'0'.repeat(n)}` : ''}`; };
  const format = `<c:numFmt formatCode="${code(o.series.flatMap((s) => s.values))}" sourceLinked="0"/>`;
  const one = (k, i) => { const side = sideOf(o.series, k, i); return side ? `<c:dLbl><c:idx val="${i}"/>${format}<c:spPr><a:noFill/></c:spPr>${font(13, t.ink, 1)}<c:dLblPos val="${side[0]}"/>${shows}</c:dLbl>` : `<c:dLbl><c:idx val="${i}"/><c:delete val="1"/></c:dLbl>`; };
  const line = o.kind === 'line';
  const series = o.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strs(`Sheet1!$${letter(i + 1)}$1`, [s.name])}</c:tx><c:spPr>${line ? `<a:ln w="38100" cap="rnd">${solid(o.colors[i])}<a:round/></a:ln>` : solid(o.colors[i])}</c:spPr>${line ? `<c:marker><c:symbol val="circle"/><c:size val="8"/><c:spPr>${solid(o.colors[i])}</c:spPr></c:marker>` : '<c:invertIfNegative val="0"/>'}${few ? `<c:dLbls>${line ? s.values.map((_, k) => one(i, k)).join('') : ''}${format}${font(13, t.ink, 1)}<c:dLblPos val="${line ? 't' : 'outEnd'}"/>${shows}</c:dLbls>` : ''}<c:cat>${strs(`Sheet1!$A$2:$A$${n + 1}`, o.labels)}</c:cat><c:val><c:numRef><c:f>Sheet1!$${letter(i + 1)}$2:$${letter(i + 1)}$${n + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${s.values.map((v, k) => `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:val>${line ? '<c:smooth val="0"/>' : ''}</c:ser>`).join('');
  const body = line ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/><c:axId val="111"/><c:axId val="112"/></c:lineChart>` : `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/><c:axId val="111"/><c:axId val="112"/></c:barChart>`;
  return `${XML}<c:chartSpace xmlns:c="${DRAWING}/chart" xmlns:a="${DRAWING}/main" xmlns:r="${OD}"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${body}<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="12700">${solid(t.soft)}</a:ln></c:spPr>${font(14, t.ink)}<c:crossAx val="112"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="112"/><c:scaling><c:orientation val="minMax"/><c:max val="${high}"/><c:min val="${low}"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350">${solid(t.faint)}</a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${code([step])}${o.unit ? `&quot;${esc(o.unit)}&quot;` : ''}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${font(12, t.soft)}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/><c:majorUnit val="${step}"/></c:valAx></c:plotArea>${o.series.length > 1 ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${font(14, t.ink)}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}

const rels = (list) => `${XML}<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${OD}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const tree = (inner = '') => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree>`;
const MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const background = (color) => `<p:bg><p:bgPr>${solid(color)}<a:effectLst/></p:bgPr></p:bg>`;
const holder = (type, id, x, y, w, h, idx = '') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${type}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx}/></p:nvPr></p:nvSpPr><p:spPr>${frame({ x, y, w, h })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ko-KR"/><a:t>${type === 'title' ? '제목' : '내용'}</a:t></a:r></a:p></p:txBody></p:sp>`;

function themeXml(t) {
  const colors = [['dk1', t.ink], ['lt1', t.bg], ['dk2', t.soft], ['lt2', t.tint], ['accent1', t.main], ['accent2', t.second], ['accent3', t.soft], ['accent4', '#3aa0a8'], ['accent5', '#9a6fc4'], ['accent6', '#7a8b3c'], ['hlink', t.main], ['folHlink', t.soft]];
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `${XML}<a:theme xmlns:a="${DRAWING}/main" name="${esc(t.name)}"><a:themeElements><a:clrScheme name="${esc(t.name)}">${colors.map(([name, c]) => `<a:${name}><a:srgbClr val="${hex(c)}"/></a:${name}>`).join('')}</a:clrScheme><a:fontScheme name="맑은 고딕">${['majorFont', 'minorFont'].map((f) => `<a:${f}><a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/></a:${f}>`).join('')}</a:fontScheme><a:fmtScheme name="기본"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="6350">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

/** slides: [{ ops, note }], theme → 파일 바이트. 사진은 photo.bytes(JPG) */
export async function makePptx(slides, theme) {
  const files = {};
  const over = [];
  const part = (path, type) => over.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`);
  const photos = new Map();
  let charts = 0;
  const notes = slides.some((s) => s.note);
  for (const [i, slide] of slides.entries()) {
    const links = [['slideLayout', '../slideLayouts/slideLayout1.xml']];
    let id = 1;
    let back = theme.bg;
    const shapes = [];
    for (const o of slide.ops) {
      if (o.op === 'rect' && !o.x && !o.y && o.w === WIDE && o.h === TALL) { back = o.fill; continue; } // 바탕 전체는 슬라이드 배경으로
      id += 1;
      let ref = '';
      if (o.op === 'photo') {
        if (!photos.has(o.photo)) { photos.set(o.photo, `image${photos.size + 1}.jpg`); files[`ppt/media/${photos.get(o.photo)}`] = o.photo.bytes; }
        ref = `rId${links.push(['image', `../media/${photos.get(o.photo)}`])}`;
      } else if (o.op === 'chart') {
        charts += 1;
        files[`ppt/charts/chart${charts}.xml`] = chartXml(o);
        files[`ppt/charts/_rels/chart${charts}.xml.rels`] = rels([['package', `../embeddings/data${charts}.xlsx`]]);
        files[`ppt/embeddings/data${charts}.xlsx`] = await xlsx([{ name: 'Sheet1', rows: [[o.corner, ...o.series.map((s) => s.name)], ...o.labels.map((l, k) => [l, ...o.series.map((s) => String(s.values[k]))])] }]);
        part(`ppt/charts/chart${charts}.xml`, 'drawingml.chart');
        ref = `rId${links.push(['chart', `../charts/chart${charts}.xml`])}`;
      }
      shapes.push(SHAPES[o.op](o, id, ref));
    }
    if (slide.note) {
      links.push(['notesSlide', `../notesSlides/notesSlide${i + 1}.xml`]);
      files[`ppt/notesSlides/notesSlide${i + 1}.xml`] = `${XML}<p:notes ${NS}><p:cSld>${tree(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="슬라이드"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="메모"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${slide.note.split('\n').map((l) => `<a:p><a:r><a:rPr lang="ko-KR"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
      files[`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`] = rels([['notesMaster', '../notesMasters/notesMaster1.xml'], ['slide', `../slides/slide${i + 1}.xml`]]);
      part(`ppt/notesSlides/notesSlide${i + 1}.xml`, 'presentationml.notesSlide');
    }
    files[`ppt/slides/slide${i + 1}.xml`] = `${XML}<p:sld ${NS}><p:cSld>${background(back)}${tree(shapes.join(''))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels(links);
    part(`ppt/slides/slide${i + 1}.xml`, 'presentationml.slide');
  }
  const n = slides.length;
  const P = 'presentationml';
  for (const [path, type] of [['ppt/presentation.xml', `${P}.presentation.main`], ['ppt/slideMasters/slideMaster1.xml', `${P}.slideMaster`], ['ppt/slideLayouts/slideLayout1.xml', `${P}.slideLayout`], ['ppt/theme/theme1.xml', 'theme'], ...(notes ? [['ppt/notesMasters/notesMaster1.xml', `${P}.notesMaster`], ['ppt/theme/theme2.xml', 'theme']] : [])]) part(path, type);
  const level = (k, size) => `<a:lvl${k}pPr marL="${(k - 1) * 342900 + 228600}" indent="-228600"><a:buFont typeface="Arial"/><a:buChar char="•"/><a:defRPr sz="${size}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill>${FONT}</a:defRPr></a:lvl${k}pPr>`;
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>${over.join('')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${OD}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    'ppt/presentation.xml': `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${notes ? `<p:notesMasterIdLst><p:notesMasterId r:id="rId${n + 3}"/></p:notesMasterIdLst>` : ''}<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${E(WIDE)}" cy="${E(TALL)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`]), ['theme', 'theme/theme1.xml'], ...(notes ? [['notesMaster', 'notesMasters/notesMaster1.xml']] : [])]),
    'ppt/slideMasters/slideMaster1.xml': `${XML}<p:sldMaster ${NS}><p:cSld>${background(theme.bg)}${tree(holder('title', 2, 56, 28, 848, 56) + holder('body', 3, 56, 118, 848, 378, ' idx="1"'))}</p:cSld>${MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:buNone/><a:defRPr sz="3200" b="1"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill>${FONT}</a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${level(1, 2400)}${level(2, 2000)}${level(3, 1800)}</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="ko-KR"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${XML}<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="제목과 내용">${tree(holder('title', 2, 56, 28, 848, 56))}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': themeXml(theme),
    ...(notes && {
      'ppt/notesMasters/notesMaster1.xml': `${XML}<p:notesMaster ${NS}><p:cSld>${background('#ffffff')}${tree(holder('sldImg', 2, 60, 60, 420, 236).replace(/<p:txBody>.*<\/p:txBody>/, '') + holder('body', 3, 60, 330, 420, 340, ' idx="1"'))}</p:cSld>${MAP}</p:notesMaster>`,
      'ppt/notesMasters/_rels/notesMaster1.xml.rels': rels([['theme', '../theme/theme2.xml']]),
      'ppt/theme/theme2.xml': themeXml({ ...theme, ink: '#17191e', bg: '#ffffff' }),
    }),
    ...files,
  });
}
