// 만든 파일을 기기에 저장하거나 다른 앱(카톡·메일)으로 보냄
export function saveFile({ name, blob }) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const asFile = ({ name, blob }) => new File([blob], name, { type: blob.type });
export function canShare(file) {
  try { return !!navigator.canShare?.({ files: [asFile(file)] }); } catch { return false; }
}

/** 보냈으면 true, 이용자가 닫았으면 false. 보내기 창을 못 띄우면 파일로 저장 */
export async function shareFile(file) {
  try {
    await navigator.share({ files: [asFile(file)] });
    return true;
  } catch (e) {
    if (e?.name === 'AbortError') return false;
    saveFile(file);
    return true;
  }
}

/** 카톡·네이버 앱 안의 화면은 파일 저장을 막는 일이 있음 → 안내용 */
export const isInApp = (agent = navigator.userAgent) => /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(agent);

export const safeName = (text) => String(text).replace(/\.(pdf|jpe?g|png|webp|gif|bmp|heic|avif)$/i, '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || '문서';
