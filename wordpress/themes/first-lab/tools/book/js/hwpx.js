// 한글 문서(HWPX 로 옮긴 것)에서 글·표·그림을 차례대로 꺼냄
import { esc } from '../../pdf/js/office.js';
import { para, picture } from './blocks.js';
import { bigLines } from './read.js';

const xml = (bytes) => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
const kids = (node, name) => [...node.children].filter((x) => x.localName === name);
const all = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];

export function fromHwpx(files, shelf) {
  const at = (test) => Object.keys(files).filter((path) => test.test(path)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const head = xml(files[at(/header\.xml$/)[0]]);
  const looks = new Map(all(head, 'charPr').map((c) => [c.getAttribute('id'), { size: Number(c.getAttribute('height')) / 100, b: kids(c, 'bold').length > 0, i: kids(c, 'italic').length > 0, sup: kids(c, 'supscript').length > 0, sub: kids(c, 'subscript').length > 0 }]));
  const outline = new Map(all(head, 'paraPr').flatMap((p) => { const h = kids(p, 'heading')[0]; return h?.getAttribute('type') === 'OUTLINE' ? [[p.getAttribute('id'), Number(h.getAttribute('level')) + 1]] : []; }));
  const named = new Map(all(head, 'style').map((s) => [s.getAttribute('id'), s.getAttribute('name')?.match(/^개요\s*(\d)/)?.[1]]));
  const parts = at(/content\.hpf$/)[0];
  const paths = new Map(parts ? all(xml(files[parts]), 'item').map((x) => [x.getAttribute('id'), x.getAttribute('href')]) : []);
  const shown = new Map(); // 그림 번호 → 이름
  const imageOf = (id) => {
    if (!shown.has(id)) { const href = paths.get(id); const path = Object.keys(files).find((p) => href && p.endsWith(href)) ?? at(new RegExp(`BinData/${id}\\.`, 'i'))[0]; shown.set(id, path ? shelf.add(files[path]) : null); }
    return shown.get(id);
  };
  const lines = []; // 글씨 크기로 제목을 볼 때 씀

  /** 문단 하나 → [토막, …]. 표와 그림은 글 뒤에 따로 */
  function read(p, inTable = false) {
    let [text, html, size] = ['', '', 0];
    const after = [];
    for (const run of kids(p, 'run')) {
      const look = looks.get(run.getAttribute('charPrIDRef')) ?? {};
      let part = '';
      for (const node of run.children) {
        if (node.localName === 't') for (const x of node.childNodes) part += x.nodeType === 3 ? x.data : { lineBreak: '\n', tab: ' ', nbSpace: ' ', fwSpace: ' ', hyphen: '-' }[x.localName] ?? '';
        else if (node.localName === 'tbl') after.push(...table(node));
        else if (node.localName === 'pic') { const id = all(node, 'img')[0]?.getAttribute('binaryItemIDRef'); const name = id && imageOf(id); if (name) after.push(picture(name)); }
        else if (node.localName !== 'ctrl' && node.localName !== 'secPr') for (const inner of all(node, 'p')) { if (inner.closest('*|tbl') && !node.contains(inner.closest('*|tbl'))) continue; after.push(...read(inner, inTable)); } // 글상자
      }
      if (!part) continue;
      text += part;
      if (part.trim()) size = Math.max(size, look.size || 0);
      let piece = esc(part).replace(/\n/g, '<br/>');
      for (const tag of ['b', 'i', 'sup', 'sub']) if (look[tag] && part.trim()) piece = `<${tag}>${piece}</${tag}>`;
      html += piece;
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) return after.length ? after : [{ text: '', empty: true }];
    if (!inTable) lines.push({ text, size });
    const level = !inTable && text.length <= 60 ? outline.get(p.getAttribute('paraPrIDRef')) ?? Number(named.get(p.getAttribute('styleIDRef'))) : 0;
    return [para(text, { html: html.trim(), ...(level ? { level: Math.min(6, level) } : {}) }), ...after];
  }
  function table(node) {
    const rows = kids(node, 'tr').map((tr) => kids(tr, 'tc').map((tc) => {
      const span = kids(tc, 'cellSpan')[0];
      const [cols, high] = ['colSpan', 'rowSpan'].map((name) => Number(span?.getAttribute(name)) || 1);
      const inside = kids(tc, 'subList').flatMap((list) => kids(list, 'p')).flatMap((p) => read(p, true)).filter(({ empty }) => !empty);
      return { inside, html: `<td${cols > 1 ? ` colspan="${cols}"` : ''}${high > 1 ? ` rowspan="${high}"` : ''}>${inside.map((x) => x.html).join('')}</td>` };
    })).filter((row) => row.length);
    const cells = rows.flat();
    if (cells.length === 1) return cells[0].inside; // 테두리로만 쓴 한 칸짜리 표
    if (!cells.some(({ inside }) => inside.length)) return [];
    return [{ text: cells.flatMap(({ inside }) => inside.map(({ text }) => text)).join(' '), gap: 0, lump: true, html: `<table>${rows.map((row) => `<tr>${row.map(({ html }) => html).join('')}</tr>`).join('')}</table>` }];
  }

  const blocks = [];
  let gap = 0;
  for (const path of at(/section\d+\.xml$/)) for (const p of kids(xml(files[path]).documentElement, 'p')) for (const block of read(p)) {
    if (block.empty) { gap += 1; continue; }
    blocks.push({ ...block, gap, html: gap > 1 ? block.html.replace(/^<p>/, '<p class="gap">') : block.html });
    gap = 0;
  }
  const large = new Map(bigLines(lines));
  for (const block of blocks) if (!block.level && !block.lump && large.has(block.text)) block.big = large.get(block.text);
  return { blocks };
}
