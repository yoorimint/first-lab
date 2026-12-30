// PDF 글자 조각 → 문단 상자. 화면 없이 검사할 수 있는 계산만 (자리는 왼쪽 위가 0, 아래로 갈수록 커짐)

const near = (a, b, part) => Math.abs(a - b) <= Math.max(a, b) * part;
const LIST = /^\s*(?:[•▪■●○◦‣–—*-]\s|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]\s|\d+(?:\.\d+)+\.?\s|\[\d+\]\s+[A-Z])/;
const BULLET = /^\s*(?:[•▪■●○◦‣–—*-]|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)])\s*$/; // 글과 떨어져 있는 글머리표·번호
const ENDS = /[.!?:;。！？]["'”’)\]]*\s*$/;
const SMALL = /^\s*[a-z(]/;
const EAST = /[\u3040-\u30ff\u3400-\u9fff]/;

/* ---------- 문장 속 수식 ---------- */
/** 수식은 옮기지 않고 그림처럼 데려감. 글에는 이 글자 하나로 자리만 표시 */
const SEAT = 0xe000;
export const TOKEN = /[\ue000-\uf8ff]/;
export const TOKENS = /[\ue000-\uf8ff]/g;
export const tokenChar = (i) => String.fromCharCode(SEAT + i);
export const tokenIndex = (char) => char.charCodeAt(0) - SEAT;
const MATH_FONT = /(?:^|\+)(?:CM(?:MI|SY|EX|BSY)|MSAM|MSBM|EU[FSR]M|RSFS|STMARY|LASY|WASY|(?:NEW)?[TP]X(?:MI|SY|EX))|math/i;
const TALL = /CMEX|TXEX/i; // 큰 루트·합 기호는 자리가 위로 치우쳐 있음
const SOFT = /^[\d\s()[\]{}=+\-−,.|/<>:;′'·×≤≥∈…]*$/;
const EDGE = /^[\s,.;:]*$/;

/** 한 줄의 조각들에서 수식(기울인 기호·첨자와 그 사이의 숫자·부호)을 한 덩이로 묶음 */
function gatherMath(runs, row) {
  const common = most(runs.map((r) => [r.font ?? '', r.text.length]));
  const kindOf = (r) => {
    if (/^\s*[•*†‡§¶]*\s*$/.test(r.text) && !(r.size < row.size * 0.82)) return EDGE.test(r.text) ? 'soft' : 'text';
    if (MATH_FONT.test(r.font ?? '')) return 'math';
    if (r.size < row.size * 0.82 && Math.abs(r.y - row.y) > row.size * 0.08 && !/^(?:st|nd|rd|th|TM)$/i.test(r.text.trim())) return 'math';
    return SOFT.test(r.text) ? (r.font !== common || EDGE.test(r.text) ? 'soft' : 'text') : 'text';
  };
  const out = [];
  let group = [];
  const flush = () => {
    const tail = [];
    while (group.length && EDGE.test(group.at(-1).text)) tail.unshift(group.pop());
    while (group.length && EDGE.test(group[0].text)) out.push(group.shift());
    if (group.some((r) => r.kind === 'math') && group.every((r) => r.shows?.length)) out.push(tokenOf(group)); else out.push(...group);
    out.push(...tail);
    group = [];
  };
  for (const run of runs) {
    const kind = kindOf(run);
    const last = group.at(-1);
    if (kind === 'text' || (last && run.x - (last.x + last.w) > row.size)) flush();
    if (kind === 'text') out.push(run); else group.push({ ...run, kind });
  }
  flush();
  return out;
}
function tokenOf(group) {
  const x = Math.min(...group.map((r) => r.x));
  const shows = [...new Set(group.flatMap((r) => r.shows))];
  return { x, y: group[0].y, w: Math.max(...group.map((r) => r.x + r.w)) - x, size: Math.max(...group.map((r) => r.size)), text: group.map((r) => r.text).join('').trim(), bold: false, color: group[0].color, token: { shows, parts: group.map(({ text, x: left, y: at, w, size }) => ({ text, x: left, y: at, w, size })) } };
}

/** 글자 조각 → 가로줄. 큰 글자로 줄을 먼저 세우고, 첨자·분수·루트는 맞닿은 줄에 붙임 */
function toRows(runs) {
  const rows = [];
  const tall = (r) => TALL.test(r.font ?? '') || /^\s*√\s*$/.test(r.text);
  const weight = (r) => r.size * (tall(r) ? 0.85 : 1);
  const touches = (row, run) => row.runs.some((r) => run.x <= right(r) + row.size * 0.7 && right(run) >= r.x - row.size * 0.7);
  /** 그 줄까지의 거리. 붙을 수 없으면 null */
  const distance = (row, run) => {
    const off = Math.abs(row.y - run.y);
    if (tall(run)) { const drop = Math.abs(row.y - run.y - run.size * 0.8); return drop < run.size * 0.7 && touches(row, run) ? drop : null; } // 큰 기호는 제자리가 글자 위쪽
    if (run.size >= row.size * 0.82) return off < row.size * 0.45 ? off : null;
    return off < row.size * 0.15 || (off < row.size * 0.62 && touches(row, run)) ? off : null;
  };
  for (const run of [...runs].sort((a, b) => weight(b) - weight(a) || a.y - b.y || a.x - b.x)) {
    let best = null;
    for (const row of rows) { const far = distance(row, run); if (far !== null && (!best || far < best.far)) best = { row, far }; }
    if (best) best.row.runs.push(run); else rows.push({ y: run.y, size: run.size, runs: [run] });
  }
  // 첨자의 첨자 다음에 오는 첨자처럼 나중에야 맞닿게 된 줄도 붙임
  for (let moved = true; moved;) {
    moved = false;
    for (const small of rows.filter((r) => r.size < 12)) {
      const home = rows.find((row) => row !== small && row.size * 0.82 > small.size && small.runs.some((run) => distance(row, run) !== null));
      if (!home) continue;
      home.runs.push(...small.runs);
      rows.splice(rows.indexOf(small), 1);
      moved = true;
    }
  }
  return rows.sort((a, b) => a.y - b.y);
}

/** 글자 조각 [{x, y, w, size, text, bold, color}] → 같은 높이로 이어진 줄 토막. 넓게 벌어진 곳(단 사이·표 칸 사이)에서 끊음 */
export function toStrips(runs) {
  const rows = toRows(runs);
  const strips = [];
  for (const row of rows) {
    row.runs.sort((a, b) => a.x - b.x);
    row.runs = gatherMath(row.runs, row);
    let strip = null;
    const mine = [];
    for (const run of row.runs) {
      const gap = strip ? run.x - (strip.x + strip.w) : 0;
      const size = Math.min(strip?.size ?? run.size, run.size);
      if (!strip || gap > Math.max(strip.size, run.size) * 1.05 || gap < -size * 2) { strip = { x: run.x, y: run.y, w: 0, size: 0, text: '', runs: [], row }; mine.push(strip); }
      const space = strip.text && gap > size * 0.15 && !/\s$/.test(strip.text) && !/^\s/.test(run.text) && !(EAST.test(run.text[0]) && EAST.test(strip.text.at(-1)));
      strip.text += (space ? ' ' : '') + (run.token ? '\ue000' : run.text);
      strip.w = Math.max(strip.w, run.x + run.w - strip.x);
      if (run.size > strip.size) { strip.size = run.size; strip.y = run.y; }
      strip.runs.push(run);
    }
    const marks = mine.filter((one) => BULLET.test(one.text));
    mine.forEach((one, i) => { // beside: 한 줄에 나란히 선 칸 수, limit: 옆 칸이 시작하는 곳, listed: 앞에 글머리표가 있음
      Object.assign(one, { beside: mine.length - marks.length, limit: mine[i + 1]?.x ?? null, listed: marks.includes(mine[i - 1]) });
    });
    strips.push(...mine.filter((one) => one.text.trim()));
  }
  return strips;
}

const most = (list) => { const n = new Map(); for (const [key, weight] of list) n.set(key, (n.get(key) ?? 0) + weight); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const right = (one) => one.x + one.w;
const overlap = (a, b) => Math.min(right(a), right(b)) - Math.max(a.x, b.x);
const boldOf = (strip) => most(strip.runs.map((r) => [Boolean(r.bold), r.text.trim().length || 0.1]));

/** 위 문단에 이어지는 줄인지 */
function follows(block, strip, rules) {
  const last = block.lines.at(-1);
  const gap = strip.y - last.y;
  if (gap < strip.size * 0.75 || gap > strip.size * 1.9 || !near(last.size, strip.size, 0.12)) return false;
  if (block.lines.length > 1 && gap > (last.y - block.lines.at(-2).y) * 1.22) return false;
  if (boldOf(last) !== boldOf(strip) && !(SMALL.test(strip.text) && !ENDS.test(last.text))) return false;
  if (strip.listed || rules.some((r) => r.y > last.y && r.y < strip.y - strip.size * 0.3 && r.x0 < strip.x + strip.w / 2 && r.x1 > strip.x + strip.w / 2)) return false; // 표의 가로줄이 사이에 있음
  if (LIST.test(strip.text) || /^\S+@\S+$/.test(strip.text.trim())) return false;
  const middle = Math.abs((strip.x + strip.w / 2) - (last.x + last.w / 2)) < strip.size * 0.8;
  const inset = strip.x - block.x; // 왼쪽 끝에서 들어간 만큼
  if (!middle && (inset < -strip.size * 3 || inset > strip.size * (LIST.test(block.lines[0].text) ? 3.5 : 0.9))) return false;
  if (overlap(last, strip) < Math.min(last.w, strip.w) * 0.5) return false;
  if (strip.beside > 2 && strip.beside >= last.beside) return false; // 칸 수가 같은 다음 줄은 표의 다음 행
  if (strip.beside > 2 || last.beside > 2) return SMALL.test(strip.text) && !ENDS.test(last.text); // 표의 칸
  const wide = Math.max(...block.lines.map(right));
  const word = (strip.text.trim().match(/^\S+/)?.[0].length ?? 0) * (strip.w / Math.max(1, strip.text.length));
  if (/^[^a-z]/.test(strip.text.trim()) && last.w + word + strip.size < (last.limit ? last.limit - last.x - strip.size : Math.max(wide - block.x, strip.w))) return false; // 다음 낱말이 들어갈 자리가 있는데 줄을 바꿈 = 일부러 바꾼 것
  if (middle && strip.w < last.w * 0.6 && /^[A-Z\d]/.test(strip.text) && !/(?:[,&-]|\b(?:a|an|the|of|and|or|for|in|on|to|with|by|from|is|are|at))\s*$/i.test(last.text)) return false; // 가운데 맞춘 제목 아래의 날짜·이름
  if (!middle && inset > strip.size * 0.7 && !LIST.test(block.lines[0].text) && ENDS.test(last.text)) return false; // 첫 줄 들여쓰기
  return true;
}

const LEADER = /\s*(?:[.·…_]\s*){5,}\s*/;
/** 줄 토막 → 문단 상자 [{ tokens: 문장 속 수식, x, y(위), w, h, size, lines, text, bold, color, align, tail }]. y 는 상자의 위쪽 */
export function toBlocks(strips, page) {
  const blocks = [];
  for (const strip of [...strips].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const home = blocks.filter((b) => follows(b, strip, page.rules ?? [])).sort((a, b) => overlap(b, strip) - overlap(a, strip) || b.lines.at(-1).y - a.lines.at(-1).y)[0];
    if (home) { home.lines.push(strip); home.x = Math.min(home.x, strip.x); } else blocks.push({ x: strip.x, lines: [strip] });
  }
  const body = most(strips.map((s) => [Math.round(s.size), s.text.length])) ?? 10; // 이 쪽의 본문 크기
  return centred(blocks.map((block) => finish(block, { ...page, body })));
}
/** 위아래로 가까운 한 줄짜리들이 왼쪽이 아니라 가운데로 맞춰져 있으면 가운데 맞춤 (표지의 이름·날짜) */
function centred(blocks) {
  const alone = blocks.filter((b) => b.lines.length === 1 && b.lines[0].beside === 1);
  const same = (a, b) => a !== b && Math.abs(a.y - b.y) < a.size * 3.2 && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < a.size * 0.5 && Math.abs(a.x - b.x) > a.size;
  for (const block of alone.filter((a) => alone.some((b) => same(a, b)))) block.align = 'center';
  return blocks;
}

function finish({ lines }, page) {
  const size = most(lines.map((l) => [Math.round(l.size * 10) / 10, l.text.length]));
  const x = Math.min(...lines.map((l) => l.x));
  const w = Math.max(...lines.map(right)) - x;
  const top = lines[0].y - lines[0].size * 0.95;
  const pitch = lines.length > 1 ? (lines.at(-1).y - lines[0].y) / (lines.length - 1) : size * 1.3;
  const runs = lines.flatMap((l) => l.runs);
  const tokens = runs.flatMap((r) => (r.token ? [{ ...r.token, x: r.x, w: r.w, text: r.text, y: lines.find((l) => l.runs.includes(r)).y }] : []));
  let nth = 0;
  const joined = lines.map((l) => l.text.trim()).reduce(glue).replace(/\ue000/g, () => tokenChar(nth++));
  const leader = lines.length === 1 && joined.match(LEADER); // 차례의 점선: '서론 ........ 3'
  return {
    tokens, x, y: top, w, h: lines.at(-1).y + lines.at(-1).size * 0.3 - top, size, pitch, lines,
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
  const centered = beside === 1 && page.width && Math.abs(x + w / 2 - page.width / 2) < Math.max(size * 0.8, page.width * 0.01);
  return centered && (x > page.width * 0.18 || size > page.body * 1.15) ? 'center' : 'left';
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

/** '참고 문헌' 제목 아래의 목록. 옮기면 원문을 찾을 수 없으므로 그대로 둠 */
export function referencesIn(units) {
  const list = new Set();
  let inside = false;
  for (const unit of units) {
    const text = unit.text.trim();
    if (/^(?:\d+\.?\s*)?(?:references|bibliography|works cited|参考文献|參考文獻)$/i.test(text)) { inside = true; continue; }
    if (/^(?:fig(?:ure)?\.?|table|appendix|supplement\w*)\b/i.test(text) || (text.length < 60 && /^(?:[A-Z]|\d+)?\.?\s*\p{Lu}[\p{L}\s-]+$/u.test(text))) inside = false;
    if (inside) list.add(unit);
  }
  return list;
}

const PLAIN = /\b(?:the|of|and|is|are|to|in|for|we|by|with|that|this|be|as|on|a|an|from|or|where|which|at|while|not|can|it|has|have|was|were|our|all|if|when|than|into|using|use)\b/i;
/** 그 문단이 글이 아니라 수식·기호·숫자 뭉치인지 */
export function isFormula(text) {
  if (TOKEN.test(text)) {
    const words = text.match(/[A-Za-z]{2,}/g) ?? [];
    return words.length < 3 || !PLAIN.test(text) || (text.includes('=') && words.length < 6);
  }
  const bare = text.replace(/\s/g, '');
  if (EAST.test(bare) || /[가-힣]/.test(bare)) return false;
  const words = text.match(/[A-Za-z]{3,}/g) ?? [];
  const inWords = words.reduce((n, w) => n + w.length, 0);
  return !words.length || (/[=≤≥∑∫√∈→±×∂∇]/.test(bare) && inWords < bare.length * 0.5) || inWords < bare.length * 0.25;
}

/* ---------- 한글 앉히기 ---------- */
/** 글을 폭에 맞춰 줄로. measure(글자): 크기 1일 때의 폭 */
export function wrap(text, widthAt, measure, hang = 0) {
  const lines = [];
  let line = '';
  let used = 0;
  const widthOf = (s) => [...s].reduce((n, c) => n + measure(c), 0);
  const room = widthAt;
  widthAt = (n) => room(n) - (n ? hang : 0); // hang: 둘째 줄부터 들여 쓸 만큼 (목록)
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

/** 한 문단(상자 여럿일 수 있음)에 들어갈 글자 크기와 줄 자리 → { size, lines: [{ page, x, y, text }] }. 너무 좁아 들어가지 않으면 null (원문을 남김)
    room: 상자마다 { w, h } 늘려 써도 되는 자리. y 는 글자의 바닥 줄 */
export function seat(text, boxes, room, measure) {
  const { size: full } = boxes[0];
  const mark = text.match(LIST)?.[0] ?? '';
  const hang = [...mark].reduce((n, c) => n + measure(c), 0);
  const cell = boxes[0].lines[0].beside > 2 ? boxes[0].lines.length : 0; // 표의 칸: 원문보다 한 줄까지만 늘리고 낱말 가운데서 끊지 않음
  for (let scale = 1; scale >= (cell ? 0.6 : 0.5); scale -= 0.04) {
    const size = full * scale;
    const pitch = Math.max(size * 1.28, Math.min(boxes[0].pitch, size * 1.6));
    const counts = boxes.map((box, i) => Math.max(1, Math.floor((room[i].h - size * 1.2) / pitch + 1.001)));
    const boxOf = (n) => { let i = 0; let left = n; while (i < boxes.length - 1 && left >= counts[i]) { left -= counts[i]; i += 1; } return [i, left]; };
    const lines = wrap(text, (n) => room[boxOf(n)[0]].w / size, measure, hang);
    const total = counts.reduce((a, b) => a + b, 0);
    if (lines.length > total || (cell && (lines.length > cell + 1 || lines.map((l) => l.text).join(' ') !== text.split(/\s+/).filter(Boolean).join(' ')))) continue;
    return { size, lines: lines.map((line, n) => {
      const [i, row] = boxOf(n);
      const box = boxes[i];
      const w = line.w * size;
      const x = box.align === 'center' ? box.x + (box.w - w) / 2 : box.align === 'right' ? box.x + box.w - w : box.x + (n ? hang * size : 0);
      return { page: box.page, x, y: box.y + box.size * 0.95 + row * pitch, w, text: line.text, last: n === lines.length - 1, box };
    }) };
  }
  return null;
}

/** 상자가 오른쪽·아래로 얼마나 더 써도 되는지 (다른 상자나 종이 끝에 닿기 전까지) */
export function roomOf(block, others, page) {
  const bottom = block.y + block.h;
  const beside = others.filter((o) => o !== block && o.y < bottom - 1 && o.y + o.h > block.y + 1);
  const edge = Math.min(page.width - Math.min(block.x, page.width * 0.08), ...beside.filter((o) => o.x >= right(block) - 1).map((o) => o.x - block.size * 0.6));
  const single = block.lines.length === 1;
  const middle = block.x + block.w / 2;
  const w = !single ? block.w : Math.max(block.w, block.align === 'left' ? edge - block.x : 2 * Math.min(edge - middle, middle - page.width * 0.08));
  const under = others.filter((o) => o !== block && o.y >= bottom - 1 && o.x < block.x + w && right(o) > block.x).map((o) => o.y);
  const free = Math.min(page.height * 0.96, ...under) - bottom;
  return { w: Math.max(w, block.size), h: block.h + Math.max(0, Math.min(free * 0.7, block.pitch * (single ? 1 : 2))) };
}
