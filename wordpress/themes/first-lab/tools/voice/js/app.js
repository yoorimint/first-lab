// 화면 묶기: 글 넣기 → 목소리 고르기 → 문장마다 만들기 → 듣고 고치기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { length, remaining } from '../../video/js/plan.js';
import { toMp3, toWav } from '../../mr/js/save.js';
import { isReady, sampleOf, speakers, WEIGHT } from './libs.js';
import { toLines, toSrt } from './lines.js';
import { guess } from './names.js';
import { foreign, reading } from './read.js';
import { joinAll, repeat, squeeze, tidy } from './sound.js';
import { RATE } from './speak.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const LIMIT = 5000;
const PER_SECOND = 7.5; // 보통 빠르기에서 1초에 읽는 글자 수
const DRAFT = 'fl-voice-text'; // 창이 꺼져도 적던 글이 남게
const NAMES = 'fl-voice-names'; // 영어 이름을 읽는 법도
const CLEAR = 1.2; // 모델이 또렷이 읽는 가장 빠른 말. 더 빠르게는 만든 뒤에 당김
const EXAMPLES = {
  shorts: '월세 계약하기 전에 이 세 가지는 꼭 보세요.\n첫째, 등기부등본에서 집주인 이름을 확인합니다. 둘째, 보증금 1,000만 원은 집주인 이름으로 된 계좌에 넣습니다. 셋째, 이사한 날 바로 전입신고를 합니다.\n이 세 가지만 지켜도 보증금을 지킬 가능성이 훨씬 높아집니다.',
  shop: '안녕하세요. 저희 매장을 찾아 주신 고객님께 안내 말씀 드립니다.\n오늘 영업은 오후 9시에 마칩니다. 계산은 8시 50분까지 부탁드립니다.\n오늘도 찾아 주셔서 감사합니다.',
  phone: '안녕하세요. 퍼스트상사입니다.\n지금은 상담 시간이 아닙니다. 상담 시간은 평일 오전 9시부터 오후 6시까지입니다.\n급한 일은 010-1234-5678번으로 문자를 남겨 주시면 다음 날 연락드리겠습니다. 감사합니다.',
};

let names = {}; // { 'Cafe Lune': '카페 룬' }
let lines = []; // [{ text, end, said, seed, wave, fixing }]
let whole = null; // 이어 붙인 소리 { wave, spoken }
let round = 0; // 새로 만들기를 누를 때마다 하나씩. 앞의 일이 뒤늦게 끝나도 섞이지 않게
let how = { voice: 'F1', speed: 1.05 };
const made = new Map(); // 이미 만든 문장은 글을 조금 고쳐도 다시 만들지 않음
let single = null; // 지금 나는 목소리 예시나 한 문장

/* ---------- 글과 목소리 ---------- */
const voice = () => root.querySelector('[name=voice]:checked').value;
const nameOf = (value) => root.querySelector(`[name=voice][value=${value}]`).nextElementSibling.textContent;

function showSize() {
  const text = $('text').value.trim();
  const n = text.length;
  const seconds = text.replace(/[^가-힣A-Za-z0-9 .,!?]/g, '').length / PER_SECOND / (Number($('speed').value) / 1.05);
  $('size').textContent = !n ? `${LIMIT.toLocaleString('ko-KR')}자까지` : n > LIMIT ? `${n.toLocaleString('ko-KR')}자. ${LIMIT.toLocaleString('ko-KR')}자까지만 돼요` : `${n.toLocaleString('ko-KR')}자, 읽으면 약 ${length(seconds < 60 ? Math.ceil(seconds) : Math.round(seconds / 10) * 10)}`;
  try { localStorage.setItem(DRAFT, $('text').value); } catch { /* 저장을 막아 둔 브라우저 */ }
}

/** 글에 영어 이름이 있으면 어떻게 읽을지 적는 칸을 보여 줌 */
function showNames() {
  const words = foreign($('text').value).slice(0, 8);
  for (const word of words) names[word] ??= guess(word);
  $('names').hidden = !words.length;
  $('nameList').replaceChildren(...words.map((word) => {
    const input = make('input', { type: 'text', value: names[word], placeholder: '소리 나는 대로' });
    input.addEventListener('input', () => { names[word] = input.value; try { localStorage.setItem(NAMES, JSON.stringify(names)); } catch { /* 저장을 막아 둔 브라우저 */ } });
    return make('label', {}, make('span', { textContent: word }), input);
  }));
}

/** 목소리 예시나 한 문장을 틀고, 트는 동안 el 에 표시 */
function hear(src, el) {
  hush();
  $('player').pause();
  const mine = new Audio(src);
  const stop = () => { if (single !== mine) return; el.classList.remove('is-playing'); showRows(); };
  single = mine;
  mine.onended = mine.onpause = stop;
  el.classList.add('is-playing');
  showRows();
  mine.play().catch(() => { if (single === mine) toast('소리를 틀지 못했어요. 다시 눌러 주세요'); stop(); });
}
function hush() {
  const old = single;
  single = null;
  old?.pause();
  root.querySelectorAll('.is-playing').forEach((el) => el.classList.remove('is-playing'));
  showRows();
}

const say = (message) => { $('why').textContent = message; $('why').hidden = false; $('why').scrollIntoView({ block: 'center' }); };

/** 목소리 부품 (처음 한 번은 내려받음) */
async function ready() {
  const quit = new AbortController();
  const halted = new Promise((ok) => { quit.signal.onabort = () => ok('stopped'); });
  let failed;
  const team = await busy('준비하는 중', async () => {
    const first = !(await isReady());
    const began = performance.now();
    const all = Math.round(WEIGHT / 1e6);
    try {
      return await Promise.race([halted, speakers((r) => progress(r, r >= 1 ? '거의 준비됐어요' : first ? `목소리 파일을 받는 중 ${Math.round(r * all)}/${all}MB\n${remaining(r, (performance.now() - began) / 1000)}\n다음부터는 안 받아요` : '준비하는 중'), quit.signal)]);
    } catch (e) { failed = reason(e); return null; }
  }, { stop: () => quit.abort() });
  if (failed) say(failed);
  $('load').hidden = await isReady();
  return team === 'stopped' ? null : team;
}

/* ---------- 만들기 ---------- */
const keyOf = ({ said, seed }) => [how.voice, how.speed, seed, said].join('|');

async function start() {
  const text = $('text').value.trim();
  $('why').hidden = true;
  if (text.length > LIMIT) { say(`${LIMIT.toLocaleString('ko-KR')}자까지만 돼요. 글을 나눠서 해 주세요.`); return; }
  const next = toLines(text).map((line) => { const said = reading(line.text, names); return { ...line, auto: said, said, seed: 1 }; }).filter(({ said }) => said);
  if (!next.length) { say(text ? '읽을 수 있는 글자가 없어요. 한글·영어·숫자로 적어 주세요.' : '읽을 글을 먼저 적어 주세요.'); $('text').focus(); return; }
  hush();
  const team = await ready();
  if (!team) return;
  how = { voice: voice(), speed: Number($('speed').value) };
  const before = new Map(lines.map((line) => [line.text, line]));
  lines = next.map((line) => { const old = before.get(line.text); return old?.auto === line.auto ? { ...line, said: old.said, seed: old.seed } : line; }); // 고쳐 적은 읽는 말은 그대로
  for (const line of lines) line.wave = made.get(keyOf(line)) ?? null;
  $('list').replaceChildren(...lines.map(row));
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  $('work').scrollIntoView({ block: 'start' });
  round += 1;
  const mine = round;
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // 화면이 꺼지면 멈추므로
  const began = performance.now();
  const todo = lines.filter((line) => !line.wave);
  const size = (list) => list.reduce((n, { said }) => n + said.length, 0);
  const dropped = () => mine !== round;
  const tell = () => {
    if (dropped()) return;
    const ratio = todo.length ? size(todo.filter((l) => l.wave)) / size(todo) : 1;
    $('ratio').value = ratio;
    $('state').textContent = `만드는 중 ${lines.filter((l) => l.wave).length}/${lines.length}문장`;
    $('left').textContent = remaining(ratio, (performance.now() - began) / 1000) || '먼저 된 문장부터 들을 수 있어요';
    showRows();
  };
  whole = null;
  showWhole();
  tell();
  try {
    await Promise.all(todo.map(async (line) => { await speak(team, line, dropped); tell(); }));
  } catch (e) { if (!dropped()) { leave(); say(reason(e)); } }
  awake?.release();
  if (!dropped()) finish();
}

async function speak(team, line, dropped = () => false) {
  const key = keyOf(line);
  const wave = made.get(key) ?? await team.say(line.said, how.voice, { speed: Math.min(CLEAR, how.speed), seed: line.seed, dropped });
  if (!wave) return;
  if (!made.has(key)) made.set(key, squeeze(tidy(wave), Math.max(1, how.speed / CLEAR)));
  line.wave = made.get(key);
}

/** 문장을 모두 만들었으면 하나로 이음 */
function finish() {
  whole = lines.length && lines.every((line) => line.wave) ? joinAll(lines, Number($('gap').value)) : null;
  showWhole();
  showRows();
}

function showWhole() {
  const done = Boolean(whole);
  if ($('player').src) URL.revokeObjectURL($('player').src);
  if (done) $('player').src = URL.createObjectURL(toWav([whole.wave, whole.wave], RATE)); else $('player').removeAttribute('src');
  $('player').hidden = $('gapRow').hidden = !done;
  $('making').hidden = $('left').hidden = done;
  $('save').disabled = !done;
  if (done) $('state').textContent = `다 됐어요. ${lines.length}문장, ${length(whole.wave.length / RATE)}`;
}

/** 첫 화면으로. 만들던 것은 그만둠 */
function leave() {
  round += 1;
  hush();
  $('player').pause();
  $('start').hidden = false;
  for (const id of ['work', 'bar']) $(id).hidden = true;
  $('start').scrollIntoView({ block: 'start' });
}

/* ---------- 문장 목록 ---------- */
function row(line) {
  const listen = make('button', { type: 'button', textContent: '듣기' });
  const fix = make('button', { type: 'button', textContent: '고치기' });
  const said = make('p', { className: 'vo-said' });
  const state = make('span');
  const content = make('textarea', { rows: 2 });
  const words = make('textarea', { rows: 2 });
  const shown = make('p', { textContent: line.text });
  const again = make('button', { type: 'button', textContent: '다시 읽기' });
  const box = make('div', { className: 'vo-fix', hidden: true }, make('label', { className: 'pt-field' }, '글 (자막에 나와요)', content), make('label', { className: 'pt-field' }, '읽는 말 (소리 나는 대로 적으세요)', words), make('div', { className: 'vo-row' }, again, make('span', { textContent: '그대로 누르면 말투만 달라져요' })));
  const el = make('li', {}, shown, said, make('div', { className: 'vo-row' }, listen, fix, state), box);
  listen.addEventListener('click', () => { if (el.classList.contains('is-playing')) { hush(); return; } hear(URL.createObjectURL(toWav([line.wave, line.wave], RATE)), el); });
  fix.addEventListener('click', () => { box.hidden = !box.hidden; content.value = line.text; words.value = line.said; fix.textContent = box.hidden ? '고치기' : '닫기'; if (!box.hidden) { words.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); } });
  content.addEventListener('input', () => { words.value = reading(content.value, names); });
  again.addEventListener('click', () => redo(line, content.value.trim(), reading(words.value), again));
  line.show = () => {
    const busyNow = !line.wave;
    listen.hidden = fix.hidden = busyNow;
    listen.textContent = el.classList.contains('is-playing') ? '멈추기' : '듣기';
    state.textContent = busyNow ? '만드는 중' : '';
    shown.textContent = line.text;
    shown.classList.toggle('is-waiting', busyNow);
    said.textContent = `읽는 말: ${line.said}`;
    said.hidden = line.said.replace(/[\s,.]/g, '') === line.text.replace(/[\s,.]/g, '');
    again.disabled = busyNow;
  };
  return el;
}
const showRows = () => lines.forEach((line) => line.show?.());

/** 한 문장만 다시. 말이 그대로면 씨앗을 바꿔 다른 말투로 */
async function redo(line, text, said, button) {
  if (!said || !text) { toast('읽을 말을 적어 주세요'); return; }
  const mine = round;
  const old = { text: line.text, auto: line.auto, said: line.said, seed: line.seed, wave: line.wave };
  Object.assign(line, said === line.said ? { seed: line.seed + 1 } : { said, seed: 1 }, { text, auto: reading(text, names), wave: null });
  $('text').value = $('text').value.replace(old.text, () => text); // 처음 화면의 글도 같이
  showSize();
  hush();
  $('player').pause();
  $('save').disabled = true;
  showRows();
  try { await speak(await speakers(() => {}), line); } catch (e) { $('text').value = $('text').value.replace(text, () => old.text); Object.assign(line, old); toast(reason(e), false, 9000); }
  if (mine !== round) return;
  if (!$('making').hidden) { showRows(); return; } // 나머지를 아직 만드는 중
  finish();
  if (line.wave === old.wave) return;
  toast('다시 읽었어요. 전체 소리에도 넣었어요');
  button.closest('li').querySelector('.vo-row button').click(); // 바뀐 소리를 바로 들려줌
}

/* ---------- 저장 ---------- */
function askSave() {
  $('player').pause();
  hush();
  askOptions({
    name: '목소리 저장하기', button: '저장하기', hint: '영상이나 방송에 쓸 때는 설명란이나 화면에 AI 음성이라고 적어 주세요.',
    fields: [
      { name: 'type', type: 'radio', label: '파일 종류', options: [['mp3', 'MP3 (작고 어디서나 열림)'], ['wav', 'WAV (편집용, 큼)']], start: 'mp3' },
      { name: 'times', type: 'select', label: '되풀이 (안내방송·외우기)', options: [['1', '한 번'], ['2', '두 번 이어서'], ['3', '세 번 이어서'], ['5', '다섯 번 이어서']], start: '1' },
      { name: 'srt', type: 'check', label: '자막 파일(SRT)도 같이 저장', start: false },
    ],
  }, async ({ type, times, srt }) => {
    const title = (lines[0].text.slice(0, 21).match(/^.{6,20}(?=\s)/)?.[0] ?? lines[0].text.slice(0, 20)).trim(); // 낱말 가운데서 안 잘리게
    const name = safeName(`${title.replace(/[.,!?]+(?=\s|$)/g, '')}_${nameOf(how.voice)}`);
    const files = await busy('소리 파일을 만드는 중', async () => {
      const { wave, spoken } = repeat(whole, Number(times));
      let blob;
      if (type === 'wav') blob = toWav([wave, wave], RATE);
      else {
        const audio = new AudioBuffer({ length: wave.length, numberOfChannels: 2, sampleRate: RATE });
        for (const side of [0, 1]) audio.copyToChannel(wave, side);
        blob = await toMp3(audio, title, (r) => progress(r, `MP3로 바꾸는 중 ${Math.round(r * 100)}%`));
      }
      const note = `길이 ${length(wave.length / RATE)}, ${nameOf(how.voice)} 목소리`;
      return [{ name: `${name}.${type}`, blob, note }, ...(srt ? [{ name: `${name}.srt`, blob: new Blob(['\ufeff', toSrt(spoken)], { type: 'application/x-subrip' }) }] : [])];
    });
    if (files) showResult(files, { save: true });
  });
}

/* ---------- 잇기 ---------- */
let undone = ''; // 예시를 누르기 전에 적던 글
setupUi({ undo: () => { $('text').value = undone; showSize(); showNames(); } });
try { $('text').value ||= localStorage.getItem(DRAFT) ?? ''; } catch { /* 저장을 막아 둔 브라우저 */ }
try { names = JSON.parse(localStorage.getItem(NAMES)) ?? {}; } catch { /* 처음이거나 저장을 막아 둔 브라우저 */ }
showSize();
showNames();
isReady().then((yes) => { $('load').hidden = yes; });
$('text').addEventListener('input', () => { $('why').hidden = true; showSize(); showNames(); });
$('speed').addEventListener('change', showSize);
root.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => {
  const now = $('text').value.trim();
  if (now && !Object.values(EXAMPLES).includes(now)) { undone = $('text').value; toast('적던 글을 예시로 바꿨어요', true); }
  $('text').value = EXAMPLES[b.dataset.example];
  $('why').hidden = true;
  showSize();
  showNames();
}));
$('voices').addEventListener('click', (e) => { if (e.target.name === 'voice') hear(sampleOf(e.target.value), e.target.closest('label')); }); // 화살표로 옮겨도, 이미 고른 것을 눌러도
$('make').addEventListener('click', start);
$('halt').addEventListener('click', () => { leave(); toast('그만뒀어요. 만든 문장은 남아 있어 다시 하면 이어서 해요'); });
$('back').addEventListener('click', leave);
$('gap').addEventListener('change', finish);
$('player').addEventListener('play', () => hush());
$('save').addEventListener('click', askSave);
root.classList.add('is-ready');
