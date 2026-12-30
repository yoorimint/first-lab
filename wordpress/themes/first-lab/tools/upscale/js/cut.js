// 사진에서 크게 할 네모 고르기
const LEAST = 32; // 이보다 작은 네모는 알아볼 것이 없음 (픽셀)
const VIEW = 1200;

/** 두 점 → 사진 안의 네모 (사진 픽셀). 너무 작으면 null */
export function boxOf(a, b, { width, height }) {
  const on = (v, most) => Math.min(most, Math.max(0, v));
  const [x, y, right, bottom] = [on(Math.min(a.x, b.x), width), on(Math.min(a.y, b.y), height), on(Math.max(a.x, b.x), width), on(Math.max(a.y, b.y), height)].map(Math.round);
  return right - x >= LEAST && bottom - y >= LEAST ? { x, y, w: right - x, h: bottom - y } : null;
}

/** → 물어보는 함수. 고른 네모, 전체를 고르면 전체 네모, 닫으면 null */
export function cutter({ dialog, canvas, say, go, all, square }, photo) {
  let box = null;
  let from = null;
  let grab = null; // 네모 안을 잡아 옮기는 중이면 잡은 자리
  let answer = null;
  const whole = () => ({ x: 0, y: 0, w: photo().width, h: photo().height });
  const point = (e) => { const at = canvas.getBoundingClientRect(); return { x: ((e.clientX - at.left) / at.width) * photo().width, y: ((e.clientY - at.top) / at.height) * photo().height }; };
  function draw() {
    const { width, height } = photo();
    const k = Math.min(1, VIEW / Math.max(width, height));
    Object.assign(canvas, { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(photo(), 0, 0, canvas.width, canvas.height);
    if (box) {
      const [x, y, w, h] = [box.x * k, box.y * k, box.w * k, box.h * k];
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.beginPath(); ctx.rect(0, 0, canvas.width, canvas.height); ctx.rect(x, y, w, h); ctx.fill('evenodd');
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, canvas.width / 250); ctx.strokeRect(x, y, w, h);
    }
    go.disabled = !box;
    say.textContent = box ? `고른 곳 ${box.w}×${box.h}. 네모 안을 끌면 옮겨지고, 밖을 끌면 새로 그려요.` : '사진 위를 끌면 네모가 그려져요.';
  }
  function place(x, y) { box = { ...box, x: Math.round(Math.min(photo().width - box.w, Math.max(0, x))), y: Math.round(Math.min(photo().height - box.h, Math.max(0, y))) }; draw(); }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); from = point(e); grab = box && from.x > box.x && from.x < box.x + box.w && from.y > box.y && from.y < box.y + box.h ? { x: from.x - box.x, y: from.y - box.y } : null; });
  canvas.addEventListener('pointermove', (e) => { if (!from) return; const at = point(e); if (grab) place(at.x - grab.x, at.y - grab.y); else { box = boxOf(from, at, photo()); draw(); } });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { from = null; });
  canvas.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by) return;
    e.preventDefault();
    const { width, height } = photo();
    box ??= { x: Math.round(width / 4), y: Math.round(height / 4), w: Math.max(1, Math.round(width / 2)), h: Math.max(1, Math.round(height / 2)) };
    place(box.x + (by[0] * width) / 40, box.y + (by[1] * height) / 40);
  });
  square.addEventListener('click', () => { const { width, height } = photo(); const side = Math.min(width, height); box = { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), w: side, h: side }; draw(); });
  go.addEventListener('click', () => { answer = box; dialog.close(); });
  all.addEventListener('click', () => { answer = whole(); dialog.close(); });
  return () => new Promise((ok) => {
    [box, answer, from] = [null, null, null];
    draw();
    dialog.showModal();
    dialog.addEventListener('close', () => ok(answer), { once: true });
  });
}
