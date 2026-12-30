// 말소리에서 잡음 걷어 내기 (DeepFilterNet3). 48kHz 소리를 10ms 칸으로 나눠 주파수 그림으로 바꾸고,
// 모델이 준 '대역마다 남길 만큼'과 '낮은 주파수를 앞뒤 칸으로 다시 짜는 값'을 곱해 소리로 되돌림
export const RATE = 48000;
export const HOP = 480;
const SIZE = 960;
const BINS = SIZE / 2 + 1;
const BANDS = 32;
const LOW = 96; // 다시 짜는 낮은 주파수 칸 수 (4.8kHz 까지)
const ORDER = 5; // 다시 짤 때 보는 칸: 앞 2, 지금, 뒤 2
const AHEAD = 2;
const KEEP = Math.exp(-HOP / RATE); // 평균을 따라가는 빠르기 (1초)
const ALPHA = Math.round(KEEP * 1000) / 1000;

/* ---------- 960점 푸리에 (4·4·4·5·3) ---------- */
const STAGES = (() => {
  let done = 1;
  return [4, 4, 4, 5, 3].map((radix) => {
    const twist = Float64Array.from({ length: done * radix * 2 }, (_, i) => { const [j, q] = [Math.floor(i / 2 / radix), (i >> 1) % radix]; const a = (2 * Math.PI * j * q) / (done * radix); return i % 2 ? Math.sin(a) : Math.cos(a); });
    const spin = Float64Array.from({ length: radix * 2 }, (_, i) => { const a = (2 * Math.PI * (i >> 1)) / radix; return i % 2 ? Math.sin(a) : Math.cos(a); });
    const stage = { radix, done, twist, spin, blocks: SIZE / (done * radix) };
    done *= radix;
    return stage;
  });
})();
const [spareRe, spareIm] = [new Float64Array(SIZE), new Float64Array(SIZE)];
const [tr, ti] = [new Float64Array(5), new Float64Array(5)];
/** 복소수 960점. re·im 을 망가뜨리며 셈해 [실수부, 허수부] 를 줌. sign: -1 앞으로, 1 거꾸로 */
function transform(re, im, sign) {
  let [a, b, x, y] = [re, im, spareRe, spareIm];
  for (const { radix, done, twist, spin, blocks } of STAGES) {
    for (let j = 0; j < done; j += 1) {
      for (let k = 0; k < blocks; k += 1) {
        for (let q = 0; q < radix; q += 1) {
          const at = (k + q * blocks) * done + j;
          const c = twist[(j * radix + q) * 2];
          const s = sign * twist[(j * radix + q) * 2 + 1];
          tr[q] = a[at] * c - b[at] * s; ti[q] = a[at] * s + b[at] * c;
        }
        const to = k * radix * done + j;
        if (radix === 4) {
          const [p0, p1, p2, p3] = [tr[0] + tr[2], ti[0] + ti[2], tr[1] + tr[3], ti[1] + ti[3]];
          const [m0, m1] = [tr[0] - tr[2], ti[0] - ti[2]];
          const [n0, n1] = [-sign * (ti[1] - ti[3]), sign * (tr[1] - tr[3])];
          x[to] = p0 + p2; y[to] = p1 + p3;
          x[to + done] = m0 + n0; y[to + done] = m1 + n1;
          x[to + 2 * done] = p0 - p2; y[to + 2 * done] = p1 - p3;
          x[to + 3 * done] = m0 - n0; y[to + 3 * done] = m1 - n1;
        } else {
          for (let u = 0; u < radix; u += 1) {
            let r = tr[0]; let i = ti[0];
            for (let q = 1; q < radix; q += 1) { const w = ((u * q) % radix) * 2; const c = spin[w]; const s = sign * spin[w + 1]; r += tr[q] * c - ti[q] * s; i += tr[q] * s + ti[q] * c; }
            x[to + u * done] = r; y[to + u * done] = i;
          }
        }
      }
    }
    [a, b, x, y] = [x, y, a, b];
  }
  return [a, b];
}

const window960 = Float32Array.from({ length: SIZE }, (_, i) => Math.sin(0.5 * Math.PI * Math.sin((0.5 * Math.PI * (i + 0.5)) / HOP) ** 2));
const NORM = (2 * HOP) / SIZE ** 2;

/** 대역마다 주파수 칸이 몇 개인지. 낮은 데는 촘촘하고 높은 데는 넓음 (사람 귀처럼) */
export const WIDTHS = (() => {
  const erb = (hz) => 9.265 * Math.log1p(hz / (24.7 * 9.265));
  const hz = (n) => 24.7 * 9.265 * (Math.exp(n / 9.265) - 1);
  const step = erb(RATE / 2) / BANDS;
  const out = [];
  let [before, over] = [0, 0];
  for (let i = 1; i <= BANDS; i += 1) {
    const bin = Math.round(hz(i * step) / (RATE / SIZE));
    let n = bin - before - over;
    if (n < 2) { over = 2 - n; n = 2; } else over = 0;
    out.push(n);
    before = bin;
  }
  out[BANDS - 1] += 1;
  out[BANDS - 1] -= out.reduce((a, b) => a + b) - BINS;
  return out;
})();

const line = (length, from, to) => Float32Array.from({ length }, (_, i) => from + ((to - from) * i) / (length - 1));

/** 소리(한 쪽) → 주파수 그림 { frames, re, im } */
export function spectrum(sound) {
  const frames = Math.ceil(sound.length / HOP) + 1;
  const [re, im] = [new Float32Array(frames * BINS), new Float32Array(frames * BINS)];
  const [a, b] = [new Float64Array(SIZE), new Float64Array(SIZE)];
  const put = (f, buf) => { const start = (f - 1) * HOP; for (let i = 0; i < SIZE; i += 1) buf[i] = (sound[start + i] ?? 0) * window960[i]; };
  for (let f = 0; f < frames; f += 2) { // 두 칸을 실수부·허수부에 넣어 한 번에
    const two = f + 1 < frames;
    put(f, a);
    if (two) put(f + 1, b); else b.fill(0);
    const [x, y] = transform(a, b, -1);
    for (let k = 0; k < BINS; k += 1) {
      const m = (SIZE - k) % SIZE;
      const at = f * BINS + k;
      re[at] = ((x[k] + x[m]) / 2) * NORM; im[at] = ((y[k] - y[m]) / 2) * NORM;
      if (two) { re[at + BINS] = ((y[k] + y[m]) / 2) * NORM; im[at + BINS] = ((x[m] - x[k]) / 2) * NORM; }
    }
  }
  return { frames, re, im };
}

/** 주파수 그림 → 모델에 넣을 값. 평균은 앞에서부터 이어지므로 처음부터 차례로 */
export function featuresOf({ frames, re, im }) {
  const bands = new Float32Array(frames * BANDS);
  const low = new Float32Array(2 * frames * LOW); // 앞 절반 실수부, 뒤 절반 허수부
  const mean = line(BANDS, -60, -90);
  const unit = line(LOW, 0.001, 0.0001);
  for (let f = 0; f < frames; f += 1) {
    const at = f * BINS;
    for (let n = 0, k = 0; n < BANDS; n += 1) {
      let sum = 0;
      for (let j = 0; j < WIDTHS[n]; j += 1, k += 1) sum += re[at + k] ** 2 + im[at + k] ** 2;
      const loud = 10 * Math.log10(sum / WIDTHS[n] + 1e-10);
      mean[n] = loud * (1 - ALPHA) + mean[n] * ALPHA;
      bands[f * BANDS + n] = (loud - mean[n]) / 40;
    }
    for (let k = 0; k < LOW; k += 1) {
      const [p, q] = [re[at + k], im[at + k]];
      unit[k] = Math.sqrt(p * p + q * q) * (1 - ALPHA) + unit[k] * ALPHA;
      const root = Math.sqrt(unit[k]);
      low[f * LOW + k] = p / root; low[(frames + f) * LOW + k] = q / root;
    }
  }
  return { frames, bands, low };
}

/** from 칸부터 count 칸을 모델에 넣을 모양으로 (모델은 두 칸 앞을 봄) */
export function pieceOf({ frames, bands, low }, from, count) {
  const b = new Float32Array(count * BANDS);
  const l = new Float32Array(2 * count * LOW);
  for (let i = 0; i < count; i += 1) {
    const f = from + i + AHEAD;
    if (f >= frames) break;
    b.set(bands.subarray(f * BANDS, (f + 1) * BANDS), i * BANDS);
    l.set(low.subarray(f * LOW, (f + 1) * LOW), i * LOW);
    l.set(low.subarray((frames + f) * LOW, (frames + f + 1) * LOW), (count + i) * LOW);
  }
  return { b, l };
}

/** 모델이 준 값으로 from+skip ~ from+count 칸을 고쳐 out 에 적음. gains: count×32, coefs: count×96×10 */
export function applyTo({ frames, re, im }, out, { gains, coefs }, from, skip, count) {
  for (let i = skip; i < count && from + i < frames; i += 1) {
    const f = from + i;
    const at = f * BINS;
    for (let n = 0, k = 0; n < BANDS; n += 1) for (let j = 0; j < WIDTHS[n]; j += 1, k += 1) { const g = gains[i * BANDS + n]; out.re[at + k] = re[at + k] * g; out.im[at + k] = im[at + k] * g; }
    for (let k = 0; k < LOW; k += 1) {
      let [x, y] = [0, 0];
      for (let o = 0; o < ORDER; o += 1) {
        const g = f - (ORDER - 1 - AHEAD) + o;
        if (g < 0 || g >= frames) continue;
        const c = (i * LOW + k) * ORDER * 2 + o * 2;
        const [p, q] = [re[g * BINS + k], im[g * BINS + k]];
        x += p * coefs[c] - q * coefs[c + 1]; y += p * coefs[c + 1] + q * coefs[c];
      }
      out.re[at + k] = x; out.im[at + k] = y;
    }
  }
}

/** 주파수 그림 → 소리 */
export function listenTo({ re, im }, frames, length) {
  const sound = new Float32Array(length);
  const [a, b] = [new Float64Array(SIZE), new Float64Array(SIZE)];
  for (let f = 0; f < frames; f += 2) {
    const two = f + 1 < frames;
    for (let k = 0; k < BINS; k += 1) {
      const m = (SIZE - k) % SIZE;
      const real = k === m;
      const [p, q] = [re[f * BINS + k], real ? 0 : im[f * BINS + k]];
      const [r, s] = two ? [re[(f + 1) * BINS + k], real ? 0 : im[(f + 1) * BINS + k]] : [0, 0];
      a[k] = p - s; b[k] = q + r; a[m] = p + s; b[m] = r - q;
    }
    const [x, y] = transform(a, b, 1);
    for (const [g, part] of two ? [[f, x], [f + 1, y]] : [[f, x]]) { const start = (g - 1) * HOP; for (let i = Math.max(0, -start); i < SIZE && start + i < length; i += 1) sound[start + i] += part[i] * window960[i]; }
  }
  return sound;
}

const PIECE = 600; // 한 번에 모델에 넣는 칸 (6초)
const WARM = 100; // 앞을 미리 들려주는 칸
/** 모델 셋을 열어 → clean([쪽, …]) : 잡음을 걷어 낸 [쪽, …]. 무엇이 말소리인지는 두 쪽을 합쳐 한 번만 가림 */
export async function openCleaner(ort, models) {
  const [enc, bandsOut, lowOut] = await Promise.all([models.enc, models.erb, models.df].map((m) => ort.InferenceSession.create(m, { executionProviders: ['wasm'] })));
  const tensor = (data, dims) => new ort.Tensor('float32', data, dims);
  return async (sides) => {
    const views = sides.map(spectrum);
    const { length } = sides[0];
    const both = sides.length === 1 ? views[0] : { frames: views[0].frames, re: views[0].re.map((v, i) => (v + views[1].re[i]) / 2), im: views[0].im.map((v, i) => (v + views[1].im[i]) / 2) };
    const { frames } = both;
    const features = featuresOf(both);
    const outs = views.map(({ re }) => ({ re: new Float32Array(re.length), im: new Float32Array(re.length) }));
    for (let from = 0; ; from += PIECE - WARM) {
      const { b, l } = pieceOf(features, from, PIECE);
      const e = await enc.run({ feat_erb: tensor(b, [1, 1, PIECE, BANDS]), feat_spec: tensor(l, [1, 2, PIECE, LOW]) });
      const [{ m }, { coefs }] = [await bandsOut.run({ emb: e.emb, e3: e.e3, e2: e.e2, e1: e.e1, e0: e.e0 }), await lowOut.run({ emb: e.emb, c0: e.c0 })];
      views.forEach((view, c) => applyTo(view, outs[c], { gains: m.data, coefs: coefs.data }, from, from ? WARM : 0, PIECE));
      if (from + PIECE >= frames) break;
    }
    return outs.map((out) => listenTo(out, frames, length));
  };
}

/** 들고 있기 좋게 16비트로 (쪽을 차례로 이어 붙임) */
export function toInts(before, after) {
  const pack = (lines) => { const n = lines[0].length; const out = new Int16Array(n * lines.length); lines.forEach((line, c) => { for (let i = 0; i < n; i += 1) out[c * n + i] = Math.max(-32768, Math.min(32767, Math.round(line[i] * 32768))); }); return out; };
  return { before: pack(before), after: pack(after) };
}
