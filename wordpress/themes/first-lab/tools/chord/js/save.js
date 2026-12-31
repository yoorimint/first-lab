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

/** 'A 키 (원래 G) · 카포 2, G 모양으로' */
export function keyLine(song) {
  if (!isMoved(song) && !song.capo) return `${keyName(song.key)} 키`;
  return `${keyName(heardKey(song))} 키${song.by ? ` (원래 ${keyName(song.key)})` : ''}${song.capo ? ` · 카포 ${song.capo}, ${keyName(handKey(song))} 모양으로` : ''}`;
}
/** 그림 위에 키를 적은 띠를 붙인 사본 */
function withKey(canvas, text) {
  const tall = Math.round(canvas.width * 0.034);
  const out = canvasOf(canvas.width, canvas.height + tall);
  const pen = out.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, out.width, out.height);
  pen.drawImage(canvas, 0, tall);
  pen.fillStyle = '#5b606b';
  pen.font = `600 ${Math.round(tall * 0.58)}px ${FAMILY}`;
  pen.textAlign = 'right';
  pen.fillText(text, out.width - tall * 0.8, tall * 0.85);
  return out;
}

/** 곡 하나의 그림들. hasKey: 첫 장에 키를 적음, player: 운지표도 붙일 악기 */
export async function picturesOf(song, { hasKey = true, player = '' } = {}) {
  const { pages } = await openScore(song);
  const all = pages.map(({ canvas }, i) => (hasKey && i === 0 ? withKey(canvas, keyLine(song)) : canvas));
  const names = namesOf(song);
  return player && names.length ? [...all, ...shapeSheets(names, player, { width: 1240, height: 1754 })] : all;
}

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
