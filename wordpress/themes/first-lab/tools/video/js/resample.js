// 소리의 표본 수(44100 ↔ 48000)를 바꿈. 브라우저가 이어 틀며 바꾸면 높은 소리가 3dB 쯤 깎여서(점 사이를 곧은 선으로 이음), 제대로 된 거름 틀로 바꿈
const HALF = 32; // 앞뒤로 보는 점의 수
const EDGE = 0.92; // 어디까지 살릴지 (표본 수의 절반에 대한 몫): 44100 이면 20.3kHz
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
/** 창(Kaiser, β=8) */
function bessel(x) { let [sum, term] = [1, 1]; for (let k = 1; k < 25; k += 1) { term *= (x / (2 * k)) ** 2; sum += term; } return sum; }
const PEAK = bessel(8);
const window = (x) => (Math.abs(x) >= 1 ? 0 : bessel(8 * Math.sqrt(1 - x * x)) / PEAK);

/** lines: 채널마다의 점들(from), offset: 첫 점의 자리(원래 점으로 셈, 소수 가능), length: 만들 점 수 → 채널마다의 점들(to) */
export function resample(lines, from, to, offset, length) {
  const g = gcd(from, to);
  const [turns, step] = [to / g, from / g]; // turns 개마다 같은 틀을 되풀이
  const cut = EDGE * Math.min(1, to / from);
  const half = Math.ceil(HALF / Math.min(1, to / from));
  const filters = Array.from({ length: Math.min(turns, length) }, (_, j) => {
    const at = offset + (j * step) / turns;
    const whole = Math.floor(at + 1e-9);
    const taps = Float32Array.from({ length: 2 * half }, (__, k) => { const x = whole - half + 1 + k - at; return (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * cut * x) / (Math.PI * cut * x)) * window(x / half); });
    const sum = taps.reduce((a, b) => a + b, 0);
    return { begin: whole - half + 1, taps: taps.map((v) => v / sum) };
  });
  return lines.map((line) => {
    const out = new Float32Array(length);
    for (let n = 0; n < length; n += 1) {
      const { begin, taps } = filters[n % turns];
      const i = begin + Math.floor(n / turns) * step;
      let sum = 0;
      for (let k = Math.max(0, -i), end = Math.min(taps.length, line.length - i); k < end; k += 1) sum += line[i + k] * taps[k];
      out[n] = sum;
    }
    return out;
  });
}
/** AudioBuffer 를 통째로 rate 로 */
export function toRate(buffer, rate) {
  if (!buffer || buffer.sampleRate === rate) return buffer;
  const length = Math.max(1, Math.round((buffer.length * rate) / buffer.sampleRate));
  const lines = resample(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)), buffer.sampleRate, rate, 0, length);
  const out = new AudioBuffer({ length, numberOfChannels: lines.length, sampleRate: rate });
  lines.forEach((line, c) => out.copyToChannel(line, c));
  return out;
}
