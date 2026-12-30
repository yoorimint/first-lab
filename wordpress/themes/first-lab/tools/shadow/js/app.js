// 화면 묶기: 고르기 → 한 문장씩 듣고 말하기(또는 적기) → 견주기 → 결과. 기록은 plan.js, 소리는 sound.js, 내 파일은 own.js
import { isReady as earReady, listeners } from '../../dictation/js/libs.js';
import { canRecord } from '../../music/js/record.js';
import { decode } from '../../pdf/js/decode.js';
import { shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, reason, setupUi, toast } from '../../pdf/js/ui.js';
import { toFetch } from '../../translate/js/libs.js';
import { long } from '../../video/js/long.js';
import { linesFrom } from './captions.js';
import { LESSONS, LEVELS } from './lessons.js';
import { heardAs } from './match.js';
import { isReady as voiceReady } from '../../voice/js/libs.js';
import { addKorean, forgetOwn, keepOwn, loadOwn, MOST, openOwn as openSound, readOwn, speakLines, VOICE_MB } from './own.js';
import { fromTyped, MOST_LINES, titleOf } from './typed.js';
import { dropLine, dueKeys, fresh, GOOD, keyOf, markHard, nextLesson, nextLine, nextReview, partsOf, practiced, read, reviewed, seenCount, streak, todayCount, unmark } from './plan.js';
import { draw } from './picture.js';
import { liveliness } from './wave.js';
import { EAR, hush, lessonSounds, listen, play as playSound } from './sound.js';
import { cutWord, hearSentence, startsOf } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const box = shelf('fl-shadow', 'kept');
const SCREENS = ['start', 'desk', 'end'];
const SLOW = 0.7;
const REVIEW = '오늘의 복습';

let kept = fresh();
let place = 'trip'; // 고르는 자리. own 은 내 글·영상
/** 지금 연습하는 것 { title, id(복습이면 null), items: [{ key, en, ko, sound() }], at, done: 한 자리들, hard: 이번에 표시한 것 } */
let run = null;
let mine = null; // 방금 말한 소리
let mic = null; // 듣는 중인 마이크
let turn = 0; // 문장이 바뀌면 늦게 온 결과를 버림

/* ---------- 넣어 두기 ---------- */
let blocked = false;
async function save() {
  if (await box.put({ all: kept }) || blocked) return;
  blocked = true;
  toast('이 브라우저가 저장을 막아 두어, 창을 닫으면 연습한 기록이 사라져요', false, 9000);
}

/* ---------- 고르는 화면 ---------- */
function show(id) {
  hush();
  mic?.cancel();
  for (const name of SCREENS) $(name).hidden = name !== id;
  if (root.getBoundingClientRect().top < 0 || id !== 'start') root.scrollIntoView({ block: 'start' });
}
const wordFor = (id, count) => { const n = seenCount(kept, id); return !n ? `${count}문장` : n < count ? `${count}문장 중 ${n}문장 했어요` : '다 했어요'; };
const HOW = $('todaySay').textContent;
function home() {
  run = null;
  const due = dueKeys(kept).length;
  const days = streak(kept);
  const soon = nextReview(kept);
  const lesson = nextLesson(kept, LESSONS);
  const begun = Object.keys(kept.log).length > 0;
  $('todayTitle').textContent = due ? `오늘 다시 볼 문장 ${due}개` : begun ? `오늘 ${todayCount(kept)}문장 했어요` : '영어 한 문장씩 듣고 따라 말하기';
  $('todaySay').textContent = [days > 1 && `${days}일째 이어서 하고 있어요`, due ? '전에 어려웠던 문장이에요' : soon && `${soon.days === 1 ? '내일' : `${soon.days}일 뒤에`} 다시 나올 문장 ${soon.count}개`].filter(Boolean).join(' · ') || HOW;
  $('go').textContent = due ? '복습하기' : `${begun && seenCount(kept, lesson.id) ? '이어서 하기' : begun ? '다음 대화 하기' : '첫 대화 시작하기'}: ${lesson.title}`;
  $('go').onclick = due ? review : () => openLesson(lesson);
  for (const button of $('places').children) button.setAttribute('aria-pressed', String(button.dataset.place === place));
  $('lessons').hidden = place === 'own';
  $('ownBox').hidden = place !== 'own';
  $('lessons').replaceChildren(...LESSONS.filter((one) => one.place === place).sort((a, b) => a.level - b.level).map((one) => make('button', { type: 'button', onclick: () => openLesson(one) }, make('b', { textContent: one.title }), make('span', { textContent: `${LEVELS[one.level]} · ${wordFor(one.id, one.lines.length)}` }))));
  $('ownList').hidden = !kept.own.length;
  $('ownList').replaceChildren(...kept.own.map((one) => {
    const erase = make('button', { type: 'button', textContent: '지우기', onclick: () => eraseOwn(one) });
    erase.setAttribute('aria-label', `${one.title} 지우기`);
    return make('li', {}, make('button', { type: 'button', onclick: () => openOwn(one) }, make('b', { textContent: one.title }), make('span', { textContent: wordFor(one.id, one.count) })), erase);
  }));
  show('start');
}

/* ---------- 연습할 것 열기 ---------- */
const itemsOf = (id, lines, sounds) => lines.map((line, i) => ({ key: keyOf(id, i), ...line, sound: async () => (await sounds())[i] }));
function openLesson(lesson) {
  place = lesson.place;
  begin({ title: lesson.title, id: lesson.id, items: itemsOf(lesson.id, lesson.lines, () => lessonSounds(lesson.id)), at: nextLine(kept, lesson.id, lesson.lines.length) });
}
const GONE = '넣어 둔 소리를 찾지 못했어요. 브라우저 기록을 지우면 같이 지워져요. 파일을 다시 넣어 주세요';
async function openOwn(one, at = nextLine(kept, one.id, one.count)) {
  const own = await loadOwn(one.id);
  if (!own) { toast(GONE, false, 9000); return; }
  begin({ title: one.title, id: one.id, own, items: itemsOf(one.id, own.lines, async () => own.sounds), at });
}
async function review() {
  const items = [];
  for (const key of dueKeys(kept)) {
    const { id, at } = partsOf(key);
    const lesson = LESSONS.find((one) => one.id === id);
    const own = lesson ? null : await loadOwn(id);
    const all = lesson ? itemsOf(id, lesson.lines, () => lessonSounds(id)) : own ? itemsOf(id, own.lines, async () => own.sounds) : [];
    if (all[at]) items.push(all[at]); else unmark(kept, key); // 지운 자료의 문장
  }
  if (!items.length) { save(); home(); return; }
  begin({ title: REVIEW, id: null, items, at: 0 });
}
/** cut: 이 자료에 대해 꼭 알릴 말 */
function begin({ cut = '', ...next }) {
  run = { done: new Set(), hard: new Set(), ...next };
  show('desk');
  setWay(canRecord() ? kept.set.way : 'write');
  say(cut);
  line(run.at, true);
}

const say = (text) => { $('cut').hidden = !text; $('cut').textContent = text; };

/* ---------- 한 문장 ---------- */
const item = () => run.items[run.at];
const koOf = () => { const { ko, machine } = item(); return machine && ko ? `${ko} (컴퓨터 번역)` : ko; };
function line(at, first = false) {
  hush();
  mic?.cancel();
  fill(at);
  if (!first || matchMedia('(pointer: fine)').matches) $('hear').focus({ preventScroll: true });
  const main = kept.set.way === 'write' ? $('checkTyped') : $('speak');
  if ($('desk').getBoundingClientRect().top < 0 || main.getBoundingClientRect().bottom > window.innerHeight) root.scrollIntoView({ block: 'start' }); // 결과까지 내려왔던 화면을 다시 위로
  hear();
}
/** at 번째 문장을 화면에 */
function fill(at) {
  $('hardSay').textContent = HARD;
  turn += 1;
  run.at = at;
  mine = null;
  const { key, en, by } = item();
  $('by').hidden = !by;
  $('by').textContent = by ? `${by}의 말` : '';
  $('title').textContent = run.title;
  $('spot').textContent = `${at + 1} / ${run.items.length}`;
  $('share').value = at / run.items.length;
  $('en').textContent = en;
  $('ko').textContent = koOf();
  $('read').textContent = item().read ?? '';
  $('hard').checked = Boolean(kept.cards[key]);
  $('typed').value = '';
  $('before').disabled = at === 0;
  $('fix').hidden = !run.own;
  $('korean').hidden = !run.own || run.items.some((one) => one.ko);
  stage('ready');
}
/** ready 말하기 전 · talking 말하는 중 · done 견주는 중 */
function stage(name) {
  const write = kept.set.way === 'write';
  $('speakBox').hidden = write || name === 'done';
  $('writeBox').hidden = !write || name === 'done';
  $('speak').hidden = name === 'talking';
  $('talking').hidden = name !== 'talking';
  $('result').hidden = name !== 'done';
  $('skip').hidden = name === 'done';
  $('see').hidden = name === 'done';
  $('hearRow').hidden = name === 'done' && !write; // 견주는 곳에 '원래 소리'가 있음
  root.dataset.stage = name;
  look();
}
/** 가린 글은 맞춰 본 뒤에 보여 줌 */
function look() {
  const done = root.dataset.stage === 'done';
  const write = kept.set.way === 'write';
  $('seeEn').checked = kept.set.en && !write;
  $('seeEn').closest('label').hidden = write; // 받아 적기는 늘 가림
  $('seeKo').checked = kept.set.ko;
  const en = (kept.set.en && !write) || done;
  $('en').classList.toggle('is-veiled', !en); // 자리는 남겨 단추가 움직이지 않게
  $('en').setAttribute('aria-hidden', String(!en));
  $('seeRead').checked = kept.set.read;
  $('seeRead').closest('label').hidden = write || !item().read;
  $('read').hidden = !kept.set.read || !item().read || (write && !done); // 받아 적을 때는 답이 보이므로 맞춰 본 뒤에
  $('ko').hidden = !(kept.set.ko || done) || !item().ko;
  $('seeKo').closest('label').hidden = !item().ko;
}
function setWay(way) {
  kept.set.way = way;
  for (const button of $('ways').children) button.setAttribute('aria-pressed', String(button.dataset.way === way));
}

/** 소리를 틀고, 나오는 동안 그 단추를 칠해 둠 */
async function play(sound, { button, ...how } = {}) {
  const playing = playSound(sound, how);
  button?.classList.add('is-on');
  try { return await playing; } finally { button?.classList.remove('is-on'); }
}
async function hear(speed = 1, button = $(speed === 1 ? 'hear' : 'slow')) {
  const mineTurn = turn;
  try {
    const sound = await item().sound();
    if (mineTurn === turn) await play(sound, { speed, button });
  } catch (e) { toast(reason(e), false, 7000); console.warn(e); }
}

/* ---------- 말하기 ---------- */
async function speak() {
  const now = turn;
  hush();
  $('speak').disabled = true;
  try {
    const sound = await item().sound();
    const opened = await listen(sound.wave.length / sound.rate, (loud) => { $('level').style.transform = `scaleX(${loud})`; });
    if (now !== turn) { opened.cancel(); return; }
    mic = opened;
    stage('talking');
    const heard = await mic.done;
    mic = null;
    if (now !== turn) return;
    if (!heard) { stage('ready'); toast('말소리가 들리지 않았어요. 마이크 가까이에서 다시 말해 주세요. 계속 이러면 다른 마이크가 골라져 있는지 보세요', false, 8000); return; }
    mine = heard;
    await showSpoken(sound, now);
  } catch (e) {
    mic = null;
    stage('ready');
    toast(reason(e), false, 9000);
    console.warn(e);
  } finally { $('speak').disabled = false; }
}

const secondsOf = ({ wave, rate }) => wave.length / rate;
const HARD = $('hardSay').textContent;
/** 원래 소리의 몇 배 걸렸는지 → 할 말 */
const paceOf = (times) => (times > 1.6 ? '낱말 사이를 조금 더 이어서 말해 보세요.' : times > 1.25 ? '원래보다 조금 느려요.' : times > 0.85 ? '빠르기가 비슷해요.' : times > 0.7 ? '원래보다 조금 빨라요.' : '조금 더 천천히, 끝까지 말해 보세요.');
const TUNE = { flat: ' 높낮이는 원래보다 밋밋해요. 힘주는 낱말에서 목소리를 더 올려 보세요.', alive: ' 높낮이도 잘 살아 있어요.' };
async function showSpoken(sound, now) {
  finished();
  stage('done');
  $('compare').hidden = false;
  $('words').hidden = $('resultSay').hidden = $('wordsSay').hidden = true;
  const [first, second] = [secondsOf(sound), secondsOf(mine)];
  $('advice').textContent = `원래 ${first.toFixed(1)}초, 나 ${second.toFixed(1)}초. ${paceOf(second / first)}${TUNE[liveliness(sound, mine)] ?? ''}`;
  $('spokenSay').hidden = false;
  draw($('picture'), sound, mine);
  const ready = await earReady();
  if (now !== turn) return;
  $('check').hidden = ready;
  $('result').focus({ preventScroll: true });
  if (ready) await checkSpoken(now);
  if (now === turn) $('result').scrollIntoView({ block: 'nearest' });
}

/** 컴퓨터가 알아들은 말과 견줌 */
async function checkSpoken(now = turn) {
  const spoken = mine;
  const { en, key } = item();
  $('resultSay').hidden = false;
  $('resultSay').textContent = '듣고 있어요…';
  let team = null;
  let trouble = null;
  const load = (progress, signal) => listeners(progress, signal).catch((e) => { trouble = e; });
  if (await earReady()) team = await load(() => {}, new AbortController().signal);
  else {
    team = await long('영어를 알아듣는 파일을 받는 중', (watch) => { const quit = new AbortController(); watch.onCancel(() => quit.abort()); return load((ratio) => watch.onProgress(ratio), quit.signal); });
  }
  if (now !== turn || spoken !== mine) return;
  if (!team) { $('resultSay').hidden = true; if (trouble && trouble.name !== 'AbortError') toast(reason(trouble), false, 9000); return; }
  $('check').hidden = $('spokenSay').hidden = true;
  const words = await hearSentence(spoken);
  if (now !== turn || spoken !== mine) return;
  const { score, words: list } = heardAs(en, words.map((w) => w.text).join(' '));
  showWords(list, score, { small: '작은 글자는 컴퓨터가 들은 말이에요', none: words.length ? '다른 말로 들렸어요. 원래 소리를 듣고 다시 따라 해 보세요' : '알아들은 말이 없어요. 조금 더 크고 또렷하게 말해 보세요', all: '모든 낱말을 알아들었어요', some: (n, all) => `${all}낱말 중 ${n}낱말을 알아들었어요` });
  judge(key, score);
}

/** 낱말마다 맞았는지. 틀린 것 아래에 들린(적은) 말, 누르면 그 낱말만 들려줌 */
function showWords(list, score, say) {
  const right = list.filter((w) => w.ok).length;
  $('resultSay').hidden = $('words').hidden = false;
  $('resultSay').textContent = !right ? say.none : right === list.length ? say.all : say.some(right, list.length);
  $('resultSay').classList.toggle('is-good', score >= GOOD);
  $('spokenSay').hidden = true;
  $('wordsSay').hidden = right === list.length;
  $('wordsSay').textContent = `빨간 낱말을 누르면 그 낱말만 천천히 들려줘요. ${say.small}`;
  $('words').replaceChildren(...list.flatMap(({ text, ok, heard }, i) => {
    const el = ok ? make('span', { textContent: text }) : make('button', { type: 'button', className: 'is-off', onclick: (e) => hearWord(i, e.currentTarget) }, make('b', { textContent: text }), make('small', { textContent: heard || '못 들음' }));
    return [i ? ' ' : '', el];
  }));
  $('words').setAttribute('aria-label', list.filter((w) => !w.ok).map((w) => `${w.text}: ${heardWord(w)}`).join(', ') || say.all);
}
/** i 번째 낱말만 천천히. 어디인지 모르면(내 자료이고 부품이 없음) 문장을 천천히 */
async function hearWord(i, button) {
  const now = turn;
  hush();
  try {
    const { key, en, sound } = item();
    const { id, at } = partsOf(key);
    const whole = await sound();
    const starts = await startsOf(id, at, whole, en);
    if (now === turn) await play(starts ? cutWord(whole, starts, i) : whole, { speed: SLOW, button });
  } catch (e) { toast(reason(e), false, 7000); console.warn(e); }
}
const heardWord = ({ heard }) => (heard ? `${heard}로 들림` : '못 들음');

/** 결과에 따라 다시 볼 날을 정함 */
function judge(key, score) {
  const good = score >= GOOD;
  if (run.id === null) reviewed(kept, key, good);
  else if (!good && !kept.cards[key]) { markHard(kept, key); run.hard.add(key); }
  if (!good) run.hard.add(key); else run.hard.delete(key);
  $('hard').checked = Boolean(kept.cards[key]);
  $('hardSay').textContent = good ? HARD : '잘 안 된 문장이라 내일 다시 나와요';
  save();
}

/* ---------- 받아 적기 ---------- */
function checkTyped() {
  const typed = $('typed').value.trim();
  if (!typed) { toast('들리는 대로 적어 주세요. 안 들리는 낱말은 빼도 돼요'); $('typed').focus(); return; }
  const { en, key } = item();
  finished();
  stage('done');
  $('compare').hidden = true;
  const { score, words } = heardAs(en, typed);
  showWords(words.map((w) => ({ ...w, heard: w.heard || '빠짐' })), score, { small: '작은 글자는 내가 적은 말이에요', none: '이번에는 어려웠네요. 글을 보면서 한 번 더 들어 보세요', all: '모두 맞았어요', some: (n, all) => `${all}낱말 중 ${n}낱말 맞았어요` });
  $('advice').textContent = `적은 글: ${typed}`;
  judge(key, score);
  $('next').focus({ preventScroll: true });
  $('result').scrollIntoView({ block: 'nearest' });
}

/* ---------- 넘어가기 ---------- */
/** 이 문장을 했다고 적음 (한 번만) */
function finished() {
  const { key } = item();
  if (run.done.has(key)) return;
  run.done.add(key);
  const { id, at } = partsOf(key);
  practiced(kept, id, at);
  save();
}
function next() {
  if (run.at + 1 < run.items.length) { line(run.at + 1); return; }
  finish();
}
function finish() {
  turn += 1;
  const hard = run.items.filter(({ key }) => run.hard.has(key));
  const days = streak(kept);
  const skipped = run.items.filter(({ key }) => !run.done.has(key) && !kept.seen[partsOf(key).id]?.includes(partsOf(key).at));
  $('endTitle').textContent = !run.done.size ? '모두 건너뛰었어요' : run.id === null ? '복습을 끝냈어요' : `${run.title} 끝`;
  $('endSay').textContent = `이번에 ${run.done.size}문장, 오늘 모두 ${todayCount(kept)}문장${days > 1 ? `, ${days}일째 이어서` : ''}`;
  const soon = nextReview(kept);
  $('endNext').textContent = soon ? `어려웠던 문장은 ${soon.days === 1 ? '내일' : `${soon.days}일 뒤에`} 다시 나와요 (${soon.count}문장). 이 페이지를 홈 화면이나 즐겨찾기에 넣어 두세요.` : '이 페이지를 홈 화면이나 즐겨찾기에 넣어 두면 다음에 이어서 할 수 있어요.';
  $('endList').replaceChildren(...hard.map(({ en, ko }) => make('li', {}, make('b', { textContent: en, lang: 'en' }), make('span', { textContent: ko }))));
  $('hardAgain').hidden = !hard.length;
  $('hardAgain').onclick = () => begin({ title: run.title, id: run.id, own: run.own, items: hard, at: 0 });
  $('skippedAgain').hidden = !skipped.length;
  $('skippedAgain').textContent = `건너뛴 ${skipped.length}문장 하기`;
  $('skippedAgain').onclick = () => begin({ title: run.title, id: run.id, own: run.own, items: skipped, at: 0 });
  const onward = nextLesson(kept, LESSONS.filter((one) => one.id !== run.id)); // 건너뛰고 끝냈어도 같은 대화를 다시 권하지 않음
  $('onward').textContent = `다음 대화 하기: ${onward.title}`;
  $('onward').onclick = () => openLesson(onward);
  show('end');
  $('end').focus({ preventScroll: true });
}

/** 지금 문장부터 끝까지 이어 듣기 */
let playingAll = false;
async function hearAll() {
  if (playingAll) { hush(); return; }
  playingAll = true;
  $('hearAll').textContent = '멈추기';
  let heard = false; // 끝 문장까지 들었는지
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    for (let at = run.at; run && at < run.items.length; at += 1) {
      if (at !== run.at) fill(at);
      const now = turn;
      const sound = await item().sound();
      if (now !== turn || !(await play(sound)) || now !== turn) break;
      await new Promise((ok) => { setTimeout(ok, 500); });
      if (now !== turn) break;
      heard = at === run.items.length - 1;
    }
    if (heard) { fill(0); toast('다 들었어요. 이제 첫 문장부터 해 보세요'); }
  } catch (e) { toast(reason(e), false, 7000); console.warn(e); } finally { playingAll = false; $('hearAll').textContent = '끝까지 이어 듣기'; awake?.release().catch(() => {}); }
}

/* ---------- 내 파일 ---------- */
const CAPTION = /\.(srt|smi|sami|vtt|ass|ssa)$/i;
const nameOf = (file) => file.name.normalize('NFC').replace(/\.\w{1,5}$/, '') || '내 파일';
/** 고른 파일들: 영상·음성 하나와, 있으면 자막들 */
async function take(files) {
  const note = files.length === 1 && files.find((file) => /\.txt$/i.test(file.name)); // 글 파일은 적어 넣은 것과 같음
  if (note) { typedText = decode(new Uint8Array(await note.arrayBuffer())); askTyped(); return; }
  const film = files.find((file) => !CAPTION.test(file.name));
  if (!files.length) return;
  if (!film) { toast('자막만 고르셨어요. 영상이나 음성 파일을 같이 골라 주세요', false, 7000); return; }
  const opened = await busy('파일을 여는 중', async () => {
    const texts = await Promise.all(files.filter((file) => CAPTION.test(file.name)).map(async (file) => decode(new Uint8Array(await file.arrayBuffer()))));
    return { captions: texts.length ? linesFrom(texts) : null, source: await openSound(film), ready: await earReady() };
  });
  if (!opened) return;
  const { captions, source, ready } = opened;
  const parts = Array.from({ length: Math.ceil(source.seconds / MOST - 0.05) || 1 }, (_, i) => [String(i * MOST), `${(i * MOST) / 60}분부터 ${Math.min((i + 1) * MOST, Math.ceil(source.seconds / 60) * 60) / 60}분까지`]);
  const heavy = !captions && !ready;
  const start = ({ from = 0 } = {}) => makeOwn(source, { title: `${nameOf(film)}${Number(from) ? ` (${from / 60}분부터)` : ''}`, from: Number(from), captions });
  if (parts.length < 2 && !heavy) { start(); return; }
  askOptions({
    name: parts.length > 1 ? '어느 부분을 연습할까요?' : '영어를 받아쓸까요?', button: '시작하기',
    hint: [parts.length > 1 && `한 번에 ${MOST / 60}분씩 나눠요.`, heavy && '영어를 알아듣는 파일을 처음 한 번 받아요 (107MB, 와이파이를 권해요). 영어 자막 파일이 있으면 영상과 같이 고르세요. 그러면 받지 않아도 돼요.'].filter(Boolean).join(' '),
    fields: parts.length > 1 ? [{ name: 'from', type: 'select', label: '부분', options: parts, start: '0' }] : [],
  }, start);
}
async function makeOwn(source, { title, ...how }) {
  const made = await long('파일을 여는 중', (watch) => readOwn(source, how, watch));
  if (made) startOwn(made, title);
}
/** 영어 글을 적어 넣고, 읽어 줄 목소리를 만듦 */
async function askTyped() {
  const ready = await voiceReady();
  askOptions({
    name: '연습할 영어 글', button: '연습 시작하기',
    hint: `면접 답변이나 발표문을 넣으면 문장마다 읽어 줘요. 우리말 뜻은 다음 줄에 적으면 같이 보여요.${ready ? '' : ` 목소리를 처음 한 번 받아요 (${VOICE_MB}MB, 와이파이를 권해요).`}`,
    fields: [
      { name: 'text', type: 'area', label: '영어 글', start: typedText, example: 'I have worked in sales for five years.\n저는 5년 동안 영업을 했습니다.', check: (text) => (fromTyped(text).lines.length ? '' : !text.trim() ? '연습할 영어 글을 적어 주세요' : '영어 문장이 없어요. 뜻만 적지 말고 영어 문장도 적어 주세요') },
      { name: 'voice', type: 'select', label: '목소리', options: [['F2', '여자'], ['M3', '남자']], start: 'F2' },
      { name: 'speed', type: 'select', label: '빠르기', options: [['0.7', '느리게'], ['0.8', '보통'], ['0.95', '빠르게']], start: '0.8' },
    ],
  }, async ({ text, voice, speed }) => {
    typedText = text;
    const { lines, more } = fromTyped(text);
    const made = await long('목소리를 준비하는 중', (watch) => speakLines(lines, { voice, speed: Number(speed) }, watch));
    if (!made) return;
    typedText = '';
    startOwn(made, titleOf(lines[0]), more ? `한 번에 ${MOST_LINES}문장까지라 뒤의 ${more}문장은 빠졌어요` : '');
  });
}
let typedText = ''; // 만들다 그만둬도 적은 글이 남게
async function startOwn(made, title, cut = '') {
  place = 'own';
  const id = `own${Date.now()}`;
  const stored = await keepOwn(id, made);
  if (stored) { kept.own = [{ id, title, count: made.lines.length }, ...kept.own]; await save(); }
  const sounds = made.sounds.map((wave) => ({ wave: Float32Array.from(wave, (v) => v / 32767), rate: EAR }));
  begin({ title, id, own: { lines: made.lines, sounds }, items: itemsOf(id, made.lines, async () => sounds), at: 0, cut: [cut, stored ? '' : '브라우저에 자리가 없어 이번에만 연습할 수 있어요'].filter(Boolean).join('. ') });
}
let erased = null;
function eraseOwn(one) {
  erased = { one, at: kept.own.indexOf(one), cards: Object.fromEntries(Object.entries(kept.cards).filter(([key]) => partsOf(key).id === one.id)), seen: kept.seen[one.id] };
  kept.own = kept.own.filter((other) => other !== one);
  for (const key of Object.keys(erased.cards)) unmark(kept, key);
  delete kept.seen[one.id];
  save();
  home();
  toast(`${one.title} 자료를 지웠어요`, true);
  const mineErase = erased;
  setTimeout(() => { if (erased === mineErase) { forgetOwn(one.id); erased = null; } }, 7000); // 되돌릴 틈을 두고 소리를 지움
}
function undoErase() {
  if (!erased) return;
  kept.own.splice(erased.at, 0, erased.one);
  Object.assign(kept.cards, erased.cards);
  if (erased.seen) kept.seen[erased.one.id] = erased.seen;
  erased = null;
  save();
  home();
}
const storeOwn = (id = run.id) => keepOwn(id, { lines: run.own.lines, sounds: run.own.sounds.map(({ wave }) => Int16Array.from(wave, (v) => v * 32767)) });
function fixText() {
  hush();
  const { key } = item();
  askOptions({ name: '글 고치기', button: '고치기', hint: '이 문장의 영어와 우리말을 고쳐요.', fields: [{ name: 'en', type: 'text', label: '영어', start: item().en, need: '영어 문장을 적어 주세요' }, { name: 'ko', type: 'text', label: '우리말 뜻 (비워도 돼요)', start: item().ko }, ...(run.own.lines.length > 1 ? [{ name: 'drop', type: 'check', label: '이 문장은 빼기 (잘못 나뉜 것)', start: false }] : [])] }, async ({ en, ko, drop }) => {
    const { id, at } = partsOf(key);
    if (drop) {
      for (const list of [run.own.lines, run.own.sounds]) list.splice(at, 1);
      dropLine(kept, id, at);
      await Promise.all([storeOwn(id), save()]);
      openOwn(kept.own.find((one) => one.id === id) ?? { id, title: run.title, count: run.own.lines.length }, Math.min(at, run.own.lines.length - 1));
      return;
    }
    Object.assign(run.own.lines[at], { en: en.trim(), ko: ko.trim(), machine: false });
    Object.assign(item(), run.own.lines[at]);
    storeOwn();
    line(run.at);
  });
}
async function attachKorean() {
  hush();
  const said = await long('우리말로 옮기는 중', (watch) => addKorean(run.own.lines, watch));
  if (!said) return;
  run.own.lines.forEach((one, i) => { Object.assign(one, { ko: said[i], machine: true }); });
  for (const one of run.items) Object.assign(one, run.own.lines[partsOf(one.key).at]);
  await storeOwn();
  $('ko').textContent = koOf();
  $('korean').hidden = true;
  look();
  toast('우리말 뜻을 붙였어요. 컴퓨터가 옮긴 것이라 틀릴 수 있어요');
}

/* ---------- 잇기 ---------- */
setupUi({ undo: undoErase });
for (const button of $('places').children) button.addEventListener('click', () => { place = button.dataset.place; home(); });
for (const button of $('ways').children) button.addEventListener('click', () => { if (button.dataset.way === 'speak' && !canRecord()) { toast('이 브라우저는 마이크를 쓸 수 없어요. 크롬이나 사파리에서 열어 주세요', false, 7000); return; } mic?.cancel(); turn += 1; setWay(button.dataset.way); save(); stage('ready'); });
for (const [id, key] of [['seeEn', 'en'], ['seeKo', 'ko'], ['seeRead', 'read']]) $(id).addEventListener('change', (e) => { kept.set[key] = e.target.checked; save(); look(); });
$('hear').addEventListener('click', () => hear());
$('slow').addEventListener('click', () => hear(SLOW));
$('speak').addEventListener('click', speak);
$('spoken').addEventListener('click', () => mic?.stop());
$('hearFirst').addEventListener('click', () => hear(1, $('hearFirst')));
$('hearMine').addEventListener('click', () => { if (mine) play(mine, { button: $('hearMine') }); });
$('check').addEventListener('click', () => askOptions({ name: '틀린 낱말 찾기', button: '받고 찾기', hint: '컴퓨터가 내 말을 듣고 낱말마다 맞았는지 알려 줘요. 처음 한 번 107MB를 받으니 와이파이에서 하세요. 다음부터는 저절로 알려 주고, 안 받아도 듣고 따라 하는 연습은 돼요.' }, () => checkSpoken()));
$('hard').addEventListener('change', (e) => { const { key } = item(); if (e.target.checked) { markHard(kept, key); run.hard.add(key); } else { unmark(kept, key); run.hard.delete(key); } save(); });
$('again').addEventListener('click', () => { turn += 1; $('typed').value = ''; stage('ready'); if (kept.set.way === 'speak') speak(); else { hear(); $('typed').focus({ preventScroll: true }); } });
$('next').addEventListener('click', next);
$('skip').addEventListener('click', next);
$('before').addEventListener('click', () => line(run.at - 1));
$('hearAll').addEventListener('click', hearAll);
$('leave').addEventListener('click', () => { turn += 1; home(); });
$('endLeave').addEventListener('click', home);
$('typed').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); checkTyped(); } });
$('writeBox').addEventListener('submit', (e) => { e.preventDefault(); checkTyped(); });
$('fix').addEventListener('click', fixText);
$('korean').addEventListener('click', attachKorean);
$('pickFile').addEventListener('click', () => $('file').click());
$('typeOwn').addEventListener('click', askTyped);
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
root.addEventListener('keydown', (e) => { // 자판: 빈칸 듣기, 오른쪽 다음, 왼쪽 앞
  if ($('desk').hidden || root.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') next();
  else if (e.key === 'ArrowLeft' && run.at) line(run.at - 1);
});
for (const type of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files') || $('start').hidden) return;
    e.preventDefault();
    root.classList.toggle('is-over', type === 'dragover');
    if (type === 'drop' && !root.querySelector('dialog[open]')) take([...e.dataTransfer.files]);
  });
}
window.addEventListener('pagehide', () => mic?.cancel());
let resized;
window.addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(async () => { if (mine && !$('compare').hidden) draw($('picture'), await item().sound(), mine); }, 200); });

home();
box.get('all').then((stored) => { kept = read(stored); if (!run) home(); });
toFetch('en').then((size) => { if (!size) $('korean').textContent = '우리말 뜻 붙이기'; }).catch(() => {});
root.classList.add('is-ready');
