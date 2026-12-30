// 짜던 근무표들을 이 브라우저에 넣어 둠 (부서·가게마다 하나씩, 달마다의 표까지)
const KEY = 'fl-roster';
const [MONTHS, TEAMS] = [14, 6]; // 남겨 두는 달과 표
const isTeam = (one) => Boolean(one?.id && one.plan?.people?.length && one.months);
/** 마지막에 쓴 것부터 */
export function load() { try { const all = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(all) ? all.filter(isTeam) : []; } catch { return []; } }
export function save(team) {
  const months = Object.fromEntries(Object.entries(team.months).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, MONTHS));
  try { localStorage.setItem(KEY, JSON.stringify([{ ...team, months, savedAt: Date.now() }, ...load().filter(({ id }) => id !== team.id)].slice(0, TEAMS))); return true; } catch { return false; }
}
