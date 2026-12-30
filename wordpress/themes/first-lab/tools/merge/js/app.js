// 화면 묶기: 문서 고르기 → 명단 넣기 → 자리마다 무엇을 넣을지 → 사람마다 미리 보기 → 저장
import { openFile } from '../../excel/js/libs.js';
import { drawPage, printDoc, toPdf } from '../../hwp/js/convert.js';
import { openHwp } from '../../hwp/js/engine.js';
import { findWord } from '../../hwp/js/model.js';
import { zip } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { MOST_PLACES, setsIn } from './fill.js';
import { drawForm, FORMS } from './forms.js';
import { bare, columnFor, guess } from './guess.js';
import { fileNames, fromSheet, fromText, MOST_PEOPLE } from './list.js';
import { caretAt, fieldsOf, fillDoc, layoutOf, makeStem, parasOf, spotAt, textAt } from './paper.js';
import { setupTable } from './table.js';
import { LOOKS, looksFor } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const TYPES = { hwp: 'application/x-hwp', hwpx: 'application/hwp+zip' };
const PARTING = '부품을 받는 중 (처음 한 번)';

let form = null; // { name, bytes, doc: 자리를 고르는 원래 문서 }
let places = []; // [{ kind, text | at·offset·lead·label, col, look, same }] — col: 열 이름, '#no' 번호, '#today' 오늘, '#same' 모두 같은 글
let stem = null; // 자리표가 든 본보기 (자리가 바뀌면 다시 만듦)
let shown = null; // 미리 보는 문서
let at = 0; // 지금 보는 장
let isPicking = false;
let turn = 0;

/* ---------- 명단 ---------- */
const table = setupTable($('list'), (what) => { if (what === 'all') { match(); showPlaces(); } later(); });
function useList(list) {
  if (!list.rows.length) { toast('명단에 적힌 사람이 없어요'); return; }
  if (list.rows.length > MOST_PEOPLE) toast(`한 번에 ${MOST_PEOPLE}명까지 만들 수 있어요. 나머지는 나눠서 넣어 주세요`, false, 7000);
  table.set(list);
  at = 0;
  if (form.isMine && !places.some(({ byHand }) => byHand)) [places, stem] = [look(), null]; // 새 명단에 맞춰 자리를 다시 찾음
  match();
  showPlaces();
  refresh();
}
async function pasteList() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { /* 허락을 안 하면 칸에 직접 붙임 */ }
  if (/[\t\n]/.test(text.trim())) { useList(fromText(text)); return; }
  askOptions({ name: '명단 넣기', button: '넣기', hint: '엑셀에서 제목 줄까지 골라 복사한 뒤 아래에 붙여 넣으세요. 이름만 한 줄에 하나씩 적어도 돼요.', fields: [{ name: 'text', label: '명단', type: 'area', start: '', need: '명단을 붙여 넣어 주세요', example: '이름\t소속\n김민수\t기획팀' }] }, (values) => useList(fromText(values.text)));
}
async function openList(file) {
  if (!file) return;
  const book = await busy('명단을 여는 중', () => openFile(file, askPassword));
  if (!book) return;
  const sheets = book.sheets.filter(({ hidden }) => !hidden);
  if (sheets.length < 2) { useList(fromSheet(sheets[0] ?? book.sheets[0])); return; }
  askOptions({ name: '어느 시트가 명단인가요?', button: '넣기', fields: [{ name: 'no', label: '시트', type: 'radio', options: sheets.map(({ name }, i) => [String(i), name]), start: '0' }] }, ({ no }) => useList(fromSheet(sheets[no])));
}

/* ---------- 문서 ---------- */
async function begin(name, bytes, { isMine, list, set = {}, look: looks = {} }) {
  const doc = await busy('문서를 여는 중', () => openHwp(bytes, (r) => progress(r, r < 1 ? PARTING : '문서를 여는 중')));
  if (!doc) return;
  form?.doc.free();
  form = { name, bytes, doc, isMine };
  [stem, at, isPicking] = [null, 0, false];
  table.set(list);
  places = look();
  if (!isMine) for (const place of places) {
    const key = place.text.replace(/[{}]/g, '');
    if (set[key]) Object.assign(place, set[key][0] === '=' ? { col: '#same', same: set[key].slice(1) } : { col: set[key] });
    place.look = looks[key] ?? 'as';
  }
  places.sort((a, b) => (b.col === '#same') - (a.col === '#same')); // 고쳐 써야 하는 글부터
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  showPlaces();
  root.scrollIntoView();
  await refresh();
}
async function openForm(file) {
  if (!file) return;
  $('why').hidden = true;
  if (/\.docx?$/i.test(file.name)) { cannot('워드 파일은 아직 못 열어요. 워드에서 한글 파일로 저장하거나, 아래의 준비된 서식으로 만들어 주세요'); return; }
  const bytes = new Uint8Array(await file.arrayBuffer());
  await begin(safeName(file.name.normalize('NFC').replace(/\.\w+$/, '')), bytes, { isMine: true, list: { cols: ['이름', ''], rows: [['', ''], ['', ''], ['', '']] } });
}
function cannot(text) { $('why').textContent = text; $('why').hidden = false; }
async function useForm(kind) {
  const { file, list, set, look: looks } = FORMS[kind];
  const bytes = await busy('서식을 그리는 중', () => drawForm(FORMS[kind], (r) => progress(r, PARTING)));
  if (bytes) await begin(file, bytes, { list, set, look: looks });
}
/** 문서와 명단을 견줘 찾은 자리들 */
const look = () => guess(parasOf(form.doc), fieldsOf(form.doc), table.get()).slice(0, MOST_PLACES).map((place) => ({ look: 'as', same: '', ...place }));
/** 열 이름이 바뀌었거나 없어진 자리는 비슷한 이름의 열로 */
function match() {
  const { cols } = table.get();
  for (const place of places) if (!place.col.startsWith('#') && !cols.includes(place.col)) { const c = columnFor(place.col || (place.text ?? place.label ?? ''), cols); place.col = c >= 0 ? cols[c] : ''; }
  showWarning();
}

/* ---------- 자리 ---------- */
const nameOf = (place) => (place.kind === 'spot' ? (place.label ? `${place.label} 칸` : '빈자리') : place.text.replace(/^\{\{\s*|\s*\}\}$/g, ''));
const valuesOf = (col) => { const { cols, rows } = table.get(); const c = cols.indexOf(col); return c < 0 ? [] : rows.map((row) => row[c]); };
const choices = () => [...table.get().cols.filter(Boolean).map((name) => [name, name]), ['#no', '번호 (1, 2, 3…)'], ['#today', '오늘 날짜'], ['#same', '모두 같은 글']];
function showPlaces() {
  $('places').replaceChildren(...places.map((place, i) => {
    const pick = make('select', { ariaLabel: `${nameOf(place)} 자리에 넣을 것` }, ...(place.col ? [] : [make('option', { value: '', textContent: '무엇을 넣을지 고르세요' })]), ...choices().map(([value, textContent]) => make('option', { value, textContent, selected: value === place.col })));
    pick.addEventListener('change', () => { Object.assign(place, { col: pick.value, look: 'as', byHand: true }); showPlaces(); refresh(); });
    const looks = looksFor(valuesOf(place.col), columnFor('이름', [place.col]) === 0);
    const shape = looks.length > 1 ? [make('select', { ariaLabel: `${nameOf(place)} 적는 모양` }, ...looks.map((one) => make('option', { value: one, textContent: LOOKS[one].name, selected: one === place.look })))] : [];
    shape[0]?.addEventListener('change', () => { place.look = shape[0].value; later(); });
    const same = place.col === '#same' ? [make('textarea', { rows: place.same.length > 24 ? 3 : 1, value: place.same, ariaLabel: `${nameOf(place)} 자리에 모두 넣을 글`, oninput() { place.same = this.value; later(); } })] : [];
    const li = make('li', {}, make('b', { textContent: nameOf(place) }), ...(form.isMine ? [make('button', { type: 'button', textContent: '빼기', ariaLabel: `${nameOf(place)} 자리 빼기`, onclick: () => { places.splice(i, 1); stem = null; showPlaces(); refresh(); } })] : []), make('div', { className: 'mg-with' }, pick, ...shape, ...same));
    li.classList.toggle('is-open', !place.col);
    li.classList.toggle('is-short', !form.isMine);
    return li;
  }));
  showWarning();
}
function showWarning() {
  const { rows } = table.get();
  const open = places.filter(({ col }) => !col).length;
  $('listCount').textContent = `${rows.length}명`;
  $('pickPlace').hidden = !form?.isMine;
  $('placeSay').textContent = !places.length ? (rows.length ? '문서에서 명단과 맞는 자리를 못 찾았어요. 아래 단추를 누른 뒤 종이에서 이름이 들어갈 곳을 눌러 주세요.' : '명단을 먼저 넣으면 들어갈 자리를 찾아 드려요.') : open ? `${open}곳에 무엇을 넣을지 골라 주세요.` : `${places.length}곳을 바꿔요. 종이에서 맞는지 보세요.`;
}
/** 종이를 눌러 자리를 더함: 글자를 누르면 그 낱말을 바꾸고, 빈 곳이면 거기에 넣음 */
function tap(e, page, li) {
  if (!isPicking) return;
  const box = li.getBoundingClientRect();
  const { width, height } = JSON.parse(form.doc.getPageInfo(page));
  const [x, y] = [((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * height];
  const hit = spotAt(form.doc, page, x, y);
  if (!hit) { toast('여기에는 넣을 수 없어요. 글자나 표의 빈칸을 눌러 주세요'); return; }
  if (places.length >= MOST_PLACES) { toast(`자리는 ${MOST_PLACES}곳까지 정할 수 있어요`); return; }
  const text = [...textAt(form.doc, hit.at)];
  let [from, to] = [hit.offset, hit.offset];
  while (from > 0 && text[from - 1].trim()) from -= 1;
  while (to < text.length && text[to].trim()) to += 1;
  const word = text.slice(from, to).join('').replace(/[.,:：;]+$/, '');
  const near = layoutOf(form.doc, page).some((run) => run.text.trim() && x >= run.x - 6 && x <= run.x + run.w + 6 && y >= run.y - 4 && y <= run.y + run.h + 4);
  const what = { name: 'col', label: '넣을 것', type: 'select', options: choices(), start: choices()[0][0] };
  const add = (place) => { places.push({ look: 'as', same: '', byHand: true, ...place }); stem = null; showPlaces(); drawTemplate(); };
  if (word && near) {
    askOptions({ name: '이 글자를 바꿀까요?', button: '바꾸기', hint: '문서에서 이 글자가 나오는 곳을 모두 바꿔요.', fields: [{ name: 'text', label: '바꿀 글자', type: 'text', start: word, need: '바꿀 글자를 적어 주세요', check: (value) => (places.some((one) => one.text === value) ? '이미 정한 글자예요' : parasOf(form.doc).some((para) => para.text.includes(value)) ? '' : '문서에 없는 글자예요. 문서에 적힌 그대로 써 주세요') }, what] }, ({ text: own, col }) => add({ kind: 'word', text: own, col }));
  } else {
    const label = text.join('').trim().slice(0, 12);
    askOptions({ name: '이 빈자리에 넣을까요?', button: '넣기', fields: [what] }, ({ col }) => add({ kind: 'spot', at: hit.at, offset: hit.offset, lead: hit.offset && text[hit.offset - 1]?.trim() ? ' ' : '', label, col }));
  }
}
function pickMode(on) {
  isPicking = on;
  $('picking').hidden = !on;
  document.querySelector('.mg-view').classList.toggle('is-picking', on);
  if (on) { drawTemplate(); document.querySelector('.mg-view').scrollIntoView({ block: 'start' }); } else refresh();
}

/* ---------- 미리 보기 ---------- */
const today = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
/** 한 사람의 한 자리에 적을 글 */
function textFor(place, row, no, cols) {
  if (!place.col || !row) return '';
  if (place.col === '#no') return String(no + 1);
  if (place.col === '#today') return today();
  if (place.col === '#same') return place.same;
  return LOOKS[place.look].to(row[cols.indexOf(place.col)] ?? '');
}
/** 한 벌에 몇 명이 들어가는지. 이름표처럼 같은 자리가 되풀이되면 여러 명 */
const perSheet = () => ($('sets').checked ? form.sets : 1);
async function makeStemNow() {
  if (stem) return;
  const doc = await openHwp(form.bytes);
  try { stem = await makeStem(doc, places); } finally { doc.free(); }
  const sets = setsIn(stem.xmls);
  if (form.sets !== sets) $('sets').checked = sets > 1;
  form.sets = sets;
  $('setsRow').hidden = sets < 2;
  $('setsSay').textContent = `한 장에 ${sets}명씩 넣기 (끄면 한 장이 모두 같은 사람)`;
}
/** 벌(n)과 되풀이(k)로 몇째 사람인지 찾아 글을 돌려줌 */
function sayFrom(first) {
  const { cols, rows } = table.get();
  const per = perSheet();
  return (n) => (k, seen) => { const no = first + n * per + (per > 1 ? seen : 0); return textFor(places[k], rows[no], no, cols); };
}
const sheetCount = () => Math.max(1, Math.ceil(table.get().rows.length / perSheet()));
let waiting;
function later() { clearTimeout(waiting); waiting = setTimeout(refresh, 350); }
async function refresh() {
  clearTimeout(waiting);
  showWarning();
  if (!form || isPicking) return;
  const mine = (turn += 1);
  try {
    await makeStemNow();
    at = Math.min(at, sheetCount() - 1);
    const doc = await fillDoc(stem, 1, sayFrom(at * perSheet()));
    if (mine !== turn) { doc.free(); return; }
    shown?.free();
    shown = doc;
    showWho();
    drawSheets(shown);
  } catch (e) { toast(reason(e), false, 7000); }
}
function showWho() {
  const { cols, rows } = table.get();
  const c = Math.max(0, columnFor('이름', cols));
  const per = perSheet();
  $('who').textContent = !rows.length ? '원래 문서' : per > 1 ? `${at + 1}장째 / ${sheetCount()}장` : `${rows[at][c] || `${at + 1}번째`} (${at + 1}/${rows.length})`;
  $('prev').disabled = at === 0;
  $('next').disabled = at >= sheetCount() - 1;
}
const MOST_SHOWN = 20;
function drawSheets(doc, after = () => {}) {
  $('sheets').replaceChildren(...Array.from({ length: Math.min(MOST_SHOWN, doc.pageCount()) }, (_, page) => {
    const { width, height } = JSON.parse(doc.getPageInfo(page));
    const canvas = make('canvas', { role: 'img', ariaLabel: `${page + 1}쪽` });
    canvas.style.aspectRatio = `${width}/${height}`;
    const li = make('li', {}, canvas);
    li.addEventListener('click', (e) => tap(e, page, li));
    return li;
  }));
  [...$('sheets').children].forEach((li, page) => {
    const { width, height } = JSON.parse(doc.getPageInfo(page));
    drawPage(doc, page, (li.clientWidth / width) * Math.min(devicePixelRatio || 1, 2), li.firstChild);
    after(li, page, width, height);
  });
}
/** 원래 문서에 정한 자리를 색으로 보여 줌 */
function drawTemplate() {
  drawSheets(form.doc, (li, page, width, height) => {
    const mark = (box, place, isSpot) => {
      const el = make('i', { className: `mg-mark${isSpot ? ' is-spot' : ''}` }, make('span', { textContent: choices().find(([value]) => value === place.col)?.[1] ?? '?' }));
      Object.assign(el.style, { left: `${(box.x / width) * 100}%`, top: `${(box.y / height) * 100}%`, width: `${(box.w / width) * 100}%`, height: `${(box.h / height) * 100}%` });
      li.append(el);
    };
    const runs = layoutOf(form.doc, page);
    for (const place of places) {
      if (place.kind === 'word') for (const boxes of findWord(runs, place.text)) mark(boxes[0], place);
      if (place.kind === 'spot') { const caret = caretAt(form.doc, place.at, place.offset); if (caret.pageIndex === page) mark({ ...caret, w: 14, h: caret.height }, place, true); }
    }
  });
}

/* ---------- 저장 ---------- */
/** 저장해도 되는지. 못 하면 까닭을 알림 */
function ready() {
  if (!table.get().rows.length) { toast('명단을 먼저 넣어 주세요'); $('listName').scrollIntoView({ block: 'center' }); return false; }
  if (!places.length) { toast('이름이 들어갈 자리를 먼저 정해 주세요'); $('placeName').scrollIntoView({ block: 'center' }); return false; }
  const open = places.findIndex(({ col }) => !col);
  if (open >= 0) { toast(`'${nameOf(places[open])}' 자리에 무엇을 넣을지 골라 주세요`); $('places').children[open].scrollIntoView({ block: 'center' }); return false; }
  return true;
}
const breath = () => new Promise((ok) => { setTimeout(ok); });
async function fileOf(doc, kind, tell) {
  if (kind === 'pdf') return toPdf(doc, tell);
  return new Blob([kind === 'hwpx' ? doc.exportHwpx() : doc.exportHwp()], { type: TYPES[kind] });
}
async function whole(kind) {
  if (isPicking) pickMode(false);
  if (!ready()) return;
  const many = sheetCount();
  const people = table.get().rows.length;
  const made = await busy('문서를 만드는 중', async () => {
    await makeStemNow();
    await breath();
    const doc = await fillDoc(stem, many, sayFrom(0));
    await breath();
    try {
      if (kind !== 'print') return await fileOf(doc, kind, (r) => progress(r, 'PDF를 만드는 중'));
      await printDoc(doc);
      return null;
    } finally { doc.free(); }
  });
  if (!made) return;
  showResult([{ name: `${form.name}_${people}명.${kind}`, blob: made, words: { title: `${people}명의 문서를 만들었어요` } }], { save: true });
}
async function each(kind) {
  if (!ready()) return;
  const { cols, rows } = table.get();
  const c = Math.max(0, columnFor('이름', cols));
  const names = fileNames(rows.map((row, i) => safeName(`${form.name}_${row[c] || i + 1}`)));
  let isStopped = false;
  const files = await busy('한 사람씩 만드는 중', async () => {
    await makeStemNow();
    const out = [];
    for (const [i, name] of names.entries()) {
      if (isStopped) return null;
      progress(i / names.length, `${rows[i][c] || `${i + 1}번째`} (${i + 1}/${names.length})`);
      await breath();
      const own = (n) => (k) => textFor(places[k], rows[i], i, cols);
      const doc = await fillDoc(stem, 1, own);
      try { out.push({ name: `${name}.${kind}`, blob: await fileOf(doc, kind, () => {}) }); } finally { doc.free(); }
    }
    return out;
  }, { stop: () => { isStopped = true; } });
  if (!files) return;
  const blob = files.length > 1 ? new Blob([await zip(Object.fromEntries(await Promise.all(files.map(async ({ name, blob: own }) => [name, new Uint8Array(await own.arrayBuffer())]))))], { type: 'application/zip' }) : files[0].blob;
  showResult([{ name: files.length > 1 ? `${form.name}_한_사람씩.zip` : files[0].name, blob, words: { title: `파일 ${files.length}개를 만들었어요` } }], { save: true });
}
const WAYS = [['hwpx', '한 파일로, 한글 새 형식 (HWPX)'], ['pdf', '한 파일로, PDF'], ['each-hwp', '한 사람씩 한글 파일로 (압축 파일)'], ['each-pdf', '한 사람씩 PDF로 (압축 파일)'], ['print', '바로 인쇄']];
function chooseWay() {
  askOptions({ name: '어떻게 저장할까요?', button: '만들기', fields: [{ name: 'way', label: '방법', type: 'radio', options: WAYS, start: 'pdf' }] }, ({ way }) => (way.startsWith('each-') ? each(way.slice(5)) : whole(way)));
}

/* ---------- 켜기 ---------- */
setupUi({});
$('forms').append(...Object.entries(FORMS).map(([kind, { name }]) => make('button', { type: 'button', textContent: name, onclick: () => useForm(kind) })));
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; openForm(file); });
$('pasteList').addEventListener('click', pasteList);
$('openList').addEventListener('click', () => $('listFile').click());
$('listFile').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; openList(file); });
$('addRow').addEventListener('click', () => table.addRow());
$('addCol').addEventListener('click', () => askOptions({ name: '열 더하기', button: '더하기', fields: [{ name: 'name', label: '열 이름', type: 'text', start: '', placeholder: '예: 상 이름', need: '열 이름을 적어 주세요', check: (name) => (table.get().cols.some((col) => bare(col) === bare(name)) ? '이미 있는 이름이에요' : '') }] }, ({ name }) => table.addCol(name.trim())));
$('pickPlace').addEventListener('click', () => pickMode(true));
$('pickDone').addEventListener('click', () => pickMode(false));
$('sets').addEventListener('change', () => { at = 0; refresh(); });
$('prev').addEventListener('click', () => { at -= 1; refresh(); });
$('next').addEventListener('click', () => { at += 1; refresh(); });
$('other').addEventListener('click', () => { $('start').hidden = false; $('work').hidden = $('bar').hidden = true; root.scrollIntoView(); });
$('ways').addEventListener('click', chooseWay);
$('save').addEventListener('click', () => whole('hwp'));
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  const [file] = e.dataTransfer?.files ?? [];
  if (!file) return;
  e.preventDefault();
  if (/\.(?:xlsx?|xlsm|csv|txt)$/i.test(file.name)) { if ($('work').hidden) toast('문서를 먼저 고른 뒤 명단을 넣어 주세요'); else openList(file); } else openForm(file);
});
root.classList.add('is-ready');
