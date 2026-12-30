// 화면 묶기: 글 가져오기 → 장마다 보고 고치기 → PPT·PDF·그림으로 저장, 발표하기
import { drawPage, makePdf, measurer } from '../../chat/js/paper.js';
import { safeName } from '../../pdf/js/output.js';
import { pack } from '../../pdf/js/pack.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { flatten } from './flat.js';
import { layoutOf } from './layout.js';
import { readFile } from './open.js';
import { cutOut, openPhoto, wake } from './photo.js';
import { makePptx } from './pptx.js';
import { handout, SHEET } from './print.js';
import { addPage, dropPage, kindsFor, movePage, readSlides } from './read.js';
import { promptOf, SAMPLES } from './sample.js';
import { openStage, setupStage } from './stage.js';
import { TALL, THEMES, WIDE } from './theme.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const KIND = { cover: '표지', section: '큰 제목만', list: '줄 목록', cards: '상자', steps: '차례', number: '큰 숫자', compare: '둘로 견주기', quote: '한마디 크게', chart: '막대그래프', line: '꺾은선그래프', table: '표', photo: '사진 크게', end: '마무리' };
const WITH_PHOTO = ['cover', 'list', 'cards', 'quote', 'photo']; // 사진 자리가 있는 모양
const SIZE = { page: { width: WIDE, height: TALL } };
const MOST = 100; // 장
const touch = matchMedia('(pointer:coarse)').matches;
const store = shelf('fl-slides', 'work');
const measure = measurer();

/** 만드는 것. extras: 장마다 고른 것 { title, kind, photo } (글이 바뀌면 제목을 보고 따라감) */
let [text, theme, extras, big] = ['', 'blue', [], 1];
let slides = [];
let at = 0;
let sample = ''; // 보기 글을 고치지 않고 두었는지
let made = true; // 저장한 뒤로 안 고침
let past = []; // 되돌릴 것들 (마지막이 가장 최근)
let bring = null; // 지난번 것을 지웠을 때 되살리는 일
let typed = 0; // 마지막으로 글을 친 때
let id = 0; // 이 작품의 번호

/* ---------- 글 → 장 ---------- */
/** 고른 것을 새 장들에 옮김: 제목이 같은 장, 없으면 그 자리의 장 */
function carry(old, pages) {
  const left = old.map((x, i) => ({ ...x, i })).filter((x) => x.kind || x.photo);
  const next = pages.map((p) => ({ title: p.title }));
  const give = (x, i) => { next[i] = { title: pages[i].title, kind: x.kind, photo: x.photo }; left.splice(left.indexOf(x), 1); };
  const seen = new Map();
  pages.forEach((p, i) => { const x = left.find((l) => l.title === p.title); if (x) give(x, i); seen.set(p.title, i); });
  if (old.length === pages.length) for (const x of [...left]) if (!next[x.i].kind && !next[x.i].photo) give(x, x.i);
  return next;
}
function build() {
  const pages = readSlides(text).slice(0, MOST);
  extras = carry(extras, pages);
  slides = pages.map((page, i) => dress(page, extras[i]));
  number();
  at = Math.max(0, Math.min(at, slides.length - 1));
}
function dress(page, { kind, photo }) {
  const now = { ...page, photo };
  now.own = page.own ?? page.kind; // 저절로 고른 모양
  now.kind = kind && kindsFor(now).includes(kind) ? kind : now.own;
  if (photo && !kind && !WITH_PHOTO.includes(now.kind)) now.kind = page.items.length && now.kind !== 'section' ? 'list' : 'photo';
  return now;
}
function number() { let no = 0; slides = slides.map((s) => ({ ...s, no: s.kind === 'section' ? (no += 1) : 0 })); }
const [BLANK] = readSlides('# 발표 제목\n이름, 날짜').map((page) => ({ ...page, no: 0 })); // 글이 없을 때 디자인을 고르는 그림
const opsOf = (i, look = theme) => layoutOf(slides[i] ?? BLANK, THEMES[look], measure, i + 1, big);
/** width: 그림의 가로 픽셀 */
const paint = (canvas, i, width, look) => drawPage(flatten(opsOf(i, look), measure), canvas, width / WIDE, SIZE);
const small = (i, width, look) => { const canvas = make('canvas'); paint(canvas, i, width * 2, look); Object.assign(canvas.style, { width: `${width}px`, height: `${(width * 9) / 16}px` }); return canvas; };

/* ---------- 보여 주기 ---------- */
let later = 0;
function showPage() {
  const page = slides[at];
  const none = !page;
  for (const id of ['strip', 'save', 'other', 'show', 'kind', 'pickPhoto', 'add', 'up', 'down', 'remove']) $(id).disabled = none;
  $('work').classList.toggle('is-empty', none);
  $('undo').disabled = !past.length;
  $('clear').disabled = !text;
  $('where').textContent = none ? '글을 적으면 여기에 나와요' : `${at + 1} / ${slides.length}`;
  $('prev').disabled = none || at === 0;
  $('next').disabled = none || at === slides.length - 1;
  if (none) { drawPage([{ op: 'rect', x: 0, y: 0, w: WIDE, h: TALL, fill: '#eef0f4' }], $('view'), 1, SIZE); $('dropPhoto').hidden = $('photoTip').hidden = $('memo').hidden = true; $('kind').replaceChildren(); $('pickPhoto').textContent = '사진 넣기'; return; }
  paint($('view'), at, 1440);
  $('view').setAttribute('aria-label', `${at + 1}번째 장: ${page.title}`);
  const kinds = kindsFor(page);
  $('kind').replaceChildren(...[...new Set([page.own, ...kinds])].map((k) => make('option', { value: k, textContent: `${KIND[k]}${k === page.own ? ' (알아서)' : ''}` })));
  $('kind').value = page.kind;
  $('pickPhoto').textContent = page.photo ? '다른 사진으로' : '사진 넣기';
  $('dropPhoto').hidden = !page.photo;
  const moves = Boolean(page.photo) && WITH_PHOTO.includes(page.kind);
  $('photoTip').hidden = !moves;
  $('view').classList.toggle('can-move', moves);
  $('memo').hidden = !page.note;
  $('memo').textContent = `발표할 때 할 말: ${page.note}`;
  $('up').disabled = !slides.some((s) => s.at < page.at);
  $('down').disabled = !slides.some((s) => s.at > page.at);
}
function showStrip() {
  const { scrollLeft } = $('strip');
  $('strip').replaceChildren(...slides.map((s, i) => { const b = make('button', { type: 'button', ariaPressed: String(i === at), onclick: () => go(i, true) }, small(i, 112), String(i + 1)); b.setAttribute('aria-label', `${i + 1}장: ${s.title}`); return b; }));
  $('strip').scrollLeft = scrollLeft;
  follow();
}
function follow() {
  const box = $('strip');
  const el = box.children[at];
  if (!el) return;
  [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
  if (el.offsetLeft - box.offsetLeft < box.scrollLeft || el.offsetLeft - box.offsetLeft + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = el.offsetLeft - box.offsetLeft - box.clientWidth / 3;
}
function showLooks() {
  const { scrollLeft } = $('looks');
  $('looks').replaceChildren(...Object.entries(THEMES).map(([key, t]) => make('button', { type: 'button', ariaPressed: String(key === theme), onclick: () => { theme = key; changed(); } }, small(at, 116, key), t.name)));
  $('looks').scrollLeft = scrollLeft;
}
/** 지금 장은 바로, 작은 그림들은 손을 멈추면 */
function render() {
  showPage();
  clearTimeout(later);
  later = setTimeout(() => { showStrip(); showLooks(); }, 160);
}
function changed() { made = false; render(); remember(); }
function go(i, fromStrip = false) {
  at = Math.max(0, Math.min(slides.length - 1, i));
  showPage();
  follow();
  if (fromStrip) toText();
}
/** 글 칸에서 지금 장의 줄이 보이게 (초점은 안 줌: 휴대폰 자판이 올라옴) */
function toText() {
  if (!slides.length) return;
  const area = $('text');
  const lines = text.split('\n');
  area.scrollTop = Math.max(0, (slides[at].at / Math.max(1, lines.length)) * area.scrollHeight - 30);
}
/** 글 칸의 커서가 있는 장을 보여 줌 */
function followCursor() {
  const line = text.slice(0, $('text').selectionStart).split('\n').length - 1;
  const i = slides.findLastIndex?.((s) => s.at <= line) ?? -1;
  const first = slides.findIndex((s) => s.at === slides[i]?.at); // 나뉜 장이면 그 첫 장
  if (first >= 0 && slides[at]?.at !== slides[first].at) go(first);
}

/* ---------- 고치기 ---------- */
function setText(next) {
  if (Date.now() - typed > PAUSE || !next.trim()) keep(); // 이어서 친 글은 한꺼번에 되돌림. 글이 통째로 없어질 때도 그 앞을 담아 둠
  typed = Date.now();
  text = next;
  sample = '';
  build();
  changed();
}
const PAUSE = 1200; // 밀리초
const keep = () => { bring = null; typed = 0; past = [...past.slice(-49), { text, extras: [...extras], at, theme, sample }]; };
function undo() {
  if (bring) { bring(); bring = null; return; }
  if (!past.length) return;
  ({ text, extras, at, theme, sample } = past.pop());
  typed = 0;
  $('text').value = text;
  build();
  changed();
}
/** 장 옮기기·지우기·넣기는 글을 고쳐서 */
function rewrite(next, place, said) {
  keep();
  const old = extras;
  text = next;
  $('text').value = text;
  extras = old;
  build();
  const i = place === undefined ? at : slides.findIndex((s) => s.at >= place);
  at = i < 0 ? slides.length - 1 : i;
  sample = '';
  changed();
  toText();
  toast(said, true);
}
/** 새 장의 제목과 내용을 골라 두어 바로 덮어쓰게 */
function pickNew() {
  const [area, from] = [$('text'), text.split('\n').slice(0, slides[at].at).join('\n').length];
  const start = text.indexOf('새 장', from);
  area.focus({ preventScroll: true });
  area.setSelectionRange(start, start + 3);
}
function shift(step) {
  const { title, at: line } = slides[at];
  rewrite(movePage(text, line, step), undefined, step < 0 ? '앞으로 옮겼어요' : '뒤로 옮겼어요');
  const list = slides.map((s, i) => [s, i]).filter(([s]) => s.title === title);
  if (list.length) go(list.reduce((a, b) => (Math.abs(b[1] - at - step) < Math.abs(a[1] - at - step) ? b : a))[1], true);
}
function more(values) { extras[at] = { ...extras[at], title: slides[at].title, ...values }; slides[at] = dress({ ...slides[at], kind: slides[at].own }, extras[at]); number(); changed(); }

async function putPhoto(file) {
  if (!file || !slides.length) return;
  const photo = await busy('사진을 여는 중', () => openPhoto(file));
  if (!photo) return;
  keep();
  const fits = WITH_PHOTO.includes(slides[at].kind);
  more({ photo, kind: fits ? slides[at].kind : undefined });
  toast(fits ? '사진을 넣었어요' : `사진 자리가 있는 '${KIND[slides[at].kind]}' 모양으로 바꿨어요`, true);
}
/** 미리보기 위에서 사진을 끌어 자리 옮기기 */
function dragPhoto(e) {
  const photo = slides[at]?.photo;
  if (!photo || !$('view').classList.contains('can-move')) return;
  const box = opsOf(at).find((o) => o.op === 'photo');
  const seen = $('view').getBoundingClientRect();
  const unit = WIDE / seen.width;
  const [x, y] = [(e.clientX - seen.left) * unit, (e.clientY - seen.top) * unit];
  if (!box || x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) return;
  e.preventDefault();
  $('view').setPointerCapture(e.pointerId);
  const scale = Math.max(box.w / photo.width, box.h / photo.height);
  const [rx, ry] = [box.w / 2 / (photo.width * scale), box.h / 2 / (photo.height * scale)];
  const clamp = (v, r) => Math.max(r, Math.min(1 - r, v));
  const from = { x: clamp(photo.spot.x, rx), y: clamp(photo.spot.y, ry) };
  const move = (m) => { photo.spot = { x: clamp(from.x - ((m.clientX - e.clientX) * unit) / (photo.width * scale), rx), y: clamp(from.y - ((m.clientY - e.clientY) * unit) / (photo.height * scale), ry) }; paint($('view'), at, 1440); };
  const end = () => { $('view').removeEventListener('pointermove', move); changed(); };
  $('view').addEventListener('pointermove', move);
  $('view').addEventListener('pointerup', end, { once: true });
  $('view').addEventListener('pointercancel', end, { once: true });
}

/* ---------- 저장 ---------- */
const titleOf = () => slides[0]?.title || '발표 자료';
const stop = () => { let stopped = false; return { stop: () => { stopped = true; }, get on() { return stopped; } }; };
async function savePptx() {
  const files = await busy('파워포인트 파일을 만드는 중', async () => {
    const bytes = await makePptx(slides.map((s, i) => ({ ops: opsOf(i), note: s.note })), THEMES[theme]);
    return [{ name: `${safeName(titleOf())}.pptx`, blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), note: `${slides.length}장. 파워포인트, 한쇼, 구글 슬라이드에서 글과 표를 고칠 수 있어요${slides.some((s) => s.note) ? '. 할 말은 발표자 노트에 들어 있으니 남에게 보낼 때 확인하세요' : ''}` }];
  });
  if (files) { made = true; showResult(files, { save: true }); }
}
/** notes: A4 인쇄물로 (할 말도 함께) */
async function savePdf(which, notes) {
  const flag = stop();
  const list = which === 'this' ? [at] : slides.map((_, i) => i);
  const got = await busy('PDF를 만드는 중', async () => {
    let pages = list.map((i) => flatten(opsOf(i), measure));
    if (notes) pages = handout(pages.map((ops, k) => ({ ops, note: slides[list[k]].note })), measure);
    for (const page of pages) for (const o of page) if (o.op === 'photo') o.jpeg = await cutOut(o);
    return makePdf(pages, titleOf(), (i) => { progress(i / pages.length, `PDF를 만드는 중 ${i + 1}/${pages.length}쪽`); return !flag.on; }, notes ? { page: SHEET } : SIZE).then((made) => made && { made, many: pages.length });
  }, flag);
  if (got) showResult([{ name: `${safeName(titleOf())}${notes ? '_인쇄물' : ''}.pdf`, blob: got.made, note: notes ? `A4 ${got.many}쪽에 ${list.length}장` : `${list.length}장` }], { save: true });
}
async function savePictures(which) {
  const flag = stop();
  const list = which === 'this' ? [at] : slides.map((_, i) => i);
  const files = await busy('그림을 만드는 중', async () => {
    const out = [];
    const canvas = make('canvas');
    for (const i of list) {
      if (flag.on) return null;
      progress(out.length / list.length, `그림을 만드는 중 ${out.length + 1}/${list.length}장`);
      paint(canvas, i, 1920);
      out.push({ name: `${safeName(titleOf())}_${String(i + 1).padStart(2, '0')}.png`, blob: await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); }) });
    }
    return pack(safeName(titleOf()), out);
  }, flag);
  if (files) showResult(files, { save: true });
}
const OTHER = { name: '다른 파일로 저장', button: '저장하기', fields: [
  { name: 'type', type: 'radio', label: '파일', start: 'pdf', options: [['pdf', 'PDF (한 쪽에 한 장)'], ['paper', '인쇄물 PDF (A4에 두 장씩, 할 말도 함께)'], ['png', '그림 (카톡·문자로 보내기)']] },
  { name: 'which', type: 'radio', label: '장', start: 'all', options: [['all', '모든 장'], ['this', '지금 보는 장만']] },
] };
const SHOW = { name: '발표하기', hint: '화면을 누르면 다음 장으로 가요. 컴퓨터는 화살표 키도 돼요', button: '시작하기', fields: [
  { name: 'how', type: 'radio', label: '무엇을 볼까요', start: 'show', options: [['show', '화면 가득 보여 주기'], ['practice', '연습하기 (할 말과 시간이 보여요)']] },
  { name: 'from', type: 'radio', label: '어디부터', start: 'first', options: [['first', '첫 장부터'], ['this', '지금 보는 장부터']] },
] };
function present({ how, from }) {
  openStage({
    count: slides.length, at: from === 'this' ? at : 0, practice: how === 'practice',
    paint: (canvas, i) => paint(canvas, i, Math.min(2560, Math.max(960, Math.min(innerWidth, (innerHeight * 16) / 9) * (devicePixelRatio || 1)))),
    noteOf: (i) => slides[i].note, titleOf: (i) => slides[i].title,
    onClose: (i, took) => { go(i); if (took) toast(`연습한 시간은 ${took}이에요`, false, 6000); },
  });
}
const AI = { name: 'AI에게 시킬 말 만들기', hint: '만든 말을 챗GPT·제미나이·클로드에 붙여 넣고, 받은 답을 여기에 붙여 넣으세요', button: '복사하기', fields: [
  { name: 'topic', type: 'text', label: '무엇을 발표하나요', start: '', placeholder: '예: 급식 잔반 줄이기', need: '무엇을 발표하는지 적어 주세요' },
  { name: 'who', type: 'text', label: '누가 듣나요 (안 적어도 돼요)', start: '', placeholder: '예: 5학년 친구들' },
  { name: 'pages', type: 'select', label: '몇 장', start: '8', options: [['5', '5장'], ['8', '8장'], ['12', '12장'], ['16', '16장']] },
] };
function giveAi(values) {
  $('aiText').value = promptOf(values);
  markAi(false);
  $('aiBox').showModal();
  copyAi();
}
/** 지금 할 일 하나만 빨갛게: 복사 → 답 붙여 넣기 */
function markAi(copied) {
  $('aiCopy').textContent = copied ? '복사했어요. 다시 복사하기' : '시킬 말 복사하기';
  $('aiCopy').classList.toggle('pt-main', !copied);
  $('aiGo').classList.toggle('pt-main', copied);
}
async function copyAi() {
  const ok = await navigator.clipboard?.writeText($('aiText').value).then(() => true, () => false);
  if (!ok) $('aiText').select();
  markAi(ok || document.execCommand('copy'));
}

/* ---------- 이어서 하기 ---------- */
const WORKS = 3; // 남겨 두는 작품 수. 새로 시작해도 앞의 것이 덮이지 않게
const works = async () => (await store.get('list')) ?? [];
const keepWork = async (work) => store.put({ list: [work, ...(await works()).filter((w) => w.id !== work.id)].slice(0, WORKS) });
const nameOf = (work) => `${readSlides(work.text)[0]?.title.slice(0, 20) ?? ''} (${dayOf(work.when)})`;
let saving = 0;
function remember() {
  clearTimeout(saving);
  saving = setTimeout(() => {
    if (sample || !text.trim()) return;
    keepWork({ id, text, theme, big, at, when: Date.now(), extras: extras.map(({ title, kind, photo }) => ({ title, kind, photo: photo && { ...photo, image: undefined } })) });
  }, 500);
}
async function showLast() {
  const [kept, ...olds] = await works();
  $('last').hidden = $('lastNote').hidden = !kept;
  if (kept) $('lastName').textContent = nameOf(kept);
  $('last').onclick = () => openLast(kept);
  $('olds').hidden = !olds.length;
  $('oldList').replaceChildren(...olds.map((w) => make('button', { type: 'button', textContent: nameOf(w), onclick: () => openLast(w) })));
}
async function openLast(kept) {
  const photos = await busy('여는 중', () => Promise.all(kept.extras.map((x) => (x.photo ? wake(x.photo).catch(() => undefined) : undefined))));
  begin(kept.text, { id: kept.id, theme: kept.theme, big: kept.big, extras: kept.extras.map((x, i) => ({ ...x, photo: photos?.[i] })), at: kept.at });
}

/* ---------- 시작 ---------- */
function begin(next, more = {}) {
  [text, theme, extras, at, past, bring, typed] = [next, more.theme ?? theme, more.extras ?? [], more.at ?? 0, [], null, 0];
  id = more.id ?? Date.now();
  sample = more.sample ?? '';
  big = more.big ?? 1;
  $('big').value = big;
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('text').value = text;
  build();
  render();
  made = true;
  document.querySelector('.sl').scrollIntoView({ block: 'start' });
  if (!text) $('text').focus();
}
async function openText(file) {
  const got = await busy('파일을 여는 중', () => readFile(file));
  if (got === undefined) return;
  if (!got?.trim()) { toast('워드(docx)와 메모장(txt) 파일만 열 수 있어요. 한글·PDF는 글을 복사해 붙여 넣어 주세요', false, 9000); return; }
  begin(got.trim());
  remember();
  toast(`'${file.name}'에서 ${slides.length}장을 만들었어요`);
}
const pickText = () => $('file').click();
function goHome() { $('start').hidden = false; $('work').hidden = $('bar').hidden = true; showLast(); $('start').scrollIntoView({ block: 'start' }); }

$('paste').addEventListener('click', () => begin(''));
$('openFile').addEventListener('click', pickText);
$('askAi').addEventListener('click', () => askOptions(AI, giveAi));
$('aiCopy').addEventListener('click', copyAi);
$('aiClose').addEventListener('click', () => $('aiBox').close());
$('aiGo').addEventListener('click', () => { $('aiBox').close(); begin(''); });
$('forget').addEventListener('click', async () => { const list = await works(); await store.clear(); showLast(); bring = async () => { await store.put({ list }); showLast(); }; toast('지난번 것들을 지웠어요', true); });
for (const b of document.querySelectorAll('[data-sample]')) b.addEventListener('click', () => { const s = SAMPLES[b.dataset.sample]; begin(s.text, { theme: s.theme, sample: b.dataset.sample }); toast("보기 글이에요. 조금씩 고쳐도 되고, '지우고 내 글 넣기'를 눌러도 돼요", false, 6000); });
$('file').addEventListener('change', () => { const [f] = $('file').files; $('file').value = ''; if (f) openText(f); });
$('photoFile').addEventListener('change', () => { const [f] = $('photoFile').files; $('photoFile').value = ''; putPhoto(f); });

$('text').addEventListener('input', () => { setText($('text').value); followCursor(); });
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => { keep(); [$('text').value, text, sample] = ['', '', '']; build(); changed(); $('text').focus(); toast('글을 지웠어요. 내 글을 붙여 넣으세요', true); });
for (const type of ['click', 'keyup']) $('text').addEventListener(type, followCursor);
$('text').addEventListener('paste', (e) => { const photo = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/')); if (photo && !e.clipboardData.getData('text')) { e.preventDefault(); putPhoto(photo); } });
$('big').addEventListener('change', () => { big = Number($('big').value); changed(); });
$('prev').addEventListener('click', () => go(at - 1, true));
$('next').addEventListener('click', () => go(at + 1, true));
$('kind').addEventListener('change', () => { keep(); more({ kind: $('kind').value === slides[at].own ? undefined : $('kind').value }); });
$('pickPhoto').addEventListener('click', () => $('photoFile').click());
$('dropPhoto').addEventListener('click', () => { keep(); more({ photo: undefined, kind: undefined }); toast('사진을 뺐어요', true); });
$('add').addEventListener('click', () => { const line = slides[at].at; rewrite(addPage(text, line), line + 1, '뒤에 새 장을 넣었어요. 글 칸에서 고치세요'); if (!touch) pickNew(); });
$('up').addEventListener('click', () => shift(-1));
$('down').addEventListener('click', () => shift(1));
$('remove').addEventListener('click', () => { const line = slides[at].at; rewrite(dropPage(text, line), line, '이 장을 지웠어요'); });
$('view').addEventListener('pointerdown', dragPhoto);
$('home').addEventListener('click', goHome);
$('save').addEventListener('click', savePptx);
$('other').addEventListener('click', () => askOptions(OTHER, ({ type, which }) => (type === 'png' ? savePictures(which) : savePdf(which, type === 'paper'))));
$('show').addEventListener('click', () => askOptions(SHOW, present));
const root = document.querySelector('.sl');
root.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
root.addEventListener('drop', (e) => {
  const [f] = e.dataTransfer?.files ?? [];
  if (!f) return;
  e.preventDefault();
  if (f.type.startsWith('image/') && !$('work').hidden) putPhoto(f); else openText(f);
});
addEventListener('beforeunload', (e) => { if (!made && !sample && text.trim() && !$('work').hidden) { remember(); e.preventDefault(); } });
setupStage();
setupUi({ undo });
showLast();
