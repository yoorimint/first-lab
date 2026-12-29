// 화면 묶기: 파일 넣기 → 쪽 펼치기 → 할 일 고르기 → 저장
import { setupBoard, drawBoard, nudge } from './board.js';
import { buildPdf } from './build.js';
import { openCompare, setupCompare } from './compare.js';
import { openEditor, setupEditor } from './editor.js';
import { canShare, isInApp, safeName, savedPlace, saveFile, shareFiles } from './output.js';
import { fileSize } from './ranges.js';
import { addSources, canUndo, change, editPages, now, onChange, orderFiles, picked, pickedIndexes, replaceAll, sources, startWith, undo } from './state.js';
import { GROUPS, QUICK, TASKS } from './tasks.js';
import { NeedPassword, openImage, openPdf } from './view.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
let job = ''; // 첫 화면에서 고른 일 (큰 단추가 이 일을 함). 파일부터 열었으면 ''
let waiting = null; // 파일을 고른 뒤 이어서 할 일
let results = [];
let unsaved = false;

/* ---------- 알림 ---------- */
let toastTimer;
function toast(message, undoable = false, stay = undoable ? 6000 : 4200) {
  const el = $('toast');
  el.replaceChildren(message);
  if (undoable) el.append(Object.assign(document.createElement('button'), { type: 'button', textContent: '되돌리기', onclick: () => { undo(); el.hidden = true; } }));
  ([...root.querySelectorAll('dialog[open]')].at(-1) ?? root).append(el); // 창이 떠 있으면 그 위에
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; root.append(el); }, stay);
}

const progress = (ratio, label) => {
  $('busyBar').value = ratio;
  if (label) $('busyText').textContent = label;
};

/** 오래 걸리는 일. 두 번 눌러도 한 번만, 실패하면 까닭을 알림 */
async function busy(label, fn) {
  if ($('busy').open) return undefined;
  progress(0, label);
  $('busy').showModal();
  try { return await fn(); } catch (e) {
    $('busy').close();
    if (!(e instanceof NeedPassword)) toast(/Importing a module|dynamically imported|Failed to fetch/i.test(e.message) ? '필요한 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요' : e.message || '처리하지 못했어요', false, 9000); // 왜 안 됐는지는 읽을 틈을 줌
    console.warn(e); // 원인 찾기용
    return undefined;
  } finally { if ($('busy').open) $('busy').close(); }
}

/* ---------- 파일 넣기 ---------- */
const ANY_FILE = $('file').accept;
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|avif)$/i.test(f.name);

function askPassword(name, wrong) {
  $('pwName').textContent = name;
  $('pwWrong').textContent = wrong;
  $('pwText').value = '';
  $('pwBox').returnValue = '';
  $('pwBox').showModal();
  return new Promise((ok) => { $('pwBox').addEventListener('close', () => ok($('pwBox').returnValue === 'ok' ? $('pwText').value : null), { once: true }); });
}

async function openOne(file) {
  if (!isPdf(file)) return openImage(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let password;
  for (;;) {
    try { return await openPdf(bytes, file.name, password); } catch (e) {
      if (!(e instanceof NeedPassword)) throw e;
      password = await askPassword(file.name, e.message);
      if (password === null) return null;
    }
  }
}

async function takeFiles(list) {
  const files = [...list].filter((f) => isPdf(f) || isImage(f));
  const skipped = list.length - files.length;
  if (!files.length) { if (skipped) toast('PDF와 사진(JPG·PNG 등)만 넣을 수 있어요'); return; }
  const opened = [];
  const bad = [];
  await busy('파일을 여는 중', async () => {
    for (const [i, f] of files.entries()) {
      progress(i / files.length, files.length > 1 ? `파일을 여는 중 (${i + 1}/${files.length})` : '파일을 여는 중');
      try { const s = await openOne(f); if (s) opened.push({ ...s, size: f.size }); } catch (e) { bad.push(e.message); }
    }
  });
  if (opened.length) addSources(opened);
  if (bad.length) toast(bad[0] + (bad.length > 1 ? ` (이런 파일 ${bad.length}개)` : ''));
  else if (opened.some((s) => s.note)) toast(opened.find((s) => s.note).note);
  else if (skipped) toast(`PDF나 사진이 아닌 ${skipped}개는 뺐어요`);
  const next = waiting;
  waiting = null;
  if (opened.length && next && next !== 'merge') runTask(next);
  else if (opened.length) $('work').scrollIntoView({ block: 'start' });
}

/* ---------- 저장 ---------- */
const baseName = () => safeName(now.files[0]?.name ?? '문서') + (now.files.length > 1 ? `_외${now.files.length - 1}개` : '');

let built = {}; // 마지막으로 만든 PDF (쪽 목록이 그대로면 다시 씀)
const ctx = {
  get name() { return baseName(); },
  nameOf: safeName,
  progress,
  refresh: draw,
  toast,
  async pdf(pages = now.pages) {
    if (!pages.length) throw new Error('남은 쪽이 없어요');
    if (built.pages !== pages) built = { pages, bytes: await buildPdf(pages, sources, progress) };
    return built.bytes;
  },
  /** 지금 모습 그대로의 원본 (글자 뽑기·사진 바꾸기용) */
  async source() {
    const bytes = await ctx.pdf();
    built.source ??= [...sources.values()].find((s) => s.bytes === bytes) ?? await openPdf(bytes, baseName());
    return built.source;
  },
  scope: () => { const only = picked.size ? new Set(pickedIndexes()) : null; return { only, progress, view: ctx.view }; },
  async replace(bytes) { built = {}; replaceAll(await openPdf(bytes, baseName())); },
  savePdf: async (tail = '') => [{ name: `${baseName()}${tail || (now.files.length > 1 ? '_합침' : '')}.pdf`, blob: new Blob([await ctx.pdf()], { type: 'application/pdf' }) }],
  originalSize: () => (now.files.every((f) => sources.get(f.id)?.size) ? now.files.reduce((sum, f) => sum + sources.get(f.id).size, 0) : 0),
};

const touch = matchMedia('(pointer:coarse)').matches;
const isPhotos = (files) => files.every((f) => f.blob.type.startsWith('image/'));
/** 보낼 파일: 여러 장이면 zip 대신 낱개로 (받는 앱이 받을 수 있을 때) */
const toShare = ({ pieces }) => (pieces && canShare(pieces) ? pieces : results);

function showResult(files) {
  results = files;
  const [file] = files;
  const share = toShare(file);
  const shareable = canShare(share);
  const photos = shareable && isPhotos(share);
  const asText = file.text !== undefined;
  $('doneTitle').textContent = '다 만들었어요';
  $('donePlace').textContent = '';
  $('doneName').textContent = asText ? '' : file.name;
  $('doneInfo').textContent = file.note ?? fileSize(files.reduce((n, f) => n + f.blob.size, 0));
  $('doneText').hidden = $('doneCopy').hidden = !asText;
  $('doneText').value = file.text ?? '';
  $('doneCopy').textContent = '글자 복사하기';
  $('doneSave').textContent = asText ? '파일로 저장하기' : '저장하기';
  $('doneShare').hidden = asText || !shareable;
  $('doneShare').textContent = photos ? '사진첩·카톡으로 보내기' : '카톡·메일로 보내기';
  mainButton(asText ? 'doneCopy' : photos && touch ? 'doneShare' : 'doneSave');
  $('doneMore').hidden = file.blob.type !== 'application/pdf' || file.closed;
  $('doneInApp').hidden = !isInApp();
  $('done').showModal();
}

/** 다음에 누를 단추 하나만 빨갛게 */
function mainButton(id) {
  for (const b of $('done').querySelectorAll('.pt-actions button')) b.classList.toggle('pt-main', b.id === id);
}

function saved() {
  unsaved = false;
  $('doneTitle').textContent = '저장했어요';
  $('donePlace').textContent = savedPlace();
  $('doneSave').textContent = '다시 저장하기';
  mainButton(null);
}

/** 방금 만든 PDF 를 펼쳐서 이어서 함 */
async function goOn() {
  const [file] = results;
  $('done').close();
  job = '';
  await busy('파일을 여는 중', async () => startWith({ ...await openPdf(new Uint8Array(await file.blob.arrayBuffer()), file.name), size: file.blob.size }));
  $('work').scrollIntoView({ block: 'start' });
}

/* ---------- 할 일 ---------- */
function pickFiles(id) {
  waiting = id;
  $('file').accept = id === 'frompic' ? 'image/*' : ANY_FILE;
  $('file').click();
  $('file').accept = ANY_FILE;
}

function runTask(id) {
  const task = TASKS[id];
  if ($('menu').open) $('menu').close();
  if (!now.pages.length) { job = id; pickFiles(id); return; }
  if (id === 'merge' && now.files.length < 2) { job = id; draw(); pickFiles(id); return; }
  if (task.open === 'compare') { busy('비교하는 중', openCompare); return; }
  if (task.open) { openEditor(now.pages[pickedIndexes()[0] ?? 0], task.open); return; }
  if (task.fields || task.hint) askOptions(task); else perform(task, {});
}

async function perform(task, values) {
  const said = await busy(`${task.name} 하는 중`, async () => {
    if (task.save) { const files = await task.save(values, ctx); return () => showResult(files); }
    // 바꾸는 일이 쪽을 그려 봐야 할 때 쓰도록, 지금 모습의 화면용 원본을 준비
    ctx.view = task.picks ? (await ctx.source()).view : null;
    const count = now.pages.length;
    const message = await task.edit(values, ctx);
    return () => toast(message ?? `${task.name}: 바꿨어요${now.pages.length !== count ? ` (${now.pages.length}쪽)` : ''}`, task !== TASKS.pick);
  });
  said?.();
}

function askOptions(task) {
  const form = $('askForm');
  const fields = task.fields ?? [];
  const start = (f) => (typeof f.start === 'function' ? f.start() : f.start);
  $('askTitle').textContent = task.name;
  $('askHint').textContent = [task.hint, task.picks && picked.size ? `고른 ${picked.size}쪽만 바꿔요.` : task.picks && now.pages.length > 1 ? `모두 ${now.pages.length}쪽을 바꿔요.` : ''].filter(Boolean).join(' ');
  $('askGo').textContent = task.button ?? '하기';
  $('askFields').replaceChildren(...fields.map((f) => fieldRow(f, start(f))));
  const values = () => Object.fromEntries(fields.map((f) => {
    const el = form.elements[f.name];
    return [f.name, f.type === 'check' ? el.checked : f.type === 'number' ? Number(el.value) : el.value];
  }));
  const refresh = () => { const v = values(); fields.forEach((f, i) => { $('askFields').children[i].hidden = f.when ? !f.when(v) : false; }); };
  form.oninput = refresh;
  refresh();
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = values();
    const missing = fields.find((f) => f.need && !String(v[f.name]).trim());
    if (missing) { toast(missing.need); form.elements[missing.name].focus(); return; }
    $('ask').close();
    perform(task, v);
  };
  $('ask').showModal();
}

function fieldRow(f, start) {
  const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
  if (f.type === 'radio') {
    return make('fieldset', {}, make('legend', { textContent: f.label }), ...f.options.map(([value, text]) => make('label', { className: 'pt-choice' }, make('input', { type: 'radio', name: f.name, value, checked: value === start }), make('span', { textContent: text }))));
  }
  if (f.type === 'check') return make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', name: f.name, checked: start }), make('span', { textContent: f.label }));
  const control = f.type === 'select'
    ? make('select', { name: f.name }, ...f.options.map(([value, text]) => make('option', { value, textContent: text, selected: value === start })))
    : make('input', { name: f.name, type: f.type, value: start, placeholder: f.placeholder ?? '', autocomplete: f.type === 'password' ? 'new-password' : 'off' });
  if (f.type === 'number') { control.min = typeof f.min === 'function' ? f.min() : f.min; control.max = typeof f.max === 'function' ? f.max() : f.max; control.required = true; }
  return make('label', { className: 'pt-field' }, f.label, control);
}

/* ---------- 화면 맞추기 ---------- */
function drawFiles() {
  const many = now.files.length > 1;
  $('files').hidden = !many;
  if (!many) return;
  $('fileList').replaceChildren(...now.files.map((f, i) => {
    const li = document.createElement('li');
    li.style.setProperty('--file', f.color);
    const name = Object.assign(document.createElement('span'), { textContent: f.name, className: 'pt-file-name' });
    const count = Object.assign(document.createElement('span'), { textContent: `${now.pages.filter((p) => p.file === f.id).length}쪽`, className: 'pt-file-count' });
    const button = (text, label, disabled, onclick) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, disabled, onclick }); b.setAttribute('aria-label', `${f.name} ${label}`); return b; };
    const swap = (to) => () => { const files = [...now.files]; [files[i], files[to]] = [files[to], files[i]]; orderFiles(files); };
    li.append(name, count, button('▲', '위로', i === 0, swap(i - 1)), button('▼', '아래로', i === now.files.length - 1, swap(i + 1)), button('✕', '빼기', false, () => { change({ pages: now.pages.filter((p) => p.file !== f.id) }); toast(`${f.name}을(를) 뺐어요`, true); }));
    return li;
  }));
}

/** 지금 무엇을 하면 되는지 한 줄 */
function guide() {
  if (job === 'merge' && now.files.length < 2) return '합칠 파일이 하나뿐이에요. "파일 더 넣기"를 눌러 주세요.';
  if (job === 'merge') return '이 순서대로 합쳐요. 맞으면 아래 "합치기"를 누르세요.';
  if (job && TASKS[job].open) return '다 썼으면 아래 "PDF 만들기"를 누르세요.';
  if (job && TASKS[job].save) return `맞는 파일이면 아래 "${TASKS[job].button}"를 누르세요.`;
  return matchMedia('(pointer:coarse)').matches ? '쪽을 길게 눌러 끌면 순서가 바뀌어요.' : '쪽을 끌면 순서가 바뀌고, 누르면 여러 개를 고를 수 있어요.';
}

function draw() {
  const has = now.pages.length > 0;
  root.classList.toggle('has-pages', has);
  $('work').hidden = !has;
  $('bar').hidden = !has;
  $('start').hidden = has;
  if (!has && !waiting) job = '';
  $('undo').hidden = !canUndo();
  $('todo').hidden = !!job;
  $('say').textContent = guide();
  $('goMain').textContent = (TASKS[job]?.save && TASKS[job].button) || 'PDF 만들기';
  $('count').textContent = `모두 ${now.pages.length}쪽`;
  $('barPick').hidden = !picked.size;
  $('barMain').hidden = !!picked.size;
  $('pickCount').textContent = `${picked.size}쪽 고름`;
  drawFiles();
  drawBoard();
}

/* ---------- 이벤트 ---------- */
const plural = (n) => `${n}쪽`;
onChange(() => { unsaved = now.pages.length > 0; draw(); });
setupEditor(toast);
setupCompare();
setupBoard($('board'), {
  turn: (page) => editPages((p) => (p.id === page.id ? { ...p, rotate: (p.rotate + 90) % 360 } : p), { keepPicked: true }),
  open: (page) => openEditor(page),
  drop: (page) => { change({ pages: now.pages.filter((p) => p.id !== page.id) }, { keepPicked: true }); toast('한 쪽을 뺐어요', true); },
  picked: draw,
});

const menu = () => GROUPS.map(([title, tasks]) => {
  const box = document.createElement('section');
  const list = document.createElement('div');
  list.append(...Object.entries(tasks).map(([id, t]) => Object.assign(document.createElement('button'), { type: 'button', textContent: t.name, onclick: () => runTask(id) })));
  box.append(Object.assign(document.createElement('h3'), { textContent: title }), list);
  return box;
});
$('startMenu').append(...menu());
$('menuList').append(...menu());

const quickButton = (withHint) => ([id, hint, name = TASKS[id].name]) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', onclick: () => runTask(id) });
  b.append(Object.assign(document.createElement('b'), { textContent: name }));
  if (withHint) b.append(Object.assign(document.createElement('span'), { textContent: hint }));
  return b;
};
$('quick').append(...QUICK.map(quickButton(true)));
$('todoList').append(...QUICK.filter(([id]) => id !== 'frompic').map(quickButton(false)));

const mergeReady = () => job === 'merge' && now.files.length > 1; // 순서를 보고 눌렀으니 더 묻지 않고 합침
$('goMain').addEventListener('click', () => (TASKS[job]?.save && !mergeReady() ? runTask(job) : perform(TASKS.merge, {})));
$('openMenu').addEventListener('click', () => $('menu').showModal());
$('undo').addEventListener('click', undo);
$('reset').addEventListener('click', () => { change({ pages: [] }); toast('처음으로 돌아왔어요', true); });
$('sortFiles').addEventListener('click', () => orderFiles([...now.files].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))));

const onPicked = {
  turn: () => editPages((p) => (picked.has(p.id) ? { ...p, rotate: (p.rotate + 90) % 360 } : p), { keepPicked: true }),
  front: () => nudge(-1),
  back: () => nudge(1),
  copy: () => { const n = picked.size; change({ pages: now.pages.flatMap((p) => (picked.has(p.id) ? [p, { ...p, id: `${p.id}c${Date.now()}` }] : [p])) }); toast(`${plural(n)}을 복제했어요`, true); },
  drop: () => { const n = picked.size; change({ pages: now.pages.filter((p) => !picked.has(p.id)) }); toast(`${plural(n)}을 뺐어요`, true); },
  save: () => perform(TASKS.extract, { ranges: pickedIndexes().map((i) => i + 1).join(',') }),
  more: () => $('menu').showModal(),
  none: () => { picked.clear(); draw(); },
};
document.querySelectorAll('[data-picked]').forEach((b) => b.addEventListener('click', () => onPicked[b.dataset.picked]()));

$('file').addEventListener('change', (e) => { const list = [...e.target.files]; e.target.value = ''; takeFiles(list); });
$('file').addEventListener('cancel', () => { waiting = null; draw(); });
$('askCancel').addEventListener('click', () => $('ask').close());
$('menuClose').addEventListener('click', () => $('menu').close());
$('pwCancel').addEventListener('click', () => $('pwBox').close(''));
$('doneSave').addEventListener('click', () => { results.forEach(saveFile); saved(); });
$('doneShare').addEventListener('click', async () => { if (await shareFiles(toShare(results[0]))) unsaved = false; });
$('doneCopy').addEventListener('click', async () => {
  $('doneText').select();
  const done = await navigator.clipboard?.writeText($('doneText').value).then(() => true, () => false) || document.execCommand('copy');
  $('doneCopy').textContent = done ? '복사했어요' : '글자를 길게 눌러 복사하세요';
  if (done) unsaved = false;
});
$('doneText').addEventListener('input', () => { results = [{ ...results[0], blob: new Blob(['\ufeff', $('doneText').value], { type: 'text/plain' }) }]; $('doneCopy').textContent = '글자 복사하기'; });
$('doneMore').addEventListener('click', goOn);
$('doneClose').addEventListener('click', () => { $('done').close(); job = ''; draw(); });
$('busy').addEventListener('cancel', (e) => e.preventDefault());

let over = 0; // 끌어온 파일이 화면 위에 있을 때만 표시
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => { if (hasFiles(e)) { over++; root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (hasFiles(e) && --over <= 0) { over = 0; root.classList.remove('is-over'); } });
addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); over = 0; root.classList.remove('is-over'); takeFiles([...e.dataTransfer.files]); });
addEventListener('paste', (e) => { if (e.clipboardData?.files.length && !document.querySelector('dialog[open]')) takeFiles([...e.clipboardData.files]); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); }); // 저장 안 한 작업이 날아가지 않게
draw();
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); // 단추 목록이 위에 끼어들어 밀린 자리를 다시 맞춤
