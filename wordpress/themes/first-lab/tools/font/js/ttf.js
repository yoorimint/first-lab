// TrueType 글꼴 파일(.ttf) 만들기 (외부 라이브러리 없음)

const EM = 1000;
export const TOP = 850; // 칸의 윗변이 기준선 위로 얼마나 올라가나 (아래로는 150)

/** 큰 끝(big-endian) 바이트 쓰개 */
class Bytes {
  constructor() { this.list = []; }

  u8(...v) { for (const n of v) this.list.push(n & 255); return this; }

  u16(...v) { for (const n of v) this.list.push((n >> 8) & 255, n & 255); return this; }

  u32(...v) { for (const n of v) this.list.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); return this; }

  text(s) { for (const c of s) this.list.push(c.charCodeAt(0)); return this; }

  even() { if (this.list.length & 1) this.list.push(0); return this; }

  get length() { return this.list.length; }

  done() { return Uint8Array.from(this.list); }
}

const boundsOf = (points) => [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];

/** 낱자 하나: 닫힌 선의 점들을 곡선의 조절점으로 씀 (시작점만 선 위의 점) */
function simpleGlyph(contours) {
  const loops = contours.map((loop) => {
    const pts = loop.map(([x, y]) => [Math.round(x), Math.round(TOP - y), 0]);
    const [a, b] = [pts[pts.length - 1], pts[0]];
    return [[Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2), 1], ...pts];
  });
  const points = loops.flat();
  const box = boundsOf(points);
  const out = new Bytes().u16(loops.length, ...box);
  let end = -1;
  for (const loop of loops) out.u16(end += loop.length);
  out.u16(0);
  const [flags, xs, ys] = [new Bytes(), new Bytes(), new Bytes()];
  let [px, py] = [0, 0];
  const delta = (d, into, short, same) => {
    if (d === 0) return same;
    if (Math.abs(d) < 256) { into.u8(Math.abs(d)); return short | (d > 0 ? same : 0); }
    into.u16(d);
    return 0;
  };
  for (const [x, y, on] of points) {
    flags.u8(on | delta(x - px, xs, 2, 16) | delta(y - py, ys, 4, 32));
    [px, py] = [x, y];
  }
  for (const part of [flags, xs, ys]) for (const b of part.list) out.list.push(b);
  return { bytes: out.even().done(), box, points: points.length, contours: loops.length };
}

/** 낱자들을 자리만 옮겨 붙인 글자. parts: [[낱자 번호, dx]…] */
function compositeGlyph(parts, made) {
  const boxes = parts.map(([id, dx]) => { const [a, b, c, d] = made[id].box; return [a + dx, b, c + dx, d]; });
  const box = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const out = new Bytes().u16(-1, ...box);
  parts.forEach(([id, dx], i) => out.u16(0x0003 | 0x0400 * (i === 0) | 0x0020 * (i < parts.length - 1), id, dx, 0));
  return { bytes: out.even().done(), box, points: parts.reduce((n, [id]) => n + made[id].points, 0), contours: parts.reduce((n, [id]) => n + made[id].contours, 0), parts: parts.length };
}

/** 글자표: 이어지는 번호끼리 묶음 (format 4) */
function cmap(codes) {
  const runs = [];
  for (const [code, id] of [...codes].sort((a, b) => a[0] - b[0])) {
    const last = runs[runs.length - 1];
    if (last && code === last.end + 1 && id - code === last.delta) last.end = code; else runs.push({ start: code, end: code, delta: id - code });
  }
  runs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = runs.length;
  const power = 2 ** Math.floor(Math.log2(n));
  return new Bytes().u16(0, 1, 3, 1).u32(12).u16(4, 16 + n * 8, 0, n * 2, power * 2, Math.log2(power), (n - power) * 2)
    .u16(...runs.map((r) => r.end)).u16(0).u16(...runs.map((r) => r.start)).u16(...runs.map((r) => r.delta)).u16(...runs.map(() => 0)).done();
}

function names(family, latin) {
  const entries = [];
  const add = (lang, id, text) => entries.push([3, 1, lang, id, text]);
  for (const [lang, name] of [[0x409, latin], [0x412, family]]) {
    add(lang, 1, name); add(lang, 2, 'Regular'); add(lang, 3, `${latin} 1.0`); add(lang, 4, name); add(lang, 5, 'Version 1.000'); add(lang, 6, latin.replace(/[^A-Za-z0-9]/g, ''));
  }
  const body = new Bytes();
  const head = new Bytes().u16(0, entries.length, 6 + entries.length * 12);
  for (const [p, e, lang, id, text] of entries) {
    const from = body.length;
    for (let i = 0; i < text.length; i += 1) body.u16(text.charCodeAt(i));
    head.u16(p, e, lang, id, body.length - from, from);
  }
  return Uint8Array.from([...head.list, ...body.list]);
}

const checksum = (bytes) => {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + ((bytes[i] << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0))) >>> 0;
  return sum;
};

/** 폰트마다 다른 영문 이름: 같으면 두 번째 폰트를 설치할 때 앞의 것과 겹침 */
const latinOf = (family) => `MyHandwriting ${[...family].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7).toString(36).toUpperCase()}`;

/**
 * glyphs: [{ contours, advance, codes }] 낱자 또는 [{ parts: [[번호, dx]…], advance, codes }] 합친 글자. 0번은 없는 글자 자리.
 * 합친 글자는 앞에 나온 낱자만 쓸 수 있음. codes: 이 글자의 유니코드 번호들
 */
export function makeTtf(glyphs, { family, latin = latinOf(family), date = new Date() }) {
  const made = [];
  for (const g of glyphs) made.push(g.parts ? compositeGlyph(g.parts, made) : g.contours?.length ? simpleGlyph(g.contours) : { bytes: new Uint8Array(0), box: [0, 0, 0, 0], points: 0, contours: 0 });
  const drawn = made.filter((m) => m.points);
  const box = [0, 1].map((i) => drawn.reduce((v, m) => Math.min(v, m.box[i]), 0)).concat([2, 3].map((i) => drawn.reduce((v, m) => Math.max(v, m.box[i]), 0)));
  const most = (key) => made.reduce((v, m) => Math.max(v, m[key] ?? 0), 0);
  const widest = glyphs.reduce((v, g) => Math.max(v, g.advance), 0);

  const loca = new Bytes().u32(0);
  let size = 0;
  for (const m of made) loca.u32(size += m.bytes.length);
  const glyf = new Uint8Array(size);
  made.reduce((at, m) => { glyf.set(m.bytes, at); return at + m.bytes.length; }, 0);
  const hmtx = new Bytes();
  glyphs.forEach((g, i) => hmtx.u16(g.advance, made[i].box[0]));
  const codes = glyphs.flatMap((g, i) => (g.codes ?? []).map((c) => [c, i]));
  const seconds = Math.floor(date.getTime() / 1000) + 2082844800; // 1904년부터 센 초
  const time = [Math.floor(seconds / 2 ** 32), seconds % 2 ** 32];
  const [rise, fall] = [Math.max(TOP, box[3]), Math.max(EM - TOP, -box[1])]; // 어떤 프로그램에서도 위아래가 잘리지 않게

  const tables = {
    'OS/2': new Bytes().u16(4, Math.round(glyphs.reduce((n, g) => n + g.advance, 0) / glyphs.length), 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0)
      .u8(0, 0, 0, 0, 0, 0, 0, 0, 0, 0).u32(0x10000003, (1 << 20) | (1 << 24), 0, 0).text('FLAB')
      .u16(0x40, Math.min(...codes.map((c) => c[0])), Math.max(...codes.map((c) => c[0])), TOP, TOP - EM, 100, rise, fall).u32(0x00080001, 0).u16(500, 700, 0, 32, 1).done(),
    cmap: cmap(codes),
    glyf,
    head: new Bytes().u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5).u16(0x000b, EM).u32(...time, ...time).u16(...box, 0, 8, 2, 1, 0).done(),
    hhea: new Bytes().u32(0x00010000).u16(TOP, TOP - EM, 100, widest, box[0], 0, box[2], 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length).done(),
    hmtx: hmtx.done(),
    loca: loca.done(),
    maxp: new Bytes().u32(0x00010000).u16(glyphs.length, most('points'), most('contours'), most('points'), most('contours'), 2, 0, 0, 0, 0, 0, 0, most('parts'), 1).done(),
    name: names(family, latin),
    post: new Bytes().u32(0x00030000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0).done(),
  };
  const tags = Object.keys(tables).sort((a, b) => (a < b ? -1 : 1));
  const power = 2 ** Math.floor(Math.log2(tags.length));
  const head = new Bytes().u32(0x00010000).u16(tags.length, power * 16, Math.log2(power), (tags.length - power) * 16);
  let at = 12 + tags.length * 16;
  const places = {};
  for (const tag of tags) { places[tag] = at; head.text(tag).u32(checksum(tables[tag]), at, tables[tag].length); at += (tables[tag].length + 3) & ~3; }
  const file = new Uint8Array(at);
  file.set(head.done());
  for (const tag of tags) file.set(tables[tag], places[tag]);
  new DataView(file.buffer).setUint32(places.head + 8, (0xb1b0afba - checksum(file)) >>> 0); // 파일 전체 검사값
  return file;
}
