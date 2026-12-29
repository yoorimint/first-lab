// 쪽 위에 얹는 것(글자·서명·형광펜·가리기 …). 자리는 PDF 좌표(왼쪽 아래가 0, 단위 pt)로 적어 둬서 쪽을 돌리거나 순서를 바꿔도 따라간다.
// { id, type, cx, cy, w, h, angle, … }  cx·cy 가운데, angle 얹을 때 쪽이 돌아가 있던 각도(반시계)
import { pdfLib } from './libs.js';

export const SOLID = new Set(['redact']); // 저장할 때 쪽을 그림으로 바꿔 밑에 있던 글자까지 없애는 것
const FONT = '"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

const measure = () => (measure.ctx ??= document.createElement('canvas').getContext('2d'));
export const fontOf = (mark, size = mark.size) => `${mark.bold ? 700 : 400} ${size}px ${FONT}`;

/** 글자 크기에 맞춰 상자 크기를 다시 잼 */
export function fitText(mark) {
  const ctx = measure();
  ctx.font = fontOf(mark, 100);
  const lines = (mark.text || ' ').split('\n');
  mark.w = Math.max(mark.size * 0.5, ...lines.map((l) => ctx.measureText(l).width * mark.size / 100)) + mark.size * 0.1;
  if (mark.cover) mark.w = Math.max(mark.w, mark.coverW); // 덮을 원래 글자보다 좁아지지 않게
  mark.h = lines.length * mark.size * 1.3;
  return mark;
}

/** 가운데가 0,0 이고 아래로 갈수록 y 가 커지는 자리에 그린다 (화면·저장이 같은 코드). bare: 덮는 바탕은 빼고 */
export function paintMark(ctx, m, bare = false) {
  const [x, y] = [-m.w / 2, -m.h / 2];
  ctx.lineCap = ctx.lineJoin = 'round';
  if (m.type === 'text') {
    if (m.cover && !bare) { ctx.fillStyle = m.cover; ctx.fillRect(x, y, m.w, m.h); }
    ctx.fillStyle = m.color;
    ctx.font = fontOf(m);
    ctx.textBaseline = 'middle';
    m.text.split('\n').forEach((line, i) => ctx.fillText(line, x + m.size * 0.05, y + m.size * 1.3 * (i + 0.5)));
  } else if (m.type === 'image') {
    ctx.drawImage(m.image, x, y, m.w, m.h);
  } else if (m.type === 'highlight') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = m.color;
    ctx.fillRect(x, y, m.w, m.h);
  } else if (m.type === 'redact') {
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, m.w, m.h);
  } else if (m.type === 'box') {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = m.line;
    ctx.strokeRect(x, y, m.w, m.h);
  } else if (m.type === 'check') {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = m.w * 0.14;
    ctx.beginPath();
    ctx.moveTo(x + m.w * 0.12, y + m.h * 0.55); ctx.lineTo(x + m.w * 0.4, y + m.h * 0.82); ctx.lineTo(x + m.w * 0.9, y + m.h * 0.18);
    ctx.stroke();
  } else if (m.type === 'ink') {
    ctx.strokeStyle = m.color;
    ctx.lineWidth = m.line;
    ctx.beginPath();
    m.points.forEach(([px, py], i) => ctx[i ? 'lineTo' : 'moveTo'](x + px * m.w, y + py * m.h));
    ctx.stroke();
  }
}

/** matrix: PDF 좌표 → 캔버스 (pdf.js viewport.transform) */
export function drawMarks(ctx, matrix, marks) {
  for (const m of marks) {
    ctx.save();
    ctx.transform(...matrix);
    ctx.translate(m.cx, m.cy);
    ctx.rotate(m.angle * Math.PI / 180);
    ctx.scale(1, -1);
    paintMark(ctx, m);
    ctx.restore();
  }
}

/** 저장용: 얹은 것 하나하나를 투명 그림으로 만들어 PDF 쪽에 붙임 */
export async function stampMarks(doc, page, marks) {
  const { degrees, rgb, BlendMode } = await pdfLib();
  for (const m of marks) {
    const pad = (m.line ?? 0) / 2 + 1; // 테두리 굵기가 잘리지 않게
    const [w, h] = [m.w + pad * 2, m.h + pad * 2];
    const scale = Math.min(m.type === 'image' ? Math.max(m.image.width / m.w, 2) : 4, 4000 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.translate(w / 2, h / 2);
    paintMark(ctx, m, true);
    const png = await doc.embedPng(await (await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); })).arrayBuffer());
    const a = m.angle * Math.PI / 180;
    const place = (bw, bh) => ({
      x: m.cx - (bw / 2) * Math.cos(a) + (bh / 2) * Math.sin(a),
      y: m.cy - (bw / 2) * Math.sin(a) - (bh / 2) * Math.cos(a),
      width: bw, height: bh, rotate: degrees(m.angle),
    });
    if (m.cover) page.drawRectangle({ ...place(m.w, m.h), color: rgb(...[1, 3, 5].map((i) => parseInt(m.cover.slice(i, i + 2), 16) / 255)) }); // 그림으로 덮으면 가장자리에 줄이 비침
    page.drawImage(png, {
      ...place(w, h),
      ...(m.type === 'highlight' ? { blendMode: BlendMode.Multiply } : {}),
    });
  }
}
