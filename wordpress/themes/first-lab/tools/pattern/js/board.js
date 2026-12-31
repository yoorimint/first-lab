// 도안을 보여 주고 칸을 칠하는 판. 한 손가락(마우스)은 고른 도구, 두 손가락은 크게·옮기기
import { inkOn } from './color.js';

const MOST = 60; // 칸 하나의 가장 큰 너비(px)
const EDGE = 26; // 둘레의 줄·칸 번호 자리
const GRID = '#8b909c';

/** 두 칸 사이의 칸들 (빨리 그어도 이어지게) */
export function between([c0, r0], [c1, r1]) {
  const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
  return Array.from({ length: n + 1 }, (_, k) => [Math.round(c0 + ((c1 - c0) * k) / (n || 1)), Math.round(r0 + ((r1 - r0) * k) / (n || 1))]);
}

/** on: { stroke([몇째 칸], isFirst), end(), cancel(), moved(), tap(몇째 칸) 옮기기 도구로 톡 누름 } */
export function boardOn(view, on) {
  let now = null; // { cols, rows, cells, hexOf(i), wordOf(i), longest: 가장 긴 번호의 글자 수, aspect 칸의 높이÷너비, spot: (i) => 또렷이 보일 칸인지, line: 테두리를 두를 줄 (없으면 null), isUp: 아래·오른쪽에서부터 셈 (뜨개) }
  let picture = null; // 칸 하나가 점 하나인 그림
  let tool = 'pen';
  let zoom = 1;
  let [left, top] = [0, 0]; // 화면 왼쪽 위의 칸 자리 (칸 너비를 1로)
  let frame = 0;
  let live = null; // { kind, at: 바로 앞의 칸 }
  const fingers = new Map();
  let pinch = null;

  const room = () => ({ w: view.clientWidth || 1, h: view.clientHeight || 1 });
  const fitted = () => { const { w, h } = room(); return Math.min((w - EDGE * 2) / now.cols, (h - EDGE * 2) / (now.rows * now.aspect), 40); };
  const scale = () => Math.min(MOST, fitted() * zoom);
  const spotOf = (e) => { const box = view.getBoundingClientRect(); const s = scale(); return [(e.clientX - box.left) / s + left, (e.clientY - box.top) / s + top]; };
  const cellOf = (e) => { const [x, y] = spotOf(e); return [Math.floor(x), Math.floor(y / now.aspect)]; };
  const isIn = ([c, r]) => c >= 0 && r >= 0 && c < now.cols && r < now.rows;

  function clamp() {
    const { w, h } = room();
    const s = scale();
    const rim = EDGE / s;
    const hold = (at, all, part) => (all + rim * 2 <= part + 1e-6 ? (all - part) / 2 : Math.min(Math.max(at, -rim), all - part + rim));
    left = hold(left, now.cols, w / s);
    top = hold(top, now.rows * now.aspect, h / s);
  }
  const draw = () => { if (!frame && now) frame = requestAnimationFrame(() => { frame = 0; paint(); }); };
  function paint() {
    const { w, h } = room();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (view.width !== Math.round(w * ratio) || view.height !== Math.round(h * ratio)) [view.width, view.height] = [Math.round(w * ratio), Math.round(h * ratio)];
    clamp();
    const { cols, rows, cells, aspect } = now;
    const ctx = view.getContext('2d');
    const s = scale();
    const [xOf, yOf] = [(c) => (c - left) * s, (r) => (r * aspect - top) * s];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#e9ebf0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(xOf(0), yOf(0), cols * s, rows * aspect * s);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(picture, xOf(0), yOf(0), cols * s, rows * aspect * s);
    const [c0, c1] = [Math.max(0, Math.floor(left)), Math.min(cols, Math.ceil(left + w / s))];
    const [r0, r1] = [Math.max(0, Math.floor(top / aspect)), Math.min(rows, Math.ceil((top + h / s) / aspect))];
    const tall = s * aspect;
    const { isUp } = now;
    const far = [10, 20, 50, 100].find((n) => n * s >= 24) ?? 100; // 번호끼리 붙지 않게
    const isTen = (at, all) => (isUp ? all - at : at) % 10 === 0;
    if (s >= 5) {
      ctx.beginPath();
      for (let c = c0; c <= c1; c += 1) if (!isTen(c, cols)) { ctx.moveTo(xOf(c), yOf(r0)); ctx.lineTo(xOf(c), yOf(r1)); }
      for (let r = r0; r <= r1; r += 1) if (!isTen(r, rows)) { ctx.moveTo(xOf(c0), yOf(r)); ctx.lineTo(xOf(c1), yOf(r)); }
      Object.assign(ctx, { strokeStyle: GRID, lineWidth: 0.4 });
      ctx.stroke();
    }
    ctx.beginPath();
    for (let c = 0; c <= cols; c += 1) if (isTen(c, cols) || !c || c === cols) { ctx.moveTo(xOf(c), yOf(0)); ctx.lineTo(xOf(c), yOf(rows)); }
    for (let r = 0; r <= rows; r += 1) if (isTen(r, rows) || !r || r === rows) { ctx.moveTo(xOf(0), yOf(r)); ctx.lineTo(xOf(cols), yOf(r)); }
    Object.assign(ctx, { strokeStyle: '#4a4f5c', lineWidth: 1 });
    ctx.stroke();
    Object.assign(ctx, { textAlign: 'center', textBaseline: 'middle' });
    const size = Math.min(14, tall * 0.55, (s * 1.5) / now.longest);
    if (size >= 7.5) { // 더 작으면 안 읽히고 그림만 지저분함
      ctx.font = `600 ${size}px sans-serif`;
      for (let r = r0; r < r1; r += 1) for (let c = c0; c < c1; c += 1) {
        const i = r * cols + c;
        if (cells[i] < 0 || (now.spot && !now.spot(i))) continue;
        ctx.fillStyle = inkOn(now.hexOf(cells[i]));
        ctx.fillText(now.wordOf(cells[i]), xOf(c + 0.5), yOf(r + 0.5) + 0.5);
      }
    }
    if (now.spot) { // 지금 할 칸만 또렷하게
      ctx.fillStyle = 'rgb(255 255 255/.8)';
      for (let r = r0; r < r1; r += 1) for (let c = c0; c < c1; c += 1) if (!now.spot(r * cols + c)) ctx.fillRect(xOf(c), yOf(r), s + 0.3, tall + 0.3);
      if (now.line !== null) { Object.assign(ctx, { strokeStyle: '#c4281c', lineWidth: 2 }); ctx.strokeRect(xOf(0) - 1, yOf(now.line) - 1, cols * s + 2, tall + 2); }
    }
    ctx.font = '600 11px sans-serif'; // 열 칸마다 번호. 크게 봐서 칸 위에 놓이면 바탕을 깜
    const mark = (n, x, y, isOver) => { if (isOver) { ctx.fillStyle = 'rgb(255 255 255/.88)'; ctx.fillRect(x - 11, y - 8, 22, 16); } ctx.fillStyle = '#30343d'; ctx.fillText(n, x, y + 0.5); };
    const edge = isUp && xOf(cols) < w - 16 ? xOf(cols) + 12 : Math.max(12, xOf(0) - 12); // 뜨개를 크게 보면 오른쪽 끝이 보이므로 그 바깥에
    for (let n = far; n <= cols; n += far) mark(n, xOf(isUp ? cols - n + 0.5 : n - 0.5), Math.max(9, yOf(0) - 9), yOf(0) < 16);
    for (let n = far; n <= rows; n += far) mark(n, edge, yOf(isUp ? rows - n + 0.5 : n - 0.5), edge > xOf(0) - 10 && edge < xOf(cols));
  }
  function show(given) {
    now = given;
    const { cols, rows, cells, hexOf } = now;
    if (picture?.width !== cols || picture?.height !== rows) picture = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
    const image = new ImageData(cols, rows);
    const dots = new Uint32Array(image.data.buffer);
    const seen = new Map();
    cells.forEach((one, i) => {
      if (one < 0) return;
      if (!seen.has(one)) { const n = parseInt(hexOf(one).slice(1), 16); seen.set(one, (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0); }
      dots[i] = seen.get(one);
    });
    picture.getContext('2d').putImageData(image, 0, 0);
    draw();
  }

  /* ---------- 누르기 ---------- */
  const grip = () => { const [[x1, y1], [x2, y2]] = [...fingers.values()]; return { far: Math.hypot(x2 - x1, y2 - y1) || 1, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }; };
  /** 화면의 (x, y) 자리를 붙잡은 채 크게·작게 */
  function zoomTo(want, x, y) {
    const box = view.getBoundingClientRect();
    const [px, py] = [x - box.left, y - box.top];
    const [a, b] = [px / scale() + left, py / scale() + top];
    zoom = Math.min(Math.max(1, want), MOST / fitted());
    [left, top] = [a - px / scale(), b - py / scale()];
    draw();
    on.moved();
  }
  const touch = (list, isFirst) => { const inside = list.filter(isIn).map(([c, r]) => r * now.cols + c); if (inside.length) on.stroke(inside, isFirst); };
  view.addEventListener('pointerdown', (e) => {
    if (!now || (e.pointerType === 'mouse' && e.button > 1)) return;
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { if (live?.kind === 'draw') on.cancel(); live = null; pinch = grip(); return; } // 두 번째 손가락이 닿으면 방금 칠한 것은 없던 일로
    if (fingers.size > 2) return;
    if (tool === 'move' || e.button === 1) { live = { kind: 'move', from: [e.clientX, e.clientY], at: cellOf(e) }; return; }
    live = { kind: 'draw', at: cellOf(e) };
    touch([live.at], true);
  });
  view.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!now || !was) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && fingers.size > 1) {
      const next = grip();
      left -= (next.x - pinch.x) / scale();
      top -= (next.y - pinch.y) / scale();
      zoomTo((zoom * next.far) / pinch.far, next.x, next.y);
      pinch = next;
    } else if (live?.kind === 'move') { live.isFar ||= Math.hypot(e.clientX - live.from[0], e.clientY - live.from[1]) > 8; left -= (e.clientX - was[0]) / scale(); top -= (e.clientY - was[1]) / scale(); draw(); } else if (live) {
      for (const one of e.getCoalescedEvents?.() ?? [e]) { const at = cellOf(one); if (at[0] === live.at[0] && at[1] === live.at[1]) continue; touch(between(live.at, at).slice(1), false); live.at = at; }
    }
  });
  const up = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (live?.kind === 'move' && e.type === 'pointerup' && !live.isFar && isIn(live.at)) on.tap(live.at[1] * now.cols + live.at[0]);
    if (live?.kind === 'draw') { if (e.type === 'pointerup') on.end(); else on.cancel(); }
    live = null;
    if (fingers.size < 2) pinch = null;
  };
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', (e) => { if (!now) return; e.preventDefault(); zoomTo(zoom * Math.exp(-e.deltaY / 400), e.clientX, e.clientY); }, { passive: false });
  new ResizeObserver(draw).observe(view);

  return {
    show, draw,
    get zoom() { return zoom; },
    /** 화면에 보이는 칸 너비(px) */
    get cell() { return scale(); },
    get tool() { return tool; },
    set tool(name) { tool = name; view.dataset.tool = name; },
    fit() { zoom = 1; draw(); on.moved(); },
    /** 가운데를 붙잡고 배율을 곱함 */
    scaleBy(by) { const box = view.getBoundingClientRect(); zoomTo(zoom * by, box.left + box.width / 2, box.top + box.height / 2); },
    /** 따라 할 때: 칸을 셀 수 있게 키우고 줄이 시작하는 쪽부터 보임 */
    close(r, isBack) { zoom = Math.max(1, Math.min(MOST, 18) / fitted()); left = isBack ? now.cols : 0; top = r * now.aspect - room().h / scale() / 2; draw(); on.moved(); },
    /** 그 줄이 보이게 */
    toRow(r) { const { h } = room(); const [y, part] = [r * now.aspect, h / scale()]; if (y < top || y + now.aspect * 2 > top + part) top = y - part / 2; draw(); },
  };
}
