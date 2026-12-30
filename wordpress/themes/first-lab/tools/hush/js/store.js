// 원래 소리와 깨끗한 소리를 토막(Blob)으로 들고 있음 — 한 시간짜리를 통째로 메모리에 두면 휴대폰 브라우저가 꺼진다
import { loudOf, mix, PIECE, RATE, STEP } from './plan.js';

const SIZE = PIECE * RATE;

export function openStore(sides) {
  const pieces = [];
  const [before, after] = [[], []]; // 0.1초마다의 크기
  const opened = new Map(); // 방금 읽은 토막 둘
  async function read(i) {
    if (!opened.has(i)) {
      if (opened.size > 1) opened.delete(opened.keys().next().value);
      opened.set(i, Promise.all([pieces[i].before, pieces[i].after].map(async (blob) => split(new Int16Array(await blob.arrayBuffer()), sides))));
    }
    return opened.get(i);
  }
  return {
    sides, before, after,
    length: 0,
    get seconds() { return this.length / RATE; },
    put(i, made) {
      pieces[i] = { before: new Blob([made.before]), after: new Blob([made.after]) };
      for (const [list, ints] of [[before, made.before], [after, made.after]]) louds(ints, sides).forEach((n, k) => { list[i * (SIZE / STEP) + k] = n; });
      this.length = Math.max(this.length, i * SIZE + made.after.length / sides);
    },
    /** [from, from+count) 점 → 쪽마다의 점들 */
    async take(from, count, way) {
      const out = Array.from({ length: sides }, () => new Float32Array(count));
      for (let at = Math.max(0, from); at < Math.min(from + count, this.length);) {
        const i = Math.floor(at / SIZE);
        const [a, b] = [at - i * SIZE, Math.min(SIZE, from + count - i * SIZE, this.length - i * SIZE)];
        const [old, made] = (await read(i)).map((lines) => lines.map((line) => line.subarray(a, b)));
        mix(old, made, way, at).forEach((line, c) => out[c].set(line, at - from));
        at += b - a;
      }
      return out;
    },
  };
}
const split = (ints, sides) => { const n = ints.length / sides; return Array.from({ length: sides }, (_, c) => ints.subarray(c * n, (c + 1) * n)); };
function louds(ints, sides) {
  const lines = split(ints, sides);
  return Array.from({ length: Math.ceil(lines[0].length / STEP) }, (_, k) => {
    let sum = 0;
    const end = Math.min(lines[0].length, (k + 1) * STEP);
    for (const line of lines) for (let i = k * STEP; i < end; i += 1) sum += (line[i] / 32768) ** 2;
    return loudOf(sum / (end - k * STEP) / sides);
  });
}
