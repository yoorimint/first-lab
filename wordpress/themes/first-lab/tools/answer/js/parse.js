// AI 답(마크다운) → 토막들. 화면 없이 계산만 (검사: tests/test_answer_tool.mjs)
// 토막: { type: 'head', level, runs } · { type: 'para', runs } · { type: 'item', deep, no, runs } · { type: 'table', rows: [[runs]], align: [] } · { type: 'quote', runs } · { type: 'code', text } · { type: 'math', tex } · { type: 'rule' }
// runs: [{ text, b, i, s, code, up, down, href } 또는 { tex }]

const same = (a, b) => ['b', 'i', 's', 'code', 'up', 'down', 'href'].every((key) => a[key] === b[key]);
const push = (out, run) => { const last = out.at(-1); if (last && last.text !== undefined && run.text !== undefined && same(last, run)) last.text += run.text; else if (run.text !== '') out.push(run); };

/** 수식에 쓰는 글자가 있을 때만 수식으로 봄 (달러 표시는 돈에도 씀) */
const isMath = (tex) => /[\\^_=+<>{}]|^[a-zA-Z]'*$|^[a-zA-Z]\([a-z]\)$/.test(tex);

/** 한 줄의 글 → runs */
export function runsOf(line, look = {}) {
  const out = [];
  const inner = (text, more) => runsOf(text, { ...look, ...more }).forEach((run) => push(out, run));
  let rest = line;
  while (rest) {
    let m;
    if ((m = /^\\\((.+?)\\\)/s.exec(rest)) || (m = /^\\\[(.+?)\\\]/s.exec(rest)) || (m = /^\$\$(.+?)\$\$/s.exec(rest))) out.push({ tex: m[1].trim() });
    else if ((m = dollar(rest))) out.push({ tex: m[1].trim() });
    else if ((m = /^\\([\\`*_{}[\]()#+\-.!|~>$])/.exec(rest))) push(out, { ...look, text: m[1] });
    else if ((m = /^(`+)(.+?)\1(?!`)/s.exec(rest))) push(out, { ...look, code: true, text: m[2].replace(/^ (.+) $/, '$1') });
    else if ((m = /^\*\*\*(?=\S)(.+?)\*\*\*/s.exec(rest))) inner(m[1], { b: true, i: true });
    else if ((m = /^\*\*(?!\*)(.+?)\*\*(?!\*(?!\*))/s.exec(rest)) || (m = /^__(?=\S)(.+?)__(?![A-Za-z\d_])/s.exec(rest))) inner(m[1].trim() || m[1], { b: true });
    else if ((m = /^\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\*)/.exec(rest))) inner(m[1], { i: true });
    else if ((m = /^_(?=[^\s_])([^_\n]*?[^\s_])_(?![\p{L}\d_])/u.exec(rest)) && !/[\p{L}\d]$/u.test(out.at(-1)?.text ?? '')) inner(m[1], { i: true });
    else if ((m = /^~~(?=\S)(.+?)~~/s.exec(rest))) inner(m[1], { s: true });
    else if ((m = /^!\[([^\]]*)\]\([^)]*\)/.exec(rest))) push(out, { ...look, text: '' });
    else if ((m = /^\[((?:[^[\]]|\[[^\]]*\])+)\]\(\s*<?((?:[^()\s]|\([^()]*\))+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest))) inner(m[1], { href: m[2] });
    else if ((m = /^<(https?:\/\/[^>\s]+)>/.exec(rest))) push(out, { ...look, text: m[1], href: m[1] });
    else if ((m = /^<br\s*\/?>/i.exec(rest))) push(out, { ...look, text: '\n' });
    else if ((m = /^<(sub|sup)>(.*?)<\/\1>/is.exec(rest))) inner(m[2], m[1].toLowerCase() === 'sub' ? { down: true } : { up: true });
    else if ((m = /^<(b|strong)>(.*?)<\/\1>/is.exec(rest))) inner(m[2], { b: true });
    else if ((m = /^<\/?(?:u|span|div|p|center|font|mark|small|em|i|kbd|details|summary)(?:\s[^>]*)?>/i.exec(rest))) { /* 글만 남김 */ } else if ((m = /^\[\^([\w-]+)\]/.exec(rest))) push(out, { ...look, up: true, text: m[1] });
    else if ((m = /^&(amp|lt|gt|quot|nbsp|#39);/.exec(rest))) push(out, { ...look, text: { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }[m[1]] });
    else if ((m = /^(?:[^\\`*_~![<&$]+|[^])/u.exec(rest))) push(out, { ...look, text: m[0] });
    rest = rest.slice(m[0].length);
  }
  return out;
}
function dollar(rest) { const m = /^\$(?!\s)((?:\\.|[^$\n\\])+?)\$(?!\d)/.exec(rest); return m && !/\s$/.test(m[1]) && isMath(m[1]) ? m : null; }
export const textOf = (runs) => runs.map((run) => run.text ?? run.tex).join('');

/* ---------- 줄 → 토막 ---------- */
const HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^(\s*)(?:([-*+•◦▪‣·])|(\d{1,3})[.)])\s+(.*)$/;
const RULE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,}|⸻|—{2,}|─{3,})\s*$/;
const ROW = /^\s*\|.*\|\s*$|^[^|\n]+(?:\|[^|\n]*)+$/;
const BAR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const width = (space) => [...space].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);
const cellsOf = (line) => {
  const cells = [''];
  let [code, i] = [false, 0];
  const text = line.trim().replace(/^\|/, '');
  for (; i < text.length; i += 1) {
    if (text[i] === '\\' && text[i + 1] === '|') { cells[cells.length - 1] += '|'; i += 1; } else if (text[i] === '|' && !code) cells.push(''); else { if (text[i] === '`') code = !code; cells[cells.length - 1] += text[i]; }
  }
  if (/\|\s*$/.test(text) && !cells.at(-1).trim()) cells.pop();
  return cells.map((cell) => cell.trim());
};
const alignOf = (bar) => cellsOf(bar).map((one) => (/^:-+:$/.test(one) ? 'center' : /-:$/.test(one) ? 'right' : ''));

/** 마크다운 → 토막들 */
export function toBlocks(raw) {
  const lines = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').normalize('NFC').split('\n');
  const out = [];
  let para = [];
  let deeps = []; // 목록의 들여쓴 폭들
  const flush = () => { if (para.length) out.push({ type: 'para', runs: runsOf(para.map((line) => line.trim()).join('\n')) }); para = []; };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const last = out.at(-1);
    let m;
    if ((m = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/.exec(line))) {
      flush();
      const close = lines.findIndex((one, k) => k > i && one.trim().startsWith(m[1]) && !one.trim().slice(m[1].length).trim());
      const end = close < 0 ? lines.length : close;
      const text = lines.slice(i + 1, end).join('\n');
      if (/^(?:markdown|md)$/i.test(m[2])) out.push(...toBlocks(text)); else if (text.trim()) out.push({ type: 'code', text: text.replace(/^\n+|\s+$/g, '') });
      i = end;
      continue;
    }
    if ((m = /^\s*(?:\\\[|\$\$)\s*(.*)$/.exec(line)) && !/(?:\\\]|\$\$)\s*\S/.test(m[1])) {
      const own = [m[1]];
      let k = i;
      while (!/(?:\\\]|\$\$)\s*$/.test(own.at(-1)) && k + 1 < lines.length && k - i < 40) { k += 1; own.push(lines[k]); }
      if (/(?:\\\]|\$\$)\s*$/.test(own.at(-1))) { flush(); out.push({ type: 'math', tex: own.join('\n').replace(/(?:\\\]|\$\$)\s*$/, '').trim() }); i = k; continue; }
    }
    if (!line.trim()) { flush(); continue; }
    if ((m = HEAD.exec(line))) { flush(); deeps = []; if (m[2]) out.push({ type: 'head', level: m[1].length, runs: runsOf(m[2]) }); continue; }
    if (RULE.test(line)) { flush(); deeps = []; out.push({ type: 'rule' }); continue; }
    if (ROW.test(line) && BAR.test(lines[i + 1] ?? '') && (lines[i + 1].includes('|')) && cellsOf(line).length === cellsOf(lines[i + 1]).length) {
      flush();
      const rows = [cellsOf(line)];
      const align = alignOf(lines[i + 1]);
      let k = i + 2;
      while (k < lines.length && lines[k].includes('|') && lines[k].trim()) { if (!BAR.test(lines[k])) rows.push(cellsOf(lines[k])); k += 1; }
      const cols = Math.max(...rows.map((row) => row.length));
      out.push({ type: 'table', align, rows: rows.map((row) => Array.from({ length: cols }, (_, c) => runsOf(row[c] ?? ''))) });
      i = k - 1;
      continue;
    }
    if ((m = /^\s*>\s?(.*)$/.exec(line))) {
      flush();
      const own = [m[1]];
      while (/^\s*>/.test(lines[i + 1] ?? '')) { i += 1; own.push(lines[i].replace(/^\s*>\s?/, '')); }
      for (const block of toBlocks(own.join('\n'))) out.push(block.type === 'para' ? { type: 'quote', runs: block.runs } : block);
      continue;
    }
    if ((m = ITEM.exec(line)) && !(para.length && m[3] && m[3] !== '1')) {
      flush();
      const wide = width(m[1]);
      const isNear = last?.type === 'item' || (last?.type === 'para' && last.held);
      if (!isNear) deeps = [];
      while (deeps.length && deeps.at(-1) > wide) deeps.pop();
      if (!deeps.length || wide > deeps.at(-1) + 1) deeps.push(wide);
      const task = /^\[([ xX])\]\s+(.*)$/.exec(m[4]);
      out.push({ type: 'item', deep: deeps.length - 1, no: m[3] ? Number(m[3]) : null, runs: runsOf(task ? `${task[1] === ' ' ? '☐' : '☑'} ${task[2]}` : m[4]) });
      continue;
    }
    if (last?.type === 'item' && !para.length && (/^\s{2,}/.test(line) || lines[i - 1]?.trim())) { // 목록 줄에 딸린 글
      if (lines[i - 1]?.trim()) last.runs.push(...runsOf(`\n${line.trim()}`)); else { out.push({ type: 'para', runs: runsOf(line.trim()), deep: last.deep + 1, held: true }); }
      continue;
    }
    para.push(line);
  }
  flush();
  return out.map((block) => (block.type === 'para' && block.runs.length === 1 && block.runs[0].tex ? { type: 'math', tex: block.runs[0].tex } : block)).filter((block) => !block.runs || textOf(block.runs).trim());
}
