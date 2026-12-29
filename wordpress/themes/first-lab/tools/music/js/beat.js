// 언제 쳤는지(초) → 몇 번째 마디의 몇 번째 자리인지. 사람이 치면 빠르기가 흔들리므로 한 음씩 따라가며 가장 그럴듯한 길을 찾음

/**
 * 박자표. size: 한 마디를 16분음표로 센 칸 수, beat: 한 박의 칸 수
 * chance: 그 칸에서 음이 시작될 만한 정도, weight: 센박일수록 큼
 */
export const METERS = {
  '4/4': make(16, 4, (p) => (p === 0 ? [0.92, 1] : p === 8 ? [0.8, 0.6] : p % 4 === 0 ? [0.76, 0.3] : p % 2 === 0 ? [0.5, -0.1] : [0.07, -0.5])),
  '3/4': make(12, 4, (p) => (p === 0 ? [0.92, 1] : p % 4 === 0 ? [0.74, 0.2] : p % 2 === 0 ? [0.5, -0.1] : [0.07, -0.5])),
  '6/8': make(12, 6, (p) => (p === 0 ? [0.92, 1] : p === 6 ? [0.84, 0.6] : p % 2 === 0 ? [0.66, 0] : [0.12, -0.5])),
};

function make(size, beat, of) {
  const spots = Array.from({ length: size }, (_, p) => of(p));
  return { size, beat, hit: spots.map(([c]) => Math.log(c)), miss: spots.map(([c]) => Math.log(1 - c)), weight: spots.map(([, w]) => w) };
}

const TOGETHER = 0.07; // 이만큼 안에 시작하면 같이 친 음 (초)
const [SLOWEST, FASTEST, TEMPOS] = [38, 190, 72]; // 1분에 몇 박
const STEP = Math.log(FASTEST / SLOWEST) / (TEMPOS - 1);
const USUAL = Math.log(104);

/** 같이 친 음끼리 묶음 → [{ at, notes, accent }] */
export function chords(notes) {
  const out = [];
  for (const n of notes) {
    const last = out.at(-1);
    if (last && n.start - last.notes[0].start < TOGETHER && !last.notes.some((m) => m.pitch === n.pitch)) last.notes.push(n);
    else out.push({ notes: [n] });
  }
  for (const c of out) c.at = c.notes.reduce((a, n) => a + n.start * n.power, 0) / c.notes.reduce((a, n) => a + n.power, 0);
  addAccents(out);
  return out;
}

/** 센박다운 정도: 둘레보다 낮은 음(왼손 베이스)이 들어오고, 여러 음을 같이 누르고, 오래 끌수록 큼 */
function addAccents(list) {
  list.forEach((c, i) => {
    const near = list.slice(Math.max(0, i - 8), i + 9);
    const lows = near.map((x) => Math.min(...x.notes.map((n) => n.pitch))).sort((a, b) => a - b);
    const low = Math.min(...c.notes.map((n) => n.pitch));
    const high = lows.at(-1) - lows[0] || 1;
    const many = near.reduce((a, x) => a + x.notes.length, 0) / near.length;
    const long = near.reduce((a, x) => a + longest(x), 0) / near.length;
    const loud = near.reduce((a, x) => a + power(x), 0) / near.length;
    c.accent = 0.9 * ((lows.at(-1) - low) / high - 0.5) + 0.5 * Math.log2(c.notes.length / many) + 0.6 * Math.log2(longest(c) / long) + 0.4 * (power(c) / loud - 1);
  });
}
const longest = (c) => Math.max(...c.notes.map((n) => n.end - n.start));
const power = (c) => Math.max(...c.notes.map((n) => n.power));

/** 한 박자표로 가장 그럴듯한 길. → { score, places: [첫 마디 처음부터 센 칸], tempos: [1분에 몇 박] } */
export function follow(list, name, { around = null } = {}) {
  const { size, beat, hit, miss, weight } = METERS[name];
  const tick = Float64Array.from({ length: TEMPOS }, (_, i) => 60 / (SLOWEST * Math.exp(i * STEP)) / beat); // 한 칸의 길이(초)
  const liking = Float64Array.from({ length: TEMPOS }, (_, i) => {
    const speed = Math.log(SLOWEST) + i * STEP;
    return around ? -(((speed - Math.log(around)) / 0.12) ** 2) : -(((speed - USUAL) / 0.34) ** 2) / 2;
  });
  const states = TEMPOS * size;
  const emit = (c, p) => hit[p] + 0.9 * c.accent * weight[p];
  let score = new Float64Array(states);
  for (let i = 0; i < TEMPOS; i += 1) for (let p = 0; p < size; p += 1) score[i * size + p] = 4 * liking[i] + emit(list[0], p) + 0.5 * weight[p];
  const back = [];
  const skipped = (p, d) => { let sum = 0; for (let k = 1; k < d; k += 1) sum += miss[(p + k) % size]; return sum; };
  const skips = Array.from({ length: size }, (_, p) => Float64Array.from({ length: 65 }, (__, d) => skipped(p, d)));

  for (let k = 1; k < list.length; k += 1) {
    const gap = list[k].at - list[k - 1].at;
    const next = new Float64Array(states).fill(-Infinity);
    const from = new Int32Array(states);
    const wide = 2 * (0.024 ** 2 + (0.05 * gap) ** 2);
    for (let j = 0; j < TEMPOS; j += 1) {
      const near = Math.round(gap / tick[j]);
      for (let d = Math.max(1, Math.min(64, near - 1)); d <= Math.min(64, near + 1) || d === 1; d += 1) {
        const off = -((gap - d * tick[j]) ** 2) / wide;
        if (off < -14 && gap < 4) continue;
        const free = Math.sqrt(Math.min(4, d / beat) + 0.15); // 오래 떨어질수록 빠르기가 달라졌을 수 있음
        for (let i = Math.max(0, j - 4); i <= Math.min(TEMPOS - 1, j + 4); i += 1) {
          const change = -((((i - j) * STEP) / (0.035 * free)) ** 2) / 2 + 0.15 * liking[j];
          for (let p = 0; p < size; p += 1) {
            const s = score[i * size + p] + off + change + skips[p][d];
            const q = j * size + ((p + d) % size);
            if (s > next[q]) { next[q] = s; from[q] = (i * size + p) * 65 + d; }
          }
        }
      }
    }
    for (let q = 0; q < states; q += 1) next[q] += emit(list[k], q % size);
    if (!next.some((v) => v > -Infinity)) { next.set(score); from.forEach((_, q) => { from[q] = q * 65 + size; }); } // 아주 오래 쉰 뒤에는 새로 시작
    back.push(from);
    score = next;
  }

  let at = score.reduce((best, v, q) => (v > score[best] ? q : best), 0);
  const total = score[at];
  const path = [[at, 0]];
  for (let k = back.length - 1; k >= 0; k -= 1) {
    const code = back[k][at];
    path[path.length - 1][1] = code % 65;
    at = Math.floor(code / 65);
    path.push([at, 0]);
  }
  path.reverse();
  let place = path[0][0] % size;
  const places = path.map(([, step], k) => { if (k) place += step; return place; });
  if (places.length > 1 && places[0] % 2 && places[1] - places[0] > 1) places[0] += 1; // 첫 음을 조금 일찍 친 것을 16분음표 못갖춘마디로 적지 않음
  return { name, score: total, places, tempos: path.map(([q]) => SLOWEST * Math.exp(Math.floor(q / size) * STEP)) };
}

/** 박자표까지 고름. meter 를 주면 그 박자표로만 */
export function findBeats(list, { meter = null, around = null } = {}) {
  if (!list.length) return null;
  const first = bestOf(list, meter, around);
  const other = around ? null : easierTempo(first);
  return other ? bestOf(list, meter, other) : first;
}

/** 너무 잘게 적혔거나(느린 박에 16분음표는 없음) 너무 길게 적혔으면(빠른 박에 8분음표가 없음) 읽기 쉬운 빠르기 */
function easierTempo({ name, places, tempos }) {
  if (METERS[name].beat !== 4) return null;
  const tempo = [...tempos].sort((a, b) => a - b)[tempos.length >> 1];
  const share = (test) => places.filter((p) => test(p % 4)).length / places.length;
  if (tempo < 67 && share((p) => p % 2 === 1) < 0.12) return tempo * 2;
  if (tempo > 145 && share((p) => p !== 0) < 0.2) return tempo / 2;
  return null;
}

function bestOf(list, meter, around) {
  const tries = (meter ? [meter] : Object.keys(METERS)).map((name) => follow(list, name, { around }));
  return { ...tries.reduce((a, b) => (b.score > a.score ? b : a)), scores: Object.fromEntries(tries.map((t) => [t.name, t.score])) };
}
