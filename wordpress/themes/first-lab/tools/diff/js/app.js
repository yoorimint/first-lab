// 화면 묶기: 문서 둘 넣기 → 달라진 곳 보기 → 대조표 저장
import { docxFile, esc, xlsx } from '../../pdf/js/office.js';
import { canvasBlob } from '../../pdf/js/view.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawPage, toPdf } from '../../hwp/js/convert.js';
import { blankHwp, newHwpFile } from '../../hwp/js/engine.js';
import { ACCEPT, readDoc, readPaste } from './read.js';
import { chosen, compare, shown } from './rows.js';
import { NOW, OLD } from './sample.js';
import { fillHwp, inTable, KIND, STYLES, summary, toSheet, toTable, toText, toTracked, toWordTable } from './table.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const SIDES = ['old', 'now'];
const HINT = matchMedia('(pointer: coarse)').matches ? '눌러서 파일 고르기' : '누르거나 끌어다 놓기';

const docs = { old: null, now: null }; // { name, kind, paras, note, scan, mark }
let found = null; // compare() 의 결과
let show = 'diff'; // diff | number | all
let marked = -1; // '다음 달라진 곳'으로 와 있는 줄

/* ---------- 문서 넣기 ---------- */
function slots() {
  for (const side of SIDES) {
    $(side).classList.toggle('is-in', Boolean(docs[side]));
    $(side).lastElementChild.textContent = docs[side] ? `${docs[side].name} (누르면 바꿔요)` : HINT;
  }
}
/** go: [단추 글, 주소] 대신 쓸 도구 */
function say(text = '', go) {
  $('why').replaceChildren(text, ...(go ? [' ', make('a', { href: go[1], textContent: go[0] })] : []));
  $('why').hidden = !text;
}
let asking = 'old'; // 파일 창을 연 칸

/** 이름으로 본 앞뒤: '초안'은 앞, '최종'은 뒤 */
const LATER = /수정|최종|개정|변경|고친|새로운|신규|final|new|after|v[2-9]/i;
const EARLIER = /현행|기존|초안|초고|원본|옛|구버전|before|old|draft|v1/i;
const turn = ({ name }) => LATER.test(name.normalize('NFC')) - EARLIER.test(name.normalize('NFC'));
const yearOf = ({ name }) => Number(name.match(/20\d\d/g)?.at(-1) ?? 0);
/** 이름만 보면 a 가 b 보다 나중 것인지 (양수), 먼저인지 (음수) */
const later = (a, b) => (yearOf(a) && yearOf(b) ? yearOf(a) - yearOf(b) : 0) || turn(a) - turn(b);
/** 한꺼번에 둘을 넣으면 이름을 보고, 모르면 먼저 저장한 것이 고치기 전 */
async function take(files, side) {
  say();
  let list = [...files];
  if (!list.length) return;
  if (list.length > 2) { say('문서를 두 개까지만 넣어 주세요.'); return; }
  if (list.length === 2) list.sort((a, b) => later(a, b) || a.lastModified - b.lastModified);
  const places = list.length === 2 ? SIDES : [side];
  const failed = [];
  let go;
  await busy('문서를 읽는 중', async () => {
    for (const [i, file] of list.entries()) {
      const place = places[i];
      try { docs[place] = await readDoc(file, { progress, askPassword }); } catch (e) { go ??= e.go; if (!e.stopped) failed.push(`${file.name}: ${reason(e).replace(`${file.name}: `, '')}`); }
    }
  });
  slots();
  if (failed.length) { say(failed.join('\n'), go); if ($('start').hidden) toast(failed.join('\n')); return; }
  start();
  if (list.length === 2 && found) toast(`'${docs.old.name}' 문서를 고치기 전으로 놓았어요`);
}
function start() {
  if (!docs.old || !docs.now) return;
  $('spaces').checked = false;
  show = 'diff';
  run();
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  root.scrollIntoView();
}
function reset() {
  Object.assign(docs, { old: null, now: null });
  found = null;
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  say(); slots();
  root.scrollIntoView();
}

/* ---------- 견주기 ---------- */
const option = () => ({ loose: SIDES.find((side) => docs[side].scan && !docs[side === 'old' ? 'now' : 'old'].scan), spaces: $('spaces').checked, marks: $('marks').checked, cases: $('cases').checked });
function run() {
  found = compare(docs.old.paras, docs.now.paras, option());
  if (show === 'number' && !found.rows.some(({ numbers }) => numbers)) show = 'diff';
  marked = -1;
  $('oldName').textContent = docs.old.name;
  $('nowName').textContent = docs.now.name;
  $('renumberedBox').hidden = !found.rows.some(({ renumbered }) => renumbered);
  warn();
  draw();
}
/** 결과를 믿기 전에 알아야 할 것 */
function warn() {
  const notes = [];
  if (docs.old.name === docs.now.name && !found.rows.some(({ kind }) => kind !== 'same')) notes.push('같은 파일을 두 번 넣은 것 같아요. 파일 이름을 누르면 바꿀 수 있어요.');
  else if (later(docs.old, docs.now) > 0) notes.push("파일 이름을 보면 앞뒤가 바뀐 것 같아요. 그렇다면 '앞뒤 바꾸기'를 눌러 주세요.");
  if (found.alike < 0.3) notes.push('두 문서가 거의 다 달라요. 다른 문서를 고르지 않았는지 확인해 주세요.');
  for (const side of SIDES) if (docs[side].note) notes.push(`${docs[side].name}: ${docs[side].note}.`);
  $('warn').textContent = notes.join('\n');
  $('warn').hidden = !notes.length;
}
const listed = (row) => row.kind !== 'same' && !row.from && ($('renumbered').checked || !row.renumbered); // 목록에 보일 줄 (저장에서 뺀 것도)
const wanted = (row) => listed(row) && inTable(row);
const picked = () => found.rows.filter((row) => row.kind === 'same' || row.from || wanted(row));

function draw() {
  const list = found.rows.filter(wanted);
  const numbers = list.filter((row) => row.numbers);
  const off = found.rows.filter(listed).length - list.length;
  $('sum').textContent = [summary(list), off && `저장 안 할 곳 ${off}`].filter(Boolean).join(', ') || '두 문서의 글이 똑같아요.';
  for (const b of $('show').children) {
    b.setAttribute('aria-pressed', b.dataset.show === show);
    const n = { diff: list.length, number: numbers.length }[b.dataset.show];
    b.textContent = { diff: '달라진 곳', number: '숫자가 바뀐 곳', all: '문서 전체' }[b.dataset.show] + (n === undefined ? '' : ` ${n}`);
    b.hidden = b.dataset.show === 'number' && !n;
  }
  $('next').hidden = show !== 'all' || !list.length;
  $('save').hidden = $('words').hidden = !list.length;
  const every = found.rows.filter(listed);
  const rows = show === 'all' ? found.rows.filter((row) => !row.from) : show === 'number' ? every.filter((row) => row.numbers) : every;
  $('list').replaceChildren(...rows.map(line));
  if (!rows.length) $('list').append(make('li', { className: 'is-same' }, nothing()));
}
/** 글이 똑같을 때: 띄어쓰기만 다른지도 알려 줌 */
function nothing() {
  const box = make('div', { className: 'df-none' }, '글꼴, 그림, 표 모양이 바뀐 것은 찾지 않아요.');
  if (found.rows.some(({ renumbered }) => renumbered)) box.prepend('번호만 바뀐 곳이 있어요. ');
  else if (!$('spaces').checked && compare(docs.old.paras, docs.now.paras, { ...option(), spaces: true }).rows.some(({ kind }) => kind !== 'same')) {
    box.prepend('띄어쓰기는 다른 곳이 있어요. ');
    box.append(' ', make('button', { type: 'button', textContent: '띄어쓰기도 비교하기', onclick() { $('spaces').checked = true; run(); } }));
  }
  return box;
}
const paraOf = (para) => make('p', {}, ...para.map(({ text, on }) => (on ? make('mark', { textContent: shown(text) }) : shown(text))));
function line(row) {
  if (!listed(row)) return make('li', { className: 'is-same' }, ...row.now.map(paraOf));
  const side = (name, title, paras) => make('div', { className: `df-${name}` }, make('small', { textContent: title }), ...(paras.length ? paras.map(paraOf) : [make('p', { className: 'is-none', textContent: name === 'old' ? '없던 글이에요' : '빠졌어요' })]));
  const out = make('button', { type: 'button', textContent: row.off ? '다시 넣기' : '저장에서 빼기', onclick() { leave(row, !row.off); } });
  const el = make('li', { className: `is-${row.kind}${row.off ? ' is-off' : ''}` }, make('div', { className: 'df-top' }, ...(row.label ? [make('b', { textContent: row.label })] : []), make('i', { textContent: KIND[row.kind] }), ...(row.renumbered ? [make('i', { textContent: '번호만 바뀜' })] : []), out), make('div', { className: 'df-two' }, side('old', STYLES.plain[0], row.old), side('now', STYLES.plain[1], row.now)));
  row.el = el;
  return el;
}
let left = null; // 방금 저장에서 뺀 줄
function leave(row, off = true) {
  left = row;
  row.off = off;
  draw();
  if (off) toast("뺐어요. '다시 넣기'를 누르면 돌아와요", true);
}
function next() {
  const list = found.rows.filter(wanted);
  marked = (marked + 1) % list.length;
  $('list').querySelector('.is-now')?.classList.remove('is-now');
  list[marked].el.classList.add('is-now');
  list[marked].el.scrollIntoView({ block: 'center' });
}

/* ---------- 저장 ---------- */
const COARSE = matchMedia('(pointer: coarse)').matches;
const FORMS = [['hwp', '신구대조표, 한글 (HWP)'], ['hwpx', '신구대조표, 한글 (HWPX)'], ['docx', '신구대조표, 워드 (DOCX)'], ['pdf', '신구대조표, PDF'], ['xlsx', '신구대조표, 엑셀 (XLSX)']];
const track = () => ['track', docs.now.mark ? '고친 뒤 워드 문서에 고친 곳 표시 (변경 내용 추적. 상대가 하나씩 받아들일 수 있어요)' : '문서 전체에 고친 곳 표시 (워드 변경 내용 추적, 글만)'];
const TITLES = { plain: '신구대조표', law: '신구조문대비표' };
const TYPES = { hwp: 'application/x-hwp', hwpx: 'application/hwp+zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const isTable = ({ form }) => ['hwp', 'hwpx', 'docx', 'pdf'].includes(form);
const styleOf = (v) => (isTable(v) ? v.style : 'plain');
let last = null; // 저번에 고른 것
function askSave() {
  const full = found.rows.some(({ off }) => off) ? [['full', '고친 글 전체 (뺀 곳은 고치기 전 글로)']] : [];
  const pasted = docs.old.kind === 'txt' && docs.now.kind === 'txt';
  const forms = pasted ? [...full, ...FORMS, track()] : docs.now.mark ? [track(), ...FORMS, ...full] : [...FORMS, track(), ...full]; // 할 만한 것을 위로
  askOptions({
    name: '저장하기',
    button: '만들기',
    fields: [
      { name: 'form', label: '무엇으로 만들까요?', type: 'radio', options: forms, start: forms.some(([form]) => form === last?.form) ? last.form : pasted && full.length ? 'full' : COARSE || docs.now.kind === 'pdf' ? 'pdf' : docs.now.kind === 'docx' ? 'docx' : 'hwp' },
      { name: 'style', label: '표 모양', type: 'radio', options: [['plain', '고치기 전 | 고친 뒤'], ['law', '현행 | 개정안 (관공서 모양. 같은 글은 줄표로)']], start: last?.style ?? 'plain', when: isTable },
      ...Object.keys(TITLES).map((style) => ({ name: style, label: '제목', type: 'text', start: last?.[style] ?? TITLES[style], when: (v) => !['track', 'full'].includes(v.form) && styleOf(v) === style })),
    ],
  }, (v) => { last = v; busy('파일을 만드는 중', async () => showResult(await build(v))); });
}
const nameOf = (tail) => `${docs.now.name}_${tail}`.replace(/[\\/:*?"<>|\s]+/g, '_');
const words = (text, tail) => [{ name: `${nameOf(tail)}.txt`, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), text, note: `${text.length.toLocaleString()}자`, words: { title: '복사해서 붙여 넣으세요' } }];
/** 메일·카톡에 붙일 글 */
const askWords = () => showResult(words(toText(toTable(picked()), `${docs.old.name} → ${docs.now.name}`), '달라진곳'));
async function build(v) {
  const { form } = v;
  if (form === 'full') return words(chosen(found.rows).join('\n'), '고른것만');
  const style = styleOf(v);
  const title = v[style].trim() || TITLES[style];
  const table = toTable(picked(), { style, names: isTable(v) });
  const name = nameOf(form === 'track' ? '고친곳표시' : title);
  const file = (data, end, more) => [{ name: `${name}.${end}`, blob: data instanceof Blob ? data : new Blob([data], { type: TYPES[end] }), ...more }];
  if (form === 'track') {
    const marked = await docs.now.mark?.(found.rows);
    return file(marked ?? await docxFile(toTracked(found.rows, esc)), 'docx', docs.now.mark && !marked ? { note: '원래 모양에는 얹지 못해서 글만 담았어요' } : found.rows.some(({ off }) => off) ? { note: '뺀 곳까지 달라진 곳을 모두 표시했어요' } : {});
  }
  if (form === 'docx') return file(await docxFile(toWordTable(table, title, esc)), 'docx');
  if (form === 'xlsx') return file(await xlsx([{ name: '대조표', rows: toSheet(table, title), plain: true }]), 'xlsx');
  const doc = await blankHwp(title + toText(table, ''), (r) => progress(r, '한글 파일 만드는 부품을 받는 중'));
  try {
    await fillHwp(doc, table, title, { rest: async (r) => { progress(r, '표를 채우는 중'); await new Promise((ok) => { setTimeout(ok); }); } });
    const look = await canvasBlob(filled(drawPage(doc, 0, 1.5)), 'image/png');
    return form === 'pdf' ? file(await toPdf(doc, (r) => progress(r, 'PDF 를 만드는 중')), 'pdf', { look }) : file(await newHwpFile(doc, form), form, { look });
  } finally { doc.free(); }
}

/** 미리 보기: 첫 쪽에서 글이 있는 데까지만 */
function filled(page) {
  const { data } = page.getContext('2d').getImageData(0, 0, page.width, page.height);
  let end = data.length - 4;
  while (end > 0 && data[end] > 200) end -= 4;
  const margin = Math.round(page.width * 0.06);
  const out = make('canvas', { width: page.width - margin * 2, height: Math.min(page.height, Math.ceil(end / 4 / page.width) + margin) - margin });
  out.getContext('2d').drawImage(page, -margin, -margin);
  return out;
}

/* ---------- 단추 ---------- */
setupUi({ undo: () => leave(left, false) });
$('file').accept = ACCEPT;
$('file').addEventListener('change', () => { const files = [...$('file').files]; $('file').value = ''; take(files, asking); });
for (const side of SIDES) $(side).addEventListener('click', () => { asking = side; $('file').click(); });
for (const kind of ['dragover', 'dragleave', 'drop']) {
  $('start').addEventListener(kind, (e) => {
    e.preventDefault();
    const over = e.target.closest('[data-side]');
    for (const side of SIDES) $(side).classList.toggle('is-over', kind === 'dragover' && over === $(side));
    if (kind === 'drop') take(e.dataTransfer.files, over?.dataset.side ?? (docs.old ? 'now' : 'old'));
  });
}
$('paste').addEventListener('click', () => {
  const empty = SIDES.filter((side) => !docs[side]);
  const label = { old: '고치기 전 글', now: '고친 뒤 글' };
  askOptions({ name: '글 붙여 넣기', button: '비교하기', fields: (empty.length ? empty : SIDES).map((side) => ({ name: side, label: label[side], type: 'area', start: '', need: `${label[side]}을 붙여 넣어 주세요` })) }, (v) => {
    for (const side of SIDES) if (v[side] !== undefined) docs[side] = readPaste(v[side], label[side]);
    slots(); start();
  });
});
$('sample').addEventListener('click', () => { docs.old = readPaste(OLD, '예시 계약서_2026'); docs.now = readPaste(NOW, '예시 계약서_2027'); start(); });
$('show').addEventListener('click', (e) => { const b = e.target.closest('[data-show]'); if (b) { show = b.dataset.show; marked = -1; draw(); } });
for (const id of ['spaces', 'marks', 'cases']) $(id).addEventListener('change', run);
$('renumbered').addEventListener('change', draw);
for (const side of SIDES) $(`${side}Name`).addEventListener('click', () => { asking = side; $('file').click(); });
$('swap').addEventListener('click', () => { [docs.old, docs.now] = [docs.now, docs.old]; run(); });
$('other').addEventListener('click', reset);
$('next').addEventListener('click', next);
$('save').addEventListener('click', askSave);
$('words').addEventListener('click', askWords);
slots();
root.classList.add('is-ready');
