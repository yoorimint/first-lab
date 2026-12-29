// 소리 한 토막 → 낱말과 시각. 소리를 주파수 그림으로 바꿔 모델(SenseVoiceSmall)에 보여 줌. 일꾼 안에서 돎
export const RATE = 16000; // 모델이 듣는 소리 (초당 점, 한 줄)
const FRAME = 400; // 25ms 씩
const HOP = 160; // 10ms 마다
const SIZE = 512;
const BANDS = 80;
const STACK = 7; // 그림 일곱 칸을 묶어 한 칸으로
const SKIP = 6; // 여섯 칸마다
const STEP = (HOP * SKIP) / RATE; // 결과 한 칸 = 0.06초
const HEAD = 4; // 맨 앞 네 칸은 글자가 아니라 언어·분위기 표시

/* ---------- 소리 → 주파수 그림 ---------- */
const hamming = Float64Array.from({ length: FRAME }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
const turns = Array.from({ length: SIZE / 2 }, (_, i) => [Math.cos((2 * Math.PI * i) / SIZE), -Math.sin((2 * Math.PI * i) / SIZE)]);
const mirrored = Uint16Array.from({ length: SIZE }, (_, i) => parseInt(i.toString(2).padStart(Math.log2(SIZE), '0').split('').reverse().join(''), 2));

/** 귀에 맞춘 주파수 띠 80개 → [[시작 칸, 무게들]] */
const bands = (() => {
  const mel = (hz) => 1127 * Math.log(1 + hz / 700);
  const [low, high] = [mel(20), mel(RATE / 2)];
  const wide = (high - low) / (BANDS + 1);
  return Array.from({ length: BANDS }, (_, b) => {
    const [left, middle, right] = [0, 1, 2].map((n) => low + (b + n) * wide);
    const all = Array.from({ length: SIZE / 2 }, (__, k) => { const m = mel((k * RATE) / SIZE); return m <= left || m >= right ? 0 : m <= middle ? (m - left) / (middle - left) : (right - m) / (right - middle); });
    const first = all.findIndex(Boolean);
    return [first, all.slice(first, all.findLastIndex(Boolean) + 1)];
  });
})();

function fft(re, im) {
  for (let len = 2; len <= SIZE; len <<= 1) {
    const half = len >> 1;
    for (let k = 0; k < half; k += 1) {
      const [c, s] = turns[(k * SIZE) / len];
      for (let a = k; a < SIZE; a += len) {
        const b = a + half;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
}

/** 소리 → 칸마다 띠 80개의 크기 (한 줄로 이은 것) */
export function picture(wave) {
  const count = Math.max(0, Math.floor((wave.length - FRAME) / HOP) + 1);
  const out = new Float32Array(count * BANDS);
  const [one, re, im] = [new Float64Array(FRAME), new Float64Array(SIZE), new Float64Array(SIZE)];
  for (let t = 0; t < count; t += 1) {
    let mean = 0;
    for (let i = 0; i < FRAME; i += 1) { one[i] = wave[t * HOP + i] * 32768; mean += one[i] / FRAME; }
    re.fill(0); im.fill(0);
    for (let i = 0; i < FRAME; i += 1) re[mirrored[i]] = (one[i] - mean - 0.97 * (one[Math.max(0, i - 1)] - mean)) * hamming[i]; // 높은 소리를 조금 키움
    fft(re, im);
    for (let b = 0; b < BANDS; b += 1) {
      const [first, weights] = bands[b];
      let sum = 0;
      for (let i = 0; i < weights.length; i += 1) { const k = first + i; sum += (re[k] * re[k] + im[k] * im[k]) * weights[i]; }
      out[t * BANDS + b] = Math.log(Math.max(sum, 1.1920929e-7));
    }
  }
  return out;
}

/** 그림 일곱 칸씩 묶고 모델이 배운 크기로 맞춤 */
function stack(seen, { shift, scale }) {
  const count = seen.length / BANDS;
  const length = Math.ceil(count / SKIP);
  const out = new Float32Array(length * STACK * BANDS);
  for (let t = 0; t < length; t += 1) {
    for (let n = 0; n < STACK; n += 1) {
      const from = Math.min(count - 1, Math.max(0, t * SKIP + n - (STACK - 1) / 2)) * BANDS; // 앞뒤 끝은 같은 칸을 되풀이
      for (let b = 0; b < BANDS; b += 1) { const at = n * BANDS + b; out[t * STACK * BANDS + at] = (seen[from + b] + shift[at]) * scale[at]; }
    }
  }
  return { out, length };
}

/* ---------- 듣기 ---------- */
// 모델은 글자 조각을 이을 때 맞물린 곳을 두 번 적곤 함: '범위'+'위에서', '끝까지'+'까지'. 바로 붙어 나왔고 덜 확실하면 한 번만 적음
const [CLOSE, CERTAIN] = [5, 0.86];
function overlap(before, text) {
  if (before.length < 2 && text.length < 2) return 0; // '대주주'의 주·주 는 진짜
  for (let n = Math.min(before.length, text.length); n; n -= 1) if (before.endsWith(text.slice(0, n)) && /^[가-힣]+$/.test(text.slice(0, n))) return n;
  return 0;
}

/** 칸마다의 글자 → 낱말 [{ text, from, to, sure, gap }] (초). gap: 낱말 안에서 가장 길게 빈 동안. 이어진 같은 글자는 하나로 */
export function toWords(ids, sure, letters) {
  const words = [];
  let last = -1;
  let before = { text: '', at: 0, sure: 0 };
  ids.forEach((id, t) => {
    const same = id === last;
    last = id;
    const text = letters[id];
    if (/^<.*>$/.test(text)) return;
    const word = words.at(-1);
    const to = (t + 1) * STEP;
    if (same) { word.to = to; before.at = t; return; }
    const fresh = text.startsWith('▁') || !word;
    const whole = text.replaceAll('▁', '');
    const twice = !fresh && t - before.at <= CLOSE && Math.min(before.sure, sure[t]) < CERTAIN ? overlap(before.text, whole) : 0;
    const clean = whole.slice(twice);
    before = { text: whole, at: t, sure: sure[t] };
    if (fresh && (clean || !word || word.text)) words.push({ text: clean, from: t * STEP, to, sure: sure[t], gap: 0 });
    else { word.gap = Math.max(word.gap, t * STEP - word.to); word.text += clean; word.to = to; word.sure = Math.min(word.sure, sure[t]); }
  });
  const said = words.filter(({ text }) => text);
  return said.filter((word, i) => { // '비용 비용이': 말을 두 번 적기 시작한 것
    const next = said[i + 1];
    return !(next && word.text.length > 1 && next.text.length > word.text.length && next.text.startsWith(word.text) && next.from - word.from <= CLOSE * STEP * 1.5 && Math.min(word.sure, next.sure) < CERTAIN);
  });
}

/** ort: onnxruntime, model: 모델 파일, info: model.json → 듣기(소리, 'ko'·'en') → 낱말들 */
export async function openEar(ort, model, info) {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const one = (value) => new ort.Tensor('int32', Int32Array.of(value), [1]);
  return async (wave, language) => {
    const { out, length } = stack(picture(wave), info);
    if (!length) return [];
    const { letter, sure } = await session.run({ x: new ort.Tensor('float32', out, [1, length, STACK * BANDS]), x_length: one(length), language: one(info.language[language]), text_norm: one(info.marks) });
    return toWords(Array.from(letter.data, Number).slice(HEAD), sure.data.slice(HEAD), info.letters);
  };
}
