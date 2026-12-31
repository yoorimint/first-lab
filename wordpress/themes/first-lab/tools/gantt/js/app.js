// 화면 묶기: 시작 → 일정표 고치기(한 줄 적기·막대 끌기·글로 고치기) → 저장
import { drawPage, firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { isDate, dayText, textOf } from '../../excel/js/cells.js';
import { openFile as openBook } from '../../excel/js/libs.js';
import { decode } from '../../pdf/js/decode.js';
import { zipLib } from '../../pdf/js/libs.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, askPassword, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { unitFor } from './columns.js';
import { countDays, endAfter, fromIso, iso, mondayOf, openDay, spanText, todayNo } from './dates.js';
import { toHwp } from './hwp.js';
import { drawTable, toShapes } from './layout.js';
import { HUE_NAMES } from './look.js';
import { blankPlan, COLORS, fromOutline, fromPaste, fromText, isBehind, laterThan, LOOKS, MOST, newId, pushLater, recount, settle, shiftAll, spanOf, toJobs, toText, UNITS } from './plan.js';
import { MAIN_SHEET, MEMO, withMemo } from './memo.js';
import { paintedCells, withMarks } from './paint.js';
import { isBackward, readGrid, wrongDay } from './read.js';
import { SAMPLES } from './samples.js';
import { dropped, makeView } from './view.js';
import { toIcs, toXlsx } from './write.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });
const isTouch = matchMedia('(pointer:coarse)').matches;
const store = shelf('fl-gantt', 'plans');
const today = todayNo();

let plan = null; // plan.js 의 일정표 + { id }
let chosen = null; // 고른 줄 id
let [past, next] = [[], []]; // 되돌리기: [{ text: 그때의 일정표, chosen }]
let isStyling = false;
let isSample = false; // 예시를 열어만 봄 (고치기 전에는 '이어서 하기'에 안 남김)
const at = (id = chosen) => plan.jobs.findIndex((job) => job.id === id);
const here = () => plan.jobs[at()];

/* ---------- 그리기 ---------- */
const view = makeView({ board: $('board'), on: {
  choose(id) { chosen = id; draw(); },
  open(id) { chosen = id; draw(); edit(); },
  set(id, span) {
    chosen = id;
    const job = here();
    const isFree = job.after && span.start !== job.start;
    change(() => { Object.assign(job, span); if (isFree) delete job.after; });
    if (isFree) toast('앞 일정에 이어 붙인 것을 풀고 옮겼어요', true);
  },
} });
function draw() {
  view.draw(plan, { chosen, today });
  $('undo').disabled = !past.length;
  $('redo').disabled = !next.length;
  if (document.activeElement !== $('title')) $('title').value = plan.title;
  $('unit').value = plan.unit;
  $('sampleBar').hidden = !isSample;
  const isMonths = ['month', 'quarter'].includes(view.unit);
  $('line').placeholder = isMonths ? '예: 시장조사 1월~2월 김민수' : '예: 시장조사 2주 김민수';
  $('tools').hidden = isStyling;
  $('looks').hidden = !isStyling;
  root.classList.toggle('is-styling', isStyling);
  if (isStyling) drawLooks(); else drawTools();
}
function drawTools() {
  const job = here();
  const i = at();
  $('tools').replaceChildren(
    button('고치기', edit, { disabled: !job, className: 'mm-key' }),
    button('위로', () => nudge(-1), { disabled: i <= 0 }),
    button('아래로', () => nudge(1), { disabled: !job || i === plan.jobs.length - 1 }),
    button('단계 넣기', addHead),
    button('지우기', remove, { disabled: !job }),
  );
  $('tip').textContent = !plan.jobs.length ? "'시장조사 2주', '홍보 3월~5월', '중간보고 3/5'처럼 적고 더하기를 누르세요"
    : isTouch ? '줄을 누른 뒤 막대를 끌면 옮겨지고, 끝의 동그라미를 끌면 길이가 바뀌어요' : '막대를 끌면 옮겨지고, 막대 끝을 끌면 길이가 바뀌어요 · 두 번 누르면 고치기 · 화살표로도 움직여요';
}
function choose(id) { chosen = id; draw(); view.show(id); }

/* ---------- 바꾸기와 되돌리기 ---------- */
const PAST = 200;
const shot = () => { const { id, ...rest } = plan; return JSON.stringify(rest); };
function change(act) {
  const before = { text: shot(), chosen };
  $('toast').hidden = true; // 앞의 일을 알리던 말
  act();
  settle(plan);
  if (shot() !== before.text) { past = [...past, before].slice(-PAST); next = []; isSample = false; keep(); }
  draw();
}
function step(from, to) {
  if (!from.length) return;
  to.push({ text: shot(), chosen });
  const { text, chosen: id } = from.pop();
  plan = { ...JSON.parse(text), id: plan.id };
  chosen = plan.jobs.some((job) => job.id === id) ? id : plan.jobs[0]?.id ?? null;
  $('title').blur();
  draw();
  view.show(chosen);
  keep();
}

/* ---------- 줄 ---------- */
/** 새 줄이 들어갈 자리: 고른 일정 바로 아래, 단계를 골랐으면 그 단계의 맨 끝 */
function spotFor() {
  const i = at();
  if (i < 0) return plan.jobs.length;
  let end = i + 1;
  if (plan.jobs[i].kind === 'head') while (plan.jobs[end]?.kind === 'job') end += 1;
  return end;
}
const isRoom = (n) => { if (plan.jobs.length + n <= MOST) return true; toast(`한 일정표에는 ${MOST}줄까지 넣을 수 있어요`); return false; };
$('quick').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('line').value.trim();
  if (!text) { toast("'시장조사 2주'처럼 적어 주세요"); $('line').focus(); return; }
  const wrong = wrongDay(text);
  if (wrong) { toast(`'${wrong}'은 달력에 없는 날이에요`); $('line').focus(); return; }
  const spot = spotFor();
  const front = plan.jobs.slice(0, spot).findLast(({ kind }) => kind === 'job') ?? null;
  const jobs = fromText(text, { today, isWork: plan.isWork, front, near: spanOf(plan)?.start ?? null });
  if (!isRoom(jobs.length)) return;
  change(() => { plan.jobs.splice(spot, 0, ...jobs); chosen = jobs.at(-1).id; });
  $('line').value = '';
  if (isBackward(text)) toast(`끝나는 날이 더 빨라서 ${spanText(here().start, here().end)}으로 넣었어요`, true);
  view.show(chosen);
  $('line').focus({ preventScroll: true });
});
$('line').addEventListener('paste', (e) => { // 여러 줄이나 엑셀 칸을 붙이면 한꺼번에
  const text = e.clipboardData.getData('text/plain');
  if (!/[\t]|\n\s*\S/.test(text)) return;
  e.preventDefault();
  const { jobs } = fromPaste(text, { today });
  if (!isRoom(jobs.length)) return;
  const spot = spotFor();
  change(() => { plan.jobs.splice(spot, 0, ...jobs); chosen = jobs.at(-1)?.id ?? chosen; });
  view.show(chosen);
  toast(`${jobs.length}줄을 넣었어요`, true);
});
function addHead() {
  const job = here();
  const isUp = job && at() < plan.jobs.length - 1;
  askOptions({ name: '단계 넣기', button: '넣기', hint: '기획·개발·마무리처럼 일정을 묶는 줄이에요. 아래 일정들을 합친 기간이 막대로 나와요.', fields: [
    { name: 'name', label: '단계 이름', type: 'text', start: '', placeholder: '예: 기획', need: '단계 이름을 적어 주세요' },
    ...(job ? [{ name: 'spot', label: '어디에', type: 'radio', start: isUp ? 'up' : 'end', options: [['up', `'${job.name.slice(0, 16)}' 바로 위`], ['end', '맨 아래']] }] : []),
  ] }, ({ name, spot }) => {
    if (!isRoom(1)) return;
    const head = { id: newId(), kind: 'head', name: name.trim() };
    change(() => { plan.jobs.splice(spot === 'up' ? at() : plan.jobs.length, 0, head); chosen = head.id; });
    view.show(chosen);
  });
}
function nudge(by) {
  const i = at();
  if (!plan.jobs[i + by]) return;
  change(() => { const [job] = plan.jobs.splice(i, 1); plan.jobs.splice(i + by, 0, job); });
  view.show(chosen);
}
function remove() {
  const i = at();
  if (i < 0) return;
  const { name } = plan.jobs[i];
  change(() => { plan.jobs.splice(i, 1); chosen = (plan.jobs[i] ?? plan.jobs[i - 1])?.id ?? null; });
  toast(`'${name.slice(0, 20)}'을(를) 지웠어요`, true);
}
const COLOR = (job) => ({ name: 'color', label: '색', type: 'select', start: String(job.color ?? ''), options: [['', '자동'], ...HUE_NAMES.map((name, i) => [String(i), name])] });
function edit() {
  const job = here();
  if (!job) return;
  const dye = (color) => { if (color === '') delete job.color; else job.color = Number(color); };
  if (job.kind === 'head') {
    askOptions({ name: '단계 고치기', button: '이대로 하기', fields: [{ name: 'name', label: '단계 이름', type: 'text', start: job.name, need: '단계 이름을 적어 주세요' }, COLOR(job)] }, ({ name, color }) => change(() => { job.name = name.trim(); dye(color); }));
    return;
  }
  const fronts = plan.jobs.filter((one) => one.kind === 'job' && one !== job && !isBehind(plan.jobs, one.id, job.id));
  const { isWork } = plan;
  const [was, more] = [job.end, laterThan(plan, job, job.end).length];
  const day = (text) => fromIso(text);
  askOptions({ name: '일정 고치기', button: '이대로 하기', fields: [
    { name: 'name', label: '추진 내용', type: 'text', start: job.name, need: '추진 내용을 적어 주세요' },
    ...(fronts.length ? [{ name: 'after', label: '시작', type: 'select', start: job.after ?? '', options: [['', '날짜로 정하기'], ...fronts.map(({ id, name }) => [id, `'${name.slice(0, 18)}'이(가) 끝나면 바로`])] }] : []),
    { name: 'start', label: '시작하는 날', type: 'date', start: iso(job.start), check: (v) => (day(v) === null ? '시작하는 날을 골라 주세요' : ''), when: (v) => !v.after },
    { name: 'end', label: '끝나는 날', type: 'date', start: iso(job.end), check: (v) => (day(v) === null ? '끝나는 날을 골라 주세요' : v < $('askForm').elements.start.value ? '끝나는 날이 시작하는 날보다 빨라요' : ''), when: (v) => !v.after },
    { name: 'days', label: isWork ? '일수 (쉬는 날 빼고)' : '일수', type: 'number', start: Math.max(1, countDays(job.start, job.end, isWork)), min: 1, max: 3000 },
    ...(more ? [{ name: 'later', label: '뒤에 시작하는 일정', type: 'select', start: '', options: [['', '그대로 두기'], ['push', `${more}개도 같이 밀기`]], when: (v) => v.end !== iso(was) && !v.after }] : []),
    { name: 'who', label: '담당', type: 'text', start: job.who ?? '' },
    { name: 'done', label: '진행 (%)', type: 'number', start: job.done ?? 0, min: 0, max: 100 },
    COLOR(job),
  ] }, ({ name, after = '', start, end, days, later, who, done, color }) => {
    const a = after ? openDay(plan.jobs[at(after)].end + 1, isWork) : day(start);
    const b = after ? endAfter(a, days, isWork) : day(end);
    change(() => {
      Object.assign(job, { name: name.trim(), start: a, end: b, who: who.trim(), done });
      if (after) job.after = after; else delete job.after;
      if (later && !after) pushLater(plan, job, was);
      if (done && !plan.shows.done) plan.shows = { ...plan.shows, done: true }; // 진행률을 적었으면 보이게
      dye(color);
    });
  });
  const { start, end, days } = $('askForm').elements; // 날짜와 일수가 서로 맞물리게
  start.addEventListener('input', () => { const a = day(start.value); if (a !== null) end.value = iso(endAfter(a, Number(days.value) || 1, isWork)); });
  end.addEventListener('input', () => { const [a, b] = [day(start.value), day(end.value)]; if (a !== null && b !== null && b >= a) days.value = Math.max(1, countDays(a, b, isWork)); });
  days.addEventListener('input', () => { const a = day(start.value); if (a !== null && Number(days.value) >= 1) end.value = iso(endAfter(a, Number(days.value), isWork)); });
}
function shift() {
  const span = spanOf(plan);
  if (!span) { toast('일정을 먼저 넣어 주세요'); return; }
  askOptions({ name: '날짜 한꺼번에 옮기기', button: '모두 옮기기', hint: `지금은 ${spanText(span.start, span.end)}이에요. 첫 일정의 날을 바꾸면 모든 일정이 같이 옮겨져요.`, fields: [
    { name: 'start', label: '첫 일정을 시작하는 날', type: 'date', start: iso(span.start), check: (v) => (fromIso(v) === null ? '날을 골라 주세요' : '') },
  ] }, ({ start }) => {
    change(() => shiftAll(plan, fromIso(start)));
    view.show(plan.jobs.find(({ kind }) => kind === 'job').id);
    toast(`${spanText(spanOf(plan).start, spanOf(plan).end)}로 옮겼어요`, true);
  });
}
$('board').addEventListener('keydown', (e) => {
  const job = here();
  if (!job || e.isComposing) return;
  const isCtrl = e.ctrlKey || e.metaKey;
  if (/^Arrow(?:Up|Down)$/.test(e.key)) {
    e.preventDefault();
    const by = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey) nudge(by); else if (plan.jobs[at() + by]) choose(plan.jobs[at() + by].id);
  } else if (/^Arrow(?:Left|Right)$/.test(e.key) && job.kind === 'job' && !isCtrl && !e.altKey) {
    e.preventDefault();
    const by = { day: 1, week: e.shiftKey ? 1 : 7, month: 15, quarter: 31 }[view.unit] * (e.key === 'ArrowLeft' ? -1 : 1);
    const span = dropped(job, e.shiftKey ? 'end' : 'both', by, { unit: view.unit, isWork: plan.isWork });
    change(() => { Object.assign(job, span); if (!e.shiftKey) delete job.after; });
    view.show(chosen);
  } else if (e.key === 'Delete') { e.preventDefault(); remove(); } else if (e.key === 'F2') { e.preventDefault(); edit(); }
});
document.addEventListener('keydown', (e) => {
  if (!plan || !(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return;
  const key = e.key.toLowerCase();
  if (key === 's') { e.preventDefault(); saveAs(); return; }
  if (e.target.closest?.('input,textarea')) return; // 글 칸에서는 그 칸의 되돌리기
  if (key === 'z') { e.preventDefault(); if (e.shiftKey) step(next, past); else step(past, next); } else if (key === 'y') { e.preventDefault(); step(next, past); }
});

const COUNTS = [[true, '주말·공휴일 빼고'], ['six', '토요일은 일해요'], [false, '쉬는 날 없이']];
/* ---------- 모양: 누르는 대로 바로 바뀜 ---------- */
function drawLooks() {
  const pick = (words, isOn, more) => button(words, () => change(() => Object.assign(plan, more)), { ariaPressed: String(Boolean(isOn)) });
  const { shows } = plan;
  const show = (words, key) => pick(words, shows[key], { shows: { ...shows, [key]: !shows[key] } });
  $('looks').replaceChildren(
    make('b', { textContent: '막대' }), ...Object.entries(LOOKS).map(([id, name]) => pick(name, plan.look === id, { look: id })),
    make('b', { textContent: '색' }), ...Object.entries(COLORS).map(([id, name]) => pick(name, plan.color === id, { color: id })),
    make('b', { textContent: '보일 것' }), show('담당', 'who'), show('기간', 'span'), show('진행률', 'done'),
    make('b', { textContent: '날 세기' }), ...COUNTS.map(([isWork, name]) => button(name, () => change(() => recount(plan, isWork)), { ariaPressed: String(plan.isWork === isWork) })),
    button('다 골랐어요', () => style(false), { className: 'mm-key' }),
  );
  $('tip').textContent = '누르면 바로 바뀌어요. 담당·기간 칸은 저장한 파일에 나와요';
}
function style(isOn) { isStyling = isOn; draw(); }

/* ---------- 글로 고치기, 붙여넣기 ---------- */
let writing = null;
function openWrite({ title, hint, text, go, run }) {
  writing = run;
  $('writeTitle').textContent = title;
  $('writeHint').textContent = hint;
  $('writeGo').textContent = go;
  $('text').value = text;
  $('write').showModal();
  if (!isTouch || !text) $('text').focus({ preventScroll: true });
  $('text').setSelectionRange(0, 0);
  $('text').scrollTop = 0;
}
const EXAMPLE = "예:\n[기획]\n시장조사 1/4~1/15 김민수\n화면 설계 2주 이서연\n[개발]\n만들기 2월 1주~3월 2주\n중간보고 3/5";
const openPaste = () => openWrite({
  title: '글이나 표를 붙여넣으세요', go: '일정표로 만들기', text: '',
  hint: '한 줄에 일정 하나씩. 날짜는 1/4~1/15, 1월~3월, 2주, 1주차처럼 적어요. 엑셀에서 복사한 칸이나 챗GPT가 준 표도 돼요.',
  run: (text) => open(fromPaste(text, { today })),
});
const openOutline = () => openWrite({
  title: '글로 보고 한꺼번에 고치기', go: '이대로 바꾸기', text: toText(plan), hint: '한 줄이 일정 하나, [ ]로 싼 줄은 단계예요. 줄을 옮기거나 지우고, 새로 적어도 돼요.',
  run: (text) => { const jobs = fromOutline(text, plan, today); const isNew = jobs.every(({ id }) => plan.jobs.every((job) => job.id !== id)); change(() => { plan.jobs = cut(jobs); if (isNew) plan.unit = 'auto'; if (at() < 0) chosen = jobs[0]?.id ?? null; }); },
});
$('text').placeholder = EXAMPLE;
$('writeGo').addEventListener('click', () => {
  if (!$('text').value.trim()) { toast('글을 적거나 붙여넣어 주세요'); $('text').focus(); return; }
  try { const wrong = wrongDay($('text').value); writing($('text').value); $('write').close(); if (wrong) toast(`'${wrong}'은 달력에 없는 날이라 그달 안에서 맞췄어요. 확인해 보세요`, false, 8000); } catch (e) { toast('이 글은 읽지 못했어요. 날짜를 1/4~1/15처럼 적어 보세요', false, 7000); throw e; } // 적은 글은 창에 그대로
});
function cut(jobs) {
  if (jobs.length <= MOST) return jobs;
  $('cut').textContent = `${jobs.length}줄 가운데 앞의 ${MOST}줄만 넣었어요. 나머지는 나눠서 따로 만들어 주세요.`;
  $('cut').hidden = false;
  return jobs.slice(0, MOST);
}

/* ---------- 열기, 간직하기 ---------- */
function open({ isDated, ...given }, isTry = false) {
  $('why').hidden = $('cut').hidden = true;
  plan = settle({ ...blankPlan(), id: newId(), ...given });
  plan.jobs = cut(plan.jobs);
  if (plan.jobs.some(({ done }) => done) && !given.shows) plan.shows = { ...plan.shows, done: true };
  isStyling = false;
  isSample = isTry;
  [past, next] = [[], []];
  chosen = plan.jobs.at(-1)?.id ?? null;
  if (given.jobs?.length) chosen = plan.jobs.find(({ kind }) => kind === 'job')?.id ?? chosen;
  $('start').hidden = true;
  $('desk').hidden = false;
  document.documentElement.classList.add('mm-lock');
  $('board').scrollTo({ left: 0, top: 0, behavior: 'instant' });
  draw();
  keep();
}
let timer;
function keep() { clearTimeout(timer); timer = setTimeout(saveNow, 600); }
const nameOf = (one) => one.title || one.jobs.find(({ kind }) => kind === 'job')?.name || '이름 없는 일정표';
async function saveNow() {
  clearTimeout(timer);
  if (!plan || !plan.jobs.length || isSample) return; // 열어만 본 것
  const one = JSON.parse(JSON.stringify(plan));
  const list = ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id);
  const { start, end } = spanOf(one) ?? {};
  const isKept = await store.put({ list: [{ id: one.id, name: nameOf(one), at: Date.now(), count: one.jobs.filter(({ kind }) => kind === 'job').length, span: start === undefined ? '' : spanText(start, end) }, ...list], [one.id]: one });
  if (!isKept && !saveNow.isTold) { saveNow.isTold = true; toast('이 브라우저에는 남겨 둘 수 없어요. 나가기 전에 저장해 주세요', false, 9000); }
}
async function goHome() {
  const saving = saveNow();
  plan = null;
  $('desk').hidden = true;
  $('start').hidden = false;
  $('toast').hidden = true;
  document.documentElement.classList.remove('mm-lock');
  await saving;
  await listMine();
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView(); // 아래쪽 단추로 들어왔어도 '이어서 하기'부터 보이게
}
const FEW = 2;
async function listMine(isAll = false) {
  const list = (await store.get('list')) ?? [];
  $('mine').hidden = !list.length;
  $('mineAll').hidden = isAll || list.length <= FEW;
  $('mineAll').textContent = `모두 보기 (${list.length}개)`;
  $('mineList').replaceChildren(...(isAll ? list : list.slice(0, FEW)).map((one) => {
    const go = button('', async () => { const kept = await store.get(one.id); if (kept) open(kept); else toast('이 일정표를 찾지 못했어요'); });
    go.append(make('b', { textContent: one.name }), make('span', { textContent: `일정 ${one.count}개${one.span ? ` · ${one.span}` : ''} · ${dayOf(one.at)}에 고침` }));
    const drop = button('지우기', () => askOptions({ name: `'${one.name}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await store.put({ list: ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id), [one.id]: null }); await listMine(); toast('지웠어요'); }), { ariaLabel: `${one.name} 지우기` });
    return make('li', {}, go, drop);
  }));
}
const tellWhy = (text) => { $('why').textContent = text; $('why').hidden = false; };
async function openFile(file) {
  if (!file) return;
  $('why').hidden = true;
  if (/\.(?:txt|md)$/i.test(file.name)) {
    const given = fromPaste(decode(new Uint8Array(await file.arrayBuffer())) ?? '', { today });
    if (!given.jobs.length) tellWhy(`'${file.name}'에 적힌 글이 없어요.`);
    else if (!given.isDated) tellWhy(`'${file.name}'에는 날짜가 적힌 줄이 거의 없어요. 일정표가 맞으면 글을 복사해 '글·표 붙여넣기'에 넣어 주세요.`);
    else open(given);
    return;
  }
  let isStopped = false;
  const book = await busy('파일을 여는 중', () => openBook(file, async (...given) => { $('busy').close(); const password = await askPassword(...given); if (password === null) isStopped = true; else $('busy').showModal(); return password; }));
  if (!book || isStopped) return;
  const cellText = (cell) => (isDate(cell) ? dayText(cell.v) : textOf(cell));
  const all = book.sheets.map(({ name, hidden, grid }) => ({ name, hidden, rows: grid.map((row) => Array.from(row ?? [], cellText)) }));
  const sheets = all.filter(({ hidden }) => !hidden);
  const [memo, main] = [MEMO, MAIN_SHEET].map((name) => all.find((one) => one.name === name)?.rows);
  const again = memo && main && readGrid(main, { today });
  if (again) { // 여기서 저장한 파일
    const { look, found } = withMemo(memo, again);
    open({ ...look, title: titleOf(main), jobs: toJobs(found, { today, isWork: look.isWork ?? true }) });
    return;
  }
  const readAll = (list) => list.map(({ name, rows }) => ({ name, title: titleOf(rows), jobs: readGrid(rows, { today }) })).filter(({ jobs }) => jobs?.some(({ isSaid }) => isSaid));
  let found = readAll(sheets);
  if (!found.length && book.kind === 'xlsx') { const painted = await paintedIn(book.bytes); found = readAll(sheets.map(({ name, rows }) => ({ name, rows: withMarks(rows, painted.get(name) ?? []) }))); }
  if (!found.length) { tellWhy(`'${file.name}'에서 일정을 찾지 못했어요. 작업 이름과 시작·끝 날짜(또는 월마다 표시한 칸)가 있는 표여야 해요.`); return; }
  const show = ({ jobs, title }) => { open({ title: title || file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 60), jobs: toJobs(jobs, { today, isWork: true }) }); toast(`일정 ${jobs.filter(({ kind }) => kind === 'job').length}개를 가져왔어요`); };
  if (found.length === 1) { show(found[0]); return; }
  askOptions({ name: '어느 시트를 열까요?', button: '열기', fields: [{ name: 'at', label: '시트', type: found.length > 5 ? 'select' : 'radio', start: '0', options: found.map(({ name, jobs }, i) => [String(i), `${name} (${jobs.length}줄)`]) }] }, ({ at: i }) => show(found[Number(i)]));
}
async function paintedIn(bytes) {
  const { strFromU8, unzipSync } = await zipLib();
  const files = unzipSync(bytes, { filter: ({ name }) => /^xl\/(?:workbook|styles|_rels\/workbook|worksheets\/[^/]+)\.xml(?:\.rels)?$/.test(name) });
  return paintedCells((name) => (files[name] ? strFromU8(files[name]) : ''));
}
/** 표 위에 한 칸만 적힌 줄이 있으면 제목으로 */
function titleOf(rows) {
  const [first] = rows.filter((row) => row.some((cell) => cell.trim()));
  const words = first?.filter((cell) => cell.trim()) ?? [];
  return words.length === 1 && words[0].length <= 60 ? words[0].trim() : '';
}

/* ---------- 저장 ---------- */
const PAPERS = { a4: { width: 842, height: 595 }, a3: { width: 1191, height: 842 }, tall: { width: 595, height: 842 } };
const KINDS = [['hwp', '한글 표 (사업계획서·보고서에 붙이기)'], ['png', '그림 (카톡·문서에 넣기)'], ['xlsx', '엑셀 (날짜를 고치면 막대가 움직여요)'], ['pptx', '파워포인트 (막대를 고칠 수 있어요)'], ['pdf', 'PDF (인쇄하기)'], ['ics', '휴대폰·구글 달력에 넣는 파일']];
const measure = measurer();
let lastSave = {};
function saveAs() {
  if (!plan.jobs.some(({ kind }) => kind === 'job')) { toast('일정을 한 줄이라도 넣어 주세요'); $('line').focus(); return; }
  const start = { kind: isTouch ? 'png' : 'hwp', paper: 'a4', end: 'hwp', ...lastSave };
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', fields: [
    { name: 'kind', label: '종류', type: 'radio', start: start.kind, options: KINDS },
    { name: 'end', label: '한글 파일 모양', type: 'select', start: start.end, options: [['hwp', 'HWP (어느 한글에서나 열려요)'], ['hwpx', 'HWPX (요즘 관공서 양식)']], when: (v) => v.kind === 'hwp' },
    { name: 'paper', label: '종이', type: 'select', start: start.paper, options: [['a4', 'A4 가로'], ['a3', 'A3 가로'], ['tall', 'A4 세로']], when: (v) => v.kind === 'pdf' },
  ] }, async (v) => {
    lastSave = v;
    const file = await busy('만드는 중', () => fileOf(v));
    if (file) showResult([{ ...file, next: { label: '다른 종류로 저장하기', go: () => { $('done').close(); saveAs(); } } }], { save: true });
  });
}
async function fileOf({ kind, end, paper }) {
  const name = safeName(plan.title || '추진일정표');
  const file = (ext, type, bytes, more) => ({ name: `${name}.${ext}`, blob: new Blob([bytes], { type }), ...more });
  const lookAt = async () => { const { page, pages } = drawTable(plan, { paper: PAPERS.a4, measure, isTrim: true }); return firstLook(pages, page, 1.6); };
  if (kind === 'ics') return file('ics', 'text/calendar', toIcs(plan), { note: '이 파일을 누르면 달력에 넣을지 물어봐요. 구글 달력은 컴퓨터에서 설정 > 가져오기' });
  if (kind === 'xlsx') return file('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', await toXlsx(plan), { look: await lookAt(), note: '시작·끝·진행을 고치면 막대가 따라 움직여요' });
  if (kind === 'hwp') {
    const bytes = await toHwp(plan, end, { load: (r) => progress(r, '한글 파일 만드는 부품을 받는 중 (처음 한 번)'), rest: async (r) => { progress(r, '표를 채우는 중'); await new Promise((ok) => { setTimeout(ok); }); } });
    return file(end, end === 'hwp' ? 'application/x-hwp' : 'application/hwp+zip', bytes, { look: await lookAt(), note: '한글에서 표를 눌러 복사하면 쓰던 문서에 붙일 수 있어요' });
  }
  if (kind === 'pptx') {
    const [{ makePptx }, { THEMES, TALL, WIDE }] = await Promise.all([import('../../slides/js/pptx.js'), import('../../slides/js/theme.js')]);
    const drawn = drawTable(plan, { paper: { width: 880, height: 495 }, measure });
    return file('pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', await makePptx(toShapes(drawn, { width: WIDE, height: TALL }), THEMES.report), { look: await firstLook(drawn.pages, drawn.page, 1.4), note: `슬라이드 ${drawn.pages.length}장. 막대와 글자를 하나씩 고칠 수 있어요` });
  }
  const { page, pages, small } = drawTable(plan, { paper: PAPERS[kind === 'pdf' ? paper : 'a4'], measure, isTrim: kind === 'png' });
  if (kind === 'png') {
    const canvas = document.createElement('canvas');
    drawPage(pages[0], canvas, Math.min(2.5, 8000 / Math.max(page.width, page.height), Math.sqrt(16e6 / (page.width * page.height))), { page });
    return { name: `${name}.png`, blob: await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); }) };
  }
  return file('pdf', 'application/pdf', await makePdf(pages, nameOf(plan), (i) => { progress(i / pages.length, `${i + 1}쪽을 만드는 중`); return true; }, { page }), { look: await firstLook(pages, page, 1.4), note: `${pages.length}장${small < 0.62 ? '. 글씨가 작아요. 칸을 더 크게(한 달씩) 잡거나 A3로 하면 잘 보여요' : ''}` });
}

/* ---------- 단추 잇기 ---------- */
setupUi({ undo: () => step(past, next) });
$('unit').replaceChildren(...Object.entries(UNITS).map(([value, name]) => make('option', { value, textContent: value === 'auto' ? '칸: 자동' : `칸: ${name}` })));
$('unit').addEventListener('change', () => {
  change(() => { plan.unit = $('unit').value; });
  if (chosen) view.show(chosen);
  const span = spanOf(plan);
  const real = span && unitFor(plan.unit, span); // 종이에 쓸 칸
  if (span && plan.unit !== 'auto' && real !== plan.unit) toast(`기간이 길어서 저장할 때는 '${UNITS[real]}'으로 나와요`, false, 5000);
});
let named = null; // 제목을 고치기 전의 일정표: 한 글자씩이 아니라 한 번에 되돌리게
$('title').addEventListener('focus', () => { named = { text: shot(), chosen }; });
$('title').addEventListener('input', () => { plan.title = $('title').value; $('sampleBar').hidden = true; isSample = false; keep(); });
$('title').addEventListener('change', () => { if (!plan || !named || shot() === named.text) return; past = [...past, named].slice(-PAST); next = []; named = { text: shot(), chosen }; draw(); });
$('title').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) $('title').blur(); });
$('file').accept = isTouch ? '' : '.xlsx,.xls,.xlsm,.csv,.tsv,.ods,.txt,.md';
$('blank').addEventListener('click', () => { open({}); $('line').focus(); });
$('paste').addEventListener('click', openPaste);
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { openFile($('file').files[0]); $('file').value = ''; });
for (const el of root.querySelectorAll('[data-sample]')) el.addEventListener('click', () => {
  const { text, ...more } = SAMPLES[el.dataset.sample];
  open({ ...more, jobs: fromText(text, { today: more.unit === 'day' ? mondayOf(today + 6) : today }) }, true);
});
$('home').addEventListener('click', goHome);
$('mineAll').addEventListener('click', () => listMine(true));
$('undo').addEventListener('click', () => step(past, next));
$('redo').addEventListener('click', () => step(next, past));
$('outline').addEventListener('click', openOutline);
$('shape').addEventListener('click', () => style(!isStyling));
$('clear').addEventListener('click', () => { change(() => { plan.title = ''; plan.jobs = []; chosen = null; }); $('line').focus(); });
$('shift').addEventListener('click', shift);
$('save').addEventListener('click', saveAs);
$('writeClose').addEventListener('click', () => $('write').close());
for (const [kind, isOn] of [['focus', true], ['blur', false]]) $('line').addEventListener(kind, () => { if (isTouch) setTimeout(() => root.classList.toggle('is-writing', isOn && document.activeElement === $('line')), isOn ? 0 : 150); }); // 휴대폰 자판이 떠 있는 동안은 자리를 넓게. '더하기'를 누를 틈은 줌
for (const kind of ['dragover', 'drop']) root.addEventListener(kind, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (kind === 'drop') openFile(e.dataTransfer.files[0]); });
const toKeyboard = () => { const box = visualViewport; if (!plan || !box || box.scale > 1.05) return; $('desk').style.height = `${box.height}px`; $('desk').style.top = `${box.offsetTop}px`; if (chosen) view.show(chosen); };
visualViewport?.addEventListener('resize', toKeyboard);
let sizing;
addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(() => { if (plan) draw(); }, 150); });
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
listMine();
root.classList.add('is-ready');
