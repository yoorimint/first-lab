// 짜던 근무표를 이 브라우저에 넣어 둠. 마지막에 쓰던 것 하나 (달마다의 표까지)
const KEY = 'fl-roster';
const MOST = 14; // 남겨 두는 달
export function load() { try { const one = JSON.parse(localStorage.getItem(KEY)); return one?.plan?.people?.length && one.months ? one : null; } catch { return null; } }
export function save(team) {
  const months = Object.fromEntries(Object.entries(team.months).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, MOST));
  try { localStorage.setItem(KEY, JSON.stringify({ ...team, months })); return true; } catch { return false; }
}
