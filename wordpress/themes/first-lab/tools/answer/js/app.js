// 화면 묶기: AI 답 붙여 넣기 → 문서 모양 고르기(미리 보기) → 한글·워드·PDF 로 저장
import { docxFile, esc } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawPage, toPdf } from '../../hwp/js/convert.js';
import { blankHwp, newHwpFile, openHwp } from '../../hwp/js/engine.js';
import { tidy } from './clean.js';
import { fillHwp, wordsIn } from './hwp.js';
import { textOf, toBlocks } from './parse.js';
import { best } from './paste.js';
import { SAMPLE } from './sample.js';
import { FONTS, LOOKS, outline, toLines } from './shape.js';
import { toHtml, toPlain, toWordBody } from './word.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const NARROW = 1134; // 좁은 여백 (1/20pt)
const WIDE = 1701;

let raw = ''; // 붙여 넣은 글
let lines = []; // 종이에 놓을 줄들
let doc = null; // 미리 보기에 쓰는 한글 문서
let hwp = null; // 그 문서의 파일
let titled = false; // 제목을 손으로 고쳤는지
let turn = 0; // 가장 나중에 시킨 그리기만 남김

/* ---------- 지난번에 고른 모양 ---------- */
const KEEP = 'fl-answer';
const kept = (() => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { return {}; } })();
const keep = (more) => { Object.assign(kept, more); try { localStorage.setItem(KEEP, JSON.stringify(kept)); } catch { /* 저장이 막힌 브라우저 */ } };
const FORMS = [['hwp', '한글 (HWP)', '한글로 저장'], ['hwpx', '한글 새 형식 (HWPX)', 'HWPX로 저장'], ['docx', '워드 (DOCX)', '워드로 저장'], ['pdf', 'PDF', 'PDF로 저장'], ['rich', '서식째 복사 (열려 있는 한글·워드·메일에 붙이기)', '서식째 복사'], ['text', '글만 복사 (카톡에 붙이기)', '글만 복사']];
const TYPES = { hwp: 'application/x-hwp', hwpx: 'application/hwp+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

/* ---------- 넣기 ---------- */
async function take(text) {
  if (!text.trim()) { toast('AI의 답을 붙여 넣어 주세요'); $('raw').focus(); return; }
  raw = text;
  titled = false;
  if (!await render()) return;
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  root.scrollIntoView();
  drawSheets();
}
function reset() {
  $('raw').value = '';
  typed();
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  root.scrollIntoView();
}
function typed() { const has = Boolean($('raw').value.trim()); $('go').hidden = !has; $('paste').hidden = has; }
/** 단추로 붙여 넣기: 허락을 안 하거나 못 읽는 브라우저면 칸에 직접 붙이게 */
async function fromClipboard() {
  try {
    const [item] = await navigator.clipboard.read();
    const read = async (type) => (item.types.includes(type) ? (await item.getType(type)).text() : '');
    const text = best({ text: await read('text/plain'), html: await read('text/html') });
    if (text) { take(text); return; }
    toast('복사해 둔 글이 없어요. AI 화면에서 답을 먼저 복사해 주세요');
  } catch { $('raw').focus(); toast('빈칸을 길게 눌러 붙여넣기를 눌러 주세요. 컴퓨터에서는 Ctrl+V예요', false, 6000); }
}

/* ---------- 문서 짜기와 미리 보기 ---------- */
const how = () => {
  const look = LOOKS[kept.look] ? kept.look : 'clean';
  return { look, font: $('font').value || LOOKS[look].font, size: Number($('size').value) || LOOKS[look].size, space: Number($('space').value) || LOOKS[look].space, number: $('number').checked, narrow: $('narrow').checked, side: $('narrow').checked ? NARROW : WIDE };
};
async function render() {
  const mine = (turn += 1);
  const { blocks, cut } = tidy(toBlocks(raw), { chat: $('chat').checked, picture: $('picture').checked, link: $('link').checked });
  if (!titled) $('title').value = textOf(outline(blocks).title ?? []).trim();
  const plan = how();
  const next = toLines(blocks, { ...plan, title: titled ? $('title').value.trim() : undefined });
  if (!next.length) { toast('문서로 만들 글이 없어요'); return false; }
  $('cut').textContent = cut.length ? `AI의 인사말 ${cut.length}줄을 뺐어요: “${short(cut[0])}”` : '';
  const made = await busy('문서를 만드는 중', async () => {
    const one = await blankHwp(wordsIn(next), (r) => progress(r, '한글 문서를 만드는 부품을 받는 중 (처음 한 번)'));
    try { await fillHwp(one, next, plan, async (r) => { progress(r, '문서를 만드는 중'); await new Promise((ok) => { setTimeout(ok); }); });
      const bytes = await newHwpFile(one, 'hwp');
      return { bytes, doc: await openHwp(bytes) }; // 저장될 파일을 그대로 다시 열어 보여 줌
    } finally { one.free(); }
  });
  if (!made) return false;
  if (mine !== turn) { made.doc.free(); return false; }
  doc?.free();
  [doc, hwp, lines] = [made.doc, made.bytes, next];
  if (!$('work').hidden) drawSheets();
  return true;
}
const short = (text) => (text.length > 26 ? `${text.slice(0, 25)}…` : text);

/** 쪽은 보일 때만 그림 */
const sight = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) if (isIntersecting) { sight.unobserve(target); drawSheet(target); }
}, { rootMargin: '600px' });
function drawSheet(li) {
  const { width } = JSON.parse(doc.getPageInfo(li.page));
  drawPage(doc, li.page, (li.clientWidth / width) * Math.min(devicePixelRatio || 1, 2), li.firstChild);
}
function drawSheets() {
  sight.disconnect();
  $('sheets').replaceChildren(...Array.from({ length: doc.pageCount() }, (_, i) => {
    const { width, height } = JSON.parse(doc.getPageInfo(i));
    const canvas = make('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${i + 1}쪽`);
    canvas.style.aspectRatio = `${width}/${height}`;
    const li = make('li', { page: i }, canvas);
    sight.observe(li);
    return li;
  }));
}
function showLooks() {
  const now = how().look;
  for (const el of $('looks').children) el.setAttribute('aria-pressed', String(el.dataset.look === now));
}
/** 글을 고치는 동안은 기다렸다가 한 번만 */
let waiting;
function later() { clearTimeout(waiting); waiting = setTimeout(render, 600); }

/* ---------- 저장·복사 ---------- */
const mainForm = () => FORMS.find(([form]) => form === kept.form) ?? FORMS[0];
function showMain() { $('save').textContent = mainForm()[2]; $('forms').textContent = mainForm()[0] === 'hwp' ? '워드·PDF' : '다른 형식'; }
const nameOf = () => { const name = safeName($('title').value.trim() || short(textOf(lines.find(({ runs }) => runs)?.runs ?? [])).replace('…', '')); return name.length > 1 ? name : 'AI_답'; };
async function save(form) {
  if (waiting) { clearTimeout(waiting); waiting = null; await render(); }
  if (form === 'rich' || form === 'text') { copy(form); return; }
  const plan = how();
  const file = await busy('파일을 만드는 중', async () => {
    if (form === 'docx') return new Blob([await docxFile(toWordBody(lines, plan, esc), [], { side: plan.side, number: plan.number })], { type: TYPES.docx });
    return form === 'pdf' ? toPdf(doc, (r) => progress(r, 'PDF 를 만드는 중')) : new Blob([form === 'hwp' ? hwp : await newHwpFile(doc, form)], { type: TYPES[form] });
  });
  if (file) showResult([{ name: `${nameOf()}.${form}`, blob: file, words: { title: `${doc.pageCount()}쪽 문서를 만들었어요` } }]);
}
async function copy(form) {
  const text = toPlain(lines);
  const done = '복사했어요. 붙여 넣을 곳에서 Ctrl+V를 누르거나 길게 눌러 붙여 넣으세요';
  try {
    if (form === 'rich') await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([toHtml(lines, how(), esc)], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(text);
    toast(done, false, 6000);
  } catch { toast(copyOld(form === 'rich' ? toHtml(lines, how(), esc) : '', text) ? done : '이 브라우저에서는 복사가 막혀 있어요. 파일로 저장해 주세요', false, 6000); }
}
/** 새 방식의 복사가 막힌 브라우저 */
function copyOld(html, text) {
  let ok = false;
  const put = (e) => { e.preventDefault(); e.clipboardData.setData('text/plain', text); if (html) e.clipboardData.setData('text/html', html); ok = true; };
  document.addEventListener('copy', put, { once: true });
  document.execCommand('copy');
  document.removeEventListener('copy', put);
  return ok;
}
function chooseForm() {
  askOptions({ name: '어떤 형식으로 받을까요?', button: '받기', fields: [{ name: 'form', label: '형식', type: 'radio', options: FORMS.map(([form, name]) => [form, name]), start: mainForm()[0] === 'hwp' ? 'docx' : mainForm()[0] }] }, ({ form }) => { if (form !== 'text') keep({ form }); showMain(); save(form); });
}
function fix() {
  askOptions({ name: '글 고치기', button: '고치기', hint: '# 은 제목, **말** 은 굵은 글씨, - 는 목록이에요.', fields: [{ name: 'text', label: 'AI의 답', type: 'area', start: raw, need: '글이 비었어요' }] }, ({ text }) => { raw = text; render(); });
}

/* ---------- 켜기 ---------- */
setupUi({});
const options = (id, first, list) => $(id).append(make('option', { value: '', textContent: first }), ...list.map(([value, textContent]) => make('option', { value, textContent })));
options('font', '모양에 맞게', FONTS.map((name) => [name, name]));
options('size', '모양에 맞게', [10, 11, 12, 13, 14, 15].map((n) => [n, `${n}포인트`]));
options('space', '모양에 맞게', [130, 160, 180, 200].map((n) => [n, `${n}%`]));
for (const id of ['font', 'size', 'space']) if ([...$(id).options].some(({ value }) => value === kept[id])) $(id).value = kept[id];
for (const id of ['number', 'narrow', 'chat', 'picture', 'link']) if (typeof kept[id] === 'boolean') $(id).checked = kept[id];
$('looks').append(...Object.entries(LOOKS).map(([look, { name, hint }]) => {
  const el = make('button', { type: 'button', onclick() { if (how().look === look) return; keep({ look }); showLooks(); render(); } }, make('b', { textContent: name }), make('span', { textContent: hint }));
  el.dataset.look = look;
  return el;
}));
showLooks();
showMain();
typed();
$('raw').addEventListener('input', typed);
$('raw').addEventListener('paste', (e) => {
  const text = best({ text: e.clipboardData.getData('text/plain'), html: e.clipboardData.getData('text/html') });
  if (!text || $('raw').value.trim()) return; // 이미 쓴 글이 있으면 그 자리에 그대로 붙임
  e.preventDefault();
  $('raw').value = text;
  typed();
  take(text);
});
$('paste').addEventListener('click', fromClipboard);
$('go').addEventListener('click', () => take($('raw').value));
$('sample').addEventListener('click', () => take(SAMPLE));
$('other').addEventListener('click', reset);
$('fix').addEventListener('click', fix);
$('forms').addEventListener('click', chooseForm);
$('save').addEventListener('click', () => save(mainForm()[0]));
$('title').addEventListener('input', () => { titled = true; later(); });
for (const id of ['font', 'size', 'space']) $(id).addEventListener('change', () => { keep({ [id]: $(id).value }); render(); });
for (const id of ['number', 'narrow', 'chat', 'picture', 'link']) $(id).addEventListener('change', () => { keep({ [id]: $(id).checked }); render(); });
root.classList.add('is-ready');
