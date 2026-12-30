// 한글·워드·PDF·파워포인트·글 파일에서 견줄 글을 꺼냄 → { name, kind, paras: [글, …], note }
import { decode } from '../../pdf/js/decode.js';
import { readable } from '../../pdf/js/extract.js';
import { toLines, toRuns } from '../../pdf/js/text.js';
import { NeedPassword, openPdf, tick } from '../../pdf/js/view.js';
import { readHwp } from '../../hwp/js/engine.js';
import { inOrder, openPackage } from '../../translate/js/office.js';
import { fromPages, numberText, plain, tidy } from './paras.js';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const ACCEPT = '.hwp,.hwpx,.docx,.docm,.dotx,.pdf,.pptx,.ppsx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain';

const ELSE = { xls: '엑셀끼리는 무료 도구의 엑셀 파일 합치기에서 견줄 수 있어요', doc: '옛 워드 파일(.doc)이에요. 워드에서 .docx 로 저장한 뒤 넣어 주세요', ppt: '옛 파워포인트 파일(.ppt)이에요. .pptx 로 저장한 뒤 넣어 주세요', lock: '암호가 걸린 파일이에요. 원래 프로그램에서 암호를 푼 뒤 넣어 주세요' };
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
  if (/^(image|audio|video)\//.test(file.type)) throw new Error(/^image/.test(file.type) ? '사진은 바로 못 견줘요. PDF 도구에서 사진을 PDF로 만들어 넣어 주세요' : '문서가 아니에요. 한글, 워드, PDF 파일을 골라 주세요');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = kindOf(bytes);
  if (ELSE[kind]) throw new Error(ELSE[kind]);
  if (kind === 'zip') throw new Error('문서가 아니라 압축 파일이에요. 풀어서 문서만 넣어 주세요');
  let got;
  try { got = await READ[kind](bytes, { name: file.name, ...more }); } catch (e) {
    throw /[가-힣]/.test(e.message) || e.stopped ? e : Object.assign(new Error('파일 속을 읽지 못했어요. 원래 프로그램에서 다시 저장한 뒤 넣어 주세요'), { cause: e });
  }
  if (!got.paras.length) throw new Error('읽을 수 있는 글이 없는 파일이에요');
  return { name: file.name.replace(/\.\w{2,5}$/, '').normalize('NFC') || '문서', kind, ...got };
}
export const readPaste = (raw, name) => ({ name, kind: 'txt', paras: plain(raw) });

const READ = {
  txt(bytes) {
    const raw = decode(bytes);
    if (raw === null) throw new Error('글이 든 파일이 아니에요. 한글, 워드, PDF 파일을 골라 주세요');
    return { paras: plain(raw) };
  },
  hwp: async (bytes, { progress }) => ({ paras: plain(await readHwp(bytes, (r) => progress(r, '한글 파일 여는 부품을 받는 중'))) }),
  docx: readWord,
  pptx: readSlides,
  pdf: readPdf,
};

/* ---------- 워드 ---------- */
const kids = (el, name) => [...el?.children ?? []].filter((c) => c.localName === name && c.namespaceURI === W);
const val = (el, name) => kids(el, name)[0]?.getAttributeNS(W, 'val');
const SKIP = new Set(['del', 'moveFrom', 'Fallback', 'pPr', 'rPr', 'instrText', 'delText']); // 지운 것으로 표시된 글, 화면에 안 나오는 것
/** 문단 하나의 글 (안에 든 글상자의 문단은 따로) */
function wordText(node, ns = W) {
  let out = '';
  for (const el of node.children) {
    if (SKIP.has(el.localName) || (el.localName === 'p' && el.namespaceURI === ns)) continue;
    if (el.localName === 't') out += el.textContent;
    else if (el.localName === 'tab') out += '\t';
    else if (el.localName === 'br' || el.localName === 'cr') out += '\n';
    else if (el.localName === 'noBreakHyphen') out += '-';
    else out += wordText(el, ns);
  }
  return out;
}
const hidden = (el) => { for (let up = el.parentElement; up; up = up.parentElement) if (['Fallback', 'del', 'moveFrom'].includes(up.localName)) return true; return false; };

async function readWord(bytes) {
  const pack = await openPackage(bytes);
  const doc = pack.xml('word/document.xml');
  if (!doc) throw new Error('워드 파일 속을 읽지 못했어요. 워드에서 다시 저장한 뒤 넣어 주세요');
  const number = numbersOf(pack);
  const paras = [...doc.getElementsByTagNameNS(W, 'p')].filter((p) => !hidden(p)).map((p) => { const text = wordText(p); return text.trim() ? [number(p), text].filter(Boolean).join(' ') : ''; });
  const notes = pack.xml('word/footnotes.xml');
  if (notes) paras.push(...[...notes.getElementsByTagNameNS(W, 'p')].map((p) => wordText(p)));
  const marked = doc.getElementsByTagNameNS(W, 'ins').length + doc.getElementsByTagNameNS(W, 'del').length;
  return { paras: tidy(paras), ...(marked && { note: '변경 내용 추적이 남은 파일이라, 모두 적용한 글로 견줬어요' }) };
}
/** 문단에 자동으로 붙는 번호 글자. 목록마다 단계별로 세어 감 */
function numbersOf(pack) {
  const [styles, lists] = ['word/styles.xml', 'word/numbering.xml'].map((name) => pack.xml(name));
  if (!lists) return () => '';
  const index = (doc, tag, key) => new Map([...doc?.getElementsByTagNameNS(W, tag) ?? []].map((el) => [el.getAttributeNS(W, key), el]));
  const [style, num, base] = [index(styles, 'style', 'styleId'), index(lists, 'num', 'numId'), index(lists, 'abstractNum', 'abstractNumId')];
  const normal = [...style].find(([, el]) => el.getAttributeNS(W, 'type') === 'paragraph' && el.getAttributeNS(W, 'default') === '1')?.[0];
  const ofStyle = (id, deep = 0) => { const el = style.get(id); if (!el || deep > 9) return {}; const own = kids(kids(el, 'pPr')[0], 'numPr')[0]; const up = ofStyle(val(el, 'basedOn'), deep + 1); return { id: val(own, 'numId') ?? up.id, level: val(own, 'ilvl') ?? up.level }; };
  const levelsOf = new Map();
  const levels = (numId) => {
    if (!levelsOf.has(numId)) {
      const from = base.get(val(num.get(numId), 'abstractNumId'));
      const read = (el) => ({ format: val(el, 'numFmt'), text: val(el, 'lvlText') ?? '', start: Number(val(el, 'start') ?? 1) });
      const out = [];
      for (const el of kids(from, 'lvl')) out[Number(el.getAttributeNS(W, 'ilvl'))] = read(el);
      for (const over of kids(num.get(numId), 'lvlOverride')) { const k = Number(over.getAttributeNS(W, 'ilvl')); const [lvl] = kids(over, 'lvl'); if (lvl) out[k] = read(lvl); const at = val(over, 'startOverride'); if (at) out[k] = { ...out[k], start: Number(at) }; }
      levelsOf.set(numId, { list: out, key: kids(num.get(numId), 'lvlOverride').length ? `n${numId}` : `a${val(num.get(numId), 'abstractNumId')}` });
    }
    return levelsOf.get(numId);
  };
  const counts = new Map();
  return (p) => {
    const props = kids(p, 'pPr')[0];
    const own = kids(props, 'numPr')[0];
    const from = ofStyle(val(props, 'pStyle') ?? normal);
    const id = val(own, 'numId') ?? from.id;
    if (!id || id === '0' || !num.has(id)) return '';
    const { list, key } = levels(id);
    const level = Number(val(own, 'ilvl') ?? from.level ?? 0);
    const now = counts.get(key) ?? [];
    now[level] = (now[level] ?? (list[level]?.start ?? 1) - 1) + 1;
    now.length = level + 1;
    counts.set(key, now);
    return numberText(level, now, list);
  };
}

async function readSlides(bytes) {
  const pack = await openPackage(bytes);
  const slides = inOrder(pack, pack.names(/^ppt\/slides\/slide\d+\.xml$/));
  return { paras: tidy(slides.flatMap((name) => [...pack.xml(name).getElementsByTagNameNS(A, 'p')].map((p) => wordText(p, A)))) };
}

/* ---------- PDF ---------- */
async function readPdf(bytes, { name, askPassword, progress }) {
  let source;
  for (let password; !source;) {
    try { source = await openPdf(bytes, name, password); } catch (e) {
      if (!(e instanceof NeedPassword)) throw e;
      password = await askPassword(name, e.message);
      if (password === null || password === undefined) throw Object.assign(new Error('stop'), { stopped: true });
    }
  }
  const pages = await pagesOf(source, (r) => progress(r, 'PDF 를 읽는 중'));
  if (pages.some((lines) => lines.length)) return { paras: fromPages(pages) };
  const read = await readable(source, (r, label) => progress(r, label ?? '사진 속 글자를 읽는 중'));
  if (!read) throw new Error('이 PDF 에서 읽을 수 있는 글을 찾지 못했어요');
  return { paras: fromPages(await pagesOf(await openPdf(read, name), () => {})), note: '사진으로 된 PDF 라 글자를 읽어서 견줬어요. 잘못 읽은 글자가 달라진 곳으로 나올 수 있어요' };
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
