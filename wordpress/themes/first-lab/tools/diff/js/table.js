// 견준 결과 → 신구대조표 (한글·워드·PDF·엑셀)와 고친 곳이 표시된 워드. 화면 없이 검사할 수 있는 것만
import { CELL, headOf, shown, textOf, weave } from './rows.js';

/** law: 관공서에서 쓰는 모양. 같은 글은 줄표로, 같은 항은 (생 략) (현행과 같음) 으로 */
export const STYLES = { plain: ['고치기 전', '고친 뒤'], law: ['현 행', '개 정 안'] };
export const KIND = { change: '고침', add: '새로 넣음', cut: '뺌', move: '자리 옮김' };

const say = (text) => [[{ text, on: false }]];
const NEW = say('<신 설>');
const GONE = say('<삭 제>');
/** 같은 글 대신 넣는 줄표. 사이를 띄워야 한글·PDF 에서 줄 끝까지 차고 넘어감 (붙이면 한 낱말로 보고 통째로 다음 줄로 감) */
const dashes = (text) => Array(Math.max(3, Math.round([...text.replace(/\s/g, '')].reduce((n, c) => n + (c > '\u2000' ? 0.95 : 0.5), 0)))).fill('-').join(' ');
/** at 부터의 조문 이름이 끝나는 자리 (없으면 at) */
const headEnd = (text, at = 0) => { const head = headOf(text.slice(at)); return head ? text.indexOf(head.at(-1), at + text.slice(at).search(/\S/) + head.length - 1) + 1 : at; };
/** 맨 앞의 '제3조(목적) ①' 이 몇 글자인지 */
const headLength = (text) => headEnd(text, headEnd(text));
const ending = (text) => (/\.\s*$/.test(text) ? '.' : ''); // 문장이 끝나는 줄표 뒤에는 마침표
/** 문단에서 같은 글은 줄표로. 맨 앞의 조문 이름은 남김 */
function dashed(para) {
  const runs = [];
  for (const run of para) { const last = runs.at(-1); if (last && last.on === run.on) last.text += run.text; else runs.push({ ...run }); }
  const text = textOf([para]);
  const head = text.includes(CELL) ? text.indexOf(CELL) : headLength(text); // 표의 줄은 첫 칸(항목 이름)도 남김
  let at = 0;
  return runs.flatMap((run) => {
    const from = at;
    at += run.text.length;
    if (run.on) return [run];
    const keep = Math.max(0, Math.min(run.text.length, head - from));
    const rest = run.text.slice(keep);
    const lead = from ? ' ' : keep && /^\s/.test(rest) ? ' ' : '';
    return [keep && { ...run, text: run.text.slice(0, keep) }, rest && { on: false, text: rest.trim() ? `${lead}${rest.split(CELL).map((one) => (one.trim() ? dashes(one) + ending(one) : '')).join(CELL)}${at < head || run === runs.at(-1) ? '' : ' '}` : rest }].filter(Boolean);
  });
}
/* 항·호·목의 깊이 */
const DEPTH = [[/^[①-⑳]/, 1], [/^\d/, 2], [/^[가-하][.)]/, 3]];
const LOOSE = 9; // 번호가 없는 글
/** 문단 맨 앞 → { big: '제3조(목적)', head: '①', depth } */
function place(paras) {
  const text = textOf(paras.slice(0, 1));
  const first = headOf(text);
  const big = first && !DEPTH.some(([is]) => is.test(first)) ? first : '';
  const head = big ? headOf(text.slice(headEnd(text))) : first;
  return { big, head, depth: DEPTH.find(([is]) => is.test(head))?.[1] ?? (big ? 0 : LOOSE) };
}
/** 안 바뀐 항들 → ['제3조(지원) ①ㆍ②', '1. ∼ 3.']. next: 다음에 나올 바뀐 줄의 깊이. 위 항에 딸린 호는 위 항에 들어감 */
function skipped(rows, next) {
  const list = rows.map(({ now }) => place(now));
  let least = Math.max(next, Math.min(...list.map(({ depth }) => depth)));
  const kept = list.reduceRight((out, one) => { if (one.depth > least) return out; least = one.depth; return [one, ...out]; }, []);
  const groups = [];
  for (const one of kept) { const last = groups.at(-1); if (last && !one.big && last[0].depth === one.depth) last.push(one); else groups.push([one]); }
  return groups.map((group) => {
    const [first, last] = [group[0], group.at(-1)];
    const names = group.length > 1 && first.head ? `${first.head}${group.length === 2 ? 'ㆍ' : ' ∼ '}${last.head}` : first.head;
    return [first.big, names].filter(Boolean).join(' ');
  });
}
const indent = (paras) => paras.map((para) => { const { depth } = place([para]); return depth === 2 || depth === 3 ? [{ text: '  '.repeat(depth - 1), on: false }, ...para] : para; });
/** '제5조(환수)' → '제5조', '②' → '제2항', '1.' → '제1호', '가.' → '가목' */
const numberOf = (head) => {
  if (/^[①-⑳]/.test(head)) return `제${head.codePointAt(0) - 0x245f}항`;
  if (/^\d+\s*[.)]/.test(head)) return `제${parseInt(head, 10)}호`;
  return /^[가-하][.)]/.test(head) ? `${head[0]}목` : head.replace(/\s*[(（].*$/, '');
};
const andOf = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '과' : '와');
/** 글은 같고 번호만 바뀐 줄: '제5조(환수) (생 략)' | '제6조(환수) (현행 제5조와 같음)'. whole: 조 전체가 그러함 (아니면 '제5조(환수) ①' 처럼 항까지) */
function renumbered({ old, now }, whole) {
  const [before, after] = [old, now].map(place).map(({ big, head }) => [big, !(big && whole) && head].filter(Boolean));
  return { old: say(`${before.join(' ')} (생 략)`), now: say(`${after.join(' ')} (현행 ${andOf(before.map(numberOf).join(''))} 같음)`) };
}
export const inTable = (row) => row.kind !== 'same' && !row.from && !row.off;

/** 새 조가 나올 때마다, 조 이름으로 시작하지 않는 줄이면 이름을 앞에 */
function nameRows(out, listed) {
  out.forEach((row, i) => {
    if (out[i - 1]?.label === row.label) return;
    for (const side of ['old', 'now']) {
      const name = listed[i].home?.[side];
      if (name && row[side].length && !place(row[side]).big && !textOf(row[side]).startsWith(name)) row[side] = [[{ text: name, on: false }], ...row[side]];
    }
  });
}
/** names: 조의 중간부터 나오는 줄에 조 이름을 달아 줌 → { heads, rows: [{ label, kind, joined, old: [문단], now: [문단] }], color }. joined: 윗줄과 같은 조라 사이에 선을 안 그음 */
export function toTable(rows, { style = 'plain', names = false } = {}) {
  const listed = rows.filter(inTable);
  const law = style === 'law';
  const near = new Set(listed.map(({ label }) => label));
  /* 번호만 바뀌고 나머지는 그대로인 조 */
  const whole = new Set([...near].filter((label) => label && listed.every((row) => row.label !== label || (row.renumbered && place(row.old).big))));
  const out = [];
  let quiet = []; // 같은 조 안에서 안 바뀐 항들
  const flush = (row) => {
    if (!quiet.length) return;
    const next = row?.label === quiet[0].label ? place(row.now.length ? row.now : row.old).depth : 0;
    const [{ now }] = quiet;
    if (quiet.length === 1 && textOf(now) === place(now).big) out.push({ label: quiet[0].label, kind: 'same', old: now, now }); // '부칙' 처럼 제목뿐인 줄
    else for (const name of skipped(quiet, next)) out.push({ label: quiet[0].label, kind: 'same', old: say(`${name} (생 략)`.trim()), now: say(`${name} (현행과 같음)`.trim()) });
    quiet = [];
  };
  for (const row of rows) {
    if (row.kind === 'same' && law && near.has(row.label) && whole.has(row.label)) continue;
    if (row.kind === 'same' && law && row.label && near.has(row.label)) { if (quiet.length && quiet[0].label !== row.label) flush(); quiet.push(row); continue; }
    if (!inTable(row)) continue;
    flush(row);
    const { label, kind } = row;
    if (kind === 'add') out.push({ label, kind, old: law ? NEW : [], now: row.now });
    else if (kind === 'cut') out.push({ label, kind, old: row.old, now: law ? GONE : [] });
    else if (!law) out.push({ label, kind, old: row.old, now: row.now, renumbered: row.renumbered });
    else if (row.renumbered && headOf(textOf(row.old)) && headOf(textOf(row.now))) out.push({ label, kind, ...renumbered(row, whole.has(label)) });
    else out.push({ label, kind, old: row.old, now: row.now.map(dashed) });
  }
  flush();
  if (names && !law) nameRows(out, listed);
  const tidy = (paras) => (law ? indent(paras) : paras).map((para) => para.map((run) => ({ ...run, text: shown(run.text) })));
  return { heads: STYLES[style], rows: out.map((row, i) => ({ ...row, joined: law && Boolean(row.label) && out[i - 1]?.label === row.label, old: tidy(row.old), now: tidy(row.now) })), color: law ? { old: '#000000', now: '#000000' } : COLOR };
}

/* ---------- 저장 ---------- */
export const COLOR = { old: '#1746b8', now: '#c4291c' };
const LINE = { type: 1, width: 1, color: '#000000' };
const NO_LINE = { type: 0, width: 0, color: '#000000' };
/** 빈 한글 문서(rhwp)에 제목과 표를 채움 */
export async function fillHwp(doc, { heads, rows, color }, title, { rest = async () => {} } = {}) {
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
        call('applyParaFormatInCell', 0, at, 0, cell, n, { alignment: 'left', lineSpacing: 140, lineSpacingType: 'Percent', englishBreakUnit: 2 });
      });
      paras.forEach((para, n) => { // 서식은 글을 다 넣은 뒤에 (나눈 문단이 앞 서식을 물려받지 않게)
        let from = 0;
        for (const { text, on } of para) {
          if (text) call('applyCharFormatInCell', 0, at, 0, cell, n, from, from + text.length, { fontSize: 1000, bold: false, underline: Boolean(on), textColor: on ? color[side] : '#000000' });
          from += text.length;
        }
      });
      call('setCellProperties', 0, at, 0, cell, { verticalAlign: 0, borderLeft: LINE, borderRight: LINE, borderTop: row.joined ? NO_LINE : LINE, borderBottom: rows[k + 1]?.joined ? NO_LINE : LINE }); // 네 변을 다 적어야 먹음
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
export function toWordTable({ heads, rows, color: { old: before, now: after } }, title, esc) {
  const run = word(esc);
  const cell = (inner, fill = '', open = []) => `<w:tc><w:tcPr><w:tcW w:w="4819" w:type="dxa"/>${open.length ? `<w:tcBorders>${open.map((side) => `<w:${side} w:val="nil"/>`).join('')}</w:tcBorders>` : ''}${fill && `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`}</w:tcPr>${inner}</w:tc>`;
  const paras = (list, color) => (list.length ? list : [[]]).map((para) => `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${para.map((one) => run(one, { color })).join('')}</w:p>`).join('');
  return `<w:p><w:pPr><w:spacing w:after="200"/><w:jc w:val="center"/></w:pPr>${run({ text: title }, { bold: true, size: 30 })}</w:p><w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="4819"/><w:gridCol w:w="4819"/></w:tblGrid><w:tr><w:trPr><w:tblHeader/></w:trPr>${heads.map((text) => cell(`<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run({ text }, { bold: true })}</w:p>`, 'E8EDF7')).join('')}</w:tr>${rows.map(({ old, now, joined }, i) => {
    const open = [joined && 'top', rows[i + 1]?.joined && 'bottom'].filter(Boolean);
    return `<w:tr>${cell(paras(old, before.slice(1)), '', open)}${cell(paras(now, after.slice(1)), '', open)}</w:tr>`;
  }).join('')}</w:tbl><w:p/>`;
}

/** 문서 전체에 고친 곳을 '변경 내용 추적'으로 (워드에서 하나씩 받아들이거나 되돌릴 수 있음). 고친 뒤 문서가 워드가 아닐 때 씀. 워드면 word.js 가 원래 모양에 얹음 */
export function toTracked(rows, esc, date = localTime()) {
  const run = word(esc);
  let id = 1;
  const mark = (tag, inner) => `<w:${tag} w:id="${id++}" w:author="문서 비교" w:date="${date}Z">${inner}</w:${tag}>`;
  const say = ({ text, side }) => (side === 'same' ? run({ text }) : mark(side === 'old' ? 'del' : 'ins', run({ text }, { tag: side === 'old' ? 'delText' : 't' })));
  const line = (runs, tag) => `<w:p><w:pPr><w:spacing w:after="80"/>${tag ? `<w:rPr>${mark(tag, '')}</w:rPr>` : ''}</w:pPr>${runs.map(say).join('')}</w:p>`;
  const out = []; // { cells: 표의 줄이면 칸 수, xml }
  const put = (runs, tag) => {
    const cells = [[]];
    for (const { text, side } of runs) text.split(CELL).forEach((one, i) => { if (i) cells.push([]); if (one) cells.at(-1).push({ text: one, side }); });
    if (cells.length === 1) out.push({ xml: line(runs, tag) });
    else out.push({ cells: cells.length, xml: `<w:tr>${tag ? `<w:trPr>${mark(tag, '')}</w:trPr>` : ''}${cells.map((one) => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9638 / cells.length)}" w:type="dxa"/></w:tcPr>${line(one, tag)}</w:tc>`).join('')}</w:tr>` });
  };
  const all = (paras, side) => paras.forEach((para) => put(para.map(({ text }) => ({ text, side })), { old: 'del', now: 'ins' }[side]));
  for (const { kind, old, now, from } of rows) {
    if (kind === 'cut' || from) all(old, 'old');
    else if (kind === 'change') weave(old, now).forEach((runs) => put(runs));
    else all(now, kind === 'same' ? 'same' : 'now');
  }
  return out.map(({ cells, xml }, i) => (cells ? `${out[i - 1]?.cells === cells ? '' : grid(cells)}${xml}${out[i + 1]?.cells === cells ? '' : '</w:tbl><w:p/>'}` : xml)).join('');
}
const border = (side) => `<w:${side} w:val="single" w:sz="4" w:color="555555"/>`;
const grid = (cells) => `<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${Math.floor(9638 / cells)}"/>`.repeat(cells)}</w:tblGrid>`;
/** 변경한 때. 워드는 시간대를 안 보고 적힌 그대로 보여 줌 */
export const localTime = (now = new Date()) => new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 19);

/** 엑셀 줄 */
export const toSheet = ({ heads, rows }, title) => [[title], ['위치', '구분', ...heads], ...rows.filter(({ kind }) => KIND[kind]).map(({ label, kind, old, now }) => [label, KIND[kind], textOf(old), textOf(now)])];

/** 달라진 곳 수 → '고친 곳 3, 뺀 곳 1' */
const COUNTED = [['change', '고친 곳'], ['add', '새로 넣은 곳'], ['cut', '뺀 곳'], ['move', '자리 옮긴 곳']];
export const summary = (rows) => COUNTED.map(([kind, name]) => [name, rows.filter((row) => row.kind === kind).length]).filter(([, n]) => n).map(([name, n]) => `${name} ${n}`).join(', ');

/** 메일·카톡에 붙일 글 */
export const toText = ({ heads, rows }, title) => [`${title}\n${summary(rows)}`.trim(), ...rows.filter(({ kind }) => KIND[kind]).map(({ label, kind, old, now, renumbered }) => [`[${KIND[kind]}${renumbered ? ', 번호만' : ''}] ${label}`.trim(), old.length && `${heads[0]}: ${textOf(old)}`, now.length && `${heads[1]}: ${textOf(now)}`].filter(Boolean).join('\n'))].join('\n\n');
