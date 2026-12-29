// 글 → 그림의 자리. 화면·그림판과 상관없는 셈만 있음
// 돌려주는 것: { boxes: [{ id, shape, x, y, w, h, text, fill, line, size }], links: [{ from, to, points, text, arrow, color }] }
//   x·y 는 왼쪽 위, points 는 그림판 좌표. shape: rectangle · ellipse · diamond · text
export const FONT = 20;
const LINE = 25;
const COLORS = { start: '#b2f2bb', ask: '#ffec99', step: '#ffffff', side: '#ffc9c9', head: '#a5d8ff' };

/** 글자 폭(한글 한 자 = 1) */
export const wide = (text) => [...text].reduce((n, c) => n + (/[\u1100-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1 : c === ' ' ? 0.35 : /[A-Z@%&mwMW]/.test(c) ? 0.75 : 0.55), 0);
/** 낱말 사이에서 줄을 바꿀 때 몇 줄, 가장 긴 줄은 얼마인지 */
export function wrap(text, max) {
  const lines = [];
  for (const part of text.split('\n')) {
    let now = '';
    for (const word of part.split(/\s+/)) {
      const next = now ? `${now} ${word}` : word;
      if (now && wide(next) > max) { lines.push(now); now = word; } else now = next;
      while (wide(now) > max) { let cut = 1; while (cut < now.length && wide(now.slice(0, cut + 1)) <= max) cut += 1; lines.push(now.slice(0, cut)); now = now.slice(cut); }
    }
    lines.push(now);
  }
  return { count: lines.length, most: Math.max(...lines.map(wide)) };
}
/** 글이 들어갈 칸의 크기 */
function sizeOf(text, shape = 'rectangle', { max = 11, least = 120 } = {}) {
  const { count, most } = wrap(text, max);
  const [w, h] = [most * FONT + 12, count * LINE];
  if (shape === 'diamond') return { w: Math.max(180, Math.ceil(w * 2 + 16)), h: Math.max(100, Math.ceil(h * 2 + 30)) };
  if (shape === 'ellipse') return { w: Math.max(least, Math.ceil(w * 1.42 + 24)), h: Math.max(64, Math.ceil(h * 1.42 + 20)) };
  return { w: Math.max(least, Math.ceil(w + 28)), h: Math.max(56, Math.ceil(h + 30)) };
}

/* ---------- 순서도 ---------- */
const BRANCH = /^\s*(예|네|맞으면|그렇다|yes|아니요|아니오|아뇨|아니면|아니다|no)\s*(?:[:：,]|->|→|=>|-\s)\s*(.+)$/i;
const NO = /^(아니|아뇨|no)/i;
const same = (a, b) => a.replace(/[\s.!?？]/g, '') === b.replace(/[\s.!?？]/g, '');

/** 한 줄에 한 단계. '?' 로 끝나면 갈림길이고, 바로 아래의 '예: …' '아니요: …' 가 갈 곳 */
export function readFlow(text) {
  const steps = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*(?:\d{1,2}[.)]|[-*•·])\s+/, '').trim();
    if (!line) continue;
    const ask = steps.at(-1);
    const branch = BRANCH.exec(line);
    const open = ask && (ask.ask ? ask : ask.after); // 갈림길 바로 다음이거나, '예: …' 로 만든 단계 바로 다음
    if (branch && open) {
      const goes = branch[2].split(/\s*(?:->|→|=>|>)\s*/).filter(Boolean);
      if (NO.test(branch[1])) { open.no = goes; open.noSay = branch[1]; } else { open.yesSay = branch[1]; goes.forEach((t, i) => steps.push({ text: t, ask: /[?？]$/.test(t), after: i ? null : open })); }
      continue;
    }
    steps.push({ text: line, ask: /[?？]$/.test(line) });
  }
  return steps;
}

export function flow(text) {
  const steps = readFlow(text);
  const boxes = [];
  const links = [];
  const GAP = 56;
  const SAY = 34; // 화살표에 '예' 를 적을 틈
  const put = (id, x, y, t, shape, fill) => { const s = sizeOf(t, shape); const box = { id, shape, x: x - s.w / 2, y, ...s, text: t, fill }; boxes.push(box); return box; };
  const half = Math.max(0, ...steps.map((s) => sizeOf(s.text, s.ask ? 'diamond' : 'rectangle').w)) / 2;
  /** 갈라진 길이 이어지는, 이미 있는 단계의 번호 */
  const backOf = (i) => (steps[i].no ?? []).map((t) => steps.findIndex((s) => same(s.text, t))).find((k) => k >= 0);
  let y = 0;
  let floor = 0; // 옆 줄이 차 있는 아래쪽 끝
  const loose = []; // 옆으로 갈라져 거기서 끝나는 칸
  const main = [];
  const targets = new Set(steps.map((_, i) => backOf(i)));
  steps.forEach((step, i) => {
    const goes = (step.no ?? []).filter((t) => !steps.some((s) => same(s.text, t)));
    if (step.no || targets.has(i)) y = Math.max(y, floor); // 옆으로 나가거나 들어오는 선이 지날 줄을 비워 둠
    const end = i === 0 || i === steps.length - 1;
    const box = put(`s${i}`, 0, y, step.text, step.ask ? 'diamond' : end ? 'ellipse' : 'rectangle', step.ask ? COLORS.ask : end ? COLORS.start : COLORS.step);
    main.push(box);
    let last = box;
    let top = y;
    const x = half + 124 + Math.max(0, ...goes.map((t) => sizeOf(t).w)) / 2;
    goes.forEach((t, k) => {
      const s = sizeOf(t);
      const side = put(`s${i}n${k}`, x, k ? top : Math.max(y, y + box.h / 2 - s.h / 2), t, 'rectangle', COLORS.side);
      links.push(k ? down(last, side) : { from: box.id, to: side.id, points: [[box.x + box.w, y + box.h / 2], [side.x, y + box.h / 2]], text: step.noSay, arrow: true });
      last = side;
      top = side.y + side.h + GAP;
    });
    step.last = last;
    if (goes.length) { floor = top; if ((step.no ?? []).length === goes.length) loose.push(goes.at(-1)); }
    y += box.h + GAP + (step.ask ? SAY : 0);
  });
  main.forEach((box, i) => { if (i) links.push({ ...down(main[i - 1], box), text: steps[i - 1].ask ? steps[i - 1].yesSay ?? '예' : '' }); });
  // 이미 있는 단계로 돌아가는(건너뛰는) 화살표는 오른쪽 바깥으로 돌아 그 칸 위로 들어감 (옆으로 들어가면 옆 칸을 뚫고 지나감)
  let lane = Math.max(half, ...boxes.map((b) => b.x + b.w)) + 40;
  steps.forEach((step, i) => {
    const back = backOf(i);
    if (back === undefined) return;
    const [a, b] = [step.last, main[back]];
    links.push({ from: a.id, to: b.id, points: [[a.x + a.w, a.y + a.h / 2], [lane, a.y + a.h / 2], [lane, b.y - 24], [b.x + b.w / 2, b.y - 24], [b.x + b.w / 2, b.y]], text: a === main[i] ? step.noSay : '', arrow: true });
    lane += 30;
  });
  if (steps.length > LONG && lane === Math.max(half, ...boxes.map((b) => b.x + b.w)) + 40) fold(main, boxes, links);
  return { boxes, links, loose };
}
const LONG = 14; // 단계가 이보다 많으면 한 줄로는 글씨가 안 읽힘
/** 긴 순서도를 신문처럼 여러 단으로 접음 (되돌아가는 화살표가 없을 때만. 있으면 단을 가로질러 엉킴) */
function fold(main, boxes, links) {
  const columns = Math.ceil(Math.sqrt(main.length / 9));
  const tall = Math.max(...boxes.map((b) => b.y + b.h)) / columns;
  const all = [...boxes];
  let shift = 0;
  let start = 0;
  main.forEach((box, i) => {
    if (!i || box.y + box.h - start < tall + 70 || all.some((b) => !main.includes(b) && b.y < box.y && b.y + b.h > box.y - 20)) return;
    const before = all.filter((b) => b.y >= start && b.y < box.y).map((b) => b.x + b.w);
    const left = Math.min(...all.filter((b) => b.y >= box.y).map((b) => b.x));
    const right = Math.max(...before) + 45;
    main[i].cut = { right, dx: right + 45 - left, dy: box.y };
    start = box.y;
    shift += 1;
  });
  if (!shift) return;
  // 뒤 단부터 옮겨야 앞에서 잰 자리가 안 흐트러짐
  const cuts = main.filter((b) => b.cut).map((b) => ({ at: b.cut.dy, box: b, ...b.cut }));
  let dx = 0;
  const moves = cuts.map((c) => { dx += c.dx; return { ...c, total: dx }; });
  const moveOf = (y) => moves.filter((m) => y >= m.at).at(-1);
  const joins = new Map(moves.map((m, k) => [m.box.id, { x: m.right + (moves[k - 1]?.total ?? 0) }]));
  const spots = new Map(all.map((b) => [b.id, moveOf(b.y)]));
  for (const l of links) { const m = spots.get(l.from); if (m) l.points = l.points.map(([x, y]) => [x + m.total, y - m.at]); }
  for (const b of all) { const m = spots.get(b.id); if (m) { b.x += m.total; b.y -= m.at; } delete b.cut; }
  for (const l of links) {
    const join = joins.get(l.to);
    if (!join) continue;
    const to = all.find((b) => b.id === l.to);
    const [[x, y]] = l.points;
    l.points = [[x, y], [x, y + 28], [join.x, y + 28], [join.x, -36], [to.x + to.w / 2, -36], [to.x + to.w / 2, to.y]];
  }
}
const down = (a, b) => ({ from: a.id, to: b.id, points: [[a.x + a.w / 2, a.y + a.h], [b.x + b.w / 2, b.y]], arrow: true });

/* ---------- 들여쓴 글 → 나무 ---------- */
/** 들여쓴 만큼 아래 단계. 빈칸·탭·'-' 를 겹쳐 쓴 것 모두 됨 → 맨 위 것들 */
export function readTree(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.filter((l) => /\S\t+\s*\S/.test(l)).length > lines.length / 2) return readTable(lines);
  const roots = [];
  const path = [];
  for (const raw of lines) {
    const [, space, marks, body] = /^([\s\u3000]*)((?:[-*•·>ㄴ└]\s*)*)(.*)$/.exec(raw);
    if (!body.trim()) continue;
    const depth = [...space].reduce((n, c) => n + (c === '\t' ? 4 : c === '\u3000' ? 2 : 1), 0) + marks.replace(/\s/g, '').length * 2;
    const node = { text: body.trim(), kids: [], depth };
    while (path.length && path.at(-1).depth >= depth) path.pop();
    (path.at(-1)?.kids ?? roots).push(node);
    path.push(node);
  }
  return roots;
}
const HEAD = /^(부서|소속|본부|팀|직급|직위|직책|이름|성명|성함|이름\(직급\))명?$/;
const BOSS = /대표|사장|회장|원장|교장|센터장|관장|총장|소장|점장|담임목사/;
/** 엑셀에서 복사한 명단: 앞 열은 묶음(부서), 마지막 두 열은 한 사람(직급 이름). 합친 칸이라 빈 묶음은 윗줄 것. 첫 줄이 대표·원장이면 맨 위 사람 */
const CHIEF = /^(본부장|부장|팀장|실장|센터장|소장|지점장|점장|파트장|부서장)(?=\s|$)/;
/** 부서의 첫 사람이 부장·팀장이면 부서 칸에 함께 적음 (부서원과 나란히 매달리지 않게) */
function lead(groups) {
  for (const g of groups) {
    lead(g.kids);
    if (g.group && g.kids.length > 1 && CHIEF.test(g.kids[0].text) && !g.kids[0].group) g.text += `\n${g.kids.shift().text}`;
  }
}
function readTable(lines) {
  let rows = lines.map((l) => l.split('\t').map((c) => c.trim()));
  if (rows[0].filter((c) => HEAD.test(c)).length > 1) rows = rows.slice(1);
  const wide = Math.max(...rows.map((r) => r.length));
  const depth = Math.max(1, wide - 2);
  const node = (text) => ({ text, kids: [] });
  const [first] = rows;
  const boss = rows.length > 1 && BOSS.test(first.join(' ')) && rows[1][0] && rows[1][0] !== first[0] ? node(first.filter(Boolean).join(' ')) : null;
  const top = boss?.kids ?? [];
  let above = [];
  for (const row of boss ? rows.slice(1) : rows) {
    let kids = top;
    const path = Array.from({ length: depth }, (_, i) => row[i] || (row.slice(0, i).some(Boolean) ? '' : above[i] ?? ''));
    above = path;
    for (const name of path.filter(Boolean)) { let group = kids.find((k) => k.text === name && k.group); if (!group) { group = { ...node(name), group: true }; kids.push(group); } kids = group.kids; }
    const who = row.slice(depth).filter(Boolean).join(' ');
    if (who) kids.push(node(who));
  }
  lead(top);
  return boss ? [boss] : top;
}
/** 맨 위가 여럿이면 하나로 묶음 */
const rootOf = (text, name) => { const roots = readTree(text); return roots.length > 1 ? { text: name, kids: roots } : roots[0]; };

/* ---------- 조직도: 위에서 아래로. 팀원처럼 아래가 없는 것이 넷 넘게 모이면 세로로 쌓음 (맨 위 바로 아래는 여덟까지 옆으로) ---------- */
export function org(text) {
  const root = rootOf(text, '전체');
  const boxes = [];
  const links = [];
  if (!root) return { boxes, links };
  const [ACROSS, DOWN, STACK] = [24, 60, 14];
  let count = 0;
  const measure = (node, level = 0) => {
    Object.assign(node, sizeOf(node.text, 'rectangle', { max: 9, least: 110 }), { id: `o${(count += 1)}`, level });
    node.kids.forEach((k) => measure(k, level + 1));
    node.stack = node.kids.length > (level ? 3 : 8) && node.kids.every((k) => !k.kids.length);
    if (node.stack) node.span = Math.max(node.w, node.w / 2 + 24 + Math.max(...node.kids.map((k) => k.w)), Math.max(...node.kids.map((k) => k.w)) + 28);
    else node.span = Math.max(node.w, node.kids.reduce((n, k) => n + k.span, 0) + ACROSS * Math.max(0, node.kids.length - 1));
  };
  measure(root);
  const rows = []; // 같은 단계는 높이를 맞춤
  const deep = (node) => { rows[node.level] = Math.max(rows[node.level] ?? 0, node.h); if (!node.stack) node.kids.forEach(deep); };
  deep(root);
  const place = (node, left) => {
    const top = rows.slice(0, node.level).reduce((n, h) => n + h + DOWN, 0);
    const x = left + (node.span - node.w) / 2;
    const box = { id: node.id, shape: 'rectangle', x, y: top, w: node.w, h: node.stack ? node.h : rows[node.level], text: node.text, fill: node.level === 0 ? COLORS.head : node.level === 1 ? COLORS.start : COLORS.step };
    boxes.push(box);
    if (node.stack) {
      let y = top + node.h + 26;
      const rail = left + 10;
      for (const kid of node.kids) {
        boxes.push({ id: kid.id, shape: 'rectangle', x: rail + 18, y, w: Math.max(...node.kids.map((k) => k.w)), h: kid.h, text: kid.text, fill: COLORS.step });
        const from = Math.max(rail, x + 8);
        links.push({ from: node.id, to: kid.id, points: rail >= x ? [[from, top + node.h], [from, y + kid.h / 2], [rail + 18, y + kid.h / 2]] : [[from, top + node.h], [from, top + node.h + 13], [rail, top + node.h + 13], [rail, y + kid.h / 2], [rail + 18, y + kid.h / 2]] });
        y += kid.h + STACK;
      }
      return;
    }
    const inner = node.kids.reduce((n, k) => n + k.span, 0) + ACROSS * Math.max(0, node.kids.length - 1);
    let at = left + (node.span - inner) / 2;
    for (const kid of node.kids) {
      place(kid, at);
      const [px, kx, by, ky] = [x + node.w / 2, at + kid.span / 2, top + rows[node.level], top + rows[node.level] + DOWN];
      links.push({ from: node.id, to: kid.id, points: Math.abs(px - kx) < 1 ? [[px, by], [kx, ky]] : [[px, by], [px, by + DOWN / 2], [kx, by + DOWN / 2], [kx, ky]] });
      at += kid.span + ACROSS;
    }
  };
  place(root, 0);
  return { boxes, links };
}

/* ---------- 마인드맵: 가운데에서 양옆으로 ---------- */
const HUES = [['#ffc9c9', '#e03131'], ['#a5d8ff', '#1971c2'], ['#b2f2bb', '#2f9e44'], ['#ffec99', '#e8590c'], ['#eebefa', '#9c36b5'], ['#99e9f2', '#0c8599']];
export function mind(text) {
  const root = rootOf(text, '주제');
  const boxes = [];
  const links = [];
  if (!root) return { boxes, links };
  const [ACROSS, DOWN] = [70, 16];
  let count = 0;
  const measure = (node, level) => {
    Object.assign(node, sizeOf(node.text, level ? 'rectangle' : 'ellipse', { max: level ? 11 : 9, least: level ? 70 : 150 }), { id: `m${(count += 1)}`, level });
    if (level > 1) node.h = Math.max(40, node.h - 14);
    node.kids.forEach((k) => measure(k, level + 1));
    node.span = Math.max(node.h, node.kids.reduce((n, k) => n + k.span, 0) + DOWN * Math.max(0, node.kids.length - 1));
  };
  measure(root, 0);
  // 오른쪽부터 채우다 절반을 넘으면 왼쪽으로
  const all = root.kids.reduce((n, k) => n + k.span, 0);
  let sum = 0;
  root.kids.forEach((k, i) => { k.hue = HUES[i % HUES.length]; k.side = root.kids.length < 3 || sum + k.span / 2 <= all / 2 ? 1 : -1; sum += k.span; });
  boxes.push({ id: root.id, shape: 'ellipse', x: -root.w / 2, y: -root.h / 2, w: root.w, h: root.h, text: root.text, fill: COLORS.head });
  const spread = (kids, parent, side, hue) => {
    let y = parent.y + parent.h / 2 - (kids.reduce((n, k) => n + k.span, 0) + DOWN * (kids.length - 1)) / 2;
    const edge = side > 0 ? parent.x + parent.w : parent.x;
    for (const kid of kids) {
      const [fill, line] = hue ?? kid.hue;
      const box = { id: kid.id, shape: 'rectangle', x: side > 0 ? edge + ACROSS : edge - ACROSS - kid.w, y: y + (kid.span - kid.h) / 2, w: kid.w, h: kid.h, text: kid.text, fill: kid.level === 1 ? fill : '#ffffff', line };
      boxes.push(box);
      const [ay, by] = [parent.y + parent.h / 2, box.y + box.h / 2];
      links.push({ from: parent.id, to: kid.id, points: [[edge, ay], [edge + (side * ACROSS) / 2, (ay + by) / 2], [side > 0 ? box.x : box.x + box.w, by]], color: line, curve: true });
      spread(kid.kids, box, side, [fill, line]);
      y += kid.span + DOWN;
    }
  };
  for (const side of [1, -1]) spread(root.kids.filter((k) => k.side === side), boxes[0], side);
  return { boxes, links };
}

/* ---------- 자리 배치도 ---------- */
const EMPTY = /^[-–—]$/;
const FRONT = /\s*[*＊]$/;
/** 앞줄부터 한 줄씩 자리에 놓음. front: 앞에 적을 말, pair: 둘씩 붙임, middle: 사람 수가 다른 줄을 가운데로. 빈 자리는 '-' */
export function seats(rows, { front = '교탁', pair = false, middle = false } = {}) {
  const [W, H, GAP] = [120, 64, 22];
  const near = (c) => (pair ? Math.floor(c / 2) * (GAP + 22) : c * GAP);
  const long = (n) => (n - 1) * W + near(n - 1) + W;
  const width = Math.max(220, ...rows.map((r) => long(r.length)));
  const boxes = front ? [{ id: 'front', shape: 'rectangle', x: width / 2 - 110, y: -110, w: 220, h: 56, text: front, fill: COLORS.ask }] : [];
  rows.forEach((row, r) => row.forEach((name, c) => {
    if (EMPTY.test(name)) return;
    boxes.push({ id: `n${r}-${c}`, shape: 'rectangle', x: c * W + near(c) + (middle ? (width - long(row.length)) / 2 : 0), y: r * (H + 26), w: W, h: H, text: name.replace(FRONT, ''), fill: COLORS.head });
  }));
  return { boxes, links: [] };
}
/** 이름 글 → 줄마다의 이름들. 쉼표·탭으로 나누고 번호를 뺌 */
const readNames = (text) => text.split('\n').map((line) => line.split(/[,，\t;]+/).map((n) => n.replace(/^\s*\d{1,3}\s*(?:[.)번]\s*|$)/, '').trim()).filter(Boolean)).filter((row) => row.length);
/** 이름 글 → { rows: 앞줄부터 한 줄씩, middle }. 두 줄 넘게 적었고 한 줄에 여럿이면 적은 줄 그대로, 아니면 cols 자리씩 끊음 */
export function readSeats(text, cols) {
  const rows = readNames(text);
  if (rows.length > 1 && rows.some((r) => r.length > 1)) return { rows, middle: true };
  const names = rows.flat();
  return { rows: Array.from({ length: Math.ceil(names.length / cols) }, (_, r) => names.slice(r * cols, (r + 1) * cols)), middle: false };
}
/** 자리 뽑기: 고르게 섞되 빈 자리('-')는 그대로 두고, '이름*' 은 앞줄부터 앉힘 */
export function draw(rows, random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) {
  const mix = (list) => { const out = [...list]; for (let i = out.length - 1; i > 0; i -= 1) { const k = Math.floor(random() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; } return out; };
  const people = rows.flat().filter((n) => !EMPTY.test(n));
  const first = mix(people.filter((n) => FRONT.test(n)));
  const rest = mix(people.filter((n) => !FRONT.test(n)));
  return rows.map((row) => {
    const free = row.filter((n) => !EMPTY.test(n)).length;
    const heads = first.splice(0, free);
    const line = mix([...heads, ...rest.splice(0, free - heads.length)]);
    return row.map((n) => (EMPTY.test(n) ? n : line.shift()));
  });
}
