// PDF 를 열어 문단을 꺼내고, 옮긴 글을 원래 자리에 앉혀 다시 저장
import { readable } from '../../pdf/js/extract.js';
import { pdfJs, pdfLib, zipLib } from '../../pdf/js/libs.js';
import { docx } from '../../pdf/js/office.js';
import { NeedPassword, openPdf, renderPage, tick } from '../../pdf/js/view.js';
import { chain, glue, inOrder, isFormula, referencesIn, roomOf, seat, toBlocks, TOKEN, tokenChar, tokenIndex, TOKENS, toStrips } from './blocks.js';
import { openFont, plantFont } from './font.js';
import { apply, erase, findShows, findText, inverse, join, redrawToken, rgbOf } from './ink.js';
import { plainOf } from './runs.js';

const at = (path) => new URL(`../${path}`, import.meta.url).href;
const BOLD = /bold|black|heavy|demi|-medi(?!um)|\+(?:cm|sf)bx/i;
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

/** 쪽의 그리기 명령과 글꼴 이름표 { 자리 이름: 글꼴 이름 } */
function inkOf(page, lib) {
  const raw = page.node.Contents();
  const streams = !raw ? [] : raw instanceof lib.PDFArray ? raw.asArray().map((ref) => page.doc.context.lookup(ref)) : [raw];
  const bytes = join(streams.filter(Boolean).flatMap((s) => [s instanceof lib.PDFRawStream ? lib.decodePDFRawStream(s).decode() : s.getUnencodedContents(), new Uint8Array([10])]));
  const fonts = page.node.Resources()?.lookupMaybe(lib.PDFName.of('Font'), lib.PDFDict);
  const nameOf = (slot) => { try { return fonts.lookup(lib.PDFName.of(slot), lib.PDFDict).lookup(lib.PDFName.of('BaseFont')).decodeText(); } catch { return ''; } };
  return { bytes, nameOf, ...findText(bytes) };
}

/** 글이 바로 서려면 쪽을 얼마나 돌려 봐야 하는지. 눕혀 스캔하거나 돌려 저장한 쪽도 읽게 */
function uprightTurn(page, items) {
  const upright = (turn) => {
    const [a, b, c, d] = page.getViewport({ scale: 1, rotation: (page.rotate + turn) % 360 }).transform;
    return items.reduce((n, { str = '', transform: t }) => { const [dx, dy] = t ? [a * t[0] + c * t[1], b * t[0] + d * t[1]] : [0, 0]; return n + (dx > 0 && Math.abs(dy) <= dx * 0.03 ? str.length : 0); }, 0);
  };
  const now = upright(0);
  const [turn, most] = [90, 180, 270].map((t) => [t, upright(t)]).reduce((best, one) => (one[1] > best[1] ? one : best));
  return most > now * 3 ? turn : 0; // 세워 적은 그림 속 낱말이 많아도 설명 글이 바로 서 있으면 그대로
}

/** 쪽 하나의 글자 조각과 그것을 그린 명령 */
async function readPage(source, doc, i, OPS, lib) {
  const page = await source.view.getPage(i + 1);
  const [content, list] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
  const turn = uprightTurn(page, content.items);
  const view = page.getViewport({ scale: 1, rotation: (page.rotate + turn) % 360 });
  const shows = findShows(list, OPS, view.transform);
  const ink = inkOf(doc.getPage(i), lib);
  const own = shows.filter((s) => !s.inForm);
  ink.matched = own.length === ink.found.length; // 어긋나면 어느 명령이 어느 글자인지 모르므로 지우지 않고 덮음
  const names = new Map();
  const fontOf = (slot) => { if (!names.has(slot)) names.set(slot, ink.nameOf(slot)); return names.get(slot); };
  own.forEach((show, k) => { show.index = k; if (ink.matched) { show.op = ink.found[k]; show.font = fontOf(show.op.font); } });
  const [a, b, c, d] = view.transform;
  const zoom = Math.hypot(a, b);
  ink.lines = b || c ? [] : ink.rules.map((r) => { const [[x0, y], [x1]] = [apply(view.transform, r.x0, r.y), apply(view.transform, r.x1, r.y)]; return { ...r, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y, top: y - (r.thick * zoom) / 2, thick: r.thick * zoom }; });
  const runs = [];
  for (const { str: raw, transform: t, width } of content.items) {
    const str = raw?.replace(/[\uf0b7\uf0a7\uf0d8\uf0fc\uf076]/g, '•').replace(TOKENS, ''); // 워드의 글머리표는 이름 없는 글자로 들어 있음
    if (!str?.trim()) continue;
    const [x, y] = apply(view.transform, t[4], t[5]);
    const [dx, dy] = [a * t[0] + c * t[1], b * t[0] + d * t[1]];
    if (dx <= 0 || Math.abs(dy) > dx * 0.03) continue; // 기울거나 세로로 선 글은 그대로 둠
    const w = width * zoom;
    const near = shows.filter((s) => Math.abs(s.from[1] - y) < 1);
    const drawn = near.filter((s) => !s.blank && x >= s.from[0] - 1 && x <= Math.max(s.to[0], s.from[0]) + 0.5).sort((p, q) => Math.abs(p.from[0] - x) - Math.abs(q.from[0] - x))[0];
    if (drawn?.unseen) continue; // 그림 상자에 잘려 안 보이는 글자
    const whole = near.filter((s) => s.op && !s.blank && !s.hidden && s.ends[0][0] >= x - 1 && s.ends[1][0] <= x + w + 1);
    runs.push({ x, y, w, size: Math.hypot(t[2], t[3]) * zoom || dx, text: str, font: drawn?.font, bold: BOLD.test(drawn?.font ?? ''), color: drawn?.hidden ? '#000000' : drawn?.color, shows: whole.includes(drawn) ? whole : null });
  }
  const blocks = inOrder(toBlocks(toStrips(runs), { width: view.width, height: view.height, rules: ink.lines }), view.width);
  for (const block of blocks) for (const token of block.tokens) token.rules = ink.lines.filter((r) => r.x0 >= token.x - 2 && r.x1 <= token.x + token.w + 2 && r.y > token.y - block.size * 1.2 && r.y < token.y + block.size * 0.5);
  return { width: view.width, height: view.height, turn, view: view.transform, shows, ink, blocks };
}

const escape = (text) => text.replace(/[&<>]/g, (one) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[one]));
const LONE = /(^|[^A-Za-z])X(?![A-Za-z])/;
/** 옮긴 글의 X 자리에 수식을 앉힘. 꼬리표가 엉뚱한 낱말에 붙었으면 남은 X 에 차례로 */
export function reseat(ko, raw) {
  const lost = [];
  let text = plainOf(ko.replace(/<b id="(\d+)">(.*?)<\/b>/gs, (_, i, inner) => {
    const char = tokenChar(Number(i));
    if (LONE.test(inner)) return inner.replace(LONE, `$1${char}`);
    lost.push(char);
    return inner + LOST + char;
  }));
  for (const char of lost) if (!LONE.test(raw) && LONE.test(text)) text = text.replace(LOST + char, '').replace(LONE, `$1${char}`);
  return text.replaceAll(LOST, ' ');
}
const LOST = '\u0001';

/** 상자들 → 옮길 토막. 수식은 옮기는 동안 X 로 두었다가 제자리에 되돌림 */
function unitOf(boxes) {
  const tokens = [];
  const split = boxes.some((b) => b.page !== boxes[0].page); // 쪽을 넘는 문단은 수식을 글자로 (다른 쪽의 글꼴은 못 씀)
  const raw = boxes.map((b) => b.text.replace(TOKENS, (one) => { const token = b.tokens[tokenIndex(one)]; return split ? token.text : tokenChar(tokens.push(token) - 1); })).reduce(glue);
  const show = (text) => text.replace(TOKENS, (one) => tokens[tokenIndex(one)].text);
  const seated = (ko) => reseat(ko, raw);
  const text = show(raw);
  return {
    text, html: tokens.length > 0, boxes, tokens, formula: isFormula(raw), place: `${boxes[0].page + 1}쪽`, placed: null,
    send: tokens.length ? escape(raw).replace(TOKENS, (one) => `<b id="${tokenIndex(one)}">X</b>`) : text,
    plain: (ko) => show(seated(ko)),
    put(ko, edited) {
      if (!tokens.length) { this.placed = ko; return; }
      if (!edited) { this.placed = seated(ko); return; }
      let at = 0;
      this.placed = ko;
      tokens.forEach((token, i) => { // 손으로 고친 글: 수식 글자를 앞에서부터 찾아 다시 그림으로
        const spot = token.text ? this.placed.indexOf(token.text, at) : -1;
        if (spot < 0) return;
        this.placed = this.placed.slice(0, spot) + tokenChar(i) + this.placed.slice(spot + token.text.length);
        at = spot + 1;
      });
    },
  };
}

/** PDF 의 쪽마다 문단 상자 → { source, pages, scanned, load }. 사진으로 된 PDF 는 글자 인식부터 (영어만) */
export async function readPaper(bytes, { name, askPassword, progress }) {
  let source = await open(bytes, name, askPassword);
  const [{ OPS }, lib] = await Promise.all([pdfJs(), pdfLib()]);
  const pages = [];
  const load = () => lib.PDFDocument.load(source.bytes, { updateMetadata: false, ignoreEncryption: true });
  const readAll = async () => { const doc = await load(); pages.length = 0; for (let i = 0; i < source.count; i++) { pages.push(await readPage(source, doc, i, OPS, lib)); progress((i + 1) / source.count, 'PDF 를 읽고 있어요'); if (i % 5 === 4) await tick(); } };
  await readAll();
  const scanned = pages.every((p) => !p.blocks.length);
  if (scanned) {
    const read = await readable(source, (ratio) => progress(ratio, '사진 속 글자를 읽고 있어요'));
    if (read) {
      // 읽은 글자는 자리와 뜻을 아는 데만 쓰고, 저장은 원래 사진 위에 (안 보이는 원문 글자가 번역본에 섞이지 않게)
      const photo = source;
      const photos = [...pages];
      source = { ...await openPdf(read, name) };
      await readAll();
      source = photo;
      pages.forEach((page, i) => { page.shows = []; page.ink = photos[i].ink; page.blocks.forEach((block) => block.tokens.forEach((token) => { token.shows = []; token.rules = []; })); });
    }
  }
  if (pages.every((p) => !p.blocks.length)) throw new Error('이 PDF에서 읽을 수 있는 글자를 찾지 못했어요');
  return { source, pages, scanned, lib, load };
}

/** → { units, count, scanned, save(put, { as }) } */
export async function openPaper(bytes, more) {
  const { source, pages, scanned, lib, load } = await readPaper(bytes, more);
  const units = chain(pages.map((p) => p.blocks)).map(unitOf);
  const listed = referencesIn(units);
  const usable = units.filter((u) => !u.formula && !listed.has(u));
  return {
    units: usable, count: source.count, scanned,
    async save(put, way = {}) {
      const { as = 'pdf', progress: tell = () => {} } = way;
      units.forEach((u) => { u.placed = null; });
      put();
      if (as === 'word') return toWord(units, pages);
      return new Blob([await redraw(source, await load(), pages, usable.filter((u) => u.placed), lib, tell)], { type: 'application/pdf' });
    },
  };
}

const lineBoxes = (block) => block.lines.map((l) => ({ x0: l.x - 1.5, x1: l.x + l.w + 1.5, y0: l.y - l.size * 0.55, y1: l.y + l.size * 0.35 }));
const inside = ([x, y], boxes) => boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);

async function redraw(source, doc, pages, units, lib, tell) {
  const font = await korean();
  const planted = plantFont(doc, font, lib);
  const missing = (text) => [...text].map((c) => (c === ' ' || TOKEN.test(c) || font.glyphOf(c) ? c : STAND_IN[c] ?? '')).join('');
  const seats = pages.map(() => []);
  const written = new Set();
  for (const unit of units) {
    const room = unit.boxes.map((b) => roomOf(b, pages[b.page].blocks, pages[b.page]));
    const full = unit.boxes[0].size;
    const measure = (c) => (TOKEN.test(c) ? unit.tokens[tokenIndex(c)].w / full : font.widthOf(c));
    const seated = seat(missing(unit.placed), unit.boxes, room, measure);
    if (!seated) continue;
    const { size, lines } = seated;
    written.add(unit);
    for (const line of lines) seats[line.page].push({ ...line, size, full, measure, tokens: unit.tokens });
  }
  for (const [i, page] of pages.entries()) {
    const boxes = [...written].flatMap((u) => u.boxes.filter((b) => b.page === i));
    if (!boxes.length) continue;
    const covers = clearText(doc.getPage(i), page, boxes, lib);
    dropLinks(doc.getPage(i), page, boxes, lib);
    const patches = covers.length ? await colorsUnder(source, i, page.turn, covers) : [];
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
function clearText(page, { shows, ink }, boxes, lib) {
  const areas = boxes.map((block) => ({ block, lines: lineBoxes(block), cover: false, ink: 0 }));
  const homeOf = (point) => areas.find((a) => inside(point, a.lines));
  const { bytes, found, depth, matched } = ink;
  const backs = new Map();
  for (const show of shows) {
    if (show.blank) continue;
    const middle = [(show.ends[0][0] + show.ends[1][0]) / 2, show.from[1]];
    const [first, last] = [[show.ends[0][0] + 0.5, show.from[1]], [show.ends[1][0] - 0.5, show.to[1]]].map(homeOf);
    const home = homeOf(middle) ?? first ?? last;
    if (!home) continue;
    if (show.inForm || !matched || !first || !last) { home.cover = true; continue; }
    backs.set(show.index, show.back);
    if (show.hidden) home.cover = true; else home.ink += Math.abs(show.to[0] - show.from[0]);
  }
  for (const block of boxes) for (const token of block.tokens) for (const show of token.shows) if (show.index !== undefined) backs.set(show.index, show.back); // 루트 속 글자처럼 줄 밖으로 나간 수식도
  for (const a of areas) if (a.ink < a.block.lines.reduce((n, l) => n + l.w, 0) * 0.4) a.cover = true;
  const { context } = page.doc;
  const wrapped = join([new TextEncoder().encode('q\n'), erase(bytes, found, backs, boxes.flatMap((b) => b.tokens.flatMap((t) => t.rules))), new TextEncoder().encode(`\n${'Q\n'.repeat(Math.max(0, depth) + 1)}`)]);
  page.node.set(lib.PDFName.of('Contents'), context.obj([context.register(context.flateStream(wrapped))]));
  return areas.filter((a) => a.cover).map((a) => a.block);
}

/** 글이 옮겨 앉아 엉뚱한 곳을 가리키게 된 문서 속 링크는 지우고, 홈페이지 링크는 테두리만 지움 */
function dropLinks(page, { view }, boxes, lib) {
  const list = page.node.Annots();
  if (!list) return;
  const name = (text) => lib.PDFName.of(text);
  const lines = boxes.flatMap(lineBoxes);
  for (let i = list.size() - 1; i >= 0; i--) {
    const one = list.lookup(i, lib.PDFDict);
    if (one.lookup(name('Subtype')) !== name('Link')) continue;
    const at = one.lookup(name('Rect'), lib.PDFArray).asArray().map((v) => v.asNumber());
    if (!inside(apply(view, (at[0] + at[2]) / 2, (at[1] * 2 + at[3]) / 3), lines)) continue;
    if (one.lookupMaybe(name('A'), lib.PDFDict)?.has(name('URI'))) { one.set(name('Border'), page.doc.context.obj([0, 0, 0])); one.delete(name('BS')); } else list.remove(i);
  }
}

/** 덮을 상자의 바탕색과, 그 위에서 보일 글자색 */
async function colorsUnder(source, i, turn, boxes) {
  const canvas = await renderPage(source, { index: i, rotate: turn }, { dpi: 108 });
  const zoom = canvas.viewport.scale;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  /** 바탕색뿐이거나(글자가 끝남) 가득 찬(표의 줄) 가로 한 줄인지 */
  const clean = (x0, x1, y, back) => {
    const { data } = paint.getImageData(Math.max(0, Math.round(x0 * zoom)), Math.max(0, Math.round(y * zoom)), Math.max(1, Math.round((x1 - x0) * zoom)), 1);
    let off = 0;
    for (let p = 0; p < data.length; p += 4) if (Math.abs(data[p] - back[0]) + Math.abs(data[p + 1] - back[1]) + Math.abs(data[p + 2] - back[2]) > 60) off += 4;
    return off < data.length * 0.004 || off > data.length * 0.85;
  };
  /** 사진 속 글자는 읽은 크기보다 클 수 있음: 글자가 끝날 때까지 위아래로 조금씩 넓힘 */
  const grow = (line, back) => {
    const most = (line.y1 - line.y0) * 0.6;
    let { y0, y1 } = line;
    while (line.y0 - y0 < most && !clean(line.x0, line.x1, y0, back)) y0 -= 0.5;
    while (y1 - line.y1 < most && !clean(line.x0, line.x1, y1, back)) y1 += 0.5;
    return { ...line, y0, y1 };
  };
  return boxes.flatMap((block) => {
    const [x, y, w, h] = [block.x - 3, block.y - 2, block.w + 6, block.h + 4].map((v) => Math.round(v * zoom));
    const { data } = paint.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h));
    const seen = new Map();
    for (let p = 0; p < data.length; p += 4) { const key = (data[p] >> 3 << 10) | (data[p + 1] >> 3 << 5) | (data[p + 2] >> 3); const one = seen.get(key) ?? seen.set(key, { n: 0, p }).get(key); one.n += 1; }
    const { p } = [...seen.values()].reduce((a, b) => (b.n > a.n ? b : a));
    const back = [data[p], data[p + 1], data[p + 2]];
    const dark = back[0] * 0.3 + back[1] * 0.59 + back[2] * 0.11 < 110;
    if (dark) block.color = '#ffffff';
    return lineBoxes(block).map((l) => ({ ...grow({ ...l, y0: l.y0 - block.size * 0.35 }, back), color: back.map((v) => v / 255) }));
  });
}

const n = (v) => (Math.abs(v) < 1e-5 ? '0' : v.toFixed(4).replace(/\.?0+$/, ''));
function write(page, { view, ink }, lines, patches, planted, font, lib) {
  const out = ['q', `${inverse(view).map(n).join(' ')} cm`];
  for (const p of patches) out.push(`${p.color.map(n).join(' ')} rg ${n(p.x0)} ${n(p.y0)} ${n(p.x1 - p.x0)} ${n(p.y1 - p.y0)} re f`);
  const put = (text, x, y, size) => out.push(`1 0 0 -1 ${n(x)} ${n(y)} Tm ${planted.write(text)} Tj`);
  const widthOf = (text) => [...text].reduce((sum, c) => sum + font.widthOf(c), 0);
  for (const { text, x, y, w, size, full, measure, tokens, box, last } of lines) {
    const color = rgbOf(box.color);
    const pen = ['BT', `/${FONT} ${n(size)} Tf ${color} rg`, box.bold ? `${color} RG ${n(size * 0.035)} w 2 Tr` : '0 Tr'];
    out.push(...pen);
    let from = x;
    for (const part of text.split(/([\ue000-\uf8ff])/)) { // 글과 수식을 차례로
      if (!part) continue;
      const token = TOKEN.test(part) && tokens[tokenIndex(part)];
      if (!token) put(part, from, y, size);
      else out.push('ET', redrawToken(token, [from, y], size / full, ink.bytes), ...pen);
      from += [...part].reduce((sum, c) => sum + measure(c), 0) * size;
    }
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
  for (const { boxes, text, placed } of units) {
    const [{ page, size, tail }] = boxes;
    const line = (words, gap) => ({ cells: [{ text: tail ? `${words}  ${tail}` : words }], size: Math.min(size, 24), gap });
    list[page].paragraphs.push(line(text, size * 3), ...(placed ? [line(placed, 0)] : []));
  }
  return new Blob([await docx(list)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
