// EPUB 을 풀어 다시 고칠 수 있는 토막으로
import { zipLib } from '../../pdf/js/libs.js';
import { toBlocks } from './blocks.js';

const parse = (text, type = 'application/xml') => new DOMParser().parseFromString(text, type);
const all = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];
const joinPath = (base, href) => { const out = []; for (const part of `${base}/${href}`.split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); } return out.join('/'); };
const FONT = /font|obfuscation/i;

export async function fromEpub(bytes, shelf, mark) {
  const { unzipSync } = await zipLib();
  let files;
  try { files = unzipSync(bytes); } catch { throw new Error('EPUB 파일이 깨졌어요. 다시 받아서 넣어 주세요'); }
  const text = (path) => new TextDecoder().decode(files[path] ?? new Uint8Array());
  const locks = files['META-INF/encryption.xml'] ? all(parse(text('META-INF/encryption.xml')), 'EncryptionMethod').filter((x) => !FONT.test(x.getAttribute('Algorithm') ?? '')) : [];
  if (locks.length || files['META-INF/rights.xml']) throw new Error('서점에서 산 책이라 잠겨 있어요(DRM). 잠긴 책은 열 수 없어요');
  const opfPath = all(parse(text('META-INF/container.xml')), 'rootfile')[0]?.getAttribute('full-path') ?? Object.keys(files).find((path) => path.endsWith('.opf'));
  if (!files[opfPath]) throw new Error('EPUB 파일이 깨졌어요. 다시 받아서 넣어 주세요');
  const opf = parse(text(opfPath));
  const base = opfPath.split('/').slice(0, -1).join('/');
  const find = (path) => (files[path] ? path : (() => { try { return decodeURIComponent(path); } catch { return path; } })());
  const items = new Map(all(opf, 'item').map((item) => [item.getAttribute('id'), { path: find(joinPath(base, item.getAttribute('href') ?? '')), type: item.getAttribute('media-type') ?? '', props: item.getAttribute('properties') ?? '' }]));
  const spine = all(opf, 'itemref').map((ref) => items.get(ref.getAttribute('idref'))).filter((item) => item && files[item.path]);
  const meta = (name) => all(opf, name)[0]?.textContent.trim() ?? '';

  /* 차례: 자리 → 제목과 깊이 */
  const toc = new Map();
  const put = (from, href, title, level) => { const [path, hash = ''] = (href ?? '').split('#'); const key = `${find(joinPath(from.split('/').slice(0, -1).join('/'), path))}#${hash}`; if (title && !toc.has(key)) toc.set(key, { title, level }); };
  const nav = [...items.values()].find(({ props }) => /\bnav\b/.test(props));
  const ncx = [...items.values()].find(({ type }) => /ncx/.test(type));
  if (nav && files[nav.path]) {
    const page = parse(text(nav.path), 'text/html');
    const list = [...page.querySelectorAll('nav')].find((x) => /toc/.test(x.getAttribute('epub:type') ?? x.id)) ?? page.querySelector('nav');
    for (const a of list?.querySelectorAll('a[href]') ?? []) { let level = 0; for (let up = a.parentElement; up && up !== list; up = up.parentElement) if (up.localName === 'ol') level += 1; put(nav.path, a.getAttribute('href'), a.textContent.replace(/\s+/g, ' ').trim(), level); }
  }
  if (!toc.size && ncx && files[ncx.path]) for (const point of all(parse(text(ncx.path)), 'navPoint')) { let level = 0; for (let up = point; up?.localName === 'navPoint'; up = up.parentElement) level += 1; put(ncx.path, all(point, 'content')[0]?.getAttribute('src'), all(point, 'text')[0]?.textContent.replace(/\s+/g, ' ').trim(), level); }

  const coverId = all(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
  const coverItem = [...items.values()].find(({ props }) => /cover-image/.test(props)) ?? items.get(coverId);
  const cover = coverItem && /^image\/(jpeg|png|gif|webp)/.test(coverItem.type) ? files[coverItem.path] ?? null : null;

  const isbn = all(opf, 'identifier').map((one) => one.textContent.replace(/[^\d]/g, '').slice(0, 13)).find((n) => /^97[89]\d{10}$/.test(n)) ?? '';
  const info = { publisher: meta('publisher'), isbn };
  let colophon = false;
  const names = new Map(); // 그림 자리 → 이름
  const blocks = [];
  for (const { path, props } of spine) {
    if (/\bnav\b/.test(props)) continue;
    let page = parse(text(path), 'application/xhtml+xml');
    if (page.querySelector('parsererror')) page = parse(text(path), 'text/html');
    const body = page.body ?? page.querySelector('body');
    if (!body) continue;
    const own = body.querySelector('section.colophon'); // 여기서 만든 판권 쪽: 칸으로 되돌려, 제목을 바꾸면 판권도 바뀌게
    if (own) { colophon = true; for (const [key, start] of [['publisher', '펴낸곳 '], ['day', '펴낸날 '], ['price', '정가 '], ['isbn', 'ISBN ']]) { const row = [...own.querySelectorAll('p')].find((p) => p.textContent.startsWith(start)); if (row) info[key] = row.textContent.slice(start.length).trim(); } continue; }
    const from = path.split('/').slice(0, -1).join('/');
    const imageAt = (src) => find(joinPath(from, src.split(/[?#]/)[0]));
    const pics = [...body.querySelectorAll('img,image')];
    if (cover && pics.length === 1 && !body.textContent.trim() && files[imageAt(pics[0].getAttribute('src') ?? pics[0].getAttribute('href') ?? pics[0].getAttribute('xlink:href') ?? '')] === cover) continue; // 표지 쪽
    const starts = [];
    if (toc.has(`${path}#`)) starts.push([0, toc.get(`${path}#`)]);
    const part = toBlocks(body, { mark, image: (src) => { const at = imageAt(src); if (!names.has(at)) names.set(at, files[at] ? shelf.add(files[at]) : null); return names.get(at); }, onId: (id, at) => { const head = toc.get(`${path}#${id}`); if (head) starts.push([at, head]); } });
    for (const [at, head] of starts.sort((a, b) => b[0] - a[0])) {
      const near = part[at];
      const bare = (s) => s.replace(/\s/g, '');
      if (near && !near.head && (bare(near.text) === bare(head.title) || (near.level && bare(head.title).includes(bare(near.text))))) Object.assign(near, { text: head.title, level: head.level, head: true });
      else part.splice(at, 0, { text: head.title, gap: 0, html: '', level: head.level, head: true });
    }
    blocks.push(...part);
  }
  if (toc.size) for (const block of blocks) { if (!block.head) { if (block.level) block.html = `<h4>${block.html.replace(/^<p[^>]*>|<\/p>$/g, '')}</h4>`; delete block.level; } } // 차례에 없는 작은 제목은 본문의 소제목으로
  return { blocks, cover, info: { ...info, colophon }, ...(meta('title') ? { title: meta('title') } : {}), ...(meta('creator') ? { author: meta('creator') } : {}) };
}
