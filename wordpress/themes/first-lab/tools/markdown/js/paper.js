// PDF 의 글자 자리 → 마크다운. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { toGrid } from '../../pdf/js/text.js';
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
    if (a.length) left.push({ ...line, runs: a });
    if (b.length) other.push({ ...line, runs: b });
  }
  flush();
  return out.filter((part) => part.length);
}

/** 한글 낱말 가운데서 넘어간 줄에 하는 표시 (마지막 글자 바로 앞) */
const TORN = '\u0002';
/** 줄 끝에 빈칸을 남기는 문서면, 빈칸 없이 한글로 끝난 줄은 낱말 가운데서 넘어간 것 */
export function markTorn(pages) {
  const all = pages.flat();
  if (all.filter(({ tail }) => tail).length <= all.length * 0.15) return pages;
  return pages.map((lines) => lines.map((line) => {
    const last = line.runs.at(-1);
    return line.tail || !/[가-힣]$/.test(last.text) ? line : { ...line, runs: [...line.runs.slice(0, -1), { ...last, text: `${last.text.slice(0, -1)}${TORN}${last.text.slice(-1)}` }] };
  }));
}
/** 넘어간 줄을 이음: 낱말 가운데면 붙이고, 영어 낱말을 나눈 줄표는 없애고, 나머지는 띄움 */
export const glue = (text) => text
  .replace(new RegExp(`${TORN}(.)${WRAP}(?=[가-힣])`, 'g'), '$1')
  .replace(new RegExp(`([A-Za-z])-${WRAP}(?=[a-z])`, 'g'), '$1')
  .replace(new RegExp(WRAP, 'g'), ' ').replaceAll(TORN, '');

/** 오른쪽 끝이 들쭉날쭉한 글: 문장이 안 끝났고 다음 줄이 이어지는 말이면 한 문단 */
const goesOn = (before, text) => (/[\p{L},]$/u.test(before) && /^[a-z]/.test(text)) || (before.length > 20 && /[가-힣)](?:을|를|은|는|이|가|의|에|에서|와|과|및|또는|하여|하고|하는|되는|위한|따라)$/.test(before) && /^[가-힣「(\d]/.test(text) && !MARK.test(text));

/** 글머리표가 글과 떨어져 있어 칸 둘로 보인 줄 → 목록 한 줄 */
const bulleted = (row) => (row.cells.length === 2 && /^[•·▪■□●○◦\-–\ue000-\uf8ff]$/u.test(row.cells[0].text.trim()) ? { ...row, cells: [{ ...row.cells[1], text: `- ${row.cells[1].text}` }] } : row);
const hasTable = ({ cells }) => cells.some(({ text }) => text.includes('\u0003'));
const BIG = 1.15; // 본문보다 이만큼 크면 제목
const MARK = /^(?:[□○●◦ㅇ■▶▷※☞*·•\-–]|\(?\d+[.)]|[①-⑳])/;
const TABLE = /\u0003(\d+)\u0003/g; // 스캔에서 칸째로 읽은 표가 들어갈 자리
/** pages: [{ lines, width, tables?: [{ md, x, y, w }] }] → 마크다운 */
export function fromPages(pages) {
  const tables = pages.flatMap((page) => page.tables ?? []);
  const place = ({ tables: own = [] }) => own.map((table) => ({ y: table.y, size: 10, runs: [{ ...table, size: 10, text: `\u0003${tables.indexOf(table)}\u0003` }] }));
  const kept = markTorn(bodyOnly(pages.map(({ lines }) => lines))).map((lines, i) => [...lines, ...place(pages[i])].sort((a, b) => a.y - b.y));
  const rows = kept.flatMap((lines, i) => inOrder(lines, pages[i].width).flatMap((part) => rowsOf(part).map((row) => ({ ...bulleted(row), page: i }))));
  const sizes = new Map();
  for (const { cells, size } of rows) { const key = Math.round(size * 2) / 2; sizes.set(key, (sizes.get(key) ?? 0) + cells.reduce((n, { text }) => n + text.length, 0)); }
  const usual = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const isHead = ({ cells, size }) => cells.length === 1 && size > usual * BIG && cells[0].text.length <= 60 && !MARK.test(cells[0].text) && /[\p{L}]/u.test(cells[0].text);
  const heads = [...new Set(rows.filter(isHead).map(({ size }) => Math.round(size)))].sort((a, b) => b - a);
  const out = [];
  for (let i = 0; i < rows.length;) {
    let end = i;
    while (end < rows.length && rows[end].cells.length > 1 && !hasTable(rows[end])) end += 1;
    if (end - i > 1) {
      out.push(tableOf(toGrid(rows.slice(i, end).map(({ cells }) => cells)).map((row) => row.map(glue))));
      i = end;
      continue;
    }
    const row = rows[i];
    const text = glue(row.cells.map((cell) => cell.text).join('  ')).normalize('NFC').trim();
    if (hasTable(row)) out.push(text.replace(TABLE, (_, k) => `\n\n${tables[k].md}\n\n`).trim());
    else if (text && row.cells.length === 1 && !isHead(row) && out.length && !/^[#|]/.test(out.at(-1)) && goesOn(out.at(-1), text)) out.push(`${out.pop()} ${text}`);
    else if (text) out.push(isHead(row) ? `${'#'.repeat(Math.min(3, heads.indexOf(Math.round(row.size)) + 1))} ${text}` : isChapter(text) ? `## ${text}` : text);
    i += 1;
  }
  return out.filter(Boolean).join('\n\n');
}
