// PDF 를 열어 문단을 꺼내고, 옮긴 글을 원래 자리에 앉혀 다시 저장
import { readable } from '../../pdf/js/extract.js';
import { pdfJs, pdfLib, zipLib } from '../../pdf/js/libs.js';
import { docx } from '../../pdf/js/office.js';
import { NeedPassword, openPdf, renderPage, tick } from '../../pdf/js/view.js';
import { chain, glue, inOrder, isFormula, roomOf, seat, toBlocks, toStrips } from './blocks.js';
import { openFont, plantFont } from './font.js';
import { apply, erase, findShows, findText, inverse } from './ink.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const BOLD = /bold|black|heavy|demi/i;
const FONT = 'FLKorean';
let face = null;
const korean = async () => (face ??= openFont((await zipLib()).gunzipSync(new Uint8Array(await (await fetch(at('vendor/pretendard-1.3.9/regular.ttf.gz.bin'))).arrayBuffer()))));

async function open(bytes, name, askPassword) {
  for (let password; ;) {
    try { return await openPdf(bytes, name, password); } catch (e) {
      if (!(e instanceof NeedPassword)) throw e;
      password = await askPassword(name, e.message);
      if (password === null) throw new Error('암호를 알아야 열 수 있는 파일이에요');
    }
  }
}

/** 쪽 하나의 글자 조각과 그것을 그린 명령 */
async function readPage(source, i, OPS) {
  const page = await source.view.getPage(i + 1);
  const view = page.getViewport({ scale: 1 });
  const [content, list] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
  const shows = findShows(list, OPS, view.transform);
  const names = new Map();
  const fontOf = (id) => { if (!names.has(id)) { try { names.set(id, page.commonObjs.get(id)?.name ?? ''); } catch { names.set(id, ''); } } return names.get(id); };
  for (const show of shows) show.bold = BOLD.test(fontOf(show.font));
  const runs = [];
  for (const { str, transform: [a, b, c, d, e, f], width, fontName } of content.items) {
    if (!str?.trim()) continue;
    const [x, y] = apply(view.transform, e, f);
    const [dx, dy] = [view.transform[0] * a + view.transform[2] * b, view.transform[1] * a + view.transform[3] * b];
    if (dx <= 0 || Math.abs(dy) > dx * 0.03) continue; // 기울거나 세로로 선 글은 그대로 둠
    const zoom = Math.hypot(view.transform[0], view.transform[1]);
    const drawn = shows.find((s) => Math.abs(s.from[1] - y) < 1 && x >= s.from[0] - 1 && x <= Math.max(s.to[0], s.from[0]) + 1);
    runs.push({ x, y, w: width * zoom, size: Math.hypot(c, d) * zoom || dx, text: str, bold: drawn?.bold ?? BOLD.test(fontOf(fontName)), color: drawn?.hidden ? '#000000' : drawn?.color });
  }
  return { width: view.width, height: view.height, view: view.transform, shows, blocks: inOrder(toBlocks(toStrips(runs), view), view.width) };
}

/** → { units, count, scanned, save(put, { as }) }. 사진으로 된 PDF 는 글자 인식부터 (영어만) */
export async function openPaper(bytes, { name, lang, askPassword, progress }) {
  let source = await open(bytes, name, askPassword);
  const { OPS } = await pdfJs();
  const pages = [];
  const readAll = async () => { pages.length = 0; for (let i = 0; i < source.count; i++) { pages.push(await readPage(source, i, OPS)); progress((i + 1) / source.count, 'PDF 를 읽고 있어요'); if (i % 5 === 4) await tick(); } };
  await readAll();
  const scanned = pages.every((p) => !p.blocks.length);
  if (scanned) {
    const read = await readable(source, (ratio) => progress(ratio, '사진 속 글자를 읽고 있어요'));
    if (read) { source = { ...await openPdf(read, name) }; await readAll(); }
  }
  if (pages.every((p) => !p.blocks.length)) throw new Error('이 PDF에서 읽을 수 있는 글자를 찾지 못했어요');
  const units = chain(pages.map((p) => p.blocks)).map((boxes) => {
    const text = boxes.map((b) => b.text).reduce(glue);
    return { text, send: text, html: false, boxes, formula: isFormula(text), place: `${boxes[0].page + 1}쪽`, put(said) { this.said = said; } };
  });
  const usable = units.filter((u) => !u.formula);
  return {
    units: usable, count: source.count, scanned, lang,
    async save(put, { as = 'pdf', progress: tell = () => {} } = {}) {
      units.forEach((u) => { u.said = null; });
      put();
      if (as === 'word') return toWord(units, pages);
      return new Blob([await redraw(source, pages, usable.filter((u) => u.said), tell)], { type: 'application/pdf' });
    },
  };
}

const lineBoxes = (block) => block.lines.map((l) => ({ x0: l.x - 1.5, x1: l.x + l.w + 1.5, y0: l.y - l.size * 0.55, y1: l.y + l.size * 0.35 }));
const inside = ([x, y], boxes) => boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);

async function redraw(source, pages, units, tell) {
  const lib = await pdfLib();
  const doc = await lib.PDFDocument.load(source.bytes, { updateMetadata: false, ignoreEncryption: true });
  const font = await korean();
  const planted = plantFont(doc, font, lib);
  const missing = (text) => [...text].map((c) => (c === ' ' || font.glyphOf(c) ? c : STAND_IN[c] ?? '')).join('');
  const seats = pages.map(() => []);
  for (const unit of units) {
    const room = unit.boxes.map((b) => roomOf(b, pages[b.page].blocks, pages[b.page]));
    const { size, lines } = seat(missing(unit.said), unit.boxes, room, font.widthOf);
    for (const line of lines) seats[line.page].push({ ...line, size, unit });
  }
  for (const [i, page] of pages.entries()) {
    const boxes = units.flatMap((u) => u.boxes.filter((b) => b.page === i));
    if (!boxes.length) continue;
    const covers = clearText(doc.getPage(i), page, boxes, lib);
    const patches = covers.length ? await colorsUnder(source, i, covers) : [];
    write(doc.getPage(i), page, seats[i], patches, planted, font, lib);
    tell((i + 1) / pages.length);
    if (i % 5 === 4) await tick();
  }
  planted.done();
  return doc.save();
}
/** 글꼴에 없는 글자 대신 */
const STAND_IN = { '☑': '■', '☐': '□', '\u00a0': ' ', '\u2011': '-', '\u200b': '' };

/** 옮긴 글의 원래 글자를 쪽에서 지움 → 지우지 못해 덮어야 하는 상자들 */
function clearText(page, { shows }, boxes, lib) {
  const areas = boxes.map((block) => ({ block, lines: lineBoxes(block), cover: false, ink: 0 }));
  const homeOf = (point) => areas.find((a) => inside(point, a.lines));
  const { bytes, found, depth } = contents(page, lib);
  const own = shows.filter((s) => !s.inForm);
  const matched = own.length === found.length;
  const backs = new Map();
  let index = -1;
  for (const show of shows) {
    if (!show.inForm) index += 1;
    const middle = [(show.from[0] + show.to[0]) / 2, show.from[1]];
    const [first, last] = [[show.from[0] + 0.5, show.from[1]], [show.to[0] - 0.5, show.to[1]]].map(homeOf);
    const home = homeOf(middle) ?? first ?? last;
    if (!home) continue;
    if (show.blank) continue;
    if (show.inForm || !matched || !first || !last) { home.cover = true; continue; }
    backs.set(index, show.back);
    if (show.hidden) home.cover = true; else home.ink += Math.abs(show.to[0] - show.from[0]);
  }
  for (const a of areas) if (a.ink < a.block.lines.reduce((n, l) => n + l.w, 0) * 0.4) a.cover = true;
  const { context } = page.doc;
  const wrapped = join([new TextEncoder().encode('q\n'), erase(bytes, found, backs), new TextEncoder().encode(`\n${'Q\n'.repeat(Math.max(0, depth) + 1)}`)]);
  page.node.set(lib.PDFName.of('Contents'), context.obj([context.register(context.flateStream(wrapped))]));
  return areas.filter((a) => a.cover).map((a) => a.block);
}
const join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); parts.reduce((n, p) => { out.set(p, n); return n + p.length; }, 0); return out; };

function contents(page, lib) {
  const raw = page.node.Contents();
  const streams = !raw ? [] : raw instanceof lib.PDFArray ? raw.asArray().map((ref) => page.doc.context.lookup(ref)) : [raw];
  const bytes = join(streams.filter(Boolean).flatMap((s) => [s instanceof lib.PDFRawStream ? lib.decodePDFRawStream(s).decode() : s.getUnencodedContents(), new Uint8Array([10])]));
  return { bytes, ...findText(bytes) };
}

/** 덮을 상자의 바탕색과, 그 위에서 보일 글자색 */
async function colorsUnder(source, i, boxes) {
  const canvas = await renderPage(source, { index: i, rotate: 0 }, { dpi: 108 });
  const zoom = canvas.viewport.scale;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  return boxes.flatMap((block) => {
    const [x, y, w, h] = [block.x - 3, block.y - 2, block.w + 6, block.h + 4].map((v) => Math.round(v * zoom));
    const { data } = paint.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h));
    const seen = new Map();
    for (let p = 0; p < data.length; p += 4) { const key = (data[p] >> 3 << 10) | (data[p + 1] >> 3 << 5) | (data[p + 2] >> 3); const one = seen.get(key) ?? seen.set(key, { n: 0, p }).get(key); one.n += 1; }
    const { p } = [...seen.values()].reduce((a, b) => (b.n > a.n ? b : a));
    const back = [data[p], data[p + 1], data[p + 2]];
    const dark = back[0] * 0.3 + back[1] * 0.59 + back[2] * 0.11 < 110;
    if (dark) block.color = '#ffffff';
    return lineBoxes(block).map((l) => ({ ...l, y0: l.y0 - block.size * 0.35, y1: l.y1, color: back.map((v) => v / 255) }));
  });
}

const n = (v) => (Math.abs(v) < 1e-5 ? '0' : v.toFixed(4).replace(/\.?0+$/, ''));
const rgb = (hex) => [1, 3, 5].map((k) => n(parseInt(hex.slice(k, k + 2), 16) / 255)).join(' ');
function write(page, { view }, lines, patches, planted, font, lib) {
  const out = ['q', `${inverse(view).map(n).join(' ')} cm`];
  for (const p of patches) out.push(`${p.color.map(n).join(' ')} rg ${n(p.x0)} ${n(p.y0)} ${n(p.x1 - p.x0)} ${n(p.y1 - p.y0)} re f`);
  const put = (text, x, y, size) => out.push(`1 0 0 -1 ${n(x)} ${n(y)} Tm ${planted.write(text)} Tj`);
  const widthOf = (text) => [...text].reduce((sum, c) => sum + font.widthOf(c), 0);
  for (const { text, x, y, w, size, box, last } of lines) {
    const color = /^#[\da-f]{6}$/i.test(box.color) ? rgb(box.color) : '0 0 0';
    out.push('BT', `/${FONT} ${n(size)} Tf ${color} rg`, box.bold ? `${color} RG ${n(size * 0.035)} w 2 Tr` : '0 Tr');
    put(text, x, y, size);
    if (box.tail !== null && last) { // 차례: 점선과 쪽 번호를 원래 오른쪽 끝에
      const tail = widthOf(box.tail) * size;
      const dots = Math.floor((box.x + box.w - tail - size * 0.6 - (x + w + size * 0.4)) / (font.widthOf('.') * size * 1.6));
      if (dots > 2) for (let k = 0; k < dots; k++) put('.', x + w + size * 0.4 + k * font.widthOf('.') * size * 1.6, y, size);
      put(box.tail, box.x + box.w - tail, y, size);
    }
    out.push('ET');
  }
  out.push('Q');
  const { context } = page.doc;
  const list = page.node.Contents();
  list.push(context.register(context.flateStream(out.join('\n'))));
  page.node.setFontDictionary(lib.PDFName.of(FONT), planted.font);
}

/** 워드로: 쪽마다 원문과 옮긴 글을 차례로 */
async function toWord(units, pages) {
  const list = pages.map(() => ({ paragraphs: [] }));
  for (const { boxes, text, said } of units) {
    const [{ page, size, tail }] = boxes;
    const line = (words, gap) => ({ cells: [{ text: tail ? `${words}  ${tail}` : words }], size: Math.min(size, 24), gap });
    list[page].paragraphs.push(line(text, size * 3), ...(said ? [line(said, 0)] : []));
  }
  return new Blob([await docx(list)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
