// 화면 묶기: 문서 넣기 → 시킬 일·가릴 것 고르기 → 복사 → AI 답에 원래 값 되돌리기
import { safeName } from '../../pdf/js/output.js';
import { passed } from '../../pdf/js/pass.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { findSecrets, hide, restore, wordsOf } from './mask.js';
import { fromPlain, together } from './md.js';
import { joined, ORDERS, toPaste, toParts } from './plan.js';
import { ACCEPT, readFile } from './read.js';
import { SAMPLE } from './sample.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const count = (text) => (text.length ?? text).toLocaleString();
const LONG = 30000; // 이보다 길면 한 번에 안 들어가는 AI 도 있음
const MOST_SHOWN = 60000; // 미리보기에 그릴 글자 수. 복사는 늘 다 됨

let docs = []; // [{ name, md, note }]
let failed = []; // 못 넣은 파일과 까닭
let all = []; // 찾은 개인정보 [{ label, text, quiet }]
const choice = new Map(); // 값 → 가릴지 (손님이 고른 것만)
let parts = []; // 복사할 글들 [{ lead, body }]
let at = 0; // 다음에 복사할 묶음
let done = false; // 끝 묶음까지 복사했는지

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
  failed = [];
  await busy('문서를 읽는 중', async () => {
    for (const [i, file] of list.entries()) {
      const lead = list.length > 1 ? `${i + 1}/${list.length} ` : '';
      progress(0, `${lead}문서를 읽는 중`);
      try { docs.push(await readFile(file, { progress: (r, label) => progress(r, label && lead + label), askPassword })); } catch (e) { console.warn(e); if (!e.stopped) failed.push(`${file.name}: ${reason(e).replace(`${file.name}: `, '')}`); }
    }
  });
  if (docs.length) open();
  else if (failed.length) say(failed.join('\n'));
}
function add(name, md) { failed = []; docs.push({ name, md, note: '' }); open(); }
function open() {
  const first = $('work').hidden;
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  refresh();
  showReturn();
  if (first) root.scrollIntoView();
}
function reset() {
  docs = [];
  choice.clear(); // 직접 적은 이름은 다음 문서에도 쓰게 남김
  $('order').value = '';
  $('gone').hidden = true;
  $('hideBox').open = $('sizeBox').open = false;
  $('size').value = '0';
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  say();
  showReturn();
  root.scrollIntoView();
}

/* ---------- 글 짜기 ---------- */
const isHidden = ({ text, quiet }) => choice.get(text) ?? !quiet;
const hidden = () => ($('hide').checked ? all.filter(isHidden) : []);
const labelsOf = (list) => { const labels = list.map(({ label }) => label); return { labels, same: list.filter(({ of }) => of && labels.includes(of)).map(({ label, of }) => [label, of]) }; };
/** ['이름1', '이름2', '전화1'] → '이름 2, 전화 1'. 성을 떼고 부른 말은 같은 사람이라 세지 않음 */
function countLabels(list) {
  const n = new Map();
  for (const { label, of } of list) { if (of) continue; const kind = label.replace(/\d+$/, ''); n.set(kind, (n.get(kind) ?? 0) + 1); }
  return [...n].map(([kind, many]) => `${kind} ${many}`).join(', ');
}
function refresh() {
  const text = together(docs);
  all = findSecrets(text, wordsOf($('words').value));
  $('name').textContent = docs.length > 1 ? `${docs[0].name} 외 ${docs.length - 1}개` : docs[0].name;
  const notes = docs.filter(({ note }) => note).map(({ name, note }) => (docs.length > 1 ? `${name}: ${note}` : note));
  notes.push(...failed.map((why) => `못 넣은 파일 ${why}`));
  $('note').textContent = notes.join('\n');
  $('note').hidden = !notes.length;
  write(text);
  listSecrets();
}
function write(text = together(docs)) {
  const list = hidden();
  const order = $('order').value;
  $('ownBox').hidden = order !== 'own';
  parts = toParts(hide(text, list), { order, own: $('own').value, size: Number($('size').value), ...labelsOf(list) });
  at = 0;
  done = false;
  $('gone').hidden = true; // 바꾼 글은 다시 복사해야 함
  $('hideSay').textContent = `개인정보 가리기 (${list.length ? `${countLabels(list)}${all.some(({ label }) => label.startsWith('이름')) ? '' : ', 이름은 못 찾음'}` : all.length ? '가린 것 없음' : '찾은 것 없음'})`;
  $('swap').textContent = list.length ? `이렇게 바꿨어요: ${list.slice(0, 2).map(({ label, text: from }) => `${from} → [${label}]`).join(', ')}` : '';
  $('swap').hidden = !list.length;
  const firms = all.filter((one) => one.label.startsWith('회사') && !isHidden(one)).length;
  $('hideBox').hidden = !$('hide').checked;
  $('hideHint').textContent = $('hide').checked ? `${firms ? '회사 이름은 그대로 뒀으니, 가리려면 아래 목록에서 고르세요. ' : ''}빠진 이름이 보이면 아래에서 더 가려 주세요` : '이름과 번호가 그대로 들어가요';
  show();
}
function show() {
  const many = parts.length > 1;
  const { lead, body } = parts[at];
  const size = count(joined(parts[at]));
  $('copy').textContent = many ? (done ? '처음부터 다시 복사' : `${at + 1}번째 복사하기`) : '복사하기';
  $('count').textContent = many ? `${parts.length}번에 나눠 복사해요. 지금 ${at + 1}번째, ${size}자` : `복사될 글 ${size}자`;
  $('tableHint').hidden = !/^\| --- /m.test(body);
  $('lead').textContent = lead && `맨 앞에 붙는 말: ${lead}`;
  $('lead').hidden = !lead;
  const cut = body.length > MOST_SHOWN;
  $('view').replaceChildren(...marked(cut ? body.slice(0, MOST_SHOWN) : body), ...(cut ? [make('i', { textContent: `\n\n(여기까지만 보여 줘요. 복사하면 ${size}자가 다 들어가요)` })] : []));
  $('view').scrollTop = 0;
}
/** 이름표에 색을 칠함 */
function marked(text) {
  const known = new Set(all.map(({ label }) => `[${label}]`));
  return text.split(/(\[[가-힣]+\d+\])/).filter(Boolean).map((bit) => (known.has(bit) ? make('mark', { textContent: bit }) : bit));
}
function listSecrets() {
  const people = all.filter(({ of }) => !of).flatMap((one) => [one, ...all.filter(({ of }) => of === one.label)]); // 부르는 말은 그 사람 바로 아래에
  $('list').replaceChildren(...people.map((one) => {
    const { label, text, of } = one;
    const off = !isHidden(one);
    return make('li', { className: off ? 'is-off' : '' }, make('b', { textContent: label }), make('span', { textContent: text }), ...(of ? [make('i', { textContent: `[${of}] 같은 사람` })] : []), make('button', { type: 'button', textContent: off ? '가리기' : '가리지 않기', onclick() { choice.set(text, off); write(); listSecrets(); } }));
  }));
}

/* ---------- 복사·저장 ---------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 옛 방식으로 */ }
  const box = make('textarea', { value: text });
  root.append(box);
  box.select();
  const copied = document.execCommand('copy');
  box.remove();
  return copied;
}
async function copy() {
  if (!await copyText(joined(parts[at]))) { toast('이 브라우저에서는 복사가 막혀 있어요. 파일로 저장을 눌러 주세요'); return; }
  remember();
  if (at < parts.length - 1) { at += 1; done = false; show(); toast(`${at}번째를 복사했어요. AI에 붙여 넣고 와서 ${at + 1}번째를 복사하세요`, false, 7000); return; }
  $('toast').hidden = true;
  $('goneTitle').textContent = parts.length > 1 ? `${parts.length}번째까지 다 복사했어요. AI에 붙여 넣으세요` : '복사했어요. 이제 AI에 붙여 넣으세요';
  const size = joined(parts[at]).length;
  at = 0;
  done = true;
  show();
  $('goneSay').textContent = [bareNote(), parts.length === 1 && size > LONG && `${count(size)}자라 AI에 따라 너무 길다고 할 수 있어요. 그러면 위의 '글이 너무 길다고 나오면'에서 나눠 복사하세요`].filter(Boolean).join('\n');
  $('goneSay').hidden = !$('goneSay').textContent;
  $('gone').hidden = false;
  $('gone').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
/** 찾았는데 가리지 않고 내보내는 것이 있으면 알림 */
function bareNote() { return !$('hide').checked && all.length ? `가리기를 꺼서 ${countLabels(all)}가 그대로 들어 있어요` : ''; }
/** 복사될 글을 손으로 고침 (사진에서 잘못 읽은 글자) */
function fix() {
  askOptions({ name: '글 고치기', button: '고치기', hint: '가린 말은 원래 값으로 보여요. 고치면 다시 가려 드려요.', fields: [{ name: 'text', label: '문서의 글', type: 'area', start: together(docs), need: '글이 비었어요' }] }, ({ text }) => { docs = [{ name: $('name').textContent, md: text, note: '' }]; failed = []; refresh(); });
}
function remember() {
  labels = hidden();
  keep(labels);
  showReturn();
}
function showReturn() {
  $('return').hidden = !labels.length;
  $('returnTitle').textContent = $('work').hidden ? '아까 복사한 글에 AI가 답했나요?' : 'AI가 답했나요?';
}
function save() {
  const { order, own } = { order: $('order').value, own: $('own').value };
  const list = hidden();
  const [text] = toPaste(hide(together(docs), list), { order, own, ...labelsOf(list) });
  remember();
  const name = safeName($('name').textContent);
  showResult([{ name: `${name}_AI용.md`, blob: new Blob([text], { type: 'text/markdown' }), note: `${count(text)}자`, words: { title: bareNote() || (list.length ? `${countLabels(list)} 가렸어요` : '글 파일로 바꿨어요') } }]);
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
$('fix').addEventListener('click', fix);
$('turnBack').addEventListener('click', turnBack);
for (const id of ['hide', 'order', 'size']) $(id).addEventListener('change', () => write());
$('answer').addEventListener('input', () => { const typed = Boolean($('answer').value.trim()); $('turnBack').classList.toggle('pt-main', typed); $('copy').classList.toggle('pt-main', !typed); }); // 빨간 단추는 지금 할 일 하나만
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
