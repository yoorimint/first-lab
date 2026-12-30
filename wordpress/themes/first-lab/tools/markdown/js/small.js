// PDF 의 작은 글자(지수, 아래 글자, 각주 번호)를 제 글자에 붙이고, 옆으로 누운 도장 글을 뺌. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { RAISED } from './md.js';

const raised = (text) => {
  if (/^[\d+\-−]+$/.test(text)) return [...text.replace(/−/g, '-')].map((c) => RAISED[c]).join('');
  if (/^[\p{L}\d]+$/u.test(text)) return `^${text}`;
  return /[\p{L}\d]/u.test(text) && text.length > 1 ? `^(${text.replace(/−/g, '-')})` : text;
};
const usualSize = (runs) => {
  const n = new Map();
  for (const { size, text } of runs) { const key = Math.round(size * 2) / 2; n.set(key, (n.get(key) ?? 0) + text.length); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
};
/** 나란한 작은 글자 토막을 하나로: '2' 'i/d' 'model' → '2i/d_model' */
function chained(runs, limit) {
  const isSmall = ({ size }) => size < limit;
  const out = [];
  for (const run of runs) {
    const last = out.at(-1);
    const gap = last && run.x - last.x - last.w;
    const joins = last && isSmall(last) && isSmall(run) && gap > -last.size * 0.2 && gap < last.size * 0.3 && Math.abs(run.y - last.y) < last.size * 0.6 && (last.text + run.text).length <= 14;
    if (!joins) { out.push({ ...run, pieces: [run] }); continue; }
    last.pieces.push(run);
    last.text = last.text.trimEnd() + (run.y - last.y > last.size * 0.12 ? '_' : '') + run.text.trim();
    last.w = run.x + run.w - last.x;
  }
  return out;
}
/** runs: [{ x, y(글자 밑줄), w, size, text }] → { runs, count: 붙인 수 }. '10' 위의 '19' → '10¹⁹', 'd' 아래의 'k' → 'd_k' */
export function attachSmall(runs) {
  const usual = usualSize(runs);
  const list = chained(runs, usual * 0.85).map((run) => ({ ...run, end: run.x + run.w })); // end: 작은 글자를 붙이기 전의 오른쪽 끝
  const small = list.filter(({ size, text }) => size < usual * 0.85 && text.trim().length <= 14);
  const gone = new Set();
  const nearOf = (run) => list.filter((one) => one !== run && !gone.has(one) && one.size > run.size * 1.2 && Math.abs(one.y - run.y) < one.size * 0.75);
  const baseOf = (run) => nearOf(run).find(({ x, w, end, size }) => run.x - end > -size * 0.2 && run.x - x - w < size * 0.35);
  const rise = (run, base) => (base.y - run.y) / base.size;
  const attach = (run, base, text) => {
    base.text = base.text.trimEnd() + text;
    base.w = Math.max(base.w, run.x + run.w - base.x);
    gone.add(run);
  };
  for (const run of small) { // 아래 글자부터: 'd' 에 'model' 과 '-0.5' 가 같이 붙으면 d_model^(-0.5)
    const base = baseOf(run);
    const text = run.text.trim();
    if (base && rise(run, base) < -0.05 && rise(run, base) > -0.45) attach(run, base, /^[\p{L}\d]+$/u.test(text) ? `_${text}` : text);
  }
  for (const run of small) {
    if (gone.has(run)) continue;
    const text = run.text.trim();
    const base = baseOf(run);
    if (base && rise(run, base) > 0.15) { attach(run, base, raised(text)); continue; }
    const next = /^[\d∗*†‡]+$/.test(text) && nearOf(run).find((one) => one.x - run.x - run.w > -one.size * 0.2 && one.x - run.x - run.w < one.size * 0.35 && one.y - run.y > one.size * 0.15); // 각주 앞의 번호
    if (next) { Object.assign(next, { text: `${raised(text)} ${next.text.trimStart()}`, w: next.x + next.w - run.x, x: run.x }); gone.add(run); }
  }
  return { runs: list.filter((run) => !gone.has(run)).flatMap(({ end, pieces, ...run }) => (pieces.length > 1 ? pieces : [run])), count: gone.size }; // 붙일 데가 없던 작은 글은 원래 토막대로
}

const MARGIN = 0.1;
const FIGURE = 10; // 옆으로 누운 토막이 이만큼 있으면 그림 속 글자
/** 옆으로 누운 글을 가려냄. 쪽 가장자리의 것(논문 등록 번호)은 빼고, 그림 속 글자는 한 줄로 모음. items: pdf.js 의 글 조각 → { items, figure } */
export function upright(items, view) {
  const lying = (one) => {
    const [a, b] = one.transform;
    const [[x0, y0], [x1, y1]] = [view.convertToViewportPoint(0, 0), view.convertToViewportPoint(a, b)];
    return one.str?.trim() && Math.abs(y1 - y0) > Math.abs(x1 - x0);
  };
  const atEdge = ({ transform }) => { const [x] = view.convertToViewportPoint(transform[4], transform[5]); return x < view.width * MARGIN || x > view.width * (1 - MARGIN); };
  const side = items.filter(lying);
  const inside = side.filter((one) => !atEdge(one));
  const words = inside.length >= FIGURE ? inside : [];
  const gone = new Set([...side.filter(atEdge), ...words]);
  return { items: items.filter((one) => !gone.has(one)), figure: [...new Set(words.map(({ str }) => str.trim()))].join(' ') };
}
