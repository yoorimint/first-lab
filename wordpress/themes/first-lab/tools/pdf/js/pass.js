// 한 도구에서 하던 파일을 다른 도구로 넘겨, 그 화면이 열리면서 바로 이어지게 함
import { shelf } from './shelf.js';

const SIGN = '#pass';
const box = shelf('fl-pass', 'file');

/** 파일을 두고 그 도구로 감. 못 넣는 브라우저면 도구만 열림 */
export async function passTo(slug, file) {
  await box.put({ file });
  location.href = `/${slug}/${SIGN}`;
}
/** 넘어온 파일. 없으면 null. 새로고침해도 또 시작하지 않게 한 번만 */
export async function passed() {
  if (location.hash !== SIGN) return null;
  history.replaceState(null, '', location.pathname + location.search);
  const file = await box.get('file');
  box.clear();
  return file ?? null;
}
