// 화면 묶기: 사진 고르기 → 읽기 → 고치기 → 엑셀·복사
import { xlsx } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { asNumber } from '../../pdf/js/text.js';
import { openCorner, setupCorner } from './corner.js';
import { doubtOdd, totals } from './grid.js';
import { copyCells } from './copy.js';
import { reader } from './ocr.js';
import { guessCorners, isDark, openPhoto, scan } from './scan.js';
import { isDoubt, keep, setupSheet, show, undo } from './sheet.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const pages = []; // { photo, corners, kind, canvas, rows, lines }
let now = 0;
let job = 'table';
let unsaved = false;

/* ---------- 읽기 ---------- */
/** 자신 있게 읽은 글자 수: 바로 선 사진일수록 큼 */
const readable = ({ lines, sure }) => lines.join('').length * (sure.reduce((a, b) => a + b, 0) / (sure.length || 1)) ** 2;

async function read(photo, corners, kind, note) {
  const got = await scan(photo, corners, kind, note);
  const line = (text) => [{ text, sure: 1 }];
  return { photo, corners, kind, canvas: got.canvas, lines: got.lines, sideways: got.sideways, sure: got.sure, title: got.before[0] ?? '', rows: [...got.before.map(line), ...doubtOdd(got.table, asNumber), ...got.after.map(line)] };
}

const UPRIGHT = 0.8; // 바로 선 사진은 흐려도 0.92 넘게, 거꾸로 선 사진은 0.73 아래로 읽힘

/** 옆으로 눕거나 거꾸로 찍힌 사진, 검은 바탕 화면은 바꿔서 다시 읽고 가장 잘 읽힌 쪽을 씀 */
async function readFile(file, note) {
  const attempt = async (way) => { const photo = await openPhoto(file, way); const { corners, kind } = guessCorners(photo); return read(photo, corners, kind, note); };
  let best = await attempt({});
  const retry = async (way) => { const next = await attempt(way); if (readable(next) > readable(best) * 1.2) best = next; };
  const negative = isDark(best.photo);
  if (negative) await retry({ negative });
  const average = best.sure.reduce((a, b) => a + b, 0) / (best.sure.length || 1);
  if (best.sideways || average < 0.6 || best.lines.length < 3) for (const turn of [1, 3, 2]) await retry({ turn, negative });
  else if (average < UPRIGHT) await retry({ turn: 2, negative });
  return best;
}

/** 못 여는 사진이 섞여 있으면 그것만 빼고 읽음 → { read: 읽은 사진들, broken: 못 연 파일 이름들 } */
async function readAll(list) {
  const out = { read: [], broken: [] };
  let why;
  for (const [i, file] of list.entries()) {
    try { out.read.push(await readFile(file, (r) => progress((i + r) / list.length, list.length > 1 ? `사진을 읽는 중 (${i + 1}/${list.length})` : '사진을 읽는 중'))); } catch (e) { console.warn(e); why = e; out.broken.push(file.name); }
  }
  if (!out.read.length) throw why;
  return out;
}

async function take(files) {
  const list = [...files];
  if (!list.length) return;
  const got = await busy('사진을 읽는 중', async () => {
    await reader((r) => progress(r * 0.5, '글자를 읽는 부품을 받는 중 (처음 한 번)'));
    return readAll(list);
  });
  if (!got) return;
  const good = got.read.filter((p) => p.lines.length);
  if (!good.length) { toast('사진에서 글자를 찾지 못했어요. 더 가까이서 밝게 찍어 보세요', false, 7000); return; }
  const blank = got.read.length - good.length;
  const left = [got.broken.length ? `${got.broken.join(', ')}: 열 수 없는 사진이라 뺐어요` : '', blank ? `${blank}장은 글자를 찾지 못해 뺐어요` : ''].filter(Boolean).join('\n');
  if (job === 'text') { showText(good.map((p) => p.lines.join('\n')), left); return; }
  now = pages.length;
  pages.push(...good);
  unsaved = true;
  open();
  $('work').scrollIntoView({ block: 'start' });
  if (left) toast(left, false, 7000);
}

/* ---------- 보기 ---------- */
function open() {
  root.classList.add('has-pages');
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('count').textContent = pages.length > 1 ? `사진 ${now + 1} / ${pages.length}` : '';
  $('prev').hidden = $('next').hidden = pages.length < 2;
  $('prev').disabled = now === 0;
  $('next').disabled = now === pages.length - 1;
  show(pages[now]);
}

function tell() {
  const n = pages[now].rows.flat().filter(isDoubt).length;
  $('nextDoubt').hidden = !n;
  $('nextDoubt').textContent = `노란 칸 ${n}개`;
  const filled = pages[now].rows.flat().filter((c) => c.text).length;
  const sums = totals(textRows(pages[now]), asNumber);
  const wrong = sums.find((t) => t.sum !== t.written);
  const say = [];
  if (n > 5 && n > filled * 0.25) say.push('사진이 흐려서 잘못 읽은 글자가 많아 보여요. 더 가까이서 다시 찍는 편이 빨라요.');
  if (wrong) say.push(`'${wrong.name}'을 더하면 ${wrong.sum.toLocaleString()}인데 합계는 ${wrong.written.toLocaleString()}로 읽었어요. 숫자를 확인해 주세요.`);
  else if (sums.length) say.push(`합계(${sums.map((t) => t.name).join('·')})는 위 숫자를 더한 값과 맞아요.`);
  say.push(n ? `노란 칸 ${n}개는 잘못 읽었을 수 있어요. 누르면 사진에서 그 자리를 보여 주고, 맞으면 그대로 다음 칸을 누르면 돼요.` : '칸을 누르면 사진에서 그 자리를 보여 주고, 바로 고칠 수 있어요.');
  $('say').textContent = say.join(' ');
}

/* ---------- 꺼내기 ---------- */
const textRows = (page) => page.rows.map((r) => { const t = r.map((c) => c.text); while (t.length > 1 && !t.at(-1)) t.pop(); return t; });
const today = () => new Date().toLocaleDateString('sv-SE');

/** 엑셀이 시트 이름에 못 쓰는 글자를 빼고 짧게 */
const sheetName = (title) => title.replace(/[\\/:*?[\]']/g, ' ').slice(0, 24).trim();

async function saveExcel({ join }) {
  const sheets = join === 'one' ? [{ name: '표', rows: pages.flatMap((p, i) => (i ? [[''], ...textRows(p)] : textRows(p))) }] : pages.map((p, i) => ({ name: pages.length > 1 ? `${i + 1} ${sheetName(p.title) || '사진'}` : '표', rows: textRows(p) }));
  const doubt = pages.flatMap((p) => p.rows.flat()).filter(isDoubt).length;
  const blob = new Blob([await xlsx(sheets)], { type: XLSX });
  showResult([{ name: `${pages.length === 1 && pages[0].title.length > 1 ? safeName(pages[0].title.slice(0, 30)) : '사진표'}_${today()}.xlsx`, blob, note: doubt ? `잘못 읽었을 만한 칸이 ${doubt}개 남아 있어요. 금액과 날짜는 사진과 맞춰 보세요` : '금액과 날짜는 사진과 한 번 맞춰 보세요' }]);
}

function showText(texts, left = '') {
  const text = texts.join('\n\n');
  showResult([{ name: `사진글자_${today()}.txt`, text, blob: new Blob(['\ufeff', text], { type: 'text/plain' }), note: (left && `${left}. `) + '사진에서 읽은 글이라 틀린 곳이 있을 수 있어요. 필요한 부분만 골라서 복사해도 돼요' }]);
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; }, undo });
setupCorner(toast);
setupSheet({ toast, onChange: () => { unsaved = true; tell(); } });

const touch = matchMedia('(pointer:coarse)').matches;
for (const b of document.querySelectorAll('[data-job]')) {
  if ('camera' in b.dataset) b.hidden = !touch;
  b.addEventListener('click', () => { job = b.dataset.job; $('camera' in b.dataset ? 'camera' : 'file').click(); });
}
if (touch) document.querySelector('.ph-paste').hidden = true;
for (const id of ['file', 'camera']) $(id).addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('more').addEventListener('click', () => { job = 'table'; $('file').click(); });
$('prev').addEventListener('click', () => { now--; open(); });
$('next').addEventListener('click', () => { now++; open(); });
$('fix').addEventListener('click', () => openCorner(pages[now].photo, pages[now].corners, async (photo, corners) => {
  const again = await busy('다시 읽는 중', () => read(photo, corners, 'picked', (r) => progress(r)));
  if (!again) return;
  if (!again.lines.length) { toast('그 자리에서는 글자를 찾지 못했어요'); return; }
  keep();
  Object.assign(pages[now], again);
  open();
  toast('고른 자리를 다시 읽었어요', true);
}));
$('save').addEventListener('click', () => {
  document.activeElement?.blur?.();
  if (pages.length < 2) { saveExcel({}); return; }
  askOptions({ name: '엑셀로 저장', button: '만들기', fields: [{ type: 'radio', name: 'join', label: `사진 ${pages.length}장을 어떻게 담을까요?`, start: 'each', options: [['each', '사진마다 시트 하나씩'], ['one', '한 시트에 이어서']] }] }, saveExcel);
});
$('copyTable').addEventListener('click', async () => {
  document.activeElement?.blur?.();
  toast(await copyCells(textRows(pages[now])) ? '표를 복사했어요. 엑셀이나 구글 시트에 붙여 넣으세요' : '이 브라우저에서는 복사가 막혀 있어요. 엑셀로 저장해 주세요');
});
$('copyText').addEventListener('click', () => {
  document.activeElement?.blur?.(); // 고치던 칸까지 담음
  showText([textRows(pages[now]).map((r) => r.filter(Boolean).join(' ')).join('\n')]);
});

addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/')); if (files.length && !document.querySelector('.pt dialog[open]')) { e.preventDefault(); job = 'table'; take(files); } });
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); job = 'table'; take(e.dataTransfer.files); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
