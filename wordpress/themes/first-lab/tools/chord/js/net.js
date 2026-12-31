// 작은 판별기의 셈: 3×3 훑기 몇 겹 + 이은 겹. 무게는 한 바이트 정수로 줄여 둔 것 (배우는 방법: automation/chord_net/)
/** WEIGHTS → 처음 쓸 때 한 번 푸는 함수 */
export function loadNet(weights) {
  let net;
  return () => {
    if (net) return net;
    const whole = new Int8Array(Uint8Array.from(atob(weights.data), (c) => c.charCodeAt(0)).buffer);
    let from = 0;
    net = Object.fromEntries(weights.shape.map(([name, size, step]) => { const part = Float32Array.from(whole.subarray(from, from + size), (v) => v * step); from += size; return [name, part]; }));
    return net;
  };
}

/** 3×3, 두 칸씩 건너뛰며 훑기 */
function sweep(input, w, h, inside, outside, weight, bias) {
  const [ow, oh] = [(w + 1) >> 1, (h + 1) >> 1];
  const out = new Float32Array(outside * ow * oh);
  for (let o = 0; o < outside; o += 1) for (let y = 0; y < oh; y += 1) for (let x = 0; x < ow; x += 1) {
    let sum = bias[o];
    for (let i = 0; i < inside; i += 1) for (let dy = 0; dy < 3; dy += 1) for (let dx = 0; dx < 3; dx += 1) {
      const [px, py] = [x * 2 + dx - 1, y * 2 + dy - 1];
      if (px >= 0 && py >= 0 && px < w && py < h) sum += input[(i * h + py) * w + px] * weight[((o * inside + i) * 3 + dy) * 3 + dx];
    }
    out[(o * oh + y) * ow + x] = Math.max(0, sum);
  }
  return [out, ow, oh];
}
export const dense = (input, weight, bias) => Float32Array.from(bias, (b, o) => { let sum = b; for (let i = 0; i < input.length; i += 1) sum += input[i] * weight[o * input.length + i]; return sum; });
export const chances = (v) => { const top = Math.max(...v); const e = [...v].map((x) => Math.exp(x - top)); const all = e.reduce((a, b) => a + b, 0); return e.map((x) => x / all); };

/** 훑는 겹들과 이은 겹 'd' 를 지난 값 */
export function depth(n, layers, patch, wide, high) {
  let [now, w, h] = [patch, wide, high];
  for (const [name, inside, outside] of layers) [now, w, h] = sweep(now, w, h, inside, outside, n[`${name}.weight`], n[`${name}.bias`]);
  return dense(now, n['d.weight'], n['d.bias']).map((v) => Math.max(0, v));
}
/** 그림 점(RGBA) → 0~1, 잉크가 1. 종이와 잉크의 밝기를 맞춤 */
export function normal(data) {
  const gray = Float32Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) / 256);
  const order = [...gray].sort((a, b) => a - b);
  const [low, high] = [order[Math.floor(order.length * 0.02)], order[Math.floor(order.length * 0.85)]];
  return gray.map((v) => Math.min(1, Math.max(0, (high - v) / Math.max(12, high - low))));
}
