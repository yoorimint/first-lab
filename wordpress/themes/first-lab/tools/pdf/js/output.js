// 만든 파일을 기기에 저장하거나 다른 앱(카톡·메일)으로 보냄
export function saveFile({ name, blob }) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const GAP = 800; // 한꺼번에 받으면 앞의 것이 빠지는 브라우저가 있어 사이를 둠 (ms)
export const saveFiles = (files) => files.forEach((file, i) => (i ? setTimeout(saveFile, i * GAP, file) : saveFile(file)));

const asFile = ({ name, blob }) => new File([blob], name, { type: blob.type });
const MAX_SHARE = 10; // 크롬이 한 번에 받는 파일 수
export function canShare(files) {
  try { return files.length <= MAX_SHARE && !!navigator.canShare?.({ files: files.map(asFile) }); } catch { return false; }
}

/** 보냈으면 true, 이용자가 닫았으면 false. 보내기 창을 못 띄우면 파일로 저장 */
export async function shareFiles(files) {
  try {
    await navigator.share({ files: files.map(asFile) });
    return true;
  } catch (e) {
    if (e?.name === 'AbortError') return false;
    saveFiles(files);
    return true;
  }
}

/** 카톡·네이버 앱 안의 화면은 파일 저장을 막는 일이 있음 → 안내용 */
export const isInApp = (agent = navigator.userAgent) => /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(agent);

export const safeName = (text) => String(text).replace(/\.(pdf|jpe?g|png|webp|gif|bmp|heic|avif)$/i, '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^[_.]+|[_.]+$/g, '').slice(0, 80) || '문서';

/** 저장한 파일이 어디 있는지 */
export const savedPlace = (agent = navigator.userAgent) => (/iPhone|iPad/.test(agent) ? "파일 앱의 '다운로드'에 있어요" : /Android/.test(agent) ? "'내 파일' 앱의 '다운로드'에 있어요" : "'다운로드' 폴더에 있어요");
