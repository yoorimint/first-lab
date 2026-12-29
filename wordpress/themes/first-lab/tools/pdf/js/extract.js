// PDF 에서 다른 파일 꺼내기: 사진·글자·워드·엑셀·파워포인트·안에 든 그림·글자 인식(OCR)
import { ocrWorker, pdfJs, pdfLib } from './libs.js';
import { loadLib, saveLib } from './build.js';
import { contentBox, pageView, tone } from './effects.js';
import { docx, pptx, xlsx } from './office.js';
import { hiddenText, lineText, toLines, toParagraphs, toRuns, toTable } from './text.js';
import { canvasBlob, canvasBytes, renderPage, tick } from './view.js';

const MIME = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const flat = (i) => ({ index: i, rotate: 0 });

export async function toImages(source, { format, dpi, long }, progress) {
  const type = format === 'png' ? 'image/png' : 'image/jpeg';
  const files = [];
  if (long && source.count > 1) { // 카톡으로 보내기 쉽게 세로로 길게 한 장
    const width = Math.min(1080, Math.floor(16e6 / 30000));
    const sheets = [];
    let height = 0;
    for (let i = 0; i < source.count; i++) { sheets.push(await renderPage(source, flat(i), { width: Math.max(width, 900) })); height += sheets.at(-1).height; progress((i + 1) / source.count); }
    const fit = Math.min(1, 30000 / height, Math.sqrt(16e6 / (sheets[0].width * height)));
    if (fit < 0.4) throw new Error('쪽이 많아 한 장으로 이으면 글자가 안 보여요. 쪽마다 따로 저장해 주세요');
    const all = document.createElement('canvas');
    [all.width, all.height] = [Math.round(sheets[0].width * fit), Math.round(height * fit)];
    const ctx = all.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, all.width, all.height);
    let y = 0;
    for (const s of sheets) { ctx.drawImage(s, 0, y, s.width * fit, s.height * fit); y += s.height * fit; }
    return [{ name: `길게.${format}`, blob: await canvasBlob(all, type, 0.9) }];
  }
  const canvas = document.createElement('canvas');
  for (let i = 0; i < source.count; i++) {
    await renderPage(source, flat(i), { dpi, canvas });
    files.push({ name: `${String(i + 1).padStart(String(source.count).length, '0')}.${format}`, blob: await canvasBlob(canvas, type, 0.9) });
    progress((i + 1) / source.count);
  }
  return files;
}

async function pageLines(source, i) {
  const page = await source.view.getPage(i + 1);
  const viewport = page.getViewport({ scale: 1 });
  return toLines(toRuns((await page.getTextContent()).items, viewport));
}

async function allLines(source, progress) {
  const pages = [];
  for (let i = 0; i < source.count; i++) { pages.push(await pageLines(source, i)); progress((i + 1) / source.count); }
  if (!pages.some((p) => p.length)) throw new Error('읽을 수 있는 글자를 찾지 못했어요. 더 밝고 반듯하게 찍은 사진으로 해 보세요');
  return pages;
}

export async function toText(source, progress) {
  const pages = await allLines(source, progress);
  return pages.map((lines) => lines.map(lineText).join('\r\n')).join('\r\n\r\n');
}

export async function toWord(source, progress) {
  const pages = await allLines(source, progress);
  return new Blob([await docx(pages.map((lines) => ({ paragraphs: toParagraphs(lines) })))], { type: MIME.docx });
}

export async function toExcel(source, { one }, progress) {
  const tables = (await allLines(source, progress)).map(toTable);
  const sheets = one ? [{ name: '전체', rows: tables.flatMap((t) => [...t, []]) }] : tables.map((rows, i) => ({ name: `${i + 1}쪽`, rows }));
  return new Blob([await xlsx(sheets)], { type: MIME.xlsx });
}

export async function toSlides(source, progress) {
  const slides = [];
  for (let i = 0; i < source.count; i++) {
    const v = (await source.view.getPage(i + 1)).getViewport({ scale: 1 });
    slides.push({ jpg: await canvasBytes(await renderPage(source, flat(i), { dpi: 170 }), 'image/jpeg', 0.88), w: v.width, h: v.height });
    progress((i + 1) / source.count);
  }
  return new Blob([await pptx(slides)], { type: MIME.pptx });
}

/** 안에 든 사진 꺼내기. 아주 작은 장식·같은 그림 되풀이는 뺌 */
export async function innerImages(source, progress) {
  const { OPS } = await pdfJs();
  const files = [];
  const seen = new Set();
  for (let i = 0; i < source.count; i++) {
    const page = await source.view.getPage(i + 1);
    const ops = await page.getOperatorList();
    for (const [n, fn] of ops.fnArray.entries()) {
      if (fn !== OPS.paintImageXObject) continue;
      const id = ops.argsArray[n][0];
      if (seen.has(id)) continue;
      seen.add(id);
      const store = id.startsWith('g_') ? page.commonObjs : page.objs;
      const img = await new Promise((ok) => { store.get(id, ok); });
      if (!img || img.width < 48 || img.height < 48) continue;
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [img.width, img.height];
      const ctx = canvas.getContext('2d');
      if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0); else if (img.data?.length === img.width * img.height * 4) ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
      else if (img.data?.length === img.width * img.height * 3) {
        const rgba = new ImageData(img.width, img.height);
        for (let p = 0, q = 0; q < img.data.length; p += 4, q += 3) { rgba.data.set(img.data.subarray(q, q + 3), p); rgba.data[p + 3] = 255; }
        ctx.putImageData(rgba, 0, 0);
      } else continue;
      files.push({ name: `${i + 1}쪽_사진${files.length + 1}.jpg`, blob: await canvasBlob(canvas, 'image/jpeg', 0.95) });
    }
    page.cleanup();
    progress((i + 1) / source.count);
    await tick();
  }
  if (!files.length) throw new Error('꺼낼 사진이 없어요 (선이나 글자로만 된 PDF예요)');
  return files;
}

/** 사진 속 글자를 읽어, 보이는 모습은 그대로 두고 그 위에 안 보이는 글자를 깜 → 검색·복사가 됨 */
/** 글자가 없고 그림만 있는 쪽(사진·스캔)이 있으면 글자를 읽어 넣은 PDF, 다 글자가 있으면 null */
export async function readable(source, progress) {
  const only = new Set();
  for (let i = 0; i < source.count; i++) {
    if ((await pageLines(source, i)).length) continue;
    if ((contentBox(await renderPage(source, flat(i), { width: 240 }))?.ink ?? 0) > 0.0004) only.add(i);
  }
  return only.size ? (await readScan(source.bytes, source.view, { only, progress })).bytes : null;
}

export async function readScan(bytes, view, { only, progress }) {
  progress(0, '글자 읽는 부품을 받는 중');
  const count = view.numPages;
  const targets = Array.from({ length: count }, (_, i) => i).filter((i) => !only || only.has(i));
  let at = 0;
  const worker = await ocrWorker(({ status, progress: p }) => { if (status === 'recognizing text') progress((at + p) / targets.length, `${targets[at] + 1}쪽 글자 읽는 중`); });
  try {
    await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '4' }); // 4: 한 단으로 봄 (3 은 한글 문서에서 줄을 통째로 빠뜨림)
    const doc = await loadLib(bytes);
    const texts = [];
    for (; at < targets.length; at++) {
      const i = targets[at];
      const canvas = await renderPage({ view }, flat(i), { dpi: 250 });
      const ctx = canvas.getContext('2d');
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      tone(pixels.data, canvas.width, canvas.height, 'scan'); // 그림자·얼룩을 지워야 덜 틀리게 읽음 (저장되는 모습은 그대로)
      ctx.putImageData(pixels, 0, 0);
      const { data } = await worker.recognize(canvas, { pdfTitle: '', pdfTextOnly: true }, { text: true, pdf: true, blocks: true });
      texts.push(data.text.trim());
      if (!data.text.trim()) continue;
      const lines = data.blocks.flatMap((b) => b.paragraphs).flatMap((p) => p.lines);
      const [layer] = await doc.embedPdf(await textLayer(new Uint8Array(data.pdf), lines, canvas), [0]);
      await overlay(doc.getPage(i), layer);
    }
    return { bytes: await saveLib(doc), text: texts.join('\n\n') };
  } finally { await worker.terminate(); }
}

/** 읽은 글자를 띄어쓰기대로 다시 깐 투명 글자층 (원래 층은 한글 낱말이 한 글자씩 쪼개짐). 글꼴은 원래 층 것을 씀 */
async function textLayer(pdf, lines, canvas) {
  const { PDFName } = await pdfLib();
  const doc = await loadLib(pdf);
  const page = doc.getPage(0);
  const scale = page.getWidth() / canvas.width;
  page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(hiddenText(lines, scale, page.getHeight()))));
  return doc.save();
}

async function overlay(page, layer) {
  const { degrees } = await pdfLib();
  const v = pageView(page);
  const [x, y] = v.at(0, 0);
  page.drawPage(layer, { x, y, width: v.w, height: v.h, rotate: degrees(v.turn) });
}
