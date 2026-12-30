// 글·워드·한글·EPUB·PDF 파일을 책 토막으로 → { title, author, cover, blocks, images: Map(이름 → 점), note }
import { decode } from '../../pdf/js/decode.js';
import { zipLib } from '../../pdf/js/libs.js';
import { canvasBlob, tick } from '../../pdf/js/view.js';
import { readHwp } from '../../hwp/js/engine.js';
import { kindOf, readDoc } from '../../diff/js/read.js';
import { para, toBlocks } from './blocks.js';
import { fromEpub } from './unepub.js';
import { fromHwpx } from './hwpx.js';
import { mammoth } from './libs.js';
import { fromPaper, isForeign } from './paper.js';
import { nameToBook, toParas } from './text.js';

export const ACCEPT = '.txt,.md,.epub,.hwp,.hwpx,.docx,.docm,.pdf,text/plain,application/epub+zip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const WIDEST = 1600; // 전자책 기기의 화면보다 큰 그림은 줄임
const HEAVY = 1.5e6;

let made = 0;
/** 그림 창고: 같은 그림은 한 번만 담고, 전자책이 모르는 종류는 바꾸거나 뺌 */
export function pictures() {
  const images = new Map();
  let lost = 0;
  const jobs = [];
  return {
    images,
    get lost() { return lost; },
    /** 점을 담고 이름을 줌. 못 쓰는 그림이면 null */
    add(bytes) {
      const ext = extOf(bytes);
      if (!ext) { lost += 1; return null; }
      made += 1;
      const heavy = ext === 'webp' || ext === 'bmp' || (bytes.length > HEAVY && ext !== 'gif' && ext !== 'svg');
      const name = `p${made}.${heavy ? 'jpg' : ext}`;
      images.set(name, bytes);
      if (heavy) jobs.push(lighten(bytes).then((light) => { images.set(name, light); }));
      return name;
    },
    async settle() { await Promise.all(jobs); },
  };
}
export function extOf(b) {
  const head = String.fromCharCode(...b.subarray(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (head.startsWith('\x89PNG')) return 'png';
  if (head.startsWith('GIF8')) return 'gif';
  if (/^RIFF[^]{4}WEBP/.test(head)) return 'webp';
  if (head.startsWith('BM')) return 'bmp';
  return null;
}
export async function lighten(bytes, widest = WIDEST) {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const part = Math.min(1, widest / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * part)), height: Math.max(1, Math.round(bitmap.height * part)) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.88)).arrayBuffer());
}

/** 워드: 제목 모양은 장으로, 모양 없이 글씨만 키운 짧은 줄은 '큰 줄'로 */
async function fromWord(bytes, shelf, mark) {
  const lib = await mammoth();
  const large = new Map(); // 큰 줄의 글 → 1~3
  const body = [];
  const visit = (node) => { if (node.type === 'paragraph') { const runs = []; const dig = (n) => { if (n.type === 'run') runs.push({ size: n.fontSize, text: textIn(n) }); else n.children?.forEach(dig); }; dig(node); const text = runs.map((r) => r.text).join(''); if (text.trim()) body.push({ text: text.trim(), size: Math.max(...runs.filter((r) => r.text.trim()).map((r) => r.size ?? 0)) }); } else node.children?.forEach(visit); };
  const options = {
    transformDocument: (doc) => { visit(doc); for (const [text, big] of bigLines(body)) large.set(text, big); return doc; },
    convertImage: lib.images.imgElement(async (image) => { const data = new Uint8Array(await image.readAsArrayBuffer()); return { src: `book:${shelf.add(data) ?? ''}` }; }),
    styleMap: ['u => u', 'strike => s', "p[style-name='Title'] => p.book-title:fresh", "p[style-name='제목'] => p.book-title:fresh", "p[style-name='Subtitle'] => p:fresh"],
  };
  const { value } = await lib.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }, options);
  const page = new DOMParser().parseFromString(value, 'text/html');
  const notes = page.querySelector('li[id^="footnote-"],li[id^="endnote-"]')?.parentElement;
  if (notes) notes.before(Object.assign(page.createElement('h2'), { textContent: '주석' }));
  const blocks = toBlocks(page.body, { mark, image: (src) => src.replace(/^book:/, '') || null });
  const name = blocks.slice(0, 6).find(({ name: own }) => own); // '제목' 모양으로 적은 줄은 책 제목
  if (name) name.off = true;
  for (const block of blocks) if (!block.level && large.has(block.text)) block.big = large.get(block.text);
  return { blocks, ...(name ? { title: name.text } : {}) };
}
const textIn = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textIn).join(''));
/** 글씨 크기로 본 제목. lines: [{ text, size }] → [[글, 1~3], …] */
export function bigLines(lines) {
  const count = new Map();
  for (const { text, size } of lines) count.set(size, (count.get(size) ?? 0) + text.length);
  const usual = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
  const found = lines.filter(({ text, size }) => size >= usual * 1.18 && text.length <= 46);
  const sizes = [...new Set(found.map(({ size }) => size))].sort((a, b) => b - a);
  return found.map(({ text, size }) => [text, Math.min(3, sizes.indexOf(size) + 1)]);
}

/** 이름이 아니라 내용으로 가림 */
function typeOf(bytes) {
  const kind = kindOf(bytes);
  if (kind !== 'zip') return kind;
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200)) + new TextDecoder('latin1').decode(bytes.subarray(-20000));
  return /application\/epub\+zip|META-INF\/container\.xml/.test(head) ? 'epub' : 'zip';
}

/** more: { progress, askPassword } */
export async function readBook(file, more) {
  if (!file.size) throw new Error('속이 빈 파일이에요. 다른 파일을 골라 주세요');
  const named = nameToBook(file.name);
  const shelf = pictures();
  const bytes = new Uint8Array(await file.arrayBuffer());
  made += 1;
  const mark = `f${made}-`; // 파일마다 다른 자리 이름
  await tick();
  const type = /^(image|audio|video)\//.test(file.type) ? 'media' : typeOf(bytes);
  if (type === 'media') throw new Error('글이 든 파일이 아니에요. TXT, 한글, 워드, PDF, EPUB 파일을 골라 주세요');
  if (type === 'zip' && /\.(epub|docx|hwpx)$/i.test(file.name)) throw new Error('파일이 깨졌어요. 다시 받아서 넣어 주세요');
  if (type === 'zip') throw new Error('압축 파일이에요. 풀어서 글 파일만 넣어 주세요');
  let got;
  if (type === 'epub') got = await fromEpub(bytes, shelf, mark);
  else if (type === 'docx') got = await fromWord(bytes, shelf, mark);
  else if (type === 'hwp') { const { unzipSync } = await zipLib(); got = fromHwpx(unzipSync((await readHwp(bytes, more.progress)).hwpx()), shelf); }
  else if (type === 'txt') {
    const text = decode(bytes);
    if (text === null) throw new Error('글이 든 파일이 아니에요. TXT, 한글, 워드, PDF, EPUB 파일을 골라 주세요');
    got = { raw: text, blocks: fromText(text) };
  } else {
    let word; // 두 번 열어도 암호는 한 번만 묻게
    const { paras } = await readDoc(file, { ...more, askPassword: async (...asked) => { word = await more.askPassword(...asked); return word; } });
    if (type === 'pdf' && isForeign(paras)) {
      const askPassword = async (...asked) => { const said = word ?? await more.askPassword(...asked); word = undefined; return said; };
      try { got = await fromPaper(bytes, shelf, { ...more, name: file.name, askPassword }); } catch (e) { console.warn(e); }
    }
    got ??= { blocks: paras.map((text) => para(text.replace(/[\n\u0001-\u001f]/g, ' '))) };
    if (type === 'pdf') got.note ??= 'PDF 에서는 글만 가져왔어요. 그림과 표가 있던 자리는 미리보기에서 확인해 주세요.';
  }
  if (!got.blocks.some(({ text, pic }) => text || pic)) throw new Error('글을 찾지 못했어요. 사진으로만 된 파일일 수 있어요');
  await shelf.settle();
  return { title: named.title, author: named.author, cover: null, ...got, type, images: shelf.images, note: [got.note, shelf.lost && `옮길 수 없는 그림 ${shelf.lost}개는 뺐어요.`].filter(Boolean).join(' ') };
}

const STAR = /^(?:[*＊·・•◆◇■□★☆○●※~\-–—=_#+]\s*){1,30}$/; // 장면이 바뀌는 표시
export const fromText = (raw, how) => toParas(raw, how).map(({ text, gap }) => (STAR.test(text) && text.length < 60 ? { text, gap, html: `<p class="star">${para(text.length > 12 ? '* * *' : text).html.slice(3, -4)}</p>` } : para(text, { gap })));
