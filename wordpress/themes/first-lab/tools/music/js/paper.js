// 악보 → A4 쪽 그림 → PDF·PNG
import { pdfLib } from '../../pdf/js/libs.js';
import { draw } from './draw.js';

const A4 = { width: 595.28, height: 841.89 };
// 종이마다 크기·옆 여백 (pt), 1pt 를 몇 점으로, 악보 한 줄의 너비 후보 (그림 단위, 작을수록 음표가 큼), 쪽이 이보다 적으면 그 너비로. even: 장마다 고르게
const PAPERS = {
  print: { ...A4, side: 36, dots: 250 / 72, widths: [640, 760, 900], most: 1 },
  phone: { width: A4.width, height: A4.width * 1.9, side: 20, dots: 150 / 72, widths: [400, 520, 680], most: 6, even: true }, // 휴대폰 화면만 한 그림
};
const TOP = 40; // 위아래 여백 (pt)
const [TITLE, BETWEEN] = [42, 6]; // 제목 높이, 줄 사이 (pt)
const SHADES = 16;
const LONG = 40; // 마디. 이보다 긴 곡은 인쇄할 때 작은 음표로

/** 쪽마다 캔버스. title 은 첫 쪽 위에 크게. 정한 쪽 수 안에 들어가는 가장 큰 음표로. kind: print(A4) 또는 phone(휴대폰에서 볼 그림) */
export async function pagesOf(score, { title, names, words, kind = 'print' }) {
  const paper = PAPERS[kind];
  const long = kind === 'print' && score.staves[0].bars.length > LONG;
  for (const width of paper.widths.slice(long ? -1 : 0)) {
    const lines = await linesOf(score, { width, names, words });
    if (width === paper.widths.at(-1) || roomOf(lines, title, paper) <= (paper.height - TOP * 2) * paper.most) return layOut(lines, title, paper);
  }
}

async function linesOf(score, { width, names, words }) {
  const box = Object.assign(document.createElement('div'), { style: `position:absolute;left:-9999px;width:${width + 8}px;color:#000` });
  document.body.append(box);
  try {
    await draw(score, box, { width, names, words });
    return await Promise.all([...box.querySelectorAll('svg')].map(toImage));
  } finally { box.remove(); }
}
const scaleOf = ([{ width }], paper) => (paper.width - paper.side * 2) / width;
const roomOf = (lines, title, paper) => (title ? TITLE : 0) + lines.reduce((a, l) => a + l.height * scaleOf(lines, paper) + BETWEEN, 0);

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

/** 마지막 장에 한두 줄만 남지 않게, 장마다 비슷한 만큼 들어가는 높이 */
function evenHeight(lines, title, paper) {
  const room = roomOf(lines, title, paper);
  const pages = Math.ceil(room / ((paper.height - TOP * 2) * 1.2));
  const tallest = Math.max(...lines.map((l) => l.height)) * scaleOf(lines, paper) + BETWEEN;
  return room / pages + (pages > 1 ? tallest : 0) + TOP * 2;
}

function layOut(lines, title, paper) {
  const { width: across, side, dots } = paper;
  const scale = scaleOf(lines, paper);
  const down = paper.even ? evenHeight(lines, title, paper) : paper.height;
  const pages = [];
  let ctx;
  let y;
  const open = () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(across * dots), height: Math.round(down * dots) });
    ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dots, dots);
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    pages.push(canvas);
    y = TOP;
  };
  open();
  if (title) {
    let size = 24;
    do { ctx.font = `700 ${size}px "IBM Plex Sans KR","Noto Sans KR","Malgun Gothic",sans-serif`; size -= 1; } while (size > 9 && ctx.measureText(title).width > across - side * 2);
    ctx.fillText(title, across / 2, y + 22);
    y += TITLE;
  }
  for (const { image, width, height } of lines) {
    if (y + height * scale > down - TOP && y > TOP) open();
    ctx.drawImage(image, side, y, width * scale, height * scale);
    y += height * scale + BETWEEN;
  }
  pages.at(-1).used = Math.min(pages.at(-1).height, Math.round((y + TOP - BETWEEN) * dots)); // 여기까지만 그려졌음
  if (pages.length > 1) pages.forEach((p, i) => { const c = p.getContext('2d'); c.font = '10px sans-serif'; c.fillText(`${i + 1}/${pages.length}`, across / 2, (p.used ?? p.height) / dots - 20); });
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

/** 아래 빈 종이를 잘라 냄 (카톡으로 보낼 그림) */
export function trim(canvas) {
  if (!canvas.used || canvas.used === canvas.height) return canvas;
  const cut = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.used });
  cut.getContext('2d').drawImage(canvas, 0, 0);
  return cut;
}

export const toPng = (canvas) => new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
