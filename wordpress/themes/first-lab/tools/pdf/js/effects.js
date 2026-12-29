// 문서 전체를 바꿔 새 PDF 로 만드는 일. (bytes, 값, {only, view, progress}) → 새 bytes
// only: 바꿀 쪽 번호 Set (없으면 전부), view: 화면용 원본, progress(0~1)
import { pdfLib, zipLib } from './libs.js';
import { flattenAnnots, loadLib, saveLib } from './build.js';
import { paintMark, fitText } from './marks.js';
import { canvasBytes, renderPage, tick } from './view.js';

export const A4 = [595.28, 841.89];

/** 보이는 네모(자른 영역)와 돌아간 각도 → 눈에 보이는 크기, 그리고 '보이는 자리' → 'PDF 자리' 바꾸기 */
export function pageView(page) {
  const box = page.getCropBox();
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  const [w, h] = turn % 180 ? [box.height, box.width] : [box.width, box.height];
  const at = (x, y) => { // x·y: 보이는 화면의 왼쪽 아래 기준
    const [px, py] = { 0: [x, y], 90: [box.width - y, x], 180: [box.width - x, box.height - y], 270: [y, box.height - x] }[turn];
    return [box.x + px, box.y + py];
  };
  return { w, h, turn, at };
}

/* ---------- 쪽번호 · 워터마크 ---------- */
const NUMBER = { plain: (n) => `${n}`, dash: (n) => `- ${n} -`, total: (n, all) => `${n} / ${all}` };
export const numberText = (style, n, all) => NUMBER[style](n, all);

export async function addNumbers(bytes, { style, place, start, size, skipFirst }, { only }) {
  const { StandardFonts, degrees, rgb } = await pdfLib();
  const doc = await loadLib(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const targets = pages.map((p, i) => [p, i]).filter(([, i]) => (!only || only.has(i)) && !(skipFirst && i === 0));
  const last = start + targets.length - 1;
  targets.forEach(([page], order) => {
    const { w, h, turn, at } = pageView(page);
    const text = numberText(style, start + order, last);
    const width = font.widthOfTextAtSize(text, size);
    const margin = Math.min(28, h * 0.04);
    const x = { left: margin * 1.4, center: (w - width) / 2, right: w - margin * 1.4 - width }[place.split('-')[1]];
    const y = place.startsWith('top') ? h - margin - size * 0.7 : margin;
    const [px, py] = at(x, y);
    page.drawText(text, { x: px, y: py, size, font, color: rgb(0.15, 0.15, 0.15), rotate: degrees(turn) });
  });
  return saveLib(doc);
}

export async function addWatermark(bytes, { text, layout, color, opacity }, { only }) {
  const { degrees } = await pdfLib();
  const doc = await loadLib(bytes);
  const mark = fitText({ type: 'text', text, size: 100, bold: true, color });
  const canvas = document.createElement('canvas');
  const scale = Math.min(3, 3000 / mark.w);
  [canvas.width, canvas.height] = [Math.ceil(mark.w * scale), Math.ceil(mark.h * scale)];
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(mark.w / 2, mark.h / 2);
  paintMark(ctx, mark);
  const png = await doc.embedPng(await canvasBytes(canvas, 'image/png'));
  doc.getPages().forEach((page, i) => {
    if (only && !only.has(i)) return;
    const { w, h, turn, at } = pageView(page);
    const lean = layout === 'straight' ? 0 : Math.atan2(h, w); // 대각선
    const width = layout === 'tile' ? Math.min(w, h) * 0.34 : Math.min((layout === 'straight' ? w : Math.hypot(w, h)) * 0.72, mark.w * (h * 0.22 / mark.h));
    const height = width * mark.h / mark.w;
    const spots = layout === 'tile' ? [1, 3, 5, 7].flatMap((r) => [1, 3, 5].map((c) => [w * c / 6, h * r / 8])) : [[w / 2, h / 2]];
    const angle = layout === 'tile' ? Math.PI / 6 : lean;
    for (const [cx, cy] of spots) {
      const [x, y] = at(cx - (width / 2) * Math.cos(angle) + (height / 2) * Math.sin(angle), cy - (width / 2) * Math.sin(angle) - (height / 2) * Math.cos(angle));
      page.drawImage(png, { x, y, width, height, opacity, rotate: degrees(turn + angle * 180 / Math.PI) });
    }
  });
  return saveLib(doc);
}

/* ---------- 종이 배치 ---------- */
/** 원본 쪽을 새 종이의 네모 안에 비율 그대로 가운데 맞춰 그림 (돌아간 쪽도 보이는 대로) */
function placePage(sheet, embedded, view, box) {
  const scale = Math.min(box.w / view.w, box.h / view.h);
  const [w, h] = [view.w * scale, view.h * scale];
  const [left, bottom] = [box.x + (box.w - w) / 2, box.y + (box.h - h) / 2];
  const [x, y] = { 0: [left, bottom], 90: [left, bottom + h], 180: [left + w, bottom + h], 270: [left + w, bottom] }[view.turn];
  return { x, y, xScale: scale, yScale: scale, rotate: -view.turn, embedded, sheet };
}

async function relayout(bytes, plan) {
  const { PDFDocument, degrees, rgb } = await pdfLib();
  const from = await loadLib(bytes);
  for (const page of from.getPages()) await flattenAnnots(from, page);
  const clean = await loadLib(await saveLib(from)); // 굳힌 내용까지 담아 다시 읽음
  const pages = clean.getPages();
  const doc = await PDFDocument.create({ updateMetadata: false });
  const embedded = await doc.embedPages(pages, pages.map((p) => { const b = p.getCropBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; }));
  const put = (sheet, i, box) => {
    const spot = placePage(sheet, embedded[i], pageView(pages[i]), box);
    sheet.drawPage(embedded[i], { x: spot.x, y: spot.y, xScale: spot.xScale, yScale: spot.yScale, rotate: degrees(spot.rotate) });
  };
  plan(doc, pages.map(pageView), put, rgb);
  return saveLib(doc);
}

export const fitA4 = (bytes, { margin }, { only }) => relayout(bytes, (doc, views, put) => {
  views.forEach((v, i) => {
    if (only && !only.has(i)) { put(doc.addPage([v.w, v.h]), i, { x: 0, y: 0, w: v.w, h: v.h }); return; }
    const [w, h] = v.w > v.h ? [A4[1], A4[0]] : A4;
    put(doc.addPage([w, h]), i, { x: margin, y: margin, w: w - margin * 2, h: h - margin * 2 });
  });
});

export const GRID = { 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] };
export const manyUp = (bytes, { count, border }) => relayout(bytes, (doc, views, put, rgb) => {
  const wide = views[0].w > views[0].h;
  let [cols, rows] = GRID[count];
  let [w, h] = A4;
  if (count === 2 ? !wide : wide) { [w, h] = [h, w]; if (count === 2 || count === 6) [cols, rows] = [rows, cols]; } // 세로 2쪽은 가로 종이에 나란히
  const [pad, gap] = [18, 10];
  const [cw, ch] = [(w - pad * 2 - gap * (cols - 1)) / cols, (h - pad * 2 - gap * (rows - 1)) / rows];
  let sheet;
  views.forEach((_, i) => {
    const spot = i % count;
    if (!spot) sheet = doc.addPage([w, h]);
    const box = { x: pad + (spot % cols) * (cw + gap), y: h - pad - ch - Math.floor(spot / cols) * (ch + gap), w: cw, h: ch };
    put(sheet, i, box);
    if (border) sheet.drawRectangle({ x: box.x, y: box.y, width: cw, height: ch, borderWidth: 0.6, borderColor: rgb(0.6, 0.6, 0.6) });
  });
});

/** 보이는 네모(왼·위·너비·높이 비율)만 남기도록 자름 */
function cropTo(page, { x, y, w, h }) {
  const v = pageView(page);
  const [a, b] = [v.at(x * v.w, (1 - y - h) * v.h), v.at((x + w) * v.w, (1 - y) * v.h)];
  page.setCropBox(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
}

/** 그림에서 내용이 있는 네모 (비율). 빈 쪽이면 null. ink: 어두운 점 비율 */
export function contentBox(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  let [x0, y0, x1, y1, ink] = [width, height, -1, -1, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i] + data[i + 1] + data[i + 2] < 660) { ink++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return x1 < 0 ? null : { x: x0 / width, y: y0 / height, w: (x1 - x0 + 1) / width, h: (y1 - y0 + 1) / height, ink: ink / (width * height) };
}

export async function cropMargins(bytes, { keep }, { only, view, progress }) {
  const doc = await loadLib(bytes);
  for (const [i, page] of doc.getPages().entries()) {
    if (only && !only.has(i)) continue;
    const canvas = await renderPage({ view }, { index: i, rotate: 0 }, { width: 500 });
    const box = contentBox(canvas);
    if (box) {
      const [px, py] = [keep / pageView(page).w, keep / pageView(page).h];
      const [x, y] = [Math.max(0, box.x - px), Math.max(0, box.y - py)];
      cropTo(page, { x, y, w: Math.min(1, box.x + box.w + px) - x, h: Math.min(1, box.y + box.h + py) - y });
    }
    progress((i + 1) / doc.getPageCount());
  }
  return saveLib(doc);
}

/** 펼친 책을 스캔한 쪽을 둘로 */
export async function halve(bytes, { way }, { only }) {
  const { PDFPage } = await pdfLib();
  const doc = await loadLib(bytes);
  const pages = doc.getPages();
  for (let i = pages.length - 1; i >= 0; i--) {
    if (only && !only.has(i)) continue;
    const leaf = pages[i].node.clone();
    const second = PDFPage.of(leaf, doc.context.register(leaf), doc);
    for (const key of ['MediaBox', 'CropBox', 'Rotate']) { // 복제한 쪽이 앞쪽 값을 같이 쓰지 않게
      const { PDFName } = await pdfLib();
      const value = pages[i].node.getInheritableAttribute(PDFName.of(key));
      if (value) leaf.set(PDFName.of(key), value.clone ? value.clone(doc.context) : value);
    }
    const [a, b] = way === 'side' ? [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] : [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }];
    cropTo(second, b);
    cropTo(pages[i], a);
    doc.insertPage(i + 1, second);
  }
  return saveLib(doc);
}

export async function flattenForm(bytes) {
  const doc = await loadLib(bytes);
  for (const page of doc.getPages()) await flattenAnnots(doc, page);
  doc.catalog.delete((await pdfLib()).PDFName.of('AcroForm'));
  return saveLib(doc);
}

export async function cleanInfo(bytes) {
  const { PDFName } = await pdfLib();
  const doc = await loadLib(bytes);
  for (const key of ['Metadata', 'PieceInfo', 'Names', 'AF', 'OpenAction', 'AA']) doc.catalog.delete(PDFName.of(key)); // Names: 딸린 파일·자동 실행
  for (const page of doc.getPages()) for (const key of ['Metadata', 'PieceInfo', 'LastModified']) page.node.delete(PDFName.of(key));
  delete doc.context.trailerInfo.Info;
  delete doc.context.trailerInfo.ID;
  return saveLib(doc);
}

/* ---------- 그림으로 바꾸기 (흑백·스캔 보정·최대로 줄이기) ---------- */
/** 화소를 그 자리에서 바꿈. gray: 회색, scan: 종이 얼룩·그림자를 희게, bw: 검정과 흰색만 */
export function tone(data, width, height, mode) {
  const n = width * height;
  const g = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) g[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  const put = (i, r, gg, b) => { data[i * 4] = r; data[i * 4 + 1] = gg; data[i * 4 + 2] = b; };
  if (mode === 'gray') { for (let i = 0; i < n; i++) put(i, g[i], g[i], g[i]); return g; }
  // 둘레 평균(적분 그림)과 견줘 종이색을 짐작 — 한쪽이 어두운 휴대폰 사진도 고르게
  const sum = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) { row += g[y * width + x]; sum[(y + 1) * (width + 1) + x + 1] = sum[y * (width + 1) + x + 1] + row; }
  }
  const r = Math.max(8, Math.round(Math.min(width, height) / 24));
  for (let y = 0; y < height; y++) {
    const [y0, y1] = [Math.max(0, y - r), Math.min(height, y + r + 1)];
    for (let x = 0; x < width; x++) {
      const [x0, x1] = [Math.max(0, x - r), Math.min(width, x + r + 1)];
      const mean = (sum[y1 * (width + 1) + x1] - sum[y0 * (width + 1) + x1] - sum[y1 * (width + 1) + x0] + sum[y0 * (width + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      const i = y * width + x;
      if (mode === 'bw') { g[i] = g[i] < mean * 0.86 && g[i] < 200 ? 0 : 255; put(i, g[i], g[i], g[i]); } else {
        const gain = 255 / Math.max(60, mean * 0.94);
        const lift = (c) => { const v = Math.min(255, c * gain); return v > 215 ? 255 : v * v / 235; };
        put(i, lift(data[i * 4]), lift(data[i * 4 + 1]), lift(data[i * 4 + 2]));
      }
    }
  }
  return g;
}

/** 검정·흰색 그림을 1비트로 (JPEG 보다 훨씬 작고 또렷) */
async function embedBits(doc, gray, width, height) {
  const { zlibSync } = await zipLib();
  const row = Math.ceil(width / 8);
  const bits = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (gray[y * width + x]) bits[y * row + (x >> 3)] |= 0x80 >> (x & 7);
  return doc.context.register(doc.context.stream(zlibSync(bits, { level: 9 }), {
    Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceGray', BitsPerComponent: 1, Filter: 'FlateDecode',
  }));
}

export async function toPictures(bytes, { mode = 'color', dpi = 150, quality = 0.75 }, { only, view, progress }) {
  const L = await pdfLib();
  const doc = await loadLib(bytes);
  const canvas = document.createElement('canvas');
  const count = doc.getPageCount();
  for (let i = 0; i < count; i++) {
    if (only && !only.has(i)) continue;
    await renderPage({ view }, { index: i, rotate: 0 }, { dpi: mode === 'bw' ? 220 : dpi, canvas });
    const { w, h } = pageView(doc.getPage(i));
    doc.removePage(i);
    const page = doc.insertPage(i, [w, h]);
    let gray;
    if (mode !== 'color') {
      const ctx = canvas.getContext('2d');
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      gray = tone(pixels.data, canvas.width, canvas.height, mode);
      ctx.putImageData(pixels, 0, 0);
    }
    if (mode === 'bw') {
      const name = page.node.newXObject('Scan', await embedBits(doc, gray, canvas.width, canvas.height));
      page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(w, 0, 0, h, 0, 0), L.drawObject(name), L.popGraphicsState());
    } else {
      page.drawImage(await doc.embedJpg(await canvasBytes(canvas, 'image/jpeg', quality)), { x: 0, y: 0, width: w, height: h });
    }
    progress((i + 1) / count);
    await tick();
  }
  return saveLib(doc);
}
