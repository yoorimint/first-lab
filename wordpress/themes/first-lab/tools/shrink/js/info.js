// JPG 안에 적힌 정보: 찍은 날·장소(EXIF) 옮기기, 인화 크기(dpi) 적기
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const isJpeg = (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8;

/** JPG 의 앞쪽 토막들 [{ mark, from, to }] */
export function parts(b) {
  const out = [];
  if (!isJpeg(b)) return out;
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff;) {
    const mark = b[at + 1];
    if (mark === 0xda || mark === 0xd9) break;
    const to = at + 2 + view(b).getUint16(at + 2);
    if (to > b.length) break;
    out.push({ mark, from: at, to });
    at = to;
  }
  return out;
}

const isExif = (b, p) => p.mark === 0xe1 && String.fromCharCode(...b.subarray(p.from + 4, p.from + 8)) === 'Exif';
/** 방향이 적힌 자리에 write(v, at, little) 를 부름 */
function atTurn(piece, use) {
  const v = view(piece);
  const base = 10;
  const little = v.getUint16(base) === 0x4949;
  const at = base + v.getUint32(base + 4, little);
  for (let i = 0; i < v.getUint16(at, little); i += 1) if (v.getUint16(at + 2 + i * 12, little) === 0x0112) use(v, at + 2 + i * 12 + 8, little);
}
/** 찍은 날·장소가 든 토막. 방향은 '바로'로 고쳐 돌려줌 (새 사진은 이미 바로 세워 만들었음). 없으면 null */
export function exifOf(b) {
  const found = parts(b).find((p) => isExif(b, p));
  if (!found) return null;
  const piece = b.slice(found.from, found.to);
  try { atTurn(piece, (v, at, little) => v.setUint16(at, 1, little)); } catch { return null; }
  return piece;
}

const join = (...list) => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
const NOT_INFO = [0xe0, 0xe2, 0xee]; // 앞머리, 색 정보(ICC), 색 바꾸는 법(Adobe) 은 그림에 필요함
/** 그림은 손대지 않고 적힌 정보만 뗀 JPG. 눕혀 찍은 사진은 방향만 남김 */
export function bare(jpeg) {
  const all = parts(jpeg);
  const drop = all.filter((p) => (p.mark >= 0xe0 && p.mark <= 0xef && !NOT_INFO.includes(p.mark)) || p.mark === 0xfe);
  if (!drop.length) return jpeg;
  let turn = 1;
  const exif = all.find((p) => isExif(jpeg, p));
  try { if (exif) atTurn(jpeg.slice(exif.from, exif.to), (v, at, little) => { turn = v.getUint16(at, little); }); } catch { /* 못 읽으면 바로 선 것으로 */ }
  const kept = [];
  let at = 0;
  for (const p of drop) { kept.push(jpeg.subarray(at, p.from)); at = p.to; }
  const plain = join(...kept, jpeg.subarray(at));
  return turn > 1 && turn < 9 ? withExif(plain, Uint8Array.from([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0])) : plain;
}
/** PNG·WebP 에 적힌 정보가 있는지 */
export const hasNotes = (bytes) => /eXIf|EXIF|XMP |adobe\.xmp/.test(new TextDecoder('latin1').decode(bytes));
/** 앞머리(JFIF) 바로 뒤에 정보를 넣음 */
export function withExif(jpeg, piece) {
  const head = parts(jpeg)[0];
  const at = head?.mark === 0xe0 ? head.to : 2;
  return join(jpeg.subarray(0, at), piece, jpeg.subarray(at));
}
/** 인화할 때 몇 cm 로 나올지 */
export function withDpi(jpeg, dpi) {
  const head = parts(jpeg)[0];
  if (head?.mark !== 0xe0) return jpeg;
  const out = jpeg.slice();
  out[head.from + 11] = 1; // 인치
  view(out).setUint16(head.from + 12, dpi);
  view(out).setUint16(head.from + 14, dpi);
  return out;
}
