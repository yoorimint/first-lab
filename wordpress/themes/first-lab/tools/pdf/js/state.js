// 작업대의 상태. 바꿀 때마다 새 목록을 만들어 끼우므로 되돌리기는 앞의 목록으로 돌아가기만 하면 된다.
//   files  [{id, name, color}]                          넣은 파일 (합치는 순서)
//   pages  [{id, file, src, index, rotate, marks}]      쪽 (저장될 순서)
//   sources Map(id → 원본)                              실제 PDF 내용 (view.js)
import { newId } from './view.js';

const COLORS = ['#c4281c', '#1b7a4b', '#9a5b00', '#7a3fa0', '#0f7285', '#5b606b', '#b0306a'];
const MAX_UNDO = 30;

export const sources = new Map();
export let now = { files: [], pages: [] };
export const picked = new Set(); // 고른 쪽의 id
const past = [];
let watcher = () => {};
export const onChange = (fn) => { watcher = fn; };

export function change(next, { keepPicked = false } = {}) {
  past.push(now);
  if (past.length > MAX_UNDO) past.shift();
  now = { ...now, ...next };
  settle(keepPicked);
}

function settle(keepPicked) {
  const ids = new Set(now.pages.map((p) => p.id));
  for (const id of picked) if (!keepPicked || !ids.has(id)) picked.delete(id);
  now = { ...now, files: now.files.filter((f) => now.pages.some((p) => p.file === f.id)) };
  const used = new Set([now, ...past].flatMap((s) => s.pages.map((p) => p.src))); // 되돌릴 때 쓸 것만 남기고 메모리를 비움
  for (const [id, s] of sources) if (!used.has(id)) { s.view.loadingTask.destroy(); sources.delete(id); }
  watcher();
}

export const canUndo = () => past.length > 0;
export function undo() {
  if (!past.length) return;
  now = past.pop();
  settle(true);
}

const pageOf = (source, index, file) => ({ id: newId(), file, src: source.id, index, rotate: 0, marks: [] });

/** 연 원본들을 맨 뒤에 붙임 */
export function addSources(list) {
  const files = [...now.files];
  const pages = [...now.pages];
  for (const s of list) {
    sources.set(s.id, s);
    const color = COLORS.find((c) => !files.some((f) => f.color === c)) ?? COLORS[files.length % COLORS.length];
    files.push({ id: s.id, name: s.name, color });
    for (let i = 0; i < s.count; i++) pages.push(pageOf(s, i, s.id));
  }
  change({ files, pages });
}

/** 새로 만든 PDF 로 작업대를 바꿈. 쪽 수가 그대로면 어느 파일에서 온 쪽인지 표시도 그대로 */
export function replaceAll(source, from = now.pages) {
  sources.set(source.id, source);
  const same = source.count === from.length;
  change({ pages: Array.from({ length: source.count }, (_, i) => pageOf(source, i, same ? from[i].file : from[0].file)) });
}

/** 만든 파일로 처음부터 이어서 함 (되돌리기로 앞의 작업에 돌아갈 수 있음) */
export function startWith(source) {
  sources.set(source.id, source);
  change({ files: [{ id: source.id, name: source.name, color: COLORS[0] }], pages: Array.from({ length: source.count }, (_, i) => pageOf(source, i, source.id)) });
}

export function insertSource(source, at) {
  sources.set(source.id, source);
  const near = now.pages[Math.max(0, at - 1)] ?? now.pages[0];
  const pages = [...now.pages];
  pages.splice(at, 0, ...Array.from({ length: source.count }, (_, i) => pageOf(source, i, near.file)));
  change({ pages });
}

/** 파일 순서를 바꾸면 그 파일의 쪽들도 묶음째 따라감 */
export function orderFiles(files) {
  change({ files, pages: files.flatMap((f) => now.pages.filter((p) => p.file === f.id)) });
}

export const editPages = (fn, options) => change({ pages: now.pages.map(fn) }, options);
export const pickedIndexes = () => now.pages.flatMap((p, i) => (picked.has(p.id) ? [i] : []));
