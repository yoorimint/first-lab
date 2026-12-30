// 견준 결과 → 신구대조표 (한글·워드·PDF·엑셀)와 고친 곳이 표시된 워드. 화면 없이 검사할 수 있는 것만
import { headOf, textOf } from './rows.js';

/** law: 관공서에서 쓰는 모양. 같은 글은 줄표로, 같은 항은 (생 략) (현행과 같음) 으로 */
export const STYLES = { plain: ['고치기 전', '고친 뒤'], law: ['현 행', '개 정 안'] };
export const KIND = { change: '고침', add: '새로 넣음', cut: '뺌', move: '자리 옮김' };

const say = (text) => [[{ text, on: false }]];
const NEW = say('<신 설>');
const GONE = say('<삭 제>');
const dashes = (text) => '-'.repeat(Math.max(3, Math.round([...text.replace(/\s/g, '')].reduce((n, c) => n + (c > '\u2000' ? 1.6 : 0.8), 0))));
/** 맨 앞의 '제3조(목적) ①' 이 몇 글자인지 */
const headLength = (text) => {
  let at = 0;
  for (let k = 0; k < 2; k += 1) { const head = headOf(text.slice(at)); if (head) at = text.indexOf(head.at(-1), at + text.slice(at).search(/\S/) + head.length - 1) + 1; }
  return at;
};
/** 문단에서 같은 글은 줄표로. 맨 앞의 조문 이름은 남김 */
function dashed(para) {
  const text = para.map((run) => run.text).join('');
  const head = headLength(text);
  let at = 0;
  return para.flatMap((run) => {
    const from = at;
    at += run.text.length;
    if (run.on) return [run];
    const keep = Math.max(0, Math.min(run.text.length, head - from));
    const rest = run.text.slice(keep);
    return [keep && { ...run, text: run.text.slice(0, keep) }, rest.trim() && { on: false, text: `${keep ? ' ' : ''}${dashes(rest)}` }].filter(Boolean);
  });
}
const moved = ({ kind, renumbered }) => kind === 'move' && renumbered;
export const inTable = (row) => row.kind !== 'same' && !row.from && !row.off;

/** → { heads, rows: [{ label, kind, old: [문단], now: [문단] }] } */
export function toTable(rows, { style = 'plain' } = {}) {
  const shown = rows.filter(inTable);
  const law = style === 'law';
  const near = new Set(shown.map(({ label }) => label));
  const out = [];
  let quiet = []; // 같은 조 안에서 안 바뀐 항들
  const flush = () => {
    if (!quiet.length) return;
    const heads = [quiet[0], quiet.at(-1)].map((side) => headOf(textOf(side.now)));
    const name = quiet.length > 1 && heads[0] && heads[1] ? `${heads[0]} ∼ ${heads[1]}` : heads[0];
    out.push({ label: quiet[0].label, kind: 'same', old: say(`${name} (생 략)`.trim()), now: say(`${name} (현행과 같음)`.trim()) });
    quiet = [];
  };
  for (const row of rows) {
    if (row.kind === 'same' && law && row.label && near.has(row.label)) { if (quiet.length && quiet[0].label !== row.label) flush(); quiet.push(row); continue; }
    if (!inTable(row)) continue;
    flush();
    const { label, kind } = row;
    if (kind === 'add') out.push({ label, kind, old: law ? NEW : [], now: row.now });
    else if (kind === 'cut') out.push({ label, kind, old: row.old, now: law ? GONE : [] });
    else if (!law) out.push({ label, kind, old: row.old, now: row.now });
    else if (moved(row)) out.push({ label, kind, old: row.old, now: say(`${headOf(textOf(row.now))} (현행 ${headOf(textOf(row.old)).replace(/\s*[(（].*$/, '') || '글'}와 같음)`.trim()) });
    else out.push({ label, kind, old: row.old, now: row.now.map(dashed) });
  }
  flush();
  return { heads: STYLES[style], rows: out };
}

/* ---------- 저장 ---------- */
export const COLOR = { old: '#1746b8', now: '#c4291c' };
/** 빈 한글 문서(rhwp)에 제목과 표를 채움 */
export async function fillHwp(doc, { heads, rows }, title, { rest = async () => {} } = {}) {
  const call = (name, ...args) => JSON.parse(doc[name](...args.map((arg) => (arg && typeof arg === 'object' ? JSON.stringify(arg) : arg))) || '{}');
  call('insertText', 0, 0, 0, title);
  call('insertParagraph', 0, 1);
  const { paraIdx: at } = call('createTableEx', { sectionIdx: 0, paraIdx: 1, charOffset: 0, rowCount: rows.length + 1, colCount: 2, treatAsChar: false });
  call('applyCharFormat', 0, 0, 0, title.length, { bold: true, fontSize: 1500 });
  call('applyParaFormat', 0, 0, { alignment: 'center', spacingAfter: 10 });
  call('beginBatch');
  heads.forEach((text, i) => {
    call('insertTextInCell', 0, at, 0, i, 0, 0, text);
    call('applyCharFormatInCell', 0, at, 0, i, 0, 0, text.length, { bold: true, fontSize: 1000 });
    call('applyParaFormatInCell', 0, at, 0, i, 0, { alignment: 'center' });
    call('setCellProperties', 0, at, 0, i, { isHeader: true, fillType: 'solid', fillColor: '#e8edf7', verticalAlign: 1 });
  });
  for (const [k, row] of rows.entries()) {
    for (const [i, side] of ['old', 'now'].entries()) {
      const cell = (k + 1) * 2 + i;
      const paras = row[side].flatMap(byLine); // 줄바꿈도 문단으로
      paras.forEach((para, n) => {
        if (n) call('splitParagraphInCell', 0, at, 0, cell, n - 1, paras[n - 1].reduce((sum, run) => sum + run.text.length, 0), undefined);
        const text = para.map((run) => run.text).join('');
        if (text) call('insertTextInCell', 0, at, 0, cell, n, 0, text);
        call('applyParaFormatInCell', 0, at, 0, cell, n, { alignment: 'left', lineSpacing: 140, lineSpacingType: 'Percent' });
      });
      paras.forEach((para, n) => { // 서식은 글을 다 넣은 뒤에 (나눈 문단이 앞 서식을 물려받지 않게)
        let from = 0;
        for (const { text, on } of para) {
          if (text) call('applyCharFormatInCell', 0, at, 0, cell, n, from, from + text.length, { fontSize: 1000, bold: false, underline: Boolean(on), textColor: on ? COLOR[side] : '#000000' });
          from += text.length;
        }
      });
      call('setCellProperties', 0, at, 0, cell, { verticalAlign: 0 });
    }
    if (k % 20 === 19) await rest(k / rows.length);
  }
  call('setTableProperties', 0, at, 0, { pageBreak: 1, repeatHeader: true });
  call('endBatch');
  return doc;
}
function byLine(para) {
  const out = [[]];
  for (const { text, on } of para) text.split('\n').forEach((piece, i) => { if (i) out.push([]); if (piece) out.at(-1).push({ text: piece, on }); });
  return out;
}

const font = '<w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="Malgun Gothic"/>';
const word = (esc) => ({ text, on }, { color = '', tag = 't', bold = false, size = 20 } = {}) => text.split('\n').map((line, i) => `<w:r><w:rPr>${font}${bold ? '<w:b/>' : ''}${on && color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${size}"/>${on && color ? '<w:u w:val="single"/>' : ''}</w:rPr>${i ? '<w:br/>' : ''}<w:${tag} xml:space="preserve">${esc(line)}</w:${tag}></w:r>`).join('');

/** 신구대조표 워드 본문 */
export function toWordTable({ heads, rows }, title, esc) {
  const run = word(esc);
  const cell = (inner, fill = '') => `<w:tc><w:tcPr><w:tcW w:w="4819" w:type="dxa"/>${fill && `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`}</w:tcPr>${inner}</w:tc>`;
  const paras = (list, color) => (list.length ? list : [[]]).map((para) => `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${para.map((one) => run(one, { color })).join('')}</w:p>`).join('');
  const line = (side) => `<w:${side} w:val="single" w:sz="4" w:color="555555"/>`;
  return `<w:p><w:pPr><w:spacing w:after="200"/><w:jc w:val="center"/></w:pPr>${run({ text: title }, { bold: true, size: 30 })}</w:p><w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="4819"/><w:gridCol w:w="4819"/></w:tblGrid><w:tr><w:trPr><w:tblHeader/></w:trPr>${heads.map((text) => cell(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run({ text }, { bold: true })}</w:p>`, 'E8EDF7')).join('')}</w:tr>${rows.map(({ old, now }) => `<w:tr>${cell(paras(old, COLOR.old.slice(1)))}${cell(paras(now, COLOR.now.slice(1)))}</w:tr>`).join('')}</w:tbl><w:p/>`;
}

/** 문서 전체에 고친 곳을 '변경 내용 추적'으로 (워드에서 하나씩 받아들이거나 되돌릴 수 있음) */
export function toTracked(rows, esc, date = new Date().toISOString().slice(0, 19)) {
  const run = word(esc);
  let id = 1;
  const mark = (tag, inner) => `<w:${tag} w:id="${id++}" w:author="문서 비교" w:date="${date}Z">${inner}</w:${tag}>`;
  const para = (inner, tag) => `<w:p><w:pPr><w:spacing w:after="80"/>${tag ? `<w:rPr>${mark(tag, '')}</w:rPr>` : ''}</w:pPr>${inner}</w:p>`;
  const cut = (list) => list.map((one) => para(mark('del', one.map((r) => run(r, { tag: 'delText' })).join('')), 'del')).join('');
  const add = (list) => list.map((one) => para(mark('ins', one.map((r) => run(r)).join('')), 'ins')).join('');
  return rows.map(({ kind, old, now, from }) => {
    if (kind === 'same') return now.map((one) => para(one.map((r) => run(r)).join(''))).join('');
    if (kind === 'cut' || from) return cut(old);
    if (kind === 'add' || kind === 'move' || old.length !== 1 || now.length !== 1) return (kind === 'change' ? cut(old) : '') + add(now);
    return para(woven(old[0], now[0]).map(({ text, side }) => (side === 'same' ? run({ text }) : mark(side === 'old' ? 'del' : 'ins', run({ text }, { tag: side === 'old' ? 'delText' : 't' })))).join(''));
  }).join('');
}
/** 한 문단의 옛 글과 새 글을 한 줄로 엮음 → [{ text, side: same|old|now }] */
export function woven(old, now) {
  const out = [];
  let [i, j] = [0, 0];
  while (i < old.length || j < now.length) {
    while (old[i]?.on) out.push({ text: old[i++].text, side: 'old' });
    while (now[j]?.on) out.push({ text: now[j++].text, side: 'now' });
    if (now[j]) out.push({ text: now[j].text, side: 'same' });
    i += 1; j += 1;
  }
  return out;
}

/** 엑셀 줄 */
export const toSheet = ({ heads, rows }, title) => [[title], ['위치', '구분', ...heads], ...rows.filter(({ kind }) => KIND[kind]).map(({ label, kind, old, now }) => [label, KIND[kind], textOf(old), textOf(now)])];

/** 메일·카톡에 붙일 글 */
export const toText = ({ heads, rows }, title) => [title, ...rows.filter(({ kind }) => KIND[kind]).map(({ label, kind, old, now }) => [`[${KIND[kind]}] ${label}`.trim(), old.length && `${heads[0]}: ${textOf(old)}`, now.length && `${heads[1]}: ${textOf(now)}`].filter(Boolean).join('\n'))].join('\n\n');
