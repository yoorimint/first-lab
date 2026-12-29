// 편 사진에서 표의 줄과 칸을 찾는 계산 (화면 없이 검사할 수 있음)

/** 선만 남김: 한 방향으로 길게 이어진 잉크 (글자 획은 짧아서 빠짐) */
function lineMask({ data, width, height }, across, shortest) {
  const out = new Uint8Array(data.length);
  const [lines, length, step, jump] = across ? [height, width, 1, width] : [width, height, width, 1];
  for (let a = 0; a < lines; a++) {
    let start = -1;
    let gap = 0;
    for (let b = 0; b <= length; b++) {
      const i = a * jump + b * step;
      // 살짝 기운 선도 이어지게 옆 점까지 봄
      const on = b < length && (data[i] || (a > 0 && data[i - jump]) || (a < lines - 1 && data[i + jump]));
      if (on) { if (start < 0) start = b; gap = 0; continue; }
      if (start < 0) continue;
      if (b < length && ++gap <= 2) continue;
      const end = b - gap;
      if (end - start >= shortest) for (let k = start; k < end; k++) out[a * jump + k * step] = 1;
      start = -1;
      gap = 0;
    }
  }
  return { data: out, width, height };
}

/** 선이 몰린 자리들: 표 안에서 길이의 enough 만큼 이어진 곳 */
function positions(mask, across, box, enough) {
  const { data, width } = mask;
  const [from, to, a, b] = across ? [box.top, box.bottom, box.left, box.right] : [box.left, box.right, box.top, box.bottom];
  const score = [];
  for (let p = from; p <= to; p++) {
    let n = 0;
    for (let k = a; k <= b; k++) n += data[across ? p * width + k : k * width + p];
    score.push(n / (b - a + 1));
  }
  const near = Math.max(6, Math.round((to - from) / 90));
  const found = [];
  for (let i = 0; i < score.length; i++) {
    let sum = 0;
    for (let k = Math.max(0, i - near); k <= Math.min(score.length - 1, i + near); k++) sum = Math.max(sum, score[k]);
    if (score[i] < enough || score[i] < sum) continue;
    const last = found.at(-1);
    if (last !== undefined && from + i - last <= near * 2) found[found.length - 1] = Math.round((last + from + i) / 2); else found.push(from + i);
  }
  return found;
}

/**
 * 선이 있는 표 → { rows: [y…], cols: [x…], cells: [{row, col, rowSpan, colSpan, x, y, w, h}] }. 표가 아니면 null
 * box = 표가 있는 자리
 */
export function ruledGrid(ink, box) {
  const w = box.right - box.left;
  const flat = lineMask(ink, true, Math.max(24, w * 0.03));
  const rows = positions(flat, true, box, 0.12);
  if (rows.length < 3) return null;
  const gaps = rows.slice(1).map((y, i) => y - rows[i]).sort((a, b) => a - b);
  const tall = lineMask(ink, false, Math.max(18, gaps[gaps.length >> 1] * 0.7)); // 'ㅣ' 같은 획은 줄 높이보다 짧아서 빠짐
  const cols = positions(tall, false, box, Math.min(0.12, 0.8 / gaps.length));
  // 양옆 테두리가 없는 표는 표 자리의 끝을 테두리로
  if (cols.length && cols[0] - box.left > w * 0.05) cols.unshift(box.left);
  if (cols.length && box.right - cols.at(-1) > w * 0.05) cols.push(box.right);
  if (cols.length < 3) return null;
  // 두 칸 사이에 선이 실제로 있나 (합친 칸은 선이 없음). 굽은 종이도 되게 둘레까지 봄
  const slack = 5;
  const drawn = (mask, across, line, a, b) => {
    let hit = 0;
    const [from, to] = [Math.round(a + (b - a) * 0.15), Math.round(b - (b - a) * 0.15)];
    for (let k = from; k <= to; k++) for (let d = -slack; d <= slack; d++) { const [x, y] = across ? [k, line + d] : [line + d, k]; if (x >= 0 && y >= 0 && x < mask.width && y < mask.height && mask.data[y * mask.width + x]) { hit++; break; } }
    return hit > (to - from + 1) * 0.4;
  };
  // 맨 위아래 선이 표 너비의 절반도 안 되면 표 밖의 것 (겹쳐 놓인 다른 종이의 끝)
  const whole = (y) => { let wide = 0; for (let c = 1; c < cols.length; c++) if (drawn(flat, true, y, cols[c - 1], cols[c])) wide += cols[c] - cols[c - 1]; return wide > (cols.at(-1) - cols[0]) * 0.5; };
  while (rows.length > 3 && !whole(rows.at(-1))) rows.pop();
  while (rows.length > 3 && !whole(rows[0])) rows.shift();
  const [R, C] = [rows.length - 1, cols.length - 1];
  const right = Array.from({ length: R }, (_, r) => Array.from({ length: C - 1 }, (__, c) => drawn(tall, false, cols[c + 1], rows[r], rows[r + 1])));
  const below = Array.from({ length: R - 1 }, (_, r) => Array.from({ length: C }, (__, c) => drawn(flat, true, rows[r + 1], cols[c], cols[c + 1])));
  const taken = Array.from({ length: R }, () => new Array(C).fill(false));
  const cells = [];
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (taken[r][c]) continue;
      let colSpan = 1;
      while (c + colSpan < C && !right[r][c + colSpan - 1] && !taken[r][c + colSpan]) colSpan++;
      let rowSpan = 1;
      const open = (row) => Array.from({ length: colSpan }, (_, k) => k).every((k) => !below[row][c + k] && !taken[row + 1][c + k] && (k === colSpan - 1 || !right[row + 1][c + k]));
      while (r + rowSpan < R && open(r + rowSpan - 1)) rowSpan++;
      for (let y = r; y < r + rowSpan; y++) for (let x = c; x < c + colSpan; x++) taken[y][x] = true;
      cells.push({ row: r, col: c, rowSpan, colSpan, x: cols[c], y: rows[r], w: cols[c + colSpan] - cols[c], h: rows[r + rowSpan] - rows[r] });
    }
  }
  return { rows, cols, cells };
}

/** 칸 안(테두리 빼고)에 글자다운 잉크가 있나. 인식기가 숫자 한 자를 놓쳤을 때 다시 읽힐 칸을 고름 */
export function hasInk({ data, width }, { x, y, w, h }) {
  const [mx, my] = [Math.min(w * 0.12, 10) + 3, Math.min(h * 0.12, 10) + 3];
  let n = 0;
  for (let j = Math.round(y + my); j < y + h - my; j++) for (let i = Math.round(x + mx); i < x + w - mx; i++) n += data[j * width + i];
  return n > Math.max(14, h * h * 0.006);
}

/* ---------- 읽은 글자를 칸에 넣기 ---------- */
/** 인식기는 띄어쓰기를 자주 빠뜨림 → 글자 사이가 실제로 비어 있으면 띄움 */
export function spaceOut(piece, { data, width }) {
  const [top, bottom] = [Math.round(piece.y + piece.h * 0.2), Math.round(piece.y + piece.h * 0.8)];
  const chars = [...piece.text];
  /** i번째 글자 앞에 잉크가 없는 폭 */
  const gapBefore = (i) => {
    let [run, widest] = [0, 0];
    for (let x = Math.round(piece.xs[i - 1]); x <= piece.xs[i]; x++) {
      let ink = 0;
      for (let y = top; y < bottom; y++) ink += data[y * width + x];
      run = ink > 1 ? 0 : run + 1;
      widest = Math.max(widest, run);
    }
    return widest;
  };
  const gaps = chars.map((ch, i) => (i && ch !== ' ' && chars[i - 1] !== ' ' ? gapBefore(i) : 0));
  const wide = Math.max(piece.h * 0.23, middle(gaps.slice(1).filter(Boolean)) * 1.4); // 글자 사이가 원래 넓은 인쇄체는 그만큼 봐줌
  // 숫자만 있는 칸의 쉼표 둘레는 띄우지 않음: 흐린 사진에서 '117,000' 이 갈라지면 안 됨. '12, 301호' 는 띄움
  const money = !/[가-힣]/.test(piece.text);
  const need = (a, b) => (!/[\d,.]/.test(a) || !/[\d,.]/.test(b) ? 0.7 : !/[,.]/.test(a + b) ? 0.95 : money || /[,.]/.test(b) ? 1 : 0.7);
  let text = '';
  const xs = [];
  chars.forEach((ch, i) => {
    if (gaps[i] > wide && piece.sure > need(chars[i - 1], ch)) { text += ' '; xs.push((piece.xs[i - 1] + piece.xs[i]) / 2); }
    text += ch;
    xs.push(piece.xs[i]);
  });
  return { ...piece, text, xs };
}

// 글 조각 = { text, x, y, w, h, xs: 글자마다 가운데 x, sure: 0~1 }

/** 세로선을 넘어 한 덩어리로 읽힌 글은 선에서 나눔 */
export function splitAt(piece, cells) {
  const mid = piece.y + piece.h / 2;
  const row = cells.filter((c) => mid >= c.y && mid < c.y + c.h);
  const parts = new Map();
  [...piece.text].forEach((ch, i) => {
    const cell = row.find((c) => piece.xs[i] >= c.x && piece.xs[i] < c.x + c.w);
    if (!parts.has(cell)) parts.set(cell, { text: '', x: piece.xs[i], y: piece.y, h: piece.h, sure: piece.sure, cell });
    parts.get(cell).text += ch;
  });
  return [...parts.values()].map((p) => ({ ...p, text: p.text.trim() })).filter((p) => p.text);
}

const joined = (parts) => {
  const lines = [];
  for (const p of [...parts].sort((a, b) => a.y - b.y)) {
    const line = lines.find((l) => Math.abs(l[0].y + l[0].h / 2 - p.y - p.h / 2) < Math.min(l[0].h, p.h) * 0.5);
    if (line) line.push(p); else lines.push([p]);
  }
  return { text: lines.map((l) => l.sort((a, b) => a.x - b.x).map((p) => p.text).join(' ')).join('\n'), sure: Math.min(1, ...parts.map((p) => p.sure)) };
};

/** 선이 있는 표: 칸마다 글을 모아 줄×칸으로. 표 밖의 글은 outside 로 */
export function fillGrid({ rows, cols, cells }, pieces) {
  const boxes = new Map(cells.map((c) => [c, []]));
  const outside = [];
  for (const piece of pieces) {
    const parts = splitAt(piece, cells);
    if (parts.some((p) => boxes.has(p.cell))) for (const part of parts) (boxes.get(part.cell) ?? outside).push(part);
    else outside.push(piece); // 표 밖의 글은 자르지 않음
  }
  const table = Array.from({ length: rows.length - 1 }, () => Array.from({ length: cols.length - 1 }, () => ({ text: '', sure: 1 })));
  for (const [c, parts] of boxes) table[c.row][c.col] = { ...joined(parts), box: { x: c.x, y: c.y, w: c.w, h: c.h }, rowSpan: c.rowSpan, colSpan: c.colSpan };
  const middle = rows[rows.length >> 1];
  // 한쪽으로만 삐져나간 글은 옆에 놓인 다른 종이의 글자
  const [left, right] = [cols[0], cols.at(-1)];
  const spare = (right - left) * 0.04;
  const rest = outside.map((p) => ({ w: 1, ...p })).filter((p) => (p.x < left - spare) === (p.x + p.w > right + spare));
  const words = (list) => textLines(list).filter((t) => t.replace(/\s/g, '').length > 2); // 한두 자는 얼룩이나 잘린 글자
  return { table, before: words(rest.filter((p) => p.y < middle)), after: words(rest.filter((p) => p.y >= middle)) };
}

/** 글 조각들을 보이는 줄로 묶음 (위에서부터, 왼쪽부터) */
export function rowsOf(pieces) {
  const lines = [];
  for (const p of [...pieces].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const mid = p.y + p.h / 2;
    const line = lines.findLast((l) => { const last = l.at(-1); return Math.abs(last.y + last.h / 2 - mid) < Math.min(last.h, p.h) * 0.55; });
    if (line) line.push(p); else lines.push([p]);
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}
export const textLines = (pieces) => rowsOf(pieces).map((l) => l.map((p) => p.text).join(' '));

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
/** 이웃한 글자끼리의 거리 (띄어쓰기는 건너뜀) */
const steps = ({ text, xs }) => { const at = [...text].flatMap((ch, i) => (ch === ' ' ? [] : [xs[i]])); return at.slice(1).map((x, i) => x - at[i]); };

/** 띄어쓰기보다 훨씬 넓게 벌어진 곳은 다른 칸 ('2,980    2' → '2,980', '2') */
export function splitWide(piece) {
  const usual = middle(steps(piece)); // 글자 사이가 원래 넓은 인쇄체는 그만큼 봐줌
  const chars = [...piece.text].map((ch, i) => ({ ch, x: piece.xs[i] })).filter((c) => c.ch.trim() || c.ch === ' ');
  const parts = [[]];
  let last = null;
  for (const c of chars) {
    if (c.ch !== ' ' && last !== null && c.x - last > Math.max(piece.h * 1.15, usual * 2.1)) parts.push([]);
    parts.at(-1).push(c);
    if (c.ch !== ' ') last = c.x;
  }
  if (parts.length === 1) return [piece];
  const half = piece.h * 0.3;
  return parts.map((p) => { const solid = p.filter((c) => c.ch !== ' '); const x = solid[0].x - half; return { ...piece, text: p.map((c) => c.ch).join('').trim(), xs: p.map((c) => c.x), x, w: solid.at(-1).x + half - x }; });
}

/** 선이 없는 표: 여러 줄에 걸쳐 비어 있는 세로 띠를 열 사이로 봄 */
export function looseTable(found) {
  const pieces = found.flatMap(splitWide);
  const lines = rowsOf(pieces);
  const many = lines.filter((l) => l.length > 1);
  if (many.length < 2) return { table: lines.map((l) => [cellOf(l)]), before: [], after: [] };
  const high = many.flat().map((p) => p.h).sort((a, b) => a - b)[many.flat().length >> 1];
  const [left, right] = [Math.min(...many.flat().map((p) => p.x)), Math.max(...many.flat().map((p) => p.x + p.w))];
  const used = new Uint16Array(Math.ceil(right - left) + 2);
  for (const p of many.flat()) for (let x = Math.floor(p.x - left); x < p.x + p.w - left; x++) used[x]++;
  const few = Math.floor(many.length * 0.12); // 제목처럼 띠를 가로지르는 줄이 조금 있어도 됨
  const cuts = [];
  let start = -1;
  used.forEach((n, x) => { if (n <= few) { if (start < 0) start = x; } else if (start >= 0) { if (start > 0 && x - start > high * 0.45) cuts.push(left + (start + x) / 2); start = -1; } });
  const table = lines.map((l) => {
    const row = Array.from({ length: cuts.length + 1 }, () => []);
    if (l.length === 1 && cuts.some((c) => c > l[0].x + high && c < l[0].x + l[0].w - high)) row[0].push(l[0]); // 여러 열에 걸친 제목·비고는 첫 칸에
    else for (const p of l) row[cuts.filter((c) => p.x + Math.min(p.w / 2, high) > c).length].push(p);
    return row.map(cellOf);
  });
  return { table, before: [], after: [] };
}
const cellOf = (parts) => (parts.length ? { ...joined(parts), box: around(parts) } : { text: '', sure: 1 });
const around = (parts) => { const x = Math.min(...parts.map((p) => p.x)); const y = Math.min(...parts.map((p) => p.y)); return { x, y, w: Math.max(...parts.map((p) => p.x + p.w)) - x, h: Math.max(...parts.map((p) => p.y + p.h)) - y }; };

/** 읽기는 자신 있게 읽었어도 말이 안 되는 숫자는 의심: ',000'·'35,50e' 같은 꼴, 수량 × 단가가 금액과 다른 줄 */
export function doubtOdd(table, number) {
  for (const c of table.flat()) if ((/^[,.]\d|\d,\d{1,2}$|\d,\d{4,}/.test(c.text) && /^[\d,.]+$/.test(c.text)) || /^[\d,.a-z]*\d,[\d,]*[a-z][\da-z]*$/i.test(c.text)) c.sure = 0;
  const head = table.findIndex((r) => r.some((c) => /^수량$/.test(c.text)));
  const columns = [/^수량$/, /^단가$/, /^(금액|공급가액)$/].map((name) => table[head]?.findIndex((c) => name.test(c.text.replace(/\s/g, ''))) ?? -1);
  if (columns.includes(-1)) return table;
  for (const row of table.slice(head + 1)) {
    const [count, price, sum] = columns.map((i) => (row[i]?.text ? number(row[i].text) : null));
    if (count !== null && price !== null && sum !== null && Math.abs(count * price - sum) >= 1) for (const i of columns) row[i].sure = 0;
  }
  return table;
}

/** 합계 줄이 있으면 위 숫자를 더해 견줌 → [{ name, sum, written }] */
export function totals(rows, number) {
  const sums = rows.flatMap((r, i) => (r.some((t) => /^(합계|총계|계|총합계|소계)$/.test(t.replace(/\s/g, ''))) ? [i] : []));
  if (sums.length !== 1 || sums[0] < 2) return []; // 소계가 섞인 표는 무엇을 더한 값인지 알 수 없음
  const [at] = sums;
  return rows[at].flatMap((t, col) => {
    const written = number(t);
    const above = rows.slice(0, at).map((r) => number(r[col] ?? '')).filter((n) => n !== null);
    if (written === null || above.length < 2) return [];
    const sum = Math.round(above.reduce((a, b) => a + b, 0) * 100) / 100;
    const name = rows.slice(0, at).map((r) => r[col] ?? '').find((v) => v && number(v) === null) ?? `${col + 1}번째 세로줄`;
    return [{ name, sum, written }];
  });
}
