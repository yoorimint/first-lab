// 악보 → A4 쪽 그림 → PDF·PNG
import { pdfLib } from '../../pdf/js/libs.js';
import { draw } from './draw.js';

const A4 = { width: 595.28, height: 841.89 };
const DOTS = 250 / 72; // 1pt 를 몇 점으로 (250dpi)
const [SIDE, TOP] = [36, 40]; // 여백 (pt)
const WIDE = 900; // 악보 한 줄의 너비 (그림 단위)
const SHADES = 16;

/** 쪽마다 캔버스. title 은 첫 쪽 위에 크게 */
export async function pagesOf(score, { title, names }) {
  const box = Object.assign(document.createElement('div'), { style: `position:absolute;left:-9999px;width:${WIDE + 8}px;color:#000` });
  document.body.append(box);
  try {
    await draw(score, box, { width: WIDE, names });
    const lines = await Promise.all([...box.querySelectorAll('svg')].map(toImage));
    return layOut(lines, title);
  } finally { box.remove(); }
}

function toImage(svg) {
  const [width, height] = [Number(svg.getAttribute('width')), Number(svg.getAttribute('height'))];
  const copy = svg.cloneNode(true);
  copy.setAttribute('color', '#000');
  // 크게 그려야 또렷함
  copy.setAttribute('width', width * 3);
  copy.setAttribute('height', height * 3);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  return new Promise((ok, no) => {
    const image = Object.assign(new Image(), { onload: () => { URL.revokeObjectURL(url); ok({ image, width, height }); }, onerror: () => no(new Error('악보를 그리지 못했어요. 다시 해 주세요')) });
    image.src = url;
  });
}

function layOut(lines, title) {
  const scale = (A4.width - SIDE * 2) / (WIDE + 8);
  const pages = [];
  let ctx;
  let y;
  const open = () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(A4.width * DOTS), height: Math.round(A4.height * DOTS) });
    ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(DOTS, DOTS);
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    pages.push(canvas);
    y = TOP;
  };
  open();
  if (title) {
    let size = 24;
    do { ctx.font = `700 ${size}px "IBM Plex Sans KR","Noto Sans KR","Malgun Gothic",sans-serif`; size -= 1; } while (size > 9 && ctx.measureText(title).width > A4.width - SIDE * 2);
    ctx.fillText(title, A4.width / 2, y + 22);
    y += 42;
  }
  for (const { image, width, height } of lines) {
    if (y + height * scale > A4.height - TOP && y > TOP) open();
    ctx.drawImage(image, SIDE, y, width * scale, height * scale);
    y += height * scale + 6;
  }
  if (pages.length > 1) pages.forEach((p, i) => { const c = p.getContext('2d'); c.font = '10px sans-serif'; c.fillText(`${i + 1}/${pages.length}`, A4.width / 2, A4.height - 20); });
  return pages;
}

/** 검정 16단계로 줄여 담음 (한 쪽에 0.1MB 안팎) */
export async function toPdf(pages, title) {
  const L = await pdfLib();
  const doc = await L.PDFDocument.create();
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setLanguage('ko-KR');
  for (const canvas of pages) {
    const { width, height } = canvas;
    const image = doc.context.flateStream(grays(canvas.getContext('2d').getImageData(0, 0, width, height)), { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: 4, ColorSpace: 'DeviceGray' });
    const page = doc.addPage([A4.width, A4.height]);
    page.node.set(L.PDFName.of('Resources'), doc.context.obj({ XObject: { Im1: doc.context.register(image) } }));
    page.node.set(L.PDFName.of('Contents'), doc.context.register(doc.context.flateStream(`q ${A4.width} 0 0 ${A4.height} 0 0 cm /Im1 Do Q`)));
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

/** 두 점을 한 바이트에 */
export function grays({ data, width, height }) {
  const line = Math.ceil(width / 2);
  const out = new Uint8Array(line * height);
  for (let i = 0; i < width * height; i += 1) {
    const level = Math.round((data[i * 4] / 255) * (SHADES - 1));
    const x = i % width;
    out[Math.floor(i / width) * line + (x >> 1)] |= x % 2 ? level : level << 4;
  }
  return out;
}

export const toPng = (canvas) => new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
