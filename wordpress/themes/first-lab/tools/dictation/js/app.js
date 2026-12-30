// 화면 묶기: 파일 넣기 → 토막마다 적기 → 듣고 고치기 → 글·워드·자막·자막 넣은 영상 저장
import { docx } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { passed } from '../../pdf/js/pass.js';
import { dayOf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { frames, openMovie, paintOver } from '../../video/js/movie.js';
import { length, remaining } from '../../video/js/plan.js';
import { canRecord, record } from '../../music/js/record.js';
import { captionAt, drawCaption, lettersFor, readyFont } from './burn.js';
import { forget, keep, keptFile, keptWork } from './keep.js';
import { isReady, listeners, sample, WEIGHT } from './libs.js';
import { clock, replaceAll, toCaptions, toLines, toSrt, toText } from './lines.js';
import { toPieces } from './pieces.js';
import { LONGEST, openSource } from './source.js';
import { hearWell } from './well.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const player = $('player');
const SILENT = 60; // 이만큼(초) 들어도 말이 없으면 알림
const UNSURE = 0.5; // 이보다 덜 확실한 낱말에 밑줄
const EDITABLE = (() => { try { const p = document.createElement('p'); p.contentEditable = 'plaintext-only'; return 'plaintext-only'; } catch { return 'true'; } })();

let source = null; // { file, name, seconds, picture }
let lines = []; // [{ from, to, text, words, el }] 시각 차례
let round = 0; // 새 파일을 넣을 때마다 하나씩. 앞의 일이 뒤늦게 끝나도 섞이지 않게
let working = false;
let halted = false;
let safe = true; // 복사하거나 저장했는지 (창을 닫을 때 물어봄)
let before = null; // 되돌릴 글

/* ---------- 넣기 ---------- */
const say = (message) => { $('why').textContent = message; $('why').hidden = false; $('why').scrollIntoView({ block: 'center' }); };

/** 받아쓰기 부품 (처음 한 번은 내려받음). 그만두면 null */
async function ready() {
  const quit = new AbortController();
  const stopped = new Promise((ok) => { quit.signal.onabort = () => ok(null); });
  let failed;
  const team = await busy('준비하는 중', async () => {
    const first = !(await isReady());
    const began = performance.now();
    const all = Math.round(WEIGHT / 1e6);
    try {
      return await Promise.race([stopped, listeners((r) => progress(r, r >= 1 ? '거의 준비됐어요' : first ? `받아쓰기 프로그램을 받는 중 ${Math.round(r * all)}/${all}MB\n${remaining(r, (performance.now() - began) / 1000)}\n다음부터는 안 받아요` : '준비하는 중'), quit.signal)]);
    } catch (e) { failed = reason(e); return null; }
  }, { stop: () => quit.abort() });
  if (failed) say(failed);
  $('load').hidden = await isReady();
  return team;
}

async function take(file, name, more = {}) {
  $('why').hidden = true;
  let failed;
  const opened = await busy('파일을 여는 중', () => openSource(file).catch((e) => { failed = reason(e); }));
  if (failed) { leave(); say(failed); }
  if (!opened) return;
  const team = await ready();
  if (team) await write(team, { file, ...opened, ...more, name });
}

/* ---------- 이어 하기 ---------- */
let waiting = 0;
/** 적은 글을 이 브라우저에 넣어 둠 (고치는 동안에는 잠깐 쉴 때마다) */
function remember() {
  clearTimeout(waiting);
  const mine = source;
  waiting = setTimeout(async () => { if (source === mine && lines.length && !mine.sample) mine.stored = await keep({ ...mine, lines }); }, 800);
}
async function showLast() {
  const work = await keptWork();
  $('last').hidden = $('lastNote').hidden = !work;
  if (!work) return;
  $('lastName').textContent = `${work.name} · ${dayOf(work.day)}`;
}
async function goOn() {
  const work = await keptWork();
  const file = work && await keptFile();
  if (!file) { showLast(); return; }
  open({ ...work, file, stored: true });
  lines = work.lines;
  $('list').replaceChildren(...lines.map(row));
  $('state').textContent = '지난번에 적은 글이에요';
  showButtons();
}

/* ---------- 적기 ---------- */
/** 새 글을 펼침 */
function open(next) {
  round += 1;
  source = next;
  lines = [];
  [working, halted, safe, before] = [false, false, true, null];
  $('why').hidden = $('start').hidden = true;
  $('list').replaceChildren();
  showPlayer();
  for (const id of ['work', 'bar']) $(id).hidden = false;
  $('work').scrollIntoView({ block: 'start' });
}

async function write(team, next) {
  open(next);
  working = true;
  const mine = round;
  const dropped = () => mine !== round;
  const began = performance.now();
  const language = $('tongue').value;
  let done = 0; // 다 들은 길이 (초)
  const tell = () => {
    if (dropped()) return;
    $('ratio').value = done / source.seconds;
    $('state').textContent = `적는 중 ${clock(done)} / ${clock(source.seconds)}`;
    $('left').textContent = !lines.length && done >= SILENT ? '아직 말소리를 못 찾았어요. 노래나 잡음은 적지 못해요. 파일이 맞는지 봐 주세요' : remaining(done / source.seconds, (performance.now() - began) / 1000) || '먼저 적은 곳부터 보고 고칠 수 있어요';
    showButtons();
  };
  tell();
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // 화면이 꺼지면 멈추므로
  const listen = async ({ wave, from, quiet }, slot) => {
    const words = quiet ? [] : await hearWell((some) => team.hear(some, language, dropped), wave);
    if (dropped() || !words) return;
    const some = toLines(words.map((w) => ({ ...w, from: w.from + from, to: w.to + from })));
    slot.replaceWith(...some.map(row));
    lines = [...lines, ...some].sort((a, b) => a.from - b.from);
    if (some.length) { safe = false; remember(); }
    done += wave.length / 16000;
    tell();
  };
  const jobs = new Set();
  let trouble;
  try {
    for await (const piece of toPieces(source.chunks())) {
      if (dropped() || halted || trouble) break;
      const slot = make('li', { hidden: true });
      $('list').append(slot);
      const job = listen(piece, slot).catch((e) => { trouble = e; }).finally(() => jobs.delete(job));
      jobs.add(job);
      if (jobs.size > team.size) await Promise.race(jobs); // 소리를 너무 앞서 풀어 메모리를 채우지 않게
    }
  } catch (e) { trouble = e; }
  await Promise.all(jobs);
  awake?.release();
  if (dropped()) return;
  working = false;
  finish(done, trouble);
}

function finish(done, trouble) {
  if (!lines.length) { leave(); say(trouble ? reason(trouble) : '말소리를 찾지 못했어요. 노래나 잡음만 있거나 소리가 너무 작으면 적지 못해요.'); return; }
  $('state').textContent = trouble ? `${clock(done)}까지 적고 멈췄어요` : halted ? `${clock(done)}까지 적었어요` : `다 적었어요. ${length(Math.round(source.seconds))} 분량`;
  if (trouble) toast(reason(trouble), false, 9000);
  showButtons();
}

const changed = () => { safe = false; remember(); };
const written = () => lines.filter((line) => line.text);
function showButtons() {
  $('making').hidden = $('left').hidden = !working;
  $('save').disabled = $('copy').disabled = working || !written().length;
  $('swap').hidden = $('tip').hidden = !lines.length;
}

/* ---------- 줄 ---------- */
function row(line) {
  const time = make('button', { type: 'button', textContent: clock(line.from) });
  const text = make('p', { contentEditable: EDITABLE, spellcheck: false });
  text.setAttribute('role', 'textbox');
  text.setAttribute('aria-label', `${clock(line.from)}의 글`);
  time.setAttribute('aria-label', `${clock(line.from)}부터 듣기`);
  line.el = make('li', {}, time, text);
  line.show = () => {
    const sure = line.words && line.words.map((w) => w.text).join(' ') === line.text;
    text.replaceChildren(...(sure ? line.words.flatMap((w, i) => [i ? ' ' : '', w.sure < UNSURE ? make('u', { textContent: w.text }) : w.text]) : [line.text]));
  };
  line.show();
  time.addEventListener('click', () => {
    if (!player.paused && now() === line) { player.pause(); return; }
    lastHeard = line;
    player.currentTime = line.from;
    player.play().catch(() => toast('이 브라우저가 이 파일을 틀지 못해요. 글을 고치고 저장하는 것은 돼요'));
  });
  text.addEventListener('focus', () => { before = lines.map((l) => l.text); });
  text.addEventListener('input', () => { line.text = text.textContent.replace(/\s+/g, ' ').trim(); changed(); if (!line.text) text.replaceChildren(); showButtons(); });
  text.addEventListener('blur', () => line.show()); // 고친 줄은 밑줄을 지움
  text.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); lines[lines.indexOf(line) + 1]?.el.querySelector('p').focus(); });
  return line.el;
}

let lastHeard = null; // 시각을 눌러 듣는 줄. 그 줄이 끝나면 멈춤 (재생 막대로 틀면 계속)
/** 지금 들리는 줄 */
const now = () => lines.findLast((line) => line.from <= player.currentTime + 0.05);
function follow() {
  if (lastHeard && !player.paused && player.currentTime >= lastHeard.to + 0.25) { player.pause(); lastHeard = null; return; }
  const line = now();
  const on = $('list').querySelector('.is-now');
  if (on !== line?.el) {
    on?.classList.remove('is-now');
    line?.el.classList.add('is-now');
    if (line && !player.paused && !$('list').contains(document.activeElement?.closest('p'))) line.el.scrollIntoView({ block: 'nearest' });
  }
  if (!source?.picture) return;
  $('over').textContent = captionAt(toCaptions(line?.text ? [line] : [], 26), player.currentTime);
  $('over').hidden = !$('over').textContent;
}

function showPlayer() {
  if (player.src) URL.revokeObjectURL(player.src);
  player.src = URL.createObjectURL(source.file);
  $('playerBox').classList.toggle('has-picture', source.picture);
  $('over').hidden = true;
}

/** 첫 화면으로. 적던 것은 그만둠 */
function leave() {
  round += 1;
  working = false;
  player.pause();
  $('start').hidden = false;
  for (const id of ['work', 'bar']) $(id).hidden = true;
  $('start').scrollIntoView({ block: 'start' });
  showLast();
}

function askSwap() {
  player.pause();
  askOptions({
    name: '같은 말 한꺼번에 바꾸기', button: '모두 바꾸기', hint: '사람 이름이나 회사 이름을 계속 틀리게 적었을 때 쓰세요.',
    fields: [
      { name: 'from', type: 'text', label: '틀리게 적힌 말', start: '', need: '틀리게 적힌 말을 적어 주세요' },
      { name: 'to', type: 'text', label: '바꿀 말', start: '' },
    ],
  }, ({ from, to }) => {
    before = lines.map((line) => line.text);
    const count = replaceAll(lines, from.trim(), to.trim());
    lines.forEach((line) => line.show());
    if (count) changed();
    toast(count ? `${count}곳을 바꿨어요` : `'${from.trim()}'이라고 적힌 곳이 없어요`, Boolean(count));
    showButtons();
  });
}

/* ---------- 저장 ---------- */
const saved = { picture: 'mp4', sound: 'txt' }; // 지난번에 고른 종류
const LETTERS = { short: 14, normal: 24 };

function askSave() {
  player.pause();
  const { picture } = source;
  askOptions({
    name: '무엇으로 저장할까요?', button: '저장하기',
    fields: [
      { name: 'type', type: 'radio', label: '파일 종류', options: [...(picture ? [['mp4', '자막 넣은 영상 (MP4, 글씨 색·크기 고르기)']] : []), ['txt', '글 (TXT, 메모장)'], ['docx', '글 (워드, 한글에서도 열림)'], ['srt', '자막 파일 (SRT, 영상 편집용)']], start: picture ? saved.picture : saved.sound },
      { name: 'times', type: 'check', label: '줄마다 시각도 적기', start: false, when: ({ type }) => type === 'txt' || type === 'docx' },
      { name: 'letters', type: 'select', label: '한 번에 보이는 길이', options: [['normal', '보통 (가로 영상)'], ['short', '짧게 (쇼츠·릴스)']], start: 'normal', when: ({ type }) => type === 'srt' },
    ],
  }, async ({ type, times, letters }) => {
    saved[picture ? 'picture' : 'sound'] = type;
    if (type === 'mp4') { openBurn(); return; }
    const files = await busy('파일을 만드는 중', async () => [await textFile(type, times, LETTERS[letters])]);
    if (files) done(files);
  });
}

function done(files) { safe = true; showResult(files, { save: true }); }

async function textFile(type, times, letters) {
  const name = `${safeName(source.name) || '받아쓰기'}.${type}`;
  const some = written();
  if (type === 'srt') return { name, blob: new Blob(['\ufeff', toSrt(toCaptions(some, letters))], { type: 'application/x-subrip' }), note: '영상 편집 프로그램에서 불러오세요' };
  const text = toText(some, { times });
  if (type === 'txt') return { name, blob: new Blob(['\ufeff', text.replaceAll('\n', '\r\n')], { type: 'text/plain' }), note: `${text.length.toLocaleString('ko-KR')}자` };
  const paragraphs = [{ cells: [{ text: source.name }], size: 15, gap: 0 }, ...text.split(/\n+/).map((one) => ({ cells: [{ text: one }], size: 11, gap: 40 }))];
  return { name, blob: new Blob([await docx([{ paragraphs }])], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), note: `${text.length.toLocaleString('ko-KR')}자` };
}

/* ---------- 영상에 자막 넣기 ---------- */
let movie = null;
let scene = null; // 미리 보여 줄 장면
const look = () => Object.fromEntries(new FormData($('burnForm')));
const captionsFor = () => toCaptions(written(), lettersFor(movie, Number(look().size)));

async function openBurn() {
  const ok = await busy('영상을 여는 중', async () => {
    movie = await openMovie(source.file);
    const [first] = written();
    await readyFont(written().map((l) => l.text).join('').slice(0, 2000));
    for await (const canvas of frames(movie, [first.from + 0.2], { width: Math.min(movie.width, 900) })) if (canvas) scene = await createImageBitmap(canvas);
    return scene;
  });
  if (!ok) return;
  showScene();
  $('burn').showModal();
}

function showScene() {
  const view = $('burnView');
  [view.width, view.height] = [scene.width, scene.height];
  const ctx = view.getContext('2d');
  ctx.drawImage(scene, 0, 0);
  drawCaption(ctx, captionsFor()[0]?.text, view, look());
}

async function burn() {
  const [captions, style] = [captionsFor(), look()];
  let cancel;
  let stopped = false;
  const began = performance.now();
  const made = await busy('자막을 넣는 중', async () => {
    try {
      return await paintOver(movie, (ctx, t, canvas) => drawCaption(ctx, captionAt(captions, t), canvas, style), {
        onProgress: (r) => progress(r, `자막을 넣는 중 ${Math.round(r * 100)}%\n${remaining(r, (performance.now() - began) / 1000)}\n화면을 켜 두세요`),
        onCancel: (fn) => { cancel = fn; },
      });
    } catch (e) { if (stopped) return null; throw e; }
  }, { stop: () => { stopped = true; cancel?.(); } });
  if (!made) return;
  done([{ name: `${safeName(source.name) || '영상'}_자막.mp4`, blob: made.blob, ...(made.silent && { note: '이 브라우저가 풀지 못하는 소리라 소리 없이 저장했어요' }) }]);
}

/* ---------- 녹음 ---------- */
let recording = null;
async function openMic() {
  try { recording = await record({ name: '녹음', speech: true }); } catch (e) { say(e.message); return; }
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  const began = performance.now();
  $('mic').showModal();
  const tick = () => {
    if (!recording) { awake?.release(); return; }
    const seconds = (performance.now() - began) / 1000;
    $('micTime').textContent = clock(seconds);
    $('micLevel').style.transform = `scaleX(${recording.level()})`;
    if (seconds >= LONGEST) finishMic(); else requestAnimationFrame(tick);
  };
  tick();
}
async function finishMic() {
  const { stop } = recording;
  recording = null;
  $('mic').close();
  take(await stop(), `녹음 ${dayOf(Date.now())}`);
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');
const sure = () => safe || window.confirm('적은 글을 아직 저장하지 않았어요. 버리고 다른 파일을 넣을까요?');

setupUi({ undo: () => { lines.forEach((line, i) => { line.text = before?.[i] ?? line.text; line.show(); }); changed(); showButtons(); } });
showLast();
$('last').addEventListener('click', goOn);
$('forget').addEventListener('click', async () => { await forget(); showLast(); toast('지난번 글을 지웠어요'); });
isReady().then((yes) => { $('load').hidden = yes; });
$('openMic').hidden = !canRecord();
$('openMic').addEventListener('click', openMic);
$('micDone').addEventListener('click', finishMic);
$('micCancel').addEventListener('click', () => $('mic').close());
$('mic').addEventListener('close', () => { recording?.cancel(); recording = null; });
$('pickFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; if (file) take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => {
  const file = await busy('예시를 여는 중', async () => new File([await sample()], '예시 메시지.m4a', { type: 'audio/mp4' }));
  if (file) take(file, '예시 메시지', { sample: true });
});
$('halt').addEventListener('click', () => { halted = true; $('state').textContent = '듣던 곳까지만 마저 적는 중'; });
$('other').addEventListener('click', () => { if (sure()) leave(); });
$('swap').addEventListener('click', askSwap);
$('copy').addEventListener('click', async () => {
  const text = toText(written());
  const ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (ok) { safe = true; toast('글을 모두 복사했어요. 붙여 넣으세요'); } else showResult([{ ...await textFile('txt', false), text }]); // 글이 다 골라진 칸을 띄움
});
$('save').addEventListener('click', askSave);
$('burnForm').addEventListener('input', showScene);
$('burnForm').addEventListener('submit', (e) => { e.preventDefault(); $('burn').close(); burn(); });
$('burnCancel').addEventListener('click', () => $('burn').close());
player.addEventListener('timeupdate', follow);
player.addEventListener('seeked', follow);
player.addEventListener('pause', () => { lastHeard = null; });
window.addEventListener('beforeunload', (e) => { if (working || (!safe && !source.stored)) e.preventDefault(); });
for (const type of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    root.classList.toggle('is-over', type === 'dragover');
    if (type === 'drop' && !working && !root.querySelector('dialog[open]') && sure()) take(e.dataTransfer.files[0], nameOfFile(e.dataTransfer.files[0]));
  });
}
root.classList.add('is-ready');
passed().then((file) => { if (file) take(file, nameOfFile(file)); }); // 잡음 없애기에서 넘어온 녹음
