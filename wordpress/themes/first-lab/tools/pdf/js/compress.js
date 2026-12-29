// 용량 줄이기: 글자는 그대로 두고 안에 든 사진만 알맞은 크기·화질로 다시 저장
import { pdfLib, qpdf, zipLib } from './libs.js';
import { loadLib, saveLib } from './build.js';
import { toPictures } from './effects.js';
import { canvasBytes, tick } from './view.js';

export const LEVEL = {
  light: { side: 2200, quality: 0.82 },
  normal: { side: 1500, quality: 0.7 },
  strong: { side: 1000, quality: 0.5 },
  tiny: { side: 760, quality: 0.35 }, // '정해진 용량에 맞추기'에서만
};

/** 겹겹이 포장된 것(ASCII85 안의 JPEG 등)을 마지막 한 겹만 남기고 풂 → [남은 포장, 내용, 풀이 설정] */
function peel({ dict, contents }, L) {
  const [filter, parms] = ['Filter', 'DecodeParms'].map((k) => dict.lookup(L.PDFName.of(k)));
  if (!(filter instanceof L.PDFArray)) return [filter?.toString(), contents, parms];
  const last = filter.size() - 1;
  const lastParms = parms instanceof L.PDFArray ? parms.lookup(last) : parms;
  if (last <= 0) return [filter.lookup(0)?.toString(), contents, lastParms];
  const outer = dict.clone();
  outer.set(L.PDFName.of('Filter'), dict.context.obj(filter.asArray().slice(0, last)));
  outer.delete(L.PDFName.of('DecodeParms'));
  return [filter.lookup(last).toString(), L.decodePDFRawStream(L.PDFRawStream.of(outer, contents)).decode(), lastParms];
}

/** 사진 조각 → 그릴 수 있는 그림. 색이 특이하거나(CMYK·색인) 모르는 꼴이면 null → 건드리지 않음 */
async function decode(stream, L) {
  const { dict } = stream;
  const num = (k) => dict.lookupMaybe(L.PDFName.of(k), L.PDFNumber)?.asNumber();
  const [width, height] = [num('Width'), num('Height')];
  if (!width || !height || width * height < 40000 || dict.has(L.PDFName.of('Decode')) || dict.has(L.PDFName.of('Mask'))) return null;
  let space = dict.lookup(L.PDFName.of('ColorSpace'));
  if (space instanceof L.PDFArray) {
    if (space.lookup(0)?.toString() !== '/ICCBased') return null;
    space = { 1: '/DeviceGray', 3: '/DeviceRGB' }[space.lookup(1).dict.lookup(L.PDFName.of('N'))?.asNumber()];
  }
  const parts = { '/DeviceGray': 1, '/DeviceRGB': 3 }[space?.toString()];
  if (!parts) return null;
  const [filter, contents, parms] = peel(stream, L);
  if (filter === '/DCTDecode') return createImageBitmap(new Blob([contents], { type: 'image/jpeg' }), { imageOrientation: 'none' }).catch(() => null);
  if (filter !== '/FlateDecode' || num('BitsPerComponent') !== 8) return null;
  if (parms instanceof L.PDFDict && (parms.lookup(L.PDFName.of('Predictor'))?.asNumber() ?? 1) !== 1) return null;
  const { unzlibSync } = await zipLib();
  const raw = unzlibSync(contents);
  if (raw.length < width * height * parts) return null;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = raw[i * parts + (parts === 3 ? c : 0)];
    rgba[i * 4 + 3] = 255;
  }
  return createImageBitmap(new ImageData(rgba, width, height));
}

export async function compress(bytes, { level }, { progress, view }) {
  if (level === 'max') return toPictures(bytes, { dpi: 110, quality: 0.5 }, { progress, view });
  const L = await pdfLib();
  const { side, quality } = LEVEL[level];
  // 먼저 군더더기를 빼고 다시 촘촘히 묶음
  const tidy = await qpdf(bytes, ['--object-streams=generate', '--stream-data=compress', '--decode-level=generalized', '--recompress-flate', '--compression-level=9', 'IN', 'OUT']).catch(() => bytes);
  const doc = await loadLib(tidy);
  const images = doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof L.PDFRawStream && o.dict.lookup(L.PDFName.of('Subtype'))?.toString() === '/Image');
  const masks = new Set(images.map(([, o]) => o.dict.get(L.PDFName.of('SMask'))?.toString()).filter(Boolean)); // 투명도 그림은 그대로
  const canvas = document.createElement('canvas');
  for (const [n, [ref, stream]] of images.entries()) {
    const bitmap = masks.has(ref.toString()) || stream.contents.length < 20000 ? null : await decode(stream, L).catch(() => null);
    if (bitmap) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      [canvas.width, canvas.height] = [Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)];
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const jpg = await canvasBytes(canvas, 'image/jpeg', quality);
      if (jpg.length < stream.contents.length * 0.9) {
        const dict = stream.dict.clone();
        const set = (k, v) => dict.set(L.PDFName.of(k), v);
        set('Width', L.PDFNumber.of(canvas.width)); set('Height', L.PDFNumber.of(canvas.height));
        set('ColorSpace', L.PDFName.of('DeviceRGB')); set('BitsPerComponent', L.PDFNumber.of(8)); set('Filter', L.PDFName.of('DCTDecode'));
        dict.delete(L.PDFName.of('DecodeParms'));
        doc.context.assign(ref, L.PDFRawStream.of(dict, jpg));
      }
    }
    progress((n + 1) / images.length);
    await tick();
  }
  const out = await saveLib(doc);
  return [out, tidy, bytes].reduce((a, b) => (b.length < a.length ? b : a));
}

/** 정해진 용량 이하가 될 때까지 화질을 한 단계씩 낮춤 (덜 흐린 것부터). 끝까지 안 되면 가장 작은 것 */
export async function compressTo(bytes, limit, progress) {
  if (bytes.length <= limit) return bytes;
  const steps = ['light', 'normal', 'strong', 'tiny'];
  let best = bytes;
  for (const [i, level] of steps.entries()) {
    const out = await compress(bytes, { level }, { progress: (ratio) => progress((i + ratio) / steps.length, '용량을 맞추는 중') });
    if (out.length < best.length) best = out;
    if (best.length <= limit) break;
  }
  return best;
}
