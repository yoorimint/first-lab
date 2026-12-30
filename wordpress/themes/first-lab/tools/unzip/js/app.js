// 압축 풀기·만들기 화면. 푸는 일은 worker.js, 정하는 일은 plan.js
import { bundles } from '../../files/js/zip.js';

import { fileSize } from '../../pdf/js/ranges.js';
import { askPassword, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { ask, stop } from './libs.js';
import { folders, gather, isArchive, isJunk, kindOf, pack, packNames, riskOf, safePath, soleFolder, splitOf, stemOf, titleOf, flatNames, unique } from './plan.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const toFolder = 'showDirectoryPicker' in window && !matchMedia('(pointer:coarse)').matches; // PC 크롬·엣지·웨일: 폴더에 바로 풂

/* ---------- 화면 바꾸기 ---------- */
let screen = 'start';
let last = null; // 처음 화면으로 가기 전에 하던 것
function go(next) {
  if (screen !== 'start') last = screen;
  screen = next;
  for (const id of ['start', 'opened', 'packing']) $(id).hidden = id !== next;
  $('bar').hidden = next === 'start';
  $('again').hidden = !(last && (last === 'packing' ? packed.length : stack.length));
  root.scrollIntoView({ block: 'start' });
}
let picking = 'open';
function choose(job, folder = false) { picking = job; const box = $(folder ? 'pickFolder' : 'pickAny'); box.value = ''; box.click(); }
for (const b of root.querySelectorAll('[data-start]')) b.addEventListener('click', () => choose(b.dataset.start));
$('home').addEventListener('click', () => go('start'));
$('again').addEventListener('click', () => go(last));
const named = (list) => list.filter((f) => !isJunk(f.webkitRelativePath || f.name)).map((file) => ({ path: file.webkitRelativePath || file.name, file, time: file.lastModified }));
for (const id of ['pickAny', 'pickFolder']) $(id).addEventListener('change', () => { if ($(id).files.length) take(named([...$(id).files]), picking); });
/** 고르거나 끌어다 놓은 파일. job: 'open' | 'pieces'(나뉜 압축의 나머지) | 'pack' | 'lock' | 'split' | 'more' */
async function take(files, job) {
  if (!files.length) return;
  if (job === 'open') { openAll(files.map((f) => f.file)); return; }
  if (job === 'pieces') { const names = new Set(files.map((f) => f.file.name)); openAll([...halves.filter((f) => !names.has(f.name)), ...files.map((f) => f.file)]); return; }
  if (job !== 'more') { packed = []; $('packPassword').value = ''; $('packKind').value = 'zip'; $('packLimit').value = job === 'split' ? '20' : '0'; $('packName').value = ''; }
  addToPack(files);
  if (job === 'lock') $('packPassword').focus();
}

/* ---------- 열기 ---------- */
/** 겹쳐 연 압축들. [{ name, files, entries, kind, cut, password, blobs(푼 것), picked(고른 번호), many(여러 압축을 한꺼번에 고름) }] */
let stack = [];
const view = () => stack.at(-1);
const WHY = {
  broken: '파일이 깨졌어요. 다시 받아 보세요',
  unsupported: '이 도구가 아직 모르는 방식으로 압축됐어요',
  space: '파일이 너무 커서 이 기기에서는 풀 수 없어요',
  link: '다른 파일을 가리키기만 하는 바로가기예요',
  password: '비밀번호가 맞지 않아요',
};
async function openAll(files) {
  const sets = gather(files);
  const fresh = sets.length === 1 ? sets[0] : { name: `압축 파일 ${sets.length}개`, many: sets, entries: sets.map((s, id) => ({ id, path: s.name, size: s.files.reduce((n, f) => n + f.size, 0) })) };
  if (sets.length > 1) { stack = [prepare(fresh)]; go('opened'); renderOpened(); return; }
  await load(prepare(fresh), []);
}
const prepare = (set) => ({ entries: [], blobs: new Map(), picked: new Set(), password: '', ...set });
let halves = []; // 조각이 모자라 못 연 것. 나머지를 고르면 합쳐서 다시 엶
const short = (message) => Object.assign(new Error(message), { short: true });
/** 압축을 열어 목록을 보여 줌. under: 그 바깥에 열려 있던 것들 */
async function load(next, under) {
  let lost = null;
  const list = await busy(`${next.name} 여는 중`, () => read(next).catch((e) => { if (!e.short) throw e; lost = e.message; }), { stop: () => { stop(); } });
  if (lost) { halves = next.files; toast(lost, '나머지 조각 고르기', 15000); }
  if (!list) return false;
  stack = [...under, next];
  go('opened');
  renderOpened();
  $('zipName').focus({ preventScroll: true });
  return true;
}
/** 일꾼에게 열게 하고 목록을 받음. 목록까지 잠긴 것은 비밀번호를 물음. 그만두면 null */
async function read(next) {
  if (next.missing) throw short(`나뉜 압축이에요. ${next.missing} 파일도 함께 골라 주세요`);
  for (let wrong = ''; ;) {
    try {
      const got = await ask('open', { files: next.files, name: next.name, password: next.password });
      if (!got) return null;
      next.kind = got.kind;
      next.cut = got.cut;
      const real = got.entries.filter((e) => !e.folder && !e.link && !isJunk(e.path));
      const paths = unique(real.map((e) => safePath(e.path)));
      next.entries = real.map((e, i) => ({ ...e, path: paths[i] }));
      const [only] = next.entries;
      if (got.entries.length === 1 && /\.tar$/i.test(only.path) && !/\.tar$/i.test(next.name)) { // .tar.gz 는 껍질 둘을 한 번에
        const inner = await ask('extract', { ids: [only.id], password: next.password }, (r) => progress(r));
        if (!inner) return null;
        if (inner.files.length) { next.files = [new File([inner.files[0].blob], only.path)]; next.name = `${stemOf(next.name)}.tar`; continue; }
      }
      if (!real.length && !got.entries.length) throw new Error('압축 안에 파일이 없어요');
      return next.entries;
    } catch (e) {
      if (e.code !== 'password') throw e.code ? (/^나뉜/.test(whyNot(e, next)) ? short : Error)(whyNot(e, next)) : e;
      next.password = await secret(next.name, wrong);
      if (next.password === null) return null;
      wrong = '비밀번호가 맞지 않아요. 다시 적어 주세요';
    }
  }
}
function whyNot({ code, message }, { name, files }) {
  if (code !== 'space' && code !== 'missing' && files.length && splitOf(files[0].name)) return '나뉜 압축이에요. 조각을 모두 함께 골라 주세요';
  if (code === 'unknown') return isArchive(name) || /\.(zip|egg|alz)$/i.test(name) ? '압축 파일이 깨졌거나, 이름만 압축 파일이에요. 다시 받아 보세요' : '압축 파일이 아니에요. 이 파일을 압축하려면 처음 화면에서 "압축하기"를 누르세요';
  if (code === 'missing') return `나뉜 압축이에요. ${message} 파일도 함께 골라 주세요`;
  return WHY[code] ?? WHY.broken;
}
/** 기다리는 창을 잠시 내리고 비밀번호를 물음 */
async function secret(name, wrong) {
  const waiting = $('busy').open;
  if (waiting) $('busy').close();
  const text = await askPassword(name, wrong);
  if (waiting && text !== null) $('busy').showModal();
  return text;
}
/** 고른 번호들을 풀어 blobs 에 둠 → 못 푼 것 [{ id, code }]. 그만두면 null */
async function unpack(from, ids, label = '푸는 중') {
  let left = ids.filter((id) => !from.blobs.has(id));
  if (!left.length) return [];
  if (from.many) return unpackMany(from, left);
  let wrong = '';
  if (!from.password && from.entries.some((e) => e.locked && left.includes(e.id))) { from.password = await secret(from.name, ''); if (from.password === null) { from.password = ''; return null; } }
  const failed = [];
  while (left.length) {
    const got = await ask('extract', { ids: left, password: from.password }, (r) => progress(r, `${label} ${Math.round(r * 100)}%`));
    if (!got) { await ask('open', { files: from.files, name: from.name, password: from.password }); return null; } // 그만두면 일꾼도 새로 켜야 함
    for (const { id, blob } of got.files) from.blobs.set(id, blob);
    const locked = got.failed.filter((f) => f.code === 'password').map((f) => f.id);
    failed.push(...got.failed.filter((f) => f.code !== 'password'));
    if (!locked.length) break;
    wrong = from.password ? '비밀번호가 맞지 않아요. 다시 적어 주세요' : '';
    const next = await secret(from.name, wrong);
    if (next === null) { failed.push(...locked.map((id) => ({ id, code: 'password' }))); from.password = ''; break; }
    from.password = next;
    left = locked;
  }
  return failed;
}
/** 여러 압축을 한꺼번에: 하나씩 열어 다 풀고, 저마다 이름의 폴더로 */
async function unpackMany(from, ids) {
  const failed = [];
  for (const [n, id] of ids.entries()) {
    const one = prepare(from.many[id]);
    const label = `${n + 1}/${ids.length} ${one.name}`;
    try {
      progress(0, `${label} 여는 중`);
      if (!(await read(one))) { failed.push({ id, code: 'password' }); continue; }
      const bad = await unpack(one, one.entries.map((e) => e.id), label);
      if (!bad) return null;
      if (bad.length) failed.push({ id, code: bad[0].code, some: bad.length });
      from.blobs.set(id, one.entries.filter((e) => one.blobs.has(e.id)).map((e) => ({ path: e.path, blob: one.blobs.get(e.id), time: e.time })));
    } catch (e) { failed.push({ id, code: 'broken', message: e.message }); }
  }
  return failed;
}

/* ---------- 목록 ---------- */
const FEW = 60; // 이보다 많으면 폴더를 접어 둠
const PAGE = 300; // 한 번에 보여 줄 줄 수
const plain = (e) => titleOf(e.path);
function renderOpened() {
  const now = view();
  const { entries, many } = now;
  const total = entries.reduce((n, e) => n + e.size, 0);
  $('up').hidden = stack.length < 2;
  if (stack.length > 1) $('up').textContent = `${stack.at(-2).name} 목록으로`;
  $('zipName').textContent = now.name;
  $('zipInfo').textContent = many ? '모두 풀면 압축 파일마다 폴더를 만들어요. 이름을 누르면 안을 볼 수 있어요.' : `파일 ${entries.length.toLocaleString('ko-KR')}개${total ? `, 풀면 ${fileSize(total)}` : ''}. 이름을 누르면 미리 볼 수 있어요.`;
  const posing = entries.filter((e) => riskOf(plain(e)) === 'posing');
  const warn = [now.cut && (/\.alz$/i.test(now.files.at(-1).name) ? '나뉜 압축이에요. 이름이 같은 .a00, .a01 파일까지 한꺼번에 골라야 모두 풀려요.' : '뒤쪽 조각이 없거나 파일이 덜 받아졌어요. 일부는 안 풀릴 수 있어요.'), posing.length && `"${plain(posing[0]).replace(/\s{3,}/g, ' … ')}"은 문서처럼 보이지만 실행하면 프로그램이 깔리는 파일이에요. 모르는 사람이 보낸 것이면 열지 마세요.`].filter(Boolean);
  $('zipWarn').hidden = !warn.length;
  $('zipSays').textContent = warn.join('\n');
  $('morePieces').hidden = !now.cut;
  $('go').classList.toggle('pt-main', !now.cut); // 지금 할 일은 조각을 마저 고르는 것
  $('zipTools').hidden = entries.length < 2;
  $('find').hidden = entries.length <= 20;
  $('find').value = '';
  renderTree();
}
function renderTree() {
  const word = $('find').value.trim().toLowerCase();
  const { entries } = view();
  const seen = word ? entries.filter((e) => e.path.toLowerCase().includes(word)) : entries;
  const groups = folders(seen);
  const open = Boolean(word) || seen.length <= FEW;
  $('tree').replaceChildren(...(seen.length ? groups.map((g) => (g.folder ? folderRow(g, open || groups.length === 1) : fileList(g.files))) : [make('p', { className: 'pt-hint', textContent: '그런 이름이 없어요.' })]));
  renderPicked();
}
const seenIds = () => { const word = $('find').value.trim().toLowerCase(); return view().entries.filter((e) => !word || e.path.toLowerCase().includes(word)).map((e) => e.id); };
function tickOf(ids, label) {
  const box = make('input', { type: 'checkbox', ariaLabel: `${label} 고르기` });
  box.ids = ids;
  box.addEventListener('change', () => { for (const id of ids) { if (box.checked) view().picked.add(id); else view().picked.delete(id); } renderPicked(); });
  return make('label', { className: 'uz-tick', onclick: (e) => e.stopPropagation() }, box);
}
function folderRow({ folder, files }, open) {
  const box = make('details', { open }, make('summary', { className: 'uz-folder' }, tickOf(files.map((f) => f.id), folder), make('span', { textContent: folder.replaceAll('/', ' › ') }), make('small', { textContent: `${files.length.toLocaleString('ko-KR')}개` })));
  const fill = () => { if (box.open && box.children.length === 1) { box.append(fileList(files)); renderPicked(); } };
  fill();
  box.addEventListener('toggle', fill);
  return box;
}
const RISK = { posing: '문서인 척하는 프로그램', run: '실행 파일' };
function fileList(files) {
  const list = make('ul', { className: 'uz-files' });
  const row = (e) => {
    const risk = riskOf(plain(e));
    return make('li', { className: 'uz-row' }, tickOf([e.id], plain(e)), make('button', { type: 'button', textContent: plain(e), onclick: () => look(e) }), ...(risk ? [make('em', { className: risk === 'posing' ? 'is-posing' : '', textContent: RISK[risk] })] : []), make('small', {}, ...(e.locked ? [make('span', { className: 'uz-locked', textContent: '잠김 · ' })] : []), e.size ? fileSize(e.size) : e.size === 0 ? '빈 파일' : ''));
  };
  let shown = 0;
  const more = make('button', { type: 'button', onclick: () => { add(); renderPicked(); } });
  const add = () => {
    more.remove();
    list.append(...files.slice(shown, shown + PAGE).map(row));
    shown += PAGE;
    if (shown < files.length) { more.textContent = `${(files.length - shown).toLocaleString('ko-KR')}개 더 보기`; list.append(more); }
  };
  add();
  return list;
}
function renderPicked() {
  const { entries, picked, many } = view();
  for (const box of $('tree').querySelectorAll('.uz-tick input')) {
    const n = box.ids.filter((id) => picked.has(id)).length;
    box.checked = n > 0 && n === box.ids.length;
    box.indeterminate = n > 0 && n < box.ids.length;
  }
  const seen = seenIds();
  root.classList.toggle('is-unlocked', Boolean(view().password));
  $('allBox').checked = seen.length > 0 && seen.every((id) => picked.has(id));
  const some = picked.size > 0 && picked.size < entries.length;
  const size = entries.reduce((n, e) => n + (!some || picked.has(e.id) ? e.size : 0), 0);
  $('total').textContent = some ? `${picked.size}개, ${fileSize(size)}` : '';
  $('go').textContent = `${some ? `고른 ${picked.size.toLocaleString('ko-KR')}개` : entries.length > 1 ? '모두' : ''} ${toFolder ? '폴더에 풀기' : entries.length > 1 ? '풀어서 받기' : '받기'}`.trim();
  $('go').disabled = !entries.length;
  $('second').hidden = !toFolder;
  $('second').textContent = '다운로드로 받기';
  $('go').title = many ? '' : $('go').textContent;
}
$('morePieces').addEventListener('click', () => { halves = view().files; choose('pieces'); });
$('find').addEventListener('input', renderTree);
$('allBox').addEventListener('change', () => { for (const id of seenIds()) { if ($('allBox').checked) view().picked.add(id); else view().picked.delete(id); } renderPicked(); });
$('up').addEventListener('click', async () => { const under = stack.slice(0, -1); const next = under.at(-1); if (next.many) { stack = under; renderOpened(); } else await load(next, under.slice(0, -1)); });

/* ---------- 받기 ---------- */
const wanted = () => { const { entries, picked } = view(); return entries.filter((e) => !picked.size || picked.has(e.id)); };
/** 풀어 놓은 것 → [{ path, blob, time }] */
const loose = (now, list) => list.flatMap((e) => { const got = now.blobs.get(e.id); if (!got) return []; return now.many ? inFolder(stemOf(e.path), got) : [{ path: e.path, blob: got, time: e.time }]; });
/** 폴더 하나에 다 들어 있지 않으면 이름의 폴더로 감쌈 */
const inFolder = (name, files) => (files.length < 2 || soleFolder(files.map((f) => f.path)) ? files : files.map((f) => ({ ...f, path: `${name}/${f.path}` })));
const sayFailed = (now, failed) => {
  const names = failed.slice(0, 3).map(({ id }) => titleOf(now.entries.find((e) => e.id === id).path)).join(', ');
  return `${failed.length}개는 못 풀었어요 (${names}${failed.length > 3 ? ' …' : ''}). ${failed[0].message && /[가-힣]/.test(failed[0].message) ? failed[0].message : WHY[failed[0].code] ?? WHY.broken}`;
};
/** 풀 자리가 있는지. 압축 폭탄(아주 작은데 풀면 엄청나게 큰 것)도 여기서 걸림 */
async function roomFor(list) {
  const need = list.reduce((n, e) => n + e.size, 0);
  const { quota = Infinity, usage = 0 } = await navigator.storage?.estimate?.() ?? {};
  if (need > quota - usage) throw new Error(`풀면 ${fileSize(need)}라서 이 기기에 자리가 모자라요. 필요한 것만 골라서 푸세요`);
}
async function download() {
  const now = view();
  const list = wanted();
  const done = await busy('푸는 중', async () => {
    await roomFor(list);
    const failed = await unpack(now, list.map((e) => e.id));
    if (!failed) return null;
    const files = loose(now, list);
    if (!files.length) throw new Error(sayFailed(now, failed));
    if (files.length === 1) return { failed, results: [{ name: titleOf(files[0].path), blob: typed(files[0]), words: { title: '압축에서 꺼냈어요' } }] };
    const name = stemOf(now.name);
    const zips = await bundles(files.map(({ path, blob, time }) => ({ path, file: blob, time: time || undefined })), (r) => progress(r, `묶는 중 ${Math.round(r * 100)}%`));
    const pieces = flatNames(files.map((f) => f.path), now.many).map((n, i) => ({ name: n, blob: typed(files[i]) }));
    const names = packNames(`${name}_푼 것`, zips.length, 'zip');
    return { failed, results: zips.map((blob, i) => ({ name: names[i], blob, words: { title: `${files.length.toLocaleString('ko-KR')}개를 풀었어요`, each: `${files.length}개 모두 저장하기`, save: zips.length === 1 ? 'ZIP 하나로 저장하기' : '저장하기', main: soleFolder(files.map((f) => f.path)) || files.every((f) => !f.path.includes('/')) ? 'doneEach' : '' }, ...(zips.length === 1 && { pieces }) })) };
  }, { stop });
  if (!done) return;
  showResult(done.results);
  if (done.failed.length) toast(sayFailed(now, done.failed), false, 12000);
  renderPicked();
}
async function intoFolder() {
  const now = view();
  const list = wanted();
  let place;
  try { place = await window.showDirectoryPicker({ id: 'fl-unzip', mode: 'readwrite', startIn: 'downloads' }); } catch (e) { if (e.name !== 'AbortError') toast('이 폴더에는 넣을 수 없어요. 다른 폴더를 골라 주세요'); return; }
  const done = await busy('푸는 중', async () => {
    await roomFor(list);
    const failed = await unpack(now, list.map((e) => e.id));
    if (!failed) return null;
    const files = loose(now, list);
    if (!files.length) throw new Error(sayFailed(now, failed));
    return { failed, count: files.length, where: await writeAll(place, now.many ? files : inFolder(stemOf(now.name), files)) };
  }, { stop });
  if (!done) return;
  renderPicked();
  const says = `${done.where} 안에 파일 ${done.count.toLocaleString('ko-KR')}개를 풀었어요`;
  toast(done.failed.length ? `${says}. ${sayFailed(now, done.failed)}` : says, false, 12000);
}
/** 폴더에 씀. 같은 이름의 폴더나 파일이 있으면 (2) 를 붙여 덮어쓰지 않음 → 풀어 둔 곳 이름 */
async function writeAll(place, files) {
  const taken = new Set();
  for await (const name of place.keys()) taken.add(name.toLowerCase());
  const rename = new Map();
  const free = (top) => { if (!rename.has(top)) { const [, stem, ext] = top.match(/^(.*?)(\.[^.]*)?$/s); let next = top; for (let n = 2; taken.has(next.toLowerCase()); n += 1) next = `${stem} (${n})${ext ?? ''}`; taken.add(next.toLowerCase()); rename.set(top, next); } return rename.get(top); };
  const dirs = new Map([['', place]]);
  const dirOf = async (path) => { if (!dirs.has(path)) { const cut = path.lastIndexOf('/'); dirs.set(path, await (await dirOf(cut < 0 ? '' : path.slice(0, cut))).getDirectoryHandle(path.slice(cut + 1), { create: true })); } return dirs.get(path); };
  for (const [i, { path, blob }] of files.entries()) {
    const [top, ...rest] = path.split('/');
    const steps = [free(top), ...rest];
    const file = await (await dirOf(steps.slice(0, -1).join('/'))).getFileHandle(steps.at(-1), { create: true });
    await blob.stream().pipeTo(await file.createWritable());
    progress((i + 1) / files.length, `${i + 1}/${files.length} 넣는 중`);
  }
  const tops = [...rename.values()];
  return tops.length === 1 && files.length > 1 ? `"${place.name}" 폴더의 "${tops[0]}"` : `"${place.name}" 폴더`;
}

/* ---------- 미리 보기 ---------- */
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac', pdf: 'application/pdf' };
const TEXTS = /\.(txt|csv|tsv|md|log|json|xml|html?|css|js|ts|py|java|c|cpp|h|ini|yml|yaml|srt|smi|sql|sh|bat|cmd|nfo|reg)$/i;
const typeOf = (name) => TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? '';
const typed = ({ path, blob }) => new Blob([blob], { type: typeOf(path) });
const canSee = (e) => /^(image|video|audio)|pdf$/.test(typeOf(e.path)) || TEXTS.test(e.path);
const PROGRAM = [[/\.(xlsx?|csv)$/i, '엑셀로'], [/\.(hwpx?)$/i, '한글로'], [/\.docx?$/i, '워드로'], [/\.pptx?$/i, '파워포인트로']];
let seeing = null;
async function look(entry) {
  const now = view();
  const name = plain(entry);
  if (now.many) { await load(prepare(now.many[entry.id]), stack); return; }
  const failed = await busy(`${name} 푸는 중`, () => unpack(now, [entry.id]), { stop });
  if (!failed) return;
  if (failed.length) { toast(sayFailed(now, failed), false, 9000); return; }
  if (isArchive(name)) { const file = new File([now.blobs.get(entry.id)], name); if (kindOf(new Uint8Array(await file.slice(0, 16).arrayBuffer()), name)) { await load(prepare({ name, files: [file] }), stack); return; } }
  seeing = entry;
  await show(name, typed({ path: name, blob: now.blobs.get(entry.id) }));
}
const freeUrls = () => { for (const el of $('seeBody').querySelectorAll('[src]')) URL.revokeObjectURL(el.src); };
async function show(name, blob) {
  freeUrls();
  const kind = blob.type.split('/')[0];
  const src = () => URL.createObjectURL(blob);
  const danger = riskOf(name);
  const warn = () => $('seeBody').replaceChildren(make('p', { className: 'uz-warn', textContent: `${danger === 'posing' ? '열지 마세요. 문서처럼 보이게 이름을 꾸민 프로그램이에요.' : '누르면 프로그램이 도는 파일이에요.'} 모르는 사람이 보냈거나 받을 일이 없던 파일이면 지우세요.` }));
  const sorry = () => $('seeBody').replaceChildren(make('p', { className: 'pt-hint', textContent: `저장해서 ${PROGRAM.find(([shape]) => shape.test(name))?.[1] ?? '맞는 프로그램으로'} 열어 주세요 (${fileSize(blob.size)}). 여기서는 사진·영상·소리·글만 볼 수 있어요.` }));
  $('seeName').textContent = name;
  if (danger) warn();
  else if (kind === 'image') $('seeBody').replaceChildren(make('img', { src: src(), alt: name, onerror: sorry }));
  else if (kind === 'video' || kind === 'audio') $('seeBody').replaceChildren(make(kind, { src: src(), controls: true, playsInline: true, onerror: sorry }));
  else if (TEXTS.test(name) || await looksText(name, blob)) $('seeBody').replaceChildren(make('pre', { textContent: await readText(blob), tabIndex: 0 }));
  else if (blob.type === 'application/pdf') $('seeBody').replaceChildren(make('p', { className: 'pt-hint', textContent: 'PDF 문서예요. 새 창에서 볼 수 있어요.' }));
  else sorry();
  $('seeSave').classList.toggle('pt-main', !danger && !$('seeBody').querySelector('img,video,audio,pre') && blob.type !== 'application/pdf');
  $('seeTab').hidden = blob.type !== 'application/pdf'; // HTML·SVG 는 새 창에서 열면 이 사이트의 글인 척할 수 있어 안 엶
  $('seePick').checked = view().picked.has(seeing.id);
  const near = neighbours();
  $('seePrev').hidden = $('seeNext').hidden = near.length < 2;
  if (!$('see').open) $('see').showModal();
}
/** 모르는 꼬리라도 글이면 보여 줌 (코드·설정 파일) */
async function looksText(name, blob) {
  if (!blob.size || blob.type || PROGRAM.some(([shape]) => shape.test(name))) return false;
  const bytes = new Uint8Array(await blob.slice(0, 4000).arrayBuffer());
  if (bytes.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, blob.size > 4000 ? bytes.findLastIndex((b) => b < 128) + 1 : bytes.length)); return true; } catch { return false; }
}
const MOST_TEXT = 200000;
async function readText(blob) {
  const bytes = new Uint8Array(await blob.slice(0, MOST_TEXT).arrayBuffer());
  const rest = blob.size > MOST_TEXT ? '\n\n… 뒤는 저장해서 보세요' : '';
  const kind = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
  try { return new TextDecoder(kind, { fatal: true }).decode(bytes.subarray(0, rest ? bytes.findLastIndex((b) => b < 128) + 1 : bytes.length)) + rest; } catch { return new TextDecoder('euc-kr').decode(bytes) + rest; }
}
const neighbours = () => folders(view().entries).flatMap((g) => g.files).filter(canSee);
async function step(way) { const list = neighbours(); const at = list.indexOf(seeing); const next = list[(at + way + list.length) % list.length]; if (next) await look(next); }
$('seePrev').addEventListener('click', () => step(-1));
$('seeNext').addEventListener('click', () => step(1));
$('see').addEventListener('keydown', (e) => { if ($('seePrev').hidden || e.target.closest('video,audio,pre')) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
let touched = 0;
$('seeBody').addEventListener('touchstart', (e) => { touched = e.touches.length === 1 ? e.touches[0].clientX : NaN; }, { passive: true });
$('seeBody').addEventListener('touchend', (e) => { const far = e.changedTouches[0].clientX - touched; if (Math.abs(far) > 60 && !$('seePrev').hidden && e.target.closest('img')) step(far > 0 ? -1 : 1); });
$('seeTab').addEventListener('click', () => { const url = URL.createObjectURL(typed({ path: seeing.path, blob: view().blobs.get(seeing.id) })); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); });
$('seeSave').addEventListener('click', () => { $('see').close(); showResult([{ name: plain(seeing), blob: typed({ path: seeing.path, blob: view().blobs.get(seeing.id) }) }], { save: true }); });
$('seePick').addEventListener('change', () => { if ($('seePick').checked) view().picked.add(seeing.id); else view().picked.delete(seeing.id); renderPicked(); });
$('seeClose').addEventListener('click', () => $('see').close());
$('see').addEventListener('close', () => { freeUrls(); $('seeBody').replaceChildren(); });

/* ---------- 압축하기 ---------- */
let packed = []; // [{ path, file, time }]
function addToPack(files) {
  const paths = unique([...packed, ...files].map((f) => f.path));
  packed = [...packed, ...files].map((f, i) => ({ ...f, path: paths[i] }));
  if (!$('packName').value) { const top = soleFolder(packed.map((f) => f.path)); $('packName').value = top ?? (packed.length === 1 ? stemOf(packed[0].path) : `파일 ${packed.length}개`); }
  go('packing');
  renderPack();
}
/** 같은 폴더의 파일은 한 줄로 */
function packRows() {
  const rows = new Map();
  for (const f of packed) { const top = f.path.includes('/') ? f.path.slice(0, f.path.indexOf('/')) : null; const key = top === null ? `파일 ${f.path}` : `폴더 ${top}`; if (!rows.has(key)) rows.set(key, { name: top ?? f.path, folder: top !== null, files: [] }); rows.get(key).files.push(f); }
  return [...rows.values()];
}
const limitOf = () => ($('packKind').value === 'zip' ? Number($('packLimit').value) * 1e6 : 0);
function renderPack() {
  const total = packed.reduce((n, f) => n + f.file.size, 0);
  $('packList').replaceChildren(...packRows().slice(0, PAGE).map((r) => make('li', {}, make('b', { textContent: r.folder ? `${r.name} 폴더 (${r.files.length.toLocaleString('ko-KR')}개)` : r.name }), make('span', { textContent: fileSize(r.files.reduce((n, f) => n + f.file.size, 0)) }), make('button', { type: 'button', textContent: '빼기', ariaLabel: `${r.name} 빼기`, onclick: () => { packed = packed.filter((f) => !r.files.includes(f)); renderPack(); } }))));
  const [zip, password, limit] = [$('packKind').value === 'zip', $('packPassword').value, limitOf()];
  $('limitBox').hidden = !zip;
  $('strongBox').hidden = !zip || !password;
  const big = limit ? packed.filter((f) => f.file.size > limit) : [];
  $('packHint').textContent = [
    password && (zip ? '비밀번호를 걸어도 파일 이름은 보여요. 이름까지 숨기려면 7Z를 고르세요.' : '받는 사람에게 알집이나 반디집이 있어야 열려요. 파일 이름도 숨겨져요.'),
    password && '비밀번호를 잊으면 되찾을 방법이 없어요.',
    password && zip && $('packStrong').value && '윈도우 탐색기로는 안 열려요.',
    limit && `저마다 따로 열리는 ZIP으로 나눠요. 메일 한 통에 하나씩 붙이세요. ${big.length ? `"${titleOf(big[0].path)}"은 하나가 ${fileSize(limit)}보다 커서 혼자 들어가요.` : ''}`,
  ].filter(Boolean).join(' ');
  $('total').textContent = packed.length ? `${packed.length.toLocaleString('ko-KR')}개, ${fileSize(total)}` : '';
  $('go').textContent = '압축하기';
  $('go').classList.add('pt-main');
  $('go').disabled = !packed.length;
  $('second').hidden = true;
}
for (const id of ['packKind', 'packLimit', 'packStrong']) $(id).addEventListener('change', renderPack);
$('packPassword').addEventListener('input', renderPack);
for (const id of ['packName', 'packPassword']) $(id).addEventListener('focus', () => $(id).select()); // 미리 채운 이름은 바로 덮어쓰게
$('moreFiles').addEventListener('click', () => choose('more'));
$('moreFolder').addEventListener('click', () => choose('more', true));
async function packAll() {
  const [kind, password, strong] = [$('packKind').value, $('packPassword').value, Boolean($('packStrong').value)];
  const name = safePath($('packName').value.replaceAll('/', '_').replace(/\.(zip|7z)$/i, '') || '압축');
  const groups = pack(packed.map((f) => ({ ...f, size: f.file.size })), limitOf());
  const names = packNames(name, groups.length, kind);
  const before = packed.reduce((n, f) => n + f.file.size, 0);
  const results = await busy('압축하는 중', async () => {
    const out = [];
    for (const [i, files] of groups.entries()) {
      const label = groups.length > 1 ? `${i + 1}/${groups.length} 압축하는 중` : '압축하는 중';
      const blob = await ask('pack', { files: files.map(({ path, file, time }) => ({ path: path.normalize('NFC'), file, time })), kind, password, strong }, (r) => progress(r, `${label} ${Math.round(r * 100)}%`));
      if (!blob) return null;
      out.push({ name: names[i], blob });
    }
    return out;
  }, { stop });
  if (!results) return;
  const after = results.reduce((n, r) => n + r.blob.size, 0);
  results[0].note = `${results.length > 1 ? `${results.length}개, 모두 ` : ''}${fileSize(after)}${after < before * 0.97 ? ` (원래 ${fileSize(before)})` : ''}${results.length > 1 ? `, 가장 큰 것 ${fileSize(Math.max(...results.map((r) => r.blob.size)))}` : ''}${password ? '. 비밀번호가 걸렸어요. 비밀번호는 문자나 전화로 따로 알려 주세요' : ''}`;
  showResult(results);
}

/* ---------- 단추와 끌어다 놓기 ---------- */
$('go').addEventListener('click', () => (screen === 'packing' ? packAll() : toFolder ? intoFolder() : download()));
$('second').addEventListener('click', download);
if (matchMedia('(pointer:coarse)').matches) root.querySelector('.uz-drop').hidden = true;
$('moreFolder').hidden = matchMedia('(pointer:coarse)').matches; // 휴대폰은 폴더를 못 고르는 브라우저가 많음
$('pwTitle').textContent = '비밀번호가 걸려 있어요';
$('pwCancel').textContent = '취소';
$('pwText').closest('label').firstChild.textContent = '비밀번호';
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  root.classList.remove('is-over');
  if (root.querySelector('dialog[open]')) return;
  const dropped = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  const plainFiles = [...e.dataTransfer.files];
  const files = dropped.some((d) => d.isDirectory) ? (await Promise.all(dropped.map(walk))).flat() : named(plainFiles);
  if (screen === 'packing') { take(files, 'more'); return; }
  const heads = await Promise.all(files.slice(0, 20).map(async ({ file }) => kindOf(new Uint8Array(await file.slice(0, 16).arrayBuffer()), file.name) && (isArchive(file.name) || gather([file])[0].missing !== null)));
  take(files, dropped.some((d) => d.isDirectory) || !heads.some(Boolean) ? 'pack' : 'open');
});
/** 끌어다 놓은 폴더 속 파일까지 */
async function walk(entry) {
  if (entry.isFile) return isJunk(entry.fullPath) ? [] : [await new Promise((ok, no) => { entry.file((file) => ok({ path: entry.fullPath.slice(1), file, time: file.lastModified }), no); })];
  const reader = entry.createReader();
  const out = [];
  for (;;) { const part = await new Promise((ok, no) => { reader.readEntries(ok, no); }); if (!part.length) return out; for (const one of part) out.push(...await walk(one)); }
}
setupUi({ undo: () => choose('pieces') });
root.classList.add('is-ready');
