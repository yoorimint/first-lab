// 여러 도구가 함께 쓰는 화면: 알림, 진행 막대, 물어보는 창, 다 만든 뒤의 저장 창 (모양은 ui.html·tool.css)
import { canShare, isInApp, savedPlace, saveFiles, shareFiles } from './output.js';
import { fileSize } from './ranges.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
let results = []; // 저장 창에 떠 있는 파일
/** 도구마다 다른 뒷일. undo 되돌리기, saved 저장됨, more(파일) 만든 파일로 이어서 하기, close 저장 창 닫음 */
let on = { undo() {}, saved() {}, more: null, close() {} };

/* ---------- 알림 ---------- */
let toastTimer;
/** undoable: true 면 '되돌리기' 단추, 글이면 그 이름의 단추 */
let shownAt = 0;
export function toast(message, undoable = false, stay = undoable ? 6000 : 4200) {
  const el = $('toast');
  el.replaceChildren(message);
  if (undoable) el.append(Object.assign(document.createElement('button'), { type: 'button', textContent: undoable === true ? '되돌리기' : undoable, onclick: () => { el.hidden = true; on.undo(); } }));
  ([...root.querySelectorAll('dialog[open]')].at(-1) ?? root).append(el); // 창이 떠 있으면 그 위에
  el.hidden = false;
  shownAt = performance.now();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; root.append(el); }, stay);
}

export const progress = (ratio, label) => {
  $('busyBar').value = ratio;
  if (label) $('busyText').textContent = label;
};

/** 우리말로 적은 오류는 그대로, 브라우저가 낸 영어 오류는 할 일로 바꿔 보여 줌 */
export function reason({ name, message = '' }) {
  if (/Importing a module|dynamically imported|Failed to fetch/i.test(message)) return '필요한 부품을 받지 못했어요. 인터넷 연결을 보고 다시 해 주세요';
  if (name === 'NotReadableError' || name === 'NotFoundError') return '파일을 읽지 못했어요. 파일을 기기에 저장한 뒤 다시 골라 주세요';
  return /[가-힣]/.test(message) ? message : '처리하지 못했어요. 다시 해 보고, 그래도 안 되면 다른 파일로 해 주세요';
}

/** 오래 걸리는 일. 두 번 눌러도 한 번만, 실패하면 까닭을 알림. stop 을 주면 '그만두기' 단추가 나옴 */
export async function busy(label, fn, { stop } = {}) {
  if ($('busy').open) return undefined;
  progress(0, label);
  $('busyStop').hidden = !stop;
  $('busyStop').onclick = stop ?? null;
  $('toast').hidden = true; // 지난 안내가 다음 일을 가리지 않게
  $('busy').showModal();
  try { return await fn(); } catch (e) {
    $('busy').close();
    toast(reason(e), false, 9000); // 왜 안 됐는지는 읽을 틈을 줌
    console.warn(e); // 원인 찾기용
    return undefined;
  } finally { if ($('busy').open) $('busy').close(); }
}

/* ---------- 물어보는 창 ---------- */
/** 물어볼 것이 있는 일: 창을 띄우고, 다 적으면 run(값) */
export function askOptions(task, run) {
  const form = $('askForm');
  const fields = task.fields ?? [];
  const start = (f) => (typeof f.start === 'function' ? f.start() : f.start);
  $('askTitle').textContent = task.name;
  $('askHint').textContent = task.hint ?? '';
  $('askGo').textContent = task.button ?? '하기';
  $('askFields').replaceChildren(...fields.map((f) => fieldRow(f, start(f))));
  const values = () => Object.fromEntries(fields.map((f) => {
    const el = form.elements[f.name];
    return [f.name, f.type === 'check' ? el.checked : f.type === 'number' ? Number(el.value) : el.value];
  }));
  const refresh = () => { const v = values(); return fields.filter((f, i) => { const row = $('askFields').children[i]; const was = row.hidden; row.hidden = f.when ? !f.when(v) : false; return was && !row.hidden; }); };
  form.oninput = () => { // 새로 나온 칸이 창 아래에 숨어 있지 않게
    const [shown] = refresh();
    if (shown) $('askFields').children[fields.indexOf(shown)].scrollIntoView({ block: 'nearest' });
  };
  refresh();
  form.onsubmit = (e) => {
    e.preventDefault();
    const v = values();
    const seen = fields.filter((f) => !f.when || f.when(v)); // 가려진 칸은 따지지 않음
    const missing = seen.find((f) => f.need && !String(v[f.name]).trim());
    if (missing) { toast(missing.need); form.elements[missing.name].focus(); return; }
    const wrong = seen.find((f) => f.check?.(v[f.name])); // check: 틀렸으면 알릴 말을 돌려주는 함수
    if (wrong) { toast(wrong.check(v[wrong.name])); form.elements[wrong.name].focus(); return; }
    $('ask').close();
    run(v);
  };
  $('ask').showModal();
  if (fields[0]?.type === 'radio') form.querySelector('input:checked')?.focus({ preventScroll: true }); // 첫 칸에 테두리가 생기면 둘 다 고른 것처럼 보임
}

function fieldRow(f, start) {
  const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
  if (f.type === 'radio') {
    return make('fieldset', {}, make('legend', { textContent: f.label }), ...f.options.map(([value, text]) => make('label', { className: 'pt-choice' }, make('input', { type: 'radio', name: f.name, value, checked: value === start }), make('span', { textContent: text }))));
  }
  if (f.type === 'check') return make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', name: f.name, checked: start }), make('span', { textContent: f.label }));
  if (f.type === 'area') return make('label', { className: 'pt-field' }, f.label, make('textarea', { name: f.name, rows: 8, value: start, placeholder: f.example ?? '' }));
  const control = f.type === 'select'
    ? make('select', { name: f.name }, ...f.options.map(([value, text]) => make('option', { value, textContent: text, selected: value === start })))
    : make('input', { name: f.name, type: f.type, value: start, placeholder: f.placeholder ?? '', autocomplete: f.type === 'password' ? 'new-password' : 'off' });
  if (f.type === 'text' && start) control.addEventListener('focus', () => control.select(), { once: true }); // 미리 채운 이름은 바로 덮어쓰게
  if (f.type === 'number') {
    control.addEventListener('wheel', () => control.blur(), { passive: true }); // 창을 내리려고 휠을 굴렸는데 숫자가 바뀌던 것 (2026-12-31 방문자: 3명이 2명으로)
    control.min = typeof f.min === 'function' ? f.min() : f.min; control.max = typeof f.max === 'function' ? f.max() : f.max; control.required = true; }
  return make('label', { className: 'pt-field' }, f.label, control);
}

/** 암호 걸린 파일의 암호. '이 파일 빼기'면 null */
export function askPassword(name, wrong = '', tip = '') {
  $('pwName').textContent = tip ? `${name}\n${tip}` : name;
  $('pwWrong').textContent = wrong;
  $('pwText').value = '';
  $('pwBox').returnValue = '';
  $('pwBox').showModal();
  return new Promise((ok) => { $('pwBox').addEventListener('close', () => ok($('pwBox').returnValue === 'ok' ? $('pwText').value : null), { once: true }); });
}

/* ---------- 저장 창 ---------- */
const touch = matchMedia('(pointer:coarse)').matches;
const isPhotos = (files) => files.every((f) => /^(image|video)\//.test(f.blob.type)); // 사진첩에 들어가는 것
/** 보낼 파일: 여러 장이면 zip 대신 낱개로 (받는 앱이 받을 수 있을 때) */
const toShare = ({ pieces }) => (pieces && canShare(pieces) ? pieces : results);

const COPY_ALL = '글자 복사하기';
/** 저장 창의 글에서 손으로 고른 부분 (없으면 빈 글) */
const picked = () => $('doneText').value.slice($('doneText').selectionStart, $('doneText').selectionEnd);

/** files[0].words: 이 일에 맞는 말 { title, save, each, main: 빨간 단추의 id } (없으면 '다 만들었어요' 따위)
    files[0].next: 이어서 할 일 { label, go } (다른 도구로 넘기기 따위)
    save: 이미 '저장하기'를 눌러 만든 것이면 또 누르게 하지 않고 바로 저장 */
const saveWord = (file) => file.words?.save ?? (file.pieces ? '묶어서 저장하기' : '저장하기');
const MOST_EACH = 30; // 이보다 많으면 하나씩 받기가 더 번거로움
export function showResult(files, { save = false } = {}) {
  results = files;
  const [file] = files;
  const share = toShare(file);
  const shareable = canShare(share);
  const photos = shareable && isPhotos(share);
  const asText = file.text !== undefined;
  $('doneTitle').textContent = file.words?.title ?? (asText ? '글자를 꺼냈어요' : '다 만들었어요');
  $('donePlace').textContent = '';
  $('doneName').textContent = asText ? '' : file.pieces ? someNames(file.pieces) : files.map((f) => f.name).join('\n');
  $('doneInfo').textContent = file.pieces ? `모두 ${file.pieces.length}개, ${fileSize(file.pieces.reduce((n, f) => n + f.blob.size, 0))}` : file.note ?? fileSize(files.reduce((n, f) => n + f.blob.size, 0));
  showPreview(files);
  $('doneText').hidden = $('doneCopy').hidden = !asText;
  $('doneText').value = file.text ?? '';
  $('doneCopy').textContent = COPY_ALL;
  $('doneSave').hidden = false;
  $('doneSave').textContent = asText ? '파일로 저장하기' : saveWord(file);
  $('doneEach').hidden = !(file.pieces?.length <= MOST_EACH); // 게시판에 한 장씩 올리는 사람은 묶음을 못 씀
  $('doneEach').textContent = file.words?.each ?? '하나씩 저장하기';
  $('doneShare').hidden = asText || !shareable;
  $('doneShare').textContent = photos ? '사진첩·카톡으로 보내기' : '카톡·메일로 보내기';
  mainButton(file.words?.main && !$(file.words.main).hidden ? file.words.main : asText ? 'doneCopy' : photos && touch ? 'doneShare' : touch && !$('doneEach').hidden ? 'doneEach' : 'doneSave');
  $('doneMore').hidden = !on.more || file.blob.type !== 'application/pdf' || file.closed;
  $('doneNext').hidden = !file.next;
  if (file.next) $('doneNext').textContent = file.next.label;
  $('doneInApp').hidden = !isInApp();
  $('done').classList.remove('is-saved');
  $('done').showModal();
  $('doneText').setSelectionRange(0, 0);
  $('doneText').scrollTop = 0;
  $('done').querySelector('.pt-main').focus({ preventScroll: true }); // 자판만 쓰는 사람도 바로 저장
  const choose = touch && file.pieces && isPhotos(file.pieces); // 휴대폰에서는 사진 묶음(zip)을 못 푸는 사람이 많아, 하나씩 받을지 보낼지 고르게 둠
  if (save && !choose) { saveFiles(results); saved(results); }
}

/** 사진·영상·소리 하나를 만들었으면 저장하기 전에 보여 줌. 문서는 look(첫 쪽 그림)이 있으면 그것을 */
function showPreview(files) {
  $('doneVideo').classList.toggle('is-sound', /^audio\//.test(files[0].blob.type)); // 소리만 있으면 검은 화면 없이 단추 줄만
  const one = files.length === 1 && !files[0].pieces ? files[0].look ?? files[0].blob : null;
  $('doneBig').hidden = !files[0].look; // 문서의 첫 쪽은 글씨가 작아 안 읽힘
  zoom(false);
  for (const [id, kind] of [['donePic', /^image\//], ['doneVideo', /^(video|audio(?!\/midi))\//]]) {
    if ($(id).src) URL.revokeObjectURL($(id).src.split('#')[0]);
    $(id).hidden = !kind.test(one?.type);
    if ($(id).hidden) $(id).removeAttribute('src'); else $(id).src = `${URL.createObjectURL(one)}${id === 'doneVideo' ? '#t=0.001' : ''}`; // 아이폰은 틀기 전에 첫 장면을 안 보여 줌
  }
}

function zoom(on) {
  $('done').classList.toggle('is-big', on);
  $('doneBig').textContent = on ? '작게 보기' : '크게 보기';
}

/** 다음에 누를 단추 하나만 빨갛게 */
function mainButton(id) {
  for (const b of $('done').querySelectorAll('.pt-actions button')) { b.classList.toggle('pt-main', b.id === id); }
}

/** 파일이 여럿이면 앞의 넷만. 하나 남은 것은 접지 않음 */
const someNames = (files) => { const n = files.length > 5 ? 4 : 5; return files.slice(0, n).map((f) => f.name).join('\n') + (files.length > n ? `\n외 ${files.length - n}개` : ''); };
/** files: 방금 내려받은 것. 받은 파일 이름을 보여 주고, 다음에 누를 단추는 닫기 */
function saved(files) {
  on.saved();
  $('doneName').textContent = someNames(files);
  if (files[0].pieces) $('doneInfo').textContent = files[0].note;
  else if (files.length > 1) $('doneInfo').textContent = `${files.length}개를 하나씩 저장했어요`;
  if (results[0].words) $(files === results ? 'doneEach' : 'doneSave').hidden = true; // 저장한 뒤에 다른 저장 단추가 남아 있으면 덜 된 줄 앎
  $('doneTitle').textContent = '저장했어요';
  $('donePlace').textContent = savedPlace();
  $('doneSave').textContent = results[0].pieces ? (files === results ? '묶음 다시 저장하기' : saveWord(results[0])) : '다시 저장하기';
  $('done').classList.add('is-saved'); // 저장 단추는 제자리에: 닫으려다 또 저장하지 않게
  mainButton('doneClose'); // 저장 단추가 여전히 크면 저장이 안 된 줄 앎
}

/** 되돌리기 알림이 떠 있는데 다른 것을 하면 닫음: 나중에 누르면 엉뚱한 일이 되돌려짐. 화면에 되돌리기 단추가 따로 있는 도구만 */
function dropOldUndo(e) {
  const el = $('toast');
  if (!el.hidden && el.querySelector('button') && !el.contains(e.target) && root.querySelector('#undo') && performance.now() - shownAt > 300) el.hidden = true;
}

export function setupUi(hooks) {
  on = { ...on, ...hooks };
  for (const kind of ['click', 'change']) root.addEventListener(kind, dropOldUndo, true); // 눌린 일보다 먼저 (그 일이 띄우는 새 알림은 남게)
  $('askCancel').addEventListener('click', () => $('ask').close());
  $('pwCancel').addEventListener('click', () => $('pwBox').close(''));
  $('busy').addEventListener('cancel', (e) => e.preventDefault());
  $('doneSave').addEventListener('click', () => { saveFiles(results); saved(results); });
  $('doneNext').addEventListener('click', () => results[0].next.go());
  $('doneEach').addEventListener('click', () => { saveFiles(results[0].pieces); saved(results[0].pieces); });
  $('doneShare').addEventListener('click', async () => { if (await shareFiles(toShare(results[0]))) on.saved(); });
  $('doneCopy').addEventListener('click', async () => {
    if (!picked()) $('doneText').select();
    const done = await navigator.clipboard?.writeText(picked()).then(() => true, () => false) || document.execCommand('copy');
    $('doneCopy').textContent = done ? '복사했어요' : '글자를 길게 눌러 복사하세요';
    if (!done) return;
    on.saved();
    $('donePlace').textContent = touch ? '카톡이나 메일의 글칸을 길게 눌러 붙여 넣으세요' : '붙여 넣을 곳에서 Ctrl+V 를 누르세요';
  });
  $('doneText').addEventListener('select', () => { if (document.activeElement === $('doneText')) $('doneCopy').textContent = picked() === $('doneText').value ? COPY_ALL : '고른 글자만 복사하기'; });
  $('doneText').addEventListener('input', () => { results = [{ ...results[0], blob: new Blob(['\ufeff', $('doneText').value], { type: 'text/plain' }) }]; $('doneCopy').textContent = COPY_ALL; });
  $('doneMore').addEventListener('click', () => { $('done').close(); on.more(results[0]); });
  $('doneBig').addEventListener('click', () => zoom(!$('done').classList.contains('is-big')));
  $('doneClose').addEventListener('click', () => { $('done').close(); on.close(); });
  $('done').addEventListener('close', () => $('doneVideo').pause());
}
