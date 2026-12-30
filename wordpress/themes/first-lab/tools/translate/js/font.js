// 한글 글꼴에서 쓴 글자만 뽑아 PDF 에 넣음 (찾기·복사가 되는 진짜 글자로)
const TABLES = ['head', 'hhea', 'maxp', 'hmtx', 'loca', 'glyf']; // PDF 가 글자를 그리는 데 필요한 것만

/** ttf 바이트 → { glyphOf(글자), widthOf(글자): 크기 1일 때의 폭, subset(글자 번호들) } */
export function openFont(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = {};
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16;
    tables[String.fromCharCode(...bytes.subarray(at, at + 4))] = { at: view.getUint32(at + 8), size: view.getUint32(at + 12) };
  }
  const unit = view.getUint16(tables.head.at + 18);
  const wideLoca = view.getInt16(tables.head.at + 50) === 1;
  const count = view.getUint16(tables.maxp.at + 4);
  const metrics = view.getUint16(tables.hhea.at + 34);
  const glyphOf = readMap(view, tables.cmap.at);
  const advance = (glyph) => view.getUint16(tables.hmtx.at + Math.min(glyph, metrics - 1) * 4);
  const spot = (glyph) => (wideLoca ? view.getUint32(tables.loca.at + glyph * 4) : view.getUint16(tables.loca.at + glyph * 2) * 2);
  const widths = new Map();
  const widthOf = (char) => { if (!widths.has(char)) widths.set(char, advance(glyphOf(char) ?? 0) / unit); return widths.get(char); };

  /** 다른 글자를 빌려 그리는 글자(합성)의 부품까지 */
  function parts(glyph, all) {
    if (all.has(glyph)) return;
    all.add(glyph);
    let at = tables.glyf.at + spot(glyph);
    if (spot(glyph) === spot(glyph + 1) || view.getInt16(at) >= 0) return;
    at += 10;
    for (let flags = 0x20; flags & 0x20;) {
      flags = view.getUint16(at);
      parts(view.getUint16(at + 2), all);
      at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    }
  }

  /** 쓴 글자만 남긴 ttf. 번호는 그대로 두고 안 쓴 글자의 그림만 비움 */
  function subset(glyphs) {
    const used = new Set();
    for (const glyph of [0, ...glyphs]) parts(glyph, used);
    const sorted = [...used].sort((a, b) => a - b);
    const glyf = new Uint8Array(sorted.reduce((n, g) => n + spot(g + 1) - spot(g) + 3, 0) & ~3);
    const loca = new DataView(new ArrayBuffer((count + 1) * 4));
    let end = 0;
    for (let g = 0; g < count; g++) {
      loca.setUint32(g * 4, end);
      if (used.has(g)) { glyf.set(bytes.subarray(tables.glyf.at + spot(g), tables.glyf.at + spot(g + 1)), end); end = (end + spot(g + 1) - spot(g) + 3) & ~3; }
    }
    loca.setUint32(count * 4, end);
    const cut = (name) => bytes.slice(tables[name].at, tables[name].at + tables[name].size);
    const head = cut('head');
    new DataView(head.buffer).setInt16(50, 1); // 긴 자리표
    return build({ head, hhea: cut('hhea'), maxp: cut('maxp'), hmtx: cut('hmtx'), loca: new Uint8Array(loca.buffer), glyf: glyf.subarray(0, end) });
  }
  const box = [36, 38, 40, 42].map((at) => (view.getInt16(tables.head.at + at) / unit) * 1000);
  return { glyphOf, widthOf, subset, box, rise: (view.getInt16(tables.hhea.at + 4) / unit) * 1000, fall: (view.getInt16(tables.hhea.at + 6) / unit) * 1000 };
}

function build(data) {
  const names = TABLES.filter((name) => data[name]).sort();
  const start = 12 + names.length * 16;
  const out = new Uint8Array(names.reduce((n, name) => n + ((data[name].length + 3) & ~3), start));
  const view = new DataView(out.buffer);
  const power = Math.floor(Math.log2(names.length));
  view.setUint32(0, 0x00010000);
  view.setUint16(4, names.length);
  view.setUint16(6, 16 << power);
  view.setUint16(8, power);
  view.setUint16(10, names.length * 16 - (16 << power));
  let at = start;
  names.forEach((name, i) => {
    out.set(data[name], at);
    let sum = 0;
    for (let k = at; k < at + data[name].length; k += 4) sum = (sum + view.getUint32(k)) >>> 0;
    [...name].forEach((c, k) => { out[12 + i * 16 + k] = c.charCodeAt(0); });
    view.setUint32(12 + i * 16 + 4, sum);
    view.setUint32(12 + i * 16 + 8, at);
    view.setUint32(12 + i * 16 + 12, data[name].length);
    at += (data[name].length + 3) & ~3;
  });
  return out;
}

/** 글자 → 글자 번호. 없는 글자면 null */
function readMap(view, at) {
  const sub = Array.from({ length: view.getUint16(at + 2) }, (_, i) => at + view.getUint32(at + 4 + i * 8 + 4));
  const [wide, narrow] = [12, 4].map((format) => sub.find((s) => view.getUint16(s) === format));
  return (char) => {
    const code = char.codePointAt(0);
    if (wide !== undefined) {
      let [low, high] = [0, view.getUint32(wide + 12) - 1];
      while (low <= high) {
        const mid = (low + high) >> 1;
        const g = wide + 16 + mid * 12;
        if (code < view.getUint32(g)) high = mid - 1; else if (code > view.getUint32(g + 4)) low = mid + 1; else return view.getUint32(g + 8) + code - view.getUint32(g);
      }
      return null;
    }
    const n = view.getUint16(narrow + 6) / 2;
    for (let i = 0; i < n; i++) {
      if (code > view.getUint16(narrow + 14 + i * 2)) continue;
      const from = view.getUint16(narrow + 16 + (n + i) * 2);
      if (code < from) return null;
      const delta = view.getUint16(narrow + 16 + (2 * n + i) * 2);
      const range = narrow + 16 + (3 * n + i) * 2;
      const offset = view.getUint16(range);
      const glyph = offset ? view.getUint16(range + offset + (code - from) * 2) : code;
      return glyph ? (glyph + delta) & 0xffff : null;
    }
    return null;
  };
}

const hex4 = (n) => n.toString(16).padStart(4, '0');
const utf16 = (char) => Array.from({ length: char.length }, (_, i) => hex4(char.charCodeAt(i))).join('');

/** PDF 문서에 글꼴을 심음 → { font: 글꼴 참조, write(글): PDF 글 <…> , done() 다 쓴 뒤 한 번 } */
export function plantFont(doc, face, { PDFString }, name = 'FLKRAA+Pretendard') {
  const { context } = doc;
  const font = context.nextRef();
  const used = new Map(); // 글자 번호 → 글자
  return {
    font,
    write(text) {
      let out = '';
      for (const char of text) { const glyph = face.glyphOf(char); if (glyph) { used.set(glyph, char); out += hex4(glyph); } }
      return `<${out}>`;
    },
    done() {
      if (!used.size) used.set(face.glyphOf(' '), ' ');
      const glyphs = [...used.keys()].sort((a, b) => a - b);
      const file = context.register(context.flateStream(face.subset(glyphs)));
      const about = context.register(context.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: face.box, ItalicAngle: 0, Ascent: face.rise, Descent: face.fall, CapHeight: 700, StemV: 80, FontFile2: file }));
      const inner = context.register(context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: about, DW: 1000, CIDToGIDMap: 'Identity', W: glyphs.flatMap((g) => [g, [Math.round(face.widthOf(used.get(g)) * 1000)]]) }));
      const rows = glyphs.map((g) => `<${hex4(g)}> <${utf16(used.get(g))}>`);
      const maps = [];
      while (rows.length) { const part = rows.splice(0, 100); maps.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`); }
      const words = context.register(context.flateStream(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${maps.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`));
      context.assign(font, context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [inner], ToUnicode: words }));
    },
  };
}
