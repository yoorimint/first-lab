// 사진 계산: 흑백 나누기, 큰 덩어리 찾기, 기울기 펴기. 화면 없이 검사할 수 있게 배열만 다룸
import { lineTable } from './lines.js';
// gray = { data: Uint8Array, width, height }, mask 도 같은 꼴 (1 = 잉크)

export function toGray({ data, width, height }) {
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  return { data: out, width, height };
}

/** 어두운 화면을 갈무리한 사진인가: 절반 넘는 점이 어두움 */
export function mostlyDark({ data }) {
  let dark = 0;
  for (const v of data) if (v < 110) dark++;
  return dark > data.length / 2;
}

/** 둘레보다 어두운 점만 잉크로 (그늘진 사진에서도 글자·선이 남음) */
export function inkOf({ data, width, height }, reach = Math.round(Math.max(width, height) / 60), darker = 0.86, least = 12) {
  const sum = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let line = 0;
    for (let x = 0; x < width; x++) {
      line += data[y * width + x];
      sum[(y + 1) * (width + 1) + x + 1] = sum[y * (width + 1) + x + 1] + line;
    }
  }
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const [top, bottom] = [Math.max(0, y - reach), Math.min(height, y + reach + 1)];
    for (let x = 0; x < width; x++) {
      const [left, right] = [Math.max(0, x - reach), Math.min(width, x + reach + 1)];
      const total = sum[bottom * (width + 1) + right] - sum[top * (width + 1) + right] - sum[bottom * (width + 1) + left] + sum[top * (width + 1) + left];
      const mean = total / ((bottom - top) * (right - left));
      out[y * width + x] = data[y * width + x] < mean * darker && mean - data[y * width + x] > least ? 1 : 0;
    }
  }
  return { data: out, width, height };
}

/** 이웃 아홉 점의 평균 (어두운 데서 찍은 사진의 자글자글한 점을 없앰) */
function soften({ data, width, height }) {
  const out = new Uint8Array(data);
  for (let y = 1; y < height - 1; y++) for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) out[i] = (data[i - width - 1] + data[i - width] + data[i - width + 1] + data[i - 1] + data[i] + data[i + 1] + data[i + width - 1] + data[i + width] + data[i + width + 1]) / 9;
  return { data: out, width, height };
}

/** 옅거나 흐린 선까지 잡는 잉크 */
export const faintInk = (gray, reach) => inkOf(soften(gray), reach, 0.95, 5);

/** 잉크를 한 점씩 두껍게 (끊긴 선 잇기) */
export function thicken({ data, width, height }) {
  const out = new Uint8Array(data);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) { const i = y * width + x; if (data[i - 1] || data[i + 1] || data[i - width] || data[i + width]) out[i] = 1; }
  return { data: out, width, height };
}

/** 이어진 덩어리마다 {left, top, right, bottom, count, corners: 네 귀퉁이에 가장 가까운 점 [왼위, 오위, 오아래, 왼아래], pixels: 점 번호들} */
export function blobs({ data, width, height }, smallest = 1) {
  const seen = new Uint8Array(data.length);
  const line = new Int32Array(data.length); // 찾은 차례대로 줄을 세움 → 덩어리 하나가 이어진 한 토막
  let end = 0;
  const found = [];
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || seen[start]) continue;
    const begin = end;
    line[end++] = start;
    seen[start] = 1;
    const b = { left: width, top: height, right: 0, bottom: 0, count: 0 };
    const best = [Infinity, -Infinity, -Infinity, Infinity];
    const corners = [];
    for (let now = begin; now < end; now++) {
      const i = line[now];
      const x = i % width;
      const y = (i - x) / width;
      b.count++;
      if (x < b.left) b.left = x;
      if (x > b.right) b.right = x;
      if (y < b.top) b.top = y;
      if (y > b.bottom) b.bottom = y;
      if (x + y < best[0]) { best[0] = x + y; corners[0] = { x, y }; }
      if (x - y > best[1]) { best[1] = x - y; corners[1] = { x, y }; }
      if (x + y > best[2]) { best[2] = x + y; corners[2] = { x, y }; }
      if (x - y < best[3]) { best[3] = x - y; corners[3] = { x, y }; }
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const n = ny * width + nx;
          if (nx >= 0 && nx < width && data[n] && !seen[n]) { seen[n] = 1; line[end++] = n; }
        }
      }
    }
    if (b.count >= smallest) found.push({ ...b, corners, pixels: line.subarray(begin, end) });
  }
  return found;
}

export const areaOf = (q) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p.x * n.y - n.x * p.y; }, 0)) / 2;

/** 표 선만: 표 자리(box)의 절반 넘게 뻗은 덩어리. 글자는 테두리와 떨어져 있어서 빠짐 */
export function linesOnly(ink, box) {
  const out = new Uint8Array(ink.data.length);
  for (const b of blobs(ink, 50)) if (b.right - b.left > (box.right - box.left) * 0.5 || b.bottom - b.top > (box.bottom - box.top) * 0.5) for (const i of b.pixels) out[i] = 1;
  return { ...ink, data: out };
}

/** 네 귀퉁이가 사각형다운가: 볼록하고, 마주 보는 변 길이가 크게 다르지 않음 */
export function isQuad(q) {
  const side = (a, b) => Math.hypot(q[a].x - q[b].x, q[a].y - q[b].y);
  const [top, right, bottom, left] = [side(0, 1), side(1, 2), side(2, 3), side(3, 0)];
  const turn = q.map((p, i) => { const [a, b] = [q[(i + 1) % 4], q[(i + 2) % 4]]; return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x); });
  return turn.every((t) => t > 0) && Math.min(top, bottom) > Math.max(top, bottom) * 0.55 && Math.min(left, right) > Math.max(left, right) * 0.55;
}

/** 표나 종이의 네 귀퉁이. kind: 'table' 선이 이어진 표, 'paper' 바닥보다 밝은 종이, 'none' 못 찾음(사진 전체) */
export function findCorners(gray) {
  const { width, height, data } = gray;
  const all = width * height;
  const faint = faintInk(gray);
  const byLines = [inkOf(gray), faint].map(lineTable).filter(Boolean).sort((a, b) => b.score - a.score)[0];
  if (byLines && isQuad(byLines.corners)) return { kind: 'table', corners: byLines.corners };
  // 줄이 몇 개 안 되는 표: 이어진 네모로 찾음. 진한 선만, 옅은 선까지, 끊긴 선도 이어서
  const frames = [inkOf(gray), faint, thicken(faint)].flatMap((ink) => blobs(ink, Math.min(width, height)))
    .filter((b) => { const box = (b.right - b.left) * (b.bottom - b.top); return box > all * 0.06 && b.count < box * 0.45 && isQuad(b.corners) && areaOf(b.corners) > box * 0.7; })
    .sort((a, b) => areaOf(b.corners) - areaOf(a.corners));
  // 책상과 종이의 경계도 네모난 선으로 보임 → 그 안에 네모가 또 있으면 안쪽이 표
  const [outer] = frames;
  const within = (f) => f.left > outer.left && f.right < outer.right && f.top > outer.top && f.bottom < outer.bottom && areaOf(f.corners) > areaOf(outer.corners) * 0.15 && areaOf(f.corners) < areaOf(outer.corners) * 0.92;
  const table = frames.find((f) => f !== outer && within(f)) ?? outer;
  if (table) return { kind: 'table', corners: table.corners };
  const cut = splitPoint(data);
  const bright = { width, height, data: data.map((v) => (v > cut ? 1 : 0)) };
  const paper = blobs(bright, all * 0.15).sort((a, b) => b.count - a.count)[0];
  if (paper && isQuad(paper.corners)) { const area = areaOf(paper.corners); if (area < all * 0.93 && paper.count > area * 0.75 && hasEdges(bright, paper.corners)) return { kind: 'paper', corners: paper.corners }; }
  return { kind: 'none', corners: [{ x: 0, y: 0 }, { x: width - 1, y: 0 }, { x: width - 1, y: height - 1 }, { x: 0, y: height - 1 }] };
}

/** 네 변이 진짜 종이 끝인가: 변마다 안쪽은 밝고 바깥은 어두움. 종이를 쥔 손까지 한 덩어리로 잡힌 네모를 거름 */
export function hasEdges({ data, width, height }, q) {
  const middle = { x: q.reduce((n, p) => n + p.x, 0) / 4, y: q.reduce((n, p) => n + p.y, 0) / 4 };
  const lit = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[Math.round(y) * width + Math.round(x)] === 1;
  return q.every((a, i) => {
    const b = q[(i + 1) % 4];
    let good = 0;
    for (let t = 1; t < 20; t++) {
      const p = { x: a.x + ((b.x - a.x) * t) / 20, y: a.y + ((b.y - a.y) * t) / 20 };
      const near = (k) => lit(Math.min(width - 1, Math.max(0, middle.x + (p.x - middle.x) * k)), Math.min(height - 1, Math.max(0, middle.y + (p.y - middle.y) * k)));
      const atRim = p.x < 4 || p.y < 4 || p.x > width - 5 || p.y > height - 5;
      if (near(0.94) && (atRim || !near(1.06))) good++;
    }
    return good >= 14;
  });
}

/** 밝기를 두 무리로 가르는 자리 (오츠) */
function splitPoint(data) {
  const count = new Float64Array(256);
  for (const v of data) count[v]++;
  let [sum, below, belowSum, best, at] = [0, 0, 0, 0, 128];
  for (let i = 0; i < 256; i++) sum += i * count[i];
  for (let i = 0; i < 256; i++) {
    below += count[i];
    belowSum += i * count[i];
    const above = data.length - below;
    if (!below || !above) continue;
    const gap = belowSum / below - (sum - belowSum) / above;
    if (below * above * gap * gap > best) { best = below * above * gap * gap; at = i; }
  }
  return at;
}

/** 매끈한 곡선(4차식)으로 다듬음. 곡선에서 튀는 데가 많으면 종이가 휜 것이 아니라 글자나 무늬를 따라간 것이라 null */
export function smooth(values) {
  const n = values.length;
  const at = (i) => (2 * i) / (n - 1) - 1;
  const fit = (use) => {
    const m = Array.from({ length: 5 }, () => new Array(6).fill(0));
    values.forEach((v, i) => { if (!use(v, i)) return; const p = [1, at(i), at(i) ** 2, at(i) ** 3, at(i) ** 4]; for (let r = 0; r < 5; r++) { for (let c = 0; c < 5; c++) m[r][c] += p[r] * p[c]; m[r][5] += p[r] * v; } });
    for (let c = 0; c < 5; c++) {
      if (Math.abs(m[c][c]) < 1e-9) return null;
      for (let r = 0; r < 5; r++) if (r !== c) { const k = m[r][c] / m[c][c]; for (let j = c; j < 6; j++) m[r][j] -= k * m[c][j]; }
    }
    const k = m.map((r, i) => r[5] / r[i]);
    return values.map((_, i) => k.reduce((s, a, p) => s + a * at(i) ** p, 0));
  };
  if (values.filter((v) => !Number.isNaN(v)).length < n * 0.9) return null;
  const first = fit((v) => !Number.isNaN(v));
  const curve = first && fit((v, i) => Math.abs(v - first[i]) < 6);
  return curve && values.filter((v, i) => Math.abs(v - curve[i]) < 3).length > n * 0.9 ? curve : null;
}

/** 책처럼 휜 종이: 표의 위아래 테두리가 곧아지게 세로로 밀 거리. 곧으면 null. → { top, bottom, up: [x마다], down: [x마다] } */
export function curlOf(ink, box) {
  const { data, width } = ink;
  const inside = { data: new Uint8Array(data.length), width, height: ink.height };
  for (let y = box.top; y <= box.bottom; y++) inside.data.set(data.subarray(y * width + box.left, y * width + box.right + 1), y * width + box.left);
  const table = blobs(inside, 200).sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top))[0];
  if (!table || table.right - table.left < (box.right - box.left) * 0.85 || table.bottom - table.top < (box.bottom - box.top) * 0.8) return null;
  const reach = (table.bottom - table.top) * 0.12;
  const edge = (from, step) => {
    const raw = [];
    for (let x = table.left; x <= table.right; x++) { let y = from; while (Math.abs(y - from) < reach && !inside.data[y * width + x]) y += step; raw.push(Math.abs(y - from) < reach ? y : NaN); }
    const near = Math.max(8, Math.round(raw.length / 50));
    return raw.map((_, i) => { const part = raw.slice(Math.max(0, i - near), i + near + 1).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b); return part.length ? part[part.length >> 1] : NaN; });
  };
  const [up, down] = [smooth(edge(table.top, 1)), smooth(edge(table.bottom, -1))];
  if (!up || !down) return null;
  const wave = (e) => Math.max(...e) - Math.min(...e);
  if (Math.max(wave(up), wave(down)) < 5) return null;
  const whole = (e) => Array.from({ length: width }, (_, x) => e[Math.min(e.length - 1, Math.max(0, x - table.left))]);
  return { top: Math.min(...up), bottom: Math.max(...down), up: whole(up), down: whole(down) };
}

/** 휜 만큼 세로로 밀어 폄 */
export function uncurl({ data, width, height }, { top, bottom, up, down }) {
  const out = new Uint8ClampedArray(data.length);
  for (let x = 0; x < width; x++) {
    const stretch = (down[x] - up[x]) / (bottom - top);
    for (let y = 0; y < height; y++) {
      const from = y < top ? y + up[x] - top : y > bottom ? y + down[x] - bottom : up[x] + (y - top) * stretch;
      const sy = Math.min(height - 1.001, Math.max(0, from));
      const [a, f] = [((sy | 0) * width + x) * 4, sy - (sy | 0)];
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = data[a + c] * (1 - f) + data[a + width * 4 + c] * f;
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** 네 점 → 네 점으로 옮기는 식 (3×3, 마지막 값 1) */
export function mapping(from, to) {
  const rows = from.flatMap((p, i) => {
    const q = to[i];
    return [[p.x, p.y, 1, 0, 0, 0, -p.x * q.x, -p.y * q.x, q.x], [0, 0, 0, p.x, p.y, 1, -p.x * q.y, -p.y * q.y, q.y]];
  });
  for (let c = 0; c < 8; c++) {
    let pivot = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c])) pivot = r;
    [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = rows[r][c] / rows[c][c];
      for (let j = c; j < 9; j++) rows[r][j] -= k * rows[c][j];
    }
  }
  return [...rows.map((r, i) => r[8] / r[i]), 1];
}

export const movePoint = (m, { x, y }) => { const w = m[6] * x + m[7] * y + m[8]; return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w }; };

/** 귀퉁이를 반듯한 사각형으로 폈을 때의 크기 */
export function flatSize(q) {
  const side = (a, b) => Math.hypot(q[a].x - q[b].x, q[a].y - q[b].y);
  return { width: Math.max(side(0, 1), side(2, 3)), height: Math.max(side(1, 2), side(3, 0)) };
}

/** 사진(ImageData)을 펴서 새 그림으로. back: 새 그림의 점 → 사진의 점 */
export function flatten({ data, width, height }, back, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      const k = back[6] * x + back[7] * y + back[8];
      const sx = Math.min(width - 1.001, Math.max(0, (back[0] * x + back[1] * y + back[2]) / k));
      const sy = Math.min(height - 1.001, Math.max(0, (back[3] * x + back[4] * y + back[5]) / k));
      const [ix, iy] = [sx | 0, sy | 0];
      const [fx, fy] = [sx - ix, sy - iy];
      const p = (iy * width + ix) * 4;
      const q = p + width * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (data[p + c] * (1 - fx) + data[p + 4 + c] * fx) * (1 - fy) + (data[q + c] * (1 - fx) + data[q + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}
