// 표 → 그릴 것들(ops). 화면·그림·SVG·영상이 모두 이 결과를 그림. t 는 움직이는 정도(0 처음, 1 다 그려짐)
// op: rect{x,y,w,h,fill,r:[네 귀]} line{points,color,thick,dash} area{points,fill,alpha} dot{x,y,r,fill,ring} slice{cx,cy,r0,r1,from,to,fill} text{text,x,y,size,bold,color,align,turn}
//     hit: { row, col } 이 있으면 눌러서 강조할 수 있음
import { inkOn, SHAPES, themeOf } from './theme.js';

export const KINDS = {
  bar: { name: '막대', by: '크기를 견줘요' },
  side: { name: '가로 막대', by: '이름이 길거나 순위를 보일 때' },
  stack: { name: '누적 막대', by: '합계와 그 속을 함께' },
  share: { name: '비율 막대', by: '100%를 어떻게 나눴는지' },
  line: { name: '꺾은선', by: '시간에 따라 바뀌는 값' },
  pie: { name: '원', by: '전체에서 차지하는 몫' },
  race: { name: '순위 경주 영상', by: '순위가 움직여요' },
};
export const MOST = { pie: 8, race: 12 };

const sum = (list) => list.reduce((a, b) => a + b, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const full = (v) => v !== null && v !== undefined;

// ── 숫자 적기
export const digitsOf = (values) => Math.min(2, Math.max(0, ...values.filter(full).map((v) => (String(Number(v.toFixed(2))).split('.')[1] ?? '').length)));
export const show = (v, digits = 0) => v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const STEPS = [[1e12, '조'], [1e8, '억'], [1e4, '만']];
/** 큰 수를 '12만', '3.5억' 으로. 단위에 이미 만·억이 있으면(만 원) 그대로 */
export function short(v, unit = '', most = Infinity) {
  const step = /^[천만억조]/.test(unit.trim()) ? null : STEPS.find(([n]) => Math.abs(v) >= n && (Math.abs(v) >= 1e5 || most >= 1e5));
  if (!step) return show(v, digitsOf([v]));
  const n = v / step[0];
  return show(n, Math.abs(n) >= 100 ? 0 : digitsOf([Number(n.toFixed(1))])) + step[1];
}

/** 여러 수를 같은 자리로 짧게 적는 법 (54.5만, 50.0만). 줄일 만큼 크지 않으면 null */
function briefly(values, unit) {
  const most = Math.max(0, ...values.map(Math.abs));
  const step = /^[천만억조]/.test(unit.trim()) ? null : STEPS.find(([n]) => most >= n && most >= 1e5);
  if (!step) return null;
  const digits = most / step[0] >= 100 ? 0 : digitsOf(values.map((v) => Number((v / step[0]).toFixed(1))));
  return (v) => (v ? show(v / step[0], digits) + step[1] : '0');
}

/** 눈금: 보기 좋은 수로 다섯 칸 안팎. zero 면 0 을 꼭 넣음 */
export function scaleOf(values, zero = true) {
  const list = values.filter(full);
  let [low, high] = [Math.min(...list), Math.max(...list)];
  if (!list.length) [low, high] = [0, 1];
  if (zero) [low, high] = [Math.min(0, low), Math.max(0, high)];
  if (low === high) { if (low === 0) high = 1; else { const pad = Math.abs(low) * 0.1; low -= pad; high += pad; } }
  const raw = (high - low) / 5;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw * 0.999);
  const from = Math.floor(low / step + 1e-9) * step;
  return { low: from, high: Math.ceil(high / step - 1e-9) * step, step };
}
const ticks = ({ low, high, step }) => Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => Number((low + i * step).toPrecision(12)));

// ── 글 나누기
/** 폭에 맞게 줄을 나눔. 낱말째 넘기고, 한 낱말이 넘치면 글자에서 끊음 */
export function wrap(text, width, size, measure, bold = false) {
  const rows = [''];
  for (const word of String(text).split(/(\s+)/)) {
    if (measure(rows.at(-1) + word, size, bold) <= width) { rows[rows.length - 1] += word; continue; }
    if (!word.trim()) { continue; }
    if (rows.at(-1).trim()) rows.push('');
    for (const ch of word) { if (rows.at(-1) && measure(rows.at(-1) + ch, size, bold) > width) rows.push(''); rows[rows.length - 1] += ch; }
  }
  return rows.map((r) => r.trim()).filter(Boolean);
}
function cut(text, width, size, measure, bold) {
  if (measure(text, size, bold) <= width) return text;
  let t = text;
  while (t && measure(`${t}…`, size, bold) > width) t = [...t].slice(0, -1).join('');
  return `${t.trimEnd()}…`;
}
const lines = (rows, x, y, size, color, more = {}) => rows.map((text, i) => ({ op: 'text', text, x, y: y + i * size * 1.25, size, color, align: 'left', ...more }));

// ── 표 손질
/** 큰 순서·작은 순서로. rows 는 원래 표의 몇째 줄인지 */
export function sorted(data, how) {
  if (how !== 'big' && how !== 'small') return data;
  const total = data.labels.map((_, i) => sum(data.series.map((s) => s.values[i] ?? 0)));
  const order = data.labels.map((_, i) => i).sort((a, b) => (how === 'big' ? total[b] - total[a] : total[a] - total[b]) || a - b);
  return { ...data, labels: order.map((i) => data.labels[i]), rows: order.map((i) => data.rows[i]), series: data.series.map((s) => ({ ...s, values: order.map((i) => s.values[i]) })) };
}
/** 원 그래프의 조각들: 0 이하는 빼고, 여덟 개가 넘으면 작은 것부터 '기타' 로 */
export function slicesOf(data, how, col = 0) {
  const s = data.series[Math.min(col, data.series.length - 1)];
  let list = data.labels.map((label, i) => ({ label, value: s?.values[i] ?? 0, row: data.rows[i] })).filter((x) => x.value > 0);
  const others = list.filter((x) => /^(기타|그\s?외|그\s?밖)/.test(x.label));
  list = list.filter((x) => !others.includes(x));
  if (how === 'big' || (how !== 'small' && list.length > MOST.pie - others.length)) list.sort((a, b) => b.value - a.value);
  if (how === 'small') list.sort((a, b) => a.value - b.value);
  const room = MOST.pie - (others.length ? 1 : 0);
  if (list.length > room) { const by = [...list].sort((a, b) => b.value - a.value); const keep = new Set(by.slice(0, MOST.pie - 1)); others.push(...list.filter((x) => !keep.has(x))); list = list.filter((x) => keep.has(x)); }
  if (others.length) list.push({ label: others.length > 1 ? `기타 ${others.length}개` : others[0].label, value: sum(others.map((x) => x.value)), row: others.length > 1 ? -1 : others[0].row, rest: true });
  return list;
}

// ── 바깥: 제목·단위·범례·자료
function outside(chart, { W, H, k, theme }, measure, names) {
  const m = 44 * k;
  const ops = [{ op: 'rect', x: 0, y: 0, w: W, h: H, fill: theme.bg, back: true }];
  let top = m;
  const small = 20 * k;
  const unit = chart.unit?.trim() ? `단위: ${chart.unit.trim()}` : '';
  let beside = false; // 단위를 제목과 같은 줄에
  if (chart.title?.trim()) {
    const size = 38 * k;
    const rows = wrap(chart.title, W - m * 2, size, measure, true).slice(0, 3);
    ops.push(...lines(rows, m, top + size * 0.86, size, theme.ink, { bold: true }));
    beside = Boolean(unit) && measure(rows.at(-1), size, true) + measure(unit, small) + 40 * k < W - m * 2;
    if (beside) ops.push({ op: 'text', text: unit, x: W - m, y: top + (rows.length - 1) * size * 1.25 + size * 0.86, size: small, color: theme.soft, align: 'right' });
    top += rows.length * size * 1.25 + 8 * k;
  }
  const alone = unit && !beside;
  const room = W - m * 2 - (alone ? measure(unit, small) + 24 * k : 0);
  if (alone) ops.push({ op: 'text', text: unit, x: W - m, y: top + small, size: small, color: theme.soft, align: 'right' });
  if (names.length) {
    const size = 21 * k;
    let [x, y] = [m, top + small];
    for (const [i, name] of names.entries()) {
      const text = cut(name, room * 0.6, size, measure);
      const w = size * 1.25 + measure(text, size);
      if (x > m && x + w > m + room) { x = m; y += size * 1.5; }
      ops.push({ op: 'rect', x, y: y - size * 0.76, w: size * 0.85, h: size * 0.85, fill: theme.colors[i], r: Array(4).fill(3 * k) }, { op: 'text', text, x: x + size * 1.2, y, size, color: theme.ink, align: 'left' });
      x += w + 26 * k;
    }
    top = y + 14 * k;
  } else if (alone) top += small + 14 * k;
  let bottom = H - m;
  if (chart.source?.trim()) {
    const size = 17 * k;
    const rows = wrap(/^(자료|출처)/.test(chart.source.trim()) ? chart.source.trim() : `자료: ${chart.source.trim()}`, W - m * 2, size, measure).slice(0, 2);
    ops.push(...lines(rows, m, H - m * 0.72 - (rows.length - 1) * size * 1.25, size, theme.soft));
    bottom -= rows.length * size * 1.25 + 4 * k;
  }
  return { ops, area: { x: m, y: top + 18 * k, w: W - m * 2, h: bottom - top - 18 * k } };
}

/** 아래 이름들을 어떻게 적을지: 두 줄까지 → 띄엄띄엄(시간) → 비스듬히 */
function under(labels, slot, k, measure, ordered) {
  const base = 21 * k;
  for (const size of [base, base * 0.9, base * 0.8, base * 0.72]) {
    const rows = labels.map((l) => wrap(l, slot * 0.94, size, measure));
    const whole = rows.every((r, i) => r.length <= 2 && (r.length === 1 || /\s/.test(labels[i]) || labels[i].length > 5));
    if (whole) return { size, rows, h: Math.max(1, ...rows.map((r) => r.length)) * size * 1.25 };
  }
  const size = base * 0.8;
  if (ordered) {
    const wide = Math.max(...labels.map((l) => measure(l, size))) + size;
    const every = Math.ceil(wide / slot);
    return { size, rows: labels.map((l, i) => (i % every ? [] : [l])), h: size * 1.25, every };
  }
  const texts = labels.map((l) => cut(l, 190 * k, size, measure));
  const every = Math.max(1, Math.ceil((size * 1.15) / slot));
  return { size, turned: texts.map((l, i) => (i % every ? '' : l)), h: Math.max(...texts.map((l) => measure(l, size))) * 0.71 + size, every };
}

const strong = (chart, row, col) => !chart.focus || (chart.focus.row === undefined || chart.focus.row === row) && (chart.focus.col === undefined || chart.focus.col === col);

function columns(chart, data, box, area, t) {
  const { k, theme, measure, notes } = box;
  const { labels, series } = data;
  const piled = chart.kind !== 'bar';
  const share = chart.kind === 'share';
  const values = share ? series.map((s) => ({ ...s, values: s.values.map((v, i) => { const all = sum(series.map((x) => Math.max(0, x.values[i] ?? 0))); return full(v) && all ? (Math.max(0, v) / all) * 100 : null; }) })) : series;
  if (share && series.some((s) => s.values.some((v) => v < 0))) notes.push('0보다 작은 값은 비율로 나타낼 수 없어 뺐어요.');
  const ups = labels.map((_, i) => sum(values.map((s) => Math.max(0, s.values[i] ?? 0))));
  const downs = labels.map((_, i) => sum(values.map((s) => Math.min(0, s.values[i] ?? 0))));
  const scale = share ? { low: 0, high: 100, step: 20 } : scaleOf(piled ? [...ups, ...downs] : values.flatMap((s) => s.values));
  const unit = share ? '%' : chart.unit ?? '';
  const tick = (v) => (share ? `${v}%` : short(v, unit, Math.max(Math.abs(scale.low), scale.high)));
  const [fine, bold] = [18 * k, 21 * k];
  const left = area.x + Math.max(...ticks(scale).map((v) => measure(tick(v), fine))) + 14 * k;
  const slot = (area.x + area.w - left) / Math.max(1, labels.length);
  const names = under(labels, slot, k, measure, chart.ordered);
  const [top, bottom] = [area.y + bold * 1.3, area.y + area.h - names.h - 10 * k];
  const at = (v) => bottom - ((v - scale.low) / (scale.high - scale.low)) * (bottom - top);
  const ops = ticks(scale).flatMap((v) => [{ op: 'rect', x: left, y: at(v) - (v ? 0.5 : 0.8) * k, w: area.x + area.w - left, h: (v ? 1 : 1.6) * k, fill: v ? theme.faint : theme.axis }, { op: 'text', text: tick(v), x: left - 10 * k, y: at(v) + fine * 0.35, size: fine, color: theme.soft, align: 'right' }]);
  const n = piled ? 1 : values.length;
  const thick = Math.min((slot * (n > 1 ? 0.78 : 0.62)) / n, 92 * k);
  const digits = digitsOf(values.flatMap((s) => s.values));
  const say = (v) => (share ? `${show(v)}%` : show(v, digits));
  const whole = series.flatMap((s, c) => values[c].values).filter(full);
  const brief = briefly(whole, unit);
  /** 모두 들어가는 가장 큰 크기와 적는 법 { size, word } */
  const fit = (list, room, size) => { for (const word of brief ? [say, brief] : [say]) for (const z of [size, size * 0.85, size * 0.72]) if (list.every((v) => measure(word(v), z, true) <= room)) return { size: z, word }; return null; };
  const one = piled ? fit(whole, thick - 6 * k, bold * 0.86) ?? { size: bold * 0.62, word: brief ?? say } : fit(whole, n > 1 ? thick * 1.04 : slot * 0.96, bold);
  const over = chart.kind === 'stack' && values.length > 1 && !downs.some(Boolean) ? fit(ups, slot * 0.96, bold) : null;
  const wants = chart.values !== 'off';
  const gap = Math.min(2 * k, thick * 0.12);
  let missed = 0;
  labels.forEach((name, i) => {
    const mid = left + slot * (i + 0.5);
    const p = ease(t * 1.6 - (i / Math.max(1, labels.length)) * 0.6);
    if (names.turned) { if (names.turned[i]) ops.push({ op: 'text', text: names.turned[i], x: mid + names.size * 0.35, y: bottom + names.size * 1.1, size: names.size, color: theme.ink, align: 'right', turn: -45 }); } else ops.push(...lines(names.rows[i], mid, bottom + 10 * k + names.size, names.size, theme.ink, { align: 'center' }));
    let [up, down] = [0, 0];
    values.forEach((s, c) => {
      const v = s.values[i];
      if (!full(v)) return;
      const hit = { row: data.rows[i], col: s.at };
      const fill = strong(chart, hit.row, hit.col) ? theme.colors[c] : theme.calm;
      const last = piled && !values.slice(c + 1).some((x) => (v >= 0 ? x.values[i] > 0 : x.values[i] < 0));
      const [from, to] = piled ? (v >= 0 ? [up, up + v] : [down, down + v]) : [0, v];
      if (v >= 0) up = to; else down = to;
      const x = piled ? mid - thick / 2 : mid + (c - n / 2) * thick + (n > 1 ? gap / 2 : 0);
      const w = piled || n === 1 ? thick : thick - gap;
      const [y0, y1] = [at(from * p), at(to * p)];
      const r = !piled || last ? Math.min(4 * k, w / 2, Math.abs(y1 - y0)) : 0;
      const y = Math.min(y0, y1) + (piled && !last && v >= 0 ? gap : 0);
      const h = Math.max(v ? 0.8 * k : 0, Math.abs(y1 - y0) - (piled && !last ? gap : 0));
      ops.push({ op: 'rect', x, y, w, h, fill, r: v >= 0 ? [r, r, 0, 0] : [0, 0, r, r], hit });
      if (!wants || p < 0.98) return;
      const word = one?.word(v);
      if (!one || (piled && (h < one.size * 1.35 || measure(word, one.size, true) > thick - 4 * k))) { if (v) missed += 1; return; }
      ops.push({ op: 'text', text: word, x: piled ? mid : x + w / 2, y: piled ? y + h / 2 + one.size * 0.36 : v >= 0 ? y1 - 8 * k : y1 + one.size + 3 * k, size: one.size, bold: true, color: piled ? inkOn(fill) : theme.ink, align: 'center' });
    });
    if (wants && over && p >= 0.98 && ups[i]) ops.push({ op: 'text', text: over.word(ups[i]), x: mid, y: at(up) - 8 * k, size: over.size, bold: true, color: theme.ink, align: 'center' });
  });
  if (names.turned && names.every > 1) notes.push('이름이 많아 띄엄띄엄 적었어요. 가로 막대로 바꾸면 다 보여요.');
  else if (names.turned) notes.push('이름이 길어 비스듬히 적었어요. 가로 막대로 바꾸면 똑바로 보여요.');
  if (missed && chart.values === 'on') notes.push(`자리가 좁아 숫자 ${missed}개는 적지 못했어요.`);
  return ops;
}

function sideways(chart, data, box, area, t) {
  const { k, theme, measure, notes } = box;
  const { labels, series } = data;
  const n = series.length;
  const slot = area.h / Math.max(1, labels.length);
  const size = clamp(slot * 0.52, 8 * k, 24 * k);
  const scale = scaleOf(series.flatMap((s) => s.values));
  const digits = digitsOf(series.flatMap((s) => s.values));
  const wide = Math.min(area.w * 0.36, Math.max(...labels.map((l) => measure(l, size)))) + 14 * k;
  const thick = Math.min((slot * (n > 1 ? 0.82 : 0.64)) / n, 54 * k);
  const vs = clamp(thick * 0.8, 8 * k, 22 * k);
  const say = (v) => show(v, digits);
  const wants = chart.values !== 'off';
  const tails = wants ? Math.max(...series.flatMap((s) => s.values.filter(full).map((v) => measure(say(v), vs, true)))) + 12 * k : 0;
  const minus = scale.low < 0;
  const [x0, x1] = [area.x + wide + (minus ? tails : 0), area.x + area.w - tails];
  const at = (v) => x0 + ((v - scale.low) / (scale.high - scale.low)) * (x1 - x0);
  const most = wants ? { ...scale, high: Math.max(0, ...series.flatMap((s) => s.values.filter(full))), low: Math.min(0, ...series.flatMap((s) => s.values.filter(full))) } : scale;
  const go = wants ? (v) => x0 + ((v - most.low) / (most.high - most.low || 1)) * (x1 - x0) : at;
  const ops = [];
  if (!wants) for (const v of ticks(scale)) ops.push({ op: 'rect', x: at(v) - 0.5 * k, y: area.y, w: k, h: area.h - 26 * k, fill: theme.faint }, { op: 'text', text: short(v, chart.unit ?? '', scale.high), x: at(v), y: area.y + area.h, size: 18 * k, color: theme.soft, align: 'center' });
  const room = wants ? area.h : area.h - 30 * k;
  const step = room / Math.max(1, labels.length);
  labels.forEach((name, i) => {
    const mid = area.y + step * (i + 0.5);
    const p = ease(t * 1.6 - (i / Math.max(1, labels.length)) * 0.6);
    let z = size;
    let rows = wrap(name, wide - 14 * k, z, measure);
    if (rows.length > 1 && rows.length * z * 1.2 > step * 0.96) { z = Math.max(z * 0.8, 8 * k); rows = wrap(name, wide - 14 * k, z, measure); }
    if (rows.length * z * 1.2 > step * 0.98) rows = [cut(name, wide - 14 * k, z, measure)];
    ops.push(...lines(rows, area.x + wide - 14 * k, mid + z * 0.36 - ((rows.length - 1) * z * 1.25) / 2, z, theme.ink, { align: 'right' }));
    series.forEach((s, c) => {
      const v = s.values[i];
      if (!full(v)) return;
      const hit = { row: data.rows[i], col: s.at };
      const [a, b] = [go(0), go(v * p)];
      const gap = n > 1 ? Math.min(2 * k, thick * 0.12) : 0;
      const y = mid + (c - n / 2) * thick + gap / 2;
      const r = Math.min(4 * k, (thick - gap) / 2, Math.abs(b - a));
      ops.push({ op: 'rect', x: Math.min(a, b), y, w: Math.max(v ? 0.8 * k : 0, Math.abs(b - a)), h: thick - gap, fill: strong(chart, hit.row, hit.col) ? theme.colors[c] : theme.calm, r: v >= 0 ? [0, r, r, 0] : [r, 0, 0, r], hit });
      if (wants) ops.push({ op: 'text', text: say(v * (p > 0.98 ? 1 : p)), x: b + (v >= 0 ? 8 : -8) * k, y: y + (thick - gap) / 2 + vs * 0.36, size: vs, bold: true, color: theme.ink, align: v >= 0 ? 'left' : 'right' });
    });
  });
  ops.push({ op: 'rect', x: go(0) - 0.8 * k, y: area.y, w: 1.6 * k, h: room, fill: theme.axis });
  if (size < 13 * k) notes.push('줄이 많아 글씨가 작아요. 모양을 세로로 바꾸거나 줄을 줄여 보세요.');
  return ops;
}

function lined(chart, data, box, area, t) {
  const { W, k, theme, measure, notes } = box;
  const { labels, series } = data;
  const all = series.flatMap((s) => s.values).filter(full);
  const zero = chart.zero !== false;
  const scale = scaleOf(all, zero);
  if (!zero && scale.low > 0) notes.push(`눈금이 0이 아니라 ${show(scale.low, digitsOf([scale.low]))}부터라 차이가 커 보여요.`);
  const [fine, bold] = [18 * k, 21 * k];
  const unit = chart.unit ?? '';
  const tick = (v) => short(v, unit, Math.max(Math.abs(scale.low), scale.high));
  const left = area.x + Math.max(...ticks(scale).map((v) => measure(tick(v), fine))) + 14 * k;
  const digits = digitsOf(all);
  const last = series.map((s) => { let i = s.values.length - 1; while (i >= 0 && !full(s.values[i])) i -= 1; return i; });
  const ends = chart.named; // 선 끝에 이름을 적는지 (범례를 안 씀)
  const right = ends ? Math.min(area.w * 0.28, Math.max(...series.map((s) => measure(s.name, bold)))) + 20 * k : Math.min(40 * k, (area.w - left) / Math.max(2, labels.length) / 2);
  const w = area.x + area.w - right - left;
  const slot = labels.length > 1 ? w / (labels.length - 1) : w;
  const x = (i) => (labels.length > 1 ? left + 12 * k + (i * (w - 12 * k)) / (labels.length - 1) : left + w / 2);
  const names = under(labels, slot, k, measure, true);
  const [top, bottom] = [area.y + bold * 1.5, area.y + area.h - names.h - 10 * k];
  const at = (v) => bottom - ((v - scale.low) / (scale.high - scale.low)) * (bottom - top);
  const ops = ticks(scale).flatMap((v) => [{ op: 'rect', x: left, y: at(v) - (v ? 0.5 : 0.8) * k, w: area.x + area.w - right - left + 6 * k, h: (v ? 1 : 1.6) * k, fill: v ? theme.faint : theme.axis }, { op: 'text', text: tick(v), x: left - 10 * k, y: at(v) + fine * 0.35, size: fine, color: theme.soft, align: 'right' }]);
  names.rows.forEach((r, i) => ops.push(...lines(r, clamp(x(i), left - 30 * k + Math.max(0, ...r.map((l) => measure(l, names.size))) / 2, Infinity), bottom + 10 * k + names.size, names.size, theme.ink, { align: 'center' })));
  const now = (labels.length - 1) * (t >= 1 ? 1 : ease(t));
  const few = labels.length <= 30;
  const marks = [];
  series.forEach((s, c) => {
    const color = strong(chart, undefined, s.at) || chart.focus?.col === undefined ? theme.colors[c] : theme.calm;
    const runs = [[]];
    s.values.forEach((v, i) => {
      if (!full(v)) { if (runs.at(-1).length) runs.push([]); return; }
      if (i <= now + 1e-9) runs.at(-1).push([x(i), at(v), i]);
      else if (i - 1 < now && full(s.values[i - 1])) { const f = now - (i - 1); runs.at(-1).push([x(i - 1) + (x(i) - x(i - 1)) * f, at(s.values[i - 1] + (v - s.values[i - 1]) * f)]); }
    });
    for (const points of runs.filter((r) => r.length)) {
      if (chart.fill && points.length > 1) ops.push({ op: 'area', points: [...points.map((p) => p.slice(0, 2)), [points.at(-1)[0], at(clamp(0, scale.low, scale.high))], [points[0][0], at(clamp(0, scale.low, scale.high))]], fill: color, alpha: 0.14 });
      if (points.length > 1) ops.push({ op: 'line', points: points.map((p) => p.slice(0, 2)), color, thick: 4 * k, hit: { col: s.at } });
      for (const [px, py, i] of points) if (i !== undefined && (few || points.length === 1)) marks.push({ op: 'dot', x: px, y: py, r: 6 * k, fill: color, ring: theme.bg, wide: 2.5 * k, hit: { row: data.rows[i], col: s.at } });
    }
  });
  ops.push(...marks);
  // 숫자: 자리가 되는 만큼만. 점마다 위쪽이 비었으면 위, 아니면 아래, 둘 다 막히면 안 적음
  const placed = [];
  const free = (b) => placed.every((q) => b.x1 < q.x0 || b.x0 > q.x1 || b.y1 < q.y0 || b.y0 > q.y1);
  const lineY = (s, px) => { const i = clamp(Math.floor((px - x(0)) / Math.max(1, x(1) - x(0))), 0, labels.length - 2); const [a, b] = [s.values[i], s.values[i + 1]]; return full(a) && full(b) ? at(a + (b - a) * clamp((px - x(i)) / Math.max(1, x(i + 1) - x(i)), 0, 1)) : null; };
  const clash = (b) => series.some((s, c) => labels.length > 1 && [0.08, 0.3, 0.5, 0.7, 0.92].map((f) => b.x0 + (b.x1 - b.x0) * f).some((px) => { const y = lineY(s, px); return y !== null && y > b.y0 - 2 * k && y < b.y1 + 2 * k; }));
  let missed = 0;
  const wants = chart.values === 'off' ? () => false : chart.values === 'on' || all.length <= 14 ? () => true : (s, i, c) => { const own = s.values.filter(full); return i === last[c] || (series.length === 1 && (i === s.values.indexOf(Math.max(...own)) || i === s.values.indexOf(Math.min(...own)))); };
  if (t >= 1) {
    for (const [c, s] of series.entries()) for (const [i, v] of s.values.entries()) {
      if (!full(v) || !wants(s, i, c)) continue;
      const word = show(v, digits);
      const spots = [bold, bold * 0.85, bold * 0.75].flatMap((z) => { const half = measure(word, z, true) / 2 + 2 * k; return [[0, -12 * k], [0, z + 8 * k], [-half * 0.8, -11 * k], [half * 0.8, -11 * k], [half * 0.8, z + 7 * k], [-half * 0.8, z + 7 * k]].map(([dx, dy]) => ({ size: z, x: x(i) + dx, y: at(v) + dy, box: { x0: x(i) + dx - half, x1: x(i) + dx + half, y0: at(v) + dy - z * 0.75, y1: at(v) + dy + z * 0.05 } })); });
      const spot = spots.find((q) => q.box.y1 < bottom && q.box.x0 > left - 4 * k && q.box.x1 < W && free(q.box) && !clash(q.box));
      if (!spot) { missed += 1; continue; }
      placed.push(spot.box);
      ops.push({ op: 'text', text: word, x: spot.x, y: spot.y, size: spot.size, bold: true, color: theme.ink, align: 'center' });
    }
  }
  if (missed && chart.values === 'on') notes.push(`겹치는 숫자 ${missed}개는 적지 않았어요.`);
  if (ends) series.forEach((s, c) => { if (last[c] >= 0 && now >= last[c] - 1e-9) ops.push(...lines([cut(s.name, right - 20 * k, bold, measure)], x(last[c]) + 16 * k, at(s.values[last[c]]) + bold * 0.36, bold, theme.ink)); });
  return ops;
}
/** 선 끝에 이름을 적을 만큼 끝들이 떨어져 있는지 */
export function apart(data, H, zero = true) {
  const { series } = data;
  if (series.length < 2 || series.length > 6) return false;
  const all = series.flatMap((s) => s.values).filter(full);
  const { low, high } = scaleOf(all, zero);
  const ends = series.map((s) => s.values.at(-1));
  if (ends.some((v) => !full(v))) return false;
  const ys = ends.map((v) => ((v - low) / (high - low)) * H).sort((a, b) => a - b);
  return ys.every((y, i) => !i || y - ys[i - 1] > 27);
}

function round(chart, data, box, area, t) {
  const { k, theme, measure, notes } = box;
  const s = data.series[Math.min(chart.col ?? 0, data.series.length - 1)];
  const list = slicesOf(data, chart.sort, chart.col);
  if (!list.length) { notes.push('0보다 큰 값이 있어야 원 그래프를 그릴 수 있어요.'); return []; }
  if (s.values.some((v) => v < 0)) notes.push('0보다 작은 값은 원 그래프에 넣을 수 없어 뺐어요.');
  if (list.at(-1).rest && list.at(-1).row < 0) notes.push(`조각이 많아 작은 것은 '${list.at(-1).label}'로 묶었어요.`);
  const all = sum(list.map((x) => x.value));
  const tall = area.h > area.w * 1.15;
  const R = tall ? Math.min(area.w * 0.36, area.h * 0.3) : Math.min(area.h * 0.44, area.w * 0.27);
  const [cx, cy] = [area.x + area.w / 2, area.y + (tall ? area.h * 0.4 : area.h / 2)];
  const r0 = chart.solid ? 0 : R * 0.56;
  const p = t >= 1 ? 1 : ease(t);
  const turn = Math.PI * 2;
  const ops = [];
  const outs = [];
  let from = -turn / 4;
  const percent = (v) => { const n = (v / all) * 100; return `${show(n, list.some((x) => ((x.value / all) * 100) % 1 > 0.05 && ((x.value / all) * 100) % 1 < 0.95) ? 1 : 0)}%`; };
  list.forEach((one, i) => {
    const hit = { row: one.row, col: s.at };
    const wide = (one.value / all) * turn * p;
    const fill = !chart.focus || chart.focus.row === undefined || chart.focus.row === one.row ? theme.colors[i] : theme.calm;
    ops.push({ op: 'slice', cx, cy, r0, r1: R, from, to: from + wide, fill, gap: list.length > 1 ? 2.5 * k : 0, line: theme.bg, hit });
    outs.push({ ...one, fill, mid: from + wide / 2, wide });
    from += wide;
  });
  if (t < 1) return ops;
  const size = 22 * k;
  const wants = chart.values !== 'off';
  const detail = (o) => (wants && !(Math.abs(all - 100) < 0.6 && /%/.test(chart.unit || '%') && data.unit === '%') ? ` (${show(o.value, digitsOf([o.value]))}${chart.unit && !/^[천만억조]/.test(chart.unit) ? chart.unit : ''})` : '');
  for (const o of outs) { // 조각 안: 넉넉하면 비율
    const mid = (R + r0) / 2 + (r0 ? 0 : R * 0.12);
    o.inside = mid * o.wide > measure(percent(o.value), size, true) * 1.25 && R - r0 > size * 2.2;
    if (o.inside) ops.push({ op: 'text', text: percent(o.value), x: cx + Math.cos(o.mid) * mid, y: cy + Math.sin(o.mid) * mid + size * 0.36, size, bold: true, color: inkOn(o.fill), align: 'center' });
  }
  for (const right of [true, false]) { // 이름: 양옆에 겹치지 않게 늘어놓고 선으로 이음
    const side = outs.filter((o) => Math.cos(o.mid) >= 0 === right).sort((a, b) => Math.sin(a.mid) - Math.sin(b.mid));
    const edge = right ? cx + R + 34 * k : cx - R - 34 * k;
    const room = right ? area.x + area.w - edge : edge - area.x;
    for (const o of side) { o.rows = wrap(`${o.label}${o.inside ? '' : ` ${percent(o.value)}`}${detail(o)}`, room, size, measure); if (o.rows.length > 3) o.rows = [...o.rows.slice(0, 2), cut(o.rows.slice(2).join(' '), room, size, measure)]; o.h = o.rows.length * size * 1.25; }
    let y = -Infinity;
    for (const o of side) { o.y = Math.max(cy + Math.sin(o.mid) * (R + 16 * k), y + o.h / 2); y = o.y + o.h / 2 + 8 * k; }
    let low = area.y + area.h - 2 * k;
    for (const o of [...side].reverse()) { o.y = Math.min(o.y, low - o.h / 2); low = o.y - o.h / 2 - 8 * k; }
    for (const o of side) {
      const [ax, ay] = [cx + Math.cos(o.mid) * (R + 4 * k), cy + Math.sin(o.mid) * (R + 4 * k)];
      ops.push({ op: 'line', points: [[ax, ay], [cx + Math.cos(o.mid) * (R + 16 * k), o.y], [edge - (right ? 8 : -8) * k, o.y]], color: theme.axis, thick: 1.5 * k });
      ops.push(...lines(o.rows, edge, o.y + size * 0.36 - ((o.rows.length - 1) * size * 1.25) / 2, size, theme.ink, { align: right ? 'left' : 'right' }));
    }
  }
  return ops;
}

// ── 순위 경주
/** 줄(때)마다 값과 차례. 빈칸은 앞뒤를 이어 채움 */
export function raceOf(data) {
  const filled = data.series.map((s) => {
    const v = [...s.values];
    const known = v.map((x, i) => (full(x) ? i : -1)).filter((i) => i >= 0);
    return v.map((x, i) => { if (full(x)) return x; const a = known.filter((n) => n < i).at(-1); const b = known.find((n) => n > i); return a === undefined ? null : b === undefined ? v[a] : v[a] + ((v[b] - v[a]) * (i - a)) / (b - a); });
  });
  return { filled, steps: data.labels.length };
}
const BLEND = 8; // 자리를 옮길 때 앞뒤로 살피는 장수
/** t: 0 부터 1. 마지막 6% 는 멈춰서 결과를 보여 줌 */
function racing(chart, data, box, area, t) {
  const { k, theme, measure } = box;
  const { filled, steps } = (data.race ??= raceOf(data));
  const top = Math.min(chart.top ?? 10, MOST.race, filled.length);
  const now = clamp(t / 0.94, 0, 1) * (steps - 1);
  const value = (c, when) => { const i = Math.min(Math.max(0, steps - 2), Math.floor(when)); const [a, b] = [filled[c][i], filled[c][Math.min(steps - 1, i + 1)]]; const f = when - i; return full(a) ? (full(b) ? a + (b - a) * f : a) : full(b) && f > 0.5 ? b : null; };
  const order = (when) => { const now = filled.map((_, c) => [c, value(c, when)]).filter(([, v]) => v !== null).sort((a, b) => b[1] - a[1] || a[0] - b[0]); const at = []; now.forEach(([c], r) => { at[c] = r; }); return at; };
  const around = Array.from({ length: BLEND * 2 + 1 }, (_, n) => order(clamp(now + ((n - BLEND) / BLEND) * 0.22, 0, steps - 1)));
  const place = (c) => sum(around.map((at) => Math.min(at[c] ?? top + 1, top + 1))) / around.length;
  const digits = digitsOf(data.series.flatMap((s) => s.values));
  const bars = filled.map((_, c) => ({ c, v: value(c, now), r: place(c) })).filter((b) => b.v !== null && b.r < top).sort((a, b) => b.r - a.r);
  const most = Math.max(1e-9, ...bars.map((b) => b.v));
  const clock = Math.min(84 * k, area.w * 0.11);
  const line = area.y + area.h - clock * 0.34;
  const slot = (area.h - clock * 1.05) / top;
  const size = clamp(slot * 0.42, 12 * k, 30 * k);
  const wide = Math.min(area.w * 0.32, Math.max(...data.series.map((s) => measure(s.name, size, true)))) + 14 * k;
  const tails = Math.max(...data.series.flatMap((s) => s.values.filter(full).map((v) => measure(show(v, digits), size, true)))) + 14 * k;
  const room = area.w - wide - tails;
  const ops = [];
  const label = cut(data.labels[Math.round(now)] ?? '', area.w * 0.6, clock, measure, true);
  for (const { c, v, r } of bars) {
    const y = area.y + slot * (r + 0.14);
    const h = slot * 0.72;
    const alpha = clamp(top - r, 0, 1);
    const s = data.series[c];
    const w = Math.max(2 * k, (Math.max(0, v) / most) * room);
    const fill = strong(chart, undefined, s.at) ? theme.colors[c % theme.colors.length] : theme.calm;
    const ry = Math.min(5 * k, w);
    ops.push({ op: 'text', text: cut(s.name, wide - 14 * k, size, measure, true), x: area.x + wide - 14 * k, y: y + h / 2 + size * 0.36, size, bold: true, color: theme.ink, align: 'right', alpha }, { op: 'rect', x: area.x + wide, y, w, h, fill, r: [0, ry, ry, 0], alpha, hit: { col: s.at } }, { op: 'text', text: show(v, digits), x: area.x + wide + w + 10 * k, y: y + h / 2 + size * 0.36, size, bold: true, color: theme.ink, align: 'left', alpha });
  }
  const end = area.x + area.w - Math.max(...data.labels.map((l) => Math.min(area.w * 0.6, measure(l, clock, true)))) - 36 * k;
  const done = area.x + (end - area.x) * (steps > 1 ? now / (steps - 1) : 1);
  if (end - area.x > 120 * k) ops.push({ op: 'line', points: [[area.x, line], [end, line]], color: theme.faint, thick: 4 * k }, { op: 'line', points: [[area.x, line], [done, line]], color: theme.soft, thick: 4 * k }, { op: 'dot', x: done, y: line, r: 7 * k, wide: 0, fill: theme.soft, ring: theme.bg });
  ops.push({ op: 'text', text: label, x: area.x + area.w, y: line + clock * 0.36, size: clock, bold: true, color: theme.soft, align: 'right' });
  return ops;
}

const HOW = { bar: columns, stack: columns, share: columns, side: sideways, line: lined, pie: round, race: racing };
/** chart + data(toData) → { W, H, ops, notes, theme } */
export function layout(chart, given, measure, t = 1) {
  const { W, H } = SHAPES[chart.shape] ?? SHAPES.wide;
  const k = Math.sqrt(W * H) / 960;
  const data = chart.kind === 'race' ? given : chart.kind === 'pie' || chart.ordered ? given : sorted(given, chart.sort);
  const count = chart.kind === 'pie' ? slicesOf(data, chart.sort, chart.col).length : chart.kind === 'race' ? Math.min(8, data.series.length) : data.series.length;
  const theme = themeOf(chart, count);
  if (chart.kind === 'pie' && chart.tone !== 'gray' && data.labels.length) { const rest = slicesOf(data, chart.sort, chart.col).findIndex((x) => x.rest); if (rest >= 0) theme.colors[rest] = theme.calm; }
  const notes = [];
  const named = chart.kind === 'line' && apart(data, H * 0.62 / k, chart.zero !== false);
  const legend = data.series.length > 1 && !named && !['pie', 'race'].includes(chart.kind) ? data.series.map((s) => s.name) : [];
  const box = { W, H, k, theme, measure, notes };
  const { ops, area } = outside(chart, box, measure, legend);
  if (chart.kind === 'race' && area.h > area.w * 1.5) area.h -= area.h * 0.12; // 쇼츠 아래쪽은 제목·단추에 가려짐
  if (!data.labels.length || !data.series.length) return { W, H, ops, notes: ['표에 숫자를 적으면 그래프가 그려져요.'], theme, empty: true };
  if (!['pie', 'race'].includes(chart.kind) && data.series.length > 8 && chart.tone !== 'one') notes.push('계열이 여덟 개를 넘어 같은 색이 되풀이돼요. 줄이거나 가로세로를 바꿔 보세요.');
  return { W, H, ops: [...ops, ...HOW[chart.kind]({ ...chart, named }, data, box, area, t)], notes, theme };
}
/** 영상 길이(초) */
export const secondsOf = (chart, data) => (chart.kind === 'race' ? clamp(chart.seconds || Math.round((data.labels.length - 1) * 1.6), 6, 90) : 4);
