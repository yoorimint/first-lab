// 화면 묶기: 쓰기(화면·종이) → 폰트 만들기 → 써 보기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { guessCorners, openPhoto, straighten } from '../../photo/js/scan.js';
import { PEN, buildFont, check } from './build.js';
import { PAPERS, SHAPES, drawCard } from './card.js';
import { MORE, TO_WRITE } from './hangul.js';
import { drawStrokes, setupPad } from './pad.js';
import { readPaper } from './paper.js';
import { load, save } from './store.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const touch = matchMedia('(pointer:coarse)').matches;
const HELLO = '오늘도 좋은 하루 보내세요!\n내 글씨로 쓴 편지, 어때요?';
const fresh = () => ({ letters: {}, pen: 'normal', real: 0, name: '내 손글씨' }); // real: 종이에서 잰 펜 굵기
let work = load() ?? fresh();
let list = TO_WRITE;  // 지금 쓰는 묶음
let now = 0;
let single = false;   // 한 글자만 고치는 중
let warned = '';      // 한 번 알려 준 글자는 그대로 넘어가게
let family = '';      // 화면에 올린 폰트 이름
let file = null;      // 만든 TTF 바이트
let stale = true;     // 다시 만들어야 하나

const keep = () => { if (!save(work)) toast('저장 공간이 모자라 쓴 글자를 남겨 두지 못해요. 창을 닫기 전에 폰트를 받아 주세요', false, 7000); };
const isDone = () => TO_WRITE.every((c) => work.letters[c]);

function view(id) {
  for (const s of ['start', 'write', 'result']) $(s).hidden = s !== id;
  $('bar').hidden = id !== 'result';
  root.classList.toggle('has-pages', id !== 'start');
  if (id !== 'start') root.scrollIntoView({ block: 'start' });
}

/* ---------- 쓰기 ---------- */
const pad = setupPad($('pad'), () => {
  const empty = !pad?.strokes.length;
  $('undoStroke').disabled = $('clearPad').disabled = $('nextLetter').disabled = empty;
});

const thumbs = new Map(); // 글자 → 단추
function thumb(text, press) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 88, height: 88 });
  const button = Object.assign(document.createElement('button'), { type: 'button', onclick: press });
  button.append(canvas);
  drawThumb(button, text);
  return button;
}
function drawThumb(button, text) {
  const letter = work.letters[text];
  const canvas = button.firstChild;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (letter) drawStrokes(ctx, letter.strokes, canvas.width, { pen: 30 });
  else { Object.assign(ctx, { font: '46px sans-serif', fillStyle: '#aab1c0', textAlign: 'center' }); ctx.fillText(text, 44, 60); }
  button.setAttribute('aria-label', `${text} ${letter ? '다시 쓰기' : '쓰기'}`);
}

function openPad(letters, at = 0, only = false) {
  [list, single] = [letters, only];
  view('write');
  thumbs.clear();
  $('strip').hidden = only;
  $('strip').replaceChildren(...list.map((c, i) => { const b = thumb(c, () => { keepLetter(); go(i); }); thumbs.set(c, b); return b; }));
  $('leavePad').hidden = !isDone();
  go(at);
}

function go(i) {
  now = i;
  const text = list[now];
  $('nowAsk').replaceChildren(Object.assign(document.createElement('b'), { textContent: text }), ' 쓰기');
  $('nowCount').textContent = single ? '' : `${now + 1} / ${list.length}`;
  const left = list.filter((c) => c !== text && !work.letters[c]).length;
  $('nextLetter').textContent = single ? '고쳤어요' : left ? '다음 글자' : '폰트 만들기';
  warned = '';
  pad.open(text, work.letters[text]?.strokes);
  for (const [c, b] of thumbs) b.toggleAttribute('aria-current', c === text);
  const b = thumbs.get(text);
  if (b) $('strip').scrollTo({ left: b.offsetLeft - $('strip').clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' });
}

/** 칸에 쓴 것을 담아 둠. 바뀐 것이 없으면 그대로 */
function keepLetter() {
  const text = list[now];
  const old = work.letters[text];
  const strokes = pad.strokes;
  if (!strokes.length || (old && old.strokes.length === strokes.length && old.strokes.every((s, i) => s === strokes[i]))) return;
  work.letters[text] = { strokes, inOrder: true };
  stale = true;
  keep();
  if (thumbs.has(text)) drawThumb(thumbs.get(text), text);
}

function next() {
  const text = list[now];
  const strokes = pad.strokes;
  if (!strokes.length) return;
  const { missing, odd } = check(text, { strokes, inOrder: true });
  if ((missing.length || odd) && warned !== text) {
    warned = text;
    toast(missing.length ? `'${text}'에서 ${missing.join(', ')}이(가) 안 보여요. 빠뜨렸으면 더 쓰고, 맞으면 한 번 더 누르세요` : `'${text}'(으)로 안 보여요. 잘못 썼으면 다시 쓰고, 맞으면 한 번 더 누르세요`, false, 7000);
    return;
  }
  keepLetter();
  const later = [...list.keys()].map((k) => (now + 1 + k) % list.length).find((k) => !work.letters[list[k]]);
  if (single || later === undefined) { finish(); return; }
  go(later);
}

/** 다 썼으면 폰트로, 아니면 못 쓴 글자로. 숫자·영어를 쓰고 왔으면 보기 글에 바로 보여 줌 */
function finish() {
  if (isDone()) {
    const added = list === TO_WRITE || single ? '' : list.filter((c) => work.letters[c]).join('');
    if (added && !$('tryText').value.includes(added)) $('tryText').value = `${added}\n${$('tryText').value}`;
    openResult();
    return;
  }
  openPad(TO_WRITE, TO_WRITE.findIndex((c) => !work.letters[c]));
}

/* ---------- 종이 ---------- */
const tooOdd = ({ odd }) => odd.length > TO_WRITE.length * 0.6;
const pixelsOf = (canvas, cut = 0) => { const [width, height] = [canvas.width - cut * 2, canvas.height - cut * 2]; return { data: canvas.getContext('2d').getImageData(cut, cut, width, height).data, width, height }; };

/** 사진 그대로, 그리고 책상까지 찍혔으면 종이만 펴서 읽고 나은 쪽 → { letters, pen, odd: 다시 볼 글자 } 또는 null */
function readTurned(photo) {
  const images = [pixelsOf(photo)];
  const { kind, corners } = guessCorners(photo);
  if (kind !== 'none') { const { canvas } = straighten(photo, corners, false); images.push(pixelsOf(canvas, Math.round(canvas.width * 0.015))); } // 종이 가장자리 그림자는 뺌
  return images.map((image) => readPaper(image, TO_WRITE)).filter(Boolean)
    .map((found) => ({ ...found, odd: TO_WRITE.filter((c) => { const { missing, odd } = check(c, found.letters[c]); return odd || missing.length; }) }))
    .sort((a, b) => a.odd.length - b.odd.length)[0] ?? null;
}

async function takePhoto(photoFile) {
  $('paperGuide').close();
  const got = await busy('사진에서 글자를 찾는 중', async () => {
    let best = null;
    for (const [i, turn] of [0, 1, 3, 2].entries()) { // 위에서 내려 찍으면 사진이 눕거나 뒤집혀 저장되기도 함
      const found = readTurned(await openPhoto(photoFile, { turn }));
      if (found && (!best || found.odd.length < best.odd.length)) best = found;
      if (best && !tooOdd(best)) break;
      progress((i + 1) / 4);
      await new Promise((ok) => { setTimeout(ok); });
    }
    if (!best) throw new Error('28자를 찾지 못했어요. 한 줄에 7자씩 네 줄로, 글자 사이를 더 띄워서 써 주세요');
    return best;
  });
  if (!got) return;
  if (tooOdd(got)) { toast('글자를 제대로 나누지 못했어요. 28자가 차례대로 있는지, 글자끼리 붙지 않았는지 보고 다시 찍어 주세요', false, 9000); return; }
  work = { ...work, letters: { ...work.letters, ...got.letters }, pen: 'real', real: got.pen };
  stale = true;
  keep();
  await openResult();
  openLetters(got.odd, true);
}

/* ---------- 폰트 ---------- */
const radius = () => (work.pen === 'real' ? work.real : PEN[work.pen]);

async function make() {
  if (!stale) return true;
  const done = await busy('폰트를 만드는 중', async () => {
    file = await buildFont(work.letters, { family: work.name, pen: radius() }, (r) => progress(r));
    const face = new FontFace(`HandFont${Date.now()}`, file.buffer);
    await face.load();
    for (const old of [...document.fonts]) if (old.family.includes('HandFont')) document.fonts.delete(old);
    document.fonts.add(face);
    family = face.family.replace(/"/g, '');
    $('tryText').style.fontFamily = `"${family}", "IBM Plex Sans KR", sans-serif`;
    return true;
  });
  if (done) stale = false;
  return !!done;
}

function drawPens() {
  const names = { ...(work.real ? { real: '종이 그대로' } : {}), thin: '얇게', normal: '보통', bold: '굵게' };
  $('pens').replaceChildren(...Object.entries(names).map(([key, text]) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: async () => { work.pen = key; stale = true; keep(); drawPens(); await make(); } });
    b.setAttribute('aria-pressed', work.pen === key);
    return b;
  }));
}

async function openResult() {
  if (!await make()) return;
  view('result');
  if (!$('tryText').value) $('tryText').value = work.text ?? HELLO;
  drawPens();
}

/** 쓴 글자를 한눈에. odd: 다시 볼 글자, read: 방금 사진에서 읽었나 */
function openLetters(odd = [], read = false) {
  const all = [...TO_WRITE, ...Object.values(MORE).flatMap((m) => m.list).filter((c) => work.letters[c])];
  $('lettersTitle').textContent = odd.length ? '글자가 맞는지 봐 주세요' : read ? '28자를 모두 찾았어요' : '고칠 글자를 누르세요';
  $('lettersHint').textContent = odd.length ? `노란 ${odd.length}자는 잘못 읽었을 수 있어요. 이상한 글자를 누르면 화면에 다시 쓸 수 있어요.` : `${read ? '마음에 안 드는 글자가 있으면 누르세요. ' : ''}누른 글자만 다시 쓸 수 있고, 같은 자음·모음이 들어간 다른 글자도 함께 바뀌어요.`;
  $('grid').replaceChildren(...all.map((c) => {
    const b = thumb(c, () => { $('letters').close(); openPad([c], 0, true); });
    b.append(Object.assign(document.createElement('span'), { textContent: c }));
    b.classList.toggle('is-odd', odd.includes(c));
    return b;
  }));
  $('letters').showModal();
}

const HOW_TO_USE = touch
  ? '컴퓨터로 보내 설치하면 한글·워드에서 쓸 수 있어요. 아이폰은 카카오톡 글씨체로도 쓸 수 있어요(방법은 아래 설명). 갤럭시에서는 \'이 글을 사진으로 저장\'이 쉬워요'
  : '받은 파일을 두 번 누르고 \'설치\'를 누르세요. 한글·워드를 껐다 켜면 글꼴 목록에 나와요';
const fontFile = () => ({ name: `${safeName(work.name)}.ttf`, blob: new Blob([file], { type: 'font/ttf' }), note: HOW_TO_USE });

function askName() {
  const rest = MORE.digit.list.some((c) => !work.letters[c]) ? ' 숫자는 아직 안 써서 기본 글꼴로 나와요.' : '';
  askOptions({ name: '폰트 이름', hint: `글꼴 목록에 이 이름으로 나와요.${rest}`, button: '폰트 만들기', fields: [{ name: 'name', type: 'text', label: '이름', start: work.name, need: '이름을 적어 주세요' }] }, async ({ name }) => {
    if (name.trim() !== work.name) { work.name = name.trim().slice(0, 30); stale = true; keep(); }
    if (await make()) showResult([fontFile()]);
  });
}

const pick = (name, label, all, first) => ({ name, type: 'radio', label, start: all[work[name]] ? work[name] : first, options: Object.entries(all).map(([k, [text]]) => [k, text]) });

function askCard() {
  if (!$('tryText').value.trim()) { toast('위 칸에 글을 먼저 써 주세요'); $('tryText').focus(); return; }
  askOptions({ name: '사진으로 저장', hint: '폰트를 깔지 않아도 카톡이나 인스타그램에 올릴 수 있어요.', button: '사진 만들기', fields: [pick('shape', '모양', SHAPES, 'fit'), pick('paper', '종이', PAPERS, 'white')] }, async ({ paper, shape }) => {
    Object.assign(work, { paper, shape }); // 다음에도 같은 것으로
    keep();
    const blob = await busy('사진을 만드는 중', () => drawCard($('tryText').value, family, paper, shape));
    if (blob) showResult([{ name: `${safeName(work.name)}_편지.png`, blob }]);
  });
}

/* ---------- 첫 화면 ---------- */
function drawStart() {
  const count = TO_WRITE.filter((c) => work.letters[c]).length;
  const half = count > 0 && count < TO_WRITE.length;
  $('startTitle').textContent = half ? `이어서 쓰기 (${count} / ${TO_WRITE.length})` : '화면에 손으로 쓰기';
  $('openFont').hidden = !isDone();
  view('start');
}

/** 만들어 둔 것이 있으면 지워도 되는지 물어봄 */
function renew(run) {
  if (!isDone()) { run(); return; }
  askOptions({ name: '새 폰트를 만들까요?', hint: '지금 있는 글씨는 이 기기에서 지워져요. 필요하면 폰트 파일을 먼저 받아 두세요.', button: '새로 만들기' }, () => { work = fresh(); stale = true; keep(); $('tryText').value = ''; run(); });
}

setupUi({ close() {} });
$('startPad').addEventListener('click', () => renew(() => openPad(TO_WRITE, Math.max(0, TO_WRITE.findIndex((c) => !work.letters[c])))));
$('startPaper').addEventListener('click', () => renew(() => $('paperGuide').showModal()));
$('openFont').addEventListener('click', openResult);
$('undoStroke').addEventListener('click', () => pad.undo());
$('clearPad').addEventListener('click', () => pad.clear());
$('nextLetter').addEventListener('click', next);
$('leavePad').addEventListener('click', () => { keepLetter(); finish(); });
$('fixLetters').addEventListener('click', () => openLetters());
$('closeLetters').addEventListener('click', () => $('letters').close());
$('startOver').addEventListener('click', () => renew(drawStart));
$('addMore').addEventListener('click', () => {
  const left = (key) => MORE[key].list.filter((c) => work.letters[c]).length;
  askOptions({ name: '무엇을 더 쓸까요?', hint: '안 쓴 숫자와 영어는 기기에 있는 기본 글꼴로 나와요.', button: '쓰러 가기', fields: [{ name: 'kind', type: 'radio', label: '묶음', start: 'digit', options: Object.entries(MORE).map(([k, m]) => [k, `${m.name} ${m.list.length}자${left(k) ? ` (${left(k)}자 씀)` : ''}`]) }] }, ({ kind }) => openPad(MORE[kind].list, Math.max(0, MORE[kind].list.findIndex((c) => !work.letters[c]))));
});
$('saveFont').addEventListener('click', askName);
$('saveCard').addEventListener('click', askCard);
$('tryText').addEventListener('focus', () => { if ($('tryText').value === HELLO) $('tryText').select(); }); // 보기 글은 바로 덮어쓰게
$('tryText').addEventListener('input', () => { work.text = $('tryText').value; keep(); });
$('paperSample').textContent = TO_WRITE.join('').replace(/.{7}/g, '$&\n').trim();
$('takeShot').hidden = !touch;
$('pickShot').classList.toggle('pt-main', !touch);
$('takeShot').addEventListener('click', () => $('shot').click());
$('pickShot').addEventListener('click', () => $('album').click());
$('closePaper').addEventListener('click', () => $('paperGuide').close());
for (const id of ['shot', 'album']) $(id).addEventListener('change', (e) => { const [one] = e.target.files; e.target.value = ''; if (one) takePhoto(one); });
document.addEventListener('keydown', (e) => {
  if ($('write').hidden || document.querySelector('dialog[open]') || e.target.closest?.('button,input,textarea')) return;
  if (e.key === 'Enter') next(); else if (e.key === 'Backspace') pad.undo(); else return;
  e.preventDefault();
});
drawStart();
root.classList.add('is-ready');
