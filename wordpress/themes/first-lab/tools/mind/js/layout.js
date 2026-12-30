// 나무 → 자리. 글을 재고 줄을 나눠 가지마다 네모와 잇는 선을 정함. 화면 없음 (검사: tests/test_mind_tool.mjs)
import { HUES, markText, SOFT, THEMES } from './look.js';

export const SHAPES = { both: '양쪽으로', right: '오른쪽으로', down: '아래로 (조직도)', list: '목록처럼' };
const STYLES = [{ size: 22, bold: true, padX: 20, padY: 13, most: 300 }, { size: 17, bold: true, padX: 14, padY: 8, most: 260 }, { size: 15, bold: false, padX: 8, padY: 5, most: 280 }];
const SLIM = [112, 116, 150]; // 줄을 짧게 끊을 때의 너비 (휴대폰에서 옆으로 안 밀고 읽게)
const styleOf = (depth, isSlim) => { const one = STYLES[Math.min(depth, 2)]; return isSlim ? { ...one, most: SLIM[Math.min(depth, 2)] } : one; };
const BLANK = { w: 150, h: 38 }; // 손으로 적을 빈칸. 길이로 답을 짐작하지 못하게 모두 같음
const LINE = 1.36;
const NOTE = 12;

/** 너비에 맞춰 줄 나누기. 낱말 사이에서, 낱말이 너무 길면 글자 사이에서 */
export function wrap(text, most, measure) {
  const lines = [];
  for (const line of text.split('\n')) {
    let now = '';
    for (const word of line.match(/\S+\s*|\s+/g) ?? ['']) {
      if (now && measure((now + word).trimEnd()) > most) { lines.push(now.trimEnd()); now = ''; }
      if (measure(word.trimEnd()) <= most) { now += word; continue; }
      for (const letter of word) { if (now && measure(now + letter) > most) { lines.push(now); now = ''; } now += letter; }
    }
    lines.push(now.trimEnd());
  }
  return lines;
}

export const EMPTY = '글을 적으세요';
const PIC = 180; // 사진의 긴 쪽
const picSize = ({ w, h }) => { const k = Math.min(1, PIC / Math.max(w, h)); return { w: Math.round(w * k), h: Math.round(h * k) }; };

/** 가지 하나의 크기 → { lines, notes, w, h } */
function sized(node, depth, measure, { isHidden, isSlim, isSheet }) {
  if (isHidden && isSheet) return { lines: [], notes: [], pic: null, ...BLANK, isHidden };
  const { size, bold, padX, padY, most } = styleOf(depth, isSlim);
  const mark = markText(node.mark);
  const lines = wrap(`${mark ? `${mark} ` : ''}${node.text || EMPTY}`, most, (text) => measure(text, size, bold));
  const pic = node.pic && !isHidden ? picSize(node.pic) : null;
  const notes = node.note ? wrap(node.note, Math.max(most, 190), (text) => measure(text, NOTE)) : [];
  const w = Math.max(depth ? 24 : 56, ...lines.map((text) => measure(text, size, bold)), ...notes.map((text) => measure(text, NOTE)), pic?.w ?? 0) + padX * 2;
  return { lines, notes, pic, w: Math.ceil(w), h: Math.ceil((pic ? pic.h + 6 : 0) + lines.length * size * LINE + notes.length * NOTE * LINE + (notes.length ? 3 : 0) + padY * 2), isHidden };
}

/** root → { boxes: [{ node, depth, side, x, y, w, h, lines, notes, hue, up }], links: [{ from, to }], box: { x, y, width, height } }.
    hidden: 가릴 가지 id 들. isSlim: 줄을 짧게. isSheet: 가린 것을 손으로 적을 칸으로 */
export function layout(root, { shape = 'both', measure, hidden = new Set(), isSlim = false, isSheet = false }) {
  const boxes = new Map();
  const seen = [];
  const build = (node, depth, hue, up) => {
    const mine = node.color ?? hue;
    const box = { node, depth, hue: mine, up, side: 1, ...sized(node, depth, measure, { isHidden: hidden.has(node.id), isSlim, isSheet }) };
    boxes.set(node.id, box);
    seen.push(box);
    box.kids = node.folded ? [] : node.kids.map((kid, i) => build(kid, depth + 1, depth ? mine : kid.hue ?? i % HUES.length, box));
    return box;
  };
  const top = build(root, 0, 0, null);
  const gapY = (depth) => [18, 10, 6][Math.min(depth, 2)];
  const gapX = (depth) => (depth ? 34 : 54) * (isSlim ? 0.55 : 1);
  const tall = (box) => { box.tall ??= Math.max(box.h, box.kids.reduce((n, kid) => n + tall(kid), 0) + gapY(box.depth) * Math.max(0, box.kids.length - 1)); return box.tall; };
  const STEP = 26; // 아래로 쌓을 때 한 단계의 들여쓰기
  const wide = (box) => { box.wide ??= box.kids.reduce((n, kid) => Math.max(n, STEP + wide(kid)), box.w); return box.wide; };
  const spread = (box, kids, side) => { // 옆으로 뻗기
    const all = kids.reduce((n, kid) => n + tall(kid), 0) + gapY(box.depth) * Math.max(0, kids.length - 1);
    let y = box.y + box.h / 2 - all / 2;
    for (const kid of kids) {
      kid.side = side;
      kid.x = side > 0 ? box.x + box.w + gapX(box.depth) : box.x - gapX(box.depth) - kid.w;
      kid.y = y + (tall(kid) - kid.h) / 2;
      spread(kid, kid.kids, side);
      y += tall(kid) + gapY(box.depth);
    }
  };
  Object.assign(top, { x: 0, y: 0 });
  if (shape === 'down') {
    const pile = (box) => { let y = box.y + box.h + 9; for (const kid of box.kids) { kid.x = box.x + STEP; kid.y = y; y = pile(kid); } return y; };
    let x = top.w / 2 - (top.kids.reduce((n, kid) => n + wide(kid), 0) + 26 * Math.max(0, top.kids.length - 1)) / 2;
    for (const kid of top.kids) { kid.x = x; kid.y = top.h + 44; pile(kid); x += wide(kid) + 26; } // 첫 가지만 옆으로, 그 아래는 세로로 쌓음 (옆으로만 늘리면 종이에서 글씨가 너무 작아짐)
  } else if (shape === 'list') {
    let y = 0;
    const down = (box) => { box.x = box.depth * 30; box.y = y; y += box.h + 8; box.kids.forEach(down); };
    down(top);
  } else {
    const isLeft = ({ node }) => shape === 'both' && node.side === -1;
    spread(top, top.kids.filter((kid) => !isLeft(kid)), 1);
    spread(top, top.kids.filter(isLeft), -1);
  }
  const [x, y] = [Math.min(...seen.map((one) => one.x)), Math.min(...seen.map((one) => one.y))];
  return { shape, boxes: seen, links: seen.filter(({ up }) => up).map((to) => ({ from: to.up, to })), box: { x, y, width: Math.max(...seen.map((one) => one.x + one.w)) - x, height: Math.max(...seen.map((one) => one.y + one.h)) - y } };
}

/** 밑줄로 그리는 가지는 밑줄에서, 상자는 가운데에서 선이 나감 */
const isFlat = (box, theme) => Boolean(theme.isLine) && box.depth > 1;
const edgeY = (box, theme) => (isFlat(box, theme) ? box.y + box.h : box.y + box.h / 2);
const curve = ([ax, ay], [bx, by]) => Array.from({ length: 21 }, (_, i) => {
  const t = i / 20;
  const [cx, cy, dx, dy] = [(ax + bx) / 2, ay, (ax + bx) / 2, by];
  const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  return [a * ax + b * cx + c * dx + d * bx, a * ay + b * cy + c * dy + d * by];
});
function linkOf({ from, to }, theme, shape) {
  const base = { op: 'line', color: theme.link(HUES[to.hue]), thick: to.depth === 1 ? 2.6 : 1.6 };
  if (shape === 'down' && !from.up) { const [ax, ay, bx, by] = [from.x + from.w / 2, from.y + from.h, to.x + to.w / 2, to.y]; return { ...base, points: [[ax, ay], [ax, (ay + by) / 2], [bx, (ay + by) / 2], [bx, by]] }; }
  if (shape === 'list' || shape === 'down') { const x = from.x + 13; const y = edgeY(to, theme); return { ...base, points: [[x, from.y + from.h], [x, y], [to.x, y]] }; }
  const out = to.side > 0;
  return { ...base, points: curve([out ? from.x + from.w : from.x, edgeY(from, theme)], [out ? to.x : to.x + to.w, edgeY(to, theme)]) };
}

/** 자리 → 그릴 것. 가지마다 id 를 붙여 화면에서 누를 수 있게. 종이에 그리는 것은 chat/js/paper.js. isPaper: 저장하는 것 (빈 가지의 안내 글을 뺌) */
export function opsOf({ boxes, links, shape }, { theme: name = 'line', measure, isPaper = false }) {
  const theme = THEMES[name];
  const ops = links.map((link) => linkOf(link, theme, shape));
  for (const box of boxes) {
    const { node: { id, text }, depth, x, y, w, h, lines, notes, hue, pic } = box;
    const top = y + (pic ? pic.h + 6 : 0);
    const { size, bold, padX, padY } = styleOf(depth);
    if (box.isHidden && w === BLANK.w && !lines.length) { ops.push({ op: 'rect', id, x, y, w, h, r: 4, fill: '#ffffff', stroke: '#4a5160' }); continue; }
    const { fill, stroke, color: ink } = [theme.root, theme.first, theme.rest][Math.min(depth, 2)](HUES[hue]);
    const color = depth > 1 && box.node.color !== undefined && name !== 'mono' ? HUES[hue] : ink; // 일부러 색을 고른 가지는 글씨도
    if (fill) ops.push({ op: 'rect', id, x, y, w, h, r: depth ? 6 : 10, fill, ...(stroke ? { stroke } : {}) });
    if (isFlat(box, theme)) ops.push({ op: 'line', id, points: [[x, y + h], [x + w, y + h]], color: theme.link(HUES[hue]), thick: 1.6 });
    if (box.isHidden) { ops.push({ op: 'rect', id, x: x + 5, y: y + 5, w: w - 10, h: h - 10, r: 4, fill: '#e3e6ec' }); continue; }
    if (pic) ops.push({ op: 'photo', id, pic: box.node.pic.id, x: depth ? x + padX : x + (w - pic.w) / 2, y: y + padY, ...pic });
    lines.forEach((words, i) => {
      if (!words || (isPaper && !text)) return;
      const width = measure(words, size, bold);
      ops.push({ op: 'text', id, text: words, x: depth ? x + padX : x + (w - width) / 2, y: top + padY + (i + 0.5) * size * LINE + size * 0.36, size, bold, color: text ? color : fill && color === '#ffffff' ? '#c9cdd6' : SOFT, width });
    });
    notes.forEach((words, i) => words && ops.push({ op: 'text', id, text: words, x: x + padX, y: top + padY + lines.length * size * LINE + 3 + (i + 0.5) * NOTE * LINE + NOTE * 0.36, size: NOTE, bold: false, color: color === '#ffffff' ? '#ffffff' : SOFT, width: measure(words, NOTE) }));
  }
  return ops;
}

const FRAME = 24;
/** 그릴 것 → 그것만 담은 종이 { page, ops } */
export function onPaper(plan, ops, frame = FRAME) {
  const [dx, dy] = [frame - plan.box.x, frame - plan.box.y];
  return { page: { width: Math.ceil(plan.box.width + frame * 2), height: Math.ceil(plan.box.height + frame * 2) }, ops: ops.map((op) => (op.points ? { ...op, points: op.points.map(([x, y]) => [x + dx, y + dy]) } : { ...op, x: op.x + dx, y: op.y + dy })) };
}
const MARGIN = 20;
const LARGEST = { 1: 1.6, 4: 2.4, 9: 3.2 }; // 몇 장까지 쓸지 → 가장 크게 늘리는 배
const HEAD = 46;
/** 나눠 줄 학습지: 맨 위에 이름 쓰는 줄을 더함 */
export function withNameLine({ page, ops }, measure) {
  const words = '학년      반      이름';
  const [size, line] = [14, 90];
  const width = measure(words, size);
  const wide = Math.max(page.width, width + line + 60);
  const x = wide - 24 - line - 8 - width;
  const push = (wide - page.width) / 2;
  return { page: { width: wide, height: page.height + HEAD }, ops: [
    { op: 'text', text: words, x, y: 34, size, bold: false, color: '#17191e', width }, { op: 'line', color: '#17191e', thick: 1, points: [[x + width + 8, 38], [wide - 24, 38]] },
    ...ops.map((op) => (op.points ? { ...op, points: op.points.map(([px, py]) => [px + push, py + HEAD]) } : { ...op, x: op.x + push, y: op.y + HEAD })),
  ] };
}
/** 종이를 most 장까지 써서 가장 크게 나오는 놓기 → { paper, cols, rows, k }. sides: 종이의 [짧은 쪽, 긴 쪽] */
export function bestSheets({ width, height }, [short, long], most) {
  const ways = [];
  for (const paper of [{ width: long, height: short }, { width: short, height: long }]) for (let cols = 1; cols <= most; cols += 1) for (let rows = 1; rows * cols <= most; rows += 1) {
    const room = (n) => (n > 1 ? n - 0.16 * (n - 1) : 1); // 나눌 때는 글을 피해 자를 여유를 둠
    ways.push({ paper, cols, rows, k: Math.min(LARGEST[most] ?? 3, ((paper.width - MARGIN * 2) * room(cols)) / width, ((paper.height - MARGIN * 2) * room(rows)) / height) });
  }
  const top = Math.max(...ways.map(({ k }) => k));
  return ways.filter(({ k }) => k > top * 0.97).sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0]; // 크기가 거의 같으면 종이를 덜 씀
}
/** 길이 all 을 most 짜리 n 토막으로. 글(spans: [처음, 끝])을 되도록 안 자르는 곳에서 → 자르는 곳들 [0, …, all] */
export function cuts(all, most, n, spans) {
  const out = [0];
  for (let i = 1; i < n; i += 1) {
    const last = Math.min(out.at(-1) + most, all);
    if (last >= all) break;
    const first = Math.max(out.at(-1) + 1, all - most * (n - i)); // 이보다 앞에서 자르면 뒤가 모자람
    let best = [Infinity, last];
    for (let at = last; at >= first; at -= 2) { const hit = spans.filter(([a, b]) => a < at && at < b).length; if (hit < best[0]) best = [hit, at]; if (!hit) break; }
    out.push(best[1]);
  }
  return [...out, all];
}
/** 종이에 놓기 → [{ ops, frame: 그림이 놓인 네모 }] 쪽마다. 여러 장이면 되도록 글을 피해 자르고, 자르는 선과 자리 번호를 넣음 */
export function toSheets({ page, ops }, { paper, cols, rows, k }) {
  const [w, h] = [paper.width - MARGIN * 2, paper.height - MARGIN * 2];
  const scaled = (dx, dy) => ops.map((op) => (op.points ? { ...op, thick: op.thick * k, points: op.points.map(([x, y]) => [x * k + dx, y * k + dy]) } : { ...op, x: op.x * k + dx, y: op.y * k + dy, ...(op.op === 'text' ? { size: op.size * k, width: op.width * k } : { w: op.w * k, h: op.h * k, r: (op.r ?? 0) * k }) }));
  if (cols * rows === 1) return [{ ops: scaled(MARGIN + (w - page.width * k) / 2, MARGIN + (h - page.height * k) / 2), frame: { x: 0, y: 0, w: paper.width, h: paper.height } }];
  const words = ops.filter(({ op }) => op === 'text');
  const xs = cuts(page.width * k, w, cols, words.map(({ x, width }) => [(x - 3) * k, (x + width + 3) * k]));
  const ys = cuts(page.height * k, h, rows, words.map(({ y, size }) => [(y - size) * k, (y + size * 0.3) * k]));
  const pages = [];
  for (let r = 0; r < ys.length - 1; r += 1) for (let c = 0; c < xs.length - 1; c += 1) {
    const frame = { x: MARGIN, y: MARGIN, w: xs[c + 1] - xs[c], h: ys[r + 1] - ys[r] };
    const [right, bottom] = [frame.x + frame.w, frame.y + frame.h];
    const inside = scaled(MARGIN - xs[c], MARGIN - ys[r]).filter((op) => {
      const [ax, ay] = op.points ? [op.points.map(([x]) => x), op.points.map(([, y]) => y)] : [[op.x, op.x + (op.w ?? op.width)], [op.y - (op.size ?? 0), op.y + (op.h ?? 4)]];
      return Math.max(...ax) > MARGIN && Math.min(...ax) < right && Math.max(...ay) > MARGIN && Math.min(...ay) < bottom;
    });
    if (!inside.length) continue; // 빈 종이는 안 냄
    const cover = [[0, 0, paper.width, MARGIN], [0, bottom, paper.width, paper.height - bottom], [0, 0, MARGIN, paper.height], [right, 0, paper.width - right, paper.height]].map(([x, y, bw, bh]) => ({ op: 'rect', fill: '#ffffff', x, y, w: bw, h: bh }));
    const cutLine = (points) => ({ op: 'line', color: '#7d838f', thick: 0.8, points });
    const marks = [
      ...(c < xs.length - 2 ? [cutLine([[right, 6], [right, paper.height - 6]])] : []), ...(r < ys.length - 2 ? [cutLine([[6, bottom], [paper.width - 6, bottom]])] : []),
      { op: 'text', text: `${r + 1}번째 줄 ${c + 1}번째 장`, x: MARGIN, y: 14, size: 10, bold: false, color: '#4a5160', width: 110 },
    ];
    pages.push({ ops: [...inside, ...cover, ...marks], frame });
  }
  return pages;
}

const esc = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = (value) => Math.round(value * 100) / 100;
/** 그릴 것 하나 → SVG 조각 */
export function svgOf(op, urlOf) {
  if (op.op === 'text') return `<text x="${n(op.x)}" y="${n(op.y)}" font-size="${n(op.size)}"${op.bold ? ' font-weight="700"' : ''} fill="${op.color}" xml:space="preserve">${esc(op.text)}</text>`;
  if (op.op === 'line') return `<polyline points="${op.points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="none" stroke="${op.color}" stroke-width="${n(op.thick)}" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (op.op === 'photo') return `<image x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" href="${esc(urlOf(op.pic) ?? '')}"/>`;
  return `<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" rx="${n(op.r ?? 0)}" fill="${op.fill}"${op.stroke ? ` stroke="${op.stroke}" stroke-width="1.4"` : ''}/>`;
}
