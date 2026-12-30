// 자막을 소리에 맞추기. 소리에서 '말이 들리는 때'를 받아, 자막이 있는 때와 가장 잘 겹치는 밀림·빠르기를 찾음. 화면 없이 검사할 수 있는 계산만
export const STEP = 0.02; // 초. voice 의 한 칸
/** 영상을 옮겨 만들 때 바뀌는 빠르기들 */
const [FILM, PAL] = [24000 / 1001, 25];
export const RATES = [1, 24 / FILM, FILM / 24, PAL / 24, 24 / PAL, PAL / FILM, FILM / PAL];
const ONSET = 0.4; // 말이 시작되는 순간을 볼 앞뒤 길이 (초)
const NEAR = 1.6; // 겹침으로 찾은 자리에서 이만큼 안을 다시 살핌 (초)

/** 실수 배열의 제자리 푸리에 변환 (길이는 2의 거듭제곱) */
function fourier(re, im, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = ((back ? 2 : -2) * Math.PI) / size;
    const [cos, sin] = [new Float64Array(half), new Float64Array(half)];
    for (let k = 0; k < half; k++) { cos[k] = Math.cos(angle * k); sin[k] = Math.sin(angle * k); }
    for (let at = 0; at < n; at += size) {
      for (let k = 0; k < half; k++) {
        const [p, q] = [at + k, at + k + half];
        const [x, y] = [re[q] * cos[k] - im[q] * sin[k], re[q] * sin[k] + im[q] * cos[k]];
        re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
      }
    }
  }
}

/** 말소리 자취를 준비해 둠 → { best(cues, rate): 가장 잘 겹치는 { shift, score, second } } */
function listener(voice, longest) {
  const FINE = 2; // 처음에는 두 칸씩 묶어 빠르게
  const step = STEP * FINE;
  const length = Math.ceil(voice.length / FINE);
  const room = Math.ceil(longest / step) + 2;
  let size = 1;
  while (size < length + room) size *= 2;
  const mean = voice.reduce((a, b) => a + b, 0) / Math.max(1, voice.length);
  const [re, im] = [new Float64Array(size), new Float64Array(size)];
  let power = 0;
  for (let i = 0; i < length; i++) { re[i] = ((voice[i * FINE] + (voice[i * FINE + 1] ?? mean)) / 2) - mean; power += re[i] ** 2; }
  fourier(re, im);
  return (cues, rate) => {
    const [mr, mi] = [new Float64Array(size), new Float64Array(size)];
    for (const { from, to } of cues) mr.fill(1, Math.max(0, Math.round((from * rate) / step)), Math.max(0, Math.round((to * rate) / step)));
    const filled = mr.reduce((a, b) => a + b, 0);
    fourier(mr, mi);
    for (let i = 0; i < size; i++) { const [a, b] = [re[i] * mr[i] + im[i] * mi[i], im[i] * mr[i] - re[i] * mi[i]]; mr[i] = a; mi[i] = b; }
    fourier(mr, mi, true);
    const scale = size * Math.sqrt(power * filled * Math.max(0.05, 1 - filled / room)) || 1;
    let top = 0;
    for (let i = 1; i < size; i++) if (mr[i] > mr[top]) top = i;
    let second = -Infinity;
    const apart = 5 / step; // 자막 몇 개 안에서 조금 움직인 것은 다른 자리로 안 침
    for (let i = 0; i < size; i++) { const far = Math.abs(i - top); if (Math.min(far, size - far) > apart && mr[i] > second) second = mr[i]; }
    return { shift: (top < length ? top : top - size) * step, score: mr[top] / scale, second: second / scale };
  };
}

const sums = (voice) => { const out = new Float64Array(voice.length + 1); voice.forEach((v, i) => { out[i + 1] = out[i] + v; }); return out; };
/** 그 순간 앞은 조용하고 뒤는 말소리인 만큼 (-1 ~ 1) */
function onsets(total) {
  const n = total.length - 1;
  const wide = Math.round(ONSET / STEP);
  return Float32Array.from({ length: n }, (_, i) => (total[Math.min(n, i + wide)] - 2 * total[i] + total[Math.max(0, i - wide)]) / wide);
}

/** 자막이 뜨는 순간과 말이 시작되는 순간이 가장 잘 맞는 자리 */
function settle(cues, rate, shift, starts, near = NEAR) {
  let best = { shift, score: -Infinity };
  for (let more = -near; more <= near + 1e-9; more += STEP) {
    let sum = 0;
    for (const { from } of cues) sum += starts[Math.round((from * rate + shift + more) / STEP)] ?? 0;
    const score = sum / cues.length - Math.abs(more) * 0.01; // 비슷하면 덜 움직임
    if (score > best.score) best = { shift: shift + more, score };
  }
  return best;
}

/* ---------- 중간부터 어긋난 자막 (광고를 뺀 판, 다른 판) ---------- */
const REACH = 600; // 앞뒤로 이만큼까지 (초)
const GRID = 0.1;
const COST = 5; // 밀림이 한 번 바뀔 때마다 치르는 값 (자막 열 개쯤이 더 잘 맞아야 바꿈)
const FEW = 5;
const ALREADY = 0.35; // 이만큼은 자막 만드는 사람마다 다름 → 맞는 자막으로 보고 안 건드림 (초)
const LEAST = 10; // 한 토막에 있어야 하는 자막 수
/** 자막마다 어디로 밀어야 잘 맞는지 보고, 몇 토막으로 나눠 밀지 정함 → [{ from: 자막 번호, shift }] */
function pieces(cues, total, starts) {
  const n = total.length - 1;
  const lags = Math.round(REACH / GRID) * 2 + 1;
  const mean = total[n] / n;
  const spot = (t) => Math.min(n, Math.max(0, Math.round(t / STEP)));
  let score = new Float64Array(lags);
  const back = cues.map(() => new Int16Array(lags));
  cues.forEach(({ from, to }, i) => {
    let top = 0;
    for (let k = 1; k < lags; k++) if (score[k] > score[top]) top = k;
    const jump = score[top] - (i ? COST : 0);
    const next = new Float64Array(lags);
    for (let k = 0; k < lags; k++) {
      const lag = (k - (lags - 1) / 2) * GRID;
      const [a, b] = [spot(from + lag), spot(to + lag)];
      const fit = b > a ? (total[b] - total[a]) / (b - a) - mean : -mean;
      const stay = score[k] >= jump;
      back[i][k] = stay ? k : top;
      next[k] = (stay ? score[k] : jump) + fit + (starts[a] ?? 0) * 0.7 - Math.abs(lag) * 0.0005;
    }
    score = next;
  });
  let k = score.indexOf(Math.max(...score));
  const path = new Array(cues.length);
  for (let i = cues.length - 1; i >= 0; i--) { path[i] = k; k = back[i][k]; }
  const parts = [];
  path.forEach((lag, i) => { if (!i || lag !== path[i - 1]) parts.push({ from: i, shift: (lag - (lags - 1) / 2) * GRID }); });
  return { parts, points: Math.max(...score) };
}
/** 너무 짧은 토막은 앞에 붙임 */
function join(parts, count) {
  const out = [...parts];
  const size = (i) => (out[i + 1]?.from ?? count) - out[i].from;
  for (let small = 0; out.length > 1 && (small = out.findIndex((_, i) => size(i) < LEAST)) >= 0;) {
    out.splice(small, 1);
    if (!small) out[0].from = 0;
  }
  return out;
}

const whole = (shift) => [{ since: -Infinity, shift }];

/**
 * voice: STEP 초마다 말소리일 가능성(0~1), cues: 자막 → { rate, parts: [{ since: 이 시각의 자막부터, shift }], sure }
 * 새 시각 = 옛 시각 × rate + shift. sure 는 다른 자리에 두었을 때보다 몇 배 잘 맞는지 (1 이면 아무 데나 둔 것과 같음)
 */
export function match(voice, cues) {
  const best = listener(voice, Math.max(...cues.map(({ to }) => to)) * Math.max(...RATES) + REACH);
  const total = sums(voice);
  const starts = onsets(total);
  const found = RATES.map((rate) => { const one = { rate, ...best(cues, rate) }; return { ...one, fine: settle(cues, rate, one.shift, starts) }; });
  const top = Math.max(...found.map(({ score }) => score));
  const worth = ({ rate, fine }) => fine.score + (rate === 1 ? 0.02 : 0); // 비슷하면 빠르기는 그대로
  const [winner] = found.filter(({ score }) => score > top - 0.02).sort((a, b) => worth(b) - worth(a));
  const moved = ({ rate, fine }) => cues.map(({ from, to }) => ({ from: from * rate + fine.shift, to: to * rate + fine.shift }));

  let answer = { rate: winner.rate, parts: whole(winner.fine.shift) };
  if (cues.length >= LEAST * 2) {
    // 중간이 밀린 자막은 빠르기가 다른 자막처럼 보이기도 해서, 빠르기 그대로인 쪽도 같이 재 봄
    const tries = [...new Set([winner, found[0]])].map((one) => ({ one, now: moved(one) })).map((t) => ({ ...t, ...pieces(t.now, total, starts) }));
    const { one, now, parts } = tries.reduce((a, b) => (b.points > a.points ? b : a));
    const good = join(parts, cues.length);
    answer = good.length === 1 && one === winner ? answer : { rate: one.rate, parts: good.map(({ from, shift }, i) => ({ since: i ? cues[from].from : -Infinity, shift: one.fine.shift + settle(now.slice(from, good[i + 1]?.from), 1, shift, starts, 0.6).shift })) };
  }
  const now = moveAll(cues, answer);
  const heard = now.filter(({ from }) => from < voice.length * STEP).length;
  const { score, second } = best(now, 1);
  const solid = answer.parts.length === 1 ? 1 : answer.parts.reduce((sum, { since }, i, all) => {
    const own = cues.filter(({ from }) => from >= since && from < (all[i + 1]?.since ?? Infinity));
    return sum + (Math.abs(best(moveAll(own, answer), 1).shift) < 5 ? own.length / cues.length : 0);
  }, 0); // 따로 놓아 봐도 그 자리인 토막의 몫. 남의 자막은 잘게 나누면 억지로 맞음
  if (answer.rate === 1) for (const part of answer.parts) if (Math.abs(part.shift) < ALREADY) part.shift = 0;
  return { ...answer, sure: heard < Math.min(FEW, cues.length / 2) ? 0 : 1 + (score / Math.max(second, 0.01) - 1) * solid }; // 몇 마디만 겹치면 우연히도 맞음 (중간에 끊긴 영상)
}

/** 맞춘 결과를 자막에 */
export const moveAll = (cues, { rate, parts }) => cues.map((cue) => {
  const { shift } = parts.findLast(({ since }) => since <= cue.from);
  return { ...cue, from: cue.from * rate + shift, to: cue.to * rate + shift };
}).filter(({ to }) => to > 0).map((cue) => ({ ...cue, from: Math.max(0, cue.from) }));

/** 손으로 맞춘 두 곳 [{ was, now }] → 그 사이를 고르게 늘이거나 줄임. 한 곳이면 통째로 밂 */
export function between(spots) {
  const [a, b] = [...spots].sort((p, q) => p.was - q.was);
  if (!b || b.was - a.was < 1) return { rate: 1, parts: whole(a.now - a.was) };
  const rate = (b.now - a.now) / (b.was - a.was);
  return { rate, parts: whole(a.now - a.was * rate) };
}

/** 두 자막을 한 자막으로: 둘째 말을 같은 때의 첫째 말 아래에. 짝이 없으면 따로 */
export function together(first, second) {
  const under = first.map(() => []);
  const alone = [];
  let begin = 0;
  for (const cue of second) {
    while (begin < first.length && first[begin].to < cue.from - 5) begin += 1;
    let [home, most] = [-1, 0];
    for (let i = begin; i < first.length && first[i].from < cue.to; i++) { const over = Math.min(cue.to, first[i].to) - Math.max(cue.from, first[i].from); if (over > most) [home, most] = [i, over]; }
    if (home >= 0 && most > Math.min(0.4, (cue.to - cue.from) * 0.4)) under[home].push(cue); else alone.push(cue);
  }
  return [...first.map((cue, i) => (under[i].length ? { from: Math.min(cue.from, under[i][0].from), to: Math.max(cue.to, under[i].at(-1).to), text: [cue.text, ...under[i].map(({ text }) => text)].join('\n') } : cue)), ...alone].sort((a, b) => a.from - b.from)
    .map((cue, i, all) => ({ ...cue, to: all[i + 1] && cue.to > all[i + 1].from && cue.to - all[i + 1].from < 1 ? all[i + 1].from : cue.to }));
}
