// 이력서·자기소개서 화면. 적는 칸은 form.js, 종이는 layout.js, 셈은 model.js
import { drawPage, firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { docxFile, esc } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawForm } from './form.js';
import { layout } from './layout.js';
import { clean, doubts, hasResume, isFilled, leaks, newDoc, toPaper, usualPart } from './model.js';
import { crop, openPhoto } from './photo.js';
import { SAMPLE } from './sample.js';
import { wordBody } from './word.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const box = shelf('fl-resume', 'resumes');
const measure = measurer();
const wide = matchMedia('(min-width:1000px)');

/* ---------- 이력서 여럿 ---------- */
let all = []; // [{ id, at, doc }] 최근 것이 앞
let now = null; // 지금 쓰는 것
let form = null;
const isBlank = ({ doc }) => !doc.photo && !['name', 'goal', 'birth', 'phone', 'email', 'address', 'army', 'about'].some((k) => doc[k].trim()) && !['schools', 'jobs', 'papers', 'others', 'essays'].some((k) => doc[k].some(isFilled));
const kindOf = (doc) => (usualPart(doc) === 'essay' ? '자기소개서' : '이력서');
const titleOf = ({ doc }) => `${doc.goal.trim() || doc.name.trim() || '새'} ${kindOf(doc)}`;
let keepTimer;
let told = false;
const keep = async () => {
  clearTimeout(keepTimer);
  const ok = await box.put({ all: all.filter((r) => !isBlank(r) && !r.sample) });
  if (!ok && !told) { told = true; toast("이 브라우저에는 저장이 안 돼요. 나가기 전에 '복사·추가 → 다른 기기로 옮기기'로 받아 두세요", false, 12000); }
};
const keepSoon = () => { clearTimeout(keepTimer); keepTimer = setTimeout(keep, 500); };

function drawWhich() {
  $('which').replaceChildren(...all.map((r) => new Option(`${titleOf(r)}${r.sample ? ' (예시)' : ''}`, r.id, false, r === now)));
}
function start(doc, { open = 'basic', sample = false } = {}) {
  const item = { id: crypto.randomUUID?.() ?? String(Math.random()), at: Date.now(), doc, ...(sample && { sample }) };
  all = [item, ...all.filter((r) => !r.sample && !isBlank(r))];
  show(item, open);
}
let undo = null;
function show(item, open = 'basic') {
  now = item;
  $('start').hidden = true;
  $('work').hidden = false;
  root.classList.remove('is-looking');
  $('look').textContent = '미리 보기';
  drawWhich();
  form = drawForm($('form'), now.doc, open, { change: changed, photo: () => $('photoFile').click(), opened(key) { shown = key === 'essays' ? pagesNow.essayAt : 0; drawTurn(); }, gone(back) { undo = back; toast('지웠어요', true); } });
  drawLooks();
  drawPaper();
  root.scrollIntoView({ block: 'start' });
}
function changed() {
  delete now.sample; // 예시를 고치면 내 것으로 남김
  now.at = Date.now();
  const option = [...$('which').options].find((o) => o.value === now.id);
  if (option) option.textContent = titleOf(now);
  drawSoon();
  keepSoon();
}

/* ---------- 종이 ---------- */
function drawLooks() {
  for (const b of document.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String(b.dataset.look === now.doc.look));
  $('color').value = now.doc.color;
}
for (const b of document.querySelectorAll('[data-look]')) {
  b.addEventListener('click', () => {
    const { doc } = now;
    if (doc.look === b.dataset.look) return;
    doc.look = b.dataset.look;
    doc.sign = document.querySelector('.rs-form [name=sign]').checked = doc.look === 'table'; // 서명 줄은 표 이력서의 관례
    drawLooks();
    changed();
  });
}
$('color').addEventListener('change', () => { now.doc.color = $('color').value; changed(); });
const faces = new Map(); // 사진 글 → 그림
async function faceOf(doc) {
  if (!doc.photo) return {};
  if (!faces.has(doc.photo)) { const image = new Image(); image.src = doc.photo; await image.decode(); faces.clear(); faces.set(doc.photo, { image, jpeg: Uint8Array.from(atob(doc.photo.split(',')[1]), (c) => c.charCodeAt(0)) }); }
  return faces.get(doc.photo);
}
async function pagesOf(options) {
  const d = toPaper(now.doc, options);
  return layout(d, { measure, ...await faceOf(d) });
}
let drawTimer = 0;
/** 쉬지 않고 적는 동안에도 0.25초마다 그림 */
const drawSoon = () => { drawTimer ||= setTimeout(() => { drawTimer = 0; drawPaper(); }, 250); };
let turnNo = 0;
async function drawPaper() {
  if (!wide.matches && !root.classList.contains('is-looking')) return;
  const mine = ++turnNo;
  const pages = await pagesOf();
  if (mine !== turnNo) return;
  pagesNow = pages;
  const scale = Math.min(2, window.devicePixelRatio || 1) * 1.1;
  $('paper').replaceChildren(...pages.map((ops, i) => { const canvas = document.createElement('canvas'); drawPage(ops, canvas, scale); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `${pages.length}쪽 가운데 ${i + 1}쪽`); return canvas; }));
  drawTurn();
}
/** 컴퓨터에서는 한 쪽씩: 칸이 길어져도 종이가 늘 옆에 보이게 */
let pagesNow = [];
let shown = 0;
function drawTurn() {
  const sheets = [...$('paper').children];
  shown = Math.max(0, Math.min(shown, sheets.length - 1));
  sheets.forEach((c, i) => c.classList.toggle('is-on', i === shown));
  $('turn').hidden = sheets.length < 2;
  $('turnNow').textContent = `${shown + 1} / ${sheets.length}쪽`;
  $('before').disabled = shown === 0;
  $('after').disabled = shown === sheets.length - 1;
}

/* ---------- 저장 ---------- */
const TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const picture = (ops) => new Promise((ok) => { const canvas = document.createElement('canvas'); drawPage(ops, canvas, 200 / 72); canvas.toBlob(ok, 'image/jpeg', 0.92); });

async function makeFiles({ type, name, ...options }) {
  const file = safeName(name);
  if (type === 'docx') {
    const d = toPaper(now.doc, options);
    const { jpeg } = d.resume ? await faceOf(d) : {};
    return [{ name: `${file}.docx`, blob: new Blob([await docxFile(wordBody(d, esc, { hasPhoto: Boolean(jpeg) }), jpeg ? [jpeg] : [])], { type: TYPES.docx }), note: '워드나 한글에서 열어 고칠 수 있어요' }];
  }
  const pages = await pagesOf(options);
  if (type === 'jpg') return Promise.all(pages.map(async (ops, i) => ({ name: pages.length > 1 ? `${file}_${i + 1}.jpg` : `${file}.jpg`, blob: await picture(ops) })));
  const blob = await makePdf(pages, name, (i) => { progress((i + 1) / pages.length); });
  return [{ name: `${file}.pdf`, blob, look: await firstLook(pages), note: `${pages.length}쪽` }];
}
const fileName = (doc, part) => [part === 'essay' ? '자기소개서' : '이력서', doc.name.trim(), doc.goal.trim()].filter(Boolean).join('_');
/** 다른 기기에서 이어 쓸 파일 */
const carry = () => showResult([{ name: `${safeName(fileName(now.doc, usualPart(now.doc)))}.json`, blob: new Blob([JSON.stringify({ app: 'fl-resume', doc: now.doc })], { type: 'application/json' }), note: "다른 기기에서 이 페이지를 열고 '다른 기기에서 가져온 파일 열기'로 고르세요" }], { save: true });

function askSave() {
  const { doc } = now;
  const essays = doc.essays.some((e) => e.text.trim());
  if (!essays && isBlank({ doc: { ...doc, essays: [] } })) { toast('아직 적은 것이 없어요. 이름부터 적어 보세요'); form.show('basic'); return; }
  const both = essays && Boolean(hasResume(doc) || doc.name.trim());
  const part = both ? doc.part || usualPart(doc) : essays ? 'essay' : 'resume';
  const odd = doubts(doc);
  const left = leaks(doc);
  askOptions({
    name: '어떻게 저장할까요?',
    hint: odd.length ? `확인해 보세요 (그대로 저장해도 돼요)\n${odd.map((t) => `· ${t}`).join('\n')}` : '',
    button: '저장하기',
    fields: [
      { name: 'type', type: 'radio', label: '파일 종류', start: 'pdf', options: [['pdf', 'PDF (낼 때)'], ['docx', '워드 (한글에서도 열어 고칠 때)'], ['jpg', '사진 (JPG)']] },
      ...(both ? [{ name: 'part', type: 'radio', label: '넣을 것', start: part, options: [['all', '이력서와 자기소개서'], ['resume', '이력서만'], ['essay', '자기소개서만']] }] : []),
      { name: 'hide', type: 'check', label: '블라인드 채용용 (사진·생년월일·주소·학교 이름 빼기)', start: false },
      ...(left.length ? [{ name: 'mask', type: 'radio', label: `글 속에 학교 이름이 있어요: ${left.join(', ')}`, start: 'yes', when: ({ hide }) => hide, options: [['yes', '○○로 가리기'], ['no', '그대로 두기']] }] : []),
      { name: 'name', type: 'text', label: '파일 이름', start: fileName(doc, part), need: '파일 이름을 적어 주세요' },
    ],
  }, async (v) => {
    const chosen = v.part ?? part;
    if (both) { doc.part = chosen; keepSoon(); }
    const name = (v.name === fileName(doc, part) ? fileName(doc, chosen) : v.name) + (v.hide ? '_블라인드' : ''); // 손대지 않은 이름은 고른 것에 맞춤
    const files = await busy('만드는 중이에요', () => makeFiles({ type: v.type, name, part: chosen, hide: v.hide, mask: v.mask !== 'no' }));
    if (files) showResult(files, { save: true });
  });
}

/* ---------- 단추 ---------- */
setupUi({ undo() { undo?.(); undo = null; } });
$('write').addEventListener('click', () => start(newDoc()));
$('essay').addEventListener('click', () => start({ ...newDoc(), essays: [{ ask: '지원 동기', text: '', limit: '' }] }, { open: 'essays' }));
$('sample').addEventListener('click', () => start(clean(SAMPLE), { sample: true }));
$('last').addEventListener('click', () => show(all[0]));
$('open').addEventListener('click', () => $('docFile').click());
$('docFile').addEventListener('change', async () => {
  const [file] = $('docFile').files;
  $('docFile').value = '';
  if (!file) return;
  let raw = null;
  try { raw = JSON.parse(await file.text()); } catch { /* 아래에서 알림 */ }
  if (raw?.app !== 'fl-resume') { toast("여기서 '다른 기기로 옮기기'로 저장한 파일(.json)만 열 수 있어요", false, 8000); return; }
  start(clean(raw.doc));
  keep();
});
$('photoFile').addEventListener('change', async () => {
  const [file] = $('photoFile').files;
  $('photoFile').value = '';
  if (!file) return;
  try { const photo = await crop(await openPhoto(file)); if (photo) { now.doc.photo = photo; form.drawFace(); changed(); } } catch (e) { toast(reason(e), false, 7000); }
});
$('which').addEventListener('change', () => { keep(); show(all.find((r) => r.id === $('which').value)); });
$('save').addEventListener('click', askSave);
$('before').addEventListener('click', () => { shown -= 1; drawTurn(); });
$('after').addEventListener('click', () => { shown += 1; drawTurn(); });
$('look').addEventListener('click', () => {
  const on = root.classList.toggle('is-looking');
  $('look').textContent = on ? '고치기' : '미리 보기';
  if (on) drawPaper();
  root.scrollIntoView({ block: 'start' });
});
wide.addEventListener('change', () => { if (now) drawPaper(); });
$('more').addEventListener('click', () => { $('removeName').textContent = titleOf(now); $('moreBox').showModal(); });
$('moreClose').addEventListener('click', () => $('moreBox').close());
const inMore = (id, run) => $(id).addEventListener('click', () => { $('moreBox').close(); run(); });
inMore('copy', () => { const { goal } = now.doc; start({ ...structuredClone(now.doc), goal: '' }); $('form').querySelector('[data-key=goal]').focus(); keep(); toast(goal ? `복사했어요. 글 속에 '${goal.trim()}' 이야기가 남아 있지 않은지도 보세요` : '복사했어요. 지원할 회사부터 적으세요', false, 7000); });
inMore('carry', carry);
inMore('fresh', () => { keep(); start({ ...newDoc(), look: now.doc.look, color: now.doc.color, sign: now.doc.look === 'table' }); });
inMore('remove', () => askOptions({ name: `'${titleOf(now)}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, () => { all = all.filter((r) => r !== now); keep(); if (all.length) show(all[0]); else goHome(); }));
inMore('home', () => { keep(); goHome(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && now) keep(); });

/* ---------- 첫 화면 ---------- */
history.scrollRestoration = 'manual'; // 새로고침하면 설명 글이 아니라 '이어 쓰기'부터 보이게
function goHome() {
  all = all.filter((r) => !isBlank(r) && !r.sample).sort((a, b) => b.at - a.at);
  now = null;
  $('work').hidden = true;
  $('start').hidden = false;
  $('last').hidden = !all.length;
  if (all.length) $('lastName').textContent = `${titleOf(all[0])}, ${dayOf(all[0].at)}${all.length > 1 ? ` · 모두 ${all.length}개` : ''}`;
}
box.get('all').then((saved) => {
  if (now) return; // 그사이 이미 쓰기 시작함
  all = (Array.isArray(saved) ? saved : []).map((r) => ({ ...r, doc: clean(r.doc) }));
  goHome();
}).finally(() => root.classList.add('is-ready'));
