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
import { bare, bestFor, columnOf, guess, nameColumn, rankColumn, wordAt } from './guess.js';
import { fileNames, fromSheet, fromText, MOST_PEOPLE } from './list.js';
import { caretAt, fieldsOf, fillDoc, layoutOf, makeStem, pagesIn, parasOf, spotAt, textAt } from './paper.js';
import { overwrite, setupTable } from './table.js';
import { josaAfter, LOOKS, looksFor, usualLook } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const TYPES = { hwp: 'application/x-hwp', hwpx: 'application/hwp+zip' };
const PARTING = '부품을 받는 중 (처음 한 번)';
const EMPTY = { cols: ['이름', ''], rows: [['', ''], ['', ''], ['', '']] };
const SHEETS = /\.(?:xlsx?|xlsm|csv|txt)$/i;
const PAPERS = /\.hwpx?$/i;

let form = null; // { kind: 서식 이름 또는 '', name, bytes, doc: 자리를 고르는 원래 문서, sets: 한 장에 들어가는 사람 수 }
let places = []; // [{ kind, text | at·offset·lead·label, col, look, same, more }] — col: 열 이름, '#no' 번호, '#today' 오늘, '#same' 모두 같은 글, '#none' 비움. more: 뒤에 붙일 열
let stem = null; // 자리표가 든 본보기 (자리가 바뀌면 다시 만듦)
let shown = null; // 미리 보는 문서
let at = 0; // 지금 보는 장
let isPicking = false;
const kept = new Map(); // 서식마다 고쳐 쓴 자리 (다른 서식에 다녀와도 남게)
let turn = 0;

/* ---------- 명단 ---------- */
const table = setupTable($('list'), (what, old, name) => {
  if (what === 'name') for (const place of places) for (const key of ['col', 'more']) if (place[key] === old) place[key] = name;
  if (what === 'cell') for (const place of places) if (!place.byLook && !place.col.startsWith('#')) assign(place, place.col); // 새로 적은 값에 맞는 모양
  if (what === 'all') { match(); showPlaces(); }
  later();
});
const people = () => table.get().rows.length;
function useList(list) {
  if (!list.rows.length) { toast('명단에 적힌 사람이 없어요'); return; }
  if (list.rows.length > MOST_PEOPLE) toast(`한 번에 ${MOST_PEOPLE}명까지 만들 수 있어요. 나머지는 나눠서 넣어 주세요`, false, 7000);
  table.set(list);
  at = 0;
  if (!form) { cannot(`명단 ${people()}명을 받았어요. 이제 문서를 고르면 이 명단으로 채워요`); return; }
  if (!form.kind && !places.some(({ byHand }) => byHand)) [places, stem] = [look(), null]; // 새 명단에 맞춰 자리를 다시 찾음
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
  if (PAPERS.test(file.name)) { toast('이 파일은 한글 문서예요. 여기에는 명단이 적힌 엑셀 파일을 넣고, 문서를 바꾸려면 아래의 처음으로를 누르세요', false, 8000); return; }
  const book = await busy('명단을 여는 중', () => openFile(file, askPassword));
  if (!book) return;
  const sheets = book.sheets.filter(({ hidden }) => !hidden);
  if (sheets.length < 2) { useList(fromSheet(sheets[0] ?? book.sheets[0])); return; }
  askOptions({ name: '어느 시트가 명단인가요?', button: '넣기', fields: [{ name: 'no', label: '시트', type: 'radio', options: sheets.map(({ name }, i) => [String(i), name]), start: '0' }] }, ({ no }) => useList(fromSheet(sheets[no])));
}

/* ---------- 문서 ---------- */
async function begin(name, bytes, kind = '') {
  const doc = await busy('문서를 여는 중', () => openHwp(bytes, (r) => progress(r, r < 1 ? PARTING : '문서를 여는 중')));
  if (!doc) return;
  if (form?.kind) kept.set(form.kind, places);
  form?.doc.free();
  form = { kind, name, bytes, doc };
  [stem, at, isPicking] = [null, 0, false];
  if (table.isExample() || !people()) table.set(kind ? FORMS[kind].list : EMPTY, Boolean(kind)); // 적어 둔 명단이 있으면 그대로 씀
  places = kept.get(kind) ?? look();
  if (kind && !kept.has(kind)) preset(FORMS[kind]);
  match();
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('placeName').textContent = kind ? '2. 적을 글' : '2. 넣을 자리';
  showPlaces();
  root.scrollIntoView();
  $('sheets').scrollTop = 0;
  await refresh();
}
/** 서식의 자리에 처음 넣어 둘 것. 고쳐 써야 하는 글부터 보임 */
function preset({ set = {}, look: looks = {}, texts = {} }) {
  for (const place of places) {
    const key = nameOf(place);
    if (set[key]) Object.assign(place, set[key][0] === '=' ? { col: '#same', same: set[key].slice(1), first: set[key].slice(1) } : { col: set[key] });
    Object.assign(place, { usual: looks[key], texts: texts[key] });
    place.look = place.usual ?? place.look;
  }
  places.sort((a, b) => (b.col === '#same') - (a.col === '#same'));
}
async function openForm(file) {
  if (!file) return;
  $('why').hidden = true;
  if (SHEETS.test(file.name)) { await openList(file); return; } // 명단을 먼저 넣은 셈
  if (/\.docx?$/i.test(file.name)) { cannot('워드 파일은 아직 못 열어요. 워드에서 한글 파일로 저장하거나, 아래의 준비된 서식으로 만들어 주세요'); return; }
  if (!PAPERS.test(file.name)) { cannot('여기에는 한글 파일(HWP, HWPX)을 넣어 주세요'); return; }
  $('cutsRow').hidden = true;
  await begin(safeName(file.name.normalize('NFC').replace(/\.\w+$/, '')), new Uint8Array(await file.arrayBuffer()));
}
function cannot(text) { $('why').textContent = text; $('why').hidden = false; }
async function useForm(kind, hasCuts = !FORMS[kind].paper) {
  const { grid, paper } = FORMS[kind];
  $('cuts').checked = hasCuts;
  $('cutsRow').hidden = !grid;
  $('cutsSay').textContent = paper ? `자르는 선 넣기. ${paper}에 찍으면 끄고, 보통 종이에 찍어 자르면 켜세요` : '자르는 선 넣기';
  const bytes = await busy('서식을 그리는 중', () => drawForm(FORMS[kind], hasCuts, (r) => progress(r, PARTING)));
  if (bytes) await begin(FORMS[kind].file, bytes, kind);
}
/** 처음 화면과 만드는 화면 오가기 */
function goHome(isHome) {
  $('start').hidden = !isHome;
  $('work').hidden = $('bar').hidden = isHome;
  $('back').hidden = !form;
  $('why').hidden = true;
  root.scrollIntoView();
}

/* ---------- 자리 ---------- */
/** 문서와 명단을 견줘 찾은 자리들 */
const look = () => (form.kind || people() ? guess(parasOf(form.doc), fieldsOf(form.doc), table.get()).slice(0, MOST_PLACES).map((place) => ({ look: usualLook(valuesOf(place.col), place.col), same: '', ...place })) : []);
/** 넣을 것을 정함. 적는 모양도 거기에 맞춤 */
const assign = (place, col) => Object.assign(place, { col, look: place.usual && looksOf(col).includes(place.usual) ? place.usual : usualLook(valuesOf(col), col) });
/** 열 이름이 바뀌었거나 없어진 자리는 비슷한 이름의 열로 */
function match() {
  const list = table.get();
  for (const place of places) {
    if (place.more && !list.cols.includes(place.more)) place.more = '';
    if (place.isLeft) Object.assign(place, { col: '', isLeft: false }); // 지난 명단에 없어서 비워 둔 자리
    if (place.col.startsWith('#') || list.cols.includes(place.col)) { if (!place.byLook) assign(place, place.col); continue; }
    const c = [nameOf(place), place.col].map((name) => columnOf(name, list)).find((n) => n >= 0) ?? -1;
    if (c >= 0) assign(place, list.cols[c]);
    else if (form.kind && nameOf(place) !== '이름') Object.assign(place, { col: '#none', isLeft: true });
    else place.col = '';
  }
  const rank = rankColumn(list);
  const holder = form.kind && rank >= 0 && places.find((place) => nameOf(place) === FORMS[form.kind].more);
  if (holder && !places.some(({ col, more }) => [col, more].includes(list.cols[rank]))) { if (holder.col === '#none') assign(holder, list.cols[rank]); else holder.more = list.cols[rank]; }
}
const nameOf = (place) => (place.kind === 'spot' ? (place.label ? `${place.label} 칸` : '빈자리') : place.text.replace(/^\{\{\s*|\s*\}\}$/g, ''));
const valuesOf = (col) => { const { cols, rows } = table.get(); const c = cols.indexOf(col); return c < 0 ? [] : rows.map((row) => row[c]); };
const looksOf = (col) => { const list = table.get(); return looksFor(valuesOf(col), list.cols[nameColumn(list)] === col); };
const choices = () => [...table.get().cols.filter(Boolean).map((name) => [name, name]), ['#same', '직접 쓰기'], ['#no', '번호 (1, 2, 3…)'], ['#today', '오늘 날짜'], ['#none', '비워 두기']];
function showPlaces() {
  $('places').replaceChildren(...places.map((place, i) => {
    const name = nameOf(place);
    const options = [...(place.col ? [] : [['', '무엇을 넣을지 고르세요']]), ...choices()];
    const pick = make('select', { ariaLabel: `${name} 자리에 넣을 것` }, ...options.map(([value, textContent]) => make('option', { value, textContent, selected: value === place.col })));
    pick.addEventListener('change', () => { Object.assign(assign(place, pick.value), { byHand: true, isLeft: false, more: '' }); showPlaces(); refresh(); });
    const controls = [pick, ...shapeOf(place, name), ...(place.col === '#same' ? sameOf(place, name) : []), ...(place.more ? [make('button', { type: 'button', textContent: `${place.more} 빼기`, ariaLabel: `${name} 뒤에 붙인 ${place.more} 빼기`, onclick: () => { place.more = ''; showPlaces(); refresh(); } })] : [])];
    const out = make('button', { type: 'button', textContent: '빼기', ariaLabel: `${name} 자리 빼기`, onclick: () => { places.splice(i, 1); stem = null; showPlaces(); refresh(); } });
    const li = make('li', {}, make('b', { textContent: name }), ...(form.kind ? [] : [out]), make('div', { className: 'mg-with' }, ...controls));
    li.classList.toggle('is-open', !place.col);
    li.classList.toggle('is-short', Boolean(form.kind));
    return li;
  }));
  showState();
}
/** 적는 모양 고르기: 명단의 실제 값으로 보여 줌 */
function shapeOf(place, name) {
  const looks = looksOf(place.col);
  if (looks.length < 2) return [];
  const sample = valuesOf(place.col).find((text) => looks.some((one) => LOOKS[one].to(text) !== text)) ?? '';
  const el = make('select', { ariaLabel: `${name} 적는 모양` }, ...looks.map((one) => make('option', { value: one, textContent: LOOKS[one].to(sample), selected: one === place.look })));
  el.addEventListener('change', () => { Object.assign(place, { look: el.value, byLook: true }); later(); });
  return [el];
}
/** 모두 같은 글: 골라 쓰는 글이 있으면 그것부터 */
function sameOf(place, name) {
  const area = overwrite(make('textarea', { rows: Math.min(6, Math.ceil(place.same.length / 17) || 1), value: place.same, ariaLabel: `${name} 자리에 모두 넣을 글`, oninput() { place.same = this.value; later(); } }), () => area.value === place.first);
  if (!place.texts) return [area];
  const ready = make('select', { ariaLabel: `${name} 글 고르기` }, make('option', { value: '', textContent: '글 고르기' }), ...place.texts.map(([title, value]) => make('option', { value, textContent: title, selected: value === place.same })));
  ready.addEventListener('change', () => { if (!ready.value) return; Object.assign(place, { same: ready.value, first: ready.value }); showPlaces(); later(); });
  return [ready, area];
}
/** 명단에 있는데 문서에 안 들어가는 열 */
const unusedCols = () => table.get().cols.filter((col, c) => col && valuesOf(col).some(Boolean) && table.get().cols.indexOf(col) === c && !places.some((place) => [place.col, place.more].includes(col)));
function showState() {
  const many = people();
  const open = places.filter(({ col }) => !col).length;
  const unused = many ? unusedCols() : [];
  const blanks = blankCells();
  $('listCount').textContent = table.isExample() ? `예시 ${many}명` : `${many}명`;
  $('pickPlace').hidden = Boolean(form?.kind);
  $('placeSay').textContent = !many ? '명단을 먼저 넣으면 들어갈 자리를 찾아 드려요.'
    : table.isExample() ? '지금은 예시예요. 명단과 글을 눌러서 내 것으로 바꾸세요. 한 칸을 고치면 나머지 예시는 비워져요.'
      : !places.length ? '문서에서 명단과 맞는 자리를 못 찾았어요. 아래 단추를 누른 뒤 종이에서 이름이 들어갈 곳을 눌러 주세요.'
        : open ? `${open}곳에 무엇을 넣을지 골라 주세요.`
          : `${blanks.length ? `명단의 빈 칸: ${shortList(blanks)}. ` : ''}종이에서 한 사람씩 넘겨 보세요.`;
  $('unused').hidden = table.isExample() || !places.length || !unused.length;
  $('unusedSay').textContent = `명단의 ${unused.join(', ')} 열은 문서에 안 들어가요.`;
  $('useMore').hidden = !places.some(({ col, more }) => col && !col.startsWith('#') && !more);
}
/** 문서에 들어가는데 비어 있는 칸들. 아무도 안 적은 열은 일부러 비운 것으로 봄 */
function blankCells() {
  const used = [...new Set(places.map(({ col }) => col))].filter((col) => col && !col.startsWith('#') && valuesOf(col).some(Boolean));
  return table.get().rows.flatMap((row, i) => used.filter((col) => !valuesOf(col)[i]).map((col) => `${callOf(row, i)} ${col}`));
}
const shortList = (names, most = 3) => `${names.slice(0, most).join(', ')}${names.length > most ? ` 말고도 ${names.length - most}곳` : ''}`;
/** 안 쓴 열을 다른 자리의 뒤에 붙임 (소속 뒤에 직함) */
function useMore() {
  const free = places.flatMap((place, i) => (place.col && !place.col.startsWith('#') && !place.more ? [[String(i), `${nameOf(place)} 뒤에`]] : []));
  const cols = unusedCols();
  askOptions({ name: '더 넣기', button: '넣기', fields: [{ name: 'col', label: '넣을 것', type: 'select', options: cols.map((col) => [col, col]), start: cols[0] }, { name: 'no', label: '넣을 곳', type: 'radio', options: free, start: free[0][0] }] }, ({ col, no }) => { Object.assign(places[no], { more: col, byHand: true }); showPlaces(); refresh(); });
}

/* ---------- 종이에서 바꿀 글자 고르기 ---------- */
/** 빈 곳을 눌렀을 때: 칸에 '주소'처럼 이름이 적혀 있으면 어디를 눌러도 그 바로 뒤 */
function spotIn(hit) {
  const paras = parasOf(form.doc);
  const own = paras.find((para) => JSON.stringify(para.at) === JSON.stringify(hit.at));
  const text = textAt(form.doc, hit.at);
  const mates = own?.cell ? paras.filter(({ cell }) => cell && ['table', 'row', 'col'].every((key) => cell[key] === own.cell[key])) : [];
  const head = mates.find((para) => para.text.trim());
  if (head && bare(head.text).length <= 8 && !/[(:：]/.test(head.text)) return { at: head.at, offset: [...head.text].length, lead: '  ', label: head.text.trim() };
  const before = own?.cell && !text.trim() ? paras.find(({ cell }) => cell?.table === own.cell.table && cell.row === own.cell.row && cell.col + cell.colSpan === own.cell.col) : null; // 왼쪽 칸의 이름
  return { at: hit.at, offset: hit.offset, lead: [...text][hit.offset - 1]?.trim() ? ' ' : '', label: (before?.text ?? text).trim().slice(0, 12) };
}
/** 종이를 누름: 글자면 그 낱말을 바꾸고, 빈 곳이면 거기에 넣음 */
function tap(e, page, li) {
  if ((!isPicking && (form.kind || !people())) || page >= form.doc.pageCount()) return;
  const box = li.getBoundingClientRect();
  const { width, height } = JSON.parse(form.doc.getPageInfo(page));
  const [x, y] = [((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * height];
  const hit = spotAt(form.doc, page, x, y);
  if (!hit) { toast('여기에는 넣을 수 없어요. 글자나 표의 빈칸을 눌러 주세요'); return; }
  if (places.length >= MOST_PLACES) { toast(`자리는 ${MOST_PLACES}곳까지 정할 수 있어요`); return; }
  const list = table.get();
  const same = (start) => ({ name: 'same', label: '새로 적을 글자', type: 'text', start, need: '새로 적을 글자를 적어 주세요', when: ({ col }) => col === '#same' });
  const colField = (text, label) => { const best = bestFor(text, label, list); return { name: 'col', label: '넣을 것', type: 'select', options: [['', '고르세요'], ...choices()], start: best || (text ? '#same' : ''), need: '무엇을 넣을지 골라 주세요' }; };
  const add = (place) => { places.push({ same: '', byHand: true, ...assign(place, place.col) }); stem = null; showPlaces(); drawTemplate(); };
  const near = layoutOf(form.doc, page).some((run) => run.text.trim() && x >= run.x - 6 && x <= run.x + run.w + 6 && y >= run.y - 4 && y <= run.y + run.h + 4);
  const text = textAt(form.doc, hit.at);
  const { from, to } = wordAt(text, hit.offset);
  if (!isPicking && (!near || from === to)) return; // 넘겨 보다 빈 데를 누른 것
  if (!isPicking) pickMode(true);
  if (!near || from === to) {
    const spot = spotIn(hit);
    askOptions({ name: spot.label ? `'${spot.label}' 칸에 넣을까요?` : '이 빈자리에 넣을까요?', button: '넣기', fields: [colField('', spot.label), same('')] }, ({ col, same: text }) => add({ kind: 'spot', ...spot, col, same: text ?? '' }));
    return;
  }
  const word = [...text].slice(from, to).join('');
  if (places.some((one) => one.kind === 'word' && one.text === word)) { toast(`'${word}'${josaAfter(word, '은')} 이미 정한 자리예요. 넣을 자리 목록에서 바꾸세요`); return; }
  const countOf = (value) => parasOf(form.doc).reduce((n, para) => n + para.text.split(value).length - 1, 0);
  const many = countOf(word);
  askOptions({
    name: '이 글자를 바꿀까요?', button: '바꾸기', fields: [
      { name: 'text', label: '바꿀 글자', type: 'text', start: word, need: '바꿀 글자를 적어 주세요', check: (value) => (places.some((one) => one.text === value && one.kind === 'word') ? '이미 정한 글자예요' : countOf(value) ? '' : '문서에 없는 글자예요. 문서에 적힌 그대로 써 주세요') },
      colField(word, text.slice(0, 12)), same(word),
      { name: 'where', label: `문서에 ${many}번 나와요`, type: 'radio', options: [['all', '나오는 곳 모두'], ['here', '누른 곳만']], start: many > 1 && word.length < 3 ? 'here' : 'all', when: ({ text: value }) => many > 1 && value === word },
    ],
  }, ({ text: value, col, where, same: fresh = '' }) => add(where === 'here' && value === word && many > 1 ? { kind: 'here', at: hit.at, offset: from, text: word, col, same: fresh } : { kind: 'word', text: value, col, same: fresh }));
}
function pickMode(on) {
  isPicking = on;
  $('picking').hidden = !on;
  $('over').hidden = true;
  document.querySelector('.mg-view').classList.toggle('is-picking', on);
  if (on) { drawTemplate(); document.querySelector('.mg-view').scrollIntoView({ block: 'start' }); } else refresh();
}

/* ---------- 미리 보기 ---------- */
const today = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
/** 한 사람의 한 자리에 적을 글. 사람이 없으면 null */
function textFor(place, row, no, cols) {
  if (!row) return null;
  const fixed = { '': '', '#none': '', '#no': String(no + 1), '#today': today(), '#same': place.same }[place.col];
  if (fixed !== undefined) return fixed;
  return [LOOKS[place.look].to(row[cols.indexOf(place.col)] ?? ''), place.more ? row[cols.indexOf(place.more)] ?? '' : ''].filter(Boolean).join(' ');
}
const perSheet = () => ($('sets').checked ? form.sets : 1); // 이름표처럼 같은 자리가 되풀이되면 여러 명
async function makeStemNow() {
  if (stem) return;
  const doc = await openHwp(form.bytes);
  try { stem = await makeStem(doc, places); } finally { doc.free(); }
  const sets = setsIn(stem.xmls);
  if (form.sets !== sets) $('sets').checked = sets > 1;
  form.sets = sets;
  $('setsRow').hidden = sets < 2;
  const grid = FORMS[form.kind]?.grid;
  $('setsSay').textContent = `한 장에 ${sets}명씩 넣기${grid ? ` (한 칸 ${grid.size ?? `${grid.width}×${grid.height}`}mm)` : ''}. 끄면 한 장이 모두 같은 사람이에요`;
}
/** 벌(n)과 되풀이(k)로 몇째 사람인지 찾아 글을 돌려줌 */
function sayFrom(first) {
  const { cols, rows } = table.get();
  const per = perSheet();
  return (n) => (k, seen) => { const no = first + n * per + (per > 1 ? seen : 0); return textFor(places[k], rows[no], no, cols); };
}
const sheetCount = () => Math.max(1, Math.ceil(people() / perSheet()));
let waiting;
function later() { clearTimeout(waiting); waiting = setTimeout(refresh, 350); }
async function refresh() {
  clearTimeout(waiting);
  if ($('places').contains(document.activeElement)) showState(); else showPlaces(); // 고르는 중인 칸은 안 건드림
  if (!form || isPicking) return;
  const mine = (turn += 1);
  try {
    await makeStemNow();
    at = Math.min(at, sheetCount() - 1);
    const doc = people() ? await fillDoc(stem, 1, sayFrom(at * perSheet())) : await openHwp(form.bytes);
    if (mine !== turn) { doc.free(); return; }
    shown?.free();
    shown = doc;
    showWho();
    drawSheets(shown);
  } catch (e) { toast(reason(e), false, 7000); }
}
/** 사람을 부르는 말 */
function callOf(row, i) { const c = nameColumn(table.get()); return row[c] || `${i + 1}번째`; }
function showWho() {
  const { rows } = table.get();
  const per = perSheet();
  $('who').textContent = !rows.length ? '원래 문서' : per > 1 ? `${at + 1}장째 / ${sheetCount()}장` : `${callOf(rows[at], at)} (${at + 1}/${rows.length})`;
  $('prev').disabled = at === 0;
  $('next').disabled = at >= sheetCount() - 1;
  const grown = shown.pageCount() - form.doc.pageCount();
  $('over').hidden = !rows.length || grown <= 0;
  $('over').textContent = `글이 길어 ${form.doc.pageCount()}쪽이 ${shown.pageCount()}쪽으로 늘었어요. 글을 줄이면 원래대로 들어가요.`;
}
const MOST_SHOWN = 20;
function drawSheets(doc, after = () => {}) {
  $('sheets').replaceChildren(...Array.from({ length: Math.min(MOST_SHOWN, doc.pageCount()) }, (_, page) => {
    const { width, height } = JSON.parse(doc.getPageInfo(page));
    const canvas = make('canvas', { role: 'img', ariaLabel: `${page + 1}쪽` });
    canvas.style.aspectRatio = `${width}/${height}`;
    const li = make('li', {}, canvas);
    li.style.setProperty('--ratio', width / height);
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
      const el = make('i', { className: `mg-mark${isSpot ? ' is-spot' : ''}` }, make('span', { textContent: place.col === '#same' && place.same ? place.same : choices().find(([value]) => value === place.col)?.[1] ?? '?' }));
      Object.assign(el.style, { left: `${(box.x / width) * 100}%`, top: `${(box.y / height) * 100}%`, width: `${(box.w / width) * 100}%`, height: `${(box.h / height) * 100}%` });
      li.append(el);
    };
    const runs = layoutOf(form.doc, page);
    for (const place of places) {
      if (place.kind === 'word') for (const boxes of findWord(runs, place.text)) mark(boxes[0], place);
      if (!place.at) continue;
      const caret = caretAt(form.doc, place.at, place.offset);
      if (caret.pageIndex === page) mark({ ...caret, w: 14, h: caret.height }, place, true);
    }
  });
}

/* ---------- 저장 ---------- */
/** 저장해도 되면 run(). 못 하면 까닭을 알리고, 이름이 안 들어가면 한 번 물어봄 */
function whenReady(run) {
  const stop = (text, el) => { toast(text); el.scrollIntoView({ block: 'center' }); };
  if (isPicking) pickMode(false);
  if (!people()) { stop('명단을 먼저 넣어 주세요', $('listName')); return; }
  if (!places.length) { stop('이름이 들어갈 자리를 먼저 정해 주세요', $('placeName')); return; }
  const open = places.findIndex(({ col }) => !col);
  if (open >= 0) { stop(`'${nameOf(places[open])}' 자리에 무엇을 넣을지 골라 주세요`, $('places').children[open]); return; }
  const name = table.get().cols[nameColumn(table.get())];
  const isUsed = places.some(({ col, more }) => [col, more].includes(name));
  const nameless = isUsed ? table.get().rows.flatMap((row, i) => (row[nameColumn(table.get())] ? [] : [`${i + 1}번째`])) : [];
  if (nameless.length) { askOptions({ name: `${name}${josaAfter(name, '이')} 빈 사람이 ${nameless.length}명 있어요`, button: '그대로 저장', hint: `명단의 ${shortList(nameless)} 줄이에요.` }, run); return; }
  if (!name || isUsed) { run(); return; }
  askOptions({ name: `명단의 ${name}${josaAfter(name, '이')} 문서에 안 들어가요`, button: '그대로 저장', hint: '취소하고 종이에서 바꿀 글자 고르기를 누르면 이름이 들어갈 곳을 정할 수 있어요.' }, run);
}
const breath = () => new Promise((ok) => { setTimeout(ok); });
async function fileOf(doc, kind, tell) {
  if (kind === 'pdf') return toPdf(doc, tell);
  return new Blob([kind === 'hwpx' ? doc.exportHwpx() : doc.exportHwp()], { type: TYPES[kind] });
}
/** 원래보다 쪽이 늘어난 사람들을 알리는 말 */
function grownIn(doc, many) {
  const pages = pagesIn(doc);
  const per = perSheet();
  const own = pages.length / many;
  const { rows } = table.get();
  const long = Array.from({ length: many }, (_, n) => n).filter((n) => pages.slice(n * own, (n + 1) * own).reduce((a, b) => a + b, 0) > form.doc.pageCount()).map((n) => (per > 1 ? `${n + 1}장째` : callOf(rows[n], n)));
  return long.length ? `글이 길어 쪽이 늘어난 것: ${shortList(long, 5)}` : undefined;
}
async function whole(kind) {
  const many = sheetCount();
  const made = await busy('문서를 만드는 중', async () => {
    await makeStemNow();
    await breath();
    const doc = await fillDoc(stem, many, sayFrom(0));
    await breath();
    try {
      if (kind === 'print') { printDoc(doc); return null; }
      return { blob: await fileOf(doc, kind, (r) => progress(r, 'PDF를 만드는 중')), note: grownIn(doc, many) };
    } finally { doc.free(); }
  });
  if (made) showResult([{ name: `${form.name}_${people()}명.${kind}`, ...made, words: { title: `${people()}명의 문서를 만들었어요` } }], { save: true });
}
const hasTouch = matchMedia('(pointer:coarse)').matches;
async function each(kind) {
  const { cols, rows } = table.get();
  const names = fileNames(rows.map((row, i) => safeName(`${form.name}_${callOf(row, i)}`)));
  let isStopped = false;
  const pieces = await busy('한 명씩 만드는 중', async () => {
    await makeStemNow();
    const out = [];
    for (const [i, name] of names.entries()) {
      if (isStopped) return null;
      progress(i / names.length, `${callOf(rows[i], i)} (${i + 1}/${names.length})`);
      await breath();
      const doc = await fillDoc(stem, 1, () => (k, seen) => textFor(places[k], seen && perSheet() > 1 ? null : rows[i], i, cols));
      try { out.push({ name: `${name}.${kind}`, blob: await fileOf(doc, kind, () => {}) }); } finally { doc.free(); }
    }
    return out;
  }, { stop: () => { isStopped = true; } });
  if (!pieces) return;
  const words = { title: `파일 ${pieces.length}개를 만들었어요` };
  if (pieces.length < 2) { showResult([{ ...pieces[0], words }], { save: true }); return; }
  const bytes = await Promise.all(pieces.map(async ({ name, blob }) => [name, new Uint8Array(await blob.arrayBuffer())]));
  showResult([{ name: `${form.name}_한_명씩.zip`, blob: new Blob([await zip(Object.fromEntries(bytes))], { type: 'application/zip' }), pieces, words }], { save: !hasTouch }); // 휴대폰에서는 풀지 않고 바로 보낼 수 있게 물어봄
}
const WAYS = [['each-pdf', '한 명씩 따로, PDF'], ['each-hwp', '한 명씩 따로, 한글 파일(HWP)'], ['hwpx', '한 파일로, 한글 새 형식(HWPX)'], ['print', '저장하지 않고 바로 인쇄']];
function chooseWay() {
  askOptions({ name: '한 명씩 저장하거나 인쇄하기', button: '하기', hint: '한 명씩 만든 파일은 이름을 붙여 압축 파일 하나로 묶어요.', fields: [{ name: 'way', label: '방법', type: 'radio', options: WAYS, start: 'each-pdf' }] }, ({ way }) => (way.startsWith('each-') ? each(way.slice(5)) : whole(way)));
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
$('cuts').addEventListener('change', () => useForm(form.kind, $('cuts').checked));
$('sets').addEventListener('change', () => { at = 0; refresh(); });
const turnTo = (n) => { at += n; $('sheets').scrollTop = 0; refresh(); };
$('prev').addEventListener('click', () => turnTo(-1));
$('next').addEventListener('click', () => turnTo(1));
$('useMore').addEventListener('click', useMore);
$('other').addEventListener('click', () => goHome(true));
$('back').addEventListener('click', () => goHome(false));
$('ways').addEventListener('click', () => whenReady(chooseWay));
$('savePdf').addEventListener('click', () => whenReady(() => whole('pdf')));
$('save').addEventListener('click', () => whenReady(() => whole('hwp')));
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => {
  const [file] = e.dataTransfer?.files ?? [];
  if (!file) return;
  e.preventDefault();
  if (SHEETS.test(file.name)) openList(file); else openForm(file);
});
root.classList.add('is-ready');
