// 저장: PDF(A4 한 장에 한 쪽), 그림, 글. 맨 위에 바뀐 키를 적은 띠를 붙임
import { FAMILY } from '../../chat/js/paper.js';
import { pdfLib } from '../../pdf/js/libs.js';
import { shapeSheets } from './diagram.js';
import { openScore } from './score.js';
import { handKey, heardKey, isMoved, namesOf } from './song.js';
import { keyName } from './theory.js';

const A4 = { width: 595.28, height: 841.89 };
const EDGE = 17; // 프린터가 못 찍는 가장자리
const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.round(width), height: Math.round(height) });

/** 'A 키 (원래 G)' */
const keyText = (song) => `${keyName(heardKey(song))} 키${song.by ? ` (원래 ${keyName(song.key)})` : ''}`;
/** 'A 키 (원래 G) · 카포 2칸, G 모양' */
export const keyLine = (song) => `${keyText(song)}${song.capo ? ` · 카포 ${song.capo}칸, ${keyName(handKey(song))} 모양` : ''}`;
/** 파일 이름에 붙일 '_A키_카포2' */
export const keyTail = (song) => `_${keyName(heardKey(song)).replace('#', '샵')}키${song.capo ? `_카포${song.capo}` : ''}`;
/** 그림 위에 키와 카포를 적은 띠를 붙인 사본. 카포를 모르고 치면 소리가 달라지므로 크게 */
function withKey(canvas, song, no) {
  const tall = Math.round(canvas.width * 0.042);
  const out = canvasOf(canvas.width, canvas.height + tall);
  const pen = out.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, out.width, out.height);
  pen.drawImage(canvas, 0, tall);
  const [y, edge] = [tall * 0.8, tall * 0.7];
  pen.fillStyle = '#17191e';
  pen.font = `700 ${Math.round(tall * 0.62)}px ${FAMILY}`;
  pen.fillText(`${no ? `${no}. ` : ''}${song.capo ? `카포 ${song.capo}칸, ${keyName(handKey(song))} 모양 · 소리는 ${keyText(song)}` : keyText(song)}`, edge, y);
  if (song.kind === 'sheet' && isMoved(song)) {
    pen.fillStyle = '#5b606b';
    pen.font = `400 ${Math.round(tall * 0.42)}px ${FAMILY}`;
    pen.textAlign = 'right';
    pen.fillText(`코드만 바꾼 악보 (음표와 조표는 ${keyName(song.key)} 키)`, out.width - edge, y);
  }
  return out;
}

/** 곡 하나의 쪽들 [{ canvas, spots: 코드 자리 }]. hasKey: 첫 장에 키를 적음, no: 묶을 때의 차례, player: 운지표도 붙일 악기 */
export async function pagesOf(song, { hasKey = true, no = 0, player = '' } = {}) {
  const { pages } = await openScore(song);
  const all = pages.map(({ canvas, spots }, i) => {
    if (!hasKey || i) return { canvas, spots };
    const out = withKey(canvas, song, no);
    return { canvas: out, spots: spots.map((s) => ({ ...s, y: s.y + out.height - canvas.height })) };
  });
  const names = namesOf(song);
  return player && names.length ? [...all, ...shapeSheets(names, player, { width: 1240, height: 1754, capo: song.capo }).map((canvas) => ({ canvas, spots: [] }))] : all;
}
export const picturesOf = async (song, set) => (await pagesOf(song, set)).map(({ canvas }) => canvas);

export async function pdfOf(pictures, title) {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setLanguage('ko-KR');
  for (const canvas of pictures) {
    const image = await doc.embedJpg(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
    const [w, h] = canvas.width > canvas.height * 1.15 ? [A4.height, A4.width] : [A4.width, A4.height];
    const k = Math.min((w - EDGE * 2) / canvas.width, (h - EDGE * 2) / canvas.height);
    const page = doc.addPage([w, h]);
    page.drawImage(image, { x: (w - canvas.width * k) / 2, y: h - EDGE - canvas.height * k, width: canvas.width * k, height: canvas.height * k });
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
export const toBlob = (canvas, type = 'image/png', quality = undefined) => new Promise((ok, no) => { canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림이 너무 커서 만들지 못했어요'))), type, quality); });
