// 쪽 번호 적기·나누기 계산 (화면 없이 검사할 수 있는 부분만 — tests/test_pdf_tool.mjs)

/** "1-3, 7, 10-" → [[0,1,2],[6],[9,…]] (묶음마다 0부터 세는 쪽 번호). 잘못 적으면 Error */
export function parseGroups(text, total) {
  const parts = String(text).replace(/[~–—]/g, '-').replace(/쪽|페이지/g, '').split(/[,\n]+/).map((s) => s.replace(/\s+/g, '')).filter(Boolean);
  if (!parts.length) throw new Error('쪽 번호를 적어 주세요 (예: 1-3, 7)');
  return parts.map((part) => {
    const m = /^(\d*)(-?)(\d*)$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new Error(`"${part}"는 쪽 번호가 아니에요 (예: 1-3, 7)`);
    const from = m[1] ? +m[1] : 1;
    const to = m[2] ? (m[3] ? +m[3] : total) : from;
    for (const n of [from, to]) if (n < 1 || n > total) throw new Error(`${n}쪽은 없어요 (모두 ${total}쪽)`);
    const step = from <= to ? 1 : -1; // 5-1 은 거꾸로
    return Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from - 1 + i * step);
  });
}

export const everyN = (total, n) => Array.from({ length: Math.ceil(total / n) }, (_, i) => Array.from({ length: Math.min(n, total - i * n) }, (__, j) => i * n + j));

/** 묶음 이름: [0,1,2] → "1-3쪽", [0,2] → "1외1쪽" */
export function groupName(group) {
  const [a, b] = [group[0] + 1, group.at(-1) + 1];
  if (group.length === 1) return `${a}쪽`;
  return Math.abs(b - a) + 1 === group.length ? `${a}-${b}쪽` : `${a}쪽외${group.length - 1}쪽`;
}

/** 앞면·뒷면을 따로 스캔한 두 묶음을 번갈아 끼우기. 뒷면은 보통 거꾸로 쌓여 있음 */
export function interleave(front, back, reverseBack) {
  const b = reverseBack ? [...back].reverse() : back;
  return Array.from({ length: Math.max(front.length, b.length) }, (_, i) => [front[i], b[i]]).flat().filter((x) => x !== undefined);
}

/** 고른 것들을 target 앞으로 옮김 (target 이 null 이면 맨 뒤) */
export function moveBefore(list, picked, target) {
  const moving = list.filter((x) => picked.has(x));
  const rest = list.filter((x) => !picked.has(x));
  let at = rest.length;
  if (target !== null) { // 놓은 자리가 고른 쪽이면 그 뒤의 첫 안 고른 쪽 앞으로
    const next = list.slice(list.indexOf(target)).find((x) => !picked.has(x));
    if (next) at = rest.indexOf(next);
  }
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

export const fileSize = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)}GB` : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024)).toLocaleString('ko-KR')}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);
