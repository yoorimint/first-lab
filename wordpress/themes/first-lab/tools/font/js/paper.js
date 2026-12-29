// 종이에 쓴 28자 사진 → 글자마다 획. 줄과 칸은 띄운 틈으로 찾음 (칸을 그린 종이가 아니어도 됨)
import { blobs, inkOf, toGray } from '../../photo/js/image.js';
import { strokesOf } from './trace.js';

export const COLS = 7;

/** 잉크가 있는 구간들 [처음, 끝] */
function spans(boxes, from, to) {
  const out = [];
  for (const b of [...boxes].sort((p, q) => p[from] - q[from])) {
    const last = out[out.length - 1];
    if (last && b[from] <= last[1] + 1) last[1] = Math.max(last[1], b[to]); else out.push([b[from], b[to]]);
  }
  return out;
}

/** 구간들을 n 묶음으로: 틈이 넓은 곳에서 끊되, 묶음의 간격이 고르게. 못 나누면 null */
function groups(list, n) {
  if (list.length < n) return null;
  const pitch = (list[list.length - 1][1] - list[0][0]) / n;
  // best[k][i]: 앞의 i 개를 k 묶음으로 나눈 가장 좋은 점수
  const best = Array.from({ length: n + 1 }, () => Array(list.length + 1).fill(-Infinity));
  const back = best.map((row) => row.map(() => 0));
  best[0][0] = 0;
  for (let k = 1; k <= n; k += 1) {
    for (let i = k; i <= list.length; i += 1) {
      for (let j = k - 1; j < i; j += 1) {
        if (best[k - 1][j] === -Infinity) continue;
        const mid = (list[j][0] + list[i - 1][1]) / 2 - list[0][0];
        const gap = j ? list[j][0] - list[j - 1][1] : 0;
        const score = best[k - 1][j] + Math.min(gap, pitch * 0.6) / pitch - 2 * ((mid - pitch * (k - 0.5)) / pitch) ** 2;
        if (score > best[k][i]) [best[k][i], back[k][i]] = [score, j];
      }
    }
  }
  const out = [];
  for (let k = n, i = list.length; k > 0; i = back[k][i], k -= 1) out.unshift([list[back[k][i]][0], list[i - 1][1]]);
  return out;
}

/** 점 그림에서 글자 자리들 (왼쪽 위부터). 못 찾으면 null */
export function findLetters(ink, count) {
  const { width, height } = ink;
  const near = Math.max(3, width / 400);
  const all = blobs(ink, near * near).filter((b) => {
    const [w, h] = [b.right - b.left, b.bottom - b.top];
    const edge = b.left < 2 || b.top < 2 || b.right > width - 3 || b.bottom > height - 3;
    return !edge && w < width * 0.3 && h < height * 0.4; // 종이 그림자·밑줄·칸 선은 뺌
  });
  const tall = all.map((b) => Math.max(b.bottom - b.top, b.right - b.left)).sort((a, b) => b - a);
  const usual = tall[Math.min(tall.length - 1, Math.floor(count / 2))] ?? 0;
  const real = all.filter((b) => Math.max(b.bottom - b.top, b.right - b.left) > usual * 0.08);
  const rows = groups(spans(real, 'top', 'bottom'), Math.ceil(count / COLS));
  if (!rows) return null;
  const out = [];
  for (const [i, [top, bottom]] of rows.entries()) {
    const mine = real.filter((b) => b.top >= top && b.bottom <= bottom);
    const cells = groups(spans(mine, 'left', 'right'), Math.min(COLS, count - i * COLS));
    if (!cells) return null;
    for (const [left, right] of cells) {
      const inside = mine.filter((b) => b.left >= left && b.right <= right);
      out.push({ left, right, top: Math.min(...inside.map((b) => b.top)), bottom: Math.max(...inside.map((b) => b.bottom)) });
    }
  }
  return out;
}

/** 편 사진(ImageData) → { letters: { 글자: { strokes, inOrder } }, pen: 실제 펜 굵기의 절반 }. 못 찾으면 null */
export function readPaper(image, list) {
  const ink = inkOf(toGray(image), Math.round(image.width / 45), 0.82, 18);
  const boxes = findLetters(ink, list.length);
  if (!boxes) return null;
  const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];
  const k = 820 / middle(boxes.map((b) => b.bottom - b.top)); // 보통 글자 키를 820칸으로
  const letters = {};
  const pens = [];
  boxes.forEach((b, n) => {
    const [w, h] = [b.right - b.left + 5, b.bottom - b.top + 5];
    const mask = new Uint8Array(w * h);
    for (let y = b.top; y <= b.bottom; y += 1) for (let x = b.left; x <= b.right; x += 1) mask[(y - b.top + 2) * w + x - b.left + 2] = ink.data[y * ink.width + x] ? 1 : 0;
    const { strokes, pen } = strokesOf(mask, w, h);
    pens.push(pen * k * 0.86); // 사진에서는 번져서 조금 굵게 잡힘
    const [ox, oy] = [500 - (w * k) / 2, 500 - (h * k) / 2];
    letters[list[n]] = { strokes: strokes.map((s) => s.map(([x, y]) => [Math.round(x * k + ox), Math.round(y * k + oy)])), inOrder: false };
  });
  return { letters, pen: Math.round(Math.min(50, Math.max(12, middle(pens)))) };
}
