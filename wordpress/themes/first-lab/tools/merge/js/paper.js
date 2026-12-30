// 한글 문서 다루기: 글과 칸 읽기, 자리표 넣기, 사람마다 채운 문서 만들기
import { zipLib } from '../../pdf/js/libs.js';
import { engine, measureAgain } from '../../hwp/js/engine.js';
import { hasMark, markOf, repeat, stemOf } from './fill.js';

const parsed = (text) => JSON.parse(text || '{}');
/** 자리 { sec, para, path } 에 쓰고 읽기 (표 안이면 path 로) */
const put = (doc, { sec, para, path }, offset, text) => (path ? doc.insertTextInCellByPath(sec, para, path, offset, text) : doc.insertText(sec, para, offset, text));
const cut = (doc, { sec, para, path }, offset, n) => (path ? doc.deleteTextInCellByPath(sec, para, path, offset, n) : doc.deleteText(sec, para, offset, n));
const lengthAt = (doc, { sec, para, path }) => (path ? doc.getCellParagraphLengthByPath(sec, para, path) : doc.getParagraphLength(sec, para));
export const textAt = (doc, at) => (at.path ? doc.getTextInCellByPath(at.sec, at.para, at.path, 0, lengthAt(doc, at)) : doc.getTextRange(at.sec, at.para, 0, lengthAt(doc, at)));
export const caretAt = (doc, at, offset) => parsed(at.path ? doc.getCursorRectByPath(at.sec, at.para, at.path, offset) : doc.getCursorRect(at.sec, at.para, offset));
export const layoutOf = (doc, page) => parsed(doc.getPageTextLayout(page)).runs;
/** 문서의 구역마다 몇 쪽인지 */
export function pagesIn(doc) {
  const out = Array(doc.getSectionCount()).fill(0);
  for (let i = 0; i < doc.pageCount(); i += 1) out[parsed(doc.getPageInfo(i)).sectionIndex] += 1;
  return out;
}
/** 종이의 한 점 → { at, offset }. 글을 쓸 수 없는 곳이면 null */
export function spotAt(doc, page, x, y) {
  try {
    const hit = parsed(doc.hitTest(page, x, y));
    const at = { sec: hit.sectionIndex, para: hit.cellPath ? hit.parentParaIndex : hit.paragraphIndex, path: hit.cellPath ? JSON.stringify(hit.cellPath) : null };
    textAt(doc, at);
    return { at, offset: hit.charOffset };
  } catch { return null; }
}

/** 문서의 문단들 [{ text, at, cell }]. cell: 든 칸의 자리 (겹친 표면 가장 안쪽) */
export function parasOf(doc) {
  const out = new Map();
  for (let page = 0; page < doc.pageCount(); page += 1) {
    const cells = parsed(doc.getPageControlLayout(page)).controls.filter(({ type }) => type === 'table').flatMap((t) => t.cells.map((c) => ({ ...c, table: `${t.secIdx}/${t.paraIdx}/${t.controlIdx}/${JSON.stringify(t.cellPath ?? '')}` })));
    for (const run of layoutOf(doc, page)) {
      const at = { sec: run.secIdx, para: run.cellPath ? run.parentParaIdx : run.paraIdx, path: run.cellPath ? JSON.stringify(run.cellPath) : null };
      const key = JSON.stringify(at);
      if (out.has(key) || at.sec === undefined || at.para === undefined) continue;
      const [x, y] = [run.x + Math.min(run.w, 4) / 2, run.y + run.h / 2];
      const own = run.cellPath ? cells.filter((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h).sort((a, b) => a.w * a.h - b.w * b.h)[0] : null;
      try { out.set(key, { text: textAt(doc, at), at, cell: own ? { table: own.table, row: own.row, col: own.col, colSpan: own.colSpan ?? 1 } : null }); } catch { /* 머리말처럼 자리를 못 짚는 글 */ }
    }
  }
  return [...out.values()];
}
export const fieldsOf = (doc) => [...new Set(parsed(doc.getFieldList() || '[]').map(({ name }) => name).filter(Boolean))];

/** 문단에서 낱말을 찾아 mark 로. 낱말 뒤에 먼저 넣고 지워야 글자 모양이 그 낱말을 따름 */
function swap(doc, { at, text }, word, mark) {
  const [chars, want] = [[...text], [...word]];
  for (let i = chars.length - want.length; i >= 0; i -= 1) {
    if (want.some((ch, k) => chars[i + k] !== ch)) continue;
    put(doc, at, i + want.length, mark);
    cut(doc, at, i, want.length);
    chars.splice(i, want.length, ...mark);
  }
  return { at, text: chars.join('') };
}
/** 자리마다 자리표를 넣은 본보기. places: guess.js 의 자리들과 { kind: 'here', at, offset, text } (누른 곳만 바꿈). 문서를 바꾸므로 따로 연 것을 줌 */
export async function makeStem(doc, places) {
  const marked = places.map((place, k) => ({ ...place, mark: `${place.wrap?.[0] ?? ''}${markOf(k)}${place.wrap?.[1] ?? ''}` }));
  for (const { mark, text } of marked.filter(({ kind }) => kind === 'field')) doc.setFieldValueByName(text, mark);
  for (const { kind, mark, at, offset, text, lead = '' } of marked.filter(({ at }) => at).sort((a, b) => b.offset - a.offset)) {
    const size = kind === 'here' ? [...text].length : 0;
    put(doc, at, offset + size, lead + mark);
    if (size) cut(doc, at, offset, size);
  }
  let paras = parasOf(doc);
  for (const { mark, text } of marked.filter(({ kind }) => kind === 'word').sort((a, b) => b.text.length - a.text.length)) {
    paras = paras.map((para) => swap(doc, para, text, mark));
    doc.replaceAll(text, mark, true); // 머리말처럼 화면의 글에 안 잡힌 곳
  }
  const { strFromU8, unzipSync } = await zipLib();
  const touched = parasOf(doc).filter(({ text }) => hasMark(text)).map(({ at }) => at);
  const parts = Object.entries(unzipSync(doc.exportHwpx())).map(([name, bytes]) => [name, /^Contents\/(?:section\d+\.xml|header\.xml|content\.hpf)$/.test(name) ? strFromU8(bytes) : bytes]);
  return { ...stemOf(Object.fromEntries(parts)), touched };
}

/** 글이 바뀐 문단만 줄을 다시 나눔. 나머지는 원래 문서가 적어 둔 줄 자리를 지킴 (통째로 재면 쪽이 달라짐) */
function settle(doc, { xmls, touched }, many) {
  if (!xmls.some((xml) => xml.includes('<hp:lineseg '))) { measureAgain(doc); return; } // 줄 자리가 없는 문서 (여기서 그린 서식)
  doc.beginBatch();
  for (let n = 0; n < many; n += 1) for (const { sec, para, path } of touched) {
    const own = sec + n * xmls.length;
    if (path) { doc.insertTextInCellByPath(own, para, path, 0, ' '); doc.deleteTextInCellByPath(own, para, path, 0, 1); } else { doc.insertText(own, para, 0, ' '); doc.deleteText(own, para, 0, 1); }
  }
  doc.endBatch();
}
/** 본보기를 many 벌 채운 문서. sayOf(벌) → 자리마다 적을 글 */
export async function fillDoc(stem, many, sayOf) {
  const [{ strToU8, zipSync }, { HwpDocument }] = await Promise.all([zipLib(), engine()]);
  const parts = Object.entries(repeat(stem, many, sayOf)).map(([name, body]) => [name, typeof body === 'string' ? strToU8(body) : body]);
  const doc = new HwpDocument(zipSync(Object.fromEntries(parts), { level: 1 }));
  settle(doc, stem, many);
  return doc;
}
