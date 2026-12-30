// 앞뒤 사진 견주기 (도구들이 함께 씀). 가름선 왼쪽은 원래 사진, 오른쪽은 바꾼 사진.
// 누르면 그곳이 커지고, 커진 사진은 끌거나 휠로 옮김. 전체를 볼 때 끌면 가름선이 움직임
const PRESS = 8; // 이만큼도 안 움직였으면 누른 것 (픽셀)
const LINE = '#1746b8';
const CHECK = 9; // 비치는 곳에 보일 바둑판 한 칸
const on = (v) => Math.min(1, Math.max(0, v));

/** 비치는 곳을 알아보게 바둑판을 깖 */
function checker(ctx, size) {
  const one = Object.assign(document.createElement('canvas'), { width: size * 2, height: size * 2 });
  const c = one.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, size * 2, size * 2);
  c.fillStyle = '#d5dae4'; c.fillRect(0, 0, size, size); c.fillRect(size, size, size, size);
  return ctx.createPattern(one, 'repeat');
}

/** box: 사진이 놓일 자리, canvas: 그 안의 그림판, slide: 가름선 막대(0~100), changed(closer): 크게 보기가 바뀜 */
export function comparer({ box, canvas, slide, changed = () => {} }) {
  let pair = null; // { before, after, clear }: 그림이나 그림판. 크기는 after 를 따름. clear: 비치는 곳이 있음
  let look = { closer: false, x: 0.5, y: 0.5 }; // x, y: 크게 볼 때 가운데에 올 곳 (0~1)
  let spot = null; // 화면에 놓인 사진 { x, y, w, h, ratio }
  let pull = null; // 누르고 있는 자리

  function draw() {
    if (!pair) return;
    const { width: wide, height: tall } = box.getBoundingClientRect();
    const ratio = devicePixelRatio || 1;
    Object.assign(canvas, { width: Math.round(wide * ratio), height: Math.round(tall * ratio) });
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const { width, height } = pair.after;
    const whole = Math.min(canvas.width / width, canvas.height / height);
    const scale = look.closer ? Math.max(whole * 2, ratio) : whole;
    const [w, h] = [width * scale, height * scale];
    const place = (all, side, at) => (side <= all ? (all - side) / 2 : Math.min(0, Math.max(all - side, all / 2 - side * at)));
    const [x, y] = [place(canvas.width, w, look.x), place(canvas.height, h, look.y)];
    spot = { x, y, w, h, ratio };
    const [left, right] = [Math.max(0, x), Math.min(canvas.width, x + w)];
    const at = left + ((right - left) * Number(slide.value)) / 100;
    if (pair.clear) { ctx.fillStyle = checker(ctx, CHECK * ratio); ctx.fillRect(left, Math.max(0, y), right - left, Math.min(canvas.height, y + h) - Math.max(0, y)); }
    for (const [picture, from, to] of [[pair.before, 0, at], [pair.after, at, canvas.width]]) {
      ctx.save();
      ctx.beginPath(); ctx.rect(from, 0, to - from, canvas.height); ctx.clip();
      ctx.drawImage(picture, x, y, w, h);
      ctx.restore();
    }
    ctx.fillStyle = '#fff'; ctx.fillRect(at - 2 * ratio, 0, 4 * ratio, canvas.height);
    ctx.fillStyle = LINE; ctx.fillRect(at - ratio, 0, 2 * ratio, canvas.height);
  }
  function setCloser(closer, x = 0.5, y = 0.5) { look = { closer, x: on(x), y: on(y) }; draw(); changed(closer); }
  function shift(dx, dy) { look.x = on(look.x - (dx * spot.ratio) / spot.w); look.y = on(look.y - (dy * spot.ratio) / spot.h); draw(); }

  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); pull = { x: e.clientX, y: e.clientY, far: 0 }; });
  box.addEventListener('pointermove', (e) => {
    if (!pull || !pair) return;
    const [dx, dy] = [e.clientX - pull.x, e.clientY - pull.y];
    pull = { x: e.clientX, y: e.clientY, far: pull.far + Math.abs(dx) + Math.abs(dy) };
    if (look.closer) { shift(dx, dy); return; }
    if (pull.far <= PRESS) return;
    const at = box.getBoundingClientRect();
    slide.value = ((e.clientX - at.left) / at.width) * 100;
    draw();
  });
  box.addEventListener('pointerup', (e) => {
    const pressed = pull && pull.far <= PRESS;
    pull = null;
    if (!pressed || !pair || look.closer) return;
    const at = box.getBoundingClientRect();
    setCloser(true, ((e.clientX - at.left) * spot.ratio - spot.x) / spot.w, ((e.clientY - at.top) * spot.ratio - spot.y) / spot.h);
  });
  box.addEventListener('pointercancel', () => { pull = null; });
  box.addEventListener('wheel', (e) => { if (!look.closer || !pair) return; e.preventDefault(); shift(-e.deltaX, -e.deltaY); }, { passive: false });
  slide.addEventListener('input', draw);

  return {
    /** 새 사진을 놓음. keep: 보던 자리를 그대로 */
    show(before, after, { keep = false, clear = false } = {}) { pair = { before, after, clear }; if (keep) draw(); else { slide.value = 50; setCloser(false); } },
    toggle: () => setCloser(!look.closer),
    closeTo: (x, y) => setCloser(true, x, y),
    draw,
    clear() { pair = null; },
  };
}
