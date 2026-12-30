// 쪽을 그려서 PDF 로. 글자는 기기 글꼴로 그린 그림이라 이모티콘까지 그대로 보이고,
// 그 위에 안 보이는 글자층을 얹어 PDF 안에서 찾기·복사가 됨
import { pdfLib } from '../../pdf/js/libs.js';
import { PAGE } from './layout.js';

export const FAMILY = '"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",sans-serif';
const DPI = 200;
const SCALE = DPI / 72;
/** 모양 없는 글꼴 (312바이트). 안 보이는 글자층에만 씀 */
const BLANK = 'AAEAAAAHAEAAAgAwY21hcAAMAEYAAAEAAAAALGdseWYAAAAAAAABNAAAAAFoZWFkXxZA4AAAAHwAAAA2aGhlYQNyA3IAAAC0AAAAJGhtdHgD6AAAAAAA+AAAAAZsb2NhAAAAAAAAASwAAAAGbWF4cAADAAIAAADYAAAAIAABAAAAAQAABsItH18PPPUAAwPoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwACAAAAAAAAAAEAAANw/4gAAAPoAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAEAAAACAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAD6AAAAAAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAGAAAAAIAAgAAAAD//wAA//8AAQAAAAAAAAAAAAAAAAAA';

const fontOf = (size, bold) => `${bold ? '700 ' : ''}${size}px ${FAMILY}`;

/** 글 너비 재기. 한글 한 글자씩 기억해 두어 긴 대화도 빨리 셈 */
export function measurer() {
  const ctx = document.createElement('canvas').getContext('2d');
  const known = new Map();
  let now = '';
  const base = 100; // 100px 로 재서 비율로
  return (text, size, bold = false) => {
    const kind = bold ? 'b' : 'n';
    if (now !== kind) { ctx.font = fontOf(base, bold); now = kind; }
    if (text.length > 24) return (ctx.measureText(text).width * size) / base;
    const id = kind + text;
    let w = known.get(id);
    if (w === undefined) {
      w = ctx.measureText(text).width;
      if (known.size > 60000) known.clear();
      known.set(id, w);
    }
    return (w * size) / base;
  };
}

/** 'photo' 는 화면·그림 파일에서만 그림. PDF 에는 색을 줄이지 않고 따로 얹음. page: 종이 크기 (없으면 A4) */
export function drawPage(ops, canvas, scale = SCALE, { photos = true, page = PAGE } = {}) {
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  for (const o of ops) {
    if (o.op === 'text') {
      ctx.font = fontOf(o.size, o.bold);
      ctx.fillStyle = o.color;
      ctx.fillText(o.text, o.x, o.y);
      continue;
    }
    if (o.op === 'photo') { if (photos) ctx.drawImage(o.image, ...(o.part ?? []), o.x, o.y, o.w, o.h); continue; } // part: 사진에서 쓸 네모
    if (o.op === 'line') { ctx.beginPath(); o.points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.strokeStyle = o.color; ctx.lineWidth = o.thick; ctx.lineJoin = 'round'; ctx.stroke(); continue; }
    ctx.beginPath();
    if (o.r && ctx.roundRect) ctx.roundRect(o.x, o.y, o.w, o.h, o.r); else ctx.rect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = o.fill;
    ctx.fill();
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
  }
  return ctx;
}

/** 256색으로 줄임. 글과 말풍선뿐이라 색이 적어 눈에 띄는 차이 없이 파일이 몇 배 작아짐 */
export function toPalette(rgba) {
  const count = new Uint32Array(4096);
  const first = new Uint32Array(4096);
  const view = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength / 4);
  const keyOf = (v) => ((v >> 4) & 15) << 8 | ((v >> 12) & 15) << 4 | ((v >> 20) & 15);
  for (let i = 0; i < view.length; i += 1) { const k = keyOf(view[i]); if (!count[k]) first[k] = view[i]; count[k] += 1; }
  first[4095] = 0xffffffff; // 흰 종이는 꼭 흰색으로
  const used = [...count.keys()].filter((k) => count[k]).sort((a, b) => count[b] - count[a]);
  const chosen = used.slice(0, 256);
  const map = new Uint8Array(4096);
  chosen.forEach((k, i) => { map[k] = i; });
  for (const k of used.slice(256)) { // 자리가 없는 색은 가장 가까운 색으로
    let best = Infinity;
    chosen.forEach((c, i) => {
      const d = ((c >> 8) - (k >> 8)) ** 2 + (((c >> 4) & 15) - ((k >> 4) & 15)) ** 2 + ((c & 15) - (k & 15)) ** 2;
      if (d < best) { best = d; map[k] = i; }
    });
  }
  const pixels = new Uint8Array(view.length);
  for (let i = 0; i < view.length; i += 1) pixels[i] = map[keyOf(view[i])];
  const colors = new Uint8Array(chosen.length * 3);
  chosen.forEach((k, i) => { const v = first[k]; colors.set([v & 255, (v >> 8) & 255, (v >> 16) & 255], i * 3); });
  return { pixels, colors };
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const hex4 = (n) => n.toString(16).padStart(4, '0');
const units = (text) => Array.from({ length: text.length }, (_, i) => hex4(text.charCodeAt(i))).join('');
/** 이모티콘(두 칸짜리 글자)에 빌려주는 번호: 유니코드가 비워 둔 자리 */
const [SPARE, SPARE_END] = [0xe000, 0xf8ff];
/** 글 → 글자 번호들. 이모티콘은 emoji(글자 → 번호)에 적어 두고 복사할 때 되돌림 */
const codes = (text, emoji) => Array.from(text, (c) => {
  if (c.length === 1) return c.charCodeAt(0);
  if (!emoji.has(c) && SPARE + emoji.size <= SPARE_END) emoji.set(c, SPARE + emoji.size);
  return emoji.get(c) ?? 0x25a1;
});
/** 안 보이는 글꼴에서의 너비(천분율): 아스키는 절반 */
const plainWidth = (list) => list.reduce((n, code) => n + (code < 127 ? 500 : 1000), 0);
const num = (n) => n.toFixed(2);

/** 안 보이는 글자층: 그린 글자와 같은 자리, 같은 너비 */
export function textLayer(ops, emoji = new Map(), page = PAGE) {
  const line = (o) => {
    const list = codes(o.text, emoji);
    const squeeze = (o.width / ((plainWidth(list) / 1000) * o.size)) * 100;
    return `/F1 ${num(o.size)} Tf ${num(squeeze)} Tz 1 0 0 1 ${num(o.x)} ${num(page.height - o.y)} Tm <${list.map(hex4).join('')}> Tj`;
  };
  return `BT 3 Tr\n${ops.filter((o) => o.op === 'text').map(line).join('\n')}\nET`;
}

/** 글자 번호 → 유니코드 표 (한 번에 100줄까지가 규격) */
export function unicodeMap(emoji) {
  const list = [...emoji].map(([c, code]) => `<${hex4(code)}> <${units(c)}>`);
  const blocks = [];
  for (let i = 0; i < list.length; i += 100) { const part = list.slice(i, i + 100); blocks.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`); }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n2 beginbfrange\n<0000> <DFFF> <0000>\n<F900> <FFFF> <F900>\nendbfrange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

function blankFont(doc, L, emoji) {
  const { context } = doc;
  const file = context.register(context.flateStream(Uint8Array.from(atob(BLANK), (c) => c.charCodeAt(0))));
  const map = new Uint8Array(65536 * 2);
  for (let i = 1; i < map.length; i += 2) map[i] = 1; // 모든 글자를 빈 모양 하나로
  const name = 'Blank';
  const descriptor = context.register(context.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: [0, -120, 1000, 880], ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 880, StemV: 80, FontFile2: file }));
  const cid = context.register(context.obj({
    Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, FontDescriptor: descriptor, DW: 1000, W: [0, 126, 500],
    CIDSystemInfo: { Registry: L.PDFString.of('Adobe'), Ordering: L.PDFString.of('Identity'), Supplement: 0 },
    CIDToGIDMap: context.register(context.flateStream(map)),
  }));
  const unicode = context.register(context.flateStream(unicodeMap(emoji)));
  return context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: unicode });
}

const deflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

/** pages: layout() 결과. onPage(몇 쪽째) 가 false 를 주면 그만둠 → null */
export async function makePdf(pages, title, onPage, { page: paper = PAGE } = {}) {
  const L = await pdfLib();
  const doc = await L.PDFDocument.create();
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setLanguage('ko-KR');
  const font = doc.context.nextRef(); // 이모티콘 표는 다 그린 뒤에 채움
  const emoji = new Map();
  const canvas = document.createElement('canvas');
  for (const [i, ops] of pages.entries()) {
    if (onPage(i) === false) return null;
    const ctx = drawPage(ops, canvas, SCALE, { photos: false, page: paper });
    const { width, height } = canvas;
    const { pixels, colors } = toPalette(ctx.getImageData(0, 0, width, height).data);
    const dict = { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 8, ColorSpace: ['Indexed', 'DeviceRGB', colors.length / 3 - 1, L.PDFHexString.of(hex(colors))] };
    const image = typeof CompressionStream === 'undefined'
      ? doc.context.flateStream(pixels, dict)
      : doc.context.stream(await deflate(pixels), { ...dict, Filter: 'FlateDecode' });
    const page = doc.addPage([paper.width, paper.height]);
    const photos = await Promise.all(ops.filter((o) => o.op === 'photo').map(async (o, n) => ({ ...o, id: `Ph${n + 1}`, ref: (await doc.embedJpg(o.jpeg)).ref })));
    page.node.set(L.PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: doc.context.register(image), ...Object.fromEntries(photos.map((p) => [p.id, p.ref])) }, Font: { F1: font } }));
    page.node.set(L.PDFName.of('Contents'), doc.context.register(doc.context.flateStream(`q ${paper.width} 0 0 ${paper.height} 0 0 cm /Im1 Do Q\n${photos.map((p) => `q ${num(p.w)} 0 0 ${num(p.h)} ${num(p.x)} ${num(paper.height - p.y - p.h)} cm /${p.id} Do Q\n`).join('')}${textLayer(ops, emoji, paper)}`)));
    await new Promise((ok) => { setTimeout(ok, 0); }); // 진행 막대와 '그만두기'가 움직일 틈
  }
  doc.context.assign(font, blankFont(doc, L, emoji));
  const bytes = await doc.save();
  canvas.width = canvas.height = 0; // 아이폰은 캔버스 메모리를 늦게 돌려줌
  return new Blob([bytes], { type: 'application/pdf' });
}

/** 저장 창에 보여 줄 첫 쪽 그림 */
export function firstLook(pages, page = PAGE, scale = 1.6) {
  const canvas = document.createElement('canvas');
  drawPage(pages[0], canvas, scale, { page });
  return new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
}
