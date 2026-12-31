// 화면 묶기: 대본 넣기 → 띄우기 → 읽기(말·빠르기·손) → 걸린 시간과 찍은 영상
import { isReady, listeners, WEIGHT } from '../../dictation/js/libs.js';
import { ACCEPT, readFile } from '../../markdown/js/read.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askPassword, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { long } from '../../video/js/long.js';
import { length, remaining } from '../../video/js/plan.js';
import { canFilm, film, letGo, openMe, toMp4 } from './camera.js';
import { follow, openMic } from './ear.js';
import { scriptOf, skipped, tracker } from './follow.js';
import { SAMPLE } from './sample.js';
import { isByHand, measure, moveTo, setLine, setupStage, showScript, stepRows } from './stage.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const store = shelf('fl-prompter', 'scripts'); // list: 대본들, look: 글자 크기 따위
const [MOST, FEW] = [60, 4]; // 두는 대본 수, 처음에 보이는 수
const SIZES = [24, 28, 32, 38, 44, 52, 62, 74, 88, 104];
const PACES = [160, 190, 220, 250, 280, 300, 320, 350, 380, 420, 460, 520]; // 1분에 읽는 글자
const USUAL = 300;
const AHEAD = 6; // 초. 새로 알아들을 때까지 말 빠르기로 미리 가 보는 한도. 느린 휴대폰은 한 번 듣는 데 몇 초가 걸림
const isPhone = matchMedia('(pointer: coarse)').matches;
const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const show = (id) => { for (const name of ['start', 'desk', 'end']) $(name).hidden = name !== id; document.documentElement.classList.toggle('mm-lock', id === 'desk'); };

let look = { way: 'voice', size: isPhone ? 3 : 6, pace: 5, isFlipped: false };
let list = [];
let current = null; // 지금 대본 { id, text, at }

/* ---------- 대본 ---------- */
const titleOf = (text) => (text.split('\n').map((row) => row.replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim()).find(Boolean) ?? '대본').slice(0, 40);
const keep = () => store.put({ list, look });
/** 적힌 글을 남겨 둠 (비었으면 안 함) */
function keepScript() {
  const text = $('script').value.trim();
  if (!text) return;
  current ??= { id: Date.now() };
  if (current.text === text) return;
  Object.assign(current, { text, at: Date.now() });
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
    open.append(Object.assign(document.createElement('b'), { textContent: titleOf(one.text) }), Object.assign(document.createElement('span'), { textContent: `${dayOf(one.at)} · ${one.text.length.toLocaleString('ko-KR')}자` }));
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
  $('facts').textContent = units.length ? `읽는 글자 ${units.length.toLocaleString('ko-KR')}자 · 소리 내어 읽으면 ${length((units.length / PACES[look.way === 'pace' ? look.pace : PACES.indexOf(USUAL)]) * 60)}쯤` : '';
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
let stream = null;
let mic = null;
let ear = null;
let track = null; // 읽는 자리
let at = 0;
let isRunning = false;
let isFilming = false;
let shot = null; // 찍는 중
let filmed = null; // 찍은 파일
let passed = 0; // 읽은 시간 (초)
let readFrom = 0;
let awake = null;

async function openDesk() {
  $('why').hidden = true;
  made = scriptOf($('script').value);
  if (!made.units.length) { say('읽을 글이 없어요. 대본을 붙여 넣거나 예시로 해 보세요'); $('script').focus(); return; }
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
  drawLook();
  showScript(made);
  setLine(isFilming ? 0.15 : 0.3);
  filmed = null;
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
  [at, passed, readFrom] = [0, 0, 0];
  ear?.forget();
  moveTo(0);
  drawState();
}
function drawLook() {
  $('sheet').style.setProperty('--size', `${SIZES[look.size]}px`);
  $('desk').classList.toggle('is-flipped', look.isFlipped);
  $('flip').setAttribute('aria-pressed', look.isFlipped);
  $('flip').hidden = isFilming;
  $('smaller').disabled = look.size === 0;
  $('bigger').disabled = look.size === SIZES.length - 1;
  for (const id of ['slower', 'pace', 'faster']) $(id).hidden = look.way !== 'pace';
  $('pace').textContent = `1분에 ${PACES[look.pace]}자`;
  $('slower').disabled = look.pace === 0;
  $('faster').disabled = look.pace === PACES.length - 1;
  $('full').hidden = !root.requestFullscreen;
}
function setLook(change) { Object.assign(look, change); keep(); drawLook(); measure(); moveTo(at); }

/* ---------- 읽기 ---------- */
const READY = { voice: "'시작'을 누르고 읽으세요. 말하는 대로 따라가요", pace: "'시작'을 누르면 올라가요", hand: '화면을 밀거나 방향키로 넘기세요' };
function drawState() {
  $('desk').classList.toggle('is-running', isRunning);
  $('run').textContent = isFilming ? (isRunning ? '끝내기' : '촬영 시작') : isRunning ? (look.way === 'hand' ? '끝내기' : '멈추기') : passed ? '이어서 읽기' : '시작';
  $('again').hidden = !passed && !at;
  $('again').textContent = passed ? '다 읽었어요' : '처음부터';
  $('clock').textContent = clockOf(passed);
  const text = !isRunning ? (passed ? '멈췄어요' : READY[look.way]) : look.way !== 'voice' ? '' : !mic.spokeAt ? '듣고 있어요. 읽어 보세요' : track.lost > 2 ? '대본에 없는 말은 기다리고 있어요' : '따라가는 중';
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
  if (isFilming) { await countDown(); if ($('desk').hidden) return; shot = film(stream); }
  isRunning = true;
  $('toast').hidden = true;
  if (mic) {
    mic.spokeAt = 0;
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
let before = 0;
let told = 0; // 마이크가 조용하다고 알린 때
function tick(time) {
  if ($('desk').hidden) return;
  const seconds = Math.min(0.2, (time - before) / 1000);
  before = time;
  if (isRunning) {
    passed += seconds;
    if (look.way === 'pace' && !isByHand()) at = Math.min(made.units.length, at + (PACES[look.pace] / 60) * seconds);
    if (look.way === 'voice') at = Math.max(track.at, Math.min(made.units.length, at + (guess() - at) * Math.min(1, seconds * 6)));
    if (look.way === 'voice' && !mic.spokeAt && passed - told > 6) { told = passed + 30; toast('목소리가 안 들려요. 마이크가 켜져 있는지 보세요'); }
    if (at >= made.units.length && look.way !== 'hand' && !isFilming) { pause(); finish(); return; }
    drawState();
  }
  if (mic) $('level').style.width = `${Math.round(mic.level() * 100)}%`;
  moveTo(at, seconds);
  requestAnimationFrame(tick);
}
/** 지금 읽고 있을 자리: 마지막으로 찾은 자리에서, 말하는 중이면 그 빠르기로 조금 더 */
function guess() {
  if (!track.time) return track.at;
  const since = performance.now() / 1000 - track.time;
  return track.at + (mic.isSpeaking && !track.lost ? track.rate * Math.min(since, AHEAD) : 0);
}
function jump(to) {
  at = Math.max(0, Math.min(made.units.length, to));
  track.jump(at);
  ear?.forget();
  moveTo(at, isRunning ? 0.1 : 0);
  drawState();
}

/* ---------- 다 읽은 뒤 ---------- */
function finish() {
  const read = Math.max(0, at - readFrom);
  const rate = passed > 5 ? Math.round((read / passed) * 60) : 0;
  close();
  show('end');
  $('endTitle').textContent = filmed ? '다 찍었어요' : '수고하셨어요';
  $('endSay').textContent = [`${length(passed)} 동안 읽었어요.`, rate > 60 && rate < 900 ? `1분에 ${rate}자예요. ${rate > 400 ? '조금 빠른 편이에요. 문장 끝에서 한 번씩 쉬어 보세요' : rate < 230 ? '천천히 읽는 편이에요' : '듣기 편한 빠르기예요'}` : ''].filter(Boolean).join(' ');
  const missed = look.way === 'voice' ? skipped(made, track.read, at) : [];
  $('missed').hidden = !missed.length;
  $('missedList').replaceChildren(...missed.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  $('keepFilm').hidden = !filmed;
  $('retry').classList.toggle('pt-main', !filmed);
  $('keepFilm').classList.toggle('pt-main', Boolean(filmed));
  root.scrollIntoView({ block: 'start' });
  $('end').focus({ preventScroll: true });
  if (filmed) saveFilm();
}
async function saveFilm() {
  const blob = await long('영상을 다듬는 중', (watch) => toMp4(filmed, watch));
  if (!blob) return;
  const isMp4 = /mp4/.test(blob.type);
  showResult([{ name: `${safeName(titleOf(current.text).slice(0, 30))}.${isMp4 ? 'mp4' : 'webm'}`, blob, words: { title: '다 찍었어요', save: '영상 저장하기' } }]);
}
function leave() {
  if (isRunning) { isRunning = false; shot?.cancel(); shot = null; }
  close();
  show('start');
  drawWay();
  listMine();
  root.scrollIntoView({ block: 'start' });
}

/* ---------- 단추 ---------- */
setupUi({ undo() { if (dropped) { [, list] = dropped; keep(); listMine(); } } });
setupStage(jump);
$('file').accept = ACCEPT;
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const [file] = $('file').files; $('file').value = ''; openFile(file); });
$('sample').addEventListener('click', () => setScript(SAMPLE));
$('fresh').addEventListener('click', () => { keepScript(); setScript(''); $('script').focus(); });
$('script').addEventListener('input', () => { clearTimeout(counting); counting = setTimeout(drawFacts, 250); });
$('script').addEventListener('change', keepScript);
$('mineAll').addEventListener('click', () => listMine(true));
$('ways').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; look.way = b.dataset.way; keep(); drawWay(); });
$('film').addEventListener('change', drawWay);
$('filmBox').hidden = !canFilm();
$('go').addEventListener('click', openDesk);
$('home').addEventListener('click', leave);
$('run').addEventListener('click', () => { if (!isRunning) start(); else if (look.way === 'hand' && !isFilming) { pause(); finish(); } else pause(); });
$('again').addEventListener('click', () => { if (passed) finish(); else rewind(); });
$('smaller').addEventListener('click', () => setLook({ size: look.size - 1 }));
$('bigger').addEventListener('click', () => setLook({ size: look.size + 1 }));
$('slower').addEventListener('click', () => setLook({ pace: look.pace - 1 }));
$('faster').addEventListener('click', () => setLook({ pace: look.pace + 1 }));
$('flip').addEventListener('click', () => setLook({ isFlipped: !look.isFlipped }));
$('full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {}));
document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? '전체 화면 끄기' : '전체 화면'; });
$('retry').addEventListener('click', openDesk);
$('edit').addEventListener('click', leave);
$('keepFilm').addEventListener('click', saveFilm);
addEventListener('resize', () => { if (!$('desk').hidden) { measure(); moveTo(at); } });
const STEPS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 3, PageUp: -3 }; // 발표용 리모컨은 PageUp·PageDown 을 보냄
$('desk').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { leave(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('run').click(); return; }
  if (STEPS[e.key]) { e.preventDefault(); jump(stepRows(at, STEPS[e.key])); }
});

const kept = await Promise.all([store.get('list'), store.get('look')]);
list = kept[0] ?? [];
Object.assign(look, kept[1] ?? {});
listMine();
drawWay();
root.classList.add('is-ready');
