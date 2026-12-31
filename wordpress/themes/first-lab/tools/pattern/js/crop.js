// 사진에서 쓸 부분 고르기: 네모의 모서리를 끌면 크기, 안쪽을 끌면 자리
const REACH = 34; // 손가락이 모서리를 잡는 거리(px)
const LEAST = 0.05;

/** 끌고 난 네모 { x, y, w, h } (사진의 크기를 1로). grab: 'move' 또는 모서리 'nw'·'ne'·'sw'·'se' */
export function dragged({ x, y, w, h }, grab, dx, dy) {
  const hold = (v, low, high) => Math.min(Math.max(v, low), high);
  if (grab === 'move') return { x: hold(x + dx, 0, 1 - w), y: hold(y + dy, 0, 1 - h), w, h };
  let [left, right, top, bottom] = [x, x + w, y, y + h];
  if (grab.includes('w')) left = hold(left + dx, 0, right - LEAST); else right = hold(right + dx, left + LEAST, 1);
  if (grab.includes('n')) top = hold(top + dy, 0, bottom - LEAST); else bottom = hold(bottom + dy, top + LEAST, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function cropOn(view) {
  let photo = null;
  let last = null; // 같은 사진을 다시 자를 때는 하던 네모에서
  let box = { x: 0, y: 0, w: 1, h: 1 };
  let live = null;
  const spot = () => { // 화면에서 사진이 놓인 자리
    const [w, h] = [view.clientWidth || 1, view.clientHeight || 1];
    const s = Math.min((w - 28) / photo.width, (h - 28) / photo.height);
    return { x: (w - photo.width * s) / 2, y: (h - photo.height * s) / 2, w: photo.width * s, h: photo.height * s };
  };
  function draw() {
    if (!photo) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    [view.width, view.height] = [Math.round(view.clientWidth * ratio), Math.round(view.clientHeight * ratio)];
    const ctx = view.getContext('2d');
    ctx.scale(ratio, ratio);
    const s = spot();
    ctx.fillStyle = '#fff';
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(photo, s.x, s.y, s.w, s.h);
    const [x, y, w, h] = [s.x + box.x * s.w, s.y + box.y * s.h, box.w * s.w, box.h * s.h];
    ctx.fillStyle = 'rgb(20 24 33/.6)';
    ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.rect(x, y, w, h); ctx.fill('evenodd');
    Object.assign(ctx, { strokeStyle: '#fff', lineWidth: 2 });
    ctx.strokeRect(x, y, w, h);
    for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.arc(cx, cy, 9, 0, 7); ctx.fillStyle = '#1746b8'; ctx.fill(); ctx.stroke(); }
  }
  const at = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.addEventListener('pointerdown', (e) => {
    if (!photo) return;
    e.preventDefault();
    const [px, py] = at(e);
    const s = spot();
    const corners = { nw: [0, 0], ne: [1, 0], sw: [0, 1], se: [1, 1] };
    const far = Object.entries(corners).map(([name, [a, b]]) => [name, Math.hypot(px - (s.x + (box.x + a * box.w) * s.w), py - (s.y + (box.y + b * box.h) * s.h))]).sort((p, q) => p[1] - q[1]);
    const isInside = px > s.x + box.x * s.w && px < s.x + (box.x + box.w) * s.w && py > s.y + box.y * s.h && py < s.y + (box.y + box.h) * s.h;
    if (far[0][1] > REACH && !isInside) return;
    view.setPointerCapture(e.pointerId);
    live = { id: e.pointerId, from: [px, py], box, grab: far[0][1] <= REACH ? far[0][0] : 'move' };
  });
  view.addEventListener('pointermove', (e) => {
    if (live?.id !== e.pointerId) return;
    const [px, py] = at(e);
    const s = spot();
    box = dragged(live.box, live.grab, (px - live.from[0]) / s.w, (py - live.from[1]) / s.h);
    draw();
  });
  for (const kind of ['pointerup', 'pointercancel']) view.addEventListener(kind, () => { live = null; });
  new ResizeObserver(draw).observe(view);
  return {
    open(canvas) { photo = canvas; if (last !== canvas) box = { x: 0, y: 0, w: 1, h: 1 }; last = canvas; draw(); },
    /** 고른 네모 (사진 픽셀) */
    get part() { return { x: box.x * photo.width, y: box.y * photo.height, w: box.w * photo.width, h: box.h * photo.height }; },
    get photo() { return photo; },
    close() { photo = null; },
  };
}
