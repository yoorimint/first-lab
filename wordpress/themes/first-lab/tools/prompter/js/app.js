// 화면 묶기: 대본 넣기 → 띄우기 → 읽기(말·빠르기·손) → 걸린 시간과 찍은 영상
import { isReady, listeners, WEIGHT } from '../../dictation/js/libs.js';
import { ACCEPT, readFile } from '../../markdown/js/read.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { long } from '../../video/js/long.js';
import { length, remaining } from '../../video/js/plan.js';
import { canFilm, film, letGo, openMe, toMp4 } from './camera.js';
import { follow, openMic } from './ear.js';
import { scriptOf, skipped, stops, tracker } from './follow.js';
import { SAMPLE } from './sample.js';
import { biggest, isByHand, measure, moveTo, setLine, setupStage, showScript, stepRows } from './stage.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const store = shelf('fl-prompter', 'scripts'); // list: 대본들, look: 글자 크기 따위
const [MOST, FEW] = [60, 4]; // 두는 대본 수, 처음에 보이는 수
const SIZES = [24, 28, 32, 38, 44, 52, 62, 74, 88, 104];
const PACES = [160, 190, 220, 250, 280, 300, 320, 350, 380, 420, 460, 520]; // 1분에 읽는 글자
const USUAL = 300;
const AHEAD = 6; // 초. 새로 알아들을 때까지 말 빠르기로 미리 가 보는 한도. 느린 휴대폰은 한 번 듣는 데 몇 초가 걸림
const LINGER = 2; // 초. 찍을 때 다 읽고 이만큼 조용하면 끝냄. 찍지 않을 때는 덧붙이는 말이 있을 수 있어 누를 때까지 둠
const [HEAD, TAIL] = [0.7, 1]; // 초. 찍은 영상에서 첫 말 앞과 마지막 말 뒤에 남기는 길이
const PATIENT = 2.5; // 초. 이만큼 새로 못 알아들었을 때만 다음 문장까지 미리 감
const DEAF = 6; // 초. 이만큼 아무 소리도 없으면 마이크를 보라고 함
const REST = 5; // 초. 이보다 오래 멈춘 것은 읽은 시간에서 뺌
const isPhone = matchMedia('(pointer: coarse)').matches;
const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const show = (id) => { for (const name of ['start', 'desk', 'end']) $(name).hidden = name !== id; document.documentElement.classList.toggle('mm-lock', id === 'desk'); };

let look = { way: 'voice', size: isPhone ? 3 : 6, pace: 5, isFlipped: false, isTall: false };
let list = [];
let current = null; // 지금 대본 { id, text, at }

/* ---------- 대본 ---------- */
const titleOf = (text) => (text.split('\n').map((row) => row.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim()).find(Boolean) ?? '대본').slice(0, 40);
/** 파일 이름으로 쓸 첫머리. 낱말 가운데에서 안 끊음 */
const shortOf = (title) => (title.length > 30 ? title.slice(0, 31).replace(/\s+\S*$/, '').slice(0, 30) : title);
const keep = () => store.put({ list, look });
/** 적힌 글을 남겨 둠 (비었으면 안 함) */
function keepScript() {
  const text = $('script').value.trim();
  if (!text) return;
  if (current?.text === text) return;
  const size = scriptOf(text).units.length;
  if (!size) return; // 괄호 안의 글뿐
  current ??= { id: Date.now() };
  Object.assign(current, { text, at: Date.now(), size, last: null });
  list = [current, ...list.filter(({ id }) => id !== current.id)].slice(0, MOST);
  keep();
}
let dropped = null;
function listMine(isAll = false) {
  const rest = list.filter((one) => one !== current);
  $('mine').hidden = !rest.length;
  $('mineAll').hidden = isAll || rest.length <= FEW;
  $('mineAll').textContent = `모두 보기 (${rest.length}개)`;
  $('mineList').replaceChildren(...(isAll ? rest : rest.slice(0, FEW)).map((one) => {
    const row = document.createElement('li');
    const open = Object.assign(document.createElement('button'), { type: 'button', onclick: () => { keepScript(); setScript(one.text, one); $('script').scrollIntoView({ block: 'center' }); } });
    open.append(Object.assign(document.createElement('b'), { textContent: titleOf(one.text) }), Object.assign(document.createElement('span'), { textContent: [dayOf(one.at), one.size && `${one.size.toLocaleString('ko-KR')}자`].filter(Boolean).join(' · ') }));
    row.append(open, Object.assign(document.createElement('button'), { type: 'button', textContent: '지우기', onclick: () => { dropped = [one, list]; list = list.filter((v) => v !== one); keep(); listMine(isAll); toast('대본을 지웠어요', true); } }));
    return row;
  }));
}
function setScript(text, one = null) {
  current = one;
  $('script').value = text;
  drawFacts();
  listMine();
}
let counting;
function drawFacts() {
  clearTimeout(counting);
  const { units } = scriptOf($('script').value);
  const rate = look.way === 'pace' ? PACES[look.pace] : USUAL;
  $('facts').textContent = units.length ? `읽는 글자 ${units.length.toLocaleString('ko-KR')}자 · 소리 내어 읽으면 ${length((units.length / rate) * 60)}쯤 (1분에 ${rate}자)` : '';
  $('fresh').hidden = !$('script').value.trim();
  $('sample').hidden = !$('fresh').hidden;
}
const plain = (md) => md.replace(/^#{1,6} +/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\|(.*)\|$/gm, (_, row) => (/^[\s|:-]+$/.test(row) ? '' : row.split('|').map((cell) => cell.trim()).filter(Boolean).join(', '))).replace(/\n{3,}/g, '\n\n').trim();
async function openFile(file) {
  if (!file) return;
  $('why').hidden = true;
  const got = await busy('대본을 읽는 중', () => readFile(file, { progress, askPassword }));
  if (!got) return;
  keepScript();
  setScript(plain(got.md));
  keepScript();
}
function drawWay() {
  for (const b of $('ways').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.way === look.way);
  $('go').textContent = $('film').checked ? '카메라 켜고 대본 띄우기' : '대본 띄우기';
  drawFacts();
  drawLoad();
}
async function drawLoad() {
  $('load').textContent = `말을 알아듣는 프로그램을 처음 한 번만 받아요 (${Math.round(WEIGHT / 1e6)}MB). 휴대폰이면 와이파이에서 하세요`;
  $('load').hidden = look.way !== 'voice' || await isReady();
}
const say = (message) => { $('why').textContent = message; $('why').hidden = false; $('why').scrollIntoView({ block: 'center' }); };

/* ---------- 띄우기 ---------- */
/** 말을 알아듣는 부품. 그만두면 null */
async function ready() {
  const quit = new AbortController();
  const stopped = new Promise((ok) => { quit.signal.onabort = () => ok(null); });
  const [first, began, all] = [!(await isReady()), performance.now(), Math.round(WEIGHT / 1e6)];
  let failed;
  const team = await busy('준비하는 중', () => Promise.race([stopped, listeners((r) => progress(r, r >= 1 ? '거의 준비됐어요' : first ? `말을 알아듣는 프로그램을 받는 중 ${Math.round(r * all)}/${all}MB\n${remaining(r, (performance.now() - began) / 1000)}\n다음부터는 안 받아요` : '준비하는 중'), quit.signal)]).catch((e) => { failed = reason(e); }), { stop: () => quit.abort() });
  if (failed) say(failed);
  return team;
}

let made = null; // 대본의 낱말과 소리
let ends = []; // 문장마다 끝나는 자리
let stream = null;
let mic = null;
let ear = null;
let track = null; // 읽는 자리
let at = 0;
let isRunning = false;
let isFilming = false;
let shot = null; // 찍는 중
let shotAt = 0; // 찍기 시작한 때 (초)
let filmPart = {}; // 찍은 영상에서 남길 곳 { from, to } (초). 없으면 처음부터, 끝까지
let filmed = null; // 찍은 그대로의 파일
let filmShape = 1; // 찍기 시작할 때 보이던 모양 (가로÷세로)
let movie = null; // 다듬은 영상
let isSaved = true; // 찍은 영상을 저장했는지
let passed = 0; // 지난 시간 (초)
let spoken = 0; // 그중 말한 시간. 읽기 전과 다 읽은 뒤에 기다린 때는 뺌
let quiet = 0; // 말이 끊긴 지
let ended = 0; // 다 읽은 지
let awake = null;

async function openDesk() {
  $('why').hidden = true;
  made = scriptOf($('script').value);
  if (!made.units.length) { say(made.words.length && made.words.every(({ aside }) => aside) ? '괄호 안의 글은 읽지 않는 글이에요. 읽을 글을 괄호 밖에 적어 주세요' : '읽을 글이 없어요. 대본을 붙여 넣거나 예시로 해 보세요'); return; }
  ends = stops(made);
  keepScript();
  isFilming = $('film').checked;
  try {
    if (look.way === 'voice' || isFilming) stream = await openMe({ isFilming });
    if (look.way === 'voice') {
      if (!await ready()) { close(); return; }
      mic = await openMic(stream);
    }
  } catch (e) { close(); say(reason(e)); return; }
  $('me').hidden = !isFilming;
  $('desk').classList.toggle('is-filming', isFilming);
  if (isFilming) { $('me').srcObject = stream; $('me').play().catch(() => {}); }
  $('levelBox').hidden = !mic;
  show('desk');
  showScript(made);
  drawLook();
  setLine(isFilming ? 0.15 : 0.38); // 방금 읽은 문장도 보여야 다시 읽을 수 있음
  [filmed, movie, isSaved] = [null, null, true];
  rewind();
  $('stage').focus({ preventScroll: true });
  awake = await navigator.wakeLock?.request('screen').catch(() => null);
  requestAnimationFrame(tick);
}
function close() {
  ear?.stop();
  mic?.close();
  letGo(stream);
  awake?.release().catch(() => {});
  [ear, mic, stream, awake] = [null, null, null, null];
  $('me').srcObject = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
function rewind() {
  track = tracker(made.units);
  [at, passed, spoken, quiet, ended] = [0, 0, 0, 0, 0];
  ear?.forget();
  moveTo(0);
  drawState();
}
const isTall = () => (isPhone ? innerHeight > innerWidth : look.isTall);
const shape = () => (isTall() ? 9 / 16 : 16 / 9);
/** 글자 크기. 낱말이 끊기지 않는 데까지만 */
const sizeNow = () => Math.max(SIZES[0], Math.min(SIZES[look.size], biggest()));
function drawLook() {
  const { clientWidth, clientHeight } = $('desk');
  const wide = Math.min(clientWidth, clientHeight * shape()); // 보이는 만큼만 찍힘
  Object.assign($('me').style, { width: `${wide}px`, height: `${wide / shape()}px` });
  $('sheet').style.setProperty('--film', `${Math.max(420, wide)}px`);
  $('tall').hidden = !isFilming || isPhone;
  const size = sizeNow();
  $('stage').style.setProperty('--size', `${size}px`);
  $('tall').textContent = look.isTall ? '가로로 찍기' : '세로로 찍기';
  $('desk').classList.toggle('is-flipped', look.isFlipped);
  $('flip').setAttribute('aria-pressed', look.isFlipped);
  $('flip').hidden = isFilming;
  $('sizeDown').disabled = size <= SIZES[0];
  $('sizeUp').disabled = look.size === SIZES.length - 1 || size < SIZES[look.size];
  for (const id of ['slower', 'pace', 'faster']) $(id).hidden = look.way !== 'pace';
  $('pace').textContent = `1분에 ${PACES[look.pace]}자`;
  $('slower').disabled = look.pace === 0;
  $('faster').disabled = look.pace === PACES.length - 1;
  $('full').hidden = !root.requestFullscreen;
}
function setSize(by) {
  const size = sizeNow();
  setLook({ size: by > 0 ? Math.min(SIZES.length - 1, SIZES.findIndex((n) => n > size)) : Math.max(0, SIZES.findLastIndex((n) => n < size)) });
  if (by > 0 && sizeNow() < SIZES[look.size]) toast('이 화면에서는 가장 큰 글자예요');
}
function setLook(change) { Object.assign(look, change); keep(); drawLook(); measure(); moveTo(at); }

/* ---------- 읽기 ---------- */
const READY = {
  voice: (button) => `'${button}'을 누르고 읽으세요. 말하는 대로 따라가요`,
  pace: (button) => `'${button}'을 누르면 올라가요. ${isPhone ? '화면을 밀면' : '방향키를 누르면'} 앞뒤로 옮겨요`,
  hand: () => '화면을 밀거나 방향키로 넘기세요',
};
/** 읽는 동안 위에 보이는 말 */
function runningSay() {
  if (ended) return isFilming ? '다 읽었어요. 조용하면 곧 끝나요' : '다 읽었어요';
  if (look.way !== 'voice') return '';
  if (!mic.spokeAt) return passed > DEAF ? '목소리가 안 들려요. 마이크가 켜져 있는지 보세요' : '듣고 있어요. 읽어 보세요';
  return track.lost > 2 ? '대본에 없는 말은 기다리고 있어요' : '따라가는 중';
}
function drawState() {
  $('desk').classList.toggle('is-running', isRunning);
  $('run').textContent = isFilming ? (isRunning ? '끝내기' : '촬영 시작') : isRunning ? (look.way === 'hand' || ended ? '끝내기' : '멈추기') : passed ? '이어서 읽기' : '시작';
  $('again').hidden = !passed;
  $('top').hidden = !passed && !at;
  $('clock').textContent = clockOf(isFilming ? passed : passed - ended);
  $('rec').hidden = !shot;
  const text = isRunning ? runningSay() : passed ? '멈췄어요' : READY[look.way]($('run').textContent);
  if ($('state').textContent !== text) $('state').textContent = text;
}
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
let isCounting = false;
async function countDown() {
  isCounting = true;
  $('count').hidden = false;
  for (const n of [3, 2, 1]) { $('count').textContent = n; await wait(1000); }
  $('count').hidden = true;
  isCounting = false;
}
async function start() {
  if (isCounting) return;
  if (at >= made.units.length) rewind();
  if (isFilming) { await countDown(); if ($('desk').hidden) return; filmShape = shape(); [shot, shotAt, filmPart] = [film(stream), performance.now() / 1000, {}]; }
  isRunning = true;
  $('toast').hidden = true;
  if (mic) {
    mic.spokeAt = 0;
    track.jump(at); // 멈춘 동안의 시간을 읽은 것으로 쳐서 앞서 가지 않게
    ear?.stop();
    ear = await follow(mic, {
      onSlow() { toast("이 기기는 말을 알아듣는 데 시간이 걸려요. 글이 늦으면 '같은 빠르기로'가 편해요", false, 8000); },
      onHeard(text, time) { if (!isRunning || isByHand()) return; track.hear(text, time); },
      onTrouble(e) { console.warn(e); toast('말을 알아듣는 일이 멈췄어요. 손으로 밀어 넘기거나, 나갔다가 다시 띄워 주세요', false, 9000); },
    });
  }
  drawState();
}
async function pause() {
  isRunning = false;
  ear?.stop();
  drawState();
  if (!shot) return;
  const now = shot;
  shot = null;
  filmed = await now.finish();
  finish();
}
/** 다 읽어서 저절로 끝냄. 찍던 영상은 기다린 만큼을 뒤에서 덜어 냄 */
function stop() {
  if (!isFilming) { pause(); finish(); return; }
  if (!made.words.at(-1).aside) filmPart.to = (mic?.spokeAt ? mic.spokeAt - shotAt : passed - ended) + TAIL; // '(손 흔들며)'로 끝나면 그 몸짓까지
  pause(); // 영상이 다 담기면 finish() 까지 감
}
let before = 0;
function tick(time) {
  if ($('desk').hidden) return;
  const seconds = Math.min(0.2, (time - before) / 1000);
  before = time;
  if (isRunning) {
    passed += seconds;
    if (look.way === 'pace' && !isByHand()) at = Math.min(made.units.length, at + (PACES[look.pace] / 60) * seconds);
    if (look.way === 'voice') at = Math.max(track.at, Math.min(made.units.length, at + (guess() - at) * Math.min(1, seconds * 6)));
    if (mic) countTalk(seconds);
    if (shot && mic?.spokeAt && filmPart.from === undefined) filmPart.from = made.words[0].aside ? 0 : Math.max(0, mic.spokeAt - shotAt - HEAD);
    if (at >= made.units.length && look.way !== 'hand') {
      ended = mic?.isSpeaking ? 0.01 : ended + seconds; // 덧붙이는 말이 있으면 더 기다림
      if (isFilming && ended > LINGER) { stop(); return; }
    } else ended = 0;
    drawState();
  }
  if (mic) $('level').style.width = `${isRunning || !passed ? Math.round(mic.level() * 100) : 0}%`;
  moveTo(at, seconds);
  requestAnimationFrame(tick);
}
/** 말한 시간. 문장 사이에 쉰 것까지 세고, 오래 멈춘 것은 안 셈 */
function countTalk(seconds) {
  if (!mic.spokeAt) return;
  if (performance.now() / 1000 - mic.spokeAt > 0.25) { quiet += seconds; return; }
  spoken += seconds + (quiet < REST ? quiet : 0);
  quiet = 0;
}
/** 지금 읽고 있을 자리: 마지막으로 찾은 자리에서, 말하는 중이면 그 빠르기로 조금 더. 같은 문장을 다시 읽을 수 있어 다음 문장으로는 섣불리 안 감 */
function guess() {
  if (!track.time || !mic.isSpeaking || !track.isMoving) return track.at;
  const since = performance.now() / 1000 - track.time;
  const further = track.at + track.rate * Math.min(since, AHEAD);
  return since > PATIENT ? further : Math.min(further, ends.find((end) => end >= track.at) ?? further);
}
function jump(to) {
  at = Math.max(0, Math.min(made.units.length, to));
  track.jump(at);
  ear?.forget();
  moveTo(at, isRunning ? 0.1 : 0);
  drawState();
}

/* ---------- 다 읽은 뒤 ---------- */
const paceSay = (rate) => (rate > 400 ? '조금 빠른 편이에요. 문장 끝에서 한 번씩 쉬어 보세요' : rate < 230 ? '천천히 읽는 편이에요' : '듣기 편한 빠르기예요');
const comparedSay = (more) => (more ? `지난번보다 ${length(Math.abs(more))} ${more > 0 ? '더 걸렸어요' : '빨라졌어요'}.` : '지난번과 같은 시간이에요.');
/** 걸린 시간·빠르기·지난번과 견준 말 */
function resultSay(seconds, read) {
  if (seconds < 1) return look.way === 'voice' ? '목소리가 들리지 않아 걸린 시간은 재지 못했어요.' : '바로 멈췄어요.';
  const said = [`${length(seconds)} 동안 읽었어요.`];
  const rate = seconds > 5 ? Math.round((read / seconds) * 60) : 0;
  if (rate > 60 && rate < 900) said.push(`1분에 ${rate}자예요. ${paceSay(rate)}.`);
  const part = at / made.units.length;
  if (part < 0.95) {
    if (rate > 60 && look.way !== 'hand') said.push(`대본의 ${Math.round(part * 100)}%까지 읽었어요. 이 빠르기로 끝까지 읽으면 ${length((made.units.length / rate) * 60)}쯤이에요.`);
    return said.join(' ');
  }
  if (current.last) said.push(comparedSay(Math.round(seconds) - Math.round(current.last)));
  current.last = seconds;
  keep();
  return said.join(' ');
}
function finish() {
  const missed = look.way === 'voice' ? skipped(made, track.read, at) : [];
  const said = resultSay(mic ? spoken : passed - ended, look.way === 'voice' ? track.said : at);
  close();
  show('end');
  $('endTitle').textContent = filmed ? '다 찍었어요' : '수고하셨어요';
  $('endSay').textContent = filmed ? `${said} 찍을 때 화면은 거울처럼 보이지만, 영상에는 남이 보는 방향으로 담겨요.` : said;
  $('missed').hidden = !missed.length;
  $('missedList').replaceChildren(...missed.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  $('keepFilm').hidden = !filmed;
  $('retry').textContent = filmed ? '다시 찍기' : '다시 읽기';
  $('retry').classList.toggle('pt-main', !filmed);
  $('keepFilm').classList.toggle('pt-main', Boolean(filmed));
  root.scrollIntoView({ block: 'start' });
  $('end').focus({ preventScroll: true });
  if (filmed) { isSaved = false; saveFilm(); }
}
async function saveFilm() {
  movie ??= await long('영상을 다듬는 중', (watch) => toMp4(filmed, { shape: filmShape, ...filmPart }, watch));
  if (!movie) return;
  showResult([{ name: `${safeName(shortOf(titleOf(current.text)))}.${/mp4/.test(movie.type) ? 'mp4' : 'webm'}`, blob: movie, words: { title: '다 찍었어요', save: '영상 저장하기' } }]);
}
/** 찍은 영상을 저장하지 않았으면 물어보고 함 */
function unlessUnsaved(run) {
  if (isSaved) { run(); return; }
  askOptions({ name: '찍은 영상을 아직 저장하지 않았어요', hint: '계속하면 방금 찍은 영상은 사라져요', button: '지우고 계속하기' }, () => { isSaved = true; run(); });
}
function leave() {
  if (shot) { pause(); return; } // 찍던 것은 잃지 않게 끝내기와 같이
  isRunning = false;
  close();
  show('start');
  drawWay();
  listMine();
  root.scrollIntoView({ block: 'start' });
}

/* ---------- 단추 ---------- */
setupUi({ saved() { isSaved = true; }, undo() { if (dropped) { [, list] = dropped; keep(); listMine(); } } });
setupStage(jump);
$('file').accept = ACCEPT;
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const [file] = $('file').files; $('file').value = ''; openFile(file); });
$('sample').addEventListener('click', () => setScript(SAMPLE));
$('fresh').addEventListener('click', () => { keepScript(); setScript(''); $('script').focus(); });
$('script').addEventListener('input', () => { $('why').hidden = true; clearTimeout(counting); counting = setTimeout(drawFacts, 250); });
$('script').addEventListener('change', keepScript);
$('mineAll').addEventListener('click', () => listMine(true));
$('ways').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; look.way = b.dataset.way; keep(); drawWay(); });
$('film').addEventListener('change', drawWay);
$('filmBox').hidden = !canFilm();
$('go').addEventListener('click', openDesk);
$('home').addEventListener('click', leave);
$('run').addEventListener('click', () => { if (!isRunning) start(); else if (!isFilming && (look.way === 'hand' || ended)) stop(); else pause(); });
$('again').addEventListener('click', finish);
$('top').addEventListener('click', rewind);
$('tall').addEventListener('click', () => setLook({ isTall: !look.isTall }));
$('sizeDown').addEventListener('click', () => setSize(-1));
$('sizeUp').addEventListener('click', () => setSize(1));
$('slower').addEventListener('click', () => setLook({ pace: look.pace - 1 }));
$('faster').addEventListener('click', () => setLook({ pace: look.pace + 1 }));
$('flip').addEventListener('click', () => setLook({ isFlipped: !look.isFlipped }));
$('full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {}));
document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? '전체 화면 끄기' : '전체 화면'; });
$('retry').addEventListener('click', () => unlessUnsaved(openDesk));
$('edit').addEventListener('click', () => unlessUnsaved(leave));
$('keepFilm').addEventListener('click', saveFilm);
addEventListener('beforeunload', (e) => { if (shot || !isSaved) e.preventDefault(); }); // 찍은 영상을 잃기 전에 브라우저가 물음
addEventListener('resize', () => { if (!$('desk').hidden) { drawLook(); measure(); moveTo(at); } });
const STEPS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 3, PageUp: -3 }; // 발표용 리모컨은 PageUp·PageDown 을 보냄
$('desk').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { leave(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('run').click(); return; }
  if (STEPS[e.key]) { e.preventDefault(); jump(stepRows(at, STEPS[e.key])); }
});

const kept = await Promise.all([store.get('list'), store.get('look')]);
list = kept[0] ?? [];
Object.assign(look, kept[1] ?? {});
// 새로고침하면 적던 대본으로
if (list[0] && performance.getEntriesByType('navigation')[0]?.type === 'reload') { setScript(list[0].text, list[0]); root.scrollIntoView({ block: 'start' }); }
listMine();
drawWay();
root.classList.add('is-ready');
