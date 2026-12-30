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

/** 찍은 날·장소가 든 토막. 방향은 '바로'로 고쳐 돌려줌 (새 사진은 이미 바로 세워 만들었음). 없으면 null */
export function exifOf(b) {
  const found = parts(b).find((p) => p.mark === 0xe1 && String.fromCharCode(...b.subarray(p.from + 4, p.from + 8)) === 'Exif');
  if (!found) return null;
  const piece = b.slice(found.from, found.to);
  const v = view(piece);
  const base = 10;
  try {
    const little = v.getUint16(base) === 0x4949;
    const at = base + v.getUint32(base + 4, little);
    for (let i = 0; i < v.getUint16(at, little); i += 1) if (v.getUint16(at + 2 + i * 12, little) === 0x0112) v.setUint16(at + 2 + i * 12 + 8, 1, little);
  } catch { return null; }
  return piece;
}

const join = (...list) => { const out = new Uint8Array(list.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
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
