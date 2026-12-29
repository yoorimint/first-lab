// 파일 열기와 화면에 그리기
import { openForView, pdfLib, qpdf } from './libs.js';
import { drawMarks } from './marks.js';

const MAX_PIXELS = 16e6; // 아이폰 사파리 캔버스 한도
let lastId = 0;
export const newId = () => `p${++lastId}`;

/** 화면이 멈춰 보이지 않게 숨 돌리기 */
export const tick = () => new Promise((ok) => { setTimeout(ok, 0); });

export const canvasBlob = (canvas, type, quality) => new Promise((ok, no) => {
  canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림을 만들지 못했어요. 쪽 수를 줄여서 해 보세요'))), type, quality);
});
export const canvasBytes = async (...args) => new Uint8Array(await (await canvasBlob(...args)).arrayBuffer());

/** 쪽 하나를 캔버스에. width(픽셀) 나 dpi 로 크기를 정함. page: {index, rotate} */
export async function renderPage(source, page, { width, dpi, marks = [], canvas = document.createElement('canvas'), alive = () => true } = {}) {
  const pdfPage = await source.view.getPage(page.index + 1);
  const rotation = (pdfPage.rotate + page.rotate) % 360;
  const base = pdfPage.getViewport({ scale: 1, rotation });
  const want = width ? width / base.width : dpi / 72;
  const viewport = pdfPage.getViewport({ scale: Math.min(want, Math.sqrt(MAX_PIXELS / (base.width * base.height))), rotation });
  if (!alive()) return null;
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await pdfPage.render({ canvas, viewport, background: '#fff' }).promise;
  drawMarks(canvas.getContext('2d'), viewport.transform, marks);
  canvas.viewport = viewport;
  return canvas;
}

/* ---------- 열기 ---------- */
export class NeedPassword extends Error {}

async function toSource(bytes, name) {
  const view = await openForView(bytes);
  return { id: newId(), name, bytes, view, count: view.numPages };
}

/** PDF 바이트 → 원본. 암호가 있으면 풀어서 담고(password 없거나 틀리면 NeedPassword), 깨졌으면 고쳐 봄 */
export async function openPdf(bytes, name, password) {
  const text = new TextDecoder('latin1').decode(bytes);
  if (text.includes('/Encrypt')) {
    try {
      const open = await qpdf(bytes, [`--password=${password ?? ''}`, '--decrypt', 'IN', 'OUT']);
      return { ...await toSource(open, name), locked: true, note: password === undefined ? '인쇄나 편집이 제한된 파일이에요. 저장하면 제한 없는 새 PDF가 되니, 고쳐도 되는 문서인지 확인하세요' : '암호를 풀었어요. 저장하면 암호 없는 PDF가 돼요' };
    } catch {
      const wrong = await openForView(bytes, password).then((v) => v.loadingTask.destroy(), (e) => e.name === 'PasswordException');
      if (wrong) throw new NeedPassword(password === undefined ? '' : '암호가 맞지 않아요');
    }
  }
  try {
    const source = await toSource(bytes, name);
    await (await pdfLib()).PDFDocument.load(bytes, { updateMetadata: false }).then((doc) => { if (doc.getPageCount() !== source.count) throw new Error(); });
    return source;
  } catch {
    const fixed = await qpdf(bytes, ['IN', 'OUT']).then((b) => toSource(b, name), () => null) ?? await rescue(bytes, name).catch(() => null);
    if (!fixed) throw new Error(`${name}: 열 수 없는 PDF예요. 파일이 깨졌을 수 있어요`);
    return { ...fixed, note: '깨진 곳이 있는 파일이라 고쳐서 열었어요. 빠진 내용이 없는지 확인하세요' };
  }
}

/** 구조는 못 고쳐도 화면에는 그려지는 파일: 쪽마다 그림으로 살림 */
async function rescue(bytes, name) {
  const view = await openForView(bytes);
  const doc = await (await pdfLib()).PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i < view.numPages; i++) {
    const canvas = await renderPage({ view }, { index: i, rotate: 0 }, { dpi: 200 });
    const [w, h] = [canvas.viewport.width / canvas.viewport.scale, canvas.viewport.height / canvas.viewport.scale];
    doc.addPage([w, h]).drawImage(await doc.embedJpg(await canvasBytes(canvas, 'image/jpeg', 0.88)), { x: 0, y: 0, width: w, height: h });
  }
  return toSource(await doc.save(), name);
}

/** JPEG 이 세워 찍은 사진인지 (EXIF 방향 1~8) */
export function jpegOrientation(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 4 < v.byteLength && v.getUint8(at) === 0xff) {
    const [marker, size] = [v.getUint8(at + 1), v.getUint16(at + 2)];
    if (marker === 0xe1 && v.getUint32(at + 4) === 0x45786966) {
      const tiff = at + 10;
      const little = v.getUint16(tiff) === 0x4949;
      const ifd = tiff + v.getUint32(tiff + 4, little);
      for (let i = 0; i < v.getUint16(ifd, little); i++) {
        if (v.getUint16(ifd + 2 + i * 12, little) === 0x0112) return v.getUint16(ifd + 10 + i * 12, little);
      }
      return 1;
    }
    if (marker === 0xda) break;
    at += 2 + size;
  }
  return 1;
}

const A4 = [595.28, 841.89];

/** 사진 → 한 쪽 PDF. 비율 그대로, A4 안에 드는 크기. JPEG 은 화질을 건드리지 않고 그대로 담음 */
export async function openImage(file) {
  const { PDFDocument, degrees } = await pdfLib();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await PDFDocument.create({ updateMetadata: false });
  let img;
  let turn = 0;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const way = (() => { try { return jpegOrientation(bytes); } catch { return 1; } })();
    turn = { 1: 0, 3: 180, 6: 90, 8: 270 }[way];
    if (turn !== undefined) img = await doc.embedJpg(bytes).catch(() => null);
  }
  if (!img) {
    turn = 0;
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name}: 이 브라우저가 열 수 없는 사진이에요. JPG나 PNG로 바꿔 넣어 주세요`); });
    const canvas = document.createElement('canvas');
    const fit = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    [canvas.width, canvas.height] = [Math.round(bitmap.width * fit), Math.round(bitmap.height * fit)];
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // 투명한 곳은 흰 종이로
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const flat = file.type === 'image/png' && canvas.width * canvas.height < 3e6; // 화면 갈무리는 글자가 번지지 않게 PNG 로
    img = flat ? await doc.embedPng(await canvasBytes(canvas, 'image/png')) : await doc.embedJpg(await canvasBytes(canvas, 'image/jpeg', 0.92));
  }
  const [long, short] = [Math.max(img.width, img.height), Math.min(img.width, img.height)];
  const scale = Math.min(A4[1] / long, A4[0] / short);
  const page = doc.addPage([img.width * scale, img.height * scale]);
  page.drawImage(img, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  page.setRotation(degrees(turn));
  return toSource(await doc.save(), file.name);
}

export async function blankSource(width, height) {
  const doc = await (await pdfLib()).PDFDocument.create({ updateMetadata: false });
  doc.addPage([width, height]);
  return toSource(await doc.save(), '빈 쪽');
}
