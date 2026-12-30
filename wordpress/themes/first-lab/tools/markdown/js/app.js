// 화면 묶기: 문서 넣기 → 시킬 일·가릴 것 고르기 → 복사 → AI 답에 원래 값 되돌리기
import { safeName } from '../../pdf/js/output.js';
import { passed } from '../../pdf/js/pass.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { findSecrets, hide, restore, wordsOf } from './mask.js';
import { fromPlain, together } from './md.js';
import { ORDERS, toPaste } from './plan.js';
import { ACCEPT, readFile } from './read.js';
import { SAMPLE } from './sample.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const count = (text) => text.length.toLocaleString();
const MOST_SHOWN = 60000; // 미리보기에 그릴 글자 수. 복사는 늘 다 됨

let docs = []; // [{ name, md, note }]
let all = []; // 찾은 개인정보 [{ label, text }]
const shownAs = new Set(); // 가리지 않기로 한 값
let parts = []; // 복사할 글들
let at = 0; // 다음에 복사할 묶음

/* ---------- 되돌릴 이름표: AI 화면에 다녀오는 사이 이 화면이 새로 열려도 남게 ---------- */
const KEEP = 'fl-markdown';
const keep = (list) => { try { if (list.length) sessionStorage.setItem(KEEP, JSON.stringify(list)); else sessionStorage.removeItem(KEEP); } catch { /* 저장이 막힌 브라우저 */ } };
const kept = () => { try { return JSON.parse(sessionStorage.getItem(KEEP)) ?? []; } catch { return []; } };
let labels = kept(); // 지금까지 복사해 간 이름표

/* ---------- 문서 넣기 ---------- */
function say(text = '') { $('why').textContent = text; $('why').hidden = !text; }
async function take(files) {
  const list = [...files];
  if (!list.length) return;
  say();
  const failed = [];
  await busy('문서를 읽는 중', async () => {
    for (const [i, file] of list.entries()) {
      const lead = list.length > 1 ? `${i + 1}/${list.length} ` : '';
      progress(0, `${lead}문서를 읽는 중`);
      try { docs.push(await readFile(file, { progress: (r, label) => progress(r, label && lead + label), askPassword })); } catch (e) { console.warn(e); if (!e.stopped) failed.push(`${file.name}: ${reason(e).replace(`${file.name}: `, '')}`); }
    }
  });
  if (docs.length) open();
  if (failed.length) { if (docs.length) toast(failed.join('\n'), false, 9000); else say(failed.join('\n')); }
}
function add(name, md) { docs.push({ name, md, note: '' }); open(); }
function open() {
  const first = $('work').hidden;
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  refresh();
  if (first) root.scrollIntoView();
}
function reset() {
  docs = [];
  shownAs.clear();
  $('words').value = '';
  $('hideBox').open = $('sizeBox').open = false;
  $('size').value = '0';
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  say();
  showReturn();
  root.scrollIntoView();
}

/* ---------- 글 짜기 ---------- */
const hidden = () => ($('hide').checked ? all.filter(({ text }) => !shownAs.has(text)) : []);
function refresh() {
  const text = together(docs);
  all = findSecrets(text, wordsOf($('words').value));
  $('name').textContent = docs.length > 1 ? `${docs[0].name} 외 ${docs.length - 1}개` : docs[0].name;
  const notes = docs.filter(({ note }) => note).map(({ name, note }) => (docs.length > 1 ? `${name}: ${note}` : note));
  $('note').textContent = notes.join('\n');
  $('note').hidden = !notes.length;
  write(text);
  listSecrets();
}
function write(text = together(docs)) {
  const list = hidden();
  const order = $('order').value;
  $('ownBox').hidden = order !== 'own';
  parts = toPaste(hide(text, list), { order, own: $('own').value, size: Number($('size').value), hidden: list.length > 0 });
  at = 0;
  $('hideSay').textContent = `개인정보 가리기 (${all.length ? `${list.length}개 가림` : '찾은 것 없음'})`;
  show();
}
function show() {
  const many = parts.length > 1;
  const part = parts[at];
  $('copy').textContent = many ? `${at + 1}번째 복사하기` : '복사하기';
  $('count').textContent = many ? `${parts.length}번에 나눠 복사해요. 지금 ${at + 1}번째, ${count(part)}자` : `복사될 글 ${count(part)}자`;
  const cut = part.length > MOST_SHOWN;
  $('view').replaceChildren(...marked(cut ? part.slice(0, MOST_SHOWN) : part), ...(cut ? [make('i', { textContent: `\n\n(여기까지만 보여 줘요. 복사하면 ${count(part)}자가 다 들어가요)` })] : []));
  $('view').scrollTop = 0;
}
/** 이름표에 색을 칠함 */
function marked(text) {
  const known = new Set(all.map(({ label }) => `[${label}]`));
  return text.split(/(\[[가-힣]+\d+\])/).filter(Boolean).map((bit) => (known.has(bit) ? make('mark', { textContent: bit }) : bit));
}
function listSecrets() {
  $('list').replaceChildren(...all.map(({ label, text }) => {
    const off = shownAs.has(text);
    return make('li', { className: off ? 'is-off' : '' }, make('b', { textContent: label }), make('span', { textContent: text }), make('button', { type: 'button', textContent: off ? '다시 가리기' : '가리지 않기', onclick() { if (off) shownAs.delete(text); else shownAs.add(text); write(); listSecrets(); } }));
  }));
}

/* ---------- 복사·저장 ---------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 옛 방식으로 */ }
  const box = make('textarea', { value: text });
  root.append(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  return done;
}
async function copy() {
  if (!await copyText(parts[at])) { toast('이 브라우저에서는 복사가 막혀 있어요. 파일로 저장을 눌러 주세요'); return; }
  remember();
  if (at < parts.length - 1) { at += 1; show(); toast(`${at}번째를 복사했어요. AI에 붙여 넣고 와서 ${at + 1}번째를 복사하세요`, false, 7000); return; }
  toast(parts.length > 1 ? '마지막까지 복사했어요. AI에 붙여 넣으세요' : '복사했어요. 챗GPT 같은 AI에 붙여 넣으세요');
  at = 0;
  show();
}
function remember() {
  labels = hidden();
  keep(labels);
  showReturn();
}
function showReturn() { $('return').hidden = !labels.length; }
function save() {
  const { order, own } = { order: $('order').value, own: $('own').value };
  const list = hidden();
  const [text] = toPaste(hide(together(docs), list), { order, own, hidden: list.length > 0 });
  remember();
  const name = safeName(docs[0].name);
  showResult([{ name: `${name}_AI용.md`, blob: new Blob([text], { type: 'text/markdown' }), note: `${count(text)}자`, words: { title: 'AI 대화창에 이 파일을 올려도 돼요' } }]);
}
function turnBack() {
  const typed = $('answer').value;
  if (!typed.trim()) { toast('AI의 답을 붙여 넣어 주세요'); $('answer').focus(); return; }
  const { text, count: turned, left } = restore(typed, labels);
  if (!turned) { toast(left.length ? `이 문서에는 없는 이름표예요: ${left.join(', ')}` : '답에 [전화1] 같은 이름표가 없어요. 그대로 쓰면 돼요'); return; }
  showResult([{ name: `${docs.length ? safeName(docs[0].name) : 'AI'}_답.txt`, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), text, note: `이름표 ${turned}개를 되돌렸어요${left.length ? `. 모르는 이름표는 그대로 뒀어요: ${left.join(', ')}` : ''}`, words: { title: '원래 값으로 바꿨어요' } }]);
}

/* ---------- 켜기 ---------- */
setupUi({});
$('file').accept = ACCEPT;
$('order').append(...ORDERS.map(([value, textContent]) => make('option', { value, textContent })));
for (const id of ['pick', 'more']) $(id).addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const files = [...$('file').files]; $('file').value = ''; take(files); });
$('paste').addEventListener('click', () => askOptions({ name: '글 붙여 넣기', button: '넣기', fields: [{ name: 'text', label: '메일, 카톡, 문서의 글', type: 'area', start: '', need: '글을 붙여 넣어 주세요' }] }, ({ text }) => add('붙여 넣은 글', fromPlain(text))));
$('sample').addEventListener('click', () => { $('order').value = 'risk'; add('예시 계약서', SAMPLE); });
$('other').addEventListener('click', reset);
$('copy').addEventListener('click', copy);
$('save').addEventListener('click', save);
$('turnBack').addEventListener('click', turnBack);
for (const id of ['hide', 'order', 'size']) $(id).addEventListener('change', () => write());
$('own').addEventListener('input', () => write());
$('words').addEventListener('input', refresh);
for (const kind of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(kind, (e) => {
    if (![...e.dataTransfer?.types ?? []].includes('Files')) return;
    e.preventDefault();
    root.querySelector('.pt-hello').classList.toggle('is-over', kind === 'dragover');
    if (kind === 'drop') take(e.dataTransfer.files);
  });
}
document.addEventListener('paste', (e) => {
  if (root.querySelector('dialog[open]') || /^(?:TEXTAREA|INPUT)$/.test(e.target.tagName)) return;
  const files = [...e.clipboardData.files];
  const text = e.clipboardData.getData('text/plain');
  if (files.length) take(files); else if (text.trim()) add('붙여 넣은 글', fromPlain(text));
});
showReturn();
passed().then((file) => file && take([file]));
root.classList.add('is-ready');
