// PDF 의 글자 자리 → 마크다운. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { toCells, toGrid } from '../../pdf/js/text.js';
import { bodyOnly, rowsOf } from '../../diff/js/paras.js';
import { WRAP } from '../../diff/js/rows.js';
import { isChapter, tableOf } from './md.js';

const right = (run) => run.x + run.w;
/** 두 단으로 짠 쪽이면 가운데 빈 세로줄의 자리. 줄 대부분이 그 자리를 비워 두고, 양쪽에 긴 글줄이 있을 때만 */
export function gutterOf(lines, width) {
  if (lines.length < 12) return null;
  const long = (runs) => runs.length && right(runs.at(-1)) - runs[0].x > width * 0.28 && runs.reduce((n, r) => n + r.text.length, 0) > 12;
  for (let x = width * 0.42; x <= width * 0.58; x += width * 0.01) {
    const clear = lines.filter(({ runs }) => !runs.some((r) => r.x < x && right(r) > x));
    const both = clear.filter(({ runs }) => long(runs.filter((r) => r.x < x)) && long(runs.filter((r) => r.x >= x)));
    if (clear.length > lines.length * 0.7 && both.length > lines.length * 0.4) return x;
  }
  return null;
}
/** 줄의 한쪽 단만. 옆 단에 큰 제목이 나란히 있어도 제 글씨 크기로 */
const part = (line, runs) => ({ ...line, runs, size: Math.max(...runs.map((run) => run.size ?? line.size)) });
/** 두 단이면 왼쪽을 다 읽고 오른쪽을. 온 폭을 쓰는 줄(제목)이 나오면 거기서 끊음 */
export function inOrder(lines, width) {
  const x = gutterOf(lines, width);
  if (x === null) return [lines];
  const out = [];
  let [left, other] = [[], []];
  const flush = () => { out.push(left, other); [left, other] = [[], []]; };
  for (const line of lines) {
    if (line.runs.some((r) => r.x < x && right(r) > x)) { flush(); out.push([line]); continue; }
    const [a, b] = [line.runs.filter((r) => r.x < x), line.runs.filter((r) => r.x >= x)];
    if (a.length) left.push(part(line, a));
    if (b.length) other.push(part(line, b));
  }
  flush();
  return out.filter((one) => one.length);
}

/** 한글 낱말 가운데서 넘어간 줄에 하는 표시 (마지막 글자 바로 앞) */
const TORN = '\u0002';
/** 줄 끝에 빈칸을 남기는 문서면, 빈칸 없이 한글로 끝난 줄은 낱말 가운데서 넘어간 것. 표의 칸마다도 넘어가므로 줄 안의 토막도 봄 */
export function markTorn(pages) {
  const all = pages.flat();
  if (all.filter(({ tail }) => tail).length <= all.length * 0.15) return pages;
  const mark = (run) => ({ ...run, text: `${run.text.slice(0, -1)}${TORN}${run.text.slice(-1)}` });
  return pages.map((lines) => lines.map((line) => ({ ...line, runs: line.runs.map((run, i) => ((i === line.runs.length - 1 ? !line.tail : run.tail === false) && /[가-힣]$/.test(run.text) ? mark(run) : run)) })));
}
/** 줄 끝의 영어 줄표 자리. 없앨지 남길지는 문서를 다 읽은 뒤에 정함 (mend) */
const HYPHEN = '\u0004';
/** 'atten-/tion' → attention, 'English-/to' → English-to. 문서의 다른 곳에 나온 낱말로 가림 */
export function mend(md) {
  if (!md.includes(HYPHEN)) return md;
  const known = new Set(md.toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g));
  const parts = new Set(md.replaceAll(HYPHEN, '\n').toLowerCase().match(/[a-z]{2,}/g));
  return md.replace(new RegExp(`([A-Za-z]+)${HYPHEN}([A-Za-z]+)`, 'g'), (_, a, b) => {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()];
    if (known.has(x + y)) return a + b;
    const whole = known.has(`${x}-${y}`) || /^[A-Z]/.test(b) || (parts.has(x) && parts.has(y) && count(md, x) > 1 && count(md, y) > 1);
    return whole ? `${a}-${b}` : a + b;
  }).replaceAll(HYPHEN, '');
}
const count = (md, word) => md.match(new RegExp(`(?:^|[^A-Za-z])${word}(?![A-Za-z])`, 'gi'))?.length ?? 0;
/** 넘어간 줄을 이음: 낱말 가운데면 붙이고, 영어 줄표는 표시만, 나머지는 띄움 */
export const glue = (text) => text
  .replace(new RegExp(`${TORN}(.)${WRAP}(?=[가-힣])`, 'g'), '$1')
  .replace(new RegExp(`([A-Za-z])-${WRAP}(?=[A-Za-z])`, 'g'), `$1${HYPHEN}`)
  .replace(new RegExp(WRAP, 'g'), ' ').replaceAll(TORN, '');

const WIDE = 0.25; // 칸의 이만큼이 한 줄에 여러 토막을 담고 있으면 세로선이 없는 표
/** 칸을 다 나눈 선인가. 논문의 표처럼 몇 줄마다 가로선만 그은 것이면 글자 자리로 나누는 편이 맞음. cells: [{ row, right 오른쪽 선, lines: [{ y, end 글이 끝난 자리, first 첫 낱말의 폭, parts 토막 수, text }] }] */
export function isRuled(cells) {
  if (cells.filter(({ lines }) => lines.some(({ parts }) => parts > 1)).length > cells.length * WIDE) return false;
  if (cells.some(({ lines }) => lines.length > 2 && lines.every(({ text }) => /^[-+]?[\d.,]+%?$/.test(text)))) return false; // 숫자가 줄줄이 한 칸에
  const more = cells.map((cell) => ({ row: cell.row, y: cell.lines.slice(1).map(({ y }) => y), loose: cell.lines.slice(1).some((line, i) => cell.right - cell.lines[i].end > line.first + line.size * 1.5) })); // loose: 다음 낱말이 들어갈 자리가 있는데 줄이 바뀐 칸
  return !more.some((cell) => {
    const row = more.filter(({ row }) => row === cell.row);
    const level = row.filter(({ y }) => y.some((one) => cell.y.some((other) => Math.abs(one - other) < 2)));
    return cell.loose && level.length > 1 && level.length * 2 > row.length; // 여러 줄이 높이를 맞춰 한 칸에 들어 있음
  });
}
/** 선이 있는 표: 칸 안의 글을 줄마다 이어 표로 만들고, 나머지 글줄을 남김. grids: [{ rows, cols, cells: [{ row, col, rowSpan, colSpan, x, y, w, h }] }] */
export function fillGrids(lines, grids = []) {
  let rest = lines;
  const tables = [];
  for (const { rows, cols, cells } of grids) {
    const height = (line) => line.y - line.size * 0.35; // 글자의 가운데 높이
    const isIn = (run, line, { x, y, w, h }) => run.x + run.w / 2 > x && run.x + run.w / 2 < x + w && height(line) > y && height(line) < y + h;
    const grid = rows.slice(1).map(() => cols.slice(1).map(() => ''));
    const side = rows.slice(1).map(() => cols.slice(1).map(() => false));
    const full = cells.map((cell) => ({ ...cell, right: cell.x + cell.w, lines: rest.map((line) => ({ ...line, runs: line.runs.filter((run) => isIn(run, line, cell)) })).filter(({ runs }) => runs.length).map((line) => {
      const parts = toCells(line);
      const text = parts.map((part) => part.text).join(' ');
      return { x: parts[0].x, y: line.y, size: line.size, text, parts: parts.length, end: right(line.runs.at(-1)), first: (parts[0].w * text.split(' ')[0].length) / parts[0].text.length };
    }) })).filter(({ lines: own }) => own.length);
    if (full.length < Math.max(3, cells.length * 0.2) || !isRuled(full)) continue; // 그림이나 그래프의 선이거나 덜 그은 표
    for (const cell of full) {
      const text = glue(cell.lines.map(({ text: one }) => one).reduce((all, one) => `${all}${MARK.test(one) ? '\n' : WRAP}${one}`));
      for (let r = 0; r < cell.rowSpan; r += 1) for (let c = 0; c < (cell.colSpan >= cols.length - 1 ? 1 : cell.colSpan); c += 1) { grid[cell.row + r][cell.col + c] = text; side[cell.row + r][cell.col + c] = c > 0; }
    }
    const md = tableOf(grid, side);
    if (!md) continue;
    const whole = { x: cols[0], y: rows[0], w: cols.at(-1) - cols[0], h: rows.at(-1) - rows[0] };
    rest = rest.map((line) => ({ ...line, runs: line.runs.filter((run) => !isIn(run, line, whole)) })).filter(({ runs }) => runs.length);
    const [from, to] = [Math.min(...full.map((cell) => Math.min(...cell.lines.map(({ x }) => x)))), Math.max(...full.flatMap((cell) => cell.lines.map(({ end }) => end)))];
    tables.push({ md, y: whole.y, x: from, w: to - from }); // 글자가 있는 폭: 테두리는 옆 단으로 조금 넘어가기도 함
  }
  return { rest, tables };
}

/** 오른쪽 끝이 들쭉날쭉한 글: 문장이 안 끝났고 다음 줄이 이어지는 말이면 한 문단 */
const goesOn = (before, text) => (/[\p{L},]$/u.test(before) && /^[a-z]/.test(text)) || (before.length > 20 && /[가-힣)](?:을|를|은|는|이|가|의|에|에서|와|과|및|또는|하여|하고|하는|되는|위한|따라)$/.test(before) && /^[가-힣「(\d]/.test(text) && !MARK.test(text));

/** 글머리표가 글과 떨어져 있어 칸 둘로 보인 줄 → 목록 한 줄 */
const bulleted = (row) => (row.cells.length === 2 && /^[•·▪■□●○◦\-–\ue000-\uf8ff]$/u.test(row.cells[0].text.trim()) ? { ...row, cells: [{ ...row.cells[1], text: `- ${row.cells[1].text}` }] } : row);
const hasTable = ({ cells }) => cells.some(({ text }) => text.includes('\u0003'));
const isRow = (row) => row.cells.length > 1 && !hasTable(row);
/** 표의 줄 사이에 바짝 끼어 있는 짧은 말 하나 ('(A)', '소계') */
const isBetween = (row, next) => next && isRow(next) && !hasTable(row) && row.cells[0].text.length <= 8 && row.gap < row.size * 1.6 && next.gap < next.size * 1.6 && row.page === next.page;
const FORMULA = 30; // 지수·아래 글자가 이보다 많으면 수식이 많은 문서
export const isMathy = (pages) => pages.reduce((n, { small = 0 }) => n + small, 0) > FORMULA;
const BIG = 1.15; // 본문보다 이만큼 크면 제목
const MARK = /^(?:[□○●◦ㅇ■▶▷※☞*·•\-–]|\(?\d+[.)]|[①-⑳])/;
/** '3.2.1 자료 모으기' → 5단계 제목 (0이면 제목이 아님) */
const depthOf = (text) => { const no = /^(\d{1,2}(?:\.\d{1,2}){1,3})\.? {1,3}[가-힣A-Z]\p{L}/u.exec(text); return no && text.length <= 70 && !/(?:[.,:;]|다|요|음|함)$/.test(text) ? Math.min(6, no[1].split('.').length + 2) : 0; };
const TABLE = /\u0003(\d+)\u0003/g; // 스캔에서 칸째로 읽은 표가 들어갈 자리
/** pages: [{ lines, width, tables?: [{ md, x, y, w }] 이미 읽은 표, grids?: 표 선(fillGrids) }] → 마크다운 */
export function fromPages(raw) {
  const pages = markTorn(bodyOnly(raw.map(({ lines }) => lines))).map((lines, i) => { const { rest, tables } = fillGrids(lines, raw[i].grids); return { lines: rest, width: raw[i].width, tables: [...raw[i].tables ?? [], ...tables] }; });
  const tables = pages.flatMap((page) => page.tables);
  const place = ({ tables: own }) => own.map((table) => ({ y: table.y, size: 10, runs: [{ ...table, size: 10, text: `\u0003${tables.indexOf(table)}\u0003` }] }));
  const kept = pages.map((page) => [...page.lines, ...place(page)].sort((a, b) => a.y - b.y));
  const rows = kept.flatMap((lines, i) => inOrder(lines, pages[i].width).flatMap((part) => rowsOf(part).map((row) => ({ ...bulleted(row), page: i }))));
  const sizes = new Map();
  for (const { cells, size } of rows) { const key = Math.round(size * 2) / 2; sizes.set(key, (sizes.get(key) ?? 0) + cells.reduce((n, { text }) => n + text.length, 0)); }
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const isHead = ({ cells, size }) => cells.length === 1 && size > usual * BIG && cells[0].text.length <= 60 && (!MARK.test(cells[0].text) || /^\d+[.)] \S/.test(cells[0].text)) && /[\p{L}]/u.test(cells[0].text);
  const heads = [...new Set(rows.filter(isHead).map(({ size }) => Math.round(size)))].sort((a, b) => b - a);
  const mathy = isMathy(raw);
  const told = new Set(); // 수식이 흐트러질 수 있다고 적은 쪽
  const out = [];
  for (let i = 0; i < rows.length;) {
    let end = i;
    while (end < rows.length && (isRow(rows[end]) || (end > i && isBetween(rows[end], rows[end + 1])))) end += 1;
    if (end - i > 1) {
      out.push(tableOf(toGrid(rows.slice(i, end).map(({ cells }) => cells)).map((row) => row.map(glue))));
      i = end;
      continue;
    }
    const row = rows[i];
    let text = glue(row.cells.map((cell) => cell.text).join('  ').replace(new RegExp(`${WRAP}(?=[•▪●] )`, 'g'), '\n\n')).normalize('NFC').trim().replace(/^[•·▪●] ?(?=\S)/gm, '- ');
    if (mathy && !told.has(row.page) && /[√∑∏∫]/.test(text)) { told.add(row.page); text += ` (수식이 흐트러졌을 수 있음: 원본 ${row.page + 1}쪽 확인)`; }
    if (hasTable(row)) out.push(text.replace(TABLE, (_, k) => `\n\n${tables[k].md}\n\n`).trim());
    else if (text && row.cells.length === 1 && !isHead(row) && out.length && !/^[#|]/.test(out.at(-1)) && goesOn(out.at(-1), text)) out.push(`${out.pop()} ${text}`);
    else if (text) out.push(isHead(row) ? `${'#'.repeat(Math.min(3, heads.indexOf(Math.round(row.size)) + 1))} ${text}` : isChapter(text) ? `## ${text}` : depthOf(text) && row.cells.length === 1 ? `${'#'.repeat(depthOf(text))} ${text}` : text);
    i += 1;
  }
  return tight(mend(out.filter(Boolean).join('\n\n')));
}
/** 나란한 목록은 사이를 띄우지 않음 */
const tight = (md) => md.replace(/^(- .*|\d+[.)] .*)\n\n(?=(-|\d+[.)]) )/gm, (all, item, next) => (item.startsWith('- ') === (next === '-') ? `${item}\n` : all));
