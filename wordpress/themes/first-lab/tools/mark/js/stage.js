// 사진을 보여 주고 손가락·마우스로 그리는 곳. 무엇을 할지는 on 으로 받은 함수가 정함
import { book, page, put, shape } from './pages.js';
import { boxOf, dragHandle, drawShape, handles, hits, inOrder, moved, normal, shown } from './shapes.js';

const $ = (id) => document.getElementById(id);
const TAP = 7; // 이만큼도 안 움직였으면 끈 것이 아니라 누른 것 (화면 픽셀)
const FINGER = 12;
const CSS_LONG = 2.2; // 이보다 길쭉한 캡처는 폭에 맞추고 위아래로 넘겨 봄
const MOST = 12e6;

let zoom = 1;
let frames = 0;
let drawing = null; // 지금 끌어서 그리는 것
let crop = null; // 자를 자리
let scaled = { base: null, width: 0, canvas: null }; // 화면 크기로 줄여 둔 사진

export const isBig = () => zoom > 1;
export const cropArea = () => crop;
export function setCrop(area) { crop = area; }

/** 화면에 맞춘 크기. 사진을 바꾸거나 창 크기가 바뀔 때 */
/** 긴 사진의 처음·끝에서는 더 못 가는 단추를 흐리게 */
function atEnds() {
  const { scrollTop, scrollHeight, clientHeight } = $('stage');
  const [up, down] = $('flip').children;
  up.disabled = scrollTop < 2;
  down.disabled = scrollTop + clientHeight > scrollHeight - 2;
}
export function fit() {
  const { base } = page();
  const stage = $('stage');
  stage.style.maxHeight = '';
  const style = getComputedStyle(stage);
  // 위 도구 줄과 아래 단추 줄 사이에 사진이 다 보이게
  const between = innerHeight - document.querySelector('.mk-tools').offsetHeight - $('bar').offsetHeight;
  const most = Math.max(240, Math.min(parseFloat(style.maxHeight), between));
  stage.style.maxHeight = `${most}px`;
  const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const high = most - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const long = base.height / base.width > CSS_LONG;
  const width = Math.min(room, long ? 520 : (high * base.width) / base.height, Math.max(base.width, 320)) * zoom;
  $('paper').style.width = `${width}px`;
  $('paper').style.height = `${(width * base.height) / base.width}px`;
  $('flip').hidden = stage.scrollHeight < stage.clientHeight + 40;
  stage.classList.toggle('is-long', !$('flip').hidden);
  atEnds();
  redraw();
}
export function toggleZoom() {
  const stage = $('stage');
  const [x, y] = [(stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth, (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight];
  zoom = zoom > 1 ? 1 : 2.5;
  fit();
  stage.scrollLeft = x * stage.scrollWidth - stage.clientWidth / 2;
  stage.scrollTop = y * stage.scrollHeight - stage.clientHeight / 2;
}
export function resetView() { zoom = 1; $('stage').scrollTo(0, 0); }

const perPixel = () => page().base.width / $('paper').getBoundingClientRect().width; // 화면 1픽셀 = 사진 몇 픽셀

export function redraw() { cancelAnimationFrame(frames); frames = requestAnimationFrame(paint); }

function paint() {
  if (!page()) return;
  const { base, shapes } = page();
  const view = $('view');
  const across = $('paper').getBoundingClientRect().width * Math.min(devicePixelRatio, 2);
  const scale = Math.min(1, across / base.width, Math.sqrt(MOST / (base.width * base.height)));
  const [w, h] = [Math.max(1, Math.round(base.width * scale)), Math.max(1, Math.round(base.height * scale))];
  if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
  if (scaled.base !== base || scaled.width !== w) {
    scaled = { base, width: w, canvas: Object.assign(document.createElement('canvas'), { width: w, height: h }) };
    const small = scaled.canvas.getContext('2d');
    small.imageSmoothingQuality = 'high';
    small.drawImage(base, 0, 0, w, h);
  }
  const ctx = view.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(scaled.canvas, 0, 0);
  ctx.setTransform(w / base.width, 0, 0, h / base.height, 0, 0);
  for (const s of inOrder(shown(drawing ? [...shapes, drawing] : shapes))) drawShape(ctx, s, base);
  outline(ctx, [...on.openWords(), ...shapes.filter((s) => s.off)], perPixel());
  if (crop) shade(ctx, normal(crop), base);
  place();
}

/** 눌러서 가릴 수 있는 글줄 (저장한 그림에는 안 들어감) */
function outline(ctx, words, px) {
  ctx.strokeStyle = 'rgb(23 70 184/.75)';
  ctx.lineWidth = px * 1.3;
  ctx.setLineDash([px * 4, px * 3]);
  for (const b of words) ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.setLineDash([]);
}
function shade(ctx, { x, y, w, h }, base) {
  ctx.fillStyle = 'rgb(0 0 0/.55)';
  ctx.beginPath(); ctx.rect(0, 0, base.width, base.height); ctx.rect(x, y, w, h); ctx.fill('evenodd');
}

/* ---------- 고른 것의 테두리와 손잡이 ---------- */
const target = () => crop ?? shape();
function place() {
  const frame = $('frame');
  const s = target();
  frame.hidden = !s || !!drawing;
  if (frame.hidden) return;
  const { base } = page();
  const b = boxOf(s);
  const [px, py] = [(v) => `${(v / base.width) * 100}%`, (v) => `${(v / base.height) * 100}%`];
  Object.assign(frame.style, { left: px(b.x), top: py(b.y), width: px(b.w), height: py(b.h) });
  frame.classList.toggle('is-line', s.kind === 'arrow');
  const spots = handles(s);
  const { width } = $('paper').getBoundingClientRect();
  frame.classList.toggle('is-small', s.kind !== 'arrow' && s.kind !== 'crop' && Math.min(b.w, b.h) * (width / base.width) < 64); // 작은 것은 손잡이 하나만, 바깥에
  if (frame.childElementCount !== spots.length) frame.replaceChildren(...spots.map(() => document.createElement('i')));
  spots.forEach(([name, x, y], i) => { const el = frame.children[i]; el.dataset.handle = name; el.style.left = `${b.w ? ((x - b.x) / b.w) * 100 : 0}%`; el.style.top = `${b.h ? ((y - b.y) / b.h) * 100 : 0}%`; });
}

/* ---------- 손가락·마우스 ---------- */
let on = { grab: () => false, begin() {}, tap() {}, done() {}, change() {}, openWords: () => [], over: () => false };
const spot = (e) => { const r = $('view').getBoundingClientRect(); const { base } = page(); return [((e.clientX - r.left) / r.width) * base.width, ((e.clientY - r.top) / r.height) * base.height]; };
const inside = ([x, y]) => { const { base } = page(); return [Math.max(0, Math.min(base.width, x)), Math.max(0, Math.min(base.height, y))]; };

/** 누른 자리에 있는 것. ok 로 고를 수 있는 것을 좁힘 */
export const under = (x, y, ok = () => true) => inOrder(page().shapes).reverse().find((s) => ok(s) && hits(s, x, y, s.kind === 'hide' ? 0 : perPixel() * FINGER)) ?? null;

function limited(s) { // 자를 자리는 사진 밖으로 못 나감
  if (s.kind !== 'crop') return s;
  const { base } = page();
  const b = normal(s);
  const x = Math.max(0, Math.min(base.width - 8, b.x));
  const y = Math.max(0, Math.min(base.height - 8, b.y));
  return { ...b, x, y, w: Math.max(8, base.width * 0.08, Math.min(base.width, b.x + b.w) - x), h: Math.max(8, base.height * 0.04, Math.min(base.height, b.y + b.h) - y) };
}
const store = (s) => { if (s.kind === 'crop') crop = limited(s); else put(s); };

/** 고른 것을 손가락으로 따라 옮기거나 크기를 바꿈 → { move(e), end(): 움직였는지 } */
function carry(e, handle) {
  const [from, was] = [spot(e), target()];
  let going = false;
  return {
    at: from,
    move(now) {
      if (!going && Math.hypot(now.clientX - e.clientX, now.clientY - e.clientY) < TAP) return;
      if (!going) { going = true; if (was.kind !== 'crop') on.begin(); }
      const at = spot(now);
      if (handle) store(dragHandle(was, handle, ...inside(at)));
      else {
        let [dx, dy] = [at[0] - from[0], at[1] - from[1]];
        if (was.kind === 'crop') { const { base } = page(); const { x, y, w, h } = was; dx = Math.max(-x, Math.min(base.width - x - w, dx)); dy = Math.max(-y, Math.min(base.height - y - h, dy)); }
        store(moved(was, dx, dy));
      }
      redraw();
    },
    end: () => going,
  };
}

function setupFrame() {
  const frame = $('frame');
  let held = null;
  frame.addEventListener('pointerdown', (e) => {
    if (e.button || held) return;
    e.preventDefault();
    e.stopPropagation();
    frame.setPointerCapture(e.pointerId);
    held = carry(e, e.target.dataset.handle);
  });
  frame.addEventListener('pointermove', (e) => held?.move(e));
  const end = (e) => {
    if (!held) return;
    const { at, end: done } = held;
    held = null;
    if (done()) on.change(); else if (e.type === 'pointerup') on.tap(...at, true);
  };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  let nudged = { at: -Infinity, shape: null }; // 화살표를 잇달아 누른 것은 한 번에 되돌림
  const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  addEventListener('keydown', (e) => { // 고른 것이 있으면 어디에 있든 화살표 자판으로 옮김
    const by = NUDGE[e.key];
    if (!by || !page() || !target() || frame.hidden || document.querySelector('.pt dialog[open]')) return;
    e.preventDefault();
    const step = perPixel() * (e.shiftKey ? 20 : 4);
    if (!crop && (e.timeStamp - nudged.at > 1500 || nudged.shape !== target())) on.begin();

    store(moved(target(), by[0] * step, by[1] * step));
    nudged = { at: e.timeStamp, shape: target() };
    redraw();
    on.change();
  });
}

/** hooks: canDraw() 끌어서 그리는 때인지, grab(x, y) 고르지 않은 것도 바로 끌어 옮길 수 있으면 고르고 true, make(x, y) 그리기 시작할 것, tap(x, y, 고른 것 위인지), done(그린 것), begin() 바꾸기 직전, change() 바꾼 뒤, openWords() 아직 안 가린 글줄 */
export function setupStage(hooks) {
  on = hooks;
  const paper = $('paper');
  const fingers = new Map();
  let start = null;
  let held = null; // 누르자마자 끌어 옮기는 것
  const stop = () => { start = null; drawing = null; held = null; redraw(); };
  // 그린 것 위에서 시작한 손가락은 화면을 넘기지 않고 그것을 옮김
  paper.addEventListener('touchstart', (e) => { const [t] = e.touches; if (e.touches.length === 1 && !on.canDraw() && on.over(...spot(t))) e.preventDefault(); }, { passive: false });
  paper.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { stop(); return; } // 두 손가락은 넘겨 보기
    start = { at: spot(e), x: e.clientX, y: e.clientY, id: e.pointerId };
    if (on.canDraw()) { e.preventDefault(); paper.setPointerCapture(e.pointerId); } else if (on.over(...start.at)) paper.setPointerCapture(e.pointerId);
  });
  paper.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { $('stage').scrollBy((last[0] - e.clientX) / fingers.size, 0); const dy = (last[1] - e.clientY) / fingers.size; const was = $('stage').scrollTop; $('stage').scrollBy(0, dy); if ($('stage').scrollTop === was) scrollBy(0, dy); return; }
    if (!start) return;
    if (!on.canDraw()) {
      if (!held && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= TAP && on.grab(...start.at)) held = carry({ clientX: start.x, clientY: start.y });
      held?.move(e);
      return;
    }
    if (!drawing) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < TAP) return;
      drawing = on.make(...inside(start.at));
      if (!drawing) { start = null; return; }
      book.picked = null;
    }
    const [x, y] = inside(spot(e));
    if (drawing.kind === 'pen') { const more = e.getCoalescedEvents?.() ?? []; drawing = { ...drawing, points: [...drawing.points, ...(more.length ? more.map((m) => inside(spot(m))) : [[x, y]])] }; } else drawing = { ...drawing, w: x - drawing.x, h: y - drawing.y };
    redraw();
  });
  const end = (e) => {
    fingers.delete(e.pointerId);
    if (!start || e.pointerId !== start.id) return;
    const { at, x, y } = start;
    const made = drawing;
    const carried = held?.end();
    stop();
    if (carried) { on.change(); return; }
    if (made) { on.done(['pen', 'arrow'].includes(made.kind) ? made : normal(made)); return; }
    if (e.type === 'pointerup' && Math.hypot(e.clientX - x, e.clientY - y) < TAP * 1.5) on.tap(...at, false);
  };
  paper.addEventListener('pointerup', end);
  paper.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); stop(); });
  paper.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // 뒤따르는 가짜 마우스 누르기가 방금 뜬 창을 건드리지 않게
  $('stage').addEventListener('scroll', atEnds, { passive: true });
  for (const b of $('flip').children) b.addEventListener('click', () => $('stage').scrollBy({ top: Number(b.dataset.to) * $('stage').clientHeight * 0.8, behavior: 'smooth' }));
  paper.addEventListener('contextmenu', (e) => e.preventDefault());
  setupFrame();
  let wide = innerWidth;
  addEventListener('resize', () => { if (page() && innerWidth !== wide) { wide = innerWidth; fit(); } });
}
