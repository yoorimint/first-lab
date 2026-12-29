// 글자 인식기 (PaddleOCR 한국어 모델을 브라우저에서 돌림). 사진은 밖으로 나가지 않음
import { zipLib } from '../../pdf/js/libs.js';

const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
const FILES = [['onnxruntime-1.31.1/ort.wasm.gz.bin', 3.8e6], ['paddleocr-5.0.0/find.onnx.gz.bin', 0.83e6], ['paddleocr-5.0.0/read-korean.onnx.gz.bin', 4.3e6]];
const HIGH = 48; // 모델이 받는 글줄 높이
let loading;

/** 부품은 처음 한 번만 받음 (약 9MB) */
export function reader(progress = () => {}) {
  loading ??= (async () => {
    const got = FILES.map(() => 0);
    const all = FILES.reduce((n, [, size]) => n + size, 0);
    const [ort, { gunzip }, letters, ...packed] = await Promise.all([
      import(at('onnxruntime-1.31.1/ort.js')), zipLib(), fetch(at('paddleocr-5.0.0/korean.txt')).then((r) => r.text()),
      ...FILES.map(async ([path], i) => {
        const response = await fetch(at(path));
        if (!response.ok) throw new Error('Failed to fetch');
        const parts = [];
        for (const stream = response.body.getReader(); ;) {
          const { done, value } = await stream.read();
          if (done) break;
          parts.push(value);
          got[i] += value.length;
          progress(Math.min(1, got.reduce((a, b) => a + b) / all));
        }
        return new Uint8Array(await new Blob(parts).arrayBuffer());
      }),
    ]);
    const [wasm, find, read] = await Promise.all(packed.map((p) => new Promise((ok, no) => { gunzip(p, (e, out) => (e ? no(e) : ok(out))); })));
    Object.assign(ort.env.wasm, { wasmBinary: wasm, numThreads: 1, proxy: true }); // 따로 돌려서 화면이 멈추지 않게
    ort.env.logLevel = 'error';
    const option = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    const finder = await ort.InferenceSession.create(find, option);
    const teller = await ort.InferenceSession.create(read, option);
    return { ort, finder, teller, letters: ['', ...letters.replace(/\n$/, '').split('\n'), ' '] };
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const pen = (canvas) => canvas.getContext('2d', { willReadFrequently: true });

/** 그림 → 모델이 받는 숫자 (파랑·초록·빨강 차례) */
function numbers({ data, width, height }, mean, spread, out = new Float32Array(3 * width * height), offset = 0) {
  const size = width * height;
  for (let i = 0, p = 0; i < size; i++, p += 4) for (let c = 0; c < 3; c++) out[offset + c * size + i] = (data[p + 2 - c] / 255 - mean[c]) / spread[c];
  return out;
}

/** 글줄이 있는 자리들 [{x, y, w, h}] */
export async function findText(source, longest = 1280) {
  const { ort, finder } = await reader();
  const scale = Math.min(1, longest / Math.max(source.width, source.height));
  const [w, h] = [source.width, source.height].map((v) => Math.max(32, Math.round((v * scale) / 32) * 32));
  const small = canvasOf(w, h);
  pen(small).drawImage(source, 0, 0, w, h);
  const input = numbers(pen(small).getImageData(0, 0, w, h), [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  const result = Object.values(await finder.run({ x: new ort.Tensor('float32', input, [1, 3, h, w]) }))[0].data;
  return boxesFrom(result, w, h).map((b) => ({ x: (b.x * source.width) / w, y: (b.y * source.height) / h, w: (b.w * source.width) / w, h: (b.h * source.height) / h }));
}

/** 모델이 칠한 글자 자리(가운데만 칠해짐) → 글자를 다 덮는 네모 */
export function boxesFrom(chance, width, height) {
  const seen = new Uint8Array(chance.length);
  const stack = [];
  const found = [];
  for (let s = 0; s < chance.length; s++) {
    if (chance[s] < 0.3 || seen[s]) continue;
    let [left, top, right, bottom, n, sum] = [width, height, 0, 0, 0, 0];
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % width;
      const y = (i - x) / width;
      n++;
      sum += chance[i];
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
      for (const [k, ok] of [[i - 1, x > 0], [i + 1, x < width - 1], [i - width, y > 0], [i + width, y < height - 1]]) if (ok && !seen[k] && chance[k] >= 0.3) { seen[k] = 1; stack.push(k); }
    }
    const [w, h] = [right - left + 1, bottom - top + 1];
    if (n < 10 || sum / n < 0.5) continue;
    const grow = (w * h * 1.6) / (2 * (w + h));
    const x = Math.max(0, left - grow);
    const y = Math.max(0, top - grow);
    found.push({ x, y, w: Math.min(width, right + 1 + grow) - x, h: Math.min(height, bottom + 1 + grow) - y });
  }
  return found;
}

/** 자리마다 글자를 읽음 → [{ text, sure, xs, x, y, w, h }] */
export async function readText(source, boxes, progress = () => {}) {
  const { ort, teller, letters } = await reader();
  const wide = (b) => Math.min(1600, Math.max(48, Math.ceil((b.w * HIGH) / b.h)));
  const order = boxes.map((b, i) => ({ b, i, wide: wide(b) })).sort((a, b) => a.wide - b.wide);
  const out = new Array(boxes.length);
  for (let from = 0; from < order.length;) {
    let to = from + 1; // 폭이 비슷한 것끼리 묶어 빠르게
    while (to < order.length && to - from < 8 && order[to].wide <= order[from].wide * 1.25 + 24) to++;
    const batch = order.slice(from, to);
    const w = Math.ceil(batch.at(-1).wide / 8) * 8;
    const input = new Float32Array(batch.length * 3 * HIGH * w);
    batch.forEach(({ b, wide: own }, k) => {
      const strip = canvasOf(w, HIGH);
      const ctx = pen(strip);
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#7f7f7f'; // 남는 자리는 모델의 0
      ctx.fillRect(0, 0, w, HIGH);
      ctx.drawImage(source, b.x, b.y, b.w, b.h, 0, 0, own, HIGH);
      numbers(ctx.getImageData(0, 0, w, HIGH), [0.5, 0.5, 0.5], [0.5, 0.5, 0.5], input, k * 3 * HIGH * w);
    });
    const { data, dims: [, steps, kinds] } = Object.values(await teller.run({ x: new ort.Tensor('float32', input, [batch.length, 3, HIGH, w]) }))[0];
    batch.forEach(({ b, i }, k) => {
      const { text, sure, at: spots } = decode(data.subarray(k * steps * kinds, (k + 1) * steps * kinds), kinds, letters);
      out[i] = { ...b, text, sure, xs: spots.map((s) => b.x + (((s + 0.5) / steps) * w * b.h) / HIGH) };
    });
    from = to;
    progress(from / order.length);
  }
  return out;
}

/** 자리마다 가장 그럴듯한 글자를 고르고, 이어진 같은 글자는 하나로. at = 글자가 나온 자리 */
export function decode(scores, kinds, letters) {
  let [text, before, total, low] = ['', 0, 0, 1];
  const spots = [];
  for (let s = 0; s * kinds < scores.length; s++) {
    let best = 0;
    for (let k = 1, o = s * kinds; k < kinds; k++) if (scores[o + k] > scores[o + best]) best = k;
    if (best && best !== before) {
      const p = scores[s * kinds + best];
      text += letters[best] ?? '';
      spots.push(s);
      total += p;
      low = Math.min(low, p);
    }
    before = best;
  }
  return { text, at: spots, sure: spots.length ? Math.min(total / spots.length, low + 0.25) : 0 };
}
