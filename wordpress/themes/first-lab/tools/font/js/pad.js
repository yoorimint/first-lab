// 한 글자를 쓰는 칸. 좌표는 1000×1000 칸으로 돌려줌
import { isSyllable, modelOf } from './hangul.js';
import { BASE } from './marks.js';

const PEN = 26; // 화면에 보이는 획 굵기의 절반
const LATIN = '700px "IBM Plex Sans KR", "Noto Sans KR", sans-serif';

/** 획을 그림 (칸 크기 size) */
export function drawStrokes(ctx, strokes, size, { color = '#16181d', pen = PEN } = {}) {
  const k = size / 1000;
  Object.assign(ctx, { strokeStyle: color, fillStyle: color, lineWidth: pen * 2 * k, lineCap: 'round', lineJoin: 'round' });
  for (const s of strokes) {
    ctx.beginPath();
    ctx.moveTo(s[0][0] * k, s[0][1] * k);
    if (s.length === 1) ctx.lineTo(s[0][0] * k + 0.1, s[0][1] * k);
    for (let i = 1; i < s.length; i += 1) {
      const [a, b] = [s[i - 1], s[i]];
      ctx.quadraticCurveTo(a[0] * k, a[1] * k, ((a[0] + b[0]) / 2) * k, ((a[1] + b[1]) / 2) * k);
    }
    ctx.lineTo(s[s.length - 1][0] * k, s[s.length - 1][1] * k);
    ctx.stroke();
  }
}

/** 흐린 본보기 글자와 가운데 줄 */
function drawGuide(ctx, text, size) {
  ctx.strokeStyle = '#e3e7f0';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  if (isSyllable(text)) { ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size); ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2); } else { ctx.moveTo(0, (BASE / 1000) * size); ctx.lineTo(size, (BASE / 1000) * size); }
  ctx.stroke();
  ctx.setLineDash([]);
  if (isSyllable(text)) { drawStrokes(ctx, modelOf(text), size, { color: '#d9dfec', pen: 15 }); return; }
  ctx.save();
  ctx.scale(size / 1000, size / 1000);
  Object.assign(ctx, { font: LATIN, fillStyle: '#d9dfec', textAlign: 'center' });
  ctx.fillText(text, 500, BASE);
  ctx.restore();
}

export function setupPad(canvas, onChange) {
  const ctx = canvas.getContext('2d');
  let text = '';
  let strokes = [];
  let live = null; // 지금 긋는 획과 그 손가락
  let penSeen = false; // 펜을 쓰면 손바닥이 닿는 것은 무시

  const draw = () => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (text) drawGuide(ctx, text, canvas.width);
    drawStrokes(ctx, live ? [...strokes, live.points] : strokes, canvas.width);
  };
  const place = (e) => {
    const box = canvas.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * 1000, ((e.clientY - box.top) / box.height) * 1000].map((v) => Math.round(Math.max(0, Math.min(1000, v))));
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (live || e.button > 0 || (penSeen && e.pointerType === 'touch')) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    live = { id: e.pointerId, points: [place(e)] };
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (live?.id !== e.pointerId) return;
    const list = e.getCoalescedEvents?.() ?? [];
    for (const one of list.length ? list : [e]) {
      const p = place(one);
      const last = live.points[live.points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 5) live.points.push(p);
    }
    draw();
  });
  const end = (e) => {
    if (live?.id !== e.pointerId) return;
    strokes.push(live.points);
    live = null;
    draw();
    onChange();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return {
    open(next, old = []) { [text, strokes, live] = [next, [...old], null]; draw(); onChange(); },
    undo() { strokes.pop(); draw(); onChange(); },
    clear() { strokes = []; draw(); onChange(); },
    get strokes() { return [...strokes]; },
  };
}
