// 화면 묶기: 대화 파일 열기 → 넣을 말 고르기 → PDF·엑셀·글자 파일로 저장
import { zipLib } from '../../pdf/js/libs.js';
import { xlsx } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { SIZES, found, layout } from './layout.js';
import { firstLook, makePdf, measurer } from './paper.js';
import { decode, guessMe, join, people, readChat } from './parse.js';
import { TOPICS, clock, dayText, isoDay, masker, rangeOf, select, wordsOf } from './pick.js';
import { SAMPLE, SAMPLE_NAME } from './sample.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const count = (n) => n.toLocaleString('ko-KR');
const ME = '회원님'; // 안드로이드 파일에는 내 이름이 이렇게 적힘
const PIECE = 60; // 한 번에 화면에 올리는 말
const MOST = 20000; // PDF 한 개에 넣는 말 (천 쪽 안팎). 엑셀·글자 파일은 제한 없음

let job = 'table';
let chat = null; // { title, saved, messages, names, files, hash }
let range = null; // 넣을 기간 { first, last } (말의 번호)
let picked = { list: [], hits: new Set() };
let shown = 0; // 화면에 올린 말
const marked = new Set();
const dropped = new Set();
let undo = () => {};

/* ---------- 열기 ---------- */
async function textsOf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return [decode(bytes)]; // zip 은 'PK' 로 시작
  const { unzipSync } = await zipLib();
  const inside = Object.entries(unzipSync(bytes, { filter: (f) => /\.(txt|csv)$/i.test(f.name) && !f.name.startsWith('__MACOSX') }));
  if (!inside.length) throw new Error('압축 파일 안에 대화 파일(txt)이 없어요');
  return inside.map(([, data]) => decode(data));
}

async function hashOf(files) {
  if (!crypto.subtle || files.length !== 1) return '';
  const sum = await crypto.subtle.digest('SHA-256', await files[0].arrayBuffer());
  return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function take(files, sample = false) {
  if (!files.length) return;
  const opened = await busy('대화를 읽는 중', async () => {
    const texts = (await Promise.all(files.map(textsOf))).flat();
    return { ...join(texts.map(readChat)), files: files.map((f) => f.name), hash: await hashOf(files) };
  });
  if (!opened) return;
  chat = { ...opened, names: people(opened.messages), sample };
  setRange({ first: 0, last: chat.messages.length - 1 });
  marked.clear();
  dropped.clear();
  $('words').value = '';
  for (const b of root.querySelectorAll('[data-topic]')) b.setAttribute('aria-pressed', 'false');
  for (const id of ['hideName', 'hideNumber', 'noNotice']) $(id).checked = false;
  const me = guessMe(chat.names, chat.title);
  $('me').replaceChildren(make('option', { value: '', textContent: '안 정함' }), ...chat.names.map((n) => make('option', { value: n, textContent: n, selected: n === me })));
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  refresh();
  $('work').scrollIntoView({ block: 'start' });
  if (job === 'find' && matchMedia('(pointer:fine)').matches) $('words').focus();
}

/* ---------- 고르기 ---------- */
const topics = () => [...root.querySelectorAll('[data-topic][aria-pressed=true]')].map((b) => b.dataset.topic);
const wants = () => ({ ...range, words: wordsOf($('words').value), topics: topics(), near: $('near').checked, dropped, notices: !$('noNotice').checked });
const mask = () => masker(chat.names, $('me').value, { hideName: $('hideName').checked, hideNumber: $('hideNumber').checked });
/** 찾은 낱말과 '돈 이야기' 같은 묶음에서 색칠할 것 */
const lit = (want) => [...want.words, ...want.topics.map((t) => TOPICS[t][1]).filter(Boolean)];
const isWhole = () => range.first === 0 && range.last === chat.messages.length - 1;

function refresh() {
  const want = wants();
  picked = select(chat.messages, want);
  const looking = want.words.length > 0 || want.topics.length > 0;
  const { messages } = chat;
  $('room').textContent = `${chat.sample ? '예시: ' : ''}${$('hideName').checked ? '카톡 대화' : chat.title || '카톡 대화'}`;
  $('roomInfo').textContent = `${count(messages.length)}개, ${isoDay(messages[0].at)} ~ ${isoDay(messages.at(-1).at)}`;
  $('allDays').hidden = isWhole();
  $('nearRow').hidden = !looking;
  $('restore').hidden = !dropped.size;
  $('restore').textContent = `뺀 말 ${count(dropped.size)}개 되살리기`;
  $('count').textContent = picked.list.length === messages.length ? `전체 ${count(messages.length)}개` : `${count(messages.length)}개 중 ${count(picked.list.length)}개`;
  $('save').disabled = !picked.list.length;
  $('tip').textContent = !picked.list.length ? (looking ? '그런 말이 없어요. 다른 낱말로 찾거나 기간을 넓혀 보세요.' : '그 기간에는 대화가 없어요.')
    : looking ? `찾은 말 ${count(picked.hits.size)}개${want.near ? '와 앞뒤 대화' : ''}만 저장돼요. 말풍선을 누르면 형광펜을 칠하거나 뺄 수 있어요.` : '말풍선을 누르면 형광펜을 칠하거나 뺄 수 있어요.';
  shown = 0;
  $('list').replaceChildren();
  showMore();
}

function showMore(n = PIECE) {
  const look = mask();
  const words = lit(wants());
  const part = picked.list.slice(shown, shown + n);
  const rows = part.flatMap((i, k) => rowOf(i, picked.list[shown + k - 1], look, words));
  $('list').append(...rows);
  shown += part.length;
  const left = picked.list.length - shown;
  $('more').hidden = !left;
  $('more').textContent = `${count(Math.min(left, PIECE * 2))}개 더 보기 (${count(left)}개 남음)`;
}

function rowOf(i, before, look, words) {
  const m = chat.messages[i];
  const prev = chat.messages[before];
  const out = [];
  const gap = before === undefined ? 0 : i - before - 1;
  if (gap) out.push(make('p', { className: 'kc-note', textContent: `이 사이 ${count(gap)}개는 안 들어가요` }));
  const newDay = !prev || isoDay(prev.at) !== isoDay(m.at);
  if (newDay) out.push(make('p', { className: 'kc-day', textContent: dayText(m.at) }));
  if (m.kind === 'notice') { out.push(make('p', { className: 'kc-note', textContent: look.text(m.text) })); return out; }
  const mine = m.who === $('me').value;
  if (!mine && (newDay || gap || prev.who !== m.who || prev.at !== m.at)) out.push(make('p', { className: 'kc-who', textContent: look.name(m.who) }));
  const say = make('button', { type: 'button', className: `kc-say${m.kind === 'text' ? '' : ' is-soft'}${marked.has(i) ? ' is-marked' : ''}`, onclick: () => openRow(i, row) }, ...withHits(look.text(m.text), words));
  const row = make('div', { className: `kc-row${mine ? ' is-mine' : ''}` }, say, make('time', { textContent: clock(m.at) }));
  out.push(row);
  return out;
}

/** 찾은 낱말에 색 칠하기 */
function withHits(text, words) {
  const out = [];
  let at = 0;
  for (const [a, b] of found(text, words).sort((x, y) => x[0] - y[0])) {
    if (a < at) continue;
    out.push(text.slice(at, a), make('mark', { textContent: text.slice(a, b) }));
    at = b;
  }
  return [...out, text.slice(at)];
}

/** 말풍선을 누르면 그 아래에 할 일 단추 */
function openRow(i, row) {
  const open = $('list').querySelector('.kc-do');
  const again = open?.previousElementSibling === row;
  open?.remove();
  if (again) return;
  const say = row.querySelector('.kc-say');
  const act = (textContent, onclick) => make('button', { type: 'button', textContent, onclick });
  row.after(make('div', { className: `kc-do${row.classList.contains('is-mine') ? ' is-mine' : ''}` },
    act(marked.has(i) ? '형광펜 지우기' : '형광펜 칠하기', (e) => {
      if (!marked.delete(i)) marked.add(i);
      say.classList.toggle('is-marked', marked.has(i));
      e.target.parentElement.remove();
    }),
    act('이 말 빼기', () => change('한 개를 뺐어요', () => dropped.add(i))),
    act('여기부터', () => change('여기부터 넣어요', () => setRange({ ...range, first: i }))),
    act('여기까지', () => change('여기까지 넣어요', () => setRange({ ...range, last: i })))));
}

/** 기간을 말의 번호로 정함. 날짜 칸도 맞춤 */
function setRange(next) {
  range = next;
  if (next.last < next.first) return;
  $('from').value = isoDay(chat.messages[next.first].at);
  $('to').value = isoDay(chat.messages[next.last].at);
}

/** 되돌릴 수 있게 바꿈. 보던 자리는 그대로 */
function change(message, run) {
  const old = { range, dropped: [...dropped] };
  undo = () => { setRange(old.range); dropped.clear(); old.dropped.forEach((i) => dropped.add(i)); keepPlace(refresh); };
  run();
  keepPlace(refresh);
  toast(message, true);
}

function keepPlace(run) {
  const [had, top] = [shown, scrollY];
  run();
  if (had > shown) showMore(had - shown);
  scrollTo({ top, behavior: 'instant' });
}

/* ---------- 저장 ---------- */
const today = () => new Date().toLocaleDateString('sv-SE');

function headLines(style, myName) {
  const want = wants();
  const { messages } = chat;
  const list = picked.list;
  const looked = [...want.topics.map((t) => TOPICS[t][0]), ...want.words];
  const days = `${dayText(messages[list[0]].at)} ~ ${dayText(messages[list.at(-1)].at)}`;
  if (style !== 'table' && !looked.length) return [days]; // 간직하려는 문서에는 날짜만
  const lines = [`${days}, 전체 대화 ${count(messages.length)}개 중 ${count(list.length)}개`];
  if (looked.length) lines.push(`찾은 말: ${looked.join(', ')}${want.near ? ' (앞뒤 대화 포함)' : ''}`);
  const cuts = [dropped.size && `직접 뺀 대화 ${count(dropped.size)}개`, $('noNotice').checked && '들어옴·나감 알림은 뺌', $('hideName').checked && '이름을 가림', $('hideNumber').checked && '전화·계좌번호를 가림', myName && `카카오톡이 '${ME}'이라고 적은 사람은 ${myName}`].filter(Boolean);
  if (cuts.length) lines.push(cuts.join(', '));
  if (style === 'table') {
    const files = $('hideName').checked ? '카카오톡에서 내보낸 대화' : chat.files.join(', ');
    lines.push(`원본 파일: ${files}${chat.saved ? ` (카카오톡에서 저장한 날짜 ${chat.saved})` : ''}`);
    if (chat.hash) lines.push(`원본 파일 확인 번호(SHA-256): ${chat.hash}`);
  }
  lines.push(`정리한 날짜: ${dayText(Date.parse(today()))}`);
  return lines;
}

/** 저장할 말들: 가릴 것은 가리고 */
function itemsOf(myName) {
  const look = mask();
  const me = $('me').value;
  return picked.list.map((index) => {
    const m = chat.messages[index];
    return { index, at: m.at, kind: m.kind, who: m.who && (myName && m.who === ME ? myName : look.name(m.who)), text: look.text(m.text), marked: marked.has(index), mine: !!me && m.who === me };
  });
}

const baseName = () => safeName(`카톡대화${chat.title && !$('hideName').checked ? `_${chat.title}` : ''}_${today()}`);

async function savePdf({ kind, size, title, myName }) {
  let stop = false;
  if (picked.list.length > MOST) { toast(`PDF로 만들기에는 너무 많아요 (${count(picked.list.length)}개). 기간이나 찾는 말로 ${count(MOST)}개 아래로 줄이거나, 엑셀로 저장해 주세요`, false, 9000); return; }
  const file = await busy('쪽을 나누는 중', async () => {
    await new Promise((ok) => { setTimeout(ok, 50); }); // 창이 먼저 보이게
    const words = lit(wants());
    const pages = layout(itemsOf(myName), { head: { title, lines: headLines(kind, myName) }, style: kind, size: SIZES[size], words, measure: measurer() });
    const blob = await makePdf(pages, title, (i) => { progress(i / pages.length, `PDF 만드는 중 (${count(i + 1)}/${count(pages.length)}쪽)`); return !stop; });
    return blob && { name: `${baseName()}.pdf`, blob, look: await firstLook(pages), note: `${count(pages.length)}쪽` };
  }, { stop: () => { stop = true; } });
  if (file) showResult([file]);
}

async function saveExcel({ myName }) {
  const file = await busy('엑셀로 바꾸는 중', async () => {
    const rows = itemsOf(myName).map((m) => [String(m.index + 1), isoDay(m.at), clock(m.at), m.who ?? '알림', m.text, m.marked ? '형광펜' : '']);
    const blob = new Blob([await xlsx([{ name: '대화', plain: true, rows: [['번호', '날짜', '시각', '이름', '내용', '표시'], ...rows] }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    return { name: `${baseName()}.xlsx`, blob, note: `${count(rows.length)}줄` };
  });
  if (file) showResult([file]);
}

function saveText({ title, myName }) {
  let day = '';
  const lines = itemsOf(myName).flatMap((m) => {
    const line = `[${clock(m.at)}] ${m.who ? `${m.who}: ` : ''}${m.text}`;
    if (day === isoDay(m.at)) return [line];
    day = isoDay(m.at);
    return ['', dayText(m.at), line];
  });
  const text = [title, ...headLines('bubble', myName), ...lines].join('\r\n');
  showResult([{ name: `${baseName()}.txt`, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), note: `${count(picked.list.length)}개` }]);
}

function openSave() {
  const isPdf = (v) => v.kind === 'table' || v.kind === 'bubble';
  askOptions({
    name: '어떻게 저장할까요?',
    button: '만들기',
    fields: [
      { name: 'kind', type: 'radio', label: '모양', start: job === 'bubble' ? 'bubble' : 'table', options: [['table', 'PDF, 날짜·이름·내용을 표로'], ['bubble', 'PDF, 대화방처럼 말풍선으로'], ['excel', '엑셀 파일'], ['text', '글자 파일(txt)']] },
      { name: 'size', type: 'radio', label: '글자 크기', start: 'normal', options: [['normal', '보통'], ['big', '크게']], when: isPdf },
      { name: 'title', type: 'text', label: '맨 위에 적을 제목', start: $('hideName').checked || !chat.title ? '카카오톡 대화' : `카카오톡 대화: ${chat.title}`, need: '제목을 적어 주세요', when: (v) => v.kind !== 'excel' },
      ...(chat.names.includes(ME) && !$('hideName').checked ? [{ name: 'myName', type: 'text', label: `내 이름 (안 적으면 '${ME}'으로 나와요)`, start: '' }] : []),
    ],
  }, (v) => (isPdf(v) ? savePdf(v) : v.kind === 'excel' ? saveExcel(v) : saveText(v)));
}

/* ---------- 묶기 ---------- */
function showHow(device) {
  for (const b of root.querySelectorAll('[data-how]')) b.setAttribute('aria-pressed', b.dataset.how === device);
  for (const ol of root.querySelectorAll('[data-steps]')) ol.hidden = ol.dataset.steps !== device;
}
const device = () => (/iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'pc');

/** 날짜 칸을 고침. 치는 도중에도 불리므로 칸의 값은 건드리지 않음 (12/29 방문자: 치던 날짜가 멋대로 바뀜) */
function setDays() {
  range = rangeOf(chat.messages, $('from').value, $('to').value) ?? { first: 0, last: -1 };
  refresh();
}

setupUi({ undo: () => undo() });
showHow(device());
for (const b of root.querySelectorAll('[data-start]')) b.addEventListener('click', () => { job = b.dataset.start; $('file').click(); });
$('file').addEventListener('change', async (e) => { const files = [...e.target.files]; await take(files); e.target.value = ''; });
$('trySample').addEventListener('click', () => take([new File([SAMPLE], SAMPLE_NAME)], true));
$('openHow').addEventListener('click', () => $('how').showModal());
$('howClose').addEventListener('click', () => $('how').close());
$('howPick').addEventListener('click', () => { $('how').close(); $('file').click(); });
for (const b of root.querySelectorAll('[data-how]')) b.addEventListener('click', () => showHow(b.dataset.how));
for (const b of root.querySelectorAll('[data-topic]')) b.addEventListener('click', () => { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); refresh(); });
let typing;
$('words').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(refresh, 250); });
$('words').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('words').blur(); } });
for (const id of ['near', 'hideName', 'hideNumber', 'noNotice', 'me']) $(id).addEventListener('change', refresh);
for (const id of ['from', 'to']) $(id).addEventListener('change', setDays);
$('allDays').addEventListener('click', () => { setRange({ first: 0, last: chat.messages.length - 1 }); refresh(); });
$('restore').addEventListener('click', () => { dropped.clear(); keepPlace(refresh); });
$('more').addEventListener('click', () => showMore(PIECE * 2));
$('other').addEventListener('click', () => $('file').click());
$('save').addEventListener('click', openSave);
root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('is-over'); });
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); take([...e.dataTransfer.files]); });
root.classList.add('is-ready');
