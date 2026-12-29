// PC 의 폴더를 직접 다룸 (크롬·엣지·웨일 PC 판): 폴더 고르기 → 이름 바꾸고 옮기기 → 되돌리기. 파일 내용은 건드리지 않고, 지우는 일도 없음
import { shelf } from '../../pdf/js/shelf.js';
import { isJunk, nfc } from './names.js';

export const canUseFolder = () => 'showDirectoryPicker' in window && 'move' in (globalThis.FileSystemFileHandle?.prototype ?? {}) && !navigator.userAgentData?.mobile;
const MOST = 20000;

/** 폴더 고르는 창. 그냥 닫으면 null */
export async function pickFolder() {
  try { return await window.showDirectoryPicker({ id: 'fl-files', mode: 'readwrite' }); } catch (e) {
    if (e.name === 'AbortError') return null;
    throw new Error('이 폴더는 브라우저가 못 열게 막아 둔 곳이에요. 안에 새 폴더를 만들어 파일을 옮긴 뒤 그 폴더를 골라 주세요');
  }
}
/** 폴더 안의 파일 목록 [{ name, folder, handle, dir }]. 크기와 날짜는 fileOf 로 따로 읽음 */
export async function scan(root) {
  const items = [];
  const walk = async (dir, folder) => {
    for await (const handle of dir.values()) {
      if (items.length >= MOST) return;
      if (handle.kind === 'directory') await walk(handle, folder ? `${folder}/${handle.name}` : handle.name);
      else if (!isJunk(handle.name)) items.push({ name: handle.name, folder, handle });
    }
  };
  await walk(root, '');
  return items;
}

const key = (folder, name) => nfc(`${folder}/${name}`).toLowerCase();
/** 길로 폴더 열기. make 면 없을 때 만들고, 새로 만든 길을 made 에 적음 */
function opener(root, make = false, made = []) {
  const known = new Map([['', Promise.resolve(root)]]);
  const open = (path) => {
    if (!known.has(path)) {
      const cut = path.lastIndexOf('/');
      const name = path.slice(cut + 1);
      known.set(path, open(cut < 0 ? '' : path.slice(0, cut)).then(async (up) => {
        try { return await up.getDirectoryHandle(name); } catch (e) {
          if (!make) throw e;
          const dir = await up.getDirectoryHandle(name, { create: true });
          made.push(path);
          return dir;
        }
      }));
    }
    return known.get(path);
  };
  return open;
}

const isThere = (dir, name) => dir.getFileHandle(name).then(() => true, () => false);
/** 그 이름이 비어 있을 때만 옮김. move 는 있는 파일을 말없이 덮어써서, 옮기기 전에 늘 봄 */
async function moveTo(handle, dir, name, sameFolder) {
  if (await isThere(dir, name)) throw new DOMException('이미 있음', 'InvalidModificationError');
  await (sameFolder ? handle.move(name) : handle.move(dir, name));
}
/** 비켜 뒀는데 갈 자리로 못 간 파일을 제 이름으로. 그새 찼으면 뒤에 번호 */
async function putBack({ handle, name, folder }, open) {
  const dir = await open(folder);
  const [, stem, ext] = /^(.*?)(\.[^.]*)?$/s.exec(name);
  for (let n = 1; n < 100; n += 1) if (await moveTo(handle, dir, n > 1 ? `${stem} (${n})${ext ?? ''}` : name, true).then(() => true, () => false)) return;
}

/** 파일 옮기기. work: [{ handle, name, folder, to: { name, folder }, mark }]. mark 가 있으면 먼저 그 이름으로 비켜 둠 */
async function moveAll(work, open, progress) {
  const [done, failed] = [[], []];
  const marked = work.filter((w) => w.mark);
  let n = 0;
  const step = () => progress((n += 1) / (marked.length + work.length));
  const aside = new Set();
  for (const w of marked) {
    try { await w.handle.move(w.mark); aside.add(w); } catch { /* 아래에서 다시 해 보고 알림 */ }
    step();
  }
  for (const w of work) {
    try {
      await moveTo(w.handle, await open(w.to.folder), w.to.name, w.folder === w.to.folder);
      done.push(w);
    } catch (e) {
      if (aside.has(w)) await putBack(w, open);
      failed.push({ name: w.name, why: e.name });
    }
    step();
  }
  return { done, failed };
}
/** 지금 있는 자리로 다른 파일이 올 예정이거나 대소문자만 바뀌면, 먼저 비켜 둘 이름을 붙임 */
function setMarks(work, word) {
  const wanted = new Set(work.map((w) => key(w.to.folder, w.to.name)));
  const stamp = Date.now().toString(36);
  work.forEach((w, i) => { if (wanted.has(key(w.folder, w.name))) w.mark = `~${word} ${stamp}${i}${/\.[^.]{1,8}$/.exec(w.name)?.[0] ?? ''}`; });
  return work;
}

/** plan: settle 의 결과. 하나가 안 돼도 나머지는 함. 되돌릴 기록은 시작하기 전에 남겨, 하다가 꺼져도 되돌릴 수 있음 → { done, failed: [{ name, why }], log } */
export async function apply(root, plan, progress = () => {}) {
  const made = [];
  const work = setMarks(plan.filter((p) => p.changed).map(({ item, folder, name }) => ({ handle: item.handle, name: item.name, folder: item.folder, size: item.size, time: item.time, to: { name, folder } })), '바꾸는 중');
  const note = (list, whole) => ({ root, made, day: Date.now(), whole, moves: list.map(({ handle: _, ...rest }) => rest) });
  await keepLog(note(work, false));
  const { done, failed } = await moveAll(work, opener(root, true, made), progress);
  const log = note(done, true);
  await (done.length ? keepLog(log) : forgetLog());
  return { done: done.length, failed, log };
}

/** 기록에 적힌 파일이 지금 어디 있는지. 다 끝내지 못한 기록이면 크기와 시각이 같은 것만 (다른 파일을 건드리지 않게) */
async function findNow({ folder, name, to, mark, size, time }, whole, open) {
  const at = async (dir, title) => {
    try {
      const handle = await (await open(dir)).getFileHandle(title);
      if (whole) return handle;
      const file = await handle.getFile();
      return file.size === size && file.lastModified === time ? handle : null;
    } catch { return null; }
  };
  if (!whole && mark) { const handle = await at(folder, mark); if (handle) return { handle, name: mark, folder }; }
  const handle = await at(to.folder, to.name);
  return handle && { handle, name: to.name, folder: to.folder };
}
/** 바꾼 것을 처음 이름과 자리로 → { done, failed } */
export async function restore({ root, moves, made, whole }, progress = () => {}) {
  if (await root.requestPermission?.({ mode: 'readwrite' }) === 'denied') throw new Error('폴더를 고쳐도 된다고 허락해야 되돌릴 수 있어요');
  const open = opener(root);
  const [work, lost] = [[], []];
  for (const move of moves) {
    const now = await findNow(move, whole, open);
    if (now) work.push({ ...now, to: { name: move.name, folder: move.folder } });
    else if (whole) lost.push({ name: move.to.name, why: 'NotFoundError' });
  }
  const { done, failed } = await moveAll(setMarks(work, '되돌리는 중'), open, progress);
  for (const path of [...made].reverse()) { // 우리가 만든 폴더만, 비었을 때만 지워짐
    const cut = path.lastIndexOf('/');
    await open(cut < 0 ? '' : path.slice(0, cut)).then((up) => up.removeEntry(path.slice(cut + 1))).catch(() => {});
  }
  return { done: done.length, failed: [...lost, ...failed] };
}

/* ---------- 되돌리기를 다음에 와서도 ---------- */
const store = shelf('fl-files', 'undo');
export const keepLog = (log) => store.put({ log });
export const keptLog = () => store.get('log');
export const forgetLog = () => store.clear();
