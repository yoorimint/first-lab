// 일꾼에게 시키기와 사진 열기
import { exifOf, hasNotes } from './info.js';
import { fitUnder } from './size.js';

const file = new URL('./worker.js', import.meta.url).href;
let worker = null;
let count = 0;
const waiting = new Map();
function ask(act, args = {}, move = []) {
  if (!worker) {
    worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
    const drop = (why) => { console.warn(why); for (const { no } of waiting.values()) no(new Error('사진을 만드는 부품을 불러오지 못했어요. 인터넷을 확인하고 다시 해 주세요')); waiting.clear(); worker = null; };
    worker.onmessage = ({ data }) => { const { ok, no } = waiting.get(data.id) ?? {}; waiting.delete(data.id); if (data.failed) no?.(new Error(data.failed)); else ok?.(data); };
    worker.onerror = (e) => drop(e.message);
  }
  count += 1;
  const id = count;
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, act, ...args }, move); });
}

const APPLE = /iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
const MOST = APPLE ? 16.7e6 : 60e6; // 브라우저가 한 장에 그릴 수 있는 픽셀

export const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
const brush = (canvas) => { const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high'; return ctx; };

/** 앞머리로 진짜 형식을 앎 (이름만 .jpg 로 바꾼 아이폰 사진이 흔함) */
export function kindOf(bytes) {
  const text = String.fromCharCode(...bytes.subarray(0, 32));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (text.startsWith('\x89PNG')) return 'png';
  if (text.startsWith('GIF8')) return 'gif';
  if (text.startsWith('BM')) return 'bmp';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return 'webp';
  if (text.slice(4, 8) === 'ftyp') return /avi[fs]/.test(text.slice(8, 32)) ? 'avif' : /hei[cxmsv]|hev[cx]|mif1|msf1/.test(text.slice(8, 32)) ? 'heic' : 'video';
  return '';
}

/** 움직이는 그림인지 (GIF·WebP·PNG). 앞부분에 적혀 있음 */
const isMoving = (bytes) => /NETSCAPE2\.0|ANIM|acTL/.test(String.fromCharCode(...bytes.subarray(0, 4000)));

/** 사진 → { canvas, kind, exif, noted(적힌 정보가 있음), shrunk, seeThrough, moving } */
export async function openPhoto(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const kind = kindOf(bytes);
  if (kind === 'video') throw new Error('동영상이에요. 사진만 넣어 주세요');
  let picture;
  try { picture = await createImageBitmap(new Blob([bytes], { type: blob.type || 'image/jpeg' })); } catch {
    if (kind !== 'heic') throw new Error(kind ? '깨진 사진이라 열 수 없어요' : '사진 파일이 아니에요');
    const { data, width, height } = await ask('heic', { bytes: bytes.slice() }).catch(() => { throw new Error('이 아이폰 사진은 풀지 못했어요'); });
    picture = await createImageBitmap(new ImageData(data, width, height));
  }
  const scale = Math.min(1, Math.sqrt(MOST / (picture.width * picture.height)));
  const canvas = canvasOf(Math.floor(picture.width * scale), Math.floor(picture.height * scale));
  brush(canvas).drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return { canvas, kind, exif: exifOf(bytes), noted: kind === 'heic' || (kind === 'jpg' ? !!exifOf(bytes) : hasNotes(bytes)), shrunk: scale < 1, moving: ['gif', 'webp', 'png'].includes(kind) && isMoving(bytes), seeThrough: ['png', 'webp', 'gif', 'avif'].includes(kind) && hasHoles(canvas) };
}
/** 비치는 곳이 있는지. 작게 줄여 봄 */
function hasHoles(canvas) {
  const small = canvasOf(Math.min(400, canvas.width), Math.min(400, canvas.height));
  const ctx = brush(small);
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = ctx.getImageData(0, 0, small.width, small.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** 줄여 그리기: 반씩 줄여야 글자가 덜 뭉개짐. part 는 원본에서 쓸 네모, white 는 비치는 곳을 흰색으로 */
export function redraw(source, width, height, { part = null, white = false } = {}) {
  let from = source;
  let { x, y, w, h } = part ?? { x: 0, y: 0, w: source.width, h: source.height };
  while (w > width * 2 && h > height * 2) {
    const half = canvasOf(w / 2, h / 2);
    brush(half).drawImage(from, x, y, w, h, 0, 0, half.width, half.height);
    [from, x, y, w, h] = [half, 0, 0, half.width, half.height];
  }
  const out = canvasOf(width, height);
  const ctx = brush(out);
  if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height); }
  ctx.drawImage(from, x, y, w, h, 0, 0, out.width, out.height);
  return out;
}

/** 새 파일 만들기 → { bytes, width, height, quality, over }. plan: { type, width, height, part, limit, quality, fixed }
 * still(): 설정이 바뀌어 더 할 필요가 없으면 false */
export async function build(source, plan, still) {
  let held = '';
  const white = plan.type === 'jpg';
  const encode = async (width, height, quality) => {
    if (!still()) throw new Error('그만');
    if (held !== `${width}x${height}`) {
      const canvas = redraw(source, width, height, { part: plan.part, white });
      const { data } = brush(canvas).getImageData(0, 0, canvas.width, canvas.height);
      await ask('hold', { data: data.buffer, width: canvas.width, height: canvas.height }, [data.buffer]);
      held = `${width}x${height}`;
    }
    const { bytes } = await ask('encode', { type: plan.type, quality });
    return { bytes, size: bytes.length };
  };
  if (plan.limit) return fitUnder({ ...plan, limit: plan.limit - (plan.room ?? 0) }, encode);
  return { ...(await encode(plan.width, plan.height, plan.quality)), width: plan.width, height: plan.height, quality: plan.quality, over: false };
}
