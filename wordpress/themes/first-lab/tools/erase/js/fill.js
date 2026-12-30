// 모델은 작게(256·512칸) 그려 주므로 큰 사진에 그대로 붙이면 뿌옇다. 바탕은 모델 것을 쓰고, 잔결(모래·풀·종이 결)은 사진의 닮은 데서 옮겨 심음
import { grow } from './area.js';

const [BLOCK, STEP] = [14, 10]; // 옮겨 심는 조각의 크기와 간격 (작은 그림의 칸). 겹친 만큼 섞음
const TRIES = 260;
const FAR = 26; // 색이 이만큼 다르면 결을 거의 안 옮김

/**
 * big: 네모 자리의 원래 사진(RGBA, side×side), small: 그것을 n×n 으로 줄인 것(RGBA), out: 모델이 그린 것(RGB 0~255, 세 판이 차례로), hole: 지울 칸(n×n)
 * → 고칠 부분만 { x, y, w, h, data(RGBA) }. 지울 곳 밖은 원래 점 그대로
 */
export function fillIn({ big, side, small, out, hole, n }) {
  const scale = side / n;
  const soft = blur(hole, n);
  const base = new Float32Array(n * n * 3); // 지울 곳은 모델 것, 밖은 원래 것
  const plain = new Float32Array(n * n * 3);
  for (let i = 0; i < n * n; i += 1) for (let c = 0; c < 3; c += 1) { plain[i * 3 + c] = small[i * 4 + c]; base[i * 3 + c] = small[i * 4 + c] * (1 - soft[i]) + out[c * n * n + i] * soft[i]; }
  const box = boundsOf(soft, n);
  const [x0, y0] = [box.x0, box.y0].map((v) => Math.max(0, Math.floor((v - 1) * scale)));
  const [x1, y1] = [box.x1, box.y1].map((v) => Math.min(side, Math.ceil((v + 1) * scale)));
  const [w, h] = [x1 - x0, y1 - y0];
  const grain = scale > 1.1 ? grainOf({ big, side, plain, base, soft, hole, n, scale, x0, y0, w, h }) : null;
  const data = new Uint8ClampedArray(w * h * 4);
  const [at, was, a] = [new Float32Array(3), new Float32Array(3), new Float32Array(1)];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [from, to] = [((y + y0) * side + x + x0) * 4, (y * w + x) * 4];
      const [sx, sy] = [(x + x0 + 0.5) / scale - 0.5, (y + y0 + 0.5) / scale - 0.5];
      look(soft, n, 1, sx, sy, a);
      const share = a[0] * a[0] * (3 - 2 * a[0]);
      data[to + 3] = 255;
      if (!share) { for (let c = 0; c < 3; c += 1) data[to + c] = big[from + c]; continue; }
      look(base, n, 3, sx, sy, at);
      const known = 1 - share;
      if (known) look(plain, n, 3, sx, sy, was);
      for (let c = 0; c < 3; c += 1) {
        const own = known ? big[from + c] - was[c] : 0;
        const sown = grain ? grain[(y * w + x) * 3 + c] : 0;
        data[to + c] = at[c] + own * known + sown * share;
      }
    }
  }
  return { x: x0, y: y0, w, h, data };
}

/** 지울 곳에 심을 잔결. 원래 사진에서 '줄였다 다시 키운 것'을 뺀 나머지가 잔결 */
function grainOf({ big, side, plain, base, soft, hole, n, scale, x0, y0, w, h }) {
  const sum = new Float32Array(w * h * 3);
  const weight = new Float32Array(w * h);
  const bad = countIn(grow(hole, n, 1), n); // 지울 곳이 섞인 조각은 못 씀
  const free = (x, y) => x >= 0 && y >= 0 && x + BLOCK <= n && y + BLOCK <= n && !bad(x, y, BLOCK);
  const need = countIn(soft.map((v) => (v > 0 ? 1 : 0)), n);
  const spots = [];
  for (let y = 0; y + BLOCK <= n; y += 4) for (let x = 0; x + BLOCK <= n; x += 4) if (free(x, y)) spots.push([x, y]);
  if (!spots.length) return null;
  const random = dice();
  const found = new Map(); // 조각 자리 → 고른 데와의 거리
  const was = new Float32Array(3);
  const last = n - BLOCK;
  const places = Array.from({ length: Math.ceil(last / STEP) + 1 }, (_, i) => Math.min(last, i * STEP));
  for (const by of places) {
    for (const bx of places) {
      if (!need(bx, by, BLOCK)) continue;
      let best = { cost: Infinity };
      const attempt = (x, y, favor) => { if (!free(x, y)) return; const cost = gap(base, plain, n, bx, by, x, y, best.cost / favor) * favor; if (cost < best.cost) best = { cost, dx: x - bx, dy: y - by }; };
      for (const near of [[bx - STEP, by], [bx, by - STEP], [bx - STEP, by - STEP], [bx + STEP, by - STEP]]) { const it = found.get(near.join()); if (it) attempt(bx + it.dx, by + it.dy, 0.8); } // 옆 조각과 이어지면 결이 안 끊김
      for (let i = 0; i < TRIES; i += 1) { const [x, y] = spots[Math.floor(random() * spots.length)]; attempt(x, y, 1); }
      if (best.cost === Infinity) continue;
      found.set([bx, by].join(), best);
      const keep = Math.exp(-best.cost / (FAR * FAR));
      const [ox, oy] = [Math.round(best.dx * scale), Math.round(best.dy * scale)];
      const [left, top] = [Math.max(x0, Math.floor(bx * scale)), Math.max(y0, Math.floor(by * scale))];
      const [right, bottom] = [Math.min(x0 + w, Math.ceil((bx + BLOCK) * scale)), Math.min(y0 + h, Math.ceil((by + BLOCK) * scale))];
      for (let y = top; y < bottom; y += 1) {
        const wy = ramp((y + 0.5) / scale - by);
        for (let x = left; x < right; x += 1) {
          const [fx, fy] = [x + ox, y + oy];
          if (fx < 0 || fy < 0 || fx >= side || fy >= side) continue;
          const much = wy * ramp((x + 0.5) / scale - bx);
          if (!much) continue;
          look(plain, n, 3, (fx + 0.5) / scale - 0.5, (fy + 0.5) / scale - 0.5, was);
          const to = (y - y0) * w + x - x0;
          for (let c = 0; c < 3; c += 1) sum[to * 3 + c] += (big[(fy * side + fx) * 4 + c] - was[c]) * much * keep;
          weight[to] += much;
        }
      }
    }
  }
  for (let i = 0; i < weight.length; i += 1) if (weight[i]) for (let c = 0; c < 3; c += 1) sum[i * 3 + c] /= weight[i];
  return sum;
}
const ramp = (at) => Math.max(0, Math.min(1, at / (BLOCK - STEP), (BLOCK - at) / (BLOCK - STEP)));
/** 두 조각의 색 차이 (제곱의 평균). most 를 넘으면 그만 셈 */
function gap(base, plain, n, bx, by, x, y, most) {
  const count = (BLOCK / 2) ** 2 * 3;
  let sum = 0;
  for (let j = 0; j < BLOCK; j += 2) {
    for (let i = 0; i < BLOCK; i += 2) {
      const [p, q] = [((by + j) * n + bx + i) * 3, ((y + j) * n + x + i) * 3];
      for (let c = 0; c < 3; c += 1) sum += (base[p + c] - plain[q + c]) ** 2;
    }
    if (sum / count > most) return Infinity;
  }
  return sum / count;
}

/** 칸 사이를 부드럽게 이어 읽음 */
function look(from, n, depth, x, y, to) {
  const [cx, cy] = [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
  const [i, j] = [Math.min(n - 2, Math.floor(cx)), Math.min(n - 2, Math.floor(cy))];
  const [u, v] = [cx - i, cy - j];
  const at = (j * n + i) * depth;
  const down = n * depth;
  for (let c = 0; c < depth; c += 1) to[c] = (from[at + c] * (1 - u) + from[at + depth + c] * u) * (1 - v) + (from[at + down + c] * (1 - u) + from[at + down + depth + c] * u) * v;
}
/** 지울 곳은 1, 가장자리 두 칸에 걸쳐 0 으로 */
function blur(hole, n) {
  const out = Float32Array.from(hole);
  for (const [r, share] of [[1, 0.66], [2, 0.33]]) { const wide = grow(hole, n, r); for (let i = 0; i < out.length; i += 1) if (!out[i] && wide[i]) out[i] = share; }
  return out;
}
function boundsOf(values, n) {
  const box = { x0: n, y0: n, x1: 0, y1: 0 };
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (values[y * n + x]) Object.assign(box, { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x + 1), y1: Math.max(box.y1, y + 1) });
  return box;
}
/** 네모 안에 든 수를 바로 세는 표 */
function countIn(mask, n) {
  const sum = new Int32Array((n + 1) * (n + 1));
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) sum[(y + 1) * (n + 1) + x + 1] = mask[y * n + x] + sum[y * (n + 1) + x + 1] + sum[(y + 1) * (n + 1) + x] - sum[y * (n + 1) + x];
  return (x, y, size) => sum[(y + size) * (n + 1) + x + size] - sum[y * (n + 1) + x + size] - sum[(y + size) * (n + 1) + x] + sum[y * (n + 1) + x];
}
/** 늘 같은 차례로 나오는 난수 (같은 사진이면 같은 결과) */
function dice(seed = 7) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
