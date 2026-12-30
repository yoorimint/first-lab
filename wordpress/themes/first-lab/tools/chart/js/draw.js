// ops → 캔버스·SVG. 글꼴은 이 기기 것
const FAMILY = '"Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif';
const fontOf = (size, bold) => `${bold ? 700 : 400} ${size}px ${FAMILY}`;

let pen;
const known = new Map();
export function measure(text, size, bold = false) {
  const id = (bold ? 'b' : 'n') + text;
  let w = known.get(id);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d');
    pen.font = fontOf(100, bold);
    w = pen.measureText(text).width / 100;
    if (known.size > 20000) known.clear();
    known.set(id, w);
  }
  return w * size;
}

const path = (points) => { const p = new Path2D(); points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); return p; };
function ring({ cx, cy, r0, r1, from, to }) {
  const p = new Path2D();
  const whole = to - from > Math.PI * 2 - 1e-6;
  p.arc(cx, cy, r1, from, to);
  if (r0) { if (whole) p.moveTo(cx + r0 * Math.cos(to), cy + r0 * Math.sin(to)); p.arc(cx, cy, r0, to, from, true); } else if (!whole) p.lineTo(cx, cy);
  p.closePath();
  return p;
}
const PAINT = {
  rect: (c, o) => { c.fillStyle = o.fill; if (o.r?.some(Boolean)) { c.beginPath(); rounded(c, o); c.fill(); } else c.fillRect(o.x, o.y, o.w, o.h); },
  line: (c, o) => { Object.assign(c, { strokeStyle: o.color, lineWidth: o.thick, lineJoin: 'round', lineCap: 'round' }); c.stroke(path(o.points)); },
  area: (c, o) => { c.fillStyle = o.fill; c.fill(path(o.points)); },
  dot: (c, o) => { c.beginPath(); c.arc(o.x, o.y, o.r + o.wide, 0, 7); c.fillStyle = o.ring; c.fill(); c.beginPath(); c.arc(o.x, o.y, o.r, 0, 7); c.fillStyle = o.fill; c.fill(); },
  slice: (c, o) => { const p = ring(o); c.fillStyle = o.fill; c.fill(p); if (o.gap) { c.strokeStyle = o.line; c.lineWidth = o.gap; c.lineJoin = 'round'; c.stroke(p); } },
  text: (c, o) => { c.font = fontOf(o.size, o.bold); c.fillStyle = o.color; c.textAlign = o.align; if (o.turn) { c.save(); c.translate(o.x, o.y); c.rotate((o.turn * Math.PI) / 180); c.fillText(o.text, 0, 0); c.restore(); } else c.fillText(o.text, o.x, o.y); },
};
function rounded(c, { x, y, w, h, r: [a, b, d, e] }) { // 귀마다 둥근 정도가 다름 (roundRect 가 없는 휴대폰도 있어 직접)
  c.moveTo(x + a, y); c.lineTo(x + w - b, y); c.arcTo(x + w, y, x + w, y + b, b); c.lineTo(x + w, y + h - d); c.arcTo(x + w, y + h, x + w - d, y + h, d);
  c.lineTo(x + e, y + h); c.arcTo(x, y + h, x, y + h - e, e); c.lineTo(x, y + a); c.arcTo(x, y, x + a, y, a); c.closePath();
}
/** clear: 바탕을 비움(투명) */
export function paint(ctx, { W, H, ops }, width, height, clear = false) {
  ctx.setTransform(width / W, 0, 0, height / H, 0, 0);
  ctx.textBaseline = 'alphabetic';
  if (clear) ctx.clearRect(0, 0, W, H);
  for (const o of ops) {
    if (o.back && clear) continue;
    ctx.globalAlpha = o.alpha ?? 1;
    PAINT[o.op](ctx, clear && o.op === 'slice' ? { ...o, gap: 0 } : o);
  }
  ctx.globalAlpha = 1;
}

/** 그 자리에 있는 막대·조각·점. (x, y) 는 그림 좌표 */
export function hitAt({ ops }, x, y, slack) {
  let near = null;
  for (const o of ops) {
    if (!o.hit) continue;
    let far = Infinity;
    if (o.op === 'rect') far = Math.max(o.x - x, x - o.x - o.w, o.y - y, y - o.y - o.h, 0);
    if (o.op === 'dot') far = Math.max(0, Math.hypot(o.x - x, o.y - y) - o.r) - 0.01;
    if (o.op === 'slice') { const d = Math.hypot(x - o.cx, y - o.cy); const a = Math.atan2(y - o.cy, x - o.cx); const inside = [a, a + Math.PI * 2].some((n) => n >= o.from && n < o.to); far = inside ? Math.max(o.r0 - d, d - o.r1, 0) : Infinity; }
    if (o.op === 'line') far = Math.min(...o.points.slice(1).map((b, i) => { const a = o.points[i]; const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); }));
    if (far <= slack && (!near || far < near.far)) near = { far, hit: o.hit };
  }
  return near?.hit ?? null;
}

// ── SVG
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v) => Number(v.toFixed(2));
const dots = (points) => points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
const MARK = {
  rect: ({ x, y, w, h, fill, r }) => (r?.some(Boolean) ? `<path fill="${fill}" d="M${n(x + r[0])} ${n(y)}H${n(x + w - r[1])}a${n(r[1])} ${n(r[1])} 0 0 1 ${n(r[1])} ${n(r[1])}V${n(y + h - r[2])}a${n(r[2])} ${n(r[2])} 0 0 1 ${n(-r[2])} ${n(r[2])}H${n(x + r[3])}a${n(r[3])} ${n(r[3])} 0 0 1 ${n(-r[3])} ${n(-r[3])}V${n(y + r[0])}a${n(r[0])} ${n(r[0])} 0 0 1 ${n(r[0])} ${n(-r[0])}z"/>` : `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"/>`),
  line: (o) => `<polyline points="${dots(o.points)}" fill="none" stroke="${o.color}" stroke-width="${n(o.thick)}" stroke-linejoin="round" stroke-linecap="round"/>`,
  area: (o) => `<polygon points="${dots(o.points)}" fill="${o.fill}"/>`,
  dot: (o) => `<circle cx="${n(o.x)}" cy="${n(o.y)}" r="${n(o.r + o.wide / 2)}" fill="${o.fill}" stroke="${o.ring}" stroke-width="${n(o.wide)}"/>`,
  slice(o) {
    const { cx, cy, r0, r1, from, fill, gap, line } = o;
    const to = Math.min(o.to, from + Math.PI * 2 - 1e-4);
    const at = (r, a) => `${n(cx + r * Math.cos(a))} ${n(cy + r * Math.sin(a))}`;
    const big = to - from > Math.PI ? 1 : 0;
    return `<path fill="${fill}"${gap ? ` stroke="${line}" stroke-width="${n(gap)}" stroke-linejoin="round"` : ''} d="M${at(r1, from)}A${n(r1)} ${n(r1)} 0 ${big} 1 ${at(r1, to)}${r0 ? `L${at(r0, to)}A${n(r0)} ${n(r0)} 0 ${big} 0 ${at(r0, from)}` : `L${n(cx)} ${n(cy)}`}z"/>`;
  },
  text: (o) => `<text x="${n(o.x)}" y="${n(o.y)}" font-size="${n(o.size)}"${o.bold ? ' font-weight="700"' : ''} fill="${o.color}"${o.align === 'left' ? '' : ` text-anchor="${o.align === 'center' ? 'middle' : 'end'}"`}${o.turn ? ` transform="rotate(${o.turn} ${n(o.x)} ${n(o.y)})"` : ''}>${esc(o.text)}</text>`,
};
export function toSvg({ W, H, ops }, clear = false) {
  const body = ops.filter((o) => !(clear && o.back)).map((o) => { const mark = MARK[o.op](clear && o.op === 'slice' ? { ...o, gap: 0 } : o); return o.alpha === undefined ? mark : `<g opacity="${n(o.alpha)}">${mark}</g>`; }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Pretendard,'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif">\n${body}\n</svg>\n`;
}
