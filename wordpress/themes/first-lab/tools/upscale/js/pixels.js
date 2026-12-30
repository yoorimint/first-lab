// 점 계산 (화면 없음). 그림은 { data, width, height } (RGBA)

/* ---------- 비치는 그림 ---------- */
const SURE = 32; // 이보다 비치는 점은 색을 믿지 않고 옆의 색을 씀
/** 비치는 곳까지 가장 가까운 색을 번지게 함. 흰 바탕에 놓고 다듬으면 가장자리에 흰 테가 생김 */
export function spread({ data, width, height }) {
  const out = new Uint8ClampedArray(data);
  const known = new Uint8Array(width * height);
  let edge = [];
  for (let i = 0; i < known.length; i += 1) if (data[i * 4 + 3] >= SURE) { known[i] = 1; edge.push(i); }
  if (!edge.length) return { data: out.fill(255), width, height };
  while (edge.length) {
    const next = [];
    for (const i of edge) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= known.length || known[j]) continue;
        known[j] = 1;
        out.copyWithin(j * 4, i * 4, i * 4 + 3);
        next.push(j);
      }
    }
    edge = next;
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return { data: out, width, height };
}
/** 얼마나 비치는지만 회색 그림으로. 이것도 다듬어야 바깥선이 계단지지 않음 */
export function maskOf({ data, width, height }) {
  const out = new Uint8ClampedArray(data.length).fill(255);
  for (let i = 0; i < data.length; i += 4) out[i] = out[i + 1] = out[i + 2] = data[i + 3];
  return { data: out, width, height };
}
/** 다듬은 색에 다듬은 비침을 씌움. 거의 없음·거의 다는 딱 떨어지게 */
export function wear(color, mask) {
  for (let i = 0; i < color.data.length; i += 4) color.data[i + 3] = Math.max(0, Math.min(255, (mask.data[i] - 10) * (255 / 235)));
  return color;
}

/** 다듬은 그림의 색을 원래 색에 맞춤. small: 다듬은 것을 원래 크기로 줄인 것. 모델이 로고의 검정을 푸르게 바꾸는 일이 있음 */
export function keepColor(big, small, source) {
  const { width, height } = source;
  const gap = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) if (source.data[i * 4 + 3] > 127 && small.data[i * 4 + 3] > 127) for (let c = 0; c < 3; c += 1) gap[i * 3 + c] = source.data[i * 4 + c] - small.data[i * 4 + c];
  const at = (x, y, c) => gap[(Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 3 + c];
  const calm = Float32Array.from(gap, (_, n) => { const [c, i] = [n % 3, Math.floor(n / 3)]; let s = 0; for (let y = -1; y <= 1; y += 1) for (let x = -1; x <= 1; x += 1) s += at((i % width) + x, Math.floor(i / width) + y, c); return s / 9; }); // 자잘한 얼룩까지 되살리지 않게 둘레와 섞음
  const [kx, ky] = [width / big.width, height / big.height];
  for (let y = 0; y < big.height; y += 1) {
    const sy = Math.max(0, Math.min(height - 1, (y + 0.5) * ky - 0.5));
    const [y0, y1] = [Math.floor(sy), Math.min(height - 1, Math.floor(sy) + 1)];
    for (let x = 0; x < big.width; x += 1) {
      const sx = Math.max(0, Math.min(width - 1, (x + 0.5) * kx - 0.5));
      const [x0, x1] = [Math.floor(sx), Math.min(width - 1, Math.floor(sx) + 1)];
      const [fx, fy, to] = [sx - x0, sy - y0, (y * big.width + x) * 4];
      for (let c = 0; c < 3; c += 1) big.data[to + c] += (calm[(y0 * width + x0) * 3 + c] * (1 - fx) + calm[(y0 * width + x1) * 3 + c] * fx) * (1 - fy) + (calm[(y1 * width + x0) * 3 + c] * (1 - fx) + calm[(y1 * width + x1) * 3 + c] * fx) * fy;
    }
  }
  return big;
}

/* ---------- 이미 늘린 사진 ---------- */
const [BIT, ACROSS] = [240, 5]; // 가로세로 다섯 곳에서 이만한 조각을 봄
/** 줄였다 되늘려도 잃는 것이 없으면, 점 수만 많고 내용은 그보다 작은 사진임. 몇 배로 퍼졌는지 셈 (1 = 안 퍼짐) */
export function loosenessOf({ data, width, height }) {
  const [w, h] = [Math.min(BIT, width), Math.min(BIT, height)];
  if (Math.min(w, h) < 48) return 1;
  const spots = [];
  for (let j = 0; j < ACROSS; j += 1) for (let i = 0; i < ACROSS; i += 1) {
    const [x0, y0] = [Math.floor(((width - w) * i) / (ACROSS - 1)), Math.floor(((height - h) * j) / (ACROSS - 1))];
    const light = new Float32Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const p = ((y0 + y) * width + x0 + x) * 4; light[y * w + x] = data[p] * 0.3 + data[p + 1] * 0.59 + data[p + 2] * 0.11; }
    const mean = light.reduce((a, b) => a + b, 0) / light.length;
    spots.push({ light, spread: Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length) });
  }
  if (Math.max(...spots.map((s) => s.spread)) < 6) return 1; // 밋밋한 그림은 알 수 없음
  let loose = 1;
  for (const k of [2, 3, 4, 6]) { if (spots.some(({ light, spread: own }) => lostAt(light, w, h, k) > Math.max(1.2, own * 0.03))) break; loose = k; }
  return loose;
}
/** 1/k 로 줄였다 되늘린 것과 원래의 차이 (제곱평균) */
function lostAt(light, w, h, k) {
  const [cols, rows] = [Math.floor(w / k), Math.floor(h / k)];
  const small = new Float32Array(cols * rows);
  for (let y = 0; y < rows * k; y += 1) for (let x = 0; x < cols * k; x += 1) small[Math.floor(y / k) * cols + Math.floor(x / k)] += light[y * w + x] / (k * k);
  let sum = 0;
  let count = 0;
  for (let y = k; y < (rows - 1) * k; y += 1) for (let x = k; x < (cols - 1) * k; x += 1) {
    const [u, v] = [(x + 0.5) / k - 0.5, (y + 0.5) / k - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b, at] = [u - i, v - j, j * cols + i];
    const back = (small[at] * (1 - a) + small[at + 1] * a) * (1 - b) + (small[at + cols] * (1 - a) + small[at + cols + 1] * a) * b;
    sum += (back - light[y * w + x]) ** 2;
    count += 1;
  }
  return count ? Math.sqrt(sum / count) : 0;
}

/* ---------- 글자 ---------- */
const lightOf = (data, i) => (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
const smooth = (from, to, v) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
/** 글자와 바탕을 가장 잘 가르는 밝기 (오츠) */
export function splitAt(counts) {
  let [all, sum] = [0, 0];
  counts.forEach((n, i) => { all += n; sum += n * i; });
  let [best, from, to, left, leftSum] = [-1, counts.length >> 1, counts.length >> 1, 0, 0];
  counts.forEach((n, i) => {
    left += n; leftSum += n * i;
    if (!left || left === all) return;
    const gap = left * (all - left) * (leftSum / left - (sum - leftSum) / (all - left)) ** 2;
    if (gap > best * 1.0001) [best, from] = [gap, i];
    if (gap > best * 0.9999) to = i; // 사이가 비었으면 그 가운데
  });
  return ((from + to) / 2 + 1) / counts.length;
}
/** 바탕의 밝기를 칸마다 재어 사이를 메움. 그늘진 종이도 고르게 */
function paperOf(light, width, height) {
  const cell = Math.max(8, Math.round(Math.max(width, height) / 24));
  const [across, down] = [Math.ceil(width / cell), Math.ceil(height / cell)];
  const high = (list, share) => list.sort((a, b) => a - b)[Math.floor((list.length - 1) * share)];
  const raw = Float32Array.from({ length: across * down }, (_, n) => {
    const [cx, cy] = [(n % across) * cell, Math.floor(n / across) * cell];
    const list = [];
    const step = Math.max(1, Math.floor(cell / 14));
    for (let y = cy; y < Math.min(height, cy + cell); y += step) for (let x = cx; x < Math.min(width, cx + cell); x += step) list.push(light[y * width + x]);
    return high(list, 0.8);
  });
  const least = high([...raw], 0.8) * 0.5; // 사진처럼 통째로 어두운 칸까지 하얗게 만들지 않게
  const at = (x, y) => raw[Math.min(down - 1, Math.max(0, y)) * across + Math.min(across - 1, Math.max(0, x))];
  const calm = Float32Array.from(raw, (_, n) => { let s = 0; for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) s += at((n % across) + i, Math.floor(n / across) + j); return Math.max(least, s / 9); });
  return (x, y) => {
    const [gx, gy] = [Math.min(across - 1, Math.max(0, x / cell - 0.5)), Math.min(down - 1, Math.max(0, y / cell - 0.5))];
    const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
    const [x1, y1, fx, fy] = [Math.min(across - 1, x0 + 1), Math.min(down - 1, y0 + 1), gx - x0, gy - y0];
    return (calm[y0 * across + x0] * (1 - fx) + calm[y0 * across + x1] * fx) * (1 - fy) + (calm[y1 * across + x0] * (1 - fx) + calm[y1 * across + x1] * fx) * fy;
  };
}
/** 키운 글자 사진의 번진 가장자리를 세우고 바탕을 고르게. 모양을 지어내지 않아 글자가 바뀌지 않음 */
export function crisp({ data, width, height }) {
  const size = width * height;
  const light = new Float32Array(size);
  let sum = 0;
  for (let i = 0; i < size; i += 1) { light[i] = lightOf(data, i * 4); sum += light[i]; }
  const dark = sum / size < 0.4; // 어두운 바탕에 밝은 글자
  if (dark) for (let i = 0; i < size; i += 1) light[i] = 1 - light[i];
  const paper = paperOf(light, width, height);
  const share = new Float32Array(size);
  const counts = new Array(128).fill(0);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const i = y * width + x; share[i] = Math.min(1.1, light[i] / Math.max(0.05, paper(x, y))); counts[Math.min(127, Math.floor(share[i] * 116))] += 1; }
  const cut = splitAt(counts) * (128 / 116) - 0.05; // 번진 만큼 굵어지지 않게 조금 어두운 쪽에서 가름
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < size; i += 1) {
    const page = smooth(cut - 0.13, cut + 0.13, share[i]);
    const want = page * (share[i] + (1 - share[i]) * 0.75) + (1 - page) * share[i] * 0.45;
    const move = (want - light[i]) * (dark ? -255 : 255); // 색은 두고 밝기만
    for (let c = 0; c < 3; c += 1) out[i * 4 + c] = data[i * 4 + c] + move;
    out[i * 4 + 3] = data[i * 4 + 3];
  }
  return { data: out, width, height };
}

/* ---------- 종이 ---------- */
const PER_CM = 118; // 300dpi
/** 종이로 뽑을 때 또렷한 크기 말 */
export function paperSay(width, height) {
  const [w, h] = [width / PER_CM, height / PER_CM];
  if (Math.min(w, h) < 2) return '';
  const say = (v) => (v < 10 ? Math.floor(v * 2) / 2 : Math.floor(v));
  const [short, long] = [Math.min(w, h), Math.max(w, h)];
  const known = short >= 28 && long >= 40 ? 'A3 종이만 한' : short >= 20 && long >= 28 ? 'A4 종이만 한' : short >= 10 && long >= 14 ? '엽서보다 큰' : short >= 8 && long >= 11 ? '사진관 작은 사진만 한' : '손바닥보다 작은';
  return `종이로 뽑으면 ${say(w)}×${say(h)}cm까지 또렷해요 (${known} 크기). 더 크게 뽑으면 흐려 보여요.`;
}
