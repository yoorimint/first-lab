// 소리 ↔ 주파수. 왼쪽·오른쪽을 실수부·허수부에 넣어 한 번에 셈
export const SIZE = 4096;
const BITS = 12;
const HALF = SIZE / 2;

const cos = new Float32Array(HALF);
const sin = new Float32Array(HALF);
const turned = new Uint16Array(SIZE);
for (let i = 0; i < HALF; i += 1) { cos[i] = Math.cos((2 * Math.PI * i) / SIZE); sin[i] = Math.sin((2 * Math.PI * i) / SIZE); }
for (let i = 0; i < SIZE; i += 1) for (let b = 0, v = i; b < BITS; b += 1, v >>= 1) turned[i] = (turned[i] << 1) | (v & 1);

/** 제자리에서 바꿈. back 이면 되돌림 (나눗셈까지) */
export function fft(re, im, back = false) {
  for (let i = 0; i < SIZE; i += 1) {
    const j = turned[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1;
    const step = SIZE / len;
    for (let k = 0, w = 0; k < half; k += 1, w += step) {
      const c = cos[w];
      const s = back ? sin[w] : -sin[w];
      for (let a = k; a < SIZE; a += len) {
        const b = a + half;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
  if (back) for (let i = 0; i < SIZE; i += 1) { re[i] /= SIZE; im[i] /= SIZE; }
}

/** 고르게 이어 붙는 창 (hann) */
export const hann = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
