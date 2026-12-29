// 완성된 문서를 파일로 만들고, 기기에 저장하거나 다른 앱(카톡·메일)으로 보냄
import { makePdf } from './pdf.js';

const toBlob = (canvas, type, quality) => new Promise((ok, no) => {
  canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림을 만들지 못했어요'))), type, quality);
});

export async function pdfBlob(canvases) {
  const pages = [];
  for (const canvas of canvases) {
    const jpeg = await toBlob(canvas, 'image/jpeg', 0.93);
    pages.push({ bytes: new Uint8Array(await jpeg.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  return new Blob([makePdf(pages)], { type: 'application/pdf' });
}

/** 여러 쪽이면 세로로 이어 붙인 사진 한 장 (카톡으로 보내기 쉽게) */
export async function pngBlob(canvases) {
  if (canvases.length === 1) return toBlob(canvases[0], 'image/png');
  const all = document.createElement('canvas');
  all.width = canvases[0].width;
  all.height = canvases.reduce((acc, c) => acc + c.height, 0);
  const ctx = all.getContext('2d');
  let y = 0;
  for (const c of canvases) { ctx.drawImage(c, 0, y); y += c.height; }
  return toBlob(all, 'image/png');
}

export function saveFile(filename, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

/** 이 기기에서 파일을 다른 앱으로 보낼 수 있나 (휴대폰 브라우저 대부분, PC 일부) */
export function canShareFiles() {
  try { return !!navigator.canShare?.({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; }
}

/** 보내기 창을 띄움. 보냈으면 true, 사용자가 닫았으면 false. 창을 못 띄우는 기기면 파일로 저장하고 true */
export async function shareFile(filename, blob) {
  try {
    await navigator.share({ files: [new File([blob], filename, { type: blob.type })] });
    return true;
  } catch (e) {
    if (e?.name === 'AbortError') return false;
    saveFile(filename, blob);
    return true;
  }
}

/** 카톡·네이버 앱 같은 앱 안의 화면은 파일 저장을 막는 일이 있음 → 안내용 */
export const isInApp = (agent = navigator.userAgent) => /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(agent);

export const safeName = (text) => String(text).replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);

/** 저장한 파일이 어디 있는지 */
export const savedPlace = (agent = navigator.userAgent) => (/iPhone|iPad/.test(agent) ? "파일 앱의 '다운로드'에 있어요" : /Android/.test(agent) ? "'내 파일' 앱의 '다운로드'에 있어요" : "'다운로드' 폴더에 있어요");
