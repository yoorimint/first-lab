// 넣은 사진들과 되돌리기. 사진 한 장 = { id, name, type, base(그림), shapes(얹은 것), words(읽은 글줄) }
const MOST = 16.7e6; // 아이폰 브라우저가 그릴 수 있는 가장 큰 그림
const STEPS = 40;

export const book = { pages: [], now: 0, picked: null };
export const page = () => book.pages[book.now];
export const shape = () => page()?.shapes.find((s) => s.id === book.picked) ?? null;

let count = 0;
export const newId = () => { count += 1; return count; };

/* 고친 것은 늘 새 사본으로 바꿔 넣으므로, 지난 모습은 목록만 갖고 있으면 됨 */
const past = [];
const copyOf = () => ({ pages: book.pages.map((p) => ({ ...p })), now: book.now });
export const keep = () => { past.push(copyOf()); if (past.length > STEPS) past.shift(); };
export const canUndo = () => past.length > 0;
export function undo() {
  const last = past.pop();
  if (last) Object.assign(book, last, { picked: null });
  return !!last;
}

export function put(next) { page().shapes = page().shapes.some((s) => s.id === next.id) ? page().shapes.map((s) => (s.id === next.id ? next : s)) : [...page().shapes, next]; }
export function drop(id) { page().shapes = page().shapes.filter((s) => s.id !== id); if (book.picked === id) book.picked = null; }

export const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

export async function openPhoto(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch {
    if (/svg/.test(file.type)) throw new Error('SVG 그림은 열 수 없어요. 화면을 캡처해서 넣어 주세요');
    throw new Error(/hei[cf]/i.test(file.type + file.name) ? '아이폰 전용 형식(HEIC) 사진이라 이 브라우저에서 못 열어요. 화면을 캡처해서 넣어 주세요' : '사진 파일이 아니거나 깨진 파일이에요');
  }
  const scale = Math.min(1, Math.sqrt(MOST / (bitmap.width * bitmap.height)));
  const base = canvasOf(Math.floor(bitmap.width * scale), Math.floor(bitmap.height * scale));
  const ctx = base.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, base.width, base.height);
  bitmap.close();
  return { id: newId(), name: file.name || '사진', type: file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', base, shapes: [], words: null };
}

export function cut(base, { x, y, w, h }) {
  const out = canvasOf(w, h);
  out.getContext('2d').drawImage(base, -x, -y);
  return out;
}
export function turn(base) {
  const out = canvasOf(base.height, base.width);
  const ctx = out.getContext('2d');
  ctx.translate(base.height, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(base, 0, 0);
  return out;
}
