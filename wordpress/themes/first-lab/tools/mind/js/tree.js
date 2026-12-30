// 마인드맵의 나무와 글 ↔ 나무. 화면 없음 (검사: tests/test_mind_tool.mjs)
// 가지: { id, text, kids, note 메모, mark 표시, color 고른 색 번호, folded 접음, link 주소 }. 첫 가지에는 hue 저절로 정한 색, side 양쪽으로 뻗을 때의 쪽도
let last = 0;
export const newId = () => `n${Date.now().toString(36)}${(last += 1).toString(36)}`;
export const leaf = (text = '', more = {}) => ({ id: newId(), text, kids: [], ...more });
export const MOST = 3000; // 이보다 많으면 화면이 느려짐

/** 위에서부터 차례로. 접은 가지 속은 all 일 때만 */
export function walk(root, act, { all = true, depth = 0, up = null } = {}) {
  act(root, depth, up);
  if (all || !root.folded) for (const kid of root.kids) walk(kid, act, { all, depth: depth + 1, up: root });
}
export const count = (root) => { let n = 0; walk(root, () => { n += 1; }); return n; };
export function find(root, id) { let found = null; walk(root, (node, depth, up) => { if (node.id === id) found = { node, depth, up }; }); return found; }
export const has = (node, id) => Boolean(find(node, id));

/** 가지를 떼어 다른 곳에 붙임. 자기 속으로는 못 감. at: 없으면 맨 뒤 */
export function move(root, id, toId, at) {
  const [what, to] = [find(root, id), find(root, toId)];
  if (!what?.up || !to || has(what.node, toId)) return false;
  const from = what.up.kids.indexOf(what.node);
  let place = at ?? to.node.kids.length;
  if (what.up === to.node && from < place) place -= 1;
  what.up.kids.splice(from, 1);
  to.node.kids.splice(place, 0, what.node);
  to.node.folded = false;
  return true;
}

const leaves = (node) => (node.kids.length ? node.kids.reduce((n, kid) => n + leaves(kid), 0) : 1);
/** 첫 가지마다 색(hue)과 쪽(side: 오른쪽 1, 왼쪽 -1)을 정해 둠. 다른 가지를 더하거나 접어도 되도록 그대로.
    쪽은 늘 앞의 것들이 오른쪽, 나머지가 왼쪽 (적은 차례대로 읽히게) */
export function settle(root, hues = 8) {
  const kids = root.kids;
  const used = Array(hues).fill(0);
  for (const { hue } of kids) if (hue !== undefined) used[hue] += 1;
  for (const kid of kids) if (kid.hue === undefined) { kid.hue = used.indexOf(Math.min(...used)); used[kid.hue] += 1; }
  const weights = kids.map(leaves);
  const all = weights.reduce((a, b) => a + b, 0);
  const gapAt = (cut) => { const right = weights.slice(0, cut).reduce((a, b) => a + b, 0); return { right, left: all - right, gap: Math.abs(all - 2 * right) }; };
  let cut;
  if (kids.every(({ side }) => !side)) { // 처음: 양쪽이 가장 비슷한 곳
    cut = kids.length;
    for (let at = kids.length - 1; at > 0; at -= 1) if (gapAt(at).gap <= gapAt(cut).gap) cut = at;
  } else {
    kids.forEach((kid, i) => { kid.side ??= kids[i - 1]?.side ?? kids.find(({ side }) => side)?.side; });
    cut = kids.filter(({ side }) => side === 1).length;
    if (!cut && kids.length > 1) cut = 1;
    for (;;) { // 한쪽이 많이 무거울 때만 하나씩 옮김
      const now = gapAt(cut);
      const next = now.left > now.right * 1.6 + 1 ? cut + 1 : now.right > now.left * 1.6 + 1 ? cut - 1 : cut;
      if (next === cut || next < 1 || next > kids.length || gapAt(next).gap >= now.gap) break;
      cut = next;
    }
  }
  kids.forEach((kid, i) => { kid.side = i < cut ? 1 : -1; });
  return root;
}

/* ---------- 글 → 나무 ---------- */
const MARKS = [ // 앞에 붙는 번호와 점. 처음 나온 것이 위 단계
  ['roman', /^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\s*[.)]?\s+/], ['chapter', /^제?\s?\d+\s?(?:장|부|편)[.\s]\s*/], ['num3', /^\d+\.\d+\.\d+\.?\s+/], ['num2', /^\d+\.\d+\.?\s+/], ['num', /^\d+\.\s+/], ['ga', /^[가나다라마바사아자차카타파하]\.\s+/],
  ['paren', /^\d+\)\s*/], ['gaparen', /^[가나다라마바사아자차카타파하]\)\s*/], ['both', /^\((?:\d+|[가나다라마바사아자차카타파하])\)\s*/], ['circle', /^[①-⑳]\s*/],
  ['square', /^[□■◆◇▶▷]\s*/], ['ring', /^[○●◦◯]\s*/], ['dash', /^[-–—]\s+/], ['star', /^[*•·‣∙ㆍ]\s+/], ['plus', /^\+\s+/], ['ref', /^※\s*/],
];
const KEPT = new Set(['chapter', 'ref']); // 글의 일부라 떼지 않음
const width = (space) => [...space].reduce((n, c) => n + (c === '\t' ? 4 : c === '\u3000' ? 2 : 1), 0);
const plain = (text) => text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\[[ xX]\]\s*/, '').replace(/<br\s*\/?>/gi, ' ').trim();

function readLine(raw) {
  const space = /^[\s\u3000]*/.exec(raw)[0];
  const text = raw.slice(space.length).trimEnd();
  const head = /^(#{1,6})\s+(.+?)\s*#*$/.exec(text);
  if (head) return { at: head[1].length - 100, kind: 'head', text: plain(head[2].replace(/^\d+(?:\.\d+)*\.?\s+/, '')) };
  const [kind, form] = MARKS.find(([, one]) => one.test(text)) ?? ['plain'];
  return { at: width(space), kind, text: plain(form && !KEPT.has(kind) ? text.replace(form, '') : text) };
}
/** 엑셀에서 복사한 칸들: 왼쪽 칸이 위 단계, 비어 있으면 윗줄과 같음 */
function fromCells(lines) {
  const top = leaf('');
  let path = [];
  for (const line of lines) {
    const cells = line.split('\t').map((one) => one.trim());
    const from = cells.findIndex(Boolean);
    if (from < 0) continue;
    path = path.slice(0, from);
    for (let i = from; i < cells.length; i += 1) {
      if (!cells[i]) continue;
      const up = path.findLast(Boolean) ?? top;
      const same = up.kids.find(({ text }) => text === cells[i]);
      path[i] = same && i < cells.length - 1 ? same : (up.kids.push(leaf(cells[i])), up.kids.at(-1));
      path.length = i + 1;
    }
  }
  return top;
}
/** 아무 글 → 나무. 들여쓰기, 제목(#), 번호(1. 가. 1)), 점(-), 표를 단계로 읽음. name: 맨 위가 여럿일 때 가운데 주제 */
export function fromText(text, name = '가운데 주제') {
  const lines = text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').filter((line) => line.trim() && !/^\s*(?:```.*|-{3,}|\*{3,}|_{3,}|={3,}|\|?[\s:|-]+\|[\s:|-]*)$/.test(line));
  const isCells = lines.length > 1 && lines.filter((line) => /\S\t/.test(line)).length > lines.length / 2;
  const top = isCells ? fromCells(lines) : leaf('');
  const path = []; // [{ at, kind, node }]
  if (!isCells) for (const raw of lines) {
    const row = /^\s*\|(.+)\|\s*$/.exec(raw);
    const { at, kind, text: words } = row ? { at: 90, kind: 'row', text: plain(row[1].split('|').map((one) => one.trim()).filter(Boolean).join(' · ')) } : readLine(raw);
    if (!words) continue;
    while (path.length && path.at(-1).at > at) path.pop();
    const same = path.findIndex((one) => one.at === at && one.kind === kind);
    if (same >= 0) path.length = same;
    else if (kind === 'plain' || kind === 'head') while (path.at(-1)?.at === at) path.pop(); // 점 없는 글은 점 있는 글보다 위
    const node = leaf(words);
    (path.at(-1)?.node ?? top).kids.push(node);
    path.push({ at, kind, node });
  }
  const root = top.kids.length === 1 ? top.kids[0] : Object.assign(top, { text: name });
  let left = MOST;
  const cut = (node) => { node.kids = node.kids.filter(() => (left -= 1) > 0); node.kids.forEach(cut); };
  cut(root);
  return root;
}

/* ---------- 나무 ↔ 고칠 수 있는 글 ---------- */
const BREAK = ' ↵ '; // 한 가지 안에서 줄을 바꾼 곳
export function toText(root) { const out = []; walk(root, ({ text }, depth) => out.push(`${'  '.repeat(depth)}${text.replaceAll('\n', BREAK) || '(빈 가지)'}`)); return out.join('\n'); }
/** 읽는 글: 제목 한 줄과 점. 글이 없는 가지는 건너뛰고 그 아래를 올림 */
export function toList(root) {
  const out = [root.text.replaceAll('\n', ' '), ''];
  const add = (node, depth) => {
    const words = node.text.replaceAll('\n', ' ');
    if (words) out.push(`${'  '.repeat(depth)}- ${words}${node.note ? ` (${node.note.replaceAll('\n', ' ')})` : ''}`);
    for (const kid of node.kids) add(kid, words ? depth + 1 : depth);
  };
  root.kids.forEach((kid) => add(kid, 0));
  return `${out.join('\n').trim()}\n`;
}
/** 고친 글 → 나무. 앞의 빈칸만 단계로 보고 글은 그대로. 메모·표시·색은 같은 글의 가지에서 물려받음 */
export function fromOutline(text, old) {
  const top = leaf('');
  const path = [];
  for (const raw of text.normalize('NFC').split('\n')) {
    if (!raw.trim()) continue;
    const at = width(/^[\s\u3000]*/.exec(raw)[0]);
    while (path.length && path.at(-1).at >= at) path.pop();
    const node = leaf(raw.trim().replace(/\s*↵\s*/g, '\n').replace(/^\(빈 가지\)$/, ''));
    (path.at(-1)?.node ?? top).kids.push(node);
    path.push({ at, node });
  }
  if (!top.kids.length) return null;
  const [first, ...rest] = top.kids;
  first.kids.push(...rest); // 가운데 주제는 하나
  const known = new Map();
  walk(old, (node) => known.set(node.text, [...(known.get(node.text) ?? []), node]));
  const taken = new Map();
  const take = (node, from) => { const { kids, text: words, ...more } = from; Object.assign(node, more); taken.set(node, from); };
  walk(first, (node) => { const same = known.get(node.text)?.shift(); if (same) take(node, same); });
  const used = new Set(taken.values());
  walk(first, (node, depth, up) => { // 글만 바꾼 가지: 같은 자리에 있던 것
    if (taken.has(node)) return;
    const was = depth ? taken.get(up)?.kids[up.kids.indexOf(node)] : old;
    if (was && !used.has(was)) { used.add(was); take(node, was); }
  });
  return first;
}
