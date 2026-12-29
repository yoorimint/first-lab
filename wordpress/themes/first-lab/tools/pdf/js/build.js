// 작업대의 쪽 목록 → PDF 파일
import { pdfLib } from './libs.js';
import { stampMarks, SOLID } from './marks.js';
import { renderPage, canvasBytes, tick } from './view.js';

export const loadLib = async (bytes) => (await pdfLib()).PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
export const saveLib = async (doc) => { await dropUnreachable(doc); return doc.save({ updateFieldAppearances: false, addDefaultPage: false }); };

/** 어디서도 쓰지 않는 조각을 뺌 — pdf-lib 는 지운 쪽의 내용도 파일에 남겨 둬서, 지웠다고 믿은 내용이 새어 나가지 않게 */
async function dropUnreachable(doc) {
  const { PDFRef, PDFDict, PDFArray, PDFStream } = await pdfLib();
  await doc.flush();
  const { context } = doc;
  const seen = new Set();
  const stack = Object.values(context.trailerInfo).filter(Boolean);
  while (stack.length) {
    const obj = stack.pop();
    if (obj instanceof PDFRef) {
      if (seen.has(obj.tag)) continue;
      seen.add(obj.tag);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFStream) stack.push(obj.dict);
    else if (obj instanceof PDFDict) stack.push(...obj.values());
    else if (obj instanceof PDFArray) stack.push(...obj.asArray());
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!seen.has(ref.tag)) context.delete(ref);
}

/** 쪽에 붙은 주석 훑기: fn(주석, 종류) 이 false 를 돌려주면 그 주석을 뺌 */
async function filterAnnots(page, fn) {
  const { PDFName, PDFDict } = await pdfLib();
  const annots = page.node.Annots();
  if (!annots) return;
  for (let i = annots.size() - 1; i >= 0; i--) {
    const annot = annots.lookupMaybe(i, PDFDict);
    if (!annot || fn(annot, annot.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText()) === false) annots.remove(i);
  }
}

/** 양식 칸·메모·도장 주석을 쪽 그림에 굳힘 (칸에 적은 값이 그대로 보이게). which: 굳힐 종류인지 */
export async function flattenAnnots(doc, page, which = () => true) {
  const L = await pdfLib();
  const { PDFName, PDFDict, PDFArray, PDFStream, PDFNumber } = L;
  const nums = (dict, key, fallback) => dict.lookupMaybe(PDFName.of(key), PDFArray)?.asArray().map((n) => (doc.context.lookup(n) instanceof PDFNumber ? doc.context.lookup(n).asNumber() : 0)) ?? fallback;
  const draw = [];
  await filterAnnots(page, (annot, type) => {
    if (type === 'Link' || type === 'Popup' || !which(type)) return true;
    const flags = annot.lookupMaybe(PDFName.of('F'), PDFNumber)?.asNumber() ?? 0;
    let look = annot.lookupMaybe(PDFName.of('AP'), PDFDict)?.lookup(PDFName.of('N'));
    if (look instanceof PDFDict && !(look instanceof PDFStream)) look = look.lookup(annot.lookup(PDFName.of('AS')) ?? PDFName.of('Off')); // 체크 칸: 지금 상태의 모양
    if (!(look instanceof PDFStream) || flags & 2) return false; // 모양이 없거나 숨긴 것
    const rect = nums(annot, 'Rect', [0, 0, 0, 0]);
    const [x0, y0, x1, y1] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
    const box = nums(look.dict, 'BBox', [0, 0, x1 - x0, y1 - y0]);
    const m = nums(look.dict, 'Matrix', [1, 0, 0, 1, 0, 0]);
    const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
    const [bx0, by0] = [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1]))];
    const [bw, bh] = [Math.max(...corners.map((c) => c[0])) - bx0, Math.max(...corners.map((c) => c[1])) - by0];
    if (!bw || !bh) return false;
    const [sx, sy] = [(x1 - x0) / bw, (y1 - y0) / bh];
    look.dict.set(PDFName.of('Type'), PDFName.of('XObject'));
    look.dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
    draw.unshift([doc.context.getObjectRef(look) ?? doc.context.register(look), [sx, 0, 0, sy, x0 - bx0 * sx, y0 - by0 * sy]]);
    return false;
  });
  for (const [ref, matrix] of draw) {
    const name = page.node.newXObject('Flat', ref);
    page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(...matrix), L.drawObject(name), L.popGraphicsState());
  }
}

/** 문서 안의 다른 쪽으로 가는 링크를 뺌 — 남기면 지운 쪽이 파일에 딸려 들어감. 웹 주소 링크는 그대로 */
async function dropInnerLinks(page) {
  const { PDFName, PDFDict } = await pdfLib();
  await filterAnnots(page, (annot, type) => {
    annot.delete(PDFName.of('P'));
    annot.delete(PDFName.of('Parent'));
    if (type !== 'Link') return true;
    return !annot.has(PDFName.of('Dest')) && annot.lookupMaybe(PDFName.of('A'), PDFDict)?.lookup(PDFName.of('S'))?.toString() === '/URI';
  });
  for (const key of ['B', 'AA', 'StructParents', 'PieceInfo', 'Metadata']) page.node.delete(PDFName.of(key));
}

/** 원본 한 파일을 쪽 빼거나 겹치지 않고 그대로 쓰는가 (그러면 책갈피·양식 칸을 살린 채 고침) */
const isWhole = (pages, source) => pages.length === source.count && pages.every((p) => p.src === source.id) && new Set(pages.map((p) => p.index)).size === pages.length;

async function pagesInPlace(doc, pages) {
  const { PDFName, PDFNumber } = await pdfLib();
  const all = doc.getPages();
  if (pages.some((p, i) => p.index !== i)) {
    for (const page of all) { // 묶음에서 물려받던 값(용지 크기·글꼴)을 쪽에 직접 적어 둠
      for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
        const value = page.node.getInheritableAttribute(PDFName.of(key));
        if (value) page.node.set(PDFName.of(key), value);
      }
    }
    // 쪽 목록을 새 순서로 바로 적음 (pdf-lib 로 다 뺐다가 다시 넣으면 둘째 쪽부터 'corrupt page tree' 로 멈춤)
    const root = doc.catalog.Pages();
    const rootRef = doc.catalog.get(PDFName.of('Pages'));
    for (const page of all) page.node.set(PDFName.of('Parent'), rootRef);
    root.set(PDFName.of('Kids'), doc.context.obj(pages.map((p) => all[p.index].ref)));
    root.set(PDFName.of('Count'), PDFNumber.of(pages.length));
    doc.pageCache.invalidate();
  }
  return pages.map((p) => all[p.index]);
}

async function pagesCopied(doc, pages, sources, step) {
  const { PDFPage } = await pdfLib();
  const out = new Array(pages.length);
  for (const src of new Set(pages.map((p) => p.src))) {
    const from = await loadLib(sources.get(src).bytes);
    const spots = pages.map((p, i) => [p, i]).filter(([p]) => p.src === src);
    const indices = [...new Set(spots.map(([p]) => p.index))];
    for (const i of indices) {
      await flattenAnnots(from, from.getPage(i), (type) => type === 'Widget');
      await dropInnerLinks(from.getPage(i));
    }
    const copied = await doc.copyPages(from, indices);
    const used = new Set();
    for (const [p, i] of spots) {
      const page = copied[indices.indexOf(p.index)];
      if (used.has(p.index)) { // 복제한 쪽: 겉만 새로, 글꼴·사진은 같이 씀
        const leaf = page.node.clone();
        out[i] = PDFPage.of(leaf, doc.context.register(leaf), doc);
      } else out[i] = page;
      used.add(p.index);
    }
    await step(spots.length);
  }
  out.forEach((page) => doc.addPage(page));
  return out;
}

/** 가린 쪽은 통째로 그림으로 — 검은 칸 밑의 글자를 복사해 낼 수 없게 */
async function solidPage(doc, at, page, sources) {
  const canvas = await renderPage(sources.get(page.src), { ...page, rotate: 0 }, { dpi: 200, marks: page.marks });
  const jpg = await doc.embedJpg(await canvasBytes(canvas, 'image/jpeg', 0.9));
  const { width, height } = await sizeOf(sources, page);
  doc.removePage(at);
  const fresh = doc.insertPage(at, [width, height]);
  fresh.drawImage(jpg, { x: 0, y: 0, width, height });
  return fresh;
}

async function sizeOf(sources, page) {
  const view = (await sources.get(page.src).view.getPage(page.index + 1)).getViewport({ scale: 1 });
  return { width: view.width, height: view.height };
}

export async function buildPdf(pages, sources, onProgress = () => {}) {
  const { PDFDocument, degrees } = await pdfLib();
  const first = sources.get(pages[0].src);
  const whole = isWhole(pages, first);
  if (whole && pages.every((p, i) => p.index === i && !p.rotate && !p.marks.length)) return first.bytes; // 손댄 것 없음
  let done = 0;
  const step = async (n) => { done += n; onProgress(done / (pages.length * 2)); await tick(); };
  const doc = whole ? await loadLib(first.bytes) : await PDFDocument.create({ updateMetadata: false });
  const out = whole ? await pagesInPlace(doc, pages) : await pagesCopied(doc, pages, sources, step);
  done = pages.length;
  for (const [i, page] of pages.entries()) {
    if (page.marks.some((m) => SOLID.has(m.type))) {
      (await solidPage(doc, i, page, sources)).setRotation(degrees(page.rotate));
    } else {
      if (page.marks.length) await stampMarks(doc, out[i], page.marks);
      if (page.rotate) out[i].setRotation(degrees((out[i].getRotation().angle + page.rotate) % 360));
    }
    if (i % 10 === 0) await step(10);
  }
  return saveLib(doc);
}
