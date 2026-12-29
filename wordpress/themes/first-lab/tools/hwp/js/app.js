// 화면 묶기: 한글 파일 열기 → 쪽 보기 → 할 일 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawPage, printDoc } from './convert.js';
import { openHwp } from './engine.js';
import { clearFind, find } from './find.js';
import { QUICK, TASKS } from './tasks.js';
import { openWriter, setupWriter } from './writer.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
let doc = null;
let name = '';
let waiting = 'view'; // 파일을 고른 뒤 이어서 할 일
let unsaved = false;

/* ---------- 파일 열기 ---------- */
async function takeFile(file) {
  if (!file) return;
  const next = await busy('파일을 여는 중', async () => openHwp(new Uint8Array(await file.arrayBuffer()), (r) => progress(r, r < 1 ? '여는 부품을 받는 중 (처음 한 번)' : '파일을 여는 중')));
  const job = waiting;
  waiting = 'view';
  if (!next) return;
  doc?.free();
  doc = next;
  name = safeName(file.name.replace(/\.\w+$/, ''));
  unsaved = false;
  draw();
  $('work').scrollIntoView({ block: 'start' });
  if (job !== 'view') run(job);
}

function pick(id) {
  waiting = id;
  $('file').click();
}

/* ---------- 쪽 보기 (보일 때만 그림) ---------- */
const sight = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) { sight.unobserve(target); drawSheet(target); }
}, { rootMargin: '600px' });

function drawSheet(li) {
  const canvas = li.querySelector('canvas');
  const { width } = JSON.parse(doc.getPageInfo(li.page));
  drawPage(doc, li.page, (li.clientWidth / width) * Math.min(devicePixelRatio || 1, 2), canvas);
}

function draw() {
  const count = doc.pageCount();
  root.classList.add('has-pages');
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('count').textContent = `${name} (${count}쪽)`;
  clearFind();
  $('findWord').value = '';
  sight.disconnect();
  $('sheets').replaceChildren(...Array.from({ length: count }, (_, i) => {
    const li = document.createElement('li');
    const { width, height } = JSON.parse(doc.getPageInfo(i));
    li.page = i;
    li.innerHTML = `<button type="button" aria-label="${i + 1}쪽 크게 보고 쓰기"><canvas style="aspect-ratio:${width}/${height}"></canvas></button>`;
    li.firstChild.addEventListener('click', (e) => { const r = li.getBoundingClientRect(); openWriter(doc, i, e.detail ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : undefined); });
    sight.observe(li);
    return li;
  }));
}

/* ---------- 할 일 ---------- */
function run(id) {
  const task = TASKS[id];
  if (!doc) { pick(id); return; }
  if (task.open === 'write') openWriter(doc);
  else if (task.open === 'print') printDoc(doc);
  else if (task.fields) askOptions({ button: '바꾸기', ...task }, (values) => perform(task, values));
  else perform(task, {});
}

async function perform(task, values) {
  const files = await busy(`${task.name} 처리 중`, async () => { await new Promise((ok) => { setTimeout(ok, 30); }); return task.save(values, { doc, name, progress }); });
  if (files) showResult(files);
}

const button = (id, withHint) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', onclick: () => run(id) });
  b.append(Object.assign(document.createElement('b'), { textContent: TASKS[id].name }));
  if (withHint) b.append(Object.assign(document.createElement('span'), { textContent: TASKS[id].hint }));
  return b;
};
$('quick').append(...QUICK.map((id) => button(id, true)));
$('todoList').append(...Object.keys(TASKS).filter((id) => !['view', 'pdf', 'write'].includes(id)).map((id) => button(id, false))); // PDF·쓰기는 아래 막대에

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
setupWriter({ toast, done: (changed, warning) => {
  if (!changed) return;
  unsaved = true;
  draw();
  toast(warning || '다 썼으면 받을 형식을 고르세요. 보통은 PDF면 돼요', false, warning ? 9000 : undefined);
}  });
$('findForm').addEventListener('submit', (e) => { e.preventDefault(); find(doc, $('findWord').value); });
$('findWord').addEventListener('input', () => { $('findGo').textContent = '찾기'; if (!$('findWord').value) clearFind(); });
$('goMain').addEventListener('click', () => run('pdf'));
$('goWrite').addEventListener('click', () => run('write'));
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; takeFile(file); });
$('file').addEventListener('cancel', () => { waiting = 'view'; });

const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); takeFile(e.dataTransfer.files[0]); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
