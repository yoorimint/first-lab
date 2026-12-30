// 화면에 그리고, 옮겨 보고, 가지를 끄는 일. 무엇을 바꿀지는 app.js 가 정함
import { layout, opsOf, svgOf } from './layout.js';

const PAD = 5; // 고른 가지 테두리
const HOLD = 350; // 손가락으로 이만큼 누르고 있으면 끌기 (바로 밀면 화면 옮기기)
const [LEAST, MOST] = [0.12, 3];
const n = (value) => Math.round(value * 10) / 10;

/** stage: 그림이 놓일 곳. on: { tap(id), open(id) 두 번 누름, unfold(id), drop(id, 자리), moved() } */
export function makeView({ stage, group, measure, urlOf, on }) {
  const at = { x: 0, y: 0, k: 1 };
  let plan = null;
  let boxes = new Map();
  let drag = null; // { id, x, y, to }
  const transform = () => `translate(${n(at.x)} ${n(at.y)}) scale(${at.k.toFixed(4)})`;
  const put = () => { group.setAttribute('transform', transform()); on.moved(); };
  const size = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const zoomAt = (k, cx = size().w / 2, cy = size().h / 2) => { const next = Math.min(MOST, Math.max(LEAST, k)); at.x = cx - ((cx - at.x) * next) / at.k; at.y = cy - ((cy - at.y) * next) / at.k; at.k = next; put(); };

  /** missed: 외우다 몰랐던 가지들. still: 그려도 화면에서 제자리에 둘 가지 */
  function draw(map, { chosen, hidden, missed, isRecall, still = chosen }) {
    const spotOf = (box) => box && [box.side < 0 ? box.x + box.w : box.x, box.y + box.h / 2];
    const was = spotOf(boxes.get(still));
    plan = layout(map.root, { shape: map.shape, isSlim: map.isSlim, measure, hidden });
    boxes = new Map(plan.boxes.map((box) => [box.node.id, box]));
    const now = spotOf(boxes.get(still));
    if (was && now) { at.x += (was[0] - now[0]) * at.k; at.y += (was[1] - now[1]) * at.k; group.setAttribute('transform', transform()); }
    const parts = new Map(plan.boxes.map(({ node }) => [node.id, []]));
    const links = [];
    for (const op of opsOf(plan, { theme: map.theme, measure })) (op.id ? parts.get(op.id) : links).push(svgOf(op, urlOf));
    group.innerHTML = links.join('') + plan.boxes.map((box) => {
      const { node, x, y, w, h, side } = box;
      const pick = node.id === chosen && !isRecall ? `<rect x="${x - PAD}" y="${y - PAD}" width="${w + PAD * 2}" height="${h + PAD * 2}" rx="9" fill="none" stroke="#1746b8" stroke-width="2.5"/>` : '';
      const miss = missed?.has(node.id) ? `<rect x="${x - PAD}" y="${y - PAD}" width="${w + PAD * 2}" height="${h + PAD * 2}" rx="9" fill="none" stroke="#c4281c" stroke-width="2.5" stroke-dasharray="6 4"/>` : '';
      const [bx, by] = plan.shape === 'down' || plan.shape === 'list' ? [x + w + 17, y + h / 2] : [side > 0 ? x + w + 17 : x - 17, y + h / 2];
      const more = node.folded && node.kids.length ? `<g data-more="${node.id}"><circle cx="${bx}" cy="${by}" r="22" fill="transparent"/><circle cx="${bx}" cy="${by}" r="12" fill="#ffe14d" stroke="#17191e"/><text x="${bx}" y="${by + 4.5}" font-size="13" font-weight="700" text-anchor="middle" fill="#17191e">+${node.kids.length}</text></g>` : '';
      return `<g data-id="${node.id}">${pick}${miss}<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" fill="transparent"/>${parts.get(node.id).join('')}${more}</g>`;
    }).join('');
  }
  /** 한눈에. least: 이보다 작아질 것 같으면 가운데 주제만 가운데로. good: 위아래로 조금 넘쳐도 폭에 맞춰 이만큼까지는 크게 */
  function fit(floor = 0, good = floor) {
    const { w, h } = size();
    const { x, y, width, height } = plan.box;
    const least = Math.max(floor, Math.min(good, (w - 24) / width));
    const k = Math.min(1.25, (w - 40) / width, (h - 90) / height);
    if (k >= least) { at.k = Math.max(LEAST, k); at.x = w / 2 - (x + width / 2) * at.k; at.y = (h - 50) / 2 - (y + height / 2) * at.k; } else {
      at.k = least;
      const [top] = plan.boxes;
      const isWide = width * least > w;
      at.x = isWide ? (plan.shape === 'both' || (plan.shape === 'down' && plan.boxes.length < 3) ? w / 2 - (top.x + top.w / 2) * least : 16 - x * least) : w / 2 - (x + width / 2) * least;
      at.y = plan.shape === 'down' || plan.shape === 'list' ? 16 - y * least : h / 2 - (top.y + top.h / 2) * least;
    }
    put();
  }
  /** 가지가 화면 밖이면 보이게 옮김 */
  function show(id) {
    const box = boxes.get(id);
    if (!box) return;
    const { w, h } = size();
    const [x, y] = [box.x * at.k + at.x, box.y * at.k + at.y];
    const [right, bottom] = [x + box.w * at.k, y + box.h * at.k];
    const [side, top, low] = [16, 14, 62]; // 아래에는 크기 단추가 있음
    if (right > w - side) at.x -= right - w + side;
    if (x < side) at.x += side - x;
    if (bottom > h - low) at.y -= bottom - h + low;
    if (y < top) at.y += top - y;
    put();
  }
  /** 화면에서 가지의 자리 (글을 고치는 칸을 놓을 곳) */
  const placeOf = (id) => { const box = boxes.get(id); return box && { x: box.x * at.k + at.x, y: box.y * at.k + at.y, w: box.w * at.k, h: box.h * at.k, k: at.k, depth: box.depth }; };

  /* ---------- 끌어서 옮기기 ---------- */
  /** 손가락 자리에서 가장 가까운 가지와 어디에 놓일지 → { id, where: 'in' | 'before' | 'after' } */
  function targetAt(px, py) {
    const [x, y] = [(px - at.x) / at.k, (py - at.y) / at.k];
    const isIn = (box) => { for (let one = box; one; one = one.up) if (one.node.id === drag.id) return true; return false; };
    const far = ({ x: bx, y: by, w, h }) => Math.hypot(Math.max(bx - x, 0, x - bx - w), Math.max(by - y, 0, y - by - h));
    const near = plan.boxes.filter((box) => !isIn(box)).map((box) => [far(box), box]).sort(([a], [b]) => a - b)[0];
    if (!near || near[0] > 60) return null;
    const [, box] = near;
    const part = isRow(box) ? (x - box.x) / box.w : (y - box.y) / box.h;
    return { id: box.node.id, where: !box.up || (part > 0.3 && part < 0.7) ? 'in' : part <= 0.3 ? 'before' : 'after' };
  }
  const isRow = (box) => plan.shape === 'down' && box.depth === 1; // 옆으로 늘어선 가지
  function drawDrag() {
    group.querySelector('.mm-drag')?.remove();
    if (!drag?.isOn) return;
    const box = boxes.get(drag.id);
    const to = drag.to && boxes.get(drag.to.id);
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    el.setAttribute('class', 'mm-drag');
    const [x, y] = [(drag.x - at.x) / at.k, (drag.y - at.y) / at.k];
    let mark = '';
    if (to && drag.to.where === 'in') mark = `<rect x="${to.x - 6}" y="${to.y - 6}" width="${to.w + 12}" height="${to.h + 12}" rx="9" fill="none" stroke="#c4281c" stroke-width="3"/>`;
    else if (to) { const isAfter = drag.to.where === 'after'; mark = isRow(to) ? `<rect x="${isAfter ? to.x + to.w + 5 : to.x - 9}" y="${to.y - 4}" width="4" height="${to.h + 8}" fill="#c4281c"/>` : `<rect x="${to.x - 4}" y="${isAfter ? to.y + to.h + 2 : to.y - 6}" width="${to.w + 8}" height="4" fill="#c4281c"/>`; }
    el.innerHTML = `${mark}<rect x="${x - box.w / 2}" y="${y - box.h / 2}" width="${box.w}" height="${box.h}" rx="6" fill="#1746b8" fill-opacity=".28" stroke="#1746b8"/>`;
    group.append(el);
  }

  const fingers = new Map();
  let press = null; // { id, more, x, y, moved, timer }
  let last = { id: null, time: 0 };
  let pinch = null;
  const spot = (e) => { const { left, top } = stage.getBoundingClientRect(); return [e.clientX - left, e.clientY - top]; };
  const between = () => { const [a, b] = [...fingers.values()]; return { far: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  const stopDrag = () => { clearTimeout(press?.timer); press = null; drag = null; drawDrag(); };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || !e.target.closest('svg')) return;
    e.preventDefault(); // 글 고치는 칸의 글이 골라지지 않게
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, spot(e));
    if (fingers.size === 2) { stopDrag(); pinch = between(); return; }
    if (fingers.size > 2) return;
    const [x, y] = spot(e);
    const id = e.target.closest('[data-id]')?.dataset.id;
    press = { id, more: e.target.closest('[data-more]')?.dataset.more, x, y, isTouch: e.pointerType !== 'mouse' };
    if (id && press.isTouch) press.timer = setTimeout(() => { if (press && !press.moved && on.canDrag(id)) { drag = { id, x, y, isOn: true, to: null }; navigator.vibrate?.(15); drawDrag(); } }, HOLD);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const [x, y] = spot(e);
    const [was, wasY] = fingers.get(e.pointerId);
    fingers.set(e.pointerId, [x, y]);
    if (pinch && fingers.size === 2) { const now = between(); at.x += now.x - pinch.x; at.y += now.y - pinch.y; zoomAt((at.k * now.far) / Math.max(1, pinch.far), now.x, now.y); pinch = now; return; }
    if (!press) return;
    if (!press.moved && Math.hypot(x - press.x, y - press.y) < (press.isTouch ? 9 : 5)) return;
    if (!press.moved && !drag && press.id && !press.isTouch && on.canDrag(press.id)) drag = { id: press.id, isOn: true };
    press.moved = true;
    if (!drag) { clearTimeout(press.timer); at.x += x - was; at.y += y - wasY; put(); return; }
    Object.assign(drag, { x, y });
    drag.to = targetAt(x, y);
    drawDrag();
  });
  const up = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) { if (!fingers.size) pinch = null; press = null; return; }
    const [now, was] = [drag, press];
    stopDrag();
    if (e.type === 'pointercancel' || !was) return;
    if (now) { if (now.to) on.drop(now.id, now.to); return; }
    if (was.moved) return;
    if (was.more) { on.unfold(was.more); return; }
    const isTwice = was.id && last.id === was.id && e.timeStamp - last.time < 400;
    last = { id: was.id, time: e.timeStamp };
    if (was.id) (isTwice ? on.open : on.tap)(was.id); else on.tap(null);
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomAt(at.k * Math.exp(-e.deltaY / 300), ...spot(e));
    else { const by = e.deltaMode ? 30 : 1; at.x -= (e.shiftKey ? e.deltaY : e.deltaX) * by; at.y -= (e.shiftKey ? 0 : e.deltaY) * by; put(); }
  }, { passive: false });

  /** 화살표로 갈 가지: 그쪽에 뻗은 가지면 아래로, 반대면 위로, 나란한 것끼리는 옆으로. 없으면 null */
  function next(id, way) {
    const from = boxes.get(id);
    const mid = ({ x, y, w, h }) => ({ x: x + w / 2, y: y + h / 2 });
    const near = (list, axis) => list.map((box) => [Math.abs(mid(box)[axis] - mid(from)[axis]), box]).sort(([a], [b]) => a - b)[0]?.[1];
    const beside = (list, axis, by) => { const row = [...list].sort((a, b) => mid(a)[axis] - mid(b)[axis]); return row[row.indexOf(from) + by]; };
    const kids = plan.boxes.filter((box) => box.up === from);
    const by = way === 'ArrowRight' || way === 'ArrowDown' ? 1 : -1;
    const isSide = way === 'ArrowRight' || way === 'ArrowLeft';
    const go = () => {
      if (plan.shape === 'list' || (plan.shape === 'down' && from.depth > 1)) return isSide ? (by > 0 ? kids[0] : from.up) : beside(plan.shape === 'list' ? plan.boxes : plan.boxes.filter((box) => firstOf(box) === firstOf(from)), 'y', by);
      if (plan.shape === 'down') return isSide ? (from.up && beside(plan.boxes.filter(({ depth }) => depth === 1), 'x', by)) : by < 0 ? from.up : from.up ? kids[0] : near(kids, 'x');
      if (!isSide) return from.up && beside(plan.boxes.filter(({ depth, side }) => depth === from.depth && side === from.side), 'y', by);
      return !from.up ? near(kids.filter(({ side }) => side === by), 'y') : by === from.side ? near(kids, 'y') : from.up;
    };
    return go()?.node.id ?? null;
  }
  const firstOf = (box) => { let one = box; while (one.depth > 1) one = one.up; return one; };
  return { draw, fit, show, placeOf, next, zoom: (by) => zoomAt(at.k * by), plan: () => plan };
}
