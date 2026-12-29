// 표의 가로선으로 표 자리 찾기: 양옆 테두리가 없거나, 빛이 반사돼 선이 끊긴 표도 잡음
import { blobs } from './image.js';

const SLOPES = Array.from({ length: 15 }, (_, i) => (i - 7) * 0.045); // 약 ±17도까지 기운 선

/** 거의 가로로 길게 이어진 잉크만 */
function strokes({ data, width, height }, least) {
  const out = new Uint8Array(data.length);
  for (const slope of SLOPES) {
    const lean = Math.round(Math.abs(slope) * width);
    for (let start = -lean; start < height + lean; start++) {
      let [from, last] = [-1, -1];
      const close = () => { if (from >= 0 && last - from >= least) for (let x = from; x <= last; x++) { const y = Math.round(start + slope * x); if (y >= 0 && y < height) out[y * width + x] = 1; } from = -1; };
      for (let x = 0; x < width; x++) {
        const y = Math.round(start + slope * x);
        if (y >= 0 && y < height && data[y * width + x]) { if (from < 0) from = x; last = x; } else if (from >= 0 && x - last > 2) close();
      }
      close();
    }
  }
  return { data: out, width, height };
}

/** 가로선들 [{ a: 왼쪽 끝, b: 오른쪽 끝 }]. 한 줄인데 끊긴 것은 이음 */
export function rowLines(ink) {
  const { width, height } = ink;
  const marks = strokes(ink, Math.max(width, height) * 0.055);
  const found = blobs(marks, 30).map((blob) => {
    const end = (x) => { const ys = []; for (const i of blob.pixels) if (Math.abs((i % width) - x) < 3) ys.push((i / width) | 0); return { x, y: ys.reduce((p, q) => p + q, 0) / ys.length }; };
    return { a: end(blob.left), b: end(blob.right) };
  }).sort((p, q) => p.a.x - q.a.x);
  const out = [];
  for (const line of found) {
    const mate = out.find((o) => {
      const gap = line.a.x - o.b.x;
      if (gap < -8 || gap > width * 0.08) return false;
      const slope = (o.b.y - o.a.y) / (o.b.x - o.a.x || 1);
      return Math.abs(o.b.y + slope * gap - line.a.y) < 5;
    });
    if (mate) mate.b = line.b; else out.push({ a: { ...line.a }, b: { ...line.b } });
  }
  return out.filter((l) => l.b.x - l.a.x > width * 0.1);
}

const xAt = (p, q, y) => p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y || 1);

/** 양 끝이 가지런한 가로선이 가장 많은 자리 → { score, corners } 또는 null */
export function lineTable(ink) {
  const lines = rowLines(ink).sort((p, q) => p.a.y + p.b.y - q.a.y - q.b.y).slice(0, 160);
  let best = null;
  lines.forEach((top, i) => {
    for (const bottom of lines.slice(i + 3)) {
      const [w1, w2] = [top.b.x - top.a.x, bottom.b.x - bottom.a.x];
      if (Math.min(w1, w2) < Math.max(w1, w2) * 0.6 || bottom.a.y - top.a.y < 40 || bottom.b.y - top.b.y < 40) continue;
      const near = ((w1 + w2) / 2) * 0.025 + 3;
      const full = [];
      let score = 0;
      for (const l of lines) {
        const middle = (l.a.y + l.b.y) / 2;
        if (middle < (top.a.y + top.b.y) / 2 || middle > (bottom.a.y + bottom.b.y) / 2) continue;
        const [left, right] = [l.a.x - xAt(top.a, bottom.a, l.a.y), l.b.x - xAt(top.b, bottom.b, l.b.y)];
        const [atLeft, atRight] = [Math.abs(left) < near, Math.abs(right) < near];
        if (atLeft && atRight) { full.push(l); score++; } else if (atLeft || atRight) score += 0.3;
        if (left < -near * 2 || right > near * 2) score -= 0.5; // 표 밖으로 삐져나가는 선
      }
      score += ((bottom.a.y - top.a.y) / ink.height) * 0.5;
      if (full.length >= 4 && score > (best?.score ?? 0)) best = { score, full, top, bottom };
    }
  });
  if (!best) return null;
  const { score, full, top, bottom } = best;
  /** 선들의 끝을 지나는 곧은 옆변 */
  const side = (end) => {
    const n = full.length;
    const [my, mx] = ['y', 'x'].map((k) => full.reduce((s, l) => s + l[end][k], 0) / n);
    const lean = full.reduce((s, l) => s + (l[end].y - my) * (l[end].x - mx), 0) / full.reduce((s, l) => s + (l[end].y - my) ** 2, 0);
    return (l) => { const slope = (l.b.y - l.a.y) / (l.b.x - l.a.x); const x = (mx + lean * (l.a.y - slope * l.a.x - my)) / (1 - lean * slope); return { x, y: l.a.y + slope * (x - l.a.x) }; };
  };
  const [left, right] = [side('a'), side('b')];
  return { score, corners: [left(top), right(top), right(bottom), left(bottom)] };
}
