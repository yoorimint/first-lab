// 모델은 작게(256·512칸) 그려 주므로 큰 사진에 그대로 붙이면 뿌옇다. 바탕은 모델 것을 쓰고, 잔결(모래·풀·종이 결)은 사진의 닮은 데서 옮겨 심음
import { grow } from './area.js';

const [BLOCK, STEP] = [14, 10]; // 옮겨 심는 조각의 크기와 간격 (작은 그림의 칸). 겹친 만큼 섞음
const TRIES = 600;
const NEAR = 0.4; // 가까운 데 (네모 한 변의 몫)
const FAR = 45; // 색이 이만큼 다르면 결을 거의 안 옮김
const SAMPLES = 12;
const BROAD = 3; // 바탕색으로 칠 둘레 (칸). 이보다 잔 것은 사진의 닮은 데서 가져옴
const EDGE = 10; // 바탕의 밝기가 이만큼 갈리면 무늬를 덜 옮김

/**
 * big: 네모 자리의 원래 사진(RGBA, side×side), small: 그것을 n×n 으로 줄인 것(RGBA), out: 모델이 그린 것(RGB 0~255, 세 판이 차례로), hole: 지울 칸(n×n), wait: 아직 안 지운 다른 칸
 * → 고칠 부분만 { x, y, w, h, data(RGBA) }. 지울 곳 밖은 원래 점 그대로
 */
export function fillIn({ big, side, small, out, hole: painted, wait, n }) {
  const scale = side / n;
  const hole = spill(painted, small, out, n);
  level(out, small, hole, wait, n);
  const soft = blur(hole, n);
  const base = new Float32Array(n * n * 3); // 지울 곳은 모델 것, 밖은 원래 것
  const plain = new Float32Array(n * n * 3);
  for (let i = 0; i < n * n; i += 1) for (let c = 0; c < 3; c += 1) { plain[i * 3 + c] = small[i * 4 + c]; base[i * 3 + c] = small[i * 4 + c] * (1 - soft[i]) + out[c * n * n + i] * soft[i]; }
  const box = boundsOf(soft, n);
  const [x0, y0] = [box.x0, box.y0].map((v) => Math.max(0, Math.floor((v - 1) * scale)));
  const [x1, y1] = [box.x1, box.y1].map((v) => Math.min(side, Math.ceil((v + 1) * scale)));
  const [w, h] = [x1 - x0, y1 - y0];
  const grain = scale > 1.1 ? grainOf({ big, side, plain, base, soft, hole, wait, n, scale, x0, y0, w, h }) : null;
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

const [LEFT, SAME] = [30, 24];
/** 덜 칠한 테두리까지 지움. 칠한 데와 색이 이어지는데(SAME) 모델은 다른 색을 그린(LEFT) 칸만. 옆에 있는 남의 물건은 색이 안 이어져서 안 건드림 */
function spill(painted, small, out, n) {
  const hole = Uint8Array.from(painted);
  let edge = [];
  for (let i = 0; i < hole.length; i += 1) if (hole[i]) edge.push(i);
  for (let ring = 0; ring < 3; ring += 1) {
    const next = [];
    for (const i of edge) {
      const [x, y] = [i % n, Math.floor(i / n)];
      for (const [p, q] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const j = q * n + p;
        if (p < 0 || q < 0 || p >= n || q >= n || hole[j]) continue;
        const far = (get) => Math.max(...[0, 1, 2].map((c) => Math.abs(small[j * 4 + c] - get(c))));
        if (far((c) => small[i * 4 + c]) < SAME && far((c) => out[c * n * n + j]) > LEFT) { hole[j] = 1; next.push(j); }
      }
    }
    edge = next;
  }
  return hole;
}

const SHIFT = 14; // 이보다 많이 다른 테두리는 밝기 차이가 아니라 딴 물건
const TURNS = 160;
/** 모델이 그린 것은 둘레보다 조금 밝거나 어두워서 매끈한 바닥에 네모 자국이 비침. 테두리의 밝기 차이를 안쪽으로 고르게 퍼뜨려 뺌 (out 을 고침) */
function level(out, small, hole, wait, n) {
  const all = n * n;
  const wide = grow(hole, n, 1);
  const rim = []; // 테두리에서 둘레와 바로 견줄 수 있는 칸
  const inside = [];
  for (let i = 0; i < all; i += 1) {
    if (hole[i]) inside.push(i);
    else if (wide[i] && !wait[i] && [0, 1, 2].every((c) => Math.abs(small[i * 4 + c] - out[c * all + i]) < SHIFT)) rim.push(i);
  }
  if (!rim.length) return;
  const open = new Uint8Array(all);
  for (const i of [...rim, ...inside]) open[i] = 1;
  for (let c = 0; c < 3; c += 1) {
    const gap = new Float32Array(all);
    let mean = 0;
    for (const i of rim) { gap[i] = small[i * 4 + c] - out[c * all + i]; mean += gap[i] / rim.length; }
    for (const i of inside) gap[i] = mean;
    for (let turn = 0; turn < TURNS; turn += 1) {
      for (let k = 0; k < inside.length; k += 1) {
        const i = inside[turn % 2 ? inside.length - 1 - k : k];
        const x = i % n;
        let [sum, count] = [0, 0];
        if (x > 0 && open[i - 1]) { sum += gap[i - 1]; count += 1; }
        if (x < n - 1 && open[i + 1]) { sum += gap[i + 1]; count += 1; }
        if (i >= n && open[i - n]) { sum += gap[i - n]; count += 1; }
        if (i < all - n && open[i + n]) { sum += gap[i + n]; count += 1; }
        if (count) gap[i] += 1.8 * (sum / count - gap[i]);
      }
    }
    for (const i of inside) out[c * all + i] += gap[i];
    for (const i of rim) out[c * all + i] += gap[i];
  }
}

/** 지울 곳에 심을 잔결. 원래 사진에서 '줄였다 다시 키운 것'을 뺀 나머지가 잔결 */
function grainOf({ big, side, plain, base, soft, hole, wait, n, scale, x0, y0, w, h }) {
  const sum = new Float32Array(w * h * 3);
  const weight = new Float32Array(w * h);
  const bad = countIn(grow(hole.map((v, i) => v || wait[i]), n, 2), n); // 지울 것이 섞인 조각은 못 씀
  const free = (x, y) => x >= 0 && y >= 0 && x + BLOCK <= n && y + BLOCK <= n && !bad(x, y, BLOCK);
  const need = countIn(soft.map((v) => (v > 0 ? 1 : 0)), n);
  const spots = [];
  for (let y = 0; y + BLOCK <= n; y += 4) for (let x = 0; x + BLOCK <= n; x += 4) if (free(x, y)) spots.push([x, y]);
  if (!spots.length) return null;
  const random = dice();
  const [flat, ground] = [broad(plain, n), broad(base, n)];
  const [bend, bent] = [moments(ground, n), moments(flat, n)];
  const [whole, all] = [moments(base, n), moments(plain, n)];
  const fine = (sigma, slope) => Math.sqrt(Math.max(0, sigma * sigma - slope * slope)); // 완만한 바탕을 뺀 잔무늬
  const of = (x, y) => { const [mean, sigma] = whole(x, y); const slope = bend(x, y)[1]; return [mean, sigma, fine(sigma, slope), slope]; };
  const there = (x, y) => { const [mean, sigma] = all(x, y); return [mean, sigma, fine(sigma, bent(x, y)[1])]; };
  const [was, low, mine, soil] = [new Float32Array(3), new Float32Array(3), new Float32Array(3), new Float32Array(3)];
  const [busy, spot] = [new Float32Array(1), new Float32Array(3)];
  const lively = new Float32Array(n * n); // 모델이 그린 것에서 무늬가 많은 자리
  { const rough = broad(base.map((v, i) => Math.abs(v - ground[i])), n); for (let i = 0; i < lively.length; i += 1) lively[i] = (rough[i * 3] + rough[i * 3 + 1] + rough[i * 3 + 2]) / 3; }
  /** 조각 하나의 잔결이 보통 얼마나 센지. 드문드문 재 봄 */
  const levelOf = (left, top) => {
    const all = [];
    for (let j = 0.5; j < SAMPLES; j += 1) for (let i = 0.5; i < SAMPLES; i += 1) {
      const [x, y] = [left + (i * BLOCK * scale) / SAMPLES, top + (j * BLOCK * scale) / SAMPLES].map((v) => Math.min(side - 1, Math.floor(v)));
      look(plain, n, 3, (x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5, spot);
      all.push(Math.abs(big[(y * side + x) * 4 + 1] - spot[1]));
    }
    return all.sort((p, q) => p - q)[Math.floor(all.length / 2)]; // 가운데 값: 줄 하나가 지나가도 안 커짐
  };
  const found = new Map(); // 조각 자리 → 고른 데와의 거리
  const last = n - BLOCK;
  const places = Array.from({ length: Math.ceil(last / STEP) + 1 }, (_, i) => Math.min(last, i * STEP));
  for (const by of places) {
    for (const bx of places) {
      if (!need(bx, by, BLOCK)) continue;
      let best = { cost: Infinity };
      const own = of(bx, by);
      const attempt = (x, y, favor) => {
        if (!free(x, y)) return;
        const { cost, trust } = gap(base, plain, n, own, there(x, y), bx, by, x, y);
        if (cost * favor < best.cost) best = { cost: cost * favor, trust, dx: x - bx, dy: y - by };
      };
      for (const near of [[bx - STEP, by], [bx, by - STEP], [bx - STEP, by - STEP], [bx + STEP, by - STEP]]) { const it = found.get(near.join()); if (it) attempt(bx + it.dx, by + it.dy, 0.8); } // 옆 조각과 이어지면 결이 안 끊김
      for (let i = 0; i < TRIES; i += 1) { // 반은 가까운 데서, 반은 아무 데서
        const [x, y] = i % 2 ? spots[Math.floor(random() * spots.length)] : [bx, by].map((v) => Math.round(v + (random() - 0.5) * NEAR * n));
        attempt(x, y, 1);
      }
      if (best.cost === Infinity) continue;
      found.set([bx, by].join(), best);
      const loose = clip(2 - own[3] / EDGE) * clip((own[2] - 3) / 5); // 1 이면 무늬까지 옮김. 하늘과 땅이 갈리는 데나 매끈한 데서는 모델이 그린 모양을 따름
      const [ox, oy] = [Math.round(best.dx * scale), Math.round(best.dy * scale)];
      const level = levelOf((bx + best.dx) * scale, (by + best.dy) * scale);
      const usual = 4 + 3 * level; // 고른 조각의 잔결보다 훨씬 센 것은 결이 아니라 물건의 테두리. 옮기면 없던 줄이 생김
      const keep = best.trust * clip(level / 1.5); // 잔결이 없는 그림·매끈한 물건에서는 옮길 것이 없음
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
          look(flat, n, 3, (fx + 0.5) / scale - 0.5, (fy + 0.5) / scale - 0.5, low);
          look(base, n, 3, (x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5, mine);
          look(ground, n, 3, (x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5, soil);
          const to = (y - y0) * w + x - x0;
          look(lively, n, 1, (x + 0.5) / scale - 0.5, (y + 0.5) / scale - 0.5, busy);
          const most = usual + 2.5 * busy[0];
          for (let c = 0; c < 3; c += 1) {
            const bit = Math.max(-most, Math.min(most, big[(fy * side + fx) * 4 + c] - was[c]));
            sum[to * 3 + c] += (bit + loose * (was[c] - low[c] + soil[c] - mine[c])) * much * keep;
          }
          weight[to] += much;
        }
      }
    }
  }
  for (let i = 0; i < weight.length; i += 1) if (weight[i] > 1) for (let c = 0; c < 3; c += 1) sum[i * 3 + c] /= weight[i];
  return sum;
}
/** 둘레 BROAD 칸의 평균 */
function broad(from, n) {
  const pass = (source, stride, jump) => {
    const to = new Float32Array(source.length);
    for (let line = 0; line < n; line += 1) for (let c = 0; c < 3; c += 1) {
      const at = (i) => (line * jump + Math.min(n - 1, Math.max(0, i)) * stride) * 3 + c;
      let sum = 0;
      for (let i = -BROAD; i <= BROAD; i += 1) sum += source[at(i)];
      for (let i = 0; i < n; i += 1) { to[at(i)] = sum / (2 * BROAD + 1); sum += source[at(i + BROAD + 1)] - source[at(i - BROAD)]; }
    }
    return to;
  };
  return pass(pass(from, 1, n), n, 1);
}
const clip = (v) => Math.max(0, Math.min(1, v));
const ramp = (at) => clip(Math.min(at, BLOCK - at) / (BLOCK - STEP));
/** 두 조각이 얼마나 다른지. 색의 평균, 거칠기, 무늬, 떨어진 거리를 따로 봄 (색만 견주면 거친 곳에 늘 매끈한 조각이 뽑힘) */
function gap(base, plain, n, [ma, sa, fa], [mb, sb, fb], bx, by, x, y) {
  let sum = 0;
  for (let j = 0; j < BLOCK; j += 2) {
    for (let i = 0; i < BLOCK; i += 2) {
      const [p, q] = [((by + j) * n + bx + i) * 3, ((y + j) * n + x + i) * 3];
      for (let c = 0; c < 3; c += 1) sum += (base[p + c] - plain[q + c]) ** 2;
    }
  }
  const whole = sum / ((BLOCK / 2) ** 2 * 3);
  const [tone, rough] = [(ma - mb) ** 2, (sa - sb) ** 2];
  const shape = Math.max(0, whole - tone - rough);
  const away = (Math.abs(by - y) * 3 + Math.abs(bx - x)) / n;
  const extra = Math.max(0, fb - fa * 1.3 - 2) ** 2; // 매끈해야 할 자리에 없던 무늬가 생기는 만큼
  return { cost: tone + 3 * rough + shape / 2 + 6 * extra + 700 * away, trust: Math.exp(-(tone + 3 * rough + shape / 4) / (FAR * FAR) - extra / 20) };
}
/** 조각의 밝기 평균과 거칠기를 바로 아는 표 */
function moments(from, n) {
  const [one, two] = [new Float64Array((n + 1) * (n + 1)), new Float64Array((n + 1) * (n + 1))];
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const at = (y * n + x) * 3;
    const v = (from[at] + from[at + 1] + from[at + 2]) / 3;
    const to = (y + 1) * (n + 1) + x + 1;
    for (const [sum, add] of [[one, v], [two, v * v]]) sum[to] = add + sum[to - n - 1] + sum[to - 1] - sum[to - n - 2];
  }
  const inside = (sum, x, y) => (sum[(y + BLOCK) * (n + 1) + x + BLOCK] - sum[y * (n + 1) + x + BLOCK] - sum[(y + BLOCK) * (n + 1) + x] + sum[y * (n + 1) + x]) / (BLOCK * BLOCK);
  return (x, y) => { const mean = inside(one, x, y); return [mean, Math.sqrt(Math.max(0, inside(two, x, y) - mean * mean))]; };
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
/** 지울 곳은 1, 바로 옆 칸에서 절반, 그 밖은 0 */
function blur(hole, n) {
  const out = Float32Array.from(hole);
  const wide = grow(hole, n, 1);
  for (let i = 0; i < out.length; i += 1) if (!out[i] && wide[i]) out[i] = 0.5;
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
