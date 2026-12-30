// PDF 글자 조각 → 문단 상자. 화면 없이 검사할 수 있는 계산만 (자리는 왼쪽 위가 0, 아래로 갈수록 커짐)

const near = (a, b, part) => Math.abs(a - b) <= Math.max(a, b) * part;
const LIST = /^\s*(?:[•▪■●○◦‣–—*-]\s|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]\s|\d+(?:\.\d+)+\.?\s|\[\d+\])/;
const ENDS = /[.!?:;。！？]["'”’)\]]*\s*$/;
const SMALL = /^\s*[a-z(]/;
const EAST = /[\u3040-\u30ff\u3400-\u9fff]/;

/** 글자 조각 [{x, y, w, size, text, bold, color}] → 같은 높이로 이어진 줄 토막. 넓게 벌어진 곳(단 사이·표 칸 사이)에서 끊음 */
export function toStrips(runs) {
  const rows = [];
  for (const run of [...runs].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.findLast((r) => Math.abs(r.y - run.y) < Math.max(r.size, run.size) * 0.45 && run.y - r.y < r.size); // 위·아래 첨자도 같은 줄
    if (row) { row.runs.push(run); if (run.size > row.size) { row.size = run.size; row.y = run.y; } } else rows.push({ y: run.y, size: run.size, runs: [run] });
  }
  const strips = [];
  for (const row of rows) {
    row.runs.sort((a, b) => a.x - b.x);
    let strip = null;
    const mine = [];
    for (const run of row.runs) {
      const gap = strip ? run.x - (strip.x + strip.w) : 0;
      const size = Math.min(strip?.size ?? run.size, run.size);
      if (!strip || gap > Math.max(strip.size, run.size) * 1.05 || gap < -size * 2) { strip = { x: run.x, y: run.y, w: 0, size: 0, text: '', runs: [], row }; mine.push(strip); }
      const space = strip.text && gap > size * 0.15 && !/\s$/.test(strip.text) && !/^\s/.test(run.text) && !(EAST.test(run.text[0]) && EAST.test(strip.text.at(-1)));
      strip.text += (space ? ' ' : '') + run.text;
      strip.w = Math.max(strip.w, run.x + run.w - strip.x);
      if (run.size > strip.size) { strip.size = run.size; strip.y = run.y; }
      strip.runs.push(run);
    }
    mine.forEach((one) => { one.beside = mine.length; });
    strips.push(...mine.filter((one) => one.text.trim()));
  }
  return strips;
}

const most = (list) => { const n = new Map(); for (const [key, weight] of list) n.set(key, (n.get(key) ?? 0) + weight); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const right = (one) => one.x + one.w;
const overlap = (a, b) => Math.min(right(a), right(b)) - Math.max(a.x, b.x);
const boldOf = (strip) => most(strip.runs.map((r) => [Boolean(r.bold), r.text.trim().length || 0.1]));

/** 위 문단에 이어지는 줄인지 */
function follows(block, strip) {
  const last = block.lines.at(-1);
  const gap = strip.y - last.y;
  if (gap < strip.size * 0.75 || gap > strip.size * 1.9 || !near(last.size, strip.size, 0.12)) return false;
  if (block.lines.length > 1 && gap > (last.y - block.lines.at(-2).y) * 1.22) return false;
  if (boldOf(last) !== boldOf(strip) && !(SMALL.test(strip.text) && !ENDS.test(last.text))) return false;
  if (LIST.test(strip.text)) return false;
  const middle = Math.abs((strip.x + strip.w / 2) - (last.x + last.w / 2)) < strip.size * 0.8;
  const inset = strip.x - block.x; // 왼쪽 끝에서 들어간 만큼
  if (!middle && (inset < -strip.size * 3 || inset > strip.size * (LIST.test(block.lines[0].text) ? 3.5 : 0.9))) return false;
  if (overlap(last, strip) < Math.min(last.w, strip.w) * 0.5) return false;
  if (strip.beside > 2 || last.beside > 2) return SMALL.test(strip.text) && !ENDS.test(last.text); // 표의 칸
  const wide = Math.max(...block.lines.map(right));
  const short = right(last) < wide - strip.size * 4 && right(last) < right(strip) - strip.size * 4;
  if (short && ENDS.test(last.text)) return false; // 짧게 끝난 줄 = 문단 끝
  if (!middle && inset > strip.size * 0.7 && !LIST.test(block.lines[0].text) && ENDS.test(last.text)) return false; // 첫 줄 들여쓰기
  return true;
}

const LEADER = /\s*(?:[.·…_]\s*){5,}\s*/;
/** 줄 토막 → 문단 상자 [{ x, y(위), w, h, size, lines, text, bold, color, align, tail }]. y 는 상자의 위쪽 */
export function toBlocks(strips, page) {
  const blocks = [];
  for (const strip of [...strips].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const home = blocks.filter((b) => follows(b, strip)).sort((a, b) => overlap(b, strip) - overlap(a, strip) || b.lines.at(-1).y - a.lines.at(-1).y)[0];
    if (home) { home.lines.push(strip); home.x = Math.min(home.x, strip.x); } else blocks.push({ x: strip.x, lines: [strip] });
  }
  return blocks.map((block) => finish(block, page));
}

function finish({ lines }, page) {
  const size = most(lines.map((l) => [Math.round(l.size * 10) / 10, l.text.length]));
  const x = Math.min(...lines.map((l) => l.x));
  const w = Math.max(...lines.map(right)) - x;
  const top = lines[0].y - lines[0].size * 0.95;
  const pitch = lines.length > 1 ? (lines.at(-1).y - lines[0].y) / (lines.length - 1) : size * 1.3;
  const runs = lines.flatMap((l) => l.runs);
  const joined = lines.map((l) => l.text.trim()).reduce(glue);
  const leader = lines.length === 1 && joined.match(LEADER); // 차례의 점선: '서론 ........ 3'
  return {
    x, y: top, w, h: lines.at(-1).y + lines.at(-1).size * 0.3 - top, size, pitch, lines,
    text: leader ? joined.slice(0, leader.index) : joined, tail: leader ? joined.slice(leader.index + leader[0].length) : null,
    bold: lines.every(boldOf), color: most(runs.map((r) => [r.color ?? '#000000', r.text.trim().length])) ?? '#000000',
    align: alignOf(lines, size, page),
  };
}
/** 줄 끝에서 나뉜 낱말은 붙이고, 아니면 한 칸 띄움 */
export function glue(before, after) {
  if (/[A-Za-z]{2}[-\u00ad]$/.test(before) && /^[a-z]/.test(after)) return before.slice(0, -1) + after;
  return before + (EAST.test(before.at(-1) ?? '') && EAST.test(after[0] ?? '') ? '' : ' ') + after;
}
function alignOf(lines, size, page) {
  const spread = (list) => Math.max(...list) - Math.min(...list);
  if (lines.length > 1) {
    const [l, c, r] = [lines.map((o) => o.x), lines.map((o) => o.x + o.w / 2), lines.map(right)].map(spread);
    if (l > size && c < size * 0.6) return 'center';
    return l > size * 2 && r < size * 0.3 ? 'right' : 'left';
  }
  const [{ x, w, beside }] = lines;
  return beside === 1 && page && Math.abs(x + w / 2 - page.width / 2) < size * 0.8 && x > page.width * 0.18 ? 'center' : 'left';
}

/** 읽는 차례: 두 단이면 왼쪽 단을 다 읽고 오른쪽 */
export function inOrder(blocks, width) {
  const side = (b) => (right(b) < width * 0.53 ? 0 : b.x > width * 0.47 ? 1 : null);
  const out = [];
  let band = [];
  const flush = () => { out.push(...[0, 1].flatMap((s) => band.filter((b) => side(b) === s))); band = []; };
  for (const block of [...blocks].sort((a, b) => a.y - b.y || a.x - b.x)) if (side(block) === null) { flush(); out.push(block); } else band.push(block);
  flush();
  return out;
}

/** 단이나 쪽이 바뀌며 끊긴 문단을 이음 → [[상자, …], …]. pages: 쪽마다 차례로 놓은 상자 */
export function chain(pages) {
  const groups = [];
  let open = null; // 끝맺지 않은 마지막 본문 문단
  pages.forEach((blocks, page) => {
    for (const block of blocks) {
      block.page = page;
      const body = block.lines.length > 1 || block.w > 180;
      const before = open?.at(-1);
      const moved = before && (before.page !== page || block.y < before.y);
      if (moved && body && near(before.size, block.size, 0.06) && near(before.w, block.w, 0.35) && /^[a-z]/.test(block.text) && !ENDS.test(before.text)) open.push(block);
      else { const group = [block]; groups.push(group); if (body) open = group; }
    }
  });
  return groups;
}

/** 그 문단이 글이 아니라 수식·기호·숫자 뭉치인지 */
export function isFormula(text) {
  const bare = text.replace(/\s/g, '');
  if (EAST.test(bare)) return false;
  const words = text.match(/[A-Za-z]{3,}/g) ?? [];
  const inWords = words.reduce((n, w) => n + w.length, 0);
  return !words.length || (/[=≤≥∑∫√∈→±×∂∇]/.test(bare) && inWords < bare.length * 0.5) || inWords < bare.length * 0.25;
}

/* ---------- 한글 앉히기 ---------- */
/** 글을 폭에 맞춰 줄로. measure(글자): 크기 1일 때의 폭 */
export function wrap(text, widthAt, measure) {
  const lines = [];
  let line = '';
  let used = 0;
  const widthOf = (s) => [...s].reduce((n, c) => n + measure(c), 0);
  const push = () => { lines.push({ text: line, w: used }); line = ''; used = 0; };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = widthOf(word);
    const space = line ? measure(' ') : 0;
    if (used + space + w <= widthAt(lines.length)) { line += (line ? ' ' : '') + word; used += space + w; continue; }
    if (line) push();
    if (w <= widthAt(lines.length)) { line = word; used = w; continue; }
    for (const c of word) { if (used + measure(c) > widthAt(lines.length) && line) push(); line += c; used += measure(c); }
  }
  if (line) push();
  return lines;
}

/** 한 문단(상자 여럿일 수 있음)에 들어갈 글자 크기와 줄 자리 → { size, lines: [{ page, x, y, text }] }
    room: 상자마다 { w, h } 늘려 써도 되는 자리. y 는 글자의 바닥 줄 */
export function seat(text, boxes, room, measure) {
  const { size: full } = boxes[0];
  let best = null;
  for (let scale = 1; scale >= 0.5; scale -= 0.04) {
    const size = full * scale;
    const pitch = Math.max(size * 1.28, Math.min(boxes[0].pitch, size * 1.6));
    const counts = boxes.map((box, i) => Math.max(1, Math.floor((room[i].h - size * 1.2) / pitch + 1.001)));
    const boxOf = (n) => { let i = 0; let left = n; while (i < boxes.length - 1 && left >= counts[i]) { left -= counts[i]; i += 1; } return [i, left]; };
    const lines = wrap(text, (n) => room[boxOf(n)[0]].w / size, measure);
    const total = counts.reduce((a, b) => a + b, 0);
    best = { size, lines: lines.map((line, n) => {
      const [i, row] = boxOf(n);
      const box = boxes[i];
      const w = line.w * size;
      const x = box.align === 'center' ? box.x + (box.w - w) / 2 : box.align === 'right' ? box.x + box.w - w : box.x;
      return { page: box.page, x, y: box.y + box.size * 0.95 + row * pitch, w, text: line.text, last: n === lines.length - 1, box };
    }) };
    if (lines.length <= total) break;
  }
  return best;
}

/** 상자가 오른쪽·아래로 얼마나 더 써도 되는지 (다른 상자나 종이 끝에 닿기 전까지) */
export function roomOf(block, others, page) {
  const bottom = block.y + block.h;
  const beside = others.filter((o) => o !== block && o.y < bottom - 1 && o.y + o.h > block.y + 1);
  const edge = Math.min(page.width - Math.min(block.x, page.width * 0.08), ...beside.filter((o) => o.x >= right(block) - 1).map((o) => o.x - block.size * 0.6));
  const single = block.lines.length === 1;
  const w = single && block.align === 'left' ? Math.max(block.w, Math.min(edge - block.x, single ? Infinity : block.w)) : block.w;
  const under = others.filter((o) => o !== block && o.y >= bottom - 1 && o.x < block.x + w && right(o) > block.x).map((o) => o.y);
  const free = Math.min(page.height * 0.96, ...under) - bottom;
  return { w: Math.max(w, block.size), h: block.h + Math.max(0, Math.min(free * 0.7, block.pitch * (single ? 1 : 2))) };
}
