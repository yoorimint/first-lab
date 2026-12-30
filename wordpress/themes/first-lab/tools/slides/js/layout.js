// 장 → 그릴 것들 (화면 없음). 같은 결과를 화면·PDF(flat.js)와 파워포인트(pptx.js)가 함께 씀
// 그릴 것: { op: 'rect', x, y, w, h, fill, r } · { op: 'text', x, y, w, h, size, color, align, valign, gap, paras: [{ runs, dot, indent, before, size, color }] }
//         · { op: 'table', x, y, w, h, rows, size, theme } · { op: 'chart', x, y, w, h, kind, labels, series, theme } · { op: 'photo', x, y, w, h, photo }
import { bigOf, numberOf, runsOf, tableOf } from './read.js';
import { SERIES, TALL, WIDE } from './theme.js';

const M = 56; // 바깥 여백
const GAP = 1.32; // 줄 간격
const SAFE = 0.95; // 파워포인트 글꼴이 조금 넓어도 넘치지 않게

/** 줄 끝의 빈칸을 뗌 (가운데 맞춤이 어긋나지 않게) */
function rstrip(line) {
  const last = line.at(-1);
  if (!last?.text.endsWith(' ')) return;
  if (last.text === ' ') { line.pop(); return; }
  last.width *= 1 - 0.3 / last.text.length; // 빈칸은 글자의 3분의 1쯤
  last.text = last.text.slice(0, -1);
}
/** 글을 폭에 맞춰 줄로. 낱말 단위, 낱말 하나가 폭보다 길면 글자에서 끊음 → [[{ text, bold, color, width }]] */
export function wrap(runs, width, size, measure) {
  const lines = [[]];
  let used = 0;
  const push = (text, run, w) => {
    const last = lines.at(-1).at(-1);
    if (last && last.run === run) { last.text += text; last.width += w; } else lines.at(-1).push({ text, bold: run.bold, color: run.color, width: w, run });
    used += w;
  };
  for (const run of runs) for (const word of run.text.split(/([^\S\u00a0]+)/)) {
    if (!word) continue;
    const w = measure(word, size, run.bold);
    if (/^\s+$/.test(word)) { if (used) push(' ', run, measure(' ', size, run.bold)); continue; }
    if (used && used + w > width) { rstrip(lines.at(-1)); lines.push([]); used = 0; }
    if (w <= width) { push(word, run, w); continue; }
    for (const c of word) { const cw = measure(c, size, run.bold); if (used + cw > width && used) { lines.push([]); used = 0; } push(c, run, cw); }
  }
  return lines;
}
export const DOT = (size) => size * 0.95; // 점과 글 사이
const roomOf = (p, w, size) => w - (p.indent ?? 0) - (p.dot ? DOT(size) : 0);
/** 이 글이 이 폭에서 차지하는 높이 */
export function tall(paras, w, size, gap, measure) {
  return paras.reduce((n, p, i) => { const s = size * (p.size ?? 1); return n + wrap(p.runs, roomOf(p, w, s) * SAFE, s, measure).length * s * gap + (i ? (p.before ?? 0) * size : 0); }, 0);
}
/** '12만 원', '밤 9시', '(5점 가운데)' 처럼 붙어 읽는 것은 떨어지지 않게 (안 끊기는 빈칸) */
const bind = (runs) => runs.map((r) => ({ ...r, text: r.text.replace(/\([^()]{1,10}\)/g, (all) => all.replace(/ /g, '\u00a0')).replace(/(오전|오후|아침|낮|저녁|밤|새벽|약|총) (?=\d)/g, '$1\u00a0').replace(/(\d[\d,]*(?:\.\d+)?[천만억조]*) (?=(?:원|명|건|개|시간|분|초|일|주|년|배|점|곳|대|가지|마리|잔|장|쪽|권|km|kg|cm|%)(?![a-z]))/g, '$1\u00a0') }));
/** 어색하게 끊긴 곳: 'cut' 낱말이 중간에서 잘림, 'lonely' 마지막 줄에 짧은 말 하나만 남음, 없으면 '' */
function awkward(list, w, size, measure) {
  let lonely = '';
  for (const p of list) {
    const own = size * (p.size ?? 1);
    const room = roomOf(p, w, own) * SAFE;
    if (p.runs.some((r) => r.text.split(/[^\S\u00a0]+/).some((word) => measure(word, own, r.bold) > room))) return 'cut';
    const lines = wrap(p.runs, room, own, measure);
    const last = lines.at(-1);
    if (lines.length > 1 && !/\s/.test(last.map((b) => b.text).join('').trim()) && last.reduce((n, b) => n + b.width, 0) < room * 0.3) lonely = 'lonely';
  }
  return lonely;
}
const TELLING = 44; // 숫자 장의 숫자가 이보다 작아지면 숫자답지 않음
const SHRINK = 0.76; // 어색함을 없애려고 줄여도 되는 만큼
const CLEAR = 24; // 외톨이 낱말을 없애려고 이보다 작게는 안 함 (뒷자리에서 안 보임)
/** 상자에 들어가는 가장 큰 글자로. big: 이용자가 고른 글씨 크기 */
function text(box, paras, { most, least = 11, measure, big = 1, ...rest }) {
  const list = paras.map((p) => (typeof p === 'string' ? { runs: runsOf(p) } : p)).filter((p) => p.runs.some((r) => r.text.trim())).map((p) => ({ ...p, runs: bind(p.runs) }));
  if (!list.length) return [];
  const gap = rest.gap ?? GAP;
  let size = Math.round(most * big);
  while (size > least && tall(list, box.w, size, gap, measure) > box.h) size -= size > 30 ? 2 : 1;
  const best = [];
  for (let n = size; n >= Math.max(least, size * SHRINK); n -= 1) {
    const how = awkward(list, box.w, n, measure);
    if (how === 'cut') continue;
    if (!how && n >= Math.min(size, rest.role === 'title' ? CLEAR - 4 : CLEAR)) { best.unshift(n); break; }
    best.push(n);
  }
  size = best[0] ?? size;
  if (rest.single) while (size > least && wrap(list[0].runs, box.w * SAFE, size, measure).length > 1) size -= 1; // 큰 숫자는 꼭 한 줄로
  return [{ op: 'text', align: 'left', valign: 'top', gap, ...rest, ...box, size, paras: list }];
}
const highOf = (op, o) => (op ? tall(op.paras, op.w, op.size, op.gap, o.measure) : 0);
/** 나란한 칸들은 글씨 크기를 같게 (가장 작은 것에 맞춤). cells: [[상자, 글들]] → 칸마다 그릴 것 */
function alike(cells, how) {
  const made = cells.map(([box, paras]) => text(box, paras, how));
  const size = Math.min(...made.flat().map((one) => one.size));
  return made.map((ops) => ops.map((one) => ({ ...one, size })));
}
const rect = (x, y, w, h, fill, r = 0) => ({ op: 'rect', x, y, w, h, fill, r });
const bold = (t) => ({ runs: [{ text: t, bold: true }] });

/** '이름: 설명' → [이름, 설명]. 없으면 [글, ''] */
export function pair(t) {
  const m = t.match(/^(?:\*\*)?([^:：*]{1,24}?)(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(\S.*)$/);
  return m ? [m[1].trim(), m[2]] : [t, ''];
}
/** 위 글 하나와 그 아래 딸린 글들로 묶음 */
const groups = (items) => items.reduce((all, x) => { if (x.level && all.length) all.at(-1).under.push(x); else all.push({ ...x, under: [] }); return all; }, []);

function head(page, t, o) {
  const ink = t.frame === 'band' ? t.on : t.ink;
  const deco = t.frame === 'band' ? [rect(0, 0, WIDE, 92, t.main)] : t.frame === 'side' ? [rect(0, 0, 18, TALL, t.main)] : [rect(M, 90, WIDE - M * 2, 2, t.main)];
  return [...deco, ...text({ x: M, y: t.frame === 'band' ? 8 : 12, w: WIDE - M * 2, h: 76 }, [bold(page.title)], { most: 32, color: ink, valign: 'middle', role: 'title', gap: 1.15, ...o })];
}
/** 본문 자리. 사진이 있으면 왼쪽만 */
const bodyBox = (page) => ({ x: M, y: 118, w: page.photo ? 470 : WIDE - M * 2, h: TALL - 118 - 44 });
const side = (page) => (page.photo ? [{ op: 'photo', x: 560, y: 118, w: WIDE - 560 - M, h: TALL - 118 - 44, photo: page.photo }] : []);
/** 줄이 몇 개 없으면 크고 넉넉하게 */
const bullets = (items, wide = items.length < 5) => items.map((x) => ({ runs: x.no ? [{ text: `${x.no}.\u00a0`, bold: true }, ...runsOf(x.text)] : runsOf(x.text), dot: !x.no, indent: x.level ? 26 : 0, size: x.level ? 0.86 : 1, before: x.level ? 0.28 : wide ? 0.95 : 0.6 }));

/** wide: 다섯 개가 넘을 때 한 줄에 놓을 칸, name: 이름 글씨의 가장 큰 크기 */
function cardsIn(wide, name, page, t, o) {
  const list = groups(page.items);
  const cols = page.photo ? (list.length > 3 ? 2 : 1) : list.length < 4 ? list.length : list.length === 4 ? 2 : wide;
  const rows = Math.ceil(list.length / cols);
  const box = bodyBox(page);
  const w = (box.w - (cols - 1) * 18) / cols;
  const full = (box.h - (rows - 1) * 18) / rows;
  const cells = list.map((x) => { const [head, more] = pair(x.text); return { name: x.no ? `${x.no}. ${head}` : head, rest: [more, ...x.under.map((u) => u.text)].filter(Boolean) }; });
  const inner = { x: 0, y: 0, w: w - 36 };
  const names = alike(cells.map((c) => [{ ...inner, h: Math.min(76, full * 0.42) }, [bold(c.name)]]), { most: name, color: t.ink, role: 'name', ...o });
  const named = Math.max(...names.map(([one]) => highOf(one, o))) + 6; // 이름 줄이 가장 높은 상자에 맞춰 설명이 나란하게
  const rests = alike(cells.map((c) => [{ ...inner, h: full - 24 - named }, c.rest]), { most: 25, color: t.ink, ...o });
  const h = Math.min(full, Math.max(rows > 1 ? 120 : 210, 36 + named + Math.max(0, ...rests.map(([one]) => highOf(one, o))) + 14)); // 상자를 글에 맞춰 낮춤
  box.y += (box.h - h * rows - (rows - 1) * 18) * 0.3;
  return [...head(page, t, o), ...cells.flatMap((c, i) => {
    const [cx, cy] = [box.x + (i % cols) * (w + 18), box.y + Math.floor(i / cols) * (h + 18)];
    const put = (one, y, high, valign = 'top') => ({ ...one, x: cx + 18, y, h: high, valign });
    return [rect(cx, cy, w, h, t.tint), rect(cx, cy, w, 5, t.main),
      ...names[i].map((one) => (c.rest.length ? put(one, cy + 14, named) : put(one, cy + 18, h - 36, 'middle'))),
      ...rests[i].map((one) => put(one, cy + 14 + named, h - 24 - named))];
  }), ...side(page)];
}

const DRAW = {
  cover(page, t, o) {
    const w = page.photo ? 470 : 780;
    const line = t.cover === t.bg ? t.main : t.coverInk;
    const title = text({ x: M + 8, y: 120, w, h: 180 }, [bold(page.title)], { most: 54, least: 26, color: t.coverInk, valign: 'bottom', role: 'title', gap: 1.18, ...o });
    return [rect(0, 0, WIDE, TALL, t.cover), ...title, rect(M + 8, 322, 72, 5, line),
      ...text({ x: M + 8, y: 346, w, h: 120 }, page.items.map((x) => ({ runs: runsOf(x.text), before: 0.3 })), { most: 22, color: t.coverInk, ...o }),
      ...(page.photo ? [{ op: 'photo', x: 580, y: 0, w: 380, h: TALL, photo: page.photo }] : [])];
  },
  section(page, t, o) {
    return [rect(0, 0, WIDE, TALL, t.main), ...(page.no ? text({ x: M + 8, y: 110, w: 300, h: 60 }, [bold(String(page.no).padStart(2, '0'))], { most: 40, color: t.on, ...o }) : []),
      ...text({ x: M + 8, y: 180, w: 780, h: 170 }, [bold(page.title)], { most: 46, least: 24, color: t.on, role: 'title', gap: 1.2, ...o }),
      ...text({ x: M + 8, y: 366, w: 780, h: 110 }, page.items.map((x) => ({ runs: runsOf(x.text), before: 0.3 })), { most: 20, color: t.on, ...o })];
  },
  end(page, t, o) {
    return [rect(0, 0, WIDE, TALL, t.cover), ...text({ x: 80, y: 150, w: 800, h: 150 }, [bold(page.title)], { most: 54, least: 26, color: t.coverInk, align: 'center', valign: 'middle', role: 'title', ...o }),
      ...text({ x: 80, y: 320, w: 800, h: 130 }, page.items.map((x) => ({ runs: runsOf(x.text), before: 0.3 })), { most: 22, color: t.coverInk, align: 'center', ...o })];
  },
  list(page, t, o) {
    const plain = page.items.length === 1; // 문장 하나는 점 없이 크게
    const top = head(page, t, o);
    const title = top.at(-1);
    const limit = title && highOf(title, o) > title.size * 1.5 ? (title.size * (o.big > 1 ? 1.08 : 0.92)) / o.big : 99; // 제목이 두 줄이면 본문이 제목보다 커지지 않게
    const few = page.items.length < 4 && page.items.every((x) => x.text.length < 40);
    const most = Math.min(few ? 40 : page.items.length < 5 ? 34 : 30, limit);
    const body = text(bodyBox(page), plain ? [{ runs: runsOf(page.items[0].text) }] : bullets(page.items), { most, color: t.ink, valign: plain ? 'middle' : 'top', ...o });
    for (const one of body) if (!plain) one.y += Math.min(46, Math.max(0, one.h - highOf(one, o)) * 0.22); // 줄이 적으면 조금 내려 아래만 비지 않게
    for (const one of body) one.h -= one.y - 118;
    return [...top, ...body, ...side(page)];
  },
  /** 네 개 이상은 칸 수와 이름 크기를 바꿔 가며 놓아 보고 설명 글씨가 가장 큰 것 */
  cards(page, t, o) {
    const n = groups(page.items).length;
    if (n < 4) return cardsIn(3, 28, page, t, o);
    const tries = (n > 4 && !page.photo ? [3, 2] : [2]).flatMap((cols) => [28, 24, 20, 17, 14].map((name) => cardsIn(cols, name, page, t, o)));
    const score = (ops) => Math.min(...ops.filter((x) => x.op === 'text' && x.role !== 'title').map((x) => (x.role === 'name' ? x.size * 0.95 : x.size)));
    return tries.reduce((best, one) => (score(one) > score(best) + 0.5 ? one : best));
  },
  steps(page, t, o) {
    const list = groups(page.items).map((x) => { const [name, more] = pair(x.text); return [name, [more, ...x.under.map((u) => u.text)].filter(Boolean)]; });
    const n = list.length;
    const w = (WIDE - M * 2 - (n - 1) * 20) / n;
    const box = { x: 0, y: 0, w };
    const names = alike(list.map(([name]) => [{ ...box, h: 90 }, [bold(name)]]), { most: 27, color: t.ink, align: 'center', ...o });
    const named = Math.max(...names.map(([one]) => highOf(one, o))) + 10; // 이름이 두 줄인 단계가 있어도 설명이 나란하게
    const rests = alike(list.map(([, rest]) => [{ ...box, h: 190 }, rest]), { most: 21, color: t.ink, align: 'center', ...o });
    const high = 74 + named + Math.max(0, ...rests.map(([one]) => highOf(one, o)));
    const y = 118 + Math.max(0, TALL - 118 - 44 - high) * 0.4; // 가운데보다 조금 위
    return [...head(page, t, o), rect(M + w / 2, y + 26, (w + 20) * (n - 1), 3, t.faint), ...list.flatMap((_, i) => {
      const cx = M + i * (w + 20);
      return [rect(cx + w / 2 - 28, y, 56, 56, t.main, 28), ...text({ x: cx + w / 2 - 28, y, w: 56, h: 56 }, [bold(String(i + 1))], { most: 24, color: t.on, align: 'center', valign: 'middle', ...o, big: 1 }),
        ...names[i].map((one) => ({ ...one, x: cx, y: y + 74, h: named })),
        ...rests[i].map((one) => ({ ...one, x: cx, y: y + 74 + named }))];
    })];
  },
  compare(page, t, o) {
    const list = groups(page.items).slice(0, 2);
    const w = (WIDE - M * 2 - 24) / 2;
    const names = alike(list.map((x) => [{ x: 0, y: 0, w: w - 36, h: 46 }, [bold(x.text.replace(/\*\*/g, '').replace(/[:：]$/, ''))]]), { most: 26, align: 'center', valign: 'middle', ...o });
    const rests = alike(list.map((x) => [{ x: 0, y: 0, w: w - 44, h: TALL - 162 - 94 }, bullets(x.under.map((u) => ({ ...u, level: 0 })))]), { most: 29, color: t.ink, ...o });
    const h = Math.min(TALL - 162, Math.max(220, 54 + 40 + Math.max(...rests.map(([one]) => highOf(one, o))) + 10));
    const y = 118 + (TALL - 162 - h) * 0.3;
    return [...head(page, t, o), ...list.flatMap((_, i) => {
      const cx = M + i * (w + 24);
      return [rect(cx, y, w, h, t.tint), rect(cx, y, w, 54, [t.main, t.second][i]),
        ...names[i].map((one) => ({ ...one, x: cx + 18, y: y + 4, color: i ? '#17191e' : t.on })),
        ...rests[i].map((one) => ({ ...one, x: cx + 22, y: y + 74, h: h - 94 }))];
    })];
  },
  number(page, t, o) {
    const list = groups(page.items).map((x) => bigOf(x.text) ?? [x.text, '']);
    const room = WIDE - M * 2 - (list.length - 1) * 24;
    const need = list.map(([n]) => o.measure(n, 84, true));
    const least = Math.min(170, room / list.length);
    const spare = room - least * list.length;
    const widths = Math.max(...need) * (TELLING / 84) < room / list.length ? need.map(() => room / list.length) : need.map((n) => least + (spare * Math.max(0, n - least)) / need.reduce((all, one) => all + Math.max(0, one - least), 0)); // 긴 숫자가 있으면 그 칸을 넓게
    const numbers = alike(list.map(([n], i) => [{ x: 0, w: widths[i] - 14, y: 180, h: 120 }, [bold(n)]]), { most: 84, least: 14, color: t.main, align: 'center', valign: 'bottom', gap: 1.1, single: true, ...o });
    const says = alike(list.map(([, say], i) => [{ x: 0, w: widths[i] - 14, y: 318, h: 120 }, [say]]), { most: Math.min(24, (numbers.flat()[0].size * 0.62) / o.big), color: t.ink, align: 'center', ...o }); // 설명이 숫자보다 크지 않게
    return [...head(page, t, o), ...list.flatMap((_, i) => {
      const cx = M + widths.slice(0, i).reduce((n, w) => n + w + 24, 0);
      return [...(i ? [rect(cx - 13, 190, 2, 220, t.faint)] : []), ...[...numbers[i], ...says[i]].map((one) => ({ ...one, x: cx + 7 }))];
    })];
  },
  quote(page, t, o) {
    const said = page.quote || page.title;
    const from = [...(page.quote ? [page.title] : []), ...page.items.map((x) => x.text)];
    return [rect(0, 0, WIDE, TALL, t.tint), rect(M, 130, 8, 280, t.main),
      ...text({ x: M + 40, y: 120, w: page.photo ? 440 : 780, h: 210 }, [{ runs: [{ text: said, bold: true }] }], { most: 40, least: 16, color: t.ink, valign: 'middle', role: 'title', ...o }),
      ...text({ x: M + 40, y: 346, w: page.photo ? 440 : 780, h: 74 }, from, { most: 20, color: t.soft, ...o }),
      ...(page.photo ? [{ op: 'photo', x: 580, y: 0, w: 380, h: TALL, photo: page.photo }] : [])];
  },
  photo(page, t, o) {
    const under = page.items.length ? 128 : 92;
    return [{ op: 'photo', x: 0, y: 0, w: WIDE, h: TALL - under, photo: page.photo }, rect(0, TALL - under, WIDE, under, t.main),
      ...text({ x: M, y: TALL - under + 16, w: WIDE - M * 2, h: 54 }, [bold(page.title)], { most: 34, color: t.on, valign: 'middle', role: 'title', gap: 1.15, ...o }),
      ...text({ x: M, y: TALL - 54, w: WIDE - M * 2, h: 40 }, [page.items.map((x) => x.text).join(' · ')], { most: 19, color: t.on, valign: 'middle', ...o })];
  },
  table(page, t, o) {
    const rows = page.table;
    const under = page.items.length ? 62 : 0;
    const h = Math.min(rows.length * 58 * o.big, TALL - 118 - 44 - under);
    const widths = columns(rows, WIDE - M * 2, o.measure);
    let size = Math.round(23 * o.big);
    const fits = () => rows.reduce((n, r) => n + Math.max(...r.map((c, i) => wrap(runsOf(c), (widths[i] - 16) * SAFE, size, o.measure).length)) * size * 1.25 + 10, 0) <= TALL - 118 - 40 - under;
    while (size > 9 && !fits()) size -= 1;
    return [...head(page, t, o), { op: 'table', x: M, y: 118, w: WIDE - M * 2, h, rows, widths, size, theme: t }, ...note(page, t, o, under)];
  },
  chart: (page, t, o) => graph(page, t, o, 'bar'),
  line: (page, t, o) => graph(page, t, o, 'line'),
};
const note = (page, t, o, room) => (room ? text({ x: M, y: TALL - 44 - room + 12, w: WIDE - M * 2, h: room - 10 }, page.items.map((x) => x.text), { most: 18, color: t.ink, ...o }) : []);
/** 칸 너비: 글이 긴 칸을 넓게, 가장 좁은 칸도 읽히게 */
function columns(rows, width, measure) {
  const need = rows[0].map((_, i) => Math.min(420, Math.max(60, ...rows.map((r) => measure(r[i].replace(/\*\*/g, ''), 18, false) + 24))));
  const all = need.reduce((a, b) => a + b, 0);
  return need.map((n) => (n / all) * width);
}
function graph(page, t, o, kind) {
  const own = page.table.length > 1; // 아니면 숫자 줄들로 그린 그래프
  const [top, ...rows] = tableOf(page) ?? page.table;
  const under = own && page.items.length ? 62 : 0;
  const unit = rows[0][1].match(/[^\d.,\s\-₩$€¥]+$/)?.[0] ?? (top.length === 2 ? top[1].match(/\(([^()]{1,8})\)\s*$/)?.[1] : '') ?? ''; // '3건' 또는 머리글의 '남긴 양(kg)'
  return [...head(page, t, o), {
    op: 'chart', kind, x: M, y: 112, w: WIDE - M * 2, h: TALL - 112 - 40 - under, unit, big: Math.min(1.35, o.big), theme: t, colors: SERIES(t),
    corner: top[0], labels: rows.map((r) => r[0]), series: top.slice(1).map((name, i) => ({ name: name || `값 ${i + 1}`, values: rows.map((r) => numberOf(r[i + 1]) ?? 0) })),
  }, ...note(page, t, o, under)];
}

/** 한 장. no: 쪽 번호 (0 이면 안 씀), big: 글씨 크기 (넘치면 저절로 줄어듦) */
export function layoutOf(page, theme, measure, no = 0, big = 1) {
  const kind = DRAW[page.kind] && (page.kind !== 'photo' || page.photo) ? page.kind : 'list';
  const ops = DRAW[kind](page, theme, { measure, big });
  const full = ['cover', 'section', 'end', 'quote', 'photo'].includes(kind);
  return [rect(0, 0, WIDE, TALL, theme.bg), ...ops, ...(no && !full ? text({ x: WIDE - M - 60, y: TALL - 34, w: 60, h: 20 }, [String(no)], { most: 13, color: theme.soft, align: 'right', role: 'number', measure }) : [])];
}
