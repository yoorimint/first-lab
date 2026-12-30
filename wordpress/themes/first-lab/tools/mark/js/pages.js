// 넣은 사진들과 되돌리기. 사진 한 장 = { id, name, type, base(그림), shapes(얹은 것), words(읽은 글줄) }
const MOST = 16.7e6; // 아이폰 브라우저가 그릴 수 있는 가장 큰 그림
const STEPS = 40;

export const book = { pages: [], now: 0, picked: null };
export const page = () => book.pages[book.now];
export const shape = () => page()?.shapes.find((s) => s.id === book.picked) ?? null;

let count = 0;
export const newId = () => { count += 1; return count; };

/* 고친 것은 늘 새 사본으로 바꿔 넣으므로, 지난 모습은 목록만 갖고 있으면 됨. extra: 안내 문구처럼 같이 되돌릴 것 */
let past = [];
let future = [];
let extra = { take: () => ({}), give() {} };
export const alsoKeep = (take, give) => { extra = { take, give }; };
const copyOf = () => ({ pages: book.pages.map((p) => ({ ...p })), now: book.now, more: extra.take() });
export const keep = () => { past = [...past, copyOf()].slice(-STEPS); future = []; };
/** 되돌렸을 때 보여 줄 사진: 보던 사진이 바뀌었으면 그대로, 아니면 바뀐 사진 */
export function changedAt(before, after, now) {
  const differs = (p, i) => p && after[i] && (p.shapes !== after[i].shapes || p.base !== after[i].base);
  if (differs(before[now], now)) return now;
  const at = before.findIndex(differs);
  return at < 0 ? now : at;
}
/** 사진을 더 넣는 일은 되돌리기에 안 걸림: 지난 모습에도 새 사진을 넣어 둠 */
export function addPages(list) {
  const more = (p) => ({ ...p, pages: [...p.pages, ...list.map((one) => ({ ...one }))] });
  past = past.map(more);
  future = []; // 다시 하기를 남겨 두면 새 사진을 넣은 뒤 엉뚱한 옛일이 나옴
  book.pages = [...book.pages, ...list];
}
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;
function go(from, to) {
  const next = from.at(-1);
  if (!next) return [from, to, false];
  const here = copyOf();
  Object.assign(book, { pages: next.pages, now: changedAt(here.pages, next.pages, here.now), picked: null });
  extra.give(next.more);
  return [from.slice(0, -1), [...to, here], true];
}
export function undo() { let done; [past, future, done] = go(past, future); return done; }
export function redo() { let done; [future, past, done] = go(future, past); return done; }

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
  return { id: newId(), name: file.name || '사진', type: file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', base, shapes: [], words: null, shrunk: scale < 1 };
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
