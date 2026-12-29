// 획(가운데 줄)에 펜 굵기를 입혀 글꼴 윤곽선으로 바꿈. 겹친 획은 하나로 합쳐짐

const STEP = 7; // 재는 간격 (1000칸 기준)

/** 획들에서 거리 r 안쪽을 채운 모양의 윤곽선. strokes: [[[x, y]…]…] → [[[x, y]…]…] (안쪽 구멍은 도는 방향이 반대) */
export function outline(strokes, r) {
  const all = strokes.flat();
  if (!all.length) return [];
  const pad = r + STEP * 2;
  const x0 = Math.min(...all.map((p) => p[0])) - pad;
  const y0 = Math.min(...all.map((p) => p[1])) - pad;
  const w = Math.ceil((Math.max(...all.map((p) => p[0])) + pad - x0) / STEP) + 1;
  const h = Math.ceil((Math.max(...all.map((p) => p[1])) + pad - y0) / STEP) + 1;
  const far = new Float32Array(w * h).fill(pad); // 가장 가까운 획까지 거리
  const mark = (a, b) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const long = dx * dx + dy * dy;
    const cell = (v, from) => (v - from) / STEP;
    const [cx0, cx1] = [Math.floor(cell(Math.min(a[0], b[0]) - pad, x0)), Math.ceil(cell(Math.max(a[0], b[0]) + pad, x0))];
    const [cy0, cy1] = [Math.floor(cell(Math.min(a[1], b[1]) - pad, y0)), Math.ceil(cell(Math.max(a[1], b[1]) + pad, y0))];
    for (let j = Math.max(0, cy0); j <= Math.min(h - 1, cy1); j += 1) {
      for (let i = Math.max(0, cx0); i <= Math.min(w - 1, cx1); i += 1) {
        const [px, py] = [x0 + i * STEP - a[0], y0 + j * STEP - a[1]];
        const t = long ? Math.max(0, Math.min(1, (px * dx + py * dy) / long)) : 0;
        const d = Math.hypot(px - dx * t, py - dy * t);
        if (d < far[j * w + i]) far[j * w + i] = d;
      }
    }
  };
  for (const s of strokes) { if (s.length === 1) mark(s[0], s[0]); for (let i = 1; i < s.length; i += 1) mark(s[i - 1], s[i]); }
  return trace(far, w, h, r).map((loop) => thin(loop.map(([x, y]) => [x0 + x * STEP, y0 + y * STEP]), 0.7)).filter((loop) => loop.length > 2);
}

/** 값이 r 인 자리를 따라 한 바퀴씩 이음 (marching squares) */
function trace(far, w, h, r) {
  const next = new Map(); // 변 → 다음 변
  const at = (i, j) => far[j * w + i] < r;
  const [across, down] = [(i, j) => (j * w + i) * 2, (i, j) => (j * w + i) * 2 + 1]; // 가로 변, 세로 변
  for (let j = 0; j < h - 1; j += 1) {
    for (let i = 0; i < w - 1; i += 1) {
      const [T, R, B, L] = [across(i, j), down(i + 1, j), across(i, j + 1), down(i, j)];
      const kind = at(i, j) * 8 + at(i + 1, j) * 4 + at(i + 1, j + 1) * 2 + at(i, j + 1) * 1;
      const pairs = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[R, T]], 5: [[L, B], [R, T]], 6: [[B, T]], 7: [[L, T]], 8: [[T, L]], 9: [[T, B]], 10: [[T, L], [B, R]], 11: [[T, R]], 12: [[R, L]], 13: [[R, B]], 14: [[B, L]] }[kind];
      pairs?.forEach(([a, b]) => next.set(a, b));
    }
  }
  const point = (edge) => {
    const [i, j] = [(edge >> 1) % w, Math.floor((edge >> 1) / w)];
    const a = far[j * w + i];
    const b = edge & 1 ? far[(j + 1) * w + i] : far[j * w + i + 1];
    const t = (r - a) / (b - a);
    return edge & 1 ? [i, j + t] : [i + t, j];
  };
  const loops = [];
  while (next.size) {
    const loop = [];
    let edge = next.keys().next().value;
    while (next.has(edge)) { loop.push(point(edge)); const to = next.get(edge); next.delete(edge); edge = to; }
    loops.push(loop);
  }
  return loops;
}

/** 모양을 지키면서 점 줄이기 (Douglas–Peucker, 닫힌 선) */
function thin(loop, tolerance) {
  let far = 0;
  loop.forEach((p, i) => { if (Math.hypot(p[0] - loop[0][0], p[1] - loop[0][1]) > Math.hypot(loop[far][0] - loop[0][0], loop[far][1] - loop[0][1])) far = i; });
  const half = (list) => {
    const keep = new Uint8Array(list.length);
    keep[0] = keep[list.length - 1] = 1;
    const todo = [[0, list.length - 1]];
    while (todo.length) {
      const [a, b] = todo.pop();
      const [ax, ay] = list[a];
      const [dx, dy] = [list[b][0] - ax, list[b][1] - ay];
      const long = Math.hypot(dx, dy) || 1;
      let [best, at] = [tolerance, -1];
      for (let i = a + 1; i < b; i += 1) { const d = Math.abs((list[i][0] - ax) * dy - (list[i][1] - ay) * dx) / long; if (d > best) [best, at] = [d, i]; }
      if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return list.filter((_, i) => keep[i]);
  };
  return [...half(loop.slice(0, far + 1)).slice(0, -1), ...half([...loop.slice(far), loop[0]]).slice(0, -1)];
}
