// 나무 → 자리. 글을 재고 줄을 나눠 가지마다 네모와 잇는 선을 정함. 화면 없음 (검사: tests/test_mind_tool.mjs)
import { HUES, markText, SOFT, THEMES } from './look.js';

export const SHAPES = { both: '양쪽으로', right: '오른쪽으로', down: '아래로 (조직도)', list: '목록처럼' };
const STYLES = [{ size: 22, bold: true, padX: 20, padY: 13, most: 300 }, { size: 17, bold: true, padX: 14, padY: 8, most: 260 }, { size: 15, bold: false, padX: 8, padY: 5, most: 280 }];
const styleOf = (depth) => STYLES[Math.min(depth, 2)];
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

const PIC = 180; // 사진의 긴 쪽
const picSize = ({ w, h }) => { const k = Math.min(1, PIC / Math.max(w, h)); return { w: Math.round(w * k), h: Math.round(h * k) }; };

/** 가지 하나의 크기 → { lines, notes, w, h } */
function sized(node, depth, measure, isHidden) {
  const { size, bold, padX, padY, most } = styleOf(depth);
  const mark = markText(node.mark);
  const lines = wrap(`${mark ? `${mark} ` : ''}${node.text || '글을 적으세요'}`, most, (text) => measure(text, size, bold));
  const pic = node.pic && !isHidden ? picSize(node.pic) : null;
  const notes = node.note ? wrap(node.note, most, (text) => measure(text, NOTE)) : [];
  const w = Math.max(depth ? 24 : 56, ...lines.map((text) => measure(text, size, bold)), ...notes.map((text) => measure(text, NOTE)), pic?.w ?? 0) + padX * 2;
  return { lines, notes, pic, w: Math.ceil(w), h: Math.ceil((pic ? pic.h + 6 : 0) + lines.length * size * LINE + notes.length * NOTE * LINE + (notes.length ? 3 : 0) + padY * 2), isHidden };
}

/** root → { boxes: [{ node, depth, side, x, y, w, h, lines, notes, hue, up }], links: [{ from, to }], box: { x, y, width, height } }. hidden: 가릴 가지 id 들 */
export function layout(root, { shape = 'both', measure, hidden = new Set() }) {
  const boxes = new Map();
  const seen = [];
  const build = (node, depth, hue, up) => {
    const mine = node.color ?? hue;
    const box = { node, depth, hue: mine, up, side: 1, ...sized(node, depth, measure, hidden.has(node.id)) };
    boxes.set(node.id, box);
    seen.push(box);
    box.kids = node.folded ? [] : node.kids.map((kid, i) => build(kid, depth + 1, depth ? mine : i % HUES.length, box));
    return box;
  };
  const top = build(root, 0, 0, null);
  const gapY = (depth) => [18, 10, 6][Math.min(depth, 2)];
  const gapX = (depth) => (depth ? 34 : 54);
  const tall = (box) => { box.tall ??= Math.max(box.h, box.kids.reduce((n, kid) => n + tall(kid), 0) + gapY(box.depth) * Math.max(0, box.kids.length - 1)); return box.tall; };
  const wide = (box) => { box.wide ??= Math.max(box.w, box.kids.reduce((n, kid) => n + wide(kid), 0) + 16 * Math.max(0, box.kids.length - 1)); return box.wide; };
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
    const drop = (box) => {
      let x = box.x + box.w / 2 - (box.kids.reduce((n, kid) => n + wide(kid), 0) + 16 * Math.max(0, box.kids.length - 1)) / 2;
      for (const kid of box.kids) { kid.x = x + (wide(kid) - kid.w) / 2; kid.y = box.y + box.h + 38; drop(kid); x += wide(kid) + 16; }
    };
    drop(top);
  } else if (shape === 'list') {
    let y = 0;
    const down = (box) => { box.x = box.depth * 30; box.y = y; y += box.h + 8; box.kids.forEach(down); };
    down(top);
  } else {
    let cut = top.kids.length;
    if (shape === 'both' && top.kids.length > 1) { // 양쪽 높이가 비슷하게. 앞의 것이 오른쪽
      const all = top.kids.reduce((n, kid) => n + tall(kid), 0);
      let [sum, best] = [0, Infinity];
      top.kids.forEach((kid, i) => { sum += tall(kid); const gap = Math.abs(all - 2 * sum); if (gap < best && i < top.kids.length - 1) { best = gap; cut = i + 1; } });
    }
    spread(top, top.kids.slice(0, cut), 1);
    spread(top, top.kids.slice(cut), -1);
  }
  const [x, y] = [Math.min(...seen.map((one) => one.x)), Math.min(...seen.map((one) => one.y))];
  return { shape, boxes: seen, links: seen.filter(({ up }) => up).map((to) => ({ from: to.up, to })), box: { x, y, width: Math.max(...seen.map((one) => one.x + one.w)) - x, height: Math.max(...seen.map((one) => one.y + one.h)) - y } };
}

/** 밑줄로 그리는 가지는 밑줄에서, 상자는 가운데에서 선이 나감 */
const isFlat = (box, theme) => Boolean(theme.isLine) && box.depth > 1;
const edgeY = (box, theme) => (isFlat(box, theme) ? box.y + box.h : box.y + box.h / 2);
const curve = ([ax, ay], [bx, by], isDown) => Array.from({ length: 21 }, (_, i) => {
  const t = i / 20;
  const [cx, cy, dx, dy] = isDown ? [ax, (ay + by) / 2, bx, (ay + by) / 2] : [(ax + bx) / 2, ay, (ax + bx) / 2, by];
  const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  return [a * ax + b * cx + c * dx + d * bx, a * ay + b * cy + c * dy + d * by];
});
function linkOf({ from, to }, theme, shape) {
  const base = { op: 'line', color: theme.link(HUES[to.hue]), thick: to.depth === 1 ? 2.6 : 1.6 };
  if (shape === 'down') return { ...base, points: curve([from.x + from.w / 2, from.y + from.h], [to.x + to.w / 2, to.y], true) };
  if (shape === 'list') { const x = from.x + 13; const y = edgeY(to, theme); return { ...base, points: [[x, from.y + from.h], [x, y], [to.x, y]] }; }
  const out = to.side > 0;
  return { ...base, points: curve([out ? from.x + from.w : from.x, edgeY(from, theme)], [out ? to.x : to.x + to.w, edgeY(to, theme)]) };
}

/** 자리 → 그릴 것. 가지마다 id 를 붙여 화면에서 누를 수 있게. 종이에 그리는 것은 chat/js/paper.js */
export function opsOf({ boxes, links, shape }, { theme: name = 'line', measure }) {
  const theme = THEMES[name];
  const ops = links.map((link) => linkOf(link, theme, shape));
  for (const box of boxes) {
    const { node: { id, text }, depth, x, y, w, h, lines, notes, hue, pic } = box;
    const top = y + (pic ? pic.h + 6 : 0);
    const { size, bold, padX, padY } = styleOf(depth);
    const { fill, stroke, color } = [theme.root, theme.first, theme.rest][Math.min(depth, 2)](HUES[hue]);
    if (fill) ops.push({ op: 'rect', id, x, y, w, h, r: depth ? 6 : 10, fill, ...(stroke ? { stroke } : {}) });
    if (isFlat(box, theme)) ops.push({ op: 'line', id, points: [[x, y + h], [x + w, y + h]], color: theme.link(HUES[hue]), thick: 1.6 });
    if (box.isHidden) { ops.push({ op: 'rect', id, x: x + 5, y: y + 5, w: w - 10, h: h - 10, r: 4, fill: '#e3e6ec' }); continue; }
    if (pic) ops.push({ op: 'photo', id, pic: box.node.pic.id, x: depth ? x + padX : x + (w - pic.w) / 2, y: y + padY, ...pic });
    lines.forEach((words, i) => {
      if (!words) return;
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
/** 종이를 most 장까지 써서 가장 크게 나오는 놓기 → { paper, cols, rows }. sides: 종이의 [짧은 쪽, 긴 쪽] */
export function bestSheets({ width, height }, [short, long], most, margin = 20) {
  const ways = [];
  for (const paper of [{ width: long, height: short }, { width: short, height: long }]) for (let cols = 1; cols <= most; cols += 1) for (let rows = 1; rows * cols <= most; rows += 1) ways.push({ paper, cols, rows, k: Math.min(((paper.width - margin * 2) * cols) / width, ((paper.height - margin * 2) * rows) / height) });
  const top = Math.max(...ways.map(({ k }) => k));
  return ways.filter(({ k }) => k > top * 0.97).sort((a, b) => a.cols * a.rows - b.cols * b.rows)[0]; // 크기가 거의 같으면 종이를 덜 씀
}
/** 종이 크기에 맞춰 늘이거나 줄임. tiles: 가로 몇 장 × 세로 몇 장에 나눠 그림 (붙이면 하나) → 쪽마다 ops */
export function fitTo({ page, ops }, paper, { cols = 1, rows = 1, margin = 20, most = 1.6 } = {}) {
  const [w, h] = [paper.width - margin * 2, paper.height - margin * 2];
  const k = Math.min(most * Math.max(cols, rows), (w * cols) / page.width, (h * rows) / page.height);
  const [ox, oy] = [(w * cols - page.width * k) / 2, (h * rows - page.height * k) / 2];
  const scaled = (dx, dy) => ops.map((op) => (op.points ? { ...op, thick: op.thick * k, points: op.points.map(([x, y]) => [x * k + dx, y * k + dy]) } : { ...op, x: op.x * k + dx, y: op.y * k + dy, ...(op.op === 'text' ? { size: op.size * k, width: op.width * k } : { w: op.w * k, h: op.h * k, r: (op.r ?? 0) * k }) }));
  const cover = [{ x: 0, y: 0, w: paper.width, h: margin }, { x: 0, y: paper.height - margin, w: paper.width, h: margin }, { x: 0, y: 0, w: margin, h: paper.height }, { x: paper.width - margin, y: 0, w: margin, h: paper.height }].map((one) => ({ op: 'rect', fill: '#ffffff', ...one }));
  const pages = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
    const all = scaled(margin + ox - c * w, margin + oy - r * h);
    const inside = all.filter((op) => { const xs = op.points ? op.points.map(([x]) => x) : [op.x, op.x + (op.w ?? op.width)]; const ys = op.points ? op.points.map(([, y]) => y) : [op.y - (op.size ?? 0), op.y + (op.h ?? 4)]; return Math.max(...xs) > margin && Math.min(...xs) < paper.width - margin && Math.max(...ys) > margin && Math.min(...ys) < paper.height - margin; });
    if (inside.length || cols * rows === 1) pages.push(cols * rows > 1 ? [...inside, ...cover] : inside);
  }
  return { pages, scale: k };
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
