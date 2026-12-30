// EPUB 묶기 (EPUB 3 + 옛 기기가 읽는 EPUB 2 차례). 화면 없이 검사할 수 있는 것만
import { esc } from '../../pdf/js/office.js';
import { linkUp } from './plan.js';

const PART = 180000; // 한 파일의 글자 수. 옛 전자책 기기는 큰 파일에서 느려지거나 멈춤
export const LOOK = { indent: true, gap: false, both: true };
/** 책의 모양. 글꼴과 크기는 읽는 기기에서 고르게 두고, 문단 모양만 정함 */
export const cssOf = ({ indent, gap, both } = LOOK) => `body{margin:0 4%;line-height:1.75;word-break:normal;overflow-wrap:break-word}
p{margin:${gap ? '0 0 0.9em' : '0'};text-indent:${indent ? '1em' : '0'};text-align:${both ? 'justify' : 'left'}}
h1,h2,h3{margin:2.2em 0 1.6em;font-size:1.35em;line-height:1.4;text-align:left;text-indent:0;word-break:keep-all;page-break-after:avoid;break-after:avoid}
h1{margin-top:4em;font-size:1.6em}
h4,h5,h6{margin:1.6em 0 0.6em;font-size:1.1em;line-height:1.4}
.gap{margin-top:1.75em}
.star{margin:1.6em 0;text-align:center;text-indent:0}
.pic{margin:1em 0;text-align:center;text-indent:0}
img{max-width:100%;max-height:95vh}
table{margin:1em 0;border-collapse:collapse;width:100%}
td,th{border:1px solid #999;padding:0.3em 0.5em;vertical-align:top;text-align:left}
td p,th p,li p{text-indent:0;margin:0}
blockquote{margin:1em 1.5em}
ul,ol{margin:1em 0;padding-left:1.6em}
.colophon{margin-top:45%}
.colophon p{text-indent:0;margin:0 0 0.4em;text-align:left}
.colophon .name{font-size:1.2em;font-weight:bold;margin-bottom:1.2em}`;

const page = (title, body, lang, extra = '') => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">
<head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/>${extra}</head>
<body>
${body}
</body>
</html>`;

/** 판권에 적는 줄 */
export const colophonRows = ({ author, publisher, day, date, price, isbn }) => [author && `지은이 ${author}`, publisher && `펴낸곳 ${publisher}`, `펴낸날 ${day || `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`}`, price && `정가 ${price}`, isbn && `ISBN ${isbn}`].filter(Boolean);

/** 큰 장은 여러 파일로 */
function slices(html) {
  const out = [[]];
  let size = 0;
  for (const block of html) {
    if (size && size + block.length > PART) { out.push([]); size = 0; }
    out.at(-1).push(block);
    size += block.length;
  }
  return out;
}
/** 차례를 깊이대로 겹친 나무로 */
export function tree(items) {
  const top = [];
  const path = [];
  for (const item of items) {
    const node = { ...item, kids: [] };
    while (path.length && path.at(-1).level >= node.level) path.pop();
    (path.at(-1)?.kids ?? top).push(node);
    path.push(node);
  }
  return top;
}
const depthOf = (nodes) => (nodes.length ? 1 + Math.max(...nodes.map(({ kids }) => depthOf(kids))) : 0);
const TYPES = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };

/**
 * book: { title, author, publisher, price, day(펴낸날), isbn, lang, id, date(Date), look, colophon,
 *   cover: { ext, bytes } | null, chapters: [{ title, level, html: [블록, …] }], images: Map(이름 → 점) }
 * → [[경로, 글 또는 점], …]. 첫 파일(mimetype)은 줄이지 않고 담아야 함
 */
export function bookFiles({ title, author = '', publisher = '', isbn = '', price = '', day = '', lang = 'ko', id, date, look, colophon, cover, chapters, images = new Map() }) {
  const files = [];
  const spine = []; // { id, href, linear }
  const items = []; // manifest
  const put = (href, body, type, { name = `f${items.length + 1}`, props = '', read = false } = {}) => {
    files.push([`OEBPS/${href}`, body]);
    items.push({ name, href, type, props });
    if (read) spine.push(name);
  };
  const XHTML = 'application/xhtml+xml';
  put('style.css', cssOf(look), 'text/css', { name: 'css' });
  if (cover) {
    put(`cover.${cover.ext}`, cover.bytes, TYPES[cover.ext], { name: 'cover-image', props: 'cover-image' });
    put('cover.xhtml', page(title, `<section epub:type="cover" style="text-align:center"><img src="cover.${cover.ext}" alt="${esc(title)} 표지"/></section>`, lang), XHTML, { name: 'cover', read: true });
  }
  const toc = [];
  const pages = chapters.flatMap(({ title: name, level, html }, i) => slices(html).map((blocks, k) => ({ name, level, k, html: blocks, href: `c${String(i + 1).padStart(4, '0')}${k ? `-${k + 1}` : ''}.xhtml` })));
  for (const { name, level, k, html: blocks, href } of linkUp(pages, (i) => pages[i].href)) {
    if (!k && name) toc.push({ title: name, level, href });
    const head = !k && name ? `<h${Math.min(3, level)}>${esc(name)}</h${Math.min(3, level)}>\n` : '';
    put(href, page(name || title, `<section epub:type="${name ? 'chapter' : 'bodymatter'}">\n${head}${blocks.join('\n') || (head ? '' : '<p></p>')}\n</section>`, lang), XHTML, { read: true });
  }
  if (!toc.length) toc.push({ title, level: 1, href: `${items.find(({ href }) => /^c\d/.test(href))?.href ?? 'cover.xhtml'}` });
  if (colophon) {
    const rows = colophonRows({ author, publisher, day, date, price, isbn });
    put('colophon.xhtml', page('판권', `<section epub:type="colophon" class="colophon">\n<p class="name">${esc(title)}</p>\n${rows.map((row) => `<p>${esc(row)}</p>`).join('\n')}\n</section>`, lang), XHTML, { name: 'colophon', read: true });
    toc.push({ title: '판권', level: 1, href: 'colophon.xhtml' });
  }
  for (const [name, bytes] of images) put(`images/${name}`, bytes, TYPES[name.split('.').pop()] ?? 'image/png');

  const nodes = tree(toc);
  const nav = (list) => `<ol>\n${list.map(({ title: t, href, kids }) => `<li><a href="${href}">${esc(t)}</a>${kids.length ? `\n${nav(kids)}` : ''}</li>`).join('\n')}\n</ol>`;
  const first = pages[0]?.href ?? toc[0].href; // 제목 없는 앞 글도 건너뛰지 않게
  put('nav.xhtml', page('차례', `<nav epub:type="toc" id="toc"><h1>차례</h1>\n${nav(nodes)}\n</nav>\n<nav epub:type="landmarks" hidden="hidden"><ol>${cover ? '<li><a epub:type="cover" href="cover.xhtml">표지</a></li>' : ''}<li><a epub:type="bodymatter" href="${first}">본문</a></li></ol></nav>`, lang), XHTML, { name: 'nav', props: 'nav' });
  const uid = isbn ? `urn:isbn:${isbn.replace(/\D/g, '').slice(0, 13)}` : `urn:uuid:${id}`;
  let order = 0;
  const points = (list) => list.map(({ title: t, href, kids }) => { order += 1; return `<navPoint id="n${order}" playOrder="${order}"><navLabel><text>${esc(t)}</text></navLabel><content src="${href}"/>${points(kids)}</navPoint>`; }).join('\n');
  put('toc.ncx', `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${lang}">
<head><meta name="dtb:uid" content="${esc(uid)}"/><meta name="dtb:depth" content="${depthOf(nodes)}"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${esc(title)}</text></docTitle>
<navMap>
${points(nodes)}
</navMap>
</ncx>`, 'application/x-dtbncx+xml', { name: 'ncx' });
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${esc(uid)}</dc:identifier>
<dc:title>${esc(title)}</dc:title>
<dc:language>${lang}</dc:language>
${author ? `<dc:creator id="writer">${esc(author)}</dc:creator>\n<meta refines="#writer" property="role" scheme="marc:relators">aut</meta>\n` : ''}${publisher ? `<dc:publisher>${esc(publisher)}</dc:publisher>\n` : ''}<dc:date>${date.toISOString().slice(0, 10)}</dc:date>
<meta property="dcterms:modified">${date.toISOString().slice(0, 19)}Z</meta>
${cover ? '<meta name="cover" content="cover-image"/>\n' : ''}</metadata>
<manifest>
${items.map(({ name, href, type, props }) => `<item id="${name}" href="${href}" media-type="${type}"${props ? ` properties="${props}"` : ''}/>`).join('\n')}
</manifest>
<spine toc="ncx">
${spine.map((name) => `<itemref idref="${name}"/>`).join('\n')}
</spine>
<guide>${cover ? '<reference type="cover" title="표지" href="cover.xhtml"/>' : ''}<reference type="toc" title="차례" href="nav.xhtml"/><reference type="text" title="본문" href="${first}"/></guide>
</package>`;
  return [
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['OEBPS/content.opf', opf],
    ...files,
  ];
}
