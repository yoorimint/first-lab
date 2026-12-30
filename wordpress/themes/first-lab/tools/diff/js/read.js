// 한글·워드·PDF·파워포인트·글 파일에서 견줄 글을 꺼냄 → { name, kind, paras: [글, …], note }
import { decode } from '../../pdf/js/decode.js';
import { readable } from '../../pdf/js/extract.js';
import { toLines, toRuns } from '../../pdf/js/text.js';
import { NeedPassword, openImage, openPdf, tick } from '../../pdf/js/view.js';
import { readHwp } from '../../hwp/js/engine.js';
import { inOrder, openPackage } from '../../translate/js/office.js';
import { closeUnits, fromPages, joinCells, plain, rowText, tidy, typed } from './paras.js';
import { openWord } from './word.js';

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const ACCEPT = '.hwp,.hwpx,.docx,.docm,.dotx,.pdf,.pptx,.ppsx,.txt,.md,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain';

const ELSE = { xls: '엑셀 파일은 표 전체를 줄마다 맞춰 봐야 해서 엑셀 도구에서 비교해요', doc: '옛 워드 파일(.doc)이에요. 워드에서 .docx 로 저장한 뒤 넣어 주세요', ppt: '옛 파워포인트 파일(.ppt)이에요. .pptx 로 저장한 뒤 넣어 주세요', lock: '암호가 걸린 파일이에요. 원래 프로그램에서 암호를 푼 뒤 넣어 주세요' };
const GO = { xls: ['엑셀 도구 열기', '/excel/'] };
/** 이름이 아니라 내용으로 가림 (카톡·메일로 받은 파일은 확장자가 틀리기도 함) */
export function kindOf(bytes) {
  const latin = (from, to) => { let out = ''; for (const c of bytes.subarray(from, to)) out += String.fromCharCode(c); return out; };
  const head = latin(0, 1024);
  if (head.includes('%PDF')) return 'pdf';
  if (/^HWP Document File/.test(head)) return 'hwp';
  if (head.startsWith('PK')) {
    const names = latin(0, Math.min(bytes.length, 4000)) + latin(Math.max(0, bytes.length - 60000));
    return /hwp\+zip|Contents\/section/.test(names) ? 'hwp' : /word\/document/.test(names) ? 'docx' : /ppt\/(slides|presentation)/.test(names) ? 'pptx' : /xl\/workbook/.test(names) ? 'xls' : 'zip';
  }
  if (head.startsWith('\xd0\xcf\x11\xe0')) {
    const wide = (word) => [...word].map((c) => `${c}\0`).join('');
    const all = latin(0, Math.min(bytes.length, 4e6)) + (bytes.length > 4e6 ? latin(bytes.length - 1e6) : '');
    return all.includes('HWP Document File') || all.includes(wide('HwpSummaryInformation')) ? 'hwp' : all.includes(wide('EncryptedPackage')) ? 'lock' : all.includes(wide('WordDocument')) ? 'doc' : all.includes(wide('PowerPoint Document')) ? 'ppt' : all.includes(wide('Workbook')) ? 'xls' : 'hwp';
  }
  return 'txt';
}

export async function readDoc(file, more) {
  if (!file.size) throw new Error('속이 빈 파일이에요. 다른 파일을 골라 주세요');
  if (/^(audio|video)\//.test(file.type)) throw new Error('문서가 아니에요. 한글, 워드, PDF 파일을 골라 주세요');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = /^image\//.test(file.type) ? 'photo' : kindOf(bytes);
  if (ELSE[kind]) throw Object.assign(new Error(ELSE[kind]), { go: GO[kind] });
  if (kind === 'zip') throw new Error('문서가 아니라 압축 파일이에요. 풀어서 문서만 넣어 주세요');
  let got;
  try { got = await READ[kind](bytes, { name: file.name, file, ...more }); } catch (e) {
    throw /[가-힣]/.test(e.message) || e.stopped ? e : Object.assign(new Error('파일 속을 읽지 못했어요. 원래 프로그램에서 다시 저장한 뒤 넣어 주세요'), { cause: e });
  }
  if (!got.paras.length) throw new Error('읽을 수 있는 글이 없는 파일이에요');
  return { name: file.name.replace(/\.\w{2,5}$/, '').normalize('NFC') || '문서', kind, ...got };
}
export const readPaste = (raw, name) => ({ name, kind: 'txt', paras: typed(raw) });

const READ = {
  txt(bytes) {
    const raw = decode(bytes);
    if (raw === null) throw new Error('글이 든 파일이 아니에요. 한글, 워드, PDF 파일을 골라 주세요');
    return { paras: typed(raw) };
  },
  hwp: readHangul,
  docx: openWord,
  pptx: readSlides,
  pdf: readPdf,
  photo: async (_, { file, progress }) => readPages(await openImage(file), file.name, progress),
};

/* ---------- 파워포인트 ---------- */
async function readSlides(bytes) {
  const pack = await openPackage(bytes);
  const say = (p) => [...p.querySelectorAll('*')].map((el) => ({ t: el.textContent, br: '\n' })[el.localName] ?? '').join('');
  const list = (el) => [...el.children].flatMap((one) => (one.localName === 'tr' ? rowText(kids(one, 'tc').map((cell) => all(cell, 'p').map(say))) : one.localName === 'p' && one.namespaceURI === A ? [say(one)] : list(one)));
  return { paras: tidy(inOrder(pack, pack.names(/^ppt\/slides\/slide\d+\.xml$/)).flatMap((name) => list(pack.xml(name).documentElement))) };
}
const all = (el, name) => [...el.getElementsByTagNameNS('*', name)];
const kids = (el, name) => [...el.children].filter((one) => one.localName === name);

/* ---------- 한글 ---------- */
async function readHangul(bytes, { progress }) {
  const { text, hwpx } = await readHwp(bytes, (r) => progress(r, '한글 파일 여는 부품을 받는 중'));
  const rows = [];
  try { // 표의 줄을 알면 칸을 이어 줌. 몰라도 글은 다 있음
    const pack = await openPackage(hwpx());
    for (const name of pack.names(/^Contents\/section\d+\.xml$/)) for (const row of all(pack.xml(name), 'tr')) rows.push(kids(row, 'tc').map((cell) => all(cell, 'p').map((p) => all(p, 't').map((t) => t.textContent).join(''))));
  } catch { /* 표가 풀린 채로 견줌 */ }
  return { paras: joinCells(plain(text), rows) };
}

/* ---------- PDF ---------- */
async function readPdf(bytes, { name, askPassword, progress }) { return readPages(await unlock(bytes, name, askPassword), name, progress); }
/** 암호가 걸렸으면 물어서 엶 */
export async function unlock(bytes, name, askPassword) {
  for (let password; ;) {
    try { return await openPdf(bytes, name, password); } catch (e) {
      if (!(e instanceof NeedPassword)) throw e;
      password = await askPassword(name, e.message);
      if (password === null || password === undefined) throw Object.assign(new Error('stop'), { stopped: true });
    }
  }
}
async function readPages(source, name, progress) {
  const pages = await pagesOf(source, (r) => progress(r, 'PDF 를 읽는 중'));
  if (pages.some((lines) => lines.length)) return { paras: fromPages(pages) };
  return { paras: fromPages(await pagesOf(await readPhoto(source, name, progress), () => {})).map(closeUnits), scan: true, note: '사진 속 글자를 읽어서 견줬어요. 잘못 읽은 글자가 달라진 곳으로 나올 수 있으니, 저장하기 전에 원본과 맞춰 보세요' };
}
/** 사진뿐인 문서: 글자를 읽어 넣은 PDF 로 */
export async function readPhoto(source, name, progress) {
  const read = await readable(source, (r, label) => progress(r, label ?? '사진 속 글자를 읽는 중'));
  if (!read) throw new Error('읽을 수 있는 글을 찾지 못했어요. 글자가 또렷하게 나온 사진이나 파일을 넣어 주세요');
  return openPdf(read, name);
}
async function pagesOf(source, progress) {
  const out = [];
  for (let i = 0; i < source.count; i += 1) {
    const page = await source.view.getPage(i + 1);
    out.push(toLines(toRuns((await page.getTextContent()).items, page.getViewport({ scale: 1 }))));
    page.cleanup();
    progress((i + 1) / source.count);
    if (i % 10 === 9) await tick();
  }
  return out;
}
