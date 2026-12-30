// PDF 안의 글자를 줄·문단·표로 되짚기 (화면 없이 검사할 수 있는 계산만)

/** PDF 길이 1이 화면에서 몇 픽셀인가. viewport.scale 에는 큰 도면의 단위 배율(UserUnit)이 빠져 있음 */
export const zoomOf = ({ transform: [a, b] }) => Math.hypot(a, b);

/** pdf.js 글자 조각 → [{x, y, w, size, text}] (y 는 위에서부터) */
export function toRuns(items, viewport) {
  const zoom = zoomOf(viewport);
  return items.filter((it) => it.str && it.str.trim()).map((it) => {
    const [a, b, , , e, f] = it.transform;
    const [x, y] = viewport.convertToViewportPoint(e, f);
    return { x, y, w: it.width * zoom, size: Math.hypot(a, b) * zoom || it.height, text: it.str };
  });
}

/** 높이가 같은 조각끼리 한 줄로 (위 → 아래, 왼쪽 → 오른쪽) */
export function toLines(runs) {
  const lines = [];
  for (const run of [...runs].sort((p, q) => p.y - q.y || p.x - q.x)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - run.y) < Math.min(line.size, run.size) * 0.5) { line.runs.push(run); line.size = Math.max(line.size, run.size); } else lines.push({ y: run.y, size: run.size, runs: [run] });
  }
  for (const line of lines) line.runs.sort((p, q) => p.x - q.x);
  return lines;
}

// 워드프로세서는 한글과 숫자·영어 사이를 저절로 조금 벌림 (글자 크기의 0.2배쯤). 띄어쓰기로 읽으면 '제 37 조'가 됨
const MIXED = /[가-힣][\dA-Za-z]|[\dA-Za-z][가-힣]/;
const spaced = (gap, size, left, right) => gap > size * (MIXED.test(left.slice(-1) + right[0]) ? 0.25 : 0.18) && !left.endsWith(' ') && !right.startsWith(' ');

/** 줄 안에서 넓게 벌어진 곳을 칸 사이로 봄 */
export function toCells(line) {
  const cells = [];
  for (const run of line.runs) {
    const cell = cells.at(-1);
    const gap = cell ? run.x - (cell.x + cell.w) : 0;
    if (cell && gap < line.size * 1.1) {
      cell.text += (spaced(gap, line.size, cell.text, run.text) ? ' ' : '') + run.text;
      cell.w = Math.max(cell.w, run.x + run.w - cell.x);
    } else cells.push({ x: run.x, y: line.y, w: run.w, size: run.size, text: run.text });
  }
  return cells.map((c) => ({ ...c, text: c.text.trim() }));
}

export const lineText = (line) => toCells(line).map((c) => c.text).join('  ');

/**
 * 줄 → 문단. 바로 아래이고 앞줄이 오른쪽 끝까지 찼으면 이어진 문장으로 봄.
 * glue: 이을 때 넣는 글자. starts(글, 앞 글): 새 문단이 분명한지. 주면 긴 낱말이 통째로 넘어가 앞줄이 덜 찬 것도 이음
 */
export function toParagraphs(lines, { glue = ' ', starts } = {}) {
  const right = Math.max(0, ...lines.map((l) => l.runs.at(-1).x + l.runs.at(-1).w));
  const out = [];
  let prev = null;
  for (const line of lines) {
    const cells = toCells(line);
    const last = out.at(-1);
    const room = prev && right - prev.runs.at(-1).x - prev.runs.at(-1).w;
    const [{ text, w }] = cells;
    const word = starts ? (w * text.search(/\s|$/)) / Math.max(1, text.length) : 0; // 이 줄 첫 낱말의 너비
    const joins = prev && last.cells.length === 1 && cells.length === 1 && Math.abs(line.size - prev.size) < 1
      && line.y - prev.y < line.size * 2.1 && room < Math.max(line.size * 2.5, word) && !starts?.(text, last.cells[0].text);
    if (joins) last.cells[0].text += glue + text; else out.push({ cells, size: line.size, gap: prev ? line.y - prev.y : 0 });
    prev = line;
  }
  return out;
}

export const toTable = (lines) => toGrid(lines.map(toCells));

/** 칸이 둘 넘는 줄들의 빈 세로 틈으로 열을 나눔 → 줄마다 [칸 글자, …] (엑셀·워드 표가 함께 씀) */
export function toGrid(rows) {
  const wide = rows.filter((r) => r.length > 1);
  if (!wide.length) return rows.map((r) => r.map((c) => c.text));
  const columns = [];
  for (const cell of wide.flat().sort((p, q) => p.w - q.w)) { // 좁은 칸부터 자리를 잡고, 두 열에 걸친 넓은 칸은 열을 합치지 못하게
    const hits = columns.filter((c) => cell.x < c.x1 - 1 && cell.x + cell.w > c.x0 + 1);
    if (!hits.length) columns.push({ x0: cell.x, x1: cell.x + cell.w });
    else if (hits.length === 1) { hits[0].x0 = Math.min(hits[0].x0, cell.x); hits[0].x1 = Math.max(hits[0].x1, cell.x + cell.w); }
  }
  columns.sort((p, q) => p.x0 - q.x0);
  return rows.map((row) => {
    const out = new Array(columns.length).fill('');
    for (const cell of row) {
      const overlap = (c) => Math.min(c.x1, cell.x + cell.w) - Math.max(c.x0, cell.x);
      let at = columns.findIndex((c) => overlap(c) > 0);
      if (at < 0) at = columns.reduce((best, c, i) => (overlap(c) > overlap(columns[best]) ? i : best), 0);
      while (out[at] && at < out.length - 1) at++;
      out[at] = out[at] ? `${out[at]} ${cell.text}` : cell.text;
    }
    return out;
  });
}

/** "1,234,000원" 같은 돈·수는 엑셀에서 계산되게 숫자로. 0으로 시작하는 번호·전화·날짜는 글자 그대로 */
export function asNumber(text) {
  const m = /^(-|△|▲)?(₩)?(\d{1,3}(?:,\d{3})+|[1-9]\d{0,14}|0)(\.\d+)?원?$/.exec(text.replace(/\s/g, ''));
  if (!m) return null;
  return (m[1] ? -1 : 1) * Number(m[3].replace(/,/g, '') + (m[4] ?? ''));
}

/** 글자 인식 한 줄 → 띄어쓰기로 나눈 덩어리 [{text, x0, x1}]. 인식기는 한글 낱말을 잘게 쪼개 돌려주므로 줄 글자에 맞춰 도로 붙임 */
export function phrases({ text, words }) {
  const out = [];
  let rest = words;
  for (const token of text.split(/\s+/).filter(Boolean)) {
    let n = 0;
    for (let joined = ''; n < rest.length && joined.length < token.length; n++) joined += rest[n].text;
    if (!n) break;
    const part = rest.slice(0, n);
    out.push({ text: token, x0: Math.min(...part.map((w) => w.bbox.x0)), x1: Math.max(...part.map((w) => w.bbox.x1)) });
    rest = rest.slice(n);
  }
  return out;
}

const hex = (text) => Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('');

/** 줄들 → 보이지 않는 글자를 까는 PDF 그리기 명령. 글자 하나의 폭은 글자 크기의 절반 (인식기가 넣어 주는 빈 글꼴 /f-0-0) */
export function hiddenText(lines, scale, pageHeight) {
  const n = (v) => v.toFixed(2);
  const out = ['BT', '3 Tr'];
  for (const line of lines) {
    const size = Math.max(1, (line.bbox.y1 - line.bbox.y0) * scale * 0.8);
    const { x0, y0, x1, y1 } = line.baseline ?? { x0: line.bbox.x0, y0: line.bbox.y1, x1: line.bbox.x1, y1: line.bbox.y1 };
    const slope = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0;
    out.push(`/f-0-0 ${n(size)} Tf`);
    for (const p of phrases(line)) {
      const wide = ((p.x1 - p.x0) * scale) / (p.text.length * size * 0.5);
      out.push(`${n(wide * 100)} Tz 1 0 0 1 ${n(p.x0 * scale)} ${n(pageHeight - (y0 + slope * (p.x0 - x0)) * scale)} Tm <${hex(`${p.text} `)}> Tj`);
    }
  }
  return [...out, 'ET'].join('\n');
}
