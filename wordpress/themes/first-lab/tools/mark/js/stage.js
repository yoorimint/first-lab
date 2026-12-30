// 사진을 보여 주고 손가락·마우스로 그리는 곳. 무엇을 할지는 on 으로 받은 함수가 정함
import { book, page, put, shape } from './pages.js';
import { boxOf, dragHandle, drawShape, handles, hits, inOrder, moved, normal } from './shapes.js';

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
export function fit() {
  const { base } = page();
  const stage = $('stage');
  const style = getComputedStyle(stage);
  const room = stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const high = parseFloat(style.maxHeight) - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const long = base.height / base.width > CSS_LONG;
  const width = Math.min(room, long ? 520 : (high * base.width) / base.height, Math.max(base.width, 320)) * zoom;
  $('paper').style.width = `${width}px`;
  $('paper').style.height = `${(width * base.height) / base.width}px`;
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
  const shown = $('paper').getBoundingClientRect().width * Math.min(devicePixelRatio, 2);
  const scale = Math.min(1, shown / base.width, Math.sqrt(MOST / (base.width * base.height)));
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
  for (const s of inOrder(drawing ? [...shapes, drawing] : shapes)) drawShape(ctx, s, base);
  outline(ctx, on.openWords(), perPixel());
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
  if (frame.childElementCount !== spots.length) frame.replaceChildren(...spots.map(() => document.createElement('i')));
  spots.forEach(([name, x, y], i) => { const el = frame.children[i]; el.dataset.handle = name; el.style.left = `${b.w ? ((x - b.x) / b.w) * 100 : 0}%`; el.style.top = `${b.h ? ((y - b.y) / b.h) * 100 : 0}%`; });
}

/* ---------- 손가락·마우스 ---------- */
let on = { begin() {}, tap() {}, done() {}, change() {}, openWords: () => [] };
const spot = (e) => { const r = $('view').getBoundingClientRect(); const { base } = page(); return [((e.clientX - r.left) / r.width) * base.width, ((e.clientY - r.top) / r.height) * base.height]; };
const inside = ([x, y]) => { const { base } = page(); return [Math.max(0, Math.min(base.width, x)), Math.max(0, Math.min(base.height, y))]; };

export const under = (x, y, kinds) => inOrder(page().shapes).reverse().find((s) => (!kinds || kinds.includes(s.kind)) && hits(s, x, y, s.kind === 'hide' ? 0 : perPixel() * FINGER)) ?? null;

function limited(s) { // 자를 자리는 사진 밖으로 못 나감
  if (s.kind !== 'crop') return s;
  const { base } = page();
  const b = normal(s);
  const x = Math.max(0, Math.min(base.width - 8, b.x));
  const y = Math.max(0, Math.min(base.height - 8, b.y));
  return { ...b, x, y, w: Math.max(8, Math.min(base.width, b.x + b.w) - x), h: Math.max(8, Math.min(base.height, b.y + b.h) - y) };
}
const store = (s) => { if (s.kind === 'crop') crop = limited(s); else put(s); };

function setupFrame() {
  const frame = $('frame');
  let from = null;
  frame.addEventListener('pointerdown', (e) => {
    if (e.button || from) return;
    e.preventDefault();
    e.stopPropagation();
    frame.setPointerCapture(e.pointerId);
    from = { at: spot(e), was: target(), handle: e.target.dataset.handle, moved: false, x: e.clientX, y: e.clientY };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (!from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < TAP) return;
    if (!from.moved) { from.moved = true; if (from.was.kind !== 'crop') on.begin(); }
    const at = spot(e);
    if (from.handle) store(dragHandle(from.was, from.handle, ...inside(at)));
    else {
      let [dx, dy] = [at[0] - from.at[0], at[1] - from.at[1]];
      if (from.was.kind === 'crop') { const { base } = page(); const { x, y, w, h } = from.was; dx = Math.max(-x, Math.min(base.width - x - w, dx)); dy = Math.max(-y, Math.min(base.height - y - h, dy)); }
      store(moved(from.was, dx, dy));
    }
    redraw();
  });
  const end = (e) => {
    if (!from) return;
    const { moved: was, at } = from;
    from = null;
    if (was) on.change(); else if (e.type === 'pointerup') on.tap(...at, true);
  };
  frame.addEventListener('pointerup', end);
  frame.addEventListener('pointercancel', end);
  const NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  frame.addEventListener('keydown', (e) => {
    const by = NUDGE[e.key];
    if (!by || !target()) return;
    e.preventDefault();
    const step = perPixel() * (e.shiftKey ? 20 : 4);
    if (!crop && !e.repeat) on.begin();
    store(moved(target(), by[0] * step, by[1] * step));
    redraw();
    on.change();
  });
}

/** hooks: canDraw() 끌어서 그리는 때인지, make(x, y) 그리기 시작할 것, tap(x, y, 고른 것 위인지), done(그린 것), begin() 바꾸기 직전, change() 바꾼 뒤, openWords() 아직 안 가린 글줄 */
export function setupStage(hooks) {
  on = hooks;
  const paper = $('paper');
  const fingers = new Map();
  let start = null;
  const stop = () => { start = null; drawing = null; redraw(); };
  paper.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { stop(); return; } // 두 손가락은 넘겨 보기
    start = { at: spot(e), x: e.clientX, y: e.clientY, id: e.pointerId };
    if (on.canDraw()) { e.preventDefault(); paper.setPointerCapture(e.pointerId); }
  });
  paper.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) { $('stage').scrollBy((last[0] - e.clientX) / fingers.size, 0); const dy = (last[1] - e.clientY) / fingers.size; const was = $('stage').scrollTop; $('stage').scrollBy(0, dy); if ($('stage').scrollTop === was) scrollBy(0, dy); return; }
    if (!start || !on.canDraw()) return;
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
    stop();
    if (made) { on.done(['pen', 'arrow'].includes(made.kind) ? made : normal(made)); return; }
    if (e.type === 'pointerup' && Math.hypot(e.clientX - x, e.clientY - y) < TAP * 1.5) on.tap(...at, false);
  };
  paper.addEventListener('pointerup', end);
  paper.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); stop(); });
  paper.addEventListener('contextmenu', (e) => e.preventDefault());
  setupFrame();
  let wide = innerWidth;
  addEventListener('resize', () => { if (page() && innerWidth !== wide) { wide = innerWidth; fit(); } });
}
