// 조마다 같은 차례로 돌아가는 근무 (4조 3교대, 격일제 등). 화면 없음 (검사: tests/test_roster_tool.mjs)
// 차례는 글로 적음: 'DDEENN휴휴'. 근무 글자와 쉬는 날(휴·비·O). 글자가 두 자가 넘는 근무가 있으면 띄어 씀
import { canFollow, isNight, OFF } from './rules.js';

/** 고르는 차례: 근무 글자가 모두 있는 것만 보여 줌. crews: 몇 조로 도는지 */
export const CYCLES = [
  { text: 'D D E E N N 휴 휴', crews: 4, name: '4조 3교대, 이틀씩' },
  { text: 'D D D D D 휴 E E E E E 휴 N N N N N 휴 휴 휴', crews: 4, name: '4조 3교대, 닷새씩' },
  { text: '주 주 야 야 휴 휴', crews: 3, name: '3조 2교대, 이틀씩' },
  { text: '주 주 야 야 휴 휴 휴 휴', crews: 4, name: '4조 2교대, 이틀씩' },
  { text: '주 주 주 주 휴 휴 휴 휴 야 야 야 야 휴 휴 휴 휴', crews: 4, name: '4조 2교대, 나흘씩' },
  { text: '당 휴', crews: 2, name: '2조 격일 (하루 서고 하루 쉼)' },
  { text: '당 휴 휴', crews: 3, name: '3조 (하루 서고 이틀 쉼)' },
];

const REST = /^(?:휴|비|비번|o|off|오프)$/i;
/** 글 → 차례 ['D', …, '휴']. 모르는 글자가 있으면 null */
export function readCycle(text, shifts) {
  const codes = shifts.map(({ code }) => code);
  const parts = /\s/.test(text.trim()) ? text.trim().split(/[\s,]+/) : [...text.trim()];
  const steps = parts.map((one) => (REST.test(one) ? OFF : codes.find((code) => code.toLowerCase() === one.toLowerCase())));
  return steps.length > 1 && steps.length <= 60 && steps.every(Boolean) && steps.some((one) => one !== OFF) ? steps : null;
}
export const cyclesFor = (shifts) => CYCLES.filter(({ text }) => { const steps = readCycle(text, shifts); return steps && shifts.every(({ code }) => steps.includes(code)); });

/** 날짜 → 1970년부터 센 날 수. 달이 바뀌어도 차례가 끊기지 않게 */
const dayNumber = (key) => Date.parse(`${key}T00:00:00Z`) / 86400000;
/** 몇 조인지 (0부터). 정하지 않았으면 적은 차례대로 똑같이 나눔 */
export const crewOf = (plan, p) => Math.min(plan.cycle.crews - 1, plan.people[p].crew ?? Math.floor((p * plan.cycle.crews) / plan.people.length));

/** 그 사람이 그날 서야 하는 것. cycle: { text, crews, first: { key, step } } 1조가 key 날에 step 번째 */
export function turnOf(plan, p, key) {
  const steps = readCycle(plan.cycle.text, plan.shifts);
  const gap = steps.length / plan.cycle.crews;
  const { key: from, step } = plan.cycle.first;
  const at = Math.round(dayNumber(key) - dayNumber(from) + step + crewOf(plan, p) * gap);
  return steps[((at % steps.length) + steps.length) % steps.length];
}
/** 차례대로 채운 표. 정해진 칸은 그대로 */
export const rowsBy = (plan, days, fixed) => plan.people.map((_, p) => days.map(({ key }, d) => fixed[p][d] || turnOf(plan, p, key)));

/** 차례에 맞는 규칙: 이어서 며칠, 밤 몇 번, 밤 뒤 며칠 (이대로 돌면 어긴 것이 아님) */
export function rulesBy(steps, shifts) {
  const by = new Map(shifts.map((one) => [one.code, one]));
  const twice = [...steps, ...steps];
  const longest = (test) => { let [most, now] = [0, 0]; for (const one of twice) { now = test(one) ? now + 1 : 0; most = Math.max(most, now); } return Math.min(most, 31); };
  const isDark = (one) => by.has(one) && isNight(by.get(one));
  const rests = steps.flatMap((one, i) => { if (!isDark(one) || isDark(twice[i + 1])) return []; const next = twice.slice(i + 1).findIndex((v) => by.has(v)); return [Math.max(0, next)]; });
  return { run: longest((one) => by.has(one)), nights: longest(isDark), rest: rests.length ? Math.min(...rests) : 0 };
}
/** 이어서 못 하는 순서가 들어 있으면 그 두 근무 */
export function badTurn(steps, shifts) {
  const by = new Map(shifts.map((one) => [one.code, one]));
  const i = steps.findIndex((one, n) => { const [a, b] = [by.get(one), by.get(steps[(n + 1) % steps.length])]; return a && b && !canFollow(a, b); });
  return i < 0 ? null : [by.get(steps[i]), by.get(steps[(i + 1) % steps.length])];
}
