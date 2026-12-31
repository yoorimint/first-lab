// 넣은 파일들 → 악보 그림들 (사진은 한 장씩, PDF 는 쪽마다)
import { openForView } from '../../pdf/js/libs.js';
import { askPassword } from '../../pdf/js/ui.js';
import { openPhoto, redraw } from '../../shrink/js/open.js';

export const MOST = 10; // 한 번에 읽을 쪽 수
const WIDTH = 1700;
const LONGEST = 2700;
const isPdf = (file) => /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);

/** → { pictures: [canvas], titles: 그림마다 온 파일의 이름, isCut: 뒤가 더 있었음 } */
export async function openFiles(files) {
  const [pictures, titles] = [[], []];
  let isCut = false;
  for (const file of files) {
    if (pictures.length >= MOST) { isCut = true; break; }
    if (isPdf(file)) isCut = (await addPages(file, pictures)) || isCut; else pictures.push(shrunk((await openPhoto(file)).canvas));
    while (titles.length < pictures.length) titles.push(titleOf(file.name));
  }
  return { pictures, titles, isCut };
}
/** 휴대폰이 붙인 이름(IMG_1234)은 곡 이름으로 안 씀 */
const titleOf = (name) => { const plain = name.normalize('NFC').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim(); return /^(?:img|dsc|image|photo|screenshot|kakaotalk|스크린샷|사진|scan|received)?[\s\d()\-.:]*$/i.test(plain) || /^[\da-f-]{16,}$/i.test(plain) ? '' : plain.slice(0, 40); };

function shrunk(canvas) {
  const k = Math.min(1, LONGEST / Math.max(canvas.width, canvas.height));
  return redraw(canvas, Math.round(canvas.width * k), Math.round(canvas.height * k), { white: true });
}

async function addPages(file, pictures) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let view;
  try { view = await openForView(bytes); } catch (e) {
    if (e.name !== 'PasswordException') throw new Error('열 수 없는 PDF 예요. 다른 파일을 넣어 주세요');
    const password = await askPassword(file.name);
    if (!password) throw new Error('암호를 넣어야 열 수 있는 PDF 예요');
    view = await openForView(bytes, password).catch(() => { throw new Error('암호가 맞지 않아요'); });
  }
  let n = 1;
  for (; n <= view.numPages && pictures.length < MOST; n += 1) {
    const page = await view.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(WIDTH / width, LONGEST / height) });
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
    await page.render({ canvas, canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport, background: '#fff' }).promise;
    pictures.push(canvas);
  }
  const isCut = n <= view.numPages;
  await view.loadingTask?.destroy();
  return isCut;
}

/** 글 파일. 옛 메모장 글(EUC-KR)도 읽음 */
export async function readText(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('euc-kr').decode(bytes); }
}
