// 사진·동영상을 찍은 날 찾기: 파일 안의 기록 → 파일 이름. 둘 다 없으면 null (고친 날은 믿을 수 없어 따로 물어봄)
const year = (y) => y >= 1990 && y <= new Date().getFullYear() + 1;
function day(y, m, d, h, mi, s, from) {
  const [Y, M, D] = [+y, +m, +d];
  if (!year(Y) || M < 1 || M > 12 || D < 1 || D > new Date(Y, M, 0).getDate()) return null;
  const clock = h !== undefined && +h < 24 && +(mi ?? 0) < 60 && +(s ?? 0) < 60;
  return { y: Y, m: M, d: D, ...(clock && { h: +h, mi: +(mi ?? 0), s: +(s ?? 0) }), at: new Date(Y, M - 1, D, clock ? +h : 0, clock ? +(mi ?? 0) : 0, clock ? +(s ?? 0) : 0).getTime(), from };
}
const local = (ms, from) => { const t = new Date(ms); return day(t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds(), from); };

/* ---------- 파일 이름에서 ---------- */
const CLOCK = '(?:[ _T.-]+(?:at )?(?<before>오전|오후|AM|PM)?[ ]?(?<h>\\d{1,2})[시.:_-]?[ ]?(?<mi>\\d{2})(?:[분.:_-]?[ ]?(?<s>\\d{2}))?(?:[ ]?(?<after>AM|PM))?)?';
const NAMES = [
  new RegExp(`(?:^|[^\\d])(?<y>(?:19|20)\\d{2})(?<gap>[-_.]?)(?<m>[01]\\d)\\k<gap>(?<d>[0-3]\\d)(?!\\d(?!\\d{5}))${CLOCK}`, 'i'), // 20260103_143005, 2026-01-03 오후 2.30.05
  /(?:^|[^\d])(?<y>(?:19|20)\d{2})년 ?(?<m>\d{1,2})월 ?(?<d>\d{1,2})일/,
];
export function fromName(name) {
  for (const shape of NAMES) {
    const { y, m, d, before, h, mi, s, after } = name.normalize('NFC').match(shape)?.groups ?? {};
    if (!y) continue;
    const half = before ?? after ?? '';
    const hour = h === undefined ? undefined : /오후|PM/i.test(half) && +h < 12 ? +h + 12 : /오전|AM/i.test(half) && +h === 12 ? 0 : +h;
    const found = day(y, m, d, hour, mi, s, 'name');
    if (found) return found;
  }
  const stamp = name.match(/(?:^|[^\d])(1[0-9]{12})(?!\d)/); // 카톡·안드로이드 앱이 붙이는 밀리초
  return stamp ? local(+stamp[1], 'name') : null;
}

/* ---------- 파일 안에서 ---------- */
const text = (view, at, n) => { let out = ''; for (let i = 0; i < n && at + i < view.byteLength; i += 1) out += String.fromCharCode(view.getUint8(at + i)); return out; };
const read = async (file, from, size) => new DataView(await file.slice(from, from + size).arrayBuffer());

/** TIFF 꼴의 Exif 에서 찍은 때 (없으면 고친 때) */
export function exifDay(view, start) {
  const little = text(view, start, 2) === 'II';
  const u16 = (at) => view.getUint16(at, little);
  const u32 = (at) => view.getUint32(at, little);
  if (!/^(II|MM)$/.test(text(view, start, 2)) || u16(start + 2) !== 42) return null;
  const found = {};
  const walk = (at, deep = 0) => {
    if (deep > 2 || at + 2 > view.byteLength) return;
    const count = u16(at);
    for (let i = 0; i < count && at + 14 + i * 12 <= view.byteLength; i += 1) {
      const tag = u16(at + 2 + i * 12);
      const value = u32(at + 10 + i * 12);
      if (tag === 0x8769) walk(start + value, deep + 1);
      if (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) found[tag] = text(view, start + value, 19);
    }
  };
  walk(start + u32(start + 4));
  for (const tag of [0x9003, 0x9004, 0x0132]) {
    const [, y, m, d, h, mi, s] = found[tag]?.match(/^(\d{4})[:\-/](\d\d)[:\-/](\d\d)[ T](\d\d):(\d\d):(\d\d)/) ?? [];
    const got = y && day(y, m, d, h, mi, s, 'inside');
    if (got) return got;
  }
  return null;
}
async function inJpeg(file) {
  const view = await read(file, 0, 262144);
  for (let at = 2; at + 4 < view.byteLength && view.getUint8(at) === 0xff;) {
    const [mark, size] = [view.getUint8(at + 1), view.getUint16(at + 2)];
    if (mark === 0xda) break;
    if (mark === 0xe1 && text(view, at + 4, 4) === 'Exif') return exifDay(view, at + 10);
    at += 2 + size;
  }
  return null;
}
/** HEIC·WebP·PNG·RAW 처럼 Exif 자리가 제각각인 것: 앞뒤에서 표시를 찾음 */
async function bySearch(file) {
  const SPAN = 1 << 20;
  for (const from of file.size > SPAN ? [0, file.size - SPAN] : [0]) {
    const bytes = new Uint8Array(await file.slice(from, from + SPAN).arrayBuffer());
    const view = new DataView(bytes.buffer);
    for (let i = 0; i + 16 < bytes.length; i += 1) {
      const head = (bytes[i] === 0x49 && bytes[i + 1] === 0x49 && bytes[i + 2] === 42 && !bytes[i + 3]) || (bytes[i] === 0x4d && bytes[i + 1] === 0x4d && !bytes[i + 2] && bytes[i + 3] === 42);
      if (!head) continue;
      let got = null;
      try { got = exifDay(view, i); } catch { /* 우연히 같은 글자 */ }
      if (got) return got;
    }
  }
  return null;
}
const SINCE = Date.UTC(1904, 0, 1);
/** MP4·MOV: moov 안의 mvhd (세계시로 적혀 있음) */
async function inMovie(file) {
  let at = 0;
  for (let n = 0; n < 200 && at + 8 <= file.size; n += 1) {
    const head = await read(file, at, 16);
    if (head.byteLength < 8) return null;
    let size = head.getUint32(0);
    const kind = text(head, 4, 4);
    if (size === 1 && head.byteLength >= 16) size = Number(head.getBigUint64(8));
    if (!size) size = file.size - at;
    if (kind === 'moov') {
      const box = await read(file, at + 8, Math.min(size, 4 << 20));
      for (let i = 0; i + 24 < box.byteLength;) {
        const [len, name] = [box.getUint32(i), text(box, i + 4, 4)];
        if (name === 'mvhd') {
          const since = box.getUint8(i + 8) === 1 ? Number(box.getBigUint64(i + 12)) : box.getUint32(i + 12);
          return since ? local(SINCE + since * 1000, 'inside') : null;
        }
        if (len < 8) return null;
        i += len;
      }
      return null;
    }
    if (size < 8) return null;
    at += size;
  }
  return null;
}

const INSIDE = [[/\.jpe?g$/i, inJpeg], [/\.(heic|heif|avif|webp|png|dng|cr2|nef|arw|orf|rw2|tiff?)$/i, bySearch], [/\.(mp4|mov|m4v|3gp)$/i, inMovie]];
export async function whenTaken(file, name = file.name) {
  const look = INSIDE.find(([shape]) => shape.test(name))?.[1];
  const inside = look ? await look(file).catch(() => null) : null;
  return inside ?? fromName(name);
}
export const isMedia = (name) => /\.(jpe?g|png|heic|heif|webp|gif|bmp|avif|dng|cr2|cr3|nef|arw|orf|rw2|tiff?|mp4|mov|m4v|3gp|avi|mkv|webm|mts)$/i.test(name);
