// 파일 하나 → { name, md, note }. 한글·워드·PDF·파워포인트·엑셀·전자책·웹 문서·글·사진
import { decode } from '../../pdf/js/decode.js';
import { toLines, toRuns } from '../../pdf/js/text.js';
import { renderPage, tick } from '../../pdf/js/view.js';
import { kindOf, unlock } from '../../diff/js/read.js';
import { closeUnits } from '../../diff/js/paras.js';
import { reader } from '../../photo/js/ocr.js';
import { readBook } from '../../book/js/read.js';
import { toBlocks } from '../../book/js/blocks.js';
import { inOrder, openPackage } from '../../translate/js/office.js';
import { openFile } from '../../excel/js/libs.js';
import { textOf } from '../../excel/js/cells.js';
import { fromPlain, tableOf, toMarkdown } from './md.js';
import { fromPages, isMathy } from './paper.js';
import { ruledIn, readPicture } from './scan.js';
import { attachSmall, upright } from './small.js';

export const ACCEPT = '.hwp,.hwpx,.docx,.docm,.pdf,.pptx,.ppsx,.xlsx,.xls,.xlsm,.csv,.epub,.html,.htm,.txt,.md,image/*';
const OLD = { doc: '옛 워드 파일(.doc)이에요. 워드에서 .docx 로 저장한 뒤 넣어 주세요', ppt: '옛 파워포인트 파일(.ppt)이에요. .pptx 로 저장한 뒤 넣어 주세요', lock: '암호가 걸린 파일이에요. 원래 프로그램에서 암호를 푼 뒤 넣어 주세요' };
const PHOTO = '사진 속 글자를 읽은 것이라 틀린 글자가 있을 수 있어요. 숫자와 이름은 원본과 맞춰 보세요';
const LOST = '그림은 빼고 글과 표만 옮겼어요';

/** more: { progress, askPassword } */
export async function readFile(file, more) {
  if (!file.size) throw new Error('속이 빈 파일이에요. 다른 파일을 골라 주세요');
  if (/^(audio|video)\//.test(file.type)) throw new Error('소리나 영상이에요. 받아쓰기 도구에서 글로 바꾼 뒤 붙여 넣어 주세요');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = /^image\//.test(file.type) ? 'photo' : /\.csv$/i.test(file.name) ? 'xls' : kindOf(bytes);
  if (OLD[type] && !(type === 'lock' && /\.xls/i.test(file.name))) throw new Error(OLD[type]);
  await tick();
  let got;
  try { got = await (READ[type === 'lock' ? 'xls' : type] ?? book)(bytes, { file, name: file.name, ...more }); } catch (e) {
    throw /[가-힣]/.test(e.message) || e.stopped ? e : Object.assign(new Error('파일 속을 읽지 못했어요. 원래 프로그램에서 다시 저장한 뒤 넣어 주세요'), { cause: e });
  }
  const md = got.md.normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b\ufeff]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!md) throw new Error('옮길 글이 없는 파일이에요. 그림으로만 된 문서라면 PDF 나 사진으로 저장해서 넣어 주세요');
  return { name: file.name.normalize('NFC').replace(/\.\w{2,5}$/, '') || '문서', md, note: got.note ?? '' };
}

const READ = { txt, xls, pptx, pdf, photo };

/* ---------- 한글·워드·전자책 ---------- */
async function book(_, { file, ...more }) {
  const { blocks, images } = await readBook(file, more);
  return { md: toMarkdown(blocks), note: images.size ? LOST : '' };
}

/* ---------- 글·웹 문서 ---------- */
function txt(bytes, { name }) {
  const raw = decode(bytes);
  if (raw === null) throw new Error('글이 든 파일이 아니에요. 한글, 워드, PDF, 엑셀, 파워포인트 파일을 골라 주세요');
  if (!/^\s*(?:<!doctype html|<html[\s>])/i.test(raw)) return { md: /\.md$/i.test(name) ? raw.replace(/\r\n?/g, '\n') : fromPlain(raw) };
  const page = new DOMParser().parseFromString(raw, 'text/html');
  page.querySelectorAll('nav,script,style,noscript,svg').forEach((el) => el.remove());
  return { md: toMarkdown(toBlocks(page.body)) };
}

/* ---------- 엑셀 ---------- */
async function xls(_, { file, askPassword }) {
  const book = await openFile(file, askPassword);
  if (!book) throw Object.assign(new Error('stop'), { stopped: true });
  const shown = book.sheets.filter(({ hidden }) => !hidden);
  const sheets = shown.length ? shown : book.sheets;
  const parts = sheets.map(({ name, grid }) => { const table = tableOf(filled(grid)); return sheets.length > 1 && table ? `# ${name}\n\n${table}` : table; });
  const lost = book.sheets.length - sheets.length;
  return { md: parts.filter(Boolean).join('\n\n'), note: lost ? `숨긴 시트 ${lost}개는 뺐어요` : '' };
}
const filled = (grid) => { const width = Math.max(...grid.map((row) => row.length)); return grid.map((row) => Array.from({ length: width }, (_, c) => textOf(row[c]))); };

/* ---------- 파워포인트 ---------- */
const all = (el, name) => [...el.getElementsByTagNameNS('*', name)];
const kids = (el, name) => [...el?.children ?? []].filter((one) => one.localName === name);
const say = (p) => [...p.querySelectorAll('*')].map((el) => ({ t: el.textContent, br: ' ' })[el.localName] ?? '').join('').trim();
async function pptx(bytes) {
  const pack = await openPackage(bytes);
  const slides = inOrder(pack, pack.names(/^ppt\/slides\/slide\d+\.xml$/));
  const shape = (el, out) => {
    if (el.localName === 'tbl') { out.body.push(tableOf(evened(kids(el, 'tr').map((row) => kids(row, 'tc').map((cell) => all(cell, 'p').map(say).filter(Boolean).join('\n')))))); return; }
    if (el.localName === 'Fallback') return; // 새 방식의 그림과 똑같은 것
    if (el.localName === 'sp') {
      const role = all(el, 'ph')[0]?.getAttribute('type');
      if (/^(?:sldNum|dt|ftr)$/.test(role)) return;
      const paras = all(el, 'p').map((p) => ({ text: say(p), deep: Number(kids(p, 'pPr')[0]?.getAttribute('lvl')) || 0 })).filter(({ text }) => text);
      if (/itle/.test(role ?? '') && role !== 'subTitle' && !out.title) out.title = paras.map(({ text }) => text).join(' ');
      else if (paras.length) out.body.push(paras.length > 1 ? paras.map((p) => `${'   '.repeat(p.deep)}- ${p.text}`).join('\n') : paras[0].text);
      return;
    }
    [...el.children].forEach((kid) => shape(kid, out));
  };
  const parts = slides.map((path, i) => {
    const out = { title: '', body: [] };
    shape(pack.xml(path).documentElement, out);
    const link = pack.xml(path.replace('slides/', 'slides/_rels/').concat('.rels'));
    const memo = link && all(link, 'Relationship').find((el) => /notesSlide$/.test(el.getAttribute('Type')))?.getAttribute('Target');
    const note = memo && pack.xml(memo.replace(/^\.\.\//, 'ppt/').replace(/^\//, ''));
    const said = note ? all(note, 'sp').filter((sp) => all(sp, 'ph')[0]?.getAttribute('type') === 'body').flatMap((sp) => all(sp, 'p').map(say)).filter(Boolean).join(' ') : '';
    return [`# ${i + 1}장${out.title ? `. ${out.title}` : ''}`, ...out.body, said && `> 발표자 메모: ${said}`].filter(Boolean).join('\n\n');
  });
  return { md: parts.join('\n\n'), note: pack.names(/^ppt\/media\//).length ? LOST : '' };
}
const evened = (rows) => { const width = Math.max(0, ...rows.map((row) => row.length)); return rows.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? '')); };

/* ---------- PDF·사진 ---------- */
async function pdf(bytes, { name, askPassword, progress }) {
  const source = await unlock(bytes, name, askPassword);
  const pages = await pagesOf(source, (r) => progress(r, 'PDF 를 읽는 중'));
  if (pages.some(({ lines }) => lines.length)) return { md: fromPages(pages), note: isMathy(pages) ? '수식과 복잡한 표는 흐트러질 수 있어요. 숫자는 원본과 맞춰 보세요' : '' };
  return scanned(source.count, (i) => renderPage(source, { index: i, rotate: 0 }, { dpi: 200 }), progress);
}
function photo(_, { file, progress }) { return scanned(1, () => file, progress); }
/** 글자 정보가 없는 쪽들: 그림으로 보고 읽음 */
async function scanned(count, picture, progress) {
  await reader((r) => progress(r, '글자를 읽는 부품을 받는 중 (처음 한 번)'));
  const pages = [];
  for (let i = 0; i < count; i += 1) pages.push(await readPicture(await picture(i), (r) => progress((i + r) / count, `사진 속 글자를 읽는 중${count > 1 ? ` (${i + 1}/${count}쪽)` : ''}`)));
  if (!pages.some(({ lines, tables }) => lines.length || tables.length)) throw new Error('읽을 수 있는 글을 찾지 못했어요. 글자가 또렷하게 나온 사진이나 파일을 넣어 주세요');
  return { md: closeUnits(fromPages(pages)), note: PHOTO };
}
/** 글자가 눕거나 뒤집힌 쪽이면 바로 세우는 각도 */
function leanOf(items, view) {
  const letters = [0, 0, 0, 0];
  const long = items.filter(({ str }) => str.trim().length > 12); // 그림 속 낱말들이 누워 있어도 문장이 바로 선 쪽을 따름
  for (const { str, transform: [a, b] } of long.length > 2 ? long : items) {
    const [[x0, y0], [x1, y1]] = [view.convertToViewportPoint(0, 0), view.convertToViewportPoint(a, b)];
    letters[(Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 2)) + 4) % 4] += str.trim().length;
  }
  return ((4 - letters.indexOf(Math.max(...letters))) % 4) * 90;
}
/** 쪽마다 [{ lines, width, grids }]. 줄마다 끝에 빈칸이 있었는지(tail)를 남겨, 낱말 가운데서 넘어간 줄을 알아봄 */
async function pagesOf(source, progress) {
  const out = [];
  for (let i = 0; i < source.count; i += 1) {
    const page = await source.view.getPage(i + 1);
    const { items } = await page.getTextContent();
    const view = page.getViewport({ scale: 1, rotation: (page.rotate + leanOf(items, page.getViewport({ scale: 1 }))) % 360 });
    const { items: standing, figure } = upright(items, view);
    const { runs, count: small } = attachSmall(toRuns(standing, view));
    const gaps = items.filter(({ str, width }) => str && !str.trim() && width >= 0).map(({ transform: [, , , , e, f] }) => view.convertToViewportPoint(e, f));
    const lines = toLines(runs).map((line) => {
      const near = gaps.filter(([, y]) => Math.abs(y - line.y) < line.size * 0.5);
      const own = line.runs.map((run) => ({ ...run, tail: /\s$/.test(run.text) || near.some(([x]) => x > run.x + run.w - line.size * 0.3 && x < run.x + run.w + line.size) }));
      const last = own.at(-1);
      return { ...line, runs: own, tail: last.tail || near.some(([x]) => x > last.x + last.w - line.size * 0.3) };
    });
    out.push({ lines, small, width: view.width, tables: figure ? [{ md: `(그림 속 글자: ${figure})`, x: 0, y: view.height, w: view.width }] : [], grids: lines.length ? await ruledIn(page, view.rotation, lines) : [] });
    page.cleanup();
    progress((i + 1) / source.count);
    if (i % 10 === 9) await tick();
  }
  return out;
}
