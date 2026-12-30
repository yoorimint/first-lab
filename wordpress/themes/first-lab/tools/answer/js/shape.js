// 토막들 → 종이에 놓을 줄들: 글머리표, 글씨 크기, 들여쓰기를 정함. 한글과 워드가 같은 줄을 씀. 화면 없이 계산만 (검사: tests/test_answer_tool.mjs)
import { linesOf, parseMath } from './math.js';
import { textOf } from './parse.js';

/** 관공서 번호: 1. 가. 1) 가) (1) (가) ① ㉮ */
const GA = [...'가나다라마바사아자차카타파하'];
const NUMBERS = [(n) => `${n}.`, (n) => `${GA[(n - 1) % 14]}.`, (n) => `${n})`, (n) => `${GA[(n - 1) % 14]})`, (n) => `(${n})`, (n) => `(${GA[(n - 1) % 14]})`];
const ring = (n) => (n <= 20 ? String.fromCharCode(0x245f + n) : `(${n})`);
/**
 * heads: 제목 단계마다 글씨 크기(본문에 더함). mark(깊이, 차례): 글머리표. deep: 제목도 글머리표 단계에 들어가는지.
 * step: 단계마다 들여쓰는 폭(글자 수). first: 문단 첫 줄 들여쓰기
 */
export const LOOKS = {
  clean: { name: '깔끔한 문서', hint: '굵은 제목, 점 목록', font: '맑은 고딕', size: 11, space: 160, title: 7, heads: [3, 1.5, 0.5], dots: ['•', '-', '·'], step: 1 },
  office: { name: '보고서 □ ○ -', hint: '관공서와 회사 보고서', font: '함초롬바탕', size: 13, space: 160, title: 6, heads: [2, 1, 0], deep: true, dots: ['□', '○', '-', '·'], step: 1, strip: true },
  notice: { name: '공문 1. 가. 1)', hint: '공문서 번호 차례', font: '함초롬바탕', size: 12, space: 160, title: 5, heads: [0, 0, 0], deep: true, numbers: true, step: 1, strip: true },
  report: { name: '과제 리포트', hint: '1. 1.1 번호, 첫 줄 들여쓰기', font: '함초롬바탕', size: 11, space: 180, title: 6, heads: [3, 1, 0.5], dots: ['•', '-', '·'], step: 1, first: 1, chapter: true, strip: true },
};
export const FONTS = ['맑은 고딕', '함초롬바탕', '함초롬돋움', '바탕', '굴림', '휴먼명조', 'HY헤드라인M'];

const OWN = /^(?:\d{1,2}(?:\.\d{1,2})+[.)]?|\d{1,2}[.)]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[.)]?|[IVX]{1,4}\.|[가나다라마바사아자차카타파하][.)]|\(\d{1,2}\)|[①-⑳]|[□○■●▶•])\s*(?=\S)/u;
/** 제목에 이미 붙은 번호를 떼어 냄 ('1. 개요' → '개요') */
export function stripNumber(runs) {
  const i = runs.findIndex(({ text }) => text?.trim());
  if (i < 0) return runs;
  const text = runs[i].text.trimStart();
  const less = text.replace(OWN, '');
  const own = less !== text && (less || runs.length > i + 1);
  return own ? [...(less ? [{ ...runs[i], text: less }] : []), ...runs.slice(i + 1)] : runs;
}
const ATTACH = /^붙\s?임\s*[:：]?\s*/;
/** 앞에서 n 글자를 뺌 */
function dropFront(runs, n) {
  const out = [];
  for (const run of runs) { const cut = run.text === undefined ? 0 : Math.min(n, run.text.length); n -= cut; if (!cut || cut < run.text.length) out.push(cut ? { ...run, text: run.text.slice(cut) } : run); }
  return out;
}
/** '붙임 1. 점검표 1부.'와 그 아래 '2. …'를 한 묶음으로 → { type: 'attach', papers: [{ no, runs }] } */
export function attached(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const [block, said] = [raw[i], raw[i].runs ? textOf(raw[i].runs) : ''];
    const front = ['para', 'head'].includes(block.type) ? ATTACH.exec(said) : null;
    const rest = front ? splitLines(dropFront(block.runs, front[0].length)) : [];
    const next = raw[i + 1];
    const isList = next?.type === 'item' && next.no !== null;
    if (!front || (!rest.length && !isList) || (rest.length && !/^\d{1,2}\./.test(textOf(rest[0])) && !/\s\d+\s?(?:부|매|장|식|건)(?![가-힣])|[부매장식]\.|끝\.?$/.test(said))) { out.push(block); continue; }
    const papers = rest.map((runs) => { const no = /^\s*(\d{1,2})\.\s*/.exec(textOf(runs)); return no ? { no: Number(no[1]), runs: dropFront(runs, no[0].length) } : { no: null, runs }; });
    while (raw[i + 1]?.type === 'item' && raw[i + 1].no !== null && raw[i + 1].deep === 0 && (!papers.length || papers.at(-1).no)) { i += 1; papers.push({ no: papers.length + 1, runs: raw[i].runs }); }
    out.push({ type: 'attach', papers: papers.map((one) => ({ ...one, runs: plainRuns(one.runs) })) });
  }
  return out;
}
const isBoldLine = ({ type, runs }) => type === 'para' && runs.every((run) => run.text !== undefined && (run.b || !run.text.trim())) && textOf(runs).trim().length <= 50 && !textOf(runs).includes('\n') && !/[.!?]$/.test(textOf(runs).trim());
const plainRuns = (runs) => runs.map(({ b, ...run }) => run);

/** 굵은 글씨뿐인 짧은 줄은 제목으로, 제목 단계는 0부터 빈틈없이 → { title: runs | null, blocks } */
export function outline(raw) {
  const levels = raw.filter(({ type }) => type === 'head').map(({ level }) => level);
  const under = Math.max(0, ...levels) + 1;
  const blocks = raw.map((block, i) => (isBoldLine(block) && raw[i + 1] ? { type: 'head', level: under, runs: block.runs } : block));
  const [first] = blocks;
  const heads = blocks.filter(({ type }) => type === 'head');
  const isTitle = first?.type === 'head' && heads.length > 0 && heads.every((one) => one === first || one.level > first.level) && (heads.length > 1 || first.level === 1 || blocks.length > 2);
  const rest = isTitle ? blocks.slice(1) : blocks;
  const above = []; // 지금 제목의 윗 제목들
  const deepOf = (level) => { while (above.length && above.at(-1) >= level) above.pop(); return above.push(level) - 1; };
  const tidy = (runs) => { const out = plainRuns(runs).map((run) => ({ ...run })); const last = out.at(-1); if (last?.text) last.text = last.text.replace(/\s*[:：]\s*$/, ''); return out; };
  return { title: isTitle ? tidy(first.runs) : null, blocks: rest.map((block) => (block.type === 'head' ? { ...block, deep: deepOf(block.level), runs: tidy(block.runs) } : block)) };
}

const widthOf = (text) => [...text].reduce((n, c) => n + (c > '\u2000' ? 1 : /[A-Z]/.test(c) ? 0.65 : 0.5), 0);
/** runs 를 줄바꿈마다 나눔 */
export function splitLines(runs) {
  const out = [[]];
  for (const run of runs) {
    if (run.text === undefined) { out.at(-1).push(run); continue; }
    run.text.split('\n').forEach((text, i) => { if (i) out.push([]); if (text) out.at(-1).push({ ...run, text }); });
  }
  return out.filter((line, i) => line.length || (i && i < out.length - 1));
}

/**
 * → 줄들 [{ kind, runs, mark, size, bold, align, left, hang, first, before, after, keep }] 또는 { kind: 'table', rows: [[[줄 runs]]], head, align, size, left }.
 * how: { look, title: 적은 제목(글), font, size, space }. 길이는 모두 pt.
 * left: 첫 줄의 자리, hang: 둘째 줄부터 더 들여쓰는 폭(글머리표의 폭)
 */
export function toLines(raw, how) {
  const look = LOOKS[how.look];
  const size = how.size || look.size;
  const { title, blocks } = outline(attached(raw));
  const out = [];
  const heading = how.title === undefined ? title : how.title ? [{ text: how.title }] : null;
  if (heading) out.push({ kind: 'title', runs: heading, size: size + look.title, bold: true, align: 'center', left: 0, hang: 0, before: 0, after: size * 0.6 });
  const counts = []; // 단계마다 지금 번호
  const chapter = [];
  let under = 0; // 지금 제목 아래의 글머리표 단계
  const step = (deep) => deep * look.step * size;
  const markOf = (deep, no, own, fixed = false) => {
    if (look.numbers && !fixed) { counts.length = deep + 1; counts[deep] = (counts[deep] ?? (no ?? 1) - 1) + 1; return NUMBERS[deep % NUMBERS.length](counts[deep]); }
    if (own && (fixed || !look.deep)) return own;
    if (no !== null && !(look.deep && (own || !deep))) return look.deep ? ring(no) : `${no}.`; // □ 아래에 가. 1) 이 섞이지 않게
    return look.dots[Math.min(deep, look.dots.length - 1)];
  };
  const put = (line) => {
    const { mark = '', runs, left, ...more } = line;
    const hang = mark ? widthOf(`${mark} `) * more.size : 0;
    splitLines(runs).forEach((one, i) => out.push({ align: '', before: 0, after: 0, ...more, runs: one, mark: i ? '' : mark, left: i ? left + hang : left, hang: i ? 0 : hang, ...(i && { before: 0, more: true }) })); // more: 앞줄과 같은 문단
  };
  blocks.forEach((block, i) => {
    const isNear = blocks[i - 1]?.type === block.type;
    if (block.type === 'head') {
      const deep = Math.min(block.deep, 5);
      const runs = look.strip ? stripNumber(block.runs) : block.runs;
      const plus = look.heads[Math.min(deep, look.heads.length - 1)];
      let mark = '';
      if (look.deep) { mark = markOf(deep, null); under = deep + 1; } else if (look.chapter) { chapter.length = deep + 1; for (let k = 0; k <= deep; k += 1) chapter[k] ??= k < deep ? 1 : 0; chapter[deep] += 1; mark = deep ? chapter.join('.') : `${chapter[0]}.`; }
      put({ kind: 'head', deep, mark, runs, size: size + plus, bold: true, left: look.deep ? step(deep) : 0, before: size * (deep ? 0.7 : 1.1), after: size * 0.3, keep: true });
      return;
    }
    if (block.type === 'item') {
      const deep = under + block.deep;
      const box = /^[☐☑]\s*/.exec(block.runs[0]?.text ?? ''); // 할 일의 네모는 그대로 글머리표가 됨
      put({ kind: 'item', mark: box ? box[0].trim() : markOf(look.deep ? deep : block.deep, block.no, block.own, block.note), runs: box ? dropFront(block.runs, box[0].length) : block.runs, size, left: step(look.deep ? deep : block.deep + 0.5), before: block.note && !blocks[i - 1]?.note ? size : isNear ? 0 : size * 0.2, after: size * 0.15 });
      return;
    }
    if (look.numbers && counts.length > under) counts.length = under; // 문단이나 표가 끼면 다음 목록은 처음부터
    const left = look.deep ? step(under) : 0;
    if (block.type === 'attach') {
      const inset = widthOf('붙임  ') * size;
      block.papers.forEach(({ no, runs }, n) => put({ kind: 'attach', mark: `${n ? '' : `붙임 ${no ? ' ' : ''}`}${no ? `${no}.` : ''}`, runs, size, left: n ? inset : 0, before: n ? 0 : size * (look.numbers ? 1.6 : 0.8), after: size * 0.15 }));
      return;
    }
    if (block.type === 'para') put({ kind: 'text', runs: block.runs, size, left: left + (block.deep ? step(block.deep + 0.5) : 0), first: look.first && !block.deep ? look.first * size : 0, after: size * 0.45 });
    else if (block.type === 'quote') put({ kind: 'quote', runs: block.runs, size, left: left + size, after: size * 0.3 });
    else if (block.type === 'code') block.text.split('\n').forEach((text) => out.push({ kind: 'code', runs: [{ text: text || ' ', code: true }], mark: '', size: size - 1, align: 'left', left: left + size, hang: 0, before: 0, after: 0 }));
    else if (block.type === 'math') for (const node of linesOf(parseMath(block.tex))) out.push({ kind: 'math', runs: [{ tex: block.tex, node }], mark: '', size, align: 'center', left: 0, hang: 0, before: size * 0.3, after: size * 0.3 });
    else if (block.type === 'table') out.push(tableLine(block, { size: Math.max(9, Math.min(size - 1, how.size ? 14 : 12)), left: 0 }));
  });
  if (look.numbers && how.end !== false) finish(out, size);
  out.forEach((line, i) => { if (out[i - 1]?.kind === 'table') line.before = Math.max(line.before, size * 0.7); });
  return out.map((line) => (line.runs ? { ...line, runs: line.runs.map((run) => (run.tex !== undefined && !run.node ? { ...run, node: parseMath(run.tex) } : run)) } : line));
}

/** 공문은 마지막 글에서 두 칸 띄우고 '끝.'으로 맺음. 표로 끝나면 표 아래 줄에 */
function finish(out, size) {
  const last = out.at(-1);
  const run = last?.runs?.at(-1);
  if (run?.text) run.text = run.text.replace(/(^|[.\s])\s*끝\s*\.?\s*$/, '$1').trimEnd();
  if (last?.runs && !last.mark && !textOf(last.runs).trim()) { out.pop(); if (out.length) finish(out, size); return; }
  if (last?.runs && last.kind !== 'math' && last.kind !== 'code') last.runs = [...last.runs, { text: '  끝.' }];
  else out.push({ kind: 'text', runs: [{ text: '  끝.' }], mark: '', size, align: '', left: 0, hang: 0, before: 0, after: 0 });
}

/* ---------- 표 ---------- */
const NUMBER = /^[-+−△▲(]?[₩$€]?\s?\d[\d,.]*\s?(?:%|원|만\s?원|억\s?원|억|명|개|건|회|점|배|kg|g|km|m|시간|일)?\)?$/;
/** 열마다 맞춤: 적혀 있으면 그대로, 숫자 열은 오른쪽, 짧은 열은 가운데 */
export function alignsOf(rows, given = []) {
  return rows[0].map((_, c) => {
    if (given[c]) return given[c];
    const own = rows.slice(1).map((row) => textOf(row[c]).trim()).filter(Boolean);
    if (own.length && own.every((text) => NUMBER.test(text) || /^[-–—]$/.test(text))) return 'right';
    return own.length && own.every((text) => widthOf(text) <= 5) ? 'center' : 'left';
  });
}
const ROOM = 420; // A4 본문의 폭 (pt)
const PAD = 1.6; // 칸 안쪽 여백 (글자 수)
/** 열마다 폭의 몫 (합이 1). 긴 글이 있는 열은 넓게, 짧은 열은 글이 안 꺾이게 */
export function widthsOf(rows, size = 10) {
  const cols = rows[0].map((_, c) => { // least 낱말이 안 쪼개지는 폭, snug 짧은 칸은 한 줄에 드는 폭, most 넉넉한 폭
    const lines = rows.map((row) => textOf(row[c]).split('\n').map(widthOf)).flat();
    const words = rows.flatMap((row) => textOf(row[c]).split(/\s+/).map(widthOf));
    const line = Math.max(...lines, 2);
    const word = Math.min(9, Math.max(...words, 2));
    return { least: word + PAD, snug: (line <= 10 ? line : line > 20 ? 14 : word) + PAD, most: Math.min(34, line) + PAD };
  });
  const room = ROOM / size;
  const sumOf = (key) => cols.reduce((n, one) => n + one[key], 0);
  const [from, to] = sumOf('snug') <= room ? ['snug', 'most'] : ['least', 'snug'];
  const [low, high] = [sumOf(from), sumOf(to)];
  const share = high <= room || high === low ? 1 : Math.max(0, Math.min(1, (room - low) / (high - low)));
  const wide = cols.map((one) => one[from] + (one[to] - one[from]) * share);
  const sum = wide.reduce((a, b) => a + b, 0);
  return Object.assign(wide.map((one) => one / sum), { tight: sumOf('least') > room });
}
function tableLine({ rows, align }, { size: want, ...more }) {
  let size = want; // 칸이 많으면 숫자가 쪼개지지 않을 때까지 글씨를 줄임
  while (size > 7 && widthsOf(rows, size).tight) size -= 0.5;
  const cells = rows.map((row) => row.map((runs) => splitLines(runs.map((run) => (run.tex !== undefined ? { ...run, node: parseMath(run.tex) } : run)))));
  return { kind: 'table', rows: cells, align: alignsOf(rows, align), widths: [...widthsOf(rows, size)], size, before: 0, after: 0, ...more };
}
