// PDF 의 작은 글자(지수, 아래 글자, 각주 번호)를 제 글자에 붙이고, 옆으로 누운 도장 글을 뺌. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { RAISED } from './md.js';

const raised = (text) => (/^[\d+\-−]+$/.test(text) ? [...text.replace(/−/g, '-')].map((c) => RAISED[c]).join('') : /^[\p{L}\d]+$/u.test(text) ? `^${text}` : text);
const usualSize = (runs) => {
  const n = new Map();
  for (const { size, text } of runs) { const key = Math.round(size * 2) / 2; n.set(key, (n.get(key) ?? 0) + text.length); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
};
/** runs: [{ x, y(글자 밑줄), w, size, text }] → { runs, count: 붙인 수 }. '10' 위의 '19' → '10¹⁹', 'd' 아래의 'k' → 'd_k' */
export function attachSmall(runs) {
  const usual = usualSize(runs);
  const small = runs.filter(({ size, text }) => size < usual * 0.85 && text.trim().length <= 6);
  const gone = new Set();
  const list = runs.map((run) => ({ ...run }));
  for (const [i, run] of runs.entries()) {
    if (!small.includes(run)) continue;
    const text = run.text.trim();
    const near = list.filter((one, k) => k !== i && !gone.has(one) && one.size > run.size * 1.2 && Math.abs(one.y - run.y) < one.size * 0.75);
    const base = near.find(({ x, w, size }) => run.x - x - w > -size * 0.2 && run.x - x - w < size * 0.35);
    const up = base && (base.y - run.y) / base.size;
    if (base && (up > 0.15 || (up < -0.05 && up > -0.45))) {
      base.text = `${base.text.trimEnd()}${up > 0 ? raised(text) : /^[\p{L}\d]+$/u.test(text) ? `_${text}` : text}`;
      base.w = Math.max(base.w, run.x + run.w - base.x);
      gone.add(list[i]);
      continue;
    }
    const next = /^[\d∗*†‡]+$/.test(text) && near.find((one) => one.x - run.x - run.w > -one.size * 0.2 && one.x - run.x - run.w < one.size * 0.35 && one.y - run.y > one.size * 0.15); // 각주 앞의 번호
    if (next) { Object.assign(next, { text: `${raised(text)} ${next.text.trimStart()}`, w: next.x + next.w - run.x, x: run.x }); gone.add(list[i]); }
  }
  return { runs: list.filter((run) => !gone.has(run)), count: gone.size };
}

const MARGIN = 0.1;
/** 쪽 가장자리에 옆으로 누운 글(논문 등록 번호, 도장 글)은 뺌. items: pdf.js 의 글 조각 */
export const upright = (items, view) => items.filter(({ transform: [a, b, , , e, f] }) => {
  const [[x0, y0], [x1, y1], [x]] = [view.convertToViewportPoint(0, 0), view.convertToViewportPoint(a, b), view.convertToViewportPoint(e, f)];
  return Math.abs(y1 - y0) < Math.abs(x1 - x0) || (x > view.width * MARGIN && x < view.width * (1 - MARGIN));
});
