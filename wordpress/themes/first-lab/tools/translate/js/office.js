// 워드·파워포인트·엑셀 파일 속 글만 한국어로 갈아 끼움. 그림·표·색·수식은 건드리지 않음
import { zipLib } from '../../pdf/js/libs.js';
import { KINDS, segments } from './runs.js';

const W = KINDS.word.ns;
const A = KINDS.drawing.ns;
const S = KINDS.sheet.ns;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const all = (doc, ns, name) => [...doc.getElementsByTagNameNS(ns, name)];
const byNumber = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/** 압축 속 XML 을 열고 고친 것만 다시 적음 */
export async function openPackage(source) {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await zipLib();
  const files = unzipSync(source);
  const docs = new Map();
  const bytes = () => {
    const out = {};
    for (const [name, data] of Object.entries(files)) { // 이미 줄인 그림·영상은 다시 줄이지 않음
      const text = docs.has(name) ? HEAD + new XMLSerializer().serializeToString(docs.get(name).documentElement) : null;
      out[name] = [text === null ? data : strToU8(text), { level: /\.(png|jpe?g|gif|mp4|mov|m4a|mp3|docx|xlsx|pptx|zip)$/i.test(name) ? 0 : 6 }];
    }
    return zipSync(out);
  };
  return {
    bytes,
    read: (name) => files[name],
    replace(name, data) { files[name] = data; },
    names: (pattern) => Object.keys(files).filter((name) => pattern.test(name)).sort(byNumber),
    xml(name) {
      if (!files[name]) return null;
      if (!docs.has(name)) docs.set(name, new DOMParser().parseFromString(strFromU8(files[name]).replace(/^\ufeff/, ''), 'application/xml'));
      return docs.get(name);
    },
    pack: (type) => new Blob([bytes()], { type }),
  };
}
const TYPE = { docx: 'wordprocessingml.document', pptx: 'presentationml.presentation', xlsx: 'spreadsheetml.sheet' };
const mime = (kind) => `application/vnd.openxmlformats-officedocument.${TYPE[kind]}`;

/* ---------- 워드 ---------- */
export async function openWord(bytes) {
  const pack = await openPackage(bytes);
  const parts = ['word/document.xml', ...pack.names(/^word\/(header|footer)\d*\.xml$/), ...pack.names(/^word\/(footnotes|endnotes)\.xml$/)];
  const units = [];
  const numbers = numbering(pack);
  for (const name of parts) {
    const doc = pack.xml(name);
    if (!doc) throw new Error('워드 파일 속을 읽지 못했어요. 워드에서 다시 저장한 뒤 넣어 주세요');
    for (const p of all(doc, W, 'p')) for (const one of segments(p, KINDS.word)) units.push({ ...one, home: p });
    for (const p of all(doc, A, 'p')) units.push(...segments(p, KINDS.drawing));
  }
  units.push(...charts(pack, /^word\/charts\/chart\d+\.xml$/));
  return {
    units,
    /** both: 원문 문단을 옅은 글씨로 위에 남김 */
    async save(put, { both = false } = {}) {
      const kept = new Map(); // 옮기기 전 문단의 사본
      if (both) for (const { home } of units) if (home && !kept.has(home)) kept.set(home, home.cloneNode(true));
      put();
      for (const [home, copy] of kept) if (home.parentNode && home.textContent !== copy.textContent) { home.before(pale(copy)); below(home, numbers(home)); }
      await syncBooks(pack, units);
      return pack.pack(mime('docx'));
    },
  };
}
/** 원문으로 남길 문단: 그림·쪽 나눔은 빼고 회색으로 */
function pale(p) {
  for (const name of ['drawing', 'pict', 'object', 'br', 'sectPr', 'bookmarkStart', 'bookmarkEnd', 'footnoteReference', 'endnoteReference']) all(p, W, name).filter((el) => name !== 'br' || el.getAttributeNS(W, 'type')).forEach((el) => el.remove());
  for (const el of [...p.getElementsByTagName('mc:AlternateContent')]) el.remove();
  spacing(p, 'after');
  for (const run of all(p, W, 'r')) {
    let props = all(run, W, 'rPr')[0];
    if (!props) { props = p.ownerDocument.createElementNS(W, 'w:rPr'); run.prepend(props); }
    all(props, W, 'color').forEach((el) => el.remove());
    const color = p.ownerDocument.createElementNS(W, 'w:color');
    color.setAttributeNS(W, 'w:val', '7F7F7F');
    const later = [...props.children].find((c) => ['spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'].includes(c.localName));
    if (later) later.before(color); else props.append(color);
  }
  return p;
}

/* 문단 속성은 정해진 차례로만 넣을 수 있음 */
const ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind'];
const child = (el, name) => [...el?.children ?? []].find((c) => c.namespaceURI === W && c.localName === name);
const make = (p, name, values = {}) => { const el = p.ownerDocument.createElementNS(W, `w:${name}`); for (const [key, value] of Object.entries(values)) el.setAttributeNS(W, `w:${key}`, value); return el; };
/** 문단 속성 하나를 찾거나 제자리에 새로 넣음 */
function prop(p, name) {
  let props = child(p, 'pPr');
  if (!props) { props = make(p, 'pPr'); p.prepend(props); }
  let one = child(props, name);
  if (one) return one;
  one = make(p, name);
  const before = [...props.children].filter((c) => ORDER.indexOf(c.localName) >= 0 && ORDER.indexOf(c.localName) < ORDER.indexOf(name)).at(-1);
  if (before) before.after(one); else props.prepend(one);
  return one;
}
/** 원문과 옮긴 문단이 한 쌍으로 붙어 보이게 사이를 없앰 */
function spacing(p, side) {
  const el = prop(p, 'spacing');
  el.removeAttributeNS(W, `${side}Autospacing`);
  el.setAttributeNS(W, `w:${side}`, '0');
}
/** 원문 바로 아래 문단: 번호는 원문에만 두고 (두 번 세지 않게) 들여쓰기만 맞춤 */
function below(p, indent) {
  spacing(p, 'before');
  child(child(p, 'pPr'), 'pageBreakBefore')?.remove();
  if (indent === null) return;
  const number = prop(p, 'numPr');
  number.replaceChildren(make(p, 'ilvl', { val: '0' }), make(p, 'numId', { val: '0' }));
  if (!child(child(p, 'pPr'), 'ind')) prop(p, 'ind').setAttributeNS(W, 'w:left', indent);
}
/** 문단 → 번호가 매겨진 문단이면 들여 쓴 만큼, 아니면 null */
function numbering(pack) {
  const val = (el, name) => child(el, name)?.getAttributeNS(W, 'val');
  const [styles, lists] = ['word/styles.xml', 'word/numbering.xml'].map((name) => pack.xml(name));
  const byId = (doc, tag, key) => new Map(doc ? all(doc, W, tag).map((el) => [el.getAttributeNS(W, key), el]) : []);
  const [style, num, base] = [byId(styles, 'style', 'styleId'), byId(lists, 'num', 'numId'), byId(lists, 'abstractNum', 'abstractNumId')];
  const listOf = (props, deep = 0) => child(props, 'numPr') ?? (deep < 9 && val(props, 'pStyle') ? styled(val(props, 'pStyle'), deep) : null);
  const styled = (id, deep) => { const one = style.get(id); return one && (child(child(one, 'pPr'), 'numPr') ?? (val(one, 'basedOn') ? styled(val(one, 'basedOn'), deep + 1) : null)); };
  return (p) => {
    const list = listOf(child(p, 'pPr'));
    const id = list && val(list, 'numId');
    if (!id || id === '0') return null;
    const level = [...base.get(val(num.get(id), 'abstractNumId'))?.children ?? []].find((c) => c.localName === 'lvl' && c.getAttributeNS(W, 'ilvl') === (val(list, 'ilvl') ?? '0'));
    const ind = child(child(level, 'pPr'), 'ind');
    return ind?.getAttributeNS(W, 'left') || ind?.getAttributeNS(W, 'start') || '720';
  };
}

/* ---------- 파워포인트 ---------- */
export async function openSlides(bytes) {
  const pack = await openPackage(bytes);
  const units = [];
  const slides = pack.names(/^ppt\/slides\/slide\d+\.xml$/);
  if (!slides.length) throw new Error('파워포인트 파일 속을 읽지 못했어요. 파워포인트에서 다시 저장한 뒤 넣어 주세요');
  for (const [i, name] of inOrder(pack, slides).entries()) for (const p of all(pack.xml(name), A, 'p')) units.push(...segments(p, KINDS.drawing).map((one) => ({ ...one, place: `${i + 1}장` })));
  for (const name of pack.names(/^ppt\/(diagrams\/(data|drawing)\d*|notesSlides\/notesSlide\d+)\.xml$/)) for (const p of all(pack.xml(name), A, 'p')) units.push(...segments(p, KINDS.drawing).map((one) => ({ ...one, place: /notes/.test(name) ? '발표자 메모' : '도형' })));
  units.push(...charts(pack, /^ppt\/charts\/chart(Ex)?\d+\.xml$/));
  return { units, async save(put) { put(); await syncBooks(pack, units); return pack.pack(mime('pptx')); } };
}
/** 파일 번호가 아니라 화면에 나오는 차례로 */
export function inOrder(pack, slides) {
  const target = new Map([...pack.xml('ppt/_rels/presentation.xml.rels')?.querySelectorAll('Relationship') ?? []].map((r) => [r.getAttribute('Id'), `ppt/${r.getAttribute('Target').replace(/^\/ppt\//, '')}`]));
  const listed = [...pack.xml('ppt/presentation.xml')?.getElementsByTagName('p:sldId') ?? []].map((el) => target.get(el.getAttribute('r:id'))).filter((name) => slides.includes(name));
  return [...listed, ...slides.filter((name) => !listed.includes(name))];
}

/** 그래프의 제목·항목 이름 */
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const simple = (node, more = {}) => ({ text: node.textContent, send: node.textContent, html: false, node, put(said) { node.textContent = said; }, ...more });
function charts(pack, pattern) {
  return pack.names(pattern).flatMap((name) => [
    ...all(pack.xml(name), A, 'p').flatMap((p) => segments(p, KINDS.drawing)),
    ...all(pack.xml(name), C, 'strCache').flatMap((cache) => all(cache, C, 'v')).map((v) => simple(v)),
  ].map((one) => ({ ...one, place: '그래프' })));
}

/** 그래프에 딸린 엑셀도 같은 말로. 안 그러면 '데이터 편집'을 열 때 그래프가 원문으로 돌아감 */
async function syncBooks(pack, units) {
  const said = new Map(units.filter((u) => u.node && u.node.textContent !== u.text).map((u) => [u.text, u.node.textContent]));
  if (!said.size) return;
  for (const name of pack.names(/\/embeddings\/[^/]*\.xlsx$/)) {
    let book;
    try { book = await openPackage(pack.read(name)); } catch { continue; } // 다른 형식이면 그대로 둠
    for (const file of book.names(/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/)) for (const el of [...all(book.xml(file), S, 'si'), ...all(book.xml(file), S, 'is')]) {
      const [head, ...rest] = all(el, S, 't');
      const ko = said.get([head, ...rest].map((t) => t?.textContent ?? '').join(''));
      if (ko) { head.textContent = ko; rest.forEach((t) => { t.textContent = ''; }); }
    }
    for (const file of book.names(/^xl\/tables\/table\d+\.xml$/)) for (const el of all(book.xml(file), S, 'tableColumn')) { const ko = said.get(el.getAttribute('name')); if (ko) el.setAttribute('name', ko); } // 표의 제목 칸과 이름이 다르면 엑셀이 고치겠다고 물음
    pack.replace(name, book.bytes());
  }
}

/* ---------- 엑셀 ---------- */
/** 수식·목록이 글자 그대로 찾는 말. 이것을 옮기면 계산이 깨지므로 그대로 둠 */
function wordsInFormulas(pack, sheets) {
  const used = new Set();
  const columns = new Set();
  const take = (formula) => {
    for (const [, word] of formula.matchAll(/"((?:[^"]|"")*)"/g)) for (const one of [word, ...word.split(',')]) used.add(one.replace(/""/g, '"').replace(/^[<>=]+|[*?]/g, '').trim().toLowerCase());
    for (const [, name] of formula.matchAll(/\[@?\[?([^\][#]+)\]/g)) columns.add(name.trim().toLowerCase());
  };
  for (const name of [...sheets, 'xl/workbook.xml']) {
    const doc = pack.xml(name);
    for (const tag of ['f', 'formula', 'formula1', 'formula2', 'definedName']) for (const el of all(doc, S, tag)) take(el.textContent);
    for (const el of all(doc, S, 'filter')) used.add((el.getAttribute('val') ?? '').toLowerCase());
  }
  return { used, columns };
}
export async function openSheets(bytes) {
  const pack = await openPackage(bytes);
  const sheets = pack.names(/^xl\/worksheets\/sheet\d+\.xml$/);
  if (!sheets.length) throw new Error('엑셀 파일 속을 읽지 못했어요. 엑셀에서 다시 저장한 뒤 넣어 주세요');
  const { used, columns } = wordsInFormulas(pack, sheets);
  const heads = pack.names(/^xl\/tables\/table\d+\.xml$/).flatMap((name) => { const doc = pack.xml(name); return all(doc, S, 'tableColumn').map((el) => ({ el, doc })); });
  const units = [];
  const held = new Set(); // 수식 때문에 그대로 둔 말
  const cells = [...(pack.xml('xl/sharedStrings.xml') ? all(pack.xml('xl/sharedStrings.xml'), S, 'si') : []), ...sheets.flatMap((name) => all(pack.xml(name), S, 'is'))];
  for (const cell of cells) {
    for (const tag of ['rPh', 'phoneticPr']) all(cell, S, tag).forEach((el) => el.remove()); // 일본어 읽는 법
    const text = cell.textContent.trim().toLowerCase();
    if (used.has(text) || columns.has(text)) { if (/\p{L}{2}/u.test(text)) held.add(cell.textContent.trim()); continue; }
    units.push(...lines(cell));
  }
  for (const name of pack.names(/^xl\/drawings\/drawing\d+\.xml$/)) for (const p of all(pack.xml(name), A, 'p')) units.push(...segments(p, KINDS.drawing));
  units.push(...charts(pack, /^xl\/charts\/chart\d+\.xml$/));
  for (const name of pack.names(/^xl\/comments\d*\.xml$/)) for (const el of all(pack.xml(name), S, 'text')) units.push(...segments(el, KINDS.sheet).map((one) => ({ ...one, place: '메모' })));
  return {
    units, held: [...held],
    save(put) {
      const before = new Map(cells.map((cell) => [cell, cell.textContent]));
      put();
      renameColumns(heads, before);
      const calc = all(pack.xml('xl/workbook.xml'), S, 'calcPr')[0];
      calc?.setAttribute('fullCalcOnLoad', '1');
      return pack.pack(mime('xlsx'));
    },
  };
}
/** 표 머리의 이름은 칸의 글과 같아야 하고 겹치면 안 됨. 어기면 엑셀이 고장 난 파일로 봄 */
function renameColumns(heads, before) {
  const cellOf = new Map([...before].map(([cell, text]) => [text.trim(), cell]));
  const taken = new Map(); // 표마다 이미 쓴 이름
  for (const { el, doc } of heads) {
    const old = el.getAttribute('name').replace(/_x000a_/gi, '\n').trim();
    const cell = cellOf.get(old);
    if (!taken.has(doc)) taken.set(doc, new Set());
    const names = taken.get(doc);
    let name = cell?.textContent.trim() || old;
    if (names.has(name)) { name = `${name} (${old})`; const [t, ...rest] = all(cell, S, 't'); t.textContent = name; rest.forEach((one) => { one.textContent = ''; }); }
    names.add(name);
    el.setAttribute('name', name.replace(/\n/g, '_x000a_'));
  }
}
/** 엑셀 칸 하나. 칸 안에서 줄을 바꾼 글은 줄마다 따로 옮김 */
function lines(cell) {
  const texts = all(cell, S, 't');
  if (texts.length !== 1 || !/\n/.test(texts[0].textContent.trim())) return segments(cell, KINDS.sheet);
  const [node] = texts;
  const rows = node.textContent.split('\n');
  return rows.flatMap((row, i) => (row.trim() ? [{ text: row, send: row, html: false, put(said) { rows[i] = said; node.textContent = rows.join('\n'); node.setAttribute('xml:space', 'preserve'); } }] : []));
}
