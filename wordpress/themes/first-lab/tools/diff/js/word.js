// 워드 문서: 견줄 글을 꺼내고, 원래 모양 그대로 고친 곳을 '변경 내용 추적'으로 얹음
import { openPackage } from '../../translate/js/office.js';
import { isRow, numberText, tidy } from './paras.js';
import { BLANK, CELL } from './match.js';
import { weave } from './rows.js';
import { localTime } from './table.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const PIECE = new Set(['t', 'tab', 'br', 'cr', 'noBreakHyphen', 'ptab']);
const SKIP = new Set(['del', 'moveFrom', 'Fallback', 'pPr', 'rPr', 'instrText', 'delText']); // 지운 것으로 표시된 글, 화면에 안 나오는 것
const kids = (el, name) => [...el?.children ?? []].filter((c) => c.localName === name && c.namespaceURI === W);
const val = (el, name) => kids(el, name)[0]?.getAttributeNS(W, 'val');
const up = (el, name) => { for (let at = el.parentElement; at; at = at.parentElement) if (at.localName === name) return at; return null; };
const all = (el, name) => [...el.getElementsByTagNameNS(W, name)];
const sayOf = (el) => ({ t: el.textContent, tab: '\t', ptab: '\t', br: '\n', cr: '\n', noBreakHyphen: '-' })[el.localName];

/** 문단 안의 글 조각들 (안에 든 글상자의 문단은 따로) */
function pieces(node, out = []) {
  for (const el of node.children) {
    if (SKIP.has(el.localName) || (el.localName === 'p' && el.namespaceURI === W)) continue;
    if (PIECE.has(el.localName) && el.namespaceURI === W) out.push(el); else pieces(el, out);
  }
  return out;
}

/** 워드 파일 → { paras, note, mark(rows): 원래 모양에 고친 곳을 얹은 파일. 글자 자리가 안 맞으면 null } */
export async function openWord(bytes) {
  const { units, doc } = await unitsOf(bytes);
  const marked = all(doc, 'ins').length + all(doc, 'del').length > 0;
  return {
    paras: tidy(units.map(({ text }) => text)),
    ...(marked ? { note: '변경 내용 추적이 남은 파일이라, 모두 적용한 글로 견줬어요' } : { mark: async (rows, date) => overlay(await unitsOf(bytes), rows, date) }),
  };
}
/** 견줄 단위: 문단 하나 또는 표의 한 줄 → { text, row, parts: [{ p, cell, number, pieces, text }] } */
async function unitsOf(bytes) {
  const pack = await openPackage(bytes);
  const doc = pack.xml('word/document.xml');
  if (!doc) throw new Error('워드 파일 속을 읽지 못했어요. 워드에서 다시 저장한 뒤 넣어 주세요');
  const number = numbersOf(pack);
  const units = [];
  for (const one of [doc, pack.xml('word/footnotes.xml')].filter(Boolean)) {
    const rows = new Map(); // 표의 줄 → 그 줄의 문단들
    for (const p of all(one, 'p')) {
      if (['Fallback', 'del', 'moveFrom'].some((name) => up(p, name))) continue;
      const part = { p, cell: up(p, 'tc'), number: number(p), pieces: pieces(p) };
      part.text = [part.number, part.pieces.map(sayOf).join('')].filter(Boolean).join(' ');
      if (!part.text.trim()) continue;
      const row = part.cell && !up(p, 'txbxContent') && up(part.cell, 'tr');
      if (row && rows.has(row)) { rows.get(row).parts.push(part); continue; }
      const unit = { row, parts: [part] };
      if (row) rows.set(row, unit);
      units.push(unit);
    }
  }
  return { pack, doc, units: units.flatMap(asRow) };
}
/** 표의 줄이면 칸을 이어 한 단위로. 글이 긴 칸(칸으로 쪽을 짠 문서)이면 문단마다 */
function asRow({ row, parts }) {
  const cells = [...new Set(parts.map(({ cell }) => cell))].map((cell) => parts.filter((part) => part.cell === cell).map(({ text }) => text));
  if (row && isRow(cells)) return [{ row, parts, text: cells.map((cell) => cell.join('\n')).join(CELL) }];
  return parts.map((part) => ({ row: null, parts: [part], text: part.text }));
}

/* ---------- 원래 문서에 표시 얹기 ---------- */
/** rows: compare() 의 줄 */
function overlay({ pack, doc, units }, rows, date = localTime()) {
  const plan = planOf(rows, units);
  if (!plan) return null;
  const tool = maker(doc, date);
  for (const unit of units) {
    for (const part of unit.parts) {
      const fresh = plan.fresh.has(unit) && part.pieces.length > 0;
      for (const piece of part.pieces) rewrite(piece, plan.byPiece.get(piece) ?? [], tool);
      if (fresh) endMark(part.p, 'ins', tool);
    }
    if (plan.fresh.has(unit) && unit.row) rowMark(unit.row, 'ins', tool);
  }
  for (const one of plan.gone) putBack(one, doc, tool);
  return pack.bytes();
}
/** 워드 조각 만들기: el(이름, 속성, …속), mark(ins|del, …속), gone(지운 글, 서식을 본뜰 조각) */
function maker(doc, date) {
  let id = 900000; // 문서에 이미 있는 번호와 안 겹치게
  const el = (name, attrs = {}, ...inner) => { const made = doc.createElementNS(W, `w:${name}`); for (const [key, value] of Object.entries(attrs)) made.setAttributeNS(W, `w:${key}`, value); made.append(...inner); return made; };
  const words = (name, text) => { const made = el(name); made.textContent = text; made.setAttributeNS(doc.lookupNamespaceURI('xml') ?? doc.documentElement.lookupNamespaceURI('xml'), 'xml:space', 'preserve'); return made; };
  const mark = (name, ...inner) => el(name, { id: id++, author: '문서 비교', date: `${date}Z` }, ...inner);
  const styleOf = (piece) => { const set = piece && kids(up(piece, 'r'), 'rPr')[0]; return set ? [set.cloneNode(true)] : []; };
  const gone = (text, like) => mark('del', ...text.split(/([\t\n])/).filter(Boolean).map((one) => el('r', {}, ...styleOf(like), one === '\t' ? el('tab') : one === '\n' ? el('br') : words('delText', one))));
  return { el, words, mark, gone };
}
/** 통째로 빠진 문단이나 표의 줄을 지운 것으로 되살림. after: 바로 뒤의 단위, before: 바로 앞의 단위 */
function putBack({ text, before, after }, doc, tool) {
  const { el, gone } = tool;
  const cells = text.split(CELL);
  const like = cells.length > 1 && [after, before].find((unit) => unit?.row && kids(unit.row, 'tc').length === cells.length);
  if (like) {
    const row = like.row.cloneNode(true);
    for (const { name } of [...row.attributes]) row.removeAttribute(name);
    for (const set of kids(row, 'trPr')) for (const old of kids(set, 'ins')) old.remove();
    kids(row, 'tc').forEach((cell, i) => {
      const p = el('p');
      const style = all(cell, 'pPr')[0]?.cloneNode(true);
      for (const old of [...cell.children]) if (old.localName !== 'tcPr') old.remove();
      if (style) { for (const old of kids(style, 'rPr')) old.remove(); p.append(style); }
      if (cells[i]) p.append(gone(cells[i]));
      cell.append(p);
    });
    rowMark(row, 'del', tool);
    if (like === after) like.row.before(row); else like.row.after(row);
    return;
  }
  const p = el('p', {}, el('pPr'), gone(cells.join(' | ')));
  endMark(p, 'del', tool);
  const next = after && (!before || after.parts[0].p.ownerDocument === before.parts[0].p.ownerDocument); // 본문 끝의 글이 각주로 가지 않게
  let home = next ? after.parts[0].p : before?.parts.at(-1).p;
  for (let box = home && (up(home, 'tbl') ?? up(home, 'txbxContent')); box; box = up(box, 'tbl') ?? up(box, 'txbxContent')) home = box.localName === 'tbl' ? box : up(box, 'p') ?? box; // 표나 글상자 안에 문단을 끼우지 않게
  if (!home) doc.getElementsByTagNameNS(W, 'body')[0].prepend(p); else if (next) home.before(p); else home.after(p);
}
/** 표의 줄을 통째로 새로 넣은 것·지운 것으로 */
function rowMark(row, kind, { el, mark }) {
  let set = kids(row, 'trPr')[0];
  if (!set) { set = el('trPr'); const ahead = kids(row, 'tblPrEx')[0]; if (ahead) ahead.after(set); else row.prepend(set); }
  set.append(mark(kind));
}
/** 문단 끝(줄바꿈)도 새로 넣은 것·지운 것으로 */
function endMark(p, kind, { el, mark }) {
  let set = kids(p, 'pPr')[0];
  if (!set) { set = el('pPr'); p.prepend(set); }
  let run = kids(set, 'rPr')[0];
  if (!run) { run = el('rPr'); const later = kids(set, 'sectPr')[0] ?? kids(set, 'pPrChange')[0]; if (later) later.before(run); else set.append(run); }
  run.prepend(mark(kind));
}
/**
 * 글 조각 하나를 고친 곳에서 나눔. list: 조각 속 글자마다 { from: 앞 글자가 끝난 자리, at, to, on: 새 글인지, before: 바로 앞에서 지운 글, after: 바로 뒤에서 지운 글 }
 */
function rewrite(piece, list, { el, words, mark, gone }) {
  if (!list.some(({ on, before, after }) => on || before || after)) return;
  const run = up(piece, 'r');
  if (!run) return;
  const set = kids(run, 'rPr')[0];
  const wrap = (...inner) => el('r', {}, ...(set ? [set.cloneNode(true)] : []), ...inner);
  const siblings = [...run.children].filter((c) => c !== set);
  const k = siblings.indexOf(piece);
  const put = (node) => run.before(node);
  const like = piece.cloneNode(true);
  if (k > 0) put(wrap(...siblings.slice(0, k)));
  const text = sayOf(piece);
  if (piece.localName !== 't') { // 한 글자짜리 조각
    const [{ on, before, after }] = list;
    if (before) put(gone(before, piece));
    put(on ? mark('ins', wrap(like)) : wrap(like));
    if (after) put(gone(after, piece));
  } else {
    let [at, on] = [0, list[0].on];
    const flush = (to) => { if (to > at) { const word = wrap(words('t', text.slice(at, to))); put(on ? mark('ins', word) : word); at = to; } };
    for (const one of list) {
      if (one.on !== on || one.before) flush(turnAt(one, on));
      on = one.on;
      if (one.before) put(gone(one.before, piece));
      if (one.after) { flush(one.to); put(gone(one.after, piece)); }
    }
    flush(text.length);
  }
  const rest = siblings.slice(k + 1);
  if (rest.length) put(wrap(...rest));
  run.remove();
}
/** 새 글이 시작하거나 끝나는 자리. 넣기만 한 글은 앞의 띄어쓰기까지 새 글 (되돌리면 옛 글과 똑같게) */
function turnAt({ on, before, from, at }, was) {
  if (on && !was) return before ? at : from;
  return from;
}
/** 견준 줄 → { byPiece: 조각 → 글자마다 할 일, fresh: 통째로 새로 든 단위, gone: 통째로 빠진 글 [{ text, before, after }] }. 글자가 어긋나면 null */
function planOf(rows, units) {
  const spots = units.flatMap((unit) => unit.parts.flatMap((part) => [
    ...letters(part.number).map((one) => ({ ...one, unit })),
    ...part.pieces.flatMap((piece) => letters(sayOf(piece)).map((one) => ({ ...one, unit, piece }))),
  ]));
  const [byPiece, fresh, kept, gone] = [new Map(), new Set(), new Set(), []];
  let k = 0;
  let waiting = []; // 다음 글자 앞에 놓일, 통째로 빠진 글
  const settle = () => { gone.push(...waiting.map((text) => ({ text, before: spots[k - 1]?.unit, after: spots[k]?.unit }))); waiting = []; };
  for (const { kind, old, now, from } of rows) {
    if (kind === 'cut' || from) { waiting.push(...old.map((para) => para.map(({ text }) => text).join(''))); continue; }
    settle();
    const whole = kind === 'add' || kind === 'move'; // 옮긴 글은 옛 자리에서 지우고 새 자리에 통째로 넣음
    const paras = whole ? now.map((para) => para.map(({ text }) => ({ text, side: 'now' }))) : kind === 'change' ? weave(old, now) : now.map((para) => para.map(({ text }) => ({ text, side: 'same' })));
    for (const para of paras) {
      let before = '';
      let spot = null; // 이 문단에서 마지막으로 지나온 글자
      for (const { text, side } of para) {
        if (side === 'old') { before += text.replaceAll(CELL, ' '); continue; }
        for (const { c } of letters(text)) {
          const here = spots[k];
          if (here?.c !== c) return null;
          if (whole) fresh.add(here.unit); else kept.add(here.unit);
          k += 1;
          if (!here.piece) { before = ''; continue; } // 저절로 붙는 번호는 글이 아니라 표시할 데가 없음
          const list = byPiece.get(here.piece) ?? byPiece.set(here.piece, []).get(here.piece);
          spot = { at: here.at, to: here.at + 1, from: list.at(-1)?.to ?? 0, on: side === 'now', before };
          list.push(spot);
          before = '';
        }
      }
      if (before.trim() && spot) spot.after = before;
    }
  }
  settle();
  for (const unit of kept) fresh.delete(unit); // 앞뒤로 원래 글이 붙은 것은 통째가 아님
  return k === spots.length ? { byPiece, fresh, gone } : null;
}
/** 견주는 글자만 [{ c, at }] */
const letters = (text) => [...Array(text.length).keys()].filter((at) => !BLANK.test(text[at])).map((at) => ({ c: text[at].normalize('NFC'), at }));

/* ---------- 자동 번호 ---------- */
/** 문단에 자동으로 붙는 번호 글자. 목록마다 단계별로 세어 감 */
function numbersOf(pack) {
  const [styles, lists] = ['word/styles.xml', 'word/numbering.xml'].map((name) => pack.xml(name));
  if (!lists) return () => '';
  const index = (doc, tag, key) => new Map([...doc?.getElementsByTagNameNS(W, tag) ?? []].map((el) => [el.getAttributeNS(W, key), el]));
  const [style, num, base] = [index(styles, 'style', 'styleId'), index(lists, 'num', 'numId'), index(lists, 'abstractNum', 'abstractNumId')];
  const normal = [...style].find(([, el]) => el.getAttributeNS(W, 'type') === 'paragraph' && el.getAttributeNS(W, 'default') === '1')?.[0];
  const ofStyle = (id, deep = 0) => { const el = style.get(id); if (!el || deep > 9) return {}; const own = kids(kids(el, 'pPr')[0], 'numPr')[0]; const up = ofStyle(val(el, 'basedOn'), deep + 1); return { id: val(own, 'numId') ?? up.id, level: val(own, 'ilvl') ?? up.level }; };
  const levelsOf = new Map();
  const levels = (numId) => {
    if (!levelsOf.has(numId)) {
      const from = base.get(val(num.get(numId), 'abstractNumId'));
      const read = (el) => ({ format: val(el, 'numFmt'), text: val(el, 'lvlText') ?? '', start: Number(val(el, 'start') ?? 1) });
      const out = [];
      for (const el of kids(from, 'lvl')) out[Number(el.getAttributeNS(W, 'ilvl'))] = read(el);
      for (const over of kids(num.get(numId), 'lvlOverride')) { const k = Number(over.getAttributeNS(W, 'ilvl')); const [lvl] = kids(over, 'lvl'); if (lvl) out[k] = read(lvl); const at = val(over, 'startOverride'); if (at) out[k] = { ...out[k], start: Number(at) }; }
      levelsOf.set(numId, { list: out, key: kids(num.get(numId), 'lvlOverride').length ? `n${numId}` : `a${val(num.get(numId), 'abstractNumId')}` });
    }
    return levelsOf.get(numId);
  };
  const counts = new Map();
  return (p) => {
    const props = kids(p, 'pPr')[0];
    const own = kids(props, 'numPr')[0];
    const from = ofStyle(val(props, 'pStyle') ?? normal);
    const id = val(own, 'numId') ?? from.id;
    if (!id || id === '0' || !num.has(id)) return '';
    const { list, key } = levels(id);
    const level = Number(val(own, 'ilvl') ?? from.level ?? 0);
    const now = counts.get(key) ?? [];
    now[level] = (now[level] ?? (list[level]?.start ?? 1) - 1) + 1;
    now.length = level + 1;
    counts.set(key, now);
    return numberText(level, now, list);
  };
}
