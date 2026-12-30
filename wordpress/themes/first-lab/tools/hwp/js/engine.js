// 한글 문서 부품(rhwp) 불러오기와 파일 열기
import { zipLib } from '../../pdf/js/libs.js';

const at = (path) => new URL(`../vendor/rhwp-0.8.7/${path}`, import.meta.url).href;
const pen = document.createElement('canvas').getContext('2d');
let loading;

/** 부품은 처음 파일을 열 때 한 번만 받음 (약 4.4MB) */
export function engine(progress = () => {}) {
  loading ??= (async () => {
    globalThis.measureTextWidth = (font, text) => { if (pen.font !== font) pen.font = font; return pen.measureText(text).width; }; // 부품이 글자 폭을 물을 때 씀
    const [lib, response, { gunzipSync }] = await Promise.all([import(at('rhwp.js')), fetch(at('rhwp.wasm.gz.bin')), zipLib()]);
    if (!response.ok) throw new Error('Failed to fetch');
    await lib.default({ module_or_path: gunzipSync(await received(response, progress)) });
    return lib;
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

async function received(response, progress) {
  const total = Number(response.headers.get('content-length')) || 4.4e6;
  const reader = response.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    progress(Math.min(1, size / total));
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** 문서에 나온 글자만큼 대신 쓸 글꼴을 받음 (윈도우에는 바탕·맑은 고딕이 있음). 늦으면 기다리지 않고 기기 글꼴로 */
async function loadFonts(text) {
  if (/Windows/.test(navigator.userAgent) || !document.fonts) return;
  const letters = [...new Set(text)].join('');
  const fonts = ['16px "Nanum Myeongjo"', 'bold 16px "Nanum Myeongjo"', '16px "Noto Sans KR"', 'bold 16px "Noto Sans KR"'];
  await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f, letters).catch(() => {}))), new Promise((ok) => { setTimeout(ok, 6000); })]);
}

export const plainText = (doc) => JSON.parse(doc.getTextFileText()).replace(/\r\n/g, '\n').trim();

/** 이름이 아니라 내용의 첫 글자로 가림 (카톡·드라이브에서 받은 파일은 확장자가 없기도 함) */
export function wrongFile(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 64));
  if (/^(\xd0\xcf\x11\xe0|PK\x03\x04|HWP Document File)/.test(head) || head.includes('<?xml')) return '';
  if (head.includes('%PDF')) return 'PDF 파일이에요. 무료 도구의 PDF 편집에서 열어 주세요';
  return '한글 파일(HWP, HWPX)이 아니에요. 다른 파일을 골라 주세요';
}

async function opener(bytes, progress) {
  const wrong = wrongFile(bytes);
  if (wrong) throw new Error(wrong);
  const { HwpDocument } = await engine(progress);
  return () => {
    try { return new HwpDocument(bytes); } catch (e) { throw new Error(why(String(e))); }
  };
}

/** 화면에 그리지 않고 글만. hwpx(): 표의 칸까지 볼 수 있게 HWPX 로 옮긴 것 */
export async function readHwp(bytes, progress) {
  const open = await opener(bytes, progress);
  const using = (read) => { const doc = open(); try { return read(doc); } finally { doc.free(); } };
  return { text: using(plainText), hwpx: () => using((doc) => doc.exportHwpx()) };
}

/** 새 한글 문서. text: 곧 채울 글 (글꼴을 미리 받아야 줄 폭이 맞음) */
export async function blankHwp(text, progress) {
  const { HwpDocument } = await engine(progress);
  await loadFonts(text);
  const doc = HwpDocument.createEmpty();
  doc.createBlankDocument();
  return doc;
}

/** HWPX 로 옮기면 줄의 세로 자리가 비어, 그대로 HWP 로 적으면 쪽이 엉뚱한 데서 나뉨. 한꺼번에 다시 재면 자리가 모두 같은 값이 되므로 문단마다 한 글자를 넣었다 뺌 */
export function measureAgain(doc) {
  doc.beginBatch(); // 문단마다 쪽을 다시 나누지 않게. 긴 문서에서 수십 배 빠름
  doc.reflowLinesegs();
  for (let section = 0; section < doc.getSectionCount(); section += 1) {
    for (let i = 0; i < doc.getParagraphCount(section); i += 1) { doc.insertText(section, i, 0, ' '); doc.deleteText(section, i, 0, 1); }
  }
  doc.endBatch();
}
/** 새로 만든 문서를 파일로. HWP 는 HWPX 로 한 번 적었다 다시 읽어서 적음 (바로 적으면 새 표의 정보 칸이 표준보다 짧음) */
export const newHwpFile = async (doc, end) => (end === 'hwpx' ? doc.exportHwpx() : hwpFrom(doc.exportHwpx()));
async function hwpFrom(hwpx) {
  const { HwpDocument } = await engine();
  const again = new HwpDocument(hwpx);
  measureAgain(again);
  const bytes = again.exportHwp();
  again.free();
  return bytes;
}

export async function openHwp(bytes, progress) {
  const open = await opener(bytes, progress);
  const first = open();
  await loadFonts(plainText(first));
  first.free();
  return open(); // 글꼴이 준비된 뒤 다시 열어야 줄 폭이 맞음
}

function why(message) {
  if (/암호|password|encrypt/i.test(message)) return '암호가 걸린 한글 파일이에요. 한글에서 암호를 푼 뒤 다시 넣어 주세요';
  if (/UNSUPPORTED_FILE_FORMAT|지원하지 않는/.test(message)) return '한글 파일(HWP, HWPX)이 아니거나 너무 오래된 형식이에요';
  return '이 파일은 열지 못했어요. 파일이 깨졌거나 아직 지원하지 않는 내용이 있어요';
}
