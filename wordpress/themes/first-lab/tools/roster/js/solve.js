// 근무표 자동 짜기: 조금씩 바꿔 보며 나은 쪽으로 가는 방법(담금질). 화면 없음 (검사: tests/test_roster_tool.mjs)
import { cyclesFor, rowsBy } from './cycle.js';
import { canFollow, canOf, check, isNight, needOf, OFF, offGoal } from './rules.js';

/** 어긴 것의 무게. 큰 것부터 지킴 */
const LONG_OFF = 3; // 이보다 길게 몰아 쉬면 다른 때 몰아서 일하게 됨
const COST = { short: 900, order: 1200, run: 700, nights: 700, rest: 500, chief: 800, over: 450, extra: 10, offLess: 90, offMore: 30, offOver: 110, nightEven: 45, kindEven: 5, redEven: 14, oneNight: 60, oneWork: 26, oneOff: 14, longOff: 9, change: 5, soon: 240 };

/** plan·days·fixed(사람마다 정해진 칸, 빈 칸은 '') → 풀 준비 */
function prepare(plan, days, fixed) {
  const { shifts, rules, people } = plan;
  const codes = shifts.map(({ code }) => code);
  const [S, D, P] = [shifts.length, days.length, people.length];
  const dark = [false, ...shifts.map(isNight)];
  const follows = [Array(S + 1).fill(true), ...shifts.map((a) => [true, ...shifts.map((b) => canFollow(a, b))])];
  const toNo = (value) => codes.indexOf(value) + 1; // 0 은 쉼, 근무는 1부터
  const total = (list, code) => list.reduce((n, day) => n + needOf(plan, day, code), 0);
  const spare = rules.fill ? 0 : Math.floor(days.length - codes.reduce((n, code) => n + total(days, code), 0) / P); // 사람이 남아 더 쉬는 만큼도 똑같이 나눔
  const free = people.map((_, p) => days.map((__, d) => !fixed[p][d]));
  const leave = people.map((_, p) => days.reduce((n, __, d) => n + (fixed[p][d] && fixed[p][d] !== OFF && !toNo(fixed[p][d]) ? 1 : 0), 0));
  return {
    S, D, P, dark, follows, toNo, free, leave, codes, rules,
    red: days.map(({ isRed }) => isRed),
    allowed: people.map((person) => [0, ...canOf(person, shifts).map(toNo)]),
    need: days.map((day) => [0, ...codes.map((code) => needOf(plan, day, code))]),
    chief: people.map((person) => (person.chief ? 1 : 0)),
    tail: people.map(({ tail = [] }) => tail.map(toNo)),
    goal: people.map((person, p) => { const goal = offGoal(plan, person, days); return goal === null ? null : Math.max(Math.min(goal, D) + leave[p], person.offs === undefined ? spare : 0); }),
    fill: toNo(rules.fill),
    // 한 사람이 맡을 평균. 고르기는 평균에서 벗어난 만큼만 셈 (그냥 제곱하면 덜 세울수록 점수가 좋아져 빈자리가 남음)
    share: codes.map((code) => total(days, code) / Math.max(1, people.filter((person) => canOf(person, shifts).includes(code)).length)),
    redShare: codes.reduce((n, code) => n + total(days.filter(({ isRed }) => isRed), code), 0) / P,
  };
}

function rowCost(q, p, row) {
  const { D, S, dark, follows, red, tail, goal, rules, allowed } = q;
  const past = tail[p];
  const T = past.length;
  let [cost, run, nights, off, reds, rested] = [0, 0, 0, 0, 0, 99];
  let idle = 0; // 이어서 쉰 날
  let last = -99; // 당직: 지난 당직에서 며칠
  const by = new Array(S + 1).fill(0);
  for (let i = -T; i < D; i += 1) {
    const now = i < 0 ? past[i + T] : row[i];
    const prev = i === -T ? 0 : i <= 0 ? past[i + T - 1] : row[i - 1];
    idle = now ? 0 : idle + 1;
    if (idle > LONG_OFF && i >= 0 && !rules.isDuty) cost += COST.longOff * (idle - LONG_OFF);
    if (now) {
      if (i >= 0) {
        by[now] += 1;
        if (red[i]) reds += 1;
        if (prev && !follows[prev][now]) cost += COST.order;
        else if (prev && prev !== now) cost += COST.change;
        if (rested < rules.rest && !(prev && !follows[prev][now])) cost += COST.rest * (rules.rest - rested);
      }
      if (rules.isDuty) { if (i >= 0) cost += COST.soon / (i - last) ** 2; last = i; }
      run += 1;
      if (run > rules.run && i >= 0) cost += COST.run;
      if (dark[now]) { nights += 1; rested = 99; if (rules.nights && nights > rules.nights && i >= 0) cost += COST.nights; }
      else { if (nights) { if (i >= 0 && prev && follows[prev][now] && rules.rest) cost += COST.rest * rules.rest; nights = 0; } rested = 99; }
    } else {
      if (i >= 0) {
        off += 1;
        if (run === 1 && i > 0 && !rules.isDuty) cost += COST.oneWork;
        if (nights === 1 && rules.nights > 1 && i > 0) cost += COST.oneNight;
        if (!rules.isDuty && i > 0 && i < D - 1 && prev && row[i + 1]) cost += COST.oneOff;
      }
      if (nights) rested = 1; else if (rested < 99) rested += 1;
      [run, nights] = [0, 0];
    }
  }
  if (goal[p] !== null) { const gap = off - goal[p]; cost += gap < 0 ? COST.offLess * gap * gap : (q.fill ? COST.offOver : COST.offMore) * Math.min(gap * gap, gap * 3 - 2); } // 많이 남는 사람(한 가지만 하는 사람)을 억지로 끼워 넣지 않게
  const kinds = allowed[p].length - 1;
  for (let s = 1; s <= S; s += 1) cost += (by[s] - q.share[s - 1]) ** 2 * (dark[s] ? COST.nightEven : COST.kindEven) * (kinds > 1 || rules.isDuty ? 1 : 0.2);
  return cost + (reds - q.redShare) ** 2 * COST.redEven;
}

function dayCost(q, table, d) {
  const { S, P, need, chief, rules, fill } = q;
  const count = new Array(S + 1).fill(0);
  const heads = new Array(S + 1).fill(0);
  for (let p = 0; p < P; p += 1) { const now = table[p][d]; count[now] += 1; heads[now] += chief[p]; }
  let cost = 0;
  for (let s = 1; s <= S; s += 1) {
    const gap = count[s] - need[d][s];
    if (gap < 0) cost += COST.short * gap * gap;
    else if (gap) cost += (s === fill && !q.red[d] ? COST.extra : COST.over) * gap * gap;
    if (rules.chief && need[d][s] && count[s] && !heads[s]) cost += COST.chief;
  }
  return cost;
}

/** 섞는 수 (같은 씨앗이면 같은 표) */
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 한 번에 바꿔 볼 칸들 → [[p, d, 새 값], …] */
function move(q, table, random) {
  const { P, D, free, allowed } = q;
  const any = (n) => Math.floor(random() * n);
  const [p, d, how] = [any(P), any(D), random()];
  if (how < 0.35) return free[p][d] ? [[p, d, allowed[p][any(allowed[p].length)]]] : null;
  const long = how < 0.6 ? 1 : 1 + any(7);
  if (how < 0.9) { // 두 사람이 며칠을 통째로 맞바꿈
    const other = any(P);
    if (other === p) return null;
    const out = [];
    for (let i = d; i < Math.min(D, d + long); i += 1) {
      const [a, b] = [table[p][i], table[other][i]];
      if (a === b) continue;
      if (!free[p][i] || !free[other][i] || !allowed[p].includes(b) || !allowed[other].includes(a)) return null;
      out.push([p, i, b], [other, i, a]);
    }
    return out;
  }
  const e = any(D); // 한 사람의 두 날을 맞바꿈
  return e !== d && free[p][d] && free[p][e] ? [[p, d, table[p][e]], [p, e, table[p][d]]] : null;
}

/** 사람이 많을수록 더 여러 번 바꿔 봄 */
export const roundsFor = ({ people }) => Math.min(4000000, 400000 + people.length * 60000);
/**
 * → { rows, cost }. fixed: 사람마다 정해진 칸 (빈 칸은 ''), 그대로 둠. tell(0~1) 이 false 를 돌려주면 거기서 멈추고 가장 나은 표를 줌
 */
export function solve(plan, days, fixed, { rounds = roundsFor(plan), seed = 1, tell = () => true, start = null } = {}) {
  const q = prepare(plan, days, fixed);
  const { P, D } = q;
  const random = dice(seed);
  const table = fixed.map((row, p) => row.map((value, d) => (q.free[p][d] ? (start && q.allowed[p].includes(q.toNo(start[p][d])) ? q.toNo(start[p][d]) : 0) : q.toNo(value))));
  for (let d = 0; d < D && !start; d += 1) for (let s = 1; s <= q.S; s += 1) { // 처음에는 필요한 만큼 아무나
    let left = q.need[d][s] - table.filter((row) => row[d] === s).length;
    for (let n = 0; n < P && left > 0; n += 1) { const p = (n + d * 3) % P; if (q.free[p][d] && !table[p][d] && q.allowed[p].includes(s)) { table[p][d] = s; left -= 1; } }
  }
  const rowCosts = table.map((row, p) => rowCost(q, p, row));
  const dayCosts = Array.from({ length: D }, (_, d) => dayCost(q, table, d));
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  let cost = sum(rowCosts) + sum(dayCosts);
  let best = { cost, table: table.map((row) => [...row]) };
  const [hot, cold] = [start ? 40 : 500, 3]; // 이미 맞는 표에서 시작하면 조금만 흔듦
  for (let n = 0; n < rounds; n += 1) {
    if (n % 20000 === 0 && tell(n / rounds) === false) break;
    const heat = hot * (cold / hot) ** (n / rounds);
    const steps = move(q, table, random);
    if (!steps?.length) continue;
    const old = steps.map(([p, d]) => table[p][d]);
    if (steps.length === 1 && old[0] === steps[0][2]) continue;
    steps.forEach(([p, d, value]) => { table[p][d] = value; });
    const [ps, ds] = [[...new Set(steps.map(([p]) => p))], [...new Set(steps.map(([, d]) => d))]];
    const newRows = ps.map((p) => rowCost(q, p, table[p]));
    const sameDay = steps.length > 1 && !q.rules.chief && ps.length === 2; // 같은 날 맞바꾸면 날마다의 사람 수는 그대로
    const newDays = sameDay ? [] : ds.map((d) => dayCost(q, table, d));
    const gap = newRows.reduce((a, c, i) => a + c - rowCosts[ps[i]], 0) + newDays.reduce((a, c, i) => a + c - dayCosts[ds[i]], 0);
    if (gap <= 0 || random() < Math.exp(-gap / heat)) {
      ps.forEach((p, i) => { rowCosts[p] = newRows[i]; });
      newDays.forEach((c, i) => { dayCosts[ds[i]] = c; });
      cost += gap;
      if (cost < best.cost - 1e-6) best = { cost, table: table.map((row) => [...row]) };
    } else steps.forEach(([p, d], i) => { table[p][d] = old[i]; });
  }
  return { cost: best.cost, rows: best.table.map((row, p) => row.map((s, d) => (q.free[p][d] ? (s ? q.codes[s - 1] : OFF) : fixed[p][d]))) };
}

/** 어긴 곳이 남으면 조별로 돌아가는 차례에서, 그래도 남으면 다른 데서 다시 시작해 봄. 사람이 모자라면 어차피 남으니 한 번만 */
export function solveWell(plan, days, fixed, { seed = 1, tell = () => true, rounds = roundsFor(plan) } = {}) {
  const { need, have } = supply(plan, days);
  const turns = cyclesFor(plan.shifts).map(({ text, crews }) => ({ rounds: rounds / 3, start: rowsBy({ ...plan, cycle: { text, crews, first: { key: days[0].key, step: 0 } } }, days, fixed) }));
  const ways = [{ rounds }, ...(need > have ? [] : [...turns, { rounds, seed: seed + 1000 }, { rounds, seed: seed + 2000 }])];
  let best = null;
  for (const [n, way] of ways.entries()) {
    const one = solve(plan, days, fixed, { seed, ...way, tell: (ratio) => tell(n ? 0.9 + ((n - 1 + ratio) / ways.length) * 0.1 : ratio * 0.9) });
    const bads = check(plan, one.rows, days).filter(({ bad }) => bad).length;
    if (!best || bads < best.bads || (bads === best.bads && one.cost < best.cost)) best = { ...one, bads };
    if (!bads) break;
  }
  return best;
}

/** 짜기 전에 사람 수로 따져 봄 → { need 필요한 근무 수, have 할 수 있는 근무 수 }. 당직은 null */
export function supply(plan, days) {
  const need = days.reduce((n, day) => n + plan.shifts.reduce((m, { code }) => m + needOf(plan, day, code), 0), 0);
  const have = plan.people.reduce((n, person) => { const goal = offGoal(plan, person, days); return n + (goal === null ? days.length : days.length - goal); }, 0);
  return { need, have };
}
