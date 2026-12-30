// 화면 묶기: 적으면 바로 셈, 단추를 누르면 그 자리에서 고침. 셈은 count.js, 고치기는 fix.js·spell.js, 원고지는 grid.js·sheet.js
import { firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { safeName } from '../../pdf/js/output.js';
import { readPlain } from '../../pdf/js/plain.js';
import { shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { countsOf, overAt, repeated, spoken } from './count.js';
import { gridOf } from './grid.js';
import { JOBS } from './jobs.js';
import { paperOf } from './sheet.js';
import { findSlips, fixSlips } from './spell.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const box = shelf('fl-letters', 'kept');
const area = $('text');
const LONG = 40000; // 이보다 길면 손을 멈췄을 때만 셈
const BACK_MOST = 30;
const past = []; // 단추로 고치기 전의 글들
let fresh = null; // 단추로 막 고친 글 (그 뒤로 손대지 않았는지 봄)

/* ---------- 세기 ---------- */
let timer = 0;
let keeping = 0;
function changed() {
  clearTimeout(timer);
  timer = setTimeout(draw, area.value.length > LONG ? 350 : 0);
  clearTimeout(keeping);
  keeping = setTimeout(keep, 500);
}
const keep = () => box.put({ kept: { text: area.value, goal: $('goal').value, own: $('own').value, way: $('way').value } });
function draw() {
  const c = countsOf(area.value);
  for (const key of ['all', 'tight', 'bytes', 'utf8', 'words', 'sentences', 'lines', 'paragraphs', 'sheets']) $(`n-${key}`).textContent = c[key].toLocaleString();
  $('n-spoken').textContent = spoken(c.seconds);
  drawGoal(c);
  $('back').hidden = !past.length;
  $('copy').disabled = $('save').disabled = $('wipe').disabled = !area.value;
  if ($('detail').open) drawWords();
}
const goalOf = () => Number(($('goal').value === 'own' ? $('own').value : $('goal').value).replace?.(/\D/g, '') ?? 0) || 0;
function drawGoal(c = countsOf(area.value)) {
  const most = goalOf();
  $('ownBox').hidden = $('goal').value !== 'own';
  $('wayBox').hidden = $('goal').value === '0';
  $('meter').hidden = $('goalSay').hidden = !most;
  if (!most) { $('pickOver').hidden = true; return; }
  const way = $('way').value;
  const [unit, now] = [/^b|^u/.test(way) ? '바이트' : '자', c[way]];
  const over = now - most;
  $('meter').max = most;
  $('meter').value = Math.min(now, most);
  $('goalSay').textContent = over > 0 ? `${over.toLocaleString()}${unit} 넘었어요` : over === 0 ? '딱 맞아요' : `${(-over).toLocaleString()}${unit} 더 쓸 수 있어요`;
  for (const id of ['goalSay', 'meter']) $(id).classList.toggle('is-over', over > 0);
  $('pickOver').hidden = over <= 0;
}
function drawWords() {
  const list = repeated(area.value);
  $('words').replaceChildren(...(list.length ? list.map(([word, n]) => make('li', {}, make('b', { textContent: word }), ` ${n}번`)) : [make('li', { textContent: '세 번 넘게 쓴 낱말이 없어요' })]));
}

/* ---------- 고치기 ---------- */
/** 고른 부분이 있으면 그 부분만, 없으면 글 모두 */
function target() {
  const [from, to] = [area.selectionStart, area.selectionEnd];
  const part = to > from && to - from < area.value.length;
  return part ? { from, to, part } : { from: 0, to: area.value.length, part };
}
let spot = null; // 단추를 누른 순간 고른 자리 (물어보는 창이 뜨면 사라지므로)
function put(text, said) {
  past.push({ text: area.value });
  if (past.length > BACK_MOST) past.shift();
  area.value = area.value.slice(0, spot.from) + text + area.value.slice(spot.to);
  fresh = area.value;
  area.setSelectionRange(spot.from, spot.from);
  draw();
  changed();
  if (area.getBoundingClientRect().bottom < 160) area.scrollIntoView({ block: 'start' }); // 단추가 아래에 있어 고친 글이 안 보이면
  toast(spot.part ? `고른 부분에서 ${said}` : said, true);
}
function back() {
  const old = past.pop();
  if (!old) return;
  area.value = fresh = old.text;
  draw();
  changed();
}
const mine = () => area.value.slice(spot.from, spot.to);
function apply(job, values = {}) {
  const text = mine();
  const got = job.run(text, values);
  if (!got.count || got.text === text) { toast(job.none); return; }
  put(got.text, job.said(got.count.toLocaleString()));
}
function start(job) {
  if (!area.value.trim()) { toast('먼저 글을 쓰거나 붙여 넣어 주세요'); area.focus(); return; }
  spot = target();
  if (job.id === 'slips') { askSlips(); return; }
  if (job.id === 'paper') { askPaper(); return; }
  if (!job.fields) { apply(job); return; }
  askOptions({ name: job.name, hint: spot.part ? '고른 부분만 고쳐요.' : '', button: job.button ?? '고치기', fields: job.fields }, (values) => apply(job, values));
}
function askSlips() {
  const list = findSlips(mine());
  if (!list.length) { toast('자주 틀리는 말은 안 보여요. 띄어쓰기와 문장까지 보는 검사기는 아니에요', false, 6000); return; }
  askOptions({
    name: `틀리기 쉬운 말 ${list.length}가지`,
    hint: '고칠 것만 남기고 표시를 푸세요.',
    button: '고치기',
    fields: list.map((s, i) => ({ name: `s${i}`, type: 'check', start: true, label: `${s.from} → ${s.to}${s.count > 1 ? ` (${s.count}곳)` : ''}` })),
  }, (values) => {
    const picked = list.filter((_, i) => values[`s${i}`]);
    if (!picked.length) { toast('고칠 것을 하나도 안 골랐어요'); return; }
    put(fixSlips(mine(), picked.map((s) => s.key)), `${picked.reduce((n, s) => n + s.count, 0)}곳을 고쳤어요`);
  });
}
function askPaper() {
  askOptions({
    name: '원고지로 뽑기',
    hint: '문단 첫 칸 비우기, 숫자와 영어 두 글자씩 같은 원고지 쓰는 법에 맞춰 옮겨 적어요. A4 한 장에 두 장씩 들어가요.',
    button: 'PDF 만들기',
    fields: [{ name: 'title', type: 'text', label: '제목 (안 적어도 돼요)', start: '' }, { name: 'name', type: 'text', label: '학교·이름 (안 적어도 돼요)', start: '' }],
  }, async (v) => {
    const file = await busy('원고지에 옮겨 적는 중', async () => {
      const sheets = gridOf(mine(), v);
      const pages = paperOf(sheets, measurer());
      const blob = await makePdf(pages, v.title || '원고지', (i) => progress((i + 1) / pages.length));
      return { name: `${safeName(v.title || '원고지')}.pdf`, blob, look: await firstLook(pages), note: `200자 원고지 ${sheets.length}장, A4 ${pages.length}쪽` };
    });
    if (file) showResult([file], { save: true });
  });
}

/* ---------- 꺼내기·넣기 ---------- */
async function copy() {
  try { await navigator.clipboard.writeText(area.value); } catch { area.focus(); area.select(); if (!document.execCommand('copy')) { toast('복사가 막혀 있어요. 글을 길게 눌러 복사해 주세요'); return; } }
  toast(`${countsOf(area.value).all.toLocaleString()}자를 복사했어요`);
}
function save() {
  const first = area.value.trim().split('\n')[0].slice(0, 20);
  showResult([{ name: `${safeName(first || '글')}.txt`, blob: new Blob([area.value.replace(/\n/g, '\r\n')], { type: 'text/plain' }), note: `${countsOf(area.value).all.toLocaleString()}자` }], { save: true });
}
async function open(file) {
  const text = /\.(docx?|hwpx?|pdf|xlsx?|pptx?)$/i.test(file.name) ? null : await busy('파일을 읽는 중', () => readPlain(file));
  if (text === undefined) return;
  if (text === null) { toast('메모장 같은 글 파일(txt)만 열 수 있어요. 한글·워드·PDF는 글을 복사해 붙여 넣어 주세요', false, 7000); return; }
  spot = { from: 0, to: area.value.length, part: false };
  if (area.value) put(text.replace(/\r\n?/g, '\n'), `'${file.name}'을 열었어요`); else { area.value = text.replace(/\r\n?/g, '\n'); draw(); changed(); }
}

/* ---------- 단추 ---------- */
setupUi({ undo: back });
for (const job of JOBS) {
  $(job.first ? 'tiles' : 'others').append(make('button', { type: 'button', onclick: () => start(job) }, ...(job.first ? [make('b', { textContent: job.name }), make('span', { textContent: job.tip })] : [job.name])));
}
area.addEventListener('input', changed);
// 단추로 고친 바로 뒤의 Ctrl+Z 는 그 고치기를 되돌림
area.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && past.length && fresh === area.value) { e.preventDefault(); back(); } });
$('copy').addEventListener('click', copy);
$('save').addEventListener('click', save);
$('back').addEventListener('click', back);
$('wipe').addEventListener('click', () => { spot = { from: 0, to: area.value.length, part: false }; put('', '글을 모두 지웠어요'); area.focus(); });
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; if (file) open(file); });
for (const type of ['dragover', 'drop']) area.addEventListener(type, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (type === 'drop') open(e.dataTransfer.files[0]); });
for (const id of ['goal', 'way']) $(id).addEventListener('change', () => { drawGoal(); keep(); if (id === 'goal' && $('goal').value === 'own') $('own').focus(); });
$('own').addEventListener('input', () => { drawGoal(); changed(); });
$('pickOver').addEventListener('click', () => { const at = overAt(area.value, goalOf(), $('way').value); area.focus(); area.setSelectionRange(at, area.value.length); });
$('detail').addEventListener('toggle', () => $('detail').open && drawWords());

const kept = await box.get('kept');
if (kept?.text && !area.value) area.value = kept.text;
if (kept) for (const key of ['goal', 'own', 'way']) if (kept[key]) $(key).value = kept[key];
draw();
root.classList.add('is-ready');
