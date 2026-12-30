// 웹 글(HTML)을 전자책에 넣을 수 있는 토막으로. 워드와 EPUB 이 같이 씀
import { esc } from '../../pdf/js/office.js';

/** 토막: { text: 맨글, html: 전자책에 들어갈 글, gap: 앞의 빈 줄 수, level?, big?, pic? } */
export const para = (text, { gap = 0, html = esc(text), ...more } = {}) => ({ text, gap, html: `<p${gap > 1 ? ' class="gap"' : ''}>${html}</p>`, ...more });
export const picture = (name, alt = '') => ({ text: '', gap: 0, pic: name, html: `<p class="pic"><img src="images/${esc(name)}" alt="${esc(alt)}"/></p>` });
export const star = (text = '* * *') => ({ text, gap: 0, html: `<p class="star">${esc(text)}</p>` });

const SAME = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', DEL: 's', STRIKE: 's', SUB: 'sub', SUP: 'sup', RUBY: 'ruby', RT: 'rt', RP: 'rp', CODE: 'code', SMALL: 'small' };
const DROP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'IFRAME', 'OBJECT', 'NOSCRIPT', 'TEMPLATE', 'AUDIO', 'VIDEO']);
const LUMP = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'PRE', 'NAV', 'BODY', 'CENTER', 'SVG']);
const tagOf = (node) => (node.localName ?? node.nodeName).toUpperCase();
const lumpy = (node) => [...node.children].some((kid) => LUMP.has(tagOf(kid)) || lumpy(kid));
const clean = (text) => text.replace(/[\t\n\r ]+/g, ' ');

/**
 * root 안의 글을 토막 목록으로. how: { image(src) → 그림 이름 또는 null, mark: 다른 책과 겹치지 않게 id 앞에 붙일 말, onId(id, 토막 번호) }
 */
export function toBlocks(root, { image = () => null, mark = '', onId = () => {} } = {}) {
  const out = [];
  let ids = []; // 다음 토막에 붙일 자리 이름
  const idOf = (node) => { const id = node.getAttribute?.('id'); if (!id) return ''; onId(id, out.length); return ` id="${esc(mark + safeId(id))}"`; };
  const inline = (node) => {
    if (node.nodeType === 3) return esc(clean(node.data));
    if (node.nodeType !== 1 || DROP.has(tagOf(node))) return '';
    const tag = tagOf(node);
    if (tag === 'BR') return '<br/>';
    if (tag === 'IMG' || tag === 'IMAGE') { const name = image(node.getAttribute('src') ?? node.getAttribute('href') ?? node.getAttribute('xlink:href') ?? ''); return name ? `<img src="images/${esc(name)}" alt="${esc(node.getAttribute('alt') ?? '')}"/>` : ''; }
    const inner = [...node.childNodes].map(inline).join('');
    const id = idOf(node);
    if (tag === 'A') { const href = node.getAttribute('href') ?? ''; const to = /^(?:https?:|mailto:)/i.test(href) && URL.canParse(href) ? href : /#./.test(href) ? `#${mark}${safeId(href.split('#').pop())}` : ''; return inner && (to || id) ? `<a${id}${to ? ` href="${esc(to)}"` : ''}>${inner}</a>` : inner; }
    if (SAME[tag]) return inner ? `<${SAME[tag]}${id}>${inner}</${SAME[tag]}>` : '';
    return id ? `<span${id}>${inner}</span>` : inner;
  };
  const push = (html, node, more = {}) => {
    const text = clean(node.textContent).trim();
    const full = html.trim();
    if (!text && !/<img/.test(full)) return;
    const spots = ids.map((id) => `<span id="${id}"></span>`).join('');
    ids = [];
    const only = !text && full.match(/^<img src="images\/([^"]+)"[^>]*>$/);
    out.push({ text, gap: 0, html: `<p${only ? ' class="pic"' : ''}>${spots}${full}</p>`, ...(only ? { pic: only[1] } : {}), ...more });
  };
  /** 칸·목록 안쪽: 문단째 줄바꿈으로 */
  const cell = (node) => (lumpy(node) ? [...node.childNodes].map((kid) => (kid.nodeType === 1 && LUMP.has(tagOf(kid)) ? raw(kid) : inline(kid))).join('') : inline(node.cloneNode(true)));
  function raw(node) {
    const tag = tagOf(node);
    if (DROP.has(tag)) return '';
    const span = ['colspan', 'rowspan'].map((name) => (Number(node.getAttribute(name)) > 1 ? ` ${name}="${Number(node.getAttribute(name))}"` : '')).join('');
    if (tag === 'TABLE') { const rows = [...node.querySelectorAll('tr')].filter((row) => row.closest('table') === node).map((row) => `<tr>${[...row.children].filter((c) => /^T[DH]$/.test(tagOf(c))).map(raw).join('')}</tr>`).filter((row) => row !== '<tr></tr>'); return rows.length ? `<table>${rows.join('')}</table>` : ''; }
    if (tag === 'TD' || tag === 'TH') return `<${tag.toLowerCase()}${span}>${cell(node)}</${tag.toLowerCase()}>`;
    if (tag === 'UL' || tag === 'OL') { const items = [...node.children].filter((c) => tagOf(c) === 'LI').map(raw).join(''); return items ? `<${tag.toLowerCase()}>${items}</${tag.toLowerCase()}>` : ''; }
    if (tag === 'LI') return `<li${idOf(node)}>${cell(node)}</li>`;
    if (tag === 'HR') return '';
    if (lumpy(node)) return cell(node);
    const inner = inline(node).trim();
    return inner ? `<p>${inner}</p>` : '';
  }
  const walk = (node) => {
    const loose = [];
    const flush = () => { const html = loose.map(inline).join(''); const holder = { textContent: loose.map((x) => x.textContent).join('') }; loose.length = 0; push(html, holder); };
    for (const kid of node.childNodes) {
      if (kid.nodeType !== 1 || !(LUMP.has(tagOf(kid)) || lumpy(kid))) { loose.push(kid); continue; }
      flush();
      const tag = tagOf(kid);
      const id = kid.getAttribute('id');
      if (id && !['TABLE', 'UL', 'OL'].includes(tag)) { onId(id, out.length); ids.push(esc(mark + safeId(id))); }
      if (tag === 'HR') out.push(star());
      else if (/^H[1-6]$/.test(tag)) push(inline(stripId(kid)), kid, { level: Number(tag[1]) });
      else if (tag === 'TABLE' || tag === 'UL' || tag === 'OL') { const html = raw(kid); const text = clean(kid.textContent).trim(); if (html && (text || /<img/.test(html))) out.push({ text, gap: 0, html, lump: true }); } else if (tag === 'BLOCKQUOTE') { const inner = toBlocks(kid, { image, mark, onId: (x) => onId(x, out.length) }).map(({ html }) => html).join(''); if (inner) out.push({ text: clean(kid.textContent).trim(), gap: 0, html: `<blockquote>${inner}</blockquote>`, lump: true }); } else if (lumpy(kid) || tag === 'SVG') walk(kid);
      else push(inline(stripId(kid)), kid, kid.className === 'book-title' ? { name: true } : {});
    }
    flush();
  };
  walk(root);
  if (ids.length && out.length) { const last = out.at(-1); last.html = last.html.replace(/(<\/\w+>)$/, `${ids.map((id) => `<span id="${id}"></span>`).join('')}$1`); }
  return out;
}
const stripId = (node) => { const copy = node.cloneNode(true); copy.removeAttribute('id'); return copy; };
const safeId = (id) => `x${id.replace(/[^\w\-.가-힣]/g, '-')}`;
