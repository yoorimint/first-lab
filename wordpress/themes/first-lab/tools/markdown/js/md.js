// 문서 토막(HTML)과 표 → 마크다운. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)

const CHAR = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (text) => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : CHAR[name] ?? all));

/** 짝이 맞는 HTML → { tag, attrs, kids } 나무. 글은 문자열 */
export function parse(html) {
  const top = { tag: '', attrs: '', kids: [] };
  const open = [top];
  for (const [, close, tag, attrs, single, text] of html.matchAll(/<(\/?)([a-z][a-z\d]*)((?:\s[^>]*?)?)(\/?)>|([^<]+)/gi)) {
    if (text !== undefined) { open.at(-1).kids.push(plain(text)); continue; }
    const name = tag.toLowerCase();
    if (close) { if (open.some((one) => one.tag === name)) while (open.pop().tag !== name); continue; }
    const one = { tag: name, attrs, kids: [] };
    open.at(-1).kids.push(one);
    if (!single && name !== 'br' && name !== 'img') open.push(one);
  }
  return top;
}
const attr = (one, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(one.attrs)?.[1] ?? '';

/* ---------- 글 ---------- */
export const RAISED = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '+': '⁺' };
/** 표시는 글자에 붙여야 함: ' 굵게 ' → ' **굵게** ' */
const wrap = (mark, text) => text.replace(/^(\s*)([^]*?)(\s*)$/, (_, a, word, b) => (word && /[\p{L}\p{N}]/u.test(word) ? `${a}${mark}${word}${mark}${b}` : text));
const WRAPS = { b: '**', strong: '**', i: '*', em: '*', s: '~~' };
const LUMPS = new Set(['p', 'table', 'ul', 'ol', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

function inline(node, bare = false) {
  if (typeof node === 'string') return node.replace(/\p{Co}/gu, '•').replace(/[\t\n\r ]+/g, ' '); // 글꼴에만 있는 그림 글자는 점으로
  if (node.tag === 'br') return '\n';
  if (node.tag === 'img' || node.tag === 'rt' || node.tag === 'rp') return '';
  const inner = node.kids.map((kid) => inline(kid, bare)).join('');
  if (node.tag === 'sup') return /^[\d+-]{1,4}$/.test(inner.trim()) ? [...inner.trim()].map((c) => RAISED[c]).join('') : inner;
  if (node.tag === 'a') { const href = plain(attr(node, 'href')); return /^(?:https?|mailto):/.test(href) && inner.trim() && !href.includes(inner.trim()) ? `[${inner.trim()}](${href})` : inner; }
  return bare || !WRAPS[node.tag] ? inner : wrap(WRAPS[node.tag], inner);
}
/** 나란히 붙은 굵은 글씨는 하나로: '**가****나**' → '**가나**' */
const join = (text) => text.replace(/\*\*(\s*)\*\*(?=[^\s*])/g, (all, gap, at, full) => ((full.slice(0, at).match(/\*\*/g) ?? []).length % 2 ? gap : all));
const lineOf = (node, bare) => join(node.kids.map((kid) => inline(kid, bare)).join('')).split('\n').map((one) => one.replace(/ {2,}/g, ' ').trim()).filter(Boolean).join('\n');

/* ---------- 표 ---------- */
const LONG_CELL = 400; // 칸 하나가 이보다 길면 표가 아니라 쪽을 짠 틀
const isBlank = (text) => /^[\s•]*$/.test(text);
const filled = (row) => row.filter((text) => !isBlank(text)).length;
/** 칸 안의 문단·목록·안쪽 표를 줄로 */
function cellText(cell) {
  const lines = [];
  let loose = [];
  const flush = () => { const text = lineOf({ kids: loose }, true); if (text) lines.push(text); loose = []; };
  const walk = (node) => {
    if (typeof node === 'string' || !(LUMPS.has(node.tag) || node.tag === 'li')) { loose.push(node); return; }
    flush();
    if (node.tag === 'table') lines.push(...gridOf(node).grid.map((row) => row.filter((one, c) => !isBlank(one) && one !== row[c - 1]).join(', ')).filter(Boolean));
    else { node.kids.forEach(walk); flush(); }
  };
  cell.kids.forEach(walk);
  flush();
  return lines.join('\n');
}
/** → { grid, side }. 합친 칸은 덮는 자리마다 같은 글을 넣음(아래 줄만 봐도 뜻이 통하게). 온 줄을 덮는 칸은 한 번만. side: 왼쪽 칸이 옆으로 넓어져 덮은 자리 */
function gridOf(table) {
  const rows = [];
  const find = (node) => node.kids.forEach((kid) => { if (kid.tag === 'tr') rows.push(kid); else if (kid.tag && kid.tag !== 'table') find(kid); });
  find(table);
  const grid = rows.map(() => []);
  const side = rows.map(() => []);
  const spans = rows.map((row, r) => row.kids.filter(({ tag }) => tag === 'td' || tag === 'th').map((cell) => {
    let c = 0;
    while (grid[r][c] !== undefined) c += 1;
    const [wide, high] = ['colspan', 'rowspan'].map((name) => Math.min(200, Number(attr(cell, name)) || 1));
    const text = cellText(cell);
    for (let i = 0; i < Math.min(high, rows.length - r); i += 1) for (let k = 0; k < wide; k += 1) { grid[r + i][c + k] = text; side[r + i][c + k] = k > 0; }
    return { r, c, wide };
  })).flat();
  const width = Math.max(0, ...grid.map((row) => row.length));
  for (const { r, c, wide } of spans) if (width > 1 && wide >= width) for (let k = 1; k < width; k += 1) grid[r][c + k] = '';
  return { grid: grid.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? '')), side };
}
const FORM = 0.25; // 옆으로 합친 자리가 이보다 많으면 줄마다 칸이 다른 신청서 양식
const STILL = 0.12; // 되풀이되는 열을 모은 뒤에도 이만큼 남으면 정말 양식
const isForm = (grid, side, most = FORM) => {
  const cols = (grid[0] ?? []).map((_, c) => c).filter((c) => grid.some((row, r) => !isBlank(row[c] ?? '') && !side[r][c]));
  const wide = grid.map((row, r) => cols.filter((c) => side[r][c] && !isBlank(row[c])).length);
  return cols.length > (most === FORM ? 3 : 2) && wide.reduce((a, b) => a + b, 0) > grid.length * cols.length * most && wide.filter(Boolean).length * 2 >= grid.length; // 합계 줄 하나만 합쳐진 표는 양식이 아님
};
/** 줄마다 [칸 글, …] → 마크다운 표. 빈 줄·빈 열은 빼고, 쪽을 짠 틀은 문단으로, 신청서 양식은 줄마다 '이름 | 이름' 으로 풂 */
export function tableOf(rawGrid, rawSide = []) {
  const kept = rawGrid.map((_, r) => r).filter((r) => rawGrid[r].some((text) => !isBlank(text ?? '')));
  const raw = [kept.map((r) => rawGrid[r].map((text) => text ?? '')), kept.map((r) => rawSide[r] ?? [])];
  const [grid, side] = squeeze(...raw.map((rows) => rows.map((row) => [...row])));
  if (isForm(...raw) && isForm(grid, side, STILL)) return formOf(...raw);
  const cols = (grid[0] ?? []).map((_, c) => c).filter((c) => grid.some((row, r) => !isBlank(row[c] ?? '') && !side[r]?.[c]));
  const flat = grid.findIndex((_, r) => !side[r]?.some(Boolean));
  const heads = Math.min(2, flat < 0 ? 2 : flat); // 제목 줄에서만 합친 칸의 글을 덮은 자리마다 되풀이함 ('1분기' 아래 매출·이익). 내용 줄은 한 번만
  const rows = grid.map((row, r) => cols.map((c) => (side[r]?.[c] && (r >= heads || !/\p{L}/u.test(row[c] ?? '')) ? '' : (row[c] ?? '').trim()))).filter(filled);
  if (!rows.length) return '';
  if (cols.length === 1 || rows.length === 1 || rows.filter((row) => row.some((text) => text.length > LONG_CELL)).length * 3 > rows.length) {
    return rows.map((row) => { const full = row.filter((text, i) => text && text !== row[i - 1]); return full.length > 1 && full.every((text) => text.length < 60) ? full.join(' | ').replace(/\n/g, ' ') : full.join('\n\n'); }).join('\n\n');
  }
  return pieces(rows).map((part) => (typeof part === 'string' ? part : draw(part))).join('\n\n');
}
/** 줄 대부분에서 왼쪽 칸에 합쳐져 있는 열은 왼쪽 열로 모음 (맨 아래 합계 줄만 칸을 다르게 나눈 표). 여러 줄의 칸이 뭉치면 양식이라 그대로 둠 */
function squeeze(grid, side) {
  for (let c = (grid[0]?.length ?? 0) - 1; c > 0; c -= 1) {
    const rows = grid.map((_, r) => r).filter((r) => side[r][c] || !isBlank(grid[r][c] ?? ''));
    const own = rows.filter((r) => !side[r][c]);
    if (!rows.length || own.length * 2 >= rows.length || own.length > Math.max(1, grid.length * 0.2)) continue;
    for (const r of own) {
      const before = side[r][c - 1] ? '' : grid[r][c - 1];
      grid[r][c - 1] = [before, grid[r][c]].filter((text) => !isBlank(text)).join(' ');
      side[r][c - 1] = false;
    }
    for (const row of grid) row.splice(c, 1);
    for (const row of side) row.splice(c, 1);
  }
  return [grid, side];
}
/** 표 위의 이름과 아래의 덧붙인 말은 표 밖으로. 가운데 온 줄 제목은 그 아래에서 제목 줄이 되풀이될 때만 표를 나눔 */
function pieces(rows) {
  const first = rows.findIndex((row) => filled(row) > 1);
  if (first < 0) return rows.map((row) => row.join(''));
  const last = rows.findLastIndex((row) => filled(row) > 1);
  const said = (row) => row.find((text) => !isBlank(text));
  const head = rows[first].join('|');
  const out = [...rows.slice(0, first).map(said), []];
  for (let i = first; i <= last; i += 1) {
    if (filled(rows[i]) === 1 && rows[i + 1]?.join('|') === head) out.push(said(rows[i]), []); else out.at(-1).push(rows[i]);
  }
  return [...out, ...rows.slice(last + 1).map(said)];
}
function draw(rows) {
  const line = (row) => `| ${row.map((text) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>')).join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(rows[0].length)}`, ...rows.slice(1).map(line)].join('\n');
}
const oneLine = (text) => text.replace(/\s*\n\s*/g, ' ').trim();
function formOf(grid, side) {
  return grid.map((row, r) => row.filter((text, c) => !isBlank(text) && !side[r][c]).map(oneLine)).filter((row) => row.length).map((row) => `- ${row.join(' | ')}`).join('\n');
}

/* ---------- 문서 ---------- */
function listOf(list, deep = 0) {
  return list.kids.filter(({ tag }) => tag === 'li').map((item, i) => {
    const inner = item.kids.filter(({ tag }) => tag === 'ul' || tag === 'ol');
    const text = cellText({ kids: item.kids.filter((kid) => !inner.includes(kid)) }).replace(/\n/g, ' ');
    return [`${'   '.repeat(deep)}${list.tag === 'ol' ? `${i + 1}.` : '-'} ${text}`, ...inner.map((one) => listOf(one, deep + 1))].join('\n');
  }).join('\n');
}
function lump(node) {
  if (node.tag === 'table') { const { grid, side } = gridOf(node); return tableOf(grid, side); }
  if (node.tag === 'ul' || node.tag === 'ol') return listOf(node);
  if (node.tag === 'blockquote') return node.kids.map(lump).filter(Boolean).join('\n\n').replace(/^/gm, '> ');
  return typeof node === 'string' ? node.trim() : lineOf(node);
}
/** '제1장 총칙' 같은 줄은 글씨 크기와 상관없이 제목 */
export const isChapter = (text) => text.length <= 40 && /^제\s?\d+\s?[편장절관](?:의\s?\d+)?\s/.test(text);
/** 토막 [{ html, text, level?, big?, name? }] → 마크다운 */
export function toMarkdown(blocks) {
  const least = Math.min(6, ...blocks.map(({ level, big }) => level ?? big ?? 9)); // 가장 큰 제목이 ## 부터 시작하는 문서도 한 단계부터
  return blocks.map(({ html, text, level, big, name }) => {
    const head = name ? 1 : (level ?? big) && (level ?? big) - least + 1 + (blocks.some((one) => one.name) ? 1 : 0) || (isChapter(text) && 2);
    if (head) return `${'#'.repeat(Math.min(6, head))} ${text.replace(/\s+/g, ' ').trim()}`;
    return parse(html).kids.map(lump).filter(Boolean).join('\n\n');
  }).filter(Boolean).join('\n\n');
}
const FOLD = '\u2028'; // 칸 안의 줄바꿈이 있던 자리
/** 탭으로 칸을 나눈 글(엑셀·한글에서 복사한 표)은 표로, 나머지는 그대로 */
export function fromPlain(raw) {
  const whole = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').normalize('NFC')
    .replace(/(^|[\t\n])"((?:[^"]|"")*\n(?:[^"]|"")*)"(?=[\t\n]|$)/g, (all, before, cell) => (/\t/.test(cell) ? all : `${before}${cell.replace(/""/g, '"').trim().replace(/\n+/g, FOLD)}`)); // 엑셀은 줄을 바꾼 칸을 따옴표로 감쌈
  const lines = whole.split('\n').map((line) => line.replace(/[^\S\t]+$/, ''));
  const tabs = lines.map((line) => line.split('\t').length - 1);
  const out = [];
  for (let i = 0; i < lines.length;) {
    let end = i;
    while (tabs[i] && (tabs[end] === tabs[i] || (end > i && tabs[i] > 1 && tabs[end] && tabs[end] < tabs[i]))) end += 1; // 끝 칸들이 비면 탭이 모자랄 수 있음
    if (end - i > 1) {
      out.push('', tableOf(lines.slice(i, end).map((line) => Object.assign(Array(tabs[i] + 1).fill(''), line.split('\t').map((cell) => cell.replaceAll(FOLD, '\n'))))), '');
      i = end;
    } else { out.push(lines[i].replace(/\t/g, ' ').replaceAll(FOLD, ' ').trimEnd()); i += 1; }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
/** 파일들 [{ name, md }] → 한 글. 여럿이면 파일 이름을 맨 위 제목으로 두고 나머지 제목은 한 단계씩 내림 */
export const together = (docs) => (docs.length === 1 ? docs[0].md : docs.map(({ name, md }) => `# ${name}\n\n${md.replace(/^(#{1,5}) /gm, '#$1 ')}`).join('\n\n'));
