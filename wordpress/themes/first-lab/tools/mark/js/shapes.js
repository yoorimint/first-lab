// 사진 위에 얹는 것들: 자리 계산과 그리기 (단위는 사진의 픽셀)
export const COLORS = { red: '#e03131', yellow: '#ffd43b', blue: '#1c5fd4', green: '#2b8a3e', black: '#111318', white: '#ffffff' };
export const THICK = { thin: 0.6, normal: 1, thick: 1.7 };
const FONT = '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif';

/** 사진 크기에 맞춘 굵기의 기본 단위. 만들 때 s.unit 으로 넣어 두어, 사진을 잘라도 크기가 그대로 */
export const unitOf = ({ width, height }) => Math.max(1.5, Math.sqrt(width * height) / 260);
const inkOn = (color) => (['yellow', 'white'].includes(color) ? '#111318' : '#ffffff');

/** 모자이크 한 칸의 크기. 글자를 알아볼 수 없게, 작은 네모라도 칸을 크게 */
export const cellOf = ({ w, h }, base) => Math.max(4, Math.min(w, h) / 7, Math.max(base.width, Math.min(base.height, base.width * 2.2)) / 60);

export const normal = ({ x, y, w, h, ...more }) => ({ ...more, x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) });

/** 그림이 차지하는 네모. 글씨는 잰 너비(tw, th)를 갖고 있음 */
export function boxOf(s) {
  if (s.kind === 'pen') { const [xs, ys] = [s.points.map((p) => p[0]), s.points.map((p) => p[1])]; const [x, y] = [Math.min(...xs), Math.min(...ys)]; return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; }
  if (s.kind === 'number') { const r = radius(s); return { x: s.x - r, y: s.y - r, w: r * 2, h: r * 2 }; }
  if (s.kind === 'text') return { x: s.x, y: s.y, w: s.tw, h: s.th };
  return normal({ x: s.x, y: s.y, w: s.w, h: s.h });
}
const width = (s) => s.unit * 1.5 * (THICK[s.size] ?? 1);
export const radius = (s) => s.unit * 6 * (THICK[s.size] ?? 1);
export const letter = (s) => s.unit * 8.5 * (THICK[s.size] ?? 1);

const lineAway = (px, py, ax, ay, bx, by) => { const [dx, dy] = [bx - ax, by - ay]; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };
/** 누른 자리가 이 그림 위인지. slack 은 손가락 굵기 */
export function hits(s, x, y, slack) {
  if (s.kind === 'arrow') return lineAway(x, y, s.x, s.y, s.x + s.w, s.y + s.h) <= slack + width(s);
  if (s.kind === 'pen') return s.points.some((p, i) => i && lineAway(x, y, ...s.points[i - 1], ...p) <= slack + width(s));
  const b = boxOf(s);
  const inside = x >= b.x - slack && x <= b.x + b.w + slack && y >= b.y - slack && y <= b.y + b.h + slack;
  if (s.kind !== 'box') return inside;
  return inside && !(x > b.x + slack * 1.5 && x < b.x + b.w - slack * 1.5 && y > b.y + slack * 1.5 && y < b.y + b.h - slack * 1.5); // 네모는 테두리만
}

/** 크기를 바꾸는 손잡이 [이름, x, y] */
export function handles(s) {
  if (s.kind === 'arrow') return [['start', s.x, s.y], ['end', s.x + s.w, s.y + s.h]];
  if (!['hide', 'box', 'crop'].includes(s.kind)) return [];
  const { x, y, w, h } = normal(s);
  return [['nw', x, y], ['ne', x + w, y], ['sw', x, y + h], ['se', x + w, y + h]];
}
export function dragHandle(s, name, x, y) {
  if (name === 'start') return { ...s, x, y, w: s.x + s.w - x, h: s.y + s.h - y };
  if (name === 'end') return { ...s, w: x - s.x, h: y - s.y };
  const b = normal(s);
  const [right, bottom] = [b.x + b.w, b.y + b.h];
  const left = name.includes('w');
  const top = name.includes('n');
  return normal({ ...b, x: left ? x : b.x, y: top ? y : b.y, w: left ? right - x : x - b.x, h: top ? bottom - y : y - b.y });
}
export const moved = (s, dx, dy) => (s.kind === 'pen' ? { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy]) } : { ...s, x: s.x + dx, y: s.y + dy });

/** 글씨 크기 재기 → tw, th 를 채움 */
export function measured(s, ctx) {
  const size = letter(s);
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const lines = s.text.split('\n');
  const tw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 0.7;
  ctx.restore();
  return { ...s, tw, th: lines.length * size * 1.3 + size * 0.4 };
}

let small; // 모자이크용 작은 그림판
function hide(ctx, s, base) {
  const b = normal(s);
  const x = Math.max(0, Math.floor(b.x));
  const y = Math.max(0, Math.floor(b.y));
  const w = Math.min(base.width, Math.ceil(b.x + b.w)) - x;
  const h = Math.min(base.height, Math.ceil(b.y + b.h)) - y;
  if (w < 1 || h < 1) return;
  if (s.look === 'solid') { ctx.fillStyle = COLORS[s.color]; ctx.fillRect(x, y, w, h); return; }
  if (s.look === 'smile') { smile(ctx, x + w / 2, y + h / 2, w * 0.56, h * 0.56); return; }
  const cell = cellOf({ w, h }, base);
  small ??= document.createElement('canvas');
  small.width = Math.max(1, Math.round(w / cell));
  small.height = Math.max(1, Math.round(h / cell));
  const tiny = small.getContext('2d');
  tiny.imageSmoothingEnabled = true;
  tiny.imageSmoothingQuality = 'high';
  tiny.drawImage(base, x, y, w, h, 0, 0, small.width, small.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
  ctx.restore();
}

/** 웃는 얼굴. 네모보다 조금 크게 그려 얼굴 가장자리까지 덮음 */
function smile(ctx, cx, cy, wide, high) {
  const r = Math.min(wide, high);
  ctx.fillStyle = '#ffd43b';
  ctx.beginPath(); ctx.ellipse(cx, cy, wide, high, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = '#111318';
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + side * r * 0.34, cy - r * 0.2, r * 0.09, r * 0.14, 0, 0, 7); ctx.fill(); }
  ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy + r * 0.08, r * 0.48, 0.35, Math.PI - 0.35); ctx.stroke();
}

/** 밝은 사진에서도 어두운 사진에서도 보이게 테두리를 한 겹 두름 */
function twice(ctx, s, draw) {
  const { unit } = s;
  const w = width(s);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color === 'white' || s.color === 'yellow' ? 'rgb(0 0 0/.55)' : 'rgb(255 255 255/.85)';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = w + unit * 1.1; draw(true);
  ctx.strokeStyle = ctx.fillStyle = COLORS[s.color];
  ctx.lineWidth = w; draw(false);
}

export function drawShape(ctx, s, base) {
  const { unit } = s;
  if (s.kind === 'hide') { hide(ctx, s, base); return; }
  if (s.kind === 'box') { const b = normal(s); twice(ctx, s, () => ctx.strokeRect(b.x, b.y, b.w, b.h)); return; }
  if (s.kind === 'pen') {
    twice(ctx, s, () => { ctx.beginPath(); s.points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); if (s.points.length === 1) ctx.lineTo(s.points[0][0] + 0.1, s.points[0][1]); ctx.stroke(); });
    return;
  }
  if (s.kind === 'arrow') {
    const [x, y] = [s.x + s.w, s.y + s.h];
    const long = Math.hypot(s.w, s.h) || 1;
    const head = Math.min(long * 0.6, width(s) * 4.2);
    const [dx, dy] = [s.w / long, s.h / long];
    twice(ctx, s, (edge) => {
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(x - dx * head * 0.7, y - dy * head * 0.7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dx * head - dy * head * 0.55, y - dy * head + dx * head * 0.55); ctx.lineTo(x - dx * head + dy * head * 0.55, y - dy * head - dx * head * 0.55); ctx.closePath();
      ctx.lineWidth = edge ? unit * 1.1 : 0.1; ctx.stroke(); ctx.fill();
    });
    return;
  }
  if (s.kind === 'number') {
    const r = radius(s);
    ctx.fillStyle = inkOn(s.color); ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill();
    ctx.fillStyle = COLORS[s.color]; ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.88, 0, 7); ctx.fill();
    ctx.fillStyle = inkOn(s.color); ctx.font = `700 ${r * (s.n > 9 ? 1 : 1.25)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(s.n), s.x, s.y + r * 0.06);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    return;
  }
  const size = letter(s);
  ctx.font = `700 ${size}px ${FONT}`;
  if (s.back) { ctx.fillStyle = COLORS[s.color]; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(s.x, s.y, s.tw, s.th, size * 0.2); else ctx.rect(s.x, s.y, s.tw, s.th); ctx.fill(); }
  s.text.split('\n').forEach((line, i) => {
    const [x, y] = [s.x + size * 0.35, s.y + size * (1.15 + i * 1.3)];
    if (s.back) { ctx.fillStyle = inkOn(s.color); ctx.fillText(line, x, y); return; }
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.2; ctx.strokeStyle = inkOn(s.color); ctx.strokeText(line, x, y);
    ctx.fillStyle = COLORS[s.color]; ctx.fillText(line, x, y);
  });
}

/** 가리는 것 먼저, 표시는 그 위에 */
/** off: 찾아서 가렸다가 눌러서 푼 곳. 다시 누르면 가려지게 자리는 남겨 둠 */
export const shown = (shapes) => shapes.filter((s) => !s.off);
export const inOrder = (shapes) => [...shapes.filter((s) => s.kind === 'hide'), ...shapes.filter((s) => s.kind !== 'hide')];

/** 사진과 얹은 것을 합친 그림 */
export function flatten({ base, shapes }) {
  const out = Object.assign(document.createElement('canvas'), { width: base.width, height: base.height });
  const ctx = out.getContext('2d');
  ctx.drawImage(base, 0, 0);
  for (const s of inOrder(shown(shapes))) drawShape(ctx, s, base);
  return out;
}

/** 오른쪽으로 90도 돌린 자리. high = 돌리기 전 사진 높이 */
export function turned(s, high) {
  const spot = (x, y) => [high - y, x];
  if (s.kind === 'pen') return { ...s, points: s.points.map((p) => spot(...p)) };
  const [x, y] = spot(s.x, s.y);
  if (s.kind === 'arrow') return { ...s, x, y, w: -s.h, h: s.w };
  if (s.kind === 'number') return { ...s, x, y };
  if (s.kind === 'text') { const [cx, cy] = spot(s.x + s.tw / 2, s.y + s.th / 2); return { ...s, x: cx - s.tw / 2, y: cy - s.th / 2 }; } // 글씨는 바로 읽히게 가운데만 옮김
  const b = normal(s);
  return { ...s, x: high - b.y - b.h, y: b.x, w: b.h, h: b.w };
}
