// 사진을 보여 주고 지울 곳을 칠하는 판. 한 손가락(마우스)은 칠하기, 두 손가락은 크게·옮기기
const MASK = 1600; // 칠한 곳을 담는 그림판의 긴 쪽
const SEEN = 1800; // 화면에 보일 때 쓰는 줄인 사진의 긴 쪽 (큰 사진을 늘 다 그리면 휴대폰이 버벅임)
const PAINT = '#ff2d2d';
const MOST = 8; // 가장 크게
const EDGE = 14; // 사진 둘레에 비워 두는 자리. 여기서부터 그어도 되게 그림판 안에 둠

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });

/** 비치는 데를 알리는 바둑무늬. 크게 봐도 칸 크기는 같음 */
function checks(ctx, scale) {
  const tile = canvasOf(20, 20);
  const pen = tile.getContext('2d');
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, 20, 20);
  pen.fillStyle = '#d9dce3'; pen.fillRect(0, 0, 10, 10); pen.fillRect(10, 10, 10, 10);
  const pattern = ctx.createPattern(tile, 'repeat');
  pattern.setTransform(new DOMMatrix().scale(1 / scale));
  return pattern;
}

/** view: 그림판. changed(): 칠한 것이 바뀜, moved(): 크기·자리가 바뀜 */
export function boardOn(view, { changed, moved, missed }) {
  let photo = null;
  let seen = null; // 줄인 사진
  let clear = false; // 비치는 데가 있는 그림
  let mask = null;
  let strokes = [];
  let live = null; // 지금 칠하는 것
  let tool = 'brush';
  let size = 40; // 붓 지름 (화면 픽셀)
  let zoom = 1;
  let [left, top] = [0, 0]; // 화면 왼쪽 위에 오는 사진 자리
  let over = null; // 지우기 전 모습을 볼 때 위에 덮는 조각들
  let hover = null;
  let sizing = 0; // 붓 크기를 바꾸는 동안 가운데에 굵기를 보여 줌
  let frame = 0;
  const fingers = new Map();
  let pinch = null;

  const room = () => ({ w: view.clientWidth || 1, h: view.clientHeight || 1 });
  const fitted = () => { const { w, h } = room(); return Math.min((w - EDGE * 2) / photo.width, (h - EDGE * 2) / photo.height, Math.max(1, 320 / Math.max(photo.width, photo.height))); };
  const scale = () => fitted() * zoom;
  const toPhoto = (e) => { const box = view.getBoundingClientRect(); const s = scale(); return [(e.clientX - box.left) / s + left, (e.clientY - box.top) / s + top]; };
  function clamp() {
    const { w, h } = room();
    const s = scale();
    const rim = EDGE / s;
    const hold = (at, all, seenPart) => (all + rim * 2 <= seenPart + 1e-6 ? (all - seenPart) / 2 : Math.min(Math.max(at, -rim), all - seenPart + rim));
    left = hold(left, photo.width, w / s);
    top = hold(top, photo.height, h / s);
  }

  function draw() {
    if (frame || !photo) return;
    frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }
  function paint() {
    const { w, h } = room();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (view.width !== Math.round(w * ratio) || view.height !== Math.round(h * ratio)) [view.width, view.height] = [Math.round(w * ratio), Math.round(h * ratio)];
    clamp();
    const ctx = view.getContext('2d');
    const s = scale() * ratio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.setTransform(s, 0, 0, s, -left * s, -top * s);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = clear ? checks(ctx, s) : '#fff';
    ctx.fillRect(0, 0, photo.width, photo.height);
    const from = s > seen.width / photo.width ? photo : seen;
    ctx.drawImage(from, 0, 0, photo.width, photo.height);
    if (over) { for (const { x, y, before } of over) ctx.drawImage(before, x, y); return; }
    ctx.globalAlpha = 0.5;
    ctx.drawImage(mask, 0, 0, photo.width, photo.height);
    ctx.globalAlpha = 1;
    if (live?.kind === 'loop') outline(ctx, live, s);
    const spot = sizing ? [left + w / 2 / scale(), top + h / 2 / scale()] : hover;
    if (spot && tool !== 'move' && tool !== 'loop') {
      ctx.lineWidth = (2 * ratio) / s;
      for (const [color, r] of [['#fff', size / 2], ['#111', size / 2 + 1.5]]) { ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(spot[0], spot[1], (r * ratio) / s, 0, 7); ctx.stroke(); }
    }
  }
  function outline(ctx, { points }, s) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    Object.assign(ctx, { lineWidth: 6 / s, strokeStyle: PAINT, lineJoin: 'round' });
    ctx.stroke();
    ctx.setLineDash([12 / s, 12 / s]);
    Object.assign(ctx, { lineWidth: 3 / s, strokeStyle: '#fff' });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /* ---------- 칠하기 ---------- */
  function lay(stroke) {
    const ctx = mask.getContext('2d', { willReadFrequently: true });
    const s = mask.width / photo.width;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.globalCompositeOperation = stroke.kind === 'rub' ? 'destination-out' : 'source-over';
    Object.assign(ctx, { fillStyle: PAINT, strokeStyle: PAINT, lineCap: 'round', lineJoin: 'round', lineWidth: stroke.r * 2 });
    const { points } = stroke;
    ctx.beginPath();
    if (points.length === 1) { ctx.arc(points[0][0], points[0][1], stroke.r, 0, 7); ctx.fill(); return; }
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (stroke.kind === 'loop') { ctx.closePath(); ctx.fill(); }
    ctx.stroke();
  }
  function again() {
    const ctx = mask.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, mask.width, mask.height);
    strokes.forEach(lay);
  }
  const areaOf = (points) => Math.abs(points.reduce((sum, [x, y], i) => { const [p, q] = points[(i + 1) % points.length]; return sum + x * q - p * y; }, 0)) / 2;

  function down(e) {
    if (!photo || over || (e.pointerType === 'mouse' && e.button > 1)) return;
    e.preventDefault();
    view.setPointerCapture?.(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { if (live && live.kind !== 'loop') { live = null; again(); } live = null; pinch = grip(); return; } // 두 번째 손가락이 닿으면 방금 칠한 것은 없던 일로
    if (fingers.size > 2) return;
    if (tool === 'move' || e.button === 1) { live = { kind: 'move' }; return; }
    live = { kind: tool, r: size / 2 / scale(), points: [toPhoto(e)] };
    if (tool !== 'loop') lay(live);
    draw();
  }
  function move(e) {
    if (!photo) return;
    hover = e.pointerType === 'mouse' ? toPhoto(e) : null;
    const was = fingers.get(e.pointerId);
    if (!was) { draw(); return; }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) { stretch(); return; }
    if (live?.kind === 'move') { const s = scale(); left -= (e.clientX - was[0]) / s; top -= (e.clientY - was[1]) / s; draw(); return; }
    if (!live) return;
    for (const one of e.getCoalescedEvents?.() ?? [e]) live.points.push(toPhoto(one));
    if (live.points.length < 2) live.points.push(toPhoto(e));
    if (live.kind !== 'loop') lay({ ...live, points: live.points.slice(-Math.max(2, (e.getCoalescedEvents?.().length ?? 1) + 1)) });
    draw();
  }
  function up(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) { if (fingers.size < 2) pinch = null; live = null; moved(zoom); return; }
    const made = live;
    live = null;
    if (!made || made.kind === 'move') return;
    if (e.type === 'pointercancel') { again(); draw(); return; }
    if (made.kind === 'loop' && areaOf(made.points) * scale() ** 2 < 150) { draw(); missed(); return; } // 누르기만 했거나 줄만 그음
    if (made.kind === 'loop') made.r = 3 / scale();
    strokes = [...strokes, made];
    again();
    draw();
    changed(made);
  }
  const grip = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
  function stretch() {
    if (fingers.size < 2) return;
    const next = grip();
    const s = scale();
    left -= (next.x - pinch.x) / s;
    top -= (next.y - pinch.y) / s;
    scaleBy(next.far / pinch.far, next.x, next.y);
    pinch = next;
  }
  function scaleBy(times, x, y) {
    const box = view.getBoundingClientRect();
    const before = scale();
    zoom = Math.min(MOST, Math.max(1, zoom * times));
    const after = scale();
    left += (x - box.left) * (1 / before - 1 / after);
    top += (y - box.top) * (1 / before - 1 / after);
    clamp();
    draw();
  }
  view.addEventListener('pointerdown', down);
  view.addEventListener('pointermove', move);
  for (const name of ['pointerup', 'pointercancel']) view.addEventListener(name, up);
  view.addEventListener('pointerleave', () => { hover = null; draw(); });
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  view.addEventListener('wheel', (e) => {
    if (!photo || !(e.ctrlKey || e.metaKey || zoom > 1)) return; // 크게 보지 않을 때는 화면이 그대로 내려가게
    e.preventDefault();
    scaleBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY);
    moved(zoom);
  }, { passive: false });
  new ResizeObserver(draw).observe(view);

  return {
    draw,
    open(canvas, seeThrough) {
      photo = canvas;
      clear = seeThrough;
      const part = Math.min(1, MASK / Math.max(photo.width, photo.height));
      mask = canvasOf(photo.width * part, photo.height * part);
      [strokes, live, over, zoom, left, top] = [[], null, null, 1, 0, 0];
      this.fresh();
    },
    /** 사진이 바뀌었으니 줄인 것도 다시 */
    fresh() {
      const part = Math.min(1, SEEN / Math.max(photo.width, photo.height));
      seen = part < 1 ? canvasOf(photo.width * part, photo.height * part) : photo;
      if (part < 1) { const ctx = seen.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(photo, 0, 0, seen.width, seen.height); }
      draw();
    },
    get mask() { return mask; },
    get strokes() { return strokes; },
    set strokes(list) { strokes = list; again(); draw(); },
    get zoom() { return zoom; },
    use(name) { tool = name; view.dataset.tool = name; draw(); },
    size(value) { size = value; clearTimeout(sizing); sizing = setTimeout(() => { sizing = 0; draw(); }, 900); draw(); },
    /** 지우기 전 모습 보기 */
    cover(list) { over = list; draw(); },
    /** 크게. 칠한 곳이나 지운 곳(at: 사진 자리)을 가운데로 */
    closer(times, at) {
      const box = view.getBoundingClientRect();
      scaleBy(times, box.left + box.width / 2, box.top + box.height / 2);
      if (at) { const { w, h } = room(); [left, top] = [at[0] - w / scale() / 2, at[1] - h / scale() / 2]; }
      draw();
      moved(zoom);
    },
    whole() { zoom = 1; draw(); moved(zoom); },
  };
}
