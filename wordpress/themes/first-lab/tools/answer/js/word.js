// 줄들 → 워드 본문(XML)과, 붙여 넣기용 웹 글(HTML)·보통 글. 화면 없이 계산만 (검사: tests/test_answer_tool.mjs)
import { toPlainMath, toWordMath } from './math.js';

const TW = 20; // 1pt = 20 twip
const twip = (pt) => Math.round(pt * TW);
const PAGE = 11906; // A4 폭
const TALL = { '맑은 고딕': 1.33, '함초롬바탕': 1.3, '함초롬돋움': 1.3 }; // 워드의 '1줄'은 글꼴마다 다름 (글씨 크기의 몇 배인지)
const USUAL = 1.15;

/** how: { font, space, side 좌우 여백(twip) } */
export function toWordBody(lines, { font, space, side = 1134 }, esc) {
  const face = (name) => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${name}" w:cs="${name}"/>`;
  const run = (line) => (one) => {
    if (one.text === undefined) return line.kind === 'math' ? '' : `<m:oMath>${toWordMath(one.node, esc)}</m:oMath>`;
    const look = `${face(one.code ? '맑은 고딕' : font)}${line.bold || one.b ? '<w:b/>' : ''}${one.i ? '<w:i/>' : ''}${one.s ? '<w:strike/>' : ''}<w:sz w:val="${Math.round(line.size * 2)}"/><w:szCs w:val="${Math.round(line.size * 2)}"/>${one.up || one.down ? `<w:vertAlign w:val="${one.up ? 'superscript' : 'subscript'}"/>` : ''}`;
    return `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${esc(one.text)}</w:t></w:r>`;
  };
  const para = (line) => {
    const { left = 0, hang = 0, first = 0, before = 0, after = 0 } = line;
    const align = { center: 'center', right: 'right', left: 'left' }[line.align] ?? 'both';
    const level = line.kind === 'title' ? 0 : line.kind === 'head' ? line.deep + 1 : null;
    const look = `${line.keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${twip(before)}" w:after="${twip(after)}" w:line="${Math.round((line.space ?? space) * 2.4 / (TALL[font] ?? USUAL))}" w:lineRule="auto"/><w:ind w:left="${twip(left + hang)}"${hang ? ` w:hanging="${twip(hang)}"` : first ? ` w:firstLine="${twip(first)}"` : ''}/><w:jc w:val="${align}"/>${level ? `<w:outlineLvl w:val="${Math.min(8, level - 1)}"/>` : ''}`;
    if (line.kind === 'math') return `<w:p><w:pPr>${look}</w:pPr><m:oMathPara>${line.runs.map(({ node }) => `<m:oMath>${toWordMath(node, esc)}</m:oMath>`).join('')}</m:oMathPara></w:p>`;
    return `<w:p><w:pPr>${look}</w:pPr>${[...(line.mark ? [{ text: `${line.mark} ` }] : []), ...line.runs].map(run(line)).join('')}</w:p>`;
  };
  const table = ({ rows, widths, align, size }) => {
    const wide = widths.map((part) => Math.floor(part * (PAGE - side * 2)));
    const edge = (name) => `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="555555"/>`;
    const cell = (own, r, c) => `<w:tc><w:tcPr><w:tcW w:w="${wide[c]}" w:type="dxa"/>${r ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="ECEFF4"/>'}<w:vAlign w:val="center"/></w:tcPr>${(own.length ? own : [[]]).map((runs) => para({ runs, size, bold: !r, align: r ? align[c] : 'center', space: 140, before: 1, after: 1 })).join('')}</w:tc>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${wide.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${wide.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map((row, r) => `<w:tr><w:trPr><w:cantSplit/>${r ? '' : '<w:tblHeader/>'}</w:trPr>${row.map((own, c) => cell(own, r, c)).join('')}</w:tr>`).join('')}</w:tbl>`;
  };
  const blank = para({ runs: [], size: 4, space: 100 }); // 표끼리 붙거나 표로 끝나면 워드가 못 엶
  return lines.map((line, i) => (line.kind === 'table' ? table(line) + (lines[i + 1]?.runs ? '' : blank) : para(line))).join('');
}

/** 한글·워드·메일에 붙여 넣으면 표와 굵은 글씨가 살아나는 웹 글 */
export function toHtml(lines, { font, space }, esc) {
  const run = (one) => {
    const text = esc(one.text ?? toPlainMath(one.node)).replace(/\n/g, '<br>');
    return ['b', 'i', 's'].reduce((inner, tag) => (one[tag] ? `<${tag}>${inner}</${tag}>` : inner), one.up ? `<sup>${text}</sup>` : one.down ? `<sub>${text}</sub>` : text);
  };
  const css = (line) => `margin:${line.before ?? 0}pt 0 ${line.after ?? 0}pt ${(line.left ?? 0) + (line.hang ?? 0)}pt;text-indent:${line.hang ? -line.hang : line.first ?? 0}pt;font-family:'${font}';font-size:${line.size}pt;line-height:${line.space ?? space}%;text-align:${line.align || 'justify'}`;
  const para = (line) => { const inner = `${line.mark ? `${esc(line.mark)} ` : ''}${line.runs.map(run).join('')}`; return `<p style="${css(line)}">${line.bold ? `<b>${inner}</b>` : inner || '&nbsp;'}</p>`; };
  const table = ({ rows, widths, align, size }) => `<table border="1" style="border-collapse:collapse;width:100%">${rows.map((row, r) => `<tr>${row.map((own, c) => `<td style="width:${(widths[c] * 100).toFixed(1)}%;border:0.5pt solid #555;padding:2pt 5pt${r ? '' : ';background:#eceff4'}">${(own.length ? own : [[]]).map((runs) => para({ runs, size, bold: !r, align: r ? align[c] : 'center', space: 140 })).join('')}</td>`).join('')}</tr>`).join('')}</table>`;
  return lines.map((line) => (line.kind === 'table' ? table(line) : para(line))).join('');
}

/** 카톡·메일에 붙일 보통 글. 표는 탭으로 (엑셀에 붙이면 칸이 나뉨) */
export function toPlain(lines) {
  const say = (runs) => runs.map((one) => one.text ?? toPlainMath(one.node)).join('');
  return lines.map((line, i) => {
    if (line.kind === 'table') return `\n${line.rows.map((row) => row.map((own) => own.map(say).join(' ')).join('\t')).join('\n')}\n`;
    const gap = i && !line.more && line.kind !== 'item' && line.kind !== 'code' && !(line.kind === 'attach' && lines[i - 1].kind === 'attach') && lines[i - 1].kind !== 'head' ? '\n' : ''; // 문단 사이는 한 줄 띄움
    return `${gap}${' '.repeat(Math.round(line.left / line.size) * 2)}${line.mark ? `${line.mark} ` : ''}${say(line.runs)}${line.kind === 'title' ? '\n' : ''}`;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
