// 파일 → 글. 워드(docx)는 제목 모양을 '## ' 로, 표는 탭으로
import { zipLib } from '../../pdf/js/libs.js';
import { readPlain } from '../../pdf/js/plain.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids = (el, name) => [...el.getElementsByTagNameNS(W, name)];
const textOf = (p) => [...p.getElementsByTagNameNS(W, '*')].map((el) => (el.localName === 't' ? el.textContent : el.localName === 'tab' && el.parentNode.localName === 'r' ? ' ' : el.localName === 'br' ? '\n' : '')).join('').trim();

function wordText(doc, headings) {
  const out = [];
  const body = kids(doc, 'body')[0];
  let titled = false;
  for (const el of body?.children ?? []) {
    if (el.localName === 'tbl') { out.push(...kids(el, 'tr').map((tr) => [...tr.children].filter((c) => c.localName === 'tc').map((c) => kids(c, 'p').map(textOf).join(' ').trim()).join('\t'))); continue; }
    if (el.localName !== 'p') continue;
    const text = textOf(el);
    if (!text) { out.push(''); continue; }
    const style = kids(el, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? '';
    const level = headings.get(style);
    const list = kids(el, 'numPr')[0];
    if (level !== undefined) { out.push('', `${level === 0 && !titled ? '#' : level < 3 ? '##' : '###'} ${text}`); titled ||= level === 0; } else if (list) out.push(`${'  '.repeat(Math.min(1, Number(kids(list, 'ilvl')[0]?.getAttributeNS(W, 'val') ?? 0)))}- ${text}`); else out.push(text);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function word(file) {
  const { unzipSync, strFromU8 } = await zipLib();
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /^word\/(document|styles)\.xml$/.test(f.name) });
  const xml = (name) => (parts[name] ? new DOMParser().parseFromString(strFromU8(parts[name]), 'application/xml') : null);
  const doc = xml('word/document.xml');
  if (!doc) return null;
  const headings = new Map();
  for (const s of xml('word/styles.xml')?.getElementsByTagNameNS(W, 'style') ?? []) {
    const name = kids(s, 'name')[0]?.getAttributeNS(W, 'val') ?? '';
    const level = /^title$/i.test(name) ? 0 : Number(name.match(/^heading (\d)$/i)?.[1] ?? NaN);
    if (!Number.isNaN(level)) headings.set(s.getAttributeNS(W, 'styleId'), level);
  }
  return wordText(doc, headings);
}
/** → 글, 또는 null (읽을 수 없는 파일) */
export async function readFile(file) {
  if (/\.docx$/i.test(file.name)) { try { return await word(file); } catch { return null; } }
  if (/\.(hwpx?|doc|pdf|pptx?|xlsx?|key|pages)$/i.test(file.name)) return null;
  return readPlain(file);
}
