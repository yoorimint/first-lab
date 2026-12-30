// 파일 → 글. 워드(docx)는 제목 모양을 '## ' 로, 표는 탭으로
import { zipLib } from '../../pdf/js/libs.js';
import { readPlain } from '../../pdf/js/plain.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids = (el, name) => [...el.getElementsByTagNameNS(W, name)];
const textOf = (p) => [...p.getElementsByTagNameNS(W, '*')].map((el) => (el.localName === 't' ? el.textContent : el.localName === 'tab' && el.parentNode.localName === 'r' ? ' ' : el.localName === 'br' ? '\n' : '')).join('').trim();

/** 번호 목록인지: numbering.xml 에서 (글머리표면 false) */
function numbered(xml) {
  const kinds = new Map([...(xml?.getElementsByTagNameNS(W, 'abstractNum') ?? [])].map((a) => [a.getAttributeNS(W, 'abstractNumId'), kids(a, 'lvl').map((l) => kids(l, 'numFmt')[0]?.getAttributeNS(W, 'val') ?? 'bullet')]));
  const lists = new Map([...(xml?.getElementsByTagNameNS(W, 'num') ?? [])].map((n) => [n.getAttributeNS(W, 'numId'), kinds.get(kids(n, 'abstractNumId')[0]?.getAttributeNS(W, 'val')) ?? []]));
  return (id, level) => !['bullet', 'none', undefined].includes(lists.get(id)?.[level]);
}
function wordText(doc, headings, styled, isNumbered) {
  const out = [];
  const counts = new Map();
  const body = kids(doc, 'body')[0];
  let titled = false;
  for (const el of body?.children ?? []) {
    if (el.localName === 'tbl') { out.push(...kids(el, 'tr').map((tr) => [...tr.children].filter((c) => c.localName === 'tc').map((c) => kids(c, 'p').map(textOf).join(' ').trim()).join('\t'))); continue; }
    if (el.localName !== 'p') continue;
    const text = textOf(el);
    if (!text) { out.push(''); continue; }
    const style = kids(el, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? '';
    const level = headings.get(style);
    const list = kids(el, 'numPr')[0] ?? styled.get(style);
    const [deep, id] = ['ilvl', 'numId'].map((n) => (list && kids(list, n)[0]?.getAttributeNS(W, 'val')) ?? '0');
    const level2 = Math.min(1, Number(deep));
    const mark = () => { if (level2 || !isNumbered(id, Number(deep))) return '-'; counts.set(id, (counts.get(id) ?? 0) + 1); return `${counts.get(id)}.`; };
    if (level !== undefined) { out.push('', `${level === 0 && !titled ? '#' : level < 3 ? '##' : '###'} ${text}`); titled ||= level === 0; } else if (list && id !== '0') out.push(`${'  '.repeat(level2)}${mark()} ${text}`); else out.push(text);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function word(file) {
  const { unzipSync, strFromU8 } = await zipLib();
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /^word\/(document|styles|numbering)\.xml$/.test(f.name) });
  const xml = (name) => (parts[name] ? new DOMParser().parseFromString(strFromU8(parts[name]), 'application/xml') : null);
  const doc = xml('word/document.xml');
  if (!doc) return null;
  const headings = new Map();
  const styled = new Map(); // 모양에 딸린 목록 ('목록 번호' 같은 것)
  for (const s of xml('word/styles.xml')?.getElementsByTagNameNS(W, 'style') ?? []) {
    const name = kids(s, 'name')[0]?.getAttributeNS(W, 'val') ?? '';
    const level = /^title$/i.test(name) ? 0 : Number(name.match(/^heading (\d)$/i)?.[1] ?? NaN);
    const list = kids(s, 'numPr')[0];
    if (list && Number.isNaN(level)) styled.set(s.getAttributeNS(W, 'styleId'), list);
    if (!Number.isNaN(level)) headings.set(s.getAttributeNS(W, 'styleId'), level);
  }
  return wordText(doc, headings, styled, numbered(xml('word/numbering.xml')));
}
/** → 글, 또는 null (읽을 수 없는 파일) */
export async function readFile(file) {
  if (/\.docx$/i.test(file.name)) { try { return await word(file); } catch { return null; } }
  if (/\.(hwpx?|doc|pdf|pptx?|xlsx?|key|pages)$/i.test(file.name)) return null;
  return readPlain(file);
}
