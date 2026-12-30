// 만든 그래프를 이 브라우저에 넣어 둠. 최근 것부터 스무 개
const KEY = 'fl-charts';
const MOST = 20;
export function list() { try { const all = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(all) ? all.filter((x) => x?.id && Array.isArray(x.grid)) : []; } catch { return []; } }
function write(all) { for (let n = MOST; n > 0; n -= 5) { try { localStorage.setItem(KEY, JSON.stringify(all.slice(0, n))); return true; } catch { /* 자리가 모자라면 오래된 것부터 뺌 */ } } return false; }
export const keep = (one) => write([one, ...list().filter((x) => x.id !== one.id)]);
export const drop = (id) => write(list().filter((x) => x.id !== id));
