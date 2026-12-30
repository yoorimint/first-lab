// 붙여 넣은 글·엑셀 칸 → 그래프가 쓰는 표. 표의 모양: 첫 줄은 이름(계열), 첫 칸은 항목. 칸은 모두 글자
import { parseCsv } from '../../excel/js/open.js';

const TIMES = { 만: 1e4, 억: 1e8, 조: 1e12, 천: 1e3 };
const EMPTY = /^[-–—·.]?$|^(?:n\/?a|없음|미상|결측|null)$/i;
const NUMBER = /^([₩$€£¥]?)\s*([-+−△▲▽▼]?)\s*([₩$€£¥]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*([천만억조]?)\s*([^\d\s,.][^\d\s]{0,7})?$/;

/** 칸 하나 → { value, unit }. 빈칸은 value null, 숫자가 아니면 null */
export function readCell(text) {
  let t = String(text ?? '').normalize('NFKC').replace(/[\s\u00a0\u200b]+/g, ' ').trim();
  if (EMPTY.test(t)) return { value: null, unit: '' };
  const bracket = /^\((.+)\)$/.exec(t); // 회계에서 쓰는 (1,234) 는 음수
  if (bracket) t = bracket[1].trim();
  const m = NUMBER.exec(t);
  if (!m) return null;
  const [, a, sign, b, digits, times, unit = ''] = m;
  const size = Number(digits.replaceAll(',', '')) * (TIMES[times] ?? 1);
  const minus = Boolean(bracket) || /[-−△▽▼]/.test(sign); // △ 는 관공서 표에서 줄었다는 뜻
  return { value: minus ? -size : Number(size.toPrecision(15)), unit: (unit.trim() || (a || b ? { '₩': '원', '$': '달러', '€': '유로', '£': '파운드', '¥': '엔' }[a || b] : '')) };
}
const isNumber = (text) => { const c = readCell(text); return Boolean(c) && c.value !== null; };
const blank = (text) => !String(text ?? '').trim();

const DATE = /^(?:(?:19|20)?\d{2}\s*[-./년]\s*\d{1,2}(?:\s*[-./월]\s*\d{1,2}\s*[.일]?|\s*월)?|\d{1,2}\s*[/월]\s*\d{1,2}\s*일?)$/;
const YEAR = /^['’]?(?:19|20)\d{2}\s*(?:년(?:도)?|학년도)?$/;
const STEP = /^(?:(?:제\s*)?\d{1,3}\s*(?:월|일|시|분|초|주|주차|분기|회|회차|차|학년|학기|교시|일차|개월|번째)|[1-4]\s*[Qq]|[Qq]\s*[1-4]|(?:(?:19|20)?\d{2}년?\s*)?(?:[1-4]\s*분기|[Qq][1-4]|상반기|하반기)|[월화수목금토일](?:요일)?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?)$/i;
const isTime = (text) => { const t = String(text).trim(); return YEAR.test(t) || DATE.test(t) || STEP.test(t); };
/** 연도·월·날짜처럼 차례가 있는 이름들인지 */
export const timeLike = (names) => names.length > 1 && names.every(isTime);
const counting = (cells) => cells.length > 2 && cells.every((c, i) => Number(c) === Number(cells[0]) + i); // 1, 2, 3 …

const TOTAL = /^(?:합\s*계|총\s*계|소\s*계|누\s*계|총\s*합(?:\s*계)?|계|total|sum)$/i;

/** 글 → 칸들. 엑셀에서 복사한 것(탭)·CSV·'이름 123' 처럼 띄어 쓴 것 */
export function readText(text) {
  const body = String(text).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const lines = body.split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  if (body.includes('\t') || lines.filter((l) => /[,;|]/.test(l.replace(/\d,(?=\d{3}(?!\d))/g, ''))).length > lines.length / 2) {
    const pairs = lines.map((l) => /^(.*[^\d,\s].*?),\s*(\d{1,3}(?:,\d{3})+|\d+)$/.exec(l.trim()));
    if (pairs.every(Boolean) && pairs.some((m) => m[2].includes(','))) return pairs.map((m) => [m[1].trim(), m[2]]); // '사과,1,200' 은 한 칸의 1,200
    const guarded = body.includes('\t') ? body : body.replace(/(^|[^"\d,])(\d{1,3}(?:,\d{3})+)(?=[^\d,"]|$)/gm, (all, before, n) => (body.includes(';') || body.includes('|') ? all : before + n.replaceAll(',', '')));
    return parseCsv(guarded, body.includes('\t') ? '\t' : null).map((r) => r.map((c) => c.trim()));
  }
  return lines.map((l) => {
    const m = /^(.*?\S)\s*[:=\s]\s*([-+−△▲(₩$]?\s*[\d.][\d,.]*\s*[)%]?[^\d\s]{0,4})$/.exec(l.trim());
    const many = l.trim().split(/\s{2,}|\s(?=[-+−△(]?[\d.][\d,.]*[)%]?(?:\s|$))/).map((c) => c.trim()).filter(Boolean);
    if (many.length > 2) return many;
    return m ? [m[1].replace(/[:=]$/, '').trim(), m[2].trim()] : many.length > 1 ? many : l.trim().split(/\s+/).length > 1 && l.trim().split(/\s+/).every((c) => !isNumber(c)) ? l.trim().split(/\s+/) : [l.trim()];
  });
}

/** 받은 칸들 → { grid, title, dropped }. 큰 제목 줄은 title 로, 합계 줄·칸은 빼고, 없는 이름 줄·항목 칸은 만들어 넣음 */
export function settle(cells) {
  let rows = cells.map((r) => r.map((c) => String(c ?? '').replace(/\s+/g, ' ').trim()));
  const trim = () => {
    rows = rows.filter((r) => r.some((c) => !blank(c)));
    const wide = Math.max(0, ...rows.map((r) => r.length));
    const used = Array.from({ length: wide }, (_, c) => c).filter((c) => rows.some((r) => !blank(r[c])));
    rows = rows.map((r) => used.map((c) => r[c] ?? ''));
  };
  trim();
  let title = '';
  let unit = '';
  while (rows.length > 2 && rows[0].length > 1 && rows[0].filter((c) => !blank(c)).length === 1 && !isNumber(rows[0].find((c) => !blank(c))) && (blank(rows[0][0]) ? rows[1].filter((c) => !blank(c)).length > 1 : true)) {
    const only = rows.shift().find((c) => !blank(c));
    const m = /^[([<]?\s*단위\s*[:：]?\s*([^)\]>]+)[)\]>]?$/.exec(only);
    if (m) unit = m[1].trim(); else title ||= only;
    trim();
  }
  if (!rows.length) return { grid: [], title, unit, dropped: 0 };
  const rest = (r) => r.slice(1).filter((c) => !blank(c));
  const single = rows[0].length === 1;
  const [head, ...body] = rows;
  const words = (single ? head : head.slice(1)).filter((c) => !blank(c));
  const headed = body.length > 0 && (words.some((c) => !isNumber(c)) || (!single && body.some((r) => rest(r).some(isNumber)) && (words.length > 1 ? timeLike(words) || counting(words) : YEAR.test(words[0] ?? '') && !body.every((r) => YEAR.test(r[1] ?? '')))));
  if (!headed) rows.unshift(rows[0].map((_, i) => (i || single ? (rows[0].length > 2 ? `값 ${i}` : '값') : '')));
  const first = rows.slice(1).map((r) => r[0]);
  const named = !single && (first.some((c) => !isNumber(c)) || timeLike(first) || counting(first) || (rows[0].length === 2 && blank(rows[0][0])));
  if (!named) rows = rows.map((r, i) => [i ? String(i) : '', ...r]);
  const before = rows.length + rows[0].length;
  if (rows.length > 3) rows = rows.filter((r, i) => !i || !TOTAL.test(r[0]));
  if (rows[0].length > 3) { const keep = rows[0].map((c, i) => !i || !TOTAL.test(c)); rows = rows.map((r) => r.filter((_, i) => keep[i])); }
  return { grid: rows, title, unit, dropped: before - rows.length - rows[0].length };
}

/** 칸들 → { corner, labels, series: [{ name, values, at }], wrong: ['줄,칸'], unit }. 빈 줄·빈 칸은 없는 셈 침 */
export function toData(grid) {
  const wrong = [];
  const units = new Map();
  const rows = grid.map((r, i) => [r, i]).slice(1).filter(([r]) => r.some((c) => !blank(c)));
  const cols = Array.from({ length: Math.max(0, ...grid.map((r) => r.length)) }, (_, c) => c).slice(1).filter((c) => !blank(grid[0]?.[c]) || rows.some(([r]) => !blank(r[c])));
  let count = 0;
  const series = cols.map((c, k) => ({
    name: String(grid[0][c] ?? '').trim() || (cols.length > 1 ? `값 ${k + 1}` : '값'),
    at: c,
    values: rows.map(([r, i]) => {
      const got = readCell(r[c]);
      if (!got) { wrong.push(`${i},${c}`); return null; }
      if (got.value !== null) { count += 1; if (got.unit) units.set(got.unit, (units.get(got.unit) ?? 0) + 1); }
      return got.value;
    }),
  })).filter((s) => s.values.some((v) => v !== null) || !rows.length);
  const [unit, times] = [...units].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return { corner: String(grid[0]?.[0] ?? '').trim(), labels: rows.map(([r]) => String(r[0] ?? '').trim()), rows: rows.map(([, i]) => i), series, wrong, unit: times >= count * 0.6 ? unit : '' };
}

export const flip = (grid) => { const wide = Math.max(0, ...grid.map((r) => r.length)); return Array.from({ length: wide }, (_, c) => grid.map((r) => r[c] ?? '')); };

/** 새로 들어온 표에 어울리는 그래프. 시간이 옆으로 놓였으면 돌려서(turned) */
export function suit(grid) {
  const across = (grid[0] ?? []).slice(1);
  const down = grid.slice(1).map((r) => r[0]);
  if (timeLike(across) && !timeLike(down) && across.length > 2) return { ...suit(flip(grid)), turned: true };
  const { labels, series } = toData(grid);
  const values = series.flatMap((s) => s.values).filter((v) => v !== null);
  if (timeLike(labels) || (counting(labels) && labels.length > 6)) return { kind: labels.length > 4 ? 'line' : 'bar' };
  if (series.length === 1 && labels.length > 1 && labels.length < 8 && values.every((v) => v >= 0) && Math.abs(values.reduce((a, b) => a + b, 0) - 100) < 0.6) return { kind: 'pie' };
  if (labels.length > 12 || labels.some((l) => l.length > 9)) return { kind: 'side' };
  return { kind: 'bar' };
}

/** 순위 경주에 쓸 모양: 줄이 때, 칸이 사람. 둘 다 때가 아니면 칸이 많은 쪽을 그대로 둠 */
export function raceGrid(grid) {
  const across = (grid[0] ?? []).slice(1);
  const down = grid.slice(1).map((r) => r[0]);
  return timeLike(across) && !timeLike(down) ? flip(grid) : grid;
}

// ── 줄이 많거나 글자 칸이 섞인 표: 이름 칸 하나와 숫자 칸들을 골라 같은 이름끼리 더함
const NUMBERING = /^(?:no\.?|번호|순번|연번|순위|id|코드|.*(?:전화|연락처|우편번호|계좌).*)$/i;
/** settle() 이 준 grid → 칸마다 { at, name, numeric } */
export function columnsOf(grid) {
  const cols = (grid[0] ?? []).map((name, at) => {
    const cells = grid.slice(1).map((r) => r[at]).filter((c) => !blank(c));
    return { at, name: name || (at ? `${at + 1}번째 칸` : '항목'), numbers: cells.filter(isNumber).length, numeric: cells.length > 0 && cells.filter(isNumber).length >= cells.length * 0.8 && !cells.every((c) => DATE.test(c)), serial: NUMBERING.test(name) || counting(cells) };
  });
  if (!cols.some((c) => c.numeric)) for (const c of cols) c.numeric = c.at > 0 && c.numbers > 0; // 숫자 칸에 글자가 많이 섞인 표: 하나라도 숫자면 고를 수 있게
  return cols;
}
/** 바로 그리기 어려운 표인지: 글자 칸이 둘 이상이거나, 같은 이름이 되풀이되거나, 숫자 칸이 너무 많음 */
export function needsPick(grid) {
  const cols = columnsOf(grid);
  const names = grid.slice(1).map((r) => r[0]);
  return cols.filter((c) => c.at && !c.numeric).length > 0 || new Set(names).size < names.length * 0.9 || (cols.length > 13 && !timeLike(cols.slice(1).map((c) => c.name)));
}
/** 처음 골라 줄 칸: 되풀이가 있는 글자 칸 가운데 앞의 것, 숫자 칸은 번호를 빼고 앞의 셋 */
export function guessPick(grid) {
  const cols = columnsOf(grid);
  const kinds = (at) => new Set(grid.slice(1).map((r) => r[at])).size;
  const words = cols.filter((c) => !c.numeric);
  const label = words.find((c) => kinds(c.at) > 1 && kinds(c.at) <= 40) ?? words[0] ?? cols[0];
  const numbers = cols.filter((c) => c.numeric && c.at !== label.at);
  const good = numbers.filter((c) => !c.serial);
  return { label: label.at, values: (good.length ? good : numbers).slice(0, words.length > 1 ? 1 : 3).map((c) => c.at) };
}
/** 고른 칸으로 짓는 제목: '지점별 금액 합계' */
export function pickTitle(grid, { label, values, how = 'sum' }) {
  const by = String(grid[0][label] ?? '').trim();
  if (!by || (how !== 'count' && values.length !== 1)) return '';
  const each = new Set(grid.slice(1).map((r) => String(r[label] ?? '').trim())).size === grid.length - 1;
  if (how === 'count') return `${by}별 개수`;
  return `${by}별 ${String(grid[0][values[0]] ?? '').trim() || '값'}${each ? '' : how === 'mean' ? ' 평균' : ' 합계'}`;
}
/** 다른 것보다 훨씬 작아 납작하게 그려지는 줄의 이름들 */
export function flatOnes(series) {
  const tops = series.map((s) => Math.max(0, ...s.values.filter((v) => v !== null).map(Math.abs)));
  const most = Math.max(0, ...tops);
  return series.filter((_, i) => tops[i] > 0 && tops[i] < most / 12).map((s) => s.name);
}
/** → { grid, merged: 합쳐서 줄어든 줄 수 }. how: 'sum' | 'mean' | 'count' */
export function choose(grid, { label, values, how = 'sum' }) {
  const groups = new Map();
  for (const r of grid.slice(1)) { const name = String(r[label] ?? '').trim() || '(빈칸)'; if (!groups.has(name)) groups.set(name, []); groups.get(name).push(r); }
  const tidy = (v) => String(Number(v.toFixed(4)));
  const cell = (rows, at) => {
    const list = rows.map((r) => readCell(r[at])?.value ?? null).filter((v) => v !== null);
    return !list.length ? '' : rows.length === 1 && how !== 'count' ? String(rows[0][at]) : tidy(list.reduce((a, b) => a + b, 0) / (how === 'mean' ? list.length : 1));
  };
  const head = [grid[0][label], ...(how === 'count' ? ['개수'] : values.map((at) => grid[0][at] || `${at + 1}번째 칸`))];
  return { grid: [head, ...[...groups].map(([name, rows]) => [name, ...(how === 'count' ? [String(rows.length)] : values.map((at) => cell(rows, at)))])], merged: grid.length - 1 - groups.size };
}

/** 웹·한글(HWP)에서 복사한 표: 글자만 보면 칸이 안 나뉘어 있어 표 모양 그대로 읽음 */
export function readHtml(html, parse = (h) => new DOMParser().parseFromString(h, 'text/html')) {
  const table = [...parse(html).querySelectorAll('table')].sort((a, b) => b.rows.length - a.rows.length)[0];
  if (!table) return null;
  const grid = [];
  [...table.rows].forEach((tr, r) => {
    let c = 0;
    for (const td of tr.cells) {
      while (grid[r]?.[c] !== undefined) c += 1;
      for (let i = 0; i < Math.min(td.rowSpan || 1, 50); i += 1) for (let k = 0; k < Math.min(td.colSpan || 1, 50); k += 1) { grid[r + i] ??= []; grid[r + i][c + k] = i || k ? '' : td.textContent.replace(/\s+/g, ' ').trim(); }
      c += td.colSpan || 1;
    }
  });
  return Array.from(grid, (r) => Array.from(r ?? [], (c) => c ?? ''));
}
