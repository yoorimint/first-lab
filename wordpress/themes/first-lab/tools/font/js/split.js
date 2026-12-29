// 손으로 쓴 글자 하나를 첫소리·가운뎃소리·받침 획으로 나눔 (쓴 차례와 본보기 자리를 같이 봄)
import { layout, modelStrokes } from './hangul.js';

const CUT = 2200;  // 획 가운데를 자르는 값 (이어 쓴 글씨에서만 자르게)
const GAP = 12;    // 점 간격
const TURN = 110;  // 본보기 획과 방향이 다를 때 더하는 값 (세로 획을 가로 획 자리에 넣지 않게)
const HOLE = 1.2;  // 본보기에는 있는데 아무 획도 없는 자리의 무게
const PLACE = 1.2; // 모양보다 자리를 얼마나 믿나

export const boxOf = (points) => points.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

/** 획의 점을 같은 간격으로 */
export function even(stroke, gap = GAP) {
  const out = [stroke[0]];
  let left = gap;
  for (let i = 1; i < stroke.length; i += 1) {
    let [a, b] = [stroke[i - 1], stroke[i]];
    let long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (long >= left) {
      a = [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long];
      out.push(a);
      long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      left = gap;
    }
    left -= long;
  }
  const end = stroke[stroke.length - 1];
  const last = out[out.length - 1];
  if (Math.hypot(end[0] - last[0], end[1] - last[1]) > gap / 3) out.push(end);
  return out;
}

/** 손떨림을 펴 줌 (끝점은 그대로) */
export function smooth(stroke, times = 2) {
  let out = stroke;
  for (let t = 0; t < times; t += 1) out = out.map((p, i) => (i === 0 || i === out.length - 1 ? p : [0, 1].map((k) => (out[i - 1][k] + 2 * p[k] + out[i + 1][k]) / 4)));
  return out;
}

/** 점을 상자 from 에서 to 로 옮김. 납작한 상자(ㅡ ㅣ)는 다른 쪽 비율을 따름 */
export function mover(from, to) {
  const ratio = [0, 1].map((k) => (from[k + 2] - from[k] > 20 ? (to[k + 2] - to[k]) / (from[k + 2] - from[k]) : 0));
  const scale = [ratio[0] || ratio[1] || 1, ratio[1] || ratio[0] || 1];
  const mid = (box, k) => (box[k] + box[k + 2]) / 2;
  return (p) => [0, 1].map((k) => mid(to, k) + (p[k] - mid(from, k)) * scale[k]);
}

/** 점에서 가장 가까운 획까지 거리 (방향 turn 을 주면 어긋난 만큼 더함) */
function near(p, strokes, turn) {
  let best = 250;
  for (const s of strokes) {
    for (let i = 1; i < s.length; i += 1) {
      const [a, b] = [s[i - 1], s[i]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const long = dx * dx + dy * dy;
      const t = long ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long)) : 0;
      let d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
      if (turn && long && d < best) d += (TURN * Math.abs(turn[0] * dy - turn[1] * dx)) / Math.sqrt(long);
      if (d < best) best = d;
    }
  }
  return best;
}

/** 점마다 획이 나아가는 방향 (길이 1) */
const turns = (stroke) => stroke.map((_, i) => {
  const [a, b] = [stroke[Math.max(0, i - 2)], stroke[Math.min(stroke.length - 1, i + 2)]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
});

/** 낱자를 본보기에 처음 겹쳐 볼 때의 자리 (사람마다 첫소리가 크거나 받침이 커서 여러 가지로 해 봄): [가로, 세로] 가운데를 옮기는 정도 */
const STARTS = [[0, 0], [0, 0.12], [0, -0.12], [0.12, 0], [-0.12, 0], [0.12, 0.12], [-0.12, -0.12]];
const bend = (move, [bx, by]) => (p) => { // 테두리는 그대로 두고 가운데만 밀기
  const [x, y] = move(p);
  const push = (v, k) => v + k * 4000 * Math.max(0, (v / 1000) * (1 - v / 1000));
  return [push(x, bx * 0.25), push(y, by * 0.25)];
};

/**
 * strokes: [[[x, y]…]…]. inOrder: 쓴 차례대로인가 (사진에서 읽은 획은 차례를 모름)
 * → 자리마다 { jamo, box(본보기 자리), role, strokes }. 빠진 낱자가 있으면 그 strokes 가 빈 배열
 */
export function split(syllable, strokes, inOrder = true) {
  const pieces = layout(syllable).flatMap((r) => r.parts.map(([jamo, box]) => ({ role: r.role, jamo, box, model: modelStrokes(jamo, box) })));
  const lines = strokes.filter((s) => s.length).map((s) => even(s));
  const points = lines.flatMap((s) => { const t = turns(s); return s.map((p, j) => ({ p, turn: s.length > 1 ? t[j] : null, start: j === 0 })); });
  if (!points.length) return Object.assign(pieces.map((p) => ({ ...p, strokes: [] })), { cost: Infinity });
  const whole = mover(boxOf(points.map((q) => q.p)), boxOf(pieces.flatMap((q) => q.model.flat())));
  const seen = new Map();
  const judge = (owner) => { // 낱자마다 제 모양과 얼마나 닮았나 + 제자리에 있나
    let sum = 0;
    pieces.forEach((piece, k) => {
      const mine = points.filter((_, i) => owner[i] === k);
      const key = `${k}:${owner.map((o) => (o === k ? 1 : 0)).join('')}`;
      if (!seen.has(key)) {
        const fit = mine.length ? mover(boxOf(mine.map((q) => q.p)), boxOf(piece.model.flat())) : whole;
        seen.set(key, mine.reduce((n, q) => n + near(fit(q.p), piece.model, q.turn) + PLACE * near(whole(q.p), piece.model), 0) + HOLE * empty(mine.map((q) => fit(q.p)), piece.model));
      }
      sum += seen.get(key);
    });
    return sum;
  };
  let owner;
  let least = Infinity;
  for (const start of STARTS) {
    const first = bend(whole, start);
    let fits = pieces.map(() => first);
    for (let round = 0; round < 2; round += 1) {
      let got = assign(points, pieces, fits, inOrder);
      let total = judge(got);
      for (let better = true; better;) { // 획을 하나씩 옆 낱자로 옮겨 보며 더 닮은 쪽으로
        better = false;
        for (const [from, to] of runs(points, got)) {
          for (let k = 0; k < pieces.length; k += 1) {
            if (k === got[from]) continue;
            const other = got.map((o, i) => (i >= from && i < to ? k : o));
            const score = judge(other);
            if (score < total - 1) [got, total, better] = [other, score, true];
          }
        }
      }
      if (total < least) [least, owner] = [total, got];
      fits = pieces.map((piece, k) => { // 나눈 결과로 자리를 다시 맞춤
        const mine = points.filter((_, i) => got[i] === k).map((q) => q.p);
        if (mine.length < 5) return first;
        const fit = mover(boxOf(mine), boxOf(piece.model.flat()));
        return (p) => { const [a, b] = [fit(p), first(p)]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
      });
    }
  }
  const done = pieces.map((piece, k) => {
    const out = [];
    points.forEach((q, i) => {
      if (owner[i] !== k) return;
      if (q.start || owner[i - 1] !== k) out.push([]);
      out[out.length - 1].push(q.p);
    });
    return { ...piece, strokes: out.filter((s, _, list) => s.length > 1 || list.length === 1).map((s) => smooth(s)) };
  });
  return Object.assign(done, { cost: least / points.length }); // 점 하나마다 본보기와 얼마나 다른가
}

/** 본보기 획 가운데 아무것도 안 쓴 자리가 얼마나 되나 */
const empty = (mine, model) => model.reduce((sum, s) => sum + even(s, GAP * 2).reduce((n, p) => n + 2 * mine.reduce((d, q) => Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])), 250), 0), 0);

/** 한 낱자로 묶인 획 토막들 [처음, 끝) */
function runs(points, owner) {
  const out = [];
  points.forEach((q, i) => { if (q.start || owner[i] !== owner[i - 1]) out.push([i, i]); out[out.length - 1][1] = i + 1; });
  return out;
}

/** 점마다 어느 낱자인지 고름 (가장 싼 길 찾기). inOrder 면 첫소리 → 가운뎃소리 → 받침 차례를 지킴 */
function assign(points, pieces, fits, inOrder) {
  const all = pieces.map((_, k) => k);
  const cost = points.map((q) => pieces.map((piece, k) => near(fits[k](q.p), piece.model, q.turn)));
  const from = [];
  let best = all.map((k) => (k === 0 || !inOrder ? cost[0][k] : Infinity));
  for (let i = 1; i < points.length; i += 1) {
    const cut = points[i].start ? 0 : CUT;
    const back = all.map((k) => {
      const ways = inOrder ? [k, k - 1].filter((j) => j >= 0) : all;
      return ways.reduce((a, b) => (best[b] + (b === k ? 0 : cut) < best[a] + (a === k ? 0 : cut) ? b : a), k);
    });
    best = all.map((k) => best[back[k]] + (back[k] === k ? 0 : cut) + cost[i][k]);
    from.push(back);
  }
  let k = best.reduce((a, v, i) => (v <= best[a] ? i : a), 0);
  if (inOrder && best[pieces.length - 1] < Infinity) k = pieces.length - 1;
  const owner = [k];
  for (let i = from.length - 1; i >= 0; i -= 1) owner.unshift(k = from[i][k]);
  return owner;
}
