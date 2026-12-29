// 파일을 압축하지 않고 한 묶음(ZIP)으로. 내용을 메모리에 올리지 않아 사진 수천 장도 됨. 이름은 UTF-8 로 적어 윈도우·맥 모두 안 깨짐
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
async function crcOf(blob, onBytes) {
  let crc = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i += 1) crc = TABLE[(crc ^ value[i]) & 255] ^ (crc >>> 8);
    onBytes(value.length);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
const block = (size, fill) => { const view = new DataView(new ArrayBuffer(size)); fill((at, value) => view.setUint16(at, value, true), (at, value) => view.setUint32(at, value, true)); return new Uint8Array(view.buffer); };
export function dosTime(ms) {
  const t = new Date(ms);
  return t.getFullYear() < 1980 ? [0, 33] : [(t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1), ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate()];
}
const UTF8 = 0x800;

/** entries: [{ name: Uint8Array, data: Blob, crc, size: 풀었을 때, method, flags, time, day, outside }] → Blob */
export function bundle(entries) {
  const [front, back] = [[], []];
  let at = 0;
  for (const { name, data, crc, size, method = 0, flags = UTF8, time = 0, day = 33, outside = 0 } of entries) {
    const common = (o, u16, u32) => { u16(o, 20); u16(o + 2, flags); u16(o + 4, method); u16(o + 6, time); u16(o + 8, day); u32(o + 10, crc); u32(o + 14, data.size); u32(o + 18, size); u16(o + 22, name.length); };
    front.push(block(30, (u16, u32) => { u32(0, 0x04034b50); common(4, u16, u32); }), name, data);
    const start = at;
    back.push(block(46, (u16, u32) => { u32(0, 0x02014b50); u16(4, 20); common(6, u16, u32); u32(38, outside); u32(42, start); }), name);
    at += 30 + name.length + data.size;
  }
  const size = back.reduce((n, piece) => n + piece.length, 0);
  return new Blob([...front, ...back, block(22, (u16, u32) => { u32(0, 0x06054b50); u16(8, entries.length); u16(10, entries.length); u32(12, size); u32(16, at); })], { type: 'application/zip' });
}

export const BIGGEST = 2e9; // 묶음 하나의 크기. 이보다 크면 못 여는 프로그램이 있음
const MOST = 60000;
/** [{ path, file, time }] → [Blob]. 크면 여러 묶음으로 */
export async function bundles(files, progress = () => {}) {
  const total = files.reduce((n, { file }) => n + file.size, 0) || 1;
  const groups = [[]];
  let [sum, done] = [0, 0];
  for (const { path, file, time } of files) {
    if (groups.at(-1).length && (sum + file.size > BIGGEST || groups.at(-1).length >= MOST)) { groups.push([]); sum = 0; }
    sum += file.size;
    const [clock, day] = dosTime(time ?? file.lastModified ?? Date.now());
    groups.at(-1).push({ name: new TextEncoder().encode(path), data: file, crc: await crcOf(file, (n) => { done += n; progress(done / total); }), size: file.size, time: clock, day });
  }
  return groups.map(bundle);
}

/** 남이 만든 ZIP 의 목록. 이름은 적힌 그대로(bytes) */
export async function listZip(file) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('압축 파일(ZIP)이 아니거나 끝이 잘렸어요');
  const [count, size, from] = [tail.getUint16(end + 10, true), tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)];
  if (from === 0xffffffff || count === 0xffff) throw new Error('너무 큰 압축 파일이에요. 4GB 보다 작은 것만 돼요');
  const list = new DataView(await file.slice(from, from + size).arrayBuffer());
  const entries = [];
  for (let at = 0; at + 46 <= list.byteLength && list.getUint32(at, true) === 0x02014b50;) {
    const u16 = (n) => list.getUint16(at + n, true);
    const u32 = (n) => list.getUint32(at + n, true);
    const [name, extra, note] = [u16(28), u16(30), u16(32)];
    entries.push({ bytes: new Uint8Array(list.buffer, at + 46, name), flags: u16(8), method: u16(10), time: u16(12), day: u16(14), crc: u32(16), packed: u32(20), size: u32(24), outside: u32(38), start: u32(42) });
    at += 46 + name + extra + note;
  }
  if (entries.length !== count) throw new Error('압축 파일이 망가져 있어요');
  return entries;
}
/** 속은 그대로 두고 이름만 바꾼 ZIP. named: listZip 결과에 name(글자)을 더한 것 */
export async function rezip(file, named) {
  const entries = [];
  for (const { name, start, packed, flags, ...rest } of named) {
    const head = new DataView(await file.slice(start, start + 30).arrayBuffer());
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error('압축 파일이 망가져 있어요');
    const from = start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    entries.push({ ...rest, name: new TextEncoder().encode(name), flags: (flags & ~0x8) | UTF8, data: file.slice(from, from + packed) });
  }
  return bundle(entries);
}
