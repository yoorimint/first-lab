// 줄들 → 빈 한글 문서(rhwp)에 채움
import { toHwpMath, toPlainMath } from './math.js';

const HU = 100; // 1pt = 100 HWPUNIT
const GAP = 200; // 문단 여백은 두 배로 적음
const LINE = { type: 1, width: 1, color: '#555555' };
const lengthOf = (text) => [...text].length; // 이 엔진은 그림 글자 하나를 한 글자로 셈
const textIn = (runs) => runs.map((run) => run.text ?? '').join('');

/** 줄들에 나오는 글 (글꼴을 미리 받을 때 씀) */
export const wordsIn = (lines) => lines.map((line) => (line.runs ? (line.mark ?? '') + textIn(line.runs) : line.rows.flat(2).map(textIn).join(''))).join('');

/** how: { font, space, number 쪽 번호, narrow 좁은 여백 }. rest(진행): 틈틈이 쉬게 하는 함수 */
export async function fillHwp(doc, lines, { font, space, number, narrow }, rest = async () => {}) {
  const call = (name, ...args) => JSON.parse(doc[name](...args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg))) || '{}');
  const side = narrow ? 5669 : 8504;
  if (narrow) call('setPageDef', 0, { ...JSON.parse(doc.getPageDef(0)), marginLeft: side, marginRight: side });
  const faces = { plain: doc.findOrCreateFontId(font), code: doc.findOrCreateFontId('함초롬돋움') }; // 이름으로 주면 문서에 없던 글꼴은 무시됨
  const charOf = (run, line) => ({ fontId: run.code ? faces.code : faces.plain, fontSize: Math.round(line.size * HU), bold: Boolean(line.bold || run.b), italic: Boolean(run.i), strikethrough: Boolean(run.s), superscript: Boolean(run.up), subscript: Boolean(run.down) });
  const paraOf = (line) => ({ alignment: line.align || 'justify', lineSpacing: line.space ?? space, lineSpacingType: 'Percent', koreanBreakUnit: 0, ...Object.fromEntries(Object.entries({ marginLeft: line.left, indent: line.hang ? -line.hang : line.first ?? 0, spacingBefore: line.before, spacingAfter: line.after }).map(([key, pt]) => [key, Math.round(pt * GAP)])), keepWithNext: Boolean(line.keep) });
  /** 한 문단: 글을 다 넣고 → 서식 → 수식(뒤에서부터) */
  const write = (line, put) => {
    const runs = [...(line.mark ? [{ text: `${line.mark} ` }] : []), ...line.runs];
    const text = textIn(runs);
    if (text) put.text(text);
    let at = 0;
    const math = [];
    for (const run of runs) {
      if (run.text === undefined) { math.push([at, run]); continue; }
      const end = at + lengthOf(run.text);
      put.char(at, end, charOf(run, line));
      at = end;
    }
    put.para(paraOf(line));
    for (const [spot, run] of math.reverse()) put.math(spot, toHwpMath(run.node), Math.round(line.size * HU));
  };
  call('beginBatch');
  let at = 0; // 지금 문단
  const places = []; // 줄마다 몇째 문단인지
  for (const [i, line] of lines.entries()) {
    if (i) { call('insertParagraph', 0, at + 1); at += 1; }
    if (line.kind !== 'table') {
      write(line, {
        text: (text) => call('insertText', 0, at, 0, text),
        char: (from, to, props) => call('applyCharFormat', 0, at, from, to, props),
        para: (props) => call('applyParaFormat', 0, at, props),
        math: (spot, script, size) => call('insertEquation', 0, at, spot, script, size, 0),
      });
    } else at = table(line, at);
    places.push(at);
    if (i % 20 === 19) await rest(i / lines.length);
  }
  function table(line, para) {
    call('applyParaFormat', 0, para, { alignment: 'left', marginLeft: 0, indent: 0, spacingBefore: 0, spacingAfter: 0, lineSpacing: 100, lineSpacingType: 'Percent', keepWithNext: false });
    const gap = Math.round((line.after ?? 6) * HU);
    const cols = line.widths.length;
    const { paraIdx: own, controlIdx: no } = call('createTableEx', { sectionIdx: 0, paraIdx: para, charOffset: 0, rowCount: line.rows.length, colCount: cols, treatAsChar: false });
    const even = JSON.parse(doc.getCellProperties(0, own, no, 0)).width;
    call('resizeTableCells', 0, own, no, line.rows.flatMap((_, r) => line.widths.map((part, c) => ({ cellIdx: r * cols + c, widthDelta: Math.round(part * even * cols) - even }))));
    line.rows.forEach((row, r) => row.forEach((lineList, c) => {
      const cell = r * cols + c;
      const isHead = r === 0;
      const paras = lineList.length ? lineList.map((runs) => runs.map((run) => (run.text === undefined ? { text: toPlainMath(run.node).replace(/\n/g, ' ') } : run))) : [[]]; // 표의 칸에는 수식을 못 넣어 글로
      paras.forEach((runs, n) => {
        if (n) call('splitParagraphInCell', 0, own, no, cell, n - 1, lengthOf(textIn(paras[n - 1])), undefined);
        const text = textIn(runs);
        if (text) call('insertTextInCell', 0, own, no, cell, n, 0, text);
      });
      paras.forEach((runs, n) => write({ runs, size: line.size, bold: isHead, align: isHead ? 'center' : line.align[c], left: 0, hang: 0, before: 0, after: 0, space: 140 }, {
        text: () => {},
        char: (from, to, props) => to > from && call('applyCharFormatInCell', 0, own, no, cell, n, from, to, props),
        para: (props) => call('applyParaFormatInCell', 0, own, no, cell, n, props),
        math: () => {},
      }));
      call('setCellProperties', 0, own, no, cell, { ...(isHead && { isHeader: true, fillType: 'solid', fillColor: '#eceff4' }), verticalAlign: 1, borderLeft: LINE, borderRight: LINE, borderTop: LINE, borderBottom: LINE });
    }));
    call('setTableProperties', 0, own, no, { pageBreak: 1, repeatHeader: true, outerTop: 283, outerBottom: gap });
    return own;
  }
  call('endBatch');
  if (number && doc.pageCount() > 1) {
    call('createHeaderFooter', 0, false, 0);
    call('insertFieldInHf', 0, false, 0, 0, 0, 1);
    call('applyParaFormatInHf', 0, false, 0, 0, { alignment: 'center', spacingBefore: 4 * GAP });
  }
  return places;
}

/** 제목만 쪽 끝에 남지 않게 다음 쪽으로 넘김. 한글과 워드는 스스로 넘기지만 이 엔진은 안 넘겨서, 화면과 PDF·인쇄에만 씀 */
export function holdHeads(doc, lines, places) {
  const pageOf = (i, end) => JSON.parse(doc.getCursorRect(0, places[i], end ? doc.getParagraphLength(0, places[i]) : 0)).pageIndex;
  for (let i = 0; i < lines.length; i += 1) {
    const from = i;
    while (lines[i].keep && lines[i + 1]) i += 1;
    if (i > from && from && pageOf(from) !== pageOf(i)) doc.applyParaFormat(0, places[from], JSON.stringify({ pageBreakBefore: true }));
  }
}
