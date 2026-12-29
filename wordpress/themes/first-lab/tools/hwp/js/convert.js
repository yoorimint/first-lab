// 열린 한글 문서 → PDF·사진·워드·엑셀·한글 파일
import { docxFile, esc, xlsx } from '../../pdf/js/office.js';
import { pdfLib } from '../../pdf/js/libs.js';
import { tall } from '../../pdf/js/pack.js';
import { hiddenText } from '../../pdf/js/text.js';
import { asLine, textOf, toBlocks, toRows, toWordBody } from './model.js';

const TYPE = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const PT = 0.75; // 화면 1px = 0.75pt
const tick = () => new Promise((ok) => { setTimeout(ok); }); // 진행 막대가 움직일 틈
const toBlob = (canvas, type, quality) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? ok(b) : no(new Error('그림을 만들지 못했어요'))), type, quality); });
const runsOf = (doc, i) => JSON.parse(doc.getPageTextLayout(i)).runs;

const LONG_SCALE = 1.25; // 길게 한 장으로 이을 때의 크기

export function drawPage(doc, i, scale, canvas = document.createElement('canvas')) {
  doc.renderPageToCanvas(i, canvas, scale);
  return canvas;
}

/** 보이는 쪽은 또렷한 그림, 그 위에 보이지 않는 글자를 깔아 검색·복사가 되게 */
export async function toPdf(doc, progress) {
  const L = await pdfLib();
  const out = await L.PDFDocument.create();
  const font = invisibleFont(out, L);
  const canvas = document.createElement('canvas');
  const count = doc.pageCount();
  for (let i = 0; i < count; i++) {
    const { width, height } = JSON.parse(doc.getPageInfo(i));
    drawPage(doc, i, 200 / 96, canvas); // 200dpi
    const image = await out.embedJpg(new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.88)).arrayBuffer()));
    const page = out.addPage([width * PT, height * PT]);
    page.drawImage(image, { x: 0, y: 0, width: width * PT, height: height * PT });
    page.node.setFontDictionary(L.PDFName.of('f-0-0'), font);
    page.node.addContentStream(out.context.register(out.context.flateStream(hiddenText(runsOf(doc, i).filter((r) => r.text.trim()).map(asLine), PT, height * PT))));
    progress((i + 1) / count);
    await tick();
  }
  return new Blob([await out.save()], { type: 'application/pdf' });
}

/** 모양 없는 글꼴: 글자마다 유니코드 번호만 가지고 있음 */
function invisibleFont(out, L) {
  const { context } = out;
  const cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange 1 beginbfrange <0000> <ffff> <0000> endbfrange endcmap end end';
  const descriptor = context.register(context.obj({ Type: 'FontDescriptor', FontName: 'Blank', Flags: 5, FontBBox: [0, 0, 500, 1000], ItalicAngle: 0, Ascent: 1000, Descent: 0, CapHeight: 1000, StemV: 80 }));
  const cid = context.register(context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'Blank', CIDSystemInfo: context.obj({ Registry: L.PDFString.of('Adobe'), Ordering: L.PDFString.of('Identity'), Supplement: 0 }), FontDescriptor: descriptor, DW: 500, CIDToGIDMap: 'Identity' }));
  return context.register(context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'Blank', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: context.register(context.flateStream(cmap)) }));
}

export async function toImages(doc, { format, long }, progress) {
  const type = format === 'png' ? 'image/png' : 'image/jpeg';
  const count = doc.pageCount();
  if (long && count > 1) {
    const sizes = Array.from({ length: count }, (_, i) => { const { width, height } = JSON.parse(doc.getPageInfo(i)); return { width: width * LONG_SCALE, height: height * LONG_SCALE }; });
    return [{ name: `길게.${format}`, blob: await tall(sizes, async (i, canvas) => { drawPage(doc, i, LONG_SCALE, canvas); await tick(); }, type, progress) }];
  }
  const files = [];
  const canvas = document.createElement('canvas');
  for (let i = 0; i < count; i++) {
    drawPage(doc, i, 2, canvas);
    files.push({ name: `${String(i + 1).padStart(String(count).length, '0')}.${format}`, blob: await toBlob(canvas, type, 0.9) });
    progress((i + 1) / count);
    await tick();
  }
  return files;
}

function blocksOf(doc) {
  const pages = Array.from({ length: doc.pageCount() }, (_, i) => ({ controls: JSON.parse(doc.getPageControlLayout(i)).controls, runs: runsOf(doc, i) }));
  return toBlocks(pages, (r) => {
    try {
      const [cell] = r.cellPath ?? [];
      return JSON.parse(cell ? doc.getCellParaPropertiesAt(r.secIdx, r.parentParaIdx, cell.controlIndex, cell.cellIndex, cell.cellParaIndex) : doc.getParaPropertiesAt(r.secIdx, r.paraIdx)).alignment;
    } catch { return 'left'; } // 표 안의 표
  });
}

export async function toWord(doc) {
  const blocks = blocksOf(doc);
  if (!blocks.length) throw new Error('옮길 글자나 표가 없어요');
  return new Blob([await docxFile(toWordBody(blocks, esc))], { type: TYPE.docx });
}

/** 표마다 시트 하나. 테두리로만 쓴 한 칸짜리 표와 본문 글은 '글' 시트에 모음 */
export async function toExcel(doc) {
  const sheets = [];
  const plain = [];
  for (const b of blocksOf(doc)) {
    if (b.type === 'table' && b.rows * b.cols > 1) { const rows = toRows(b); if (rows.length) sheets.push({ name: `표 ${sheets.length + 1}`, rows }); } else plain.push(...(b.type === 'table' ? b.cells.flatMap((c) => c.paras) : [b]).map((p) => [textOf(p).trim()]).filter(([t]) => t));
  }
  if (!sheets.length) throw new Error('이 문서에는 엑셀로 옮길 표가 없어요. 워드로 바꿔 보세요');
  if (plain.length) sheets.push({ name: '글', rows: plain });
  return new Blob([await xlsx(sheets)], { type: TYPE.xlsx });
}

/** 인쇄: 쪽마다 선명한 그림(SVG)을 종이에 맞춤 */
export function printDoc(doc) {
  const { width, height } = JSON.parse(doc.getPageInfo(0));
  const box = document.createElement('div');
  box.className = 'hw-print';
  box.innerHTML = Array.from({ length: doc.pageCount() }, (_, i) => doc.renderPageSvg(i)).join('');
  box.append(Object.assign(document.createElement('style'), { textContent: `@page{size:${width * PT}pt ${height * PT}pt;margin:0}` }));
  document.body.append(box);
  document.body.classList.add('hw-printing');
  addEventListener('afterprint', () => { box.remove(); document.body.classList.remove('hw-printing'); }, { once: true });
  print();
}
