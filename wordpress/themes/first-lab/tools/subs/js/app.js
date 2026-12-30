// 화면 묶기: 파일 넣기 → 소리에 맞추기·옮기기·합치기·꺼내기 → 확인하고 고치기 → 저장
import { decode } from '../../pdf/js/decode.js';
import { zipLib } from '../../pdf/js/libs.js';
import { pack } from '../../pdf/js/pack.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { captionAt, drawCaption, readyFont } from '../../dictation/js/burn.js';
import { openMovie, paintOver } from '../../video/js/movie.js';
import { remaining } from '../../video/js/plan.js';
import { clock, dropped, explain, NOT_MINE, parseSeconds, polish, polished, slide, spell } from './cues.js';
import { bare, flatten, read, tidy, toEucKr, write } from './formats.js';
import { fit, sample, voiceIn, voiceOf } from './listen.js';
import { between, moveAll, together } from './match.js';
import { subtitlesIn } from './mkv.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const player = $('player');
const EDITABLE = (() => { try { const p = document.createElement('p'); p.contentEditable = 'plaintext-only'; return 'plaintext-only'; } catch { return 'true'; } })();
const touch = matchMedia('(pointer: coarse)').matches;

let tracks = []; // [{ name, cues: [{ n, from, to, text }] }] 말마다 하나. cue 는 고치지 않고 새로 만듦 (되돌리기가 쉬움)
let view = 0; // 보고 있는 말
let film = null; // { file, name, voice, seconds }
let name = '';
let kind = 'srt';
let past = []; // 되돌릴 tracks 들
let safe = true; // 저장했는지
let picked = -1; // 마지막으로 누른 줄
let hand = null; // 직접 맞추는 중 { base: 처음 tracks, spots }
let shown = []; // 화면에 띄울 자막 (겹치지 않게 나눈 것)

const cues = () => tracks[view].cues;
const baseName = (file) => file.name.replace(/\.\w{1,5}$/, '') || '자막';
const fileName = (text) => text.replace(/[\\/:*?"<>|]+/g, '_').trim() || '자막';

/* ---------- 파일 읽기 ---------- */
const FILM = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|ts|m2ts|mpe?g|3gp|mp3|m4a|wav|ogg|flac|aac)$/i;
const isFilm = (file) => /^(video|audio)\//.test(file.type) && !/\.ass$/i.test(file.name) || FILM.test(file.name);
const SUBS = '.smi,.srt,.vtt,.ass,.ssa,.sub,.txt';
const NOT_SUBS = [
  [/\.(zip|7z|rar|alz|egg)$/i, '압축 파일이에요. 먼저 풀어서 안에 든 자막 파일을 골라 주세요'],
  [/\.(sup|idx)$/i, '글이 아니라 그림으로 된 자막이라 읽을 수 없어요'],
];

/** 자막 파일 → { kind, tracks, name } */
async function readSubs(file) {
  if (isFilm(file)) throw new Error('이건 영상이나 소리 파일이에요. 자막 파일(SMI, SRT)을 골라 주세요');
  const why = NOT_SUBS.find(([ending]) => ending.test(file.name))?.[1];
  if (why) throw new Error(why);
  if (!file.size) throw new Error('빈 파일이에요. 다른 파일을 골라 주세요');
  if (file.size > 30e6) throw new Error('자막 파일이 아니에요. SMI, SRT, VTT, ASS 파일을 골라 주세요');
  const raw = decode(new Uint8Array(await file.arrayBuffer()));
  if (raw === null) throw new Error(/\.sub$/i.test(file.name) ? NOT_SUBS[1][1] : '자막 파일이 아니에요. SMI, SRT, VTT, ASS 파일을 골라 주세요');
  return { ...read(raw), name: baseName(file) };
}

/** 파일 고르는 창. films 면 영상까지 */
function choose({ films = false, many = false }) {
  const input = $('file');
  input.accept = touch ? '' : films ? `video/*,audio/*,.mkv,${SUBS}` : SUBS; // 휴대폰은 자막 확장자를 몰라서, 정해 주면 아예 안 보임
  input.multiple = many;
  return new Promise((ok) => {
    input.onchange = () => { const files = [...input.files]; input.value = ''; if (files.length) ok(files); };
    input.click();
  });
}

const say = (message) => { $('why').textContent = message; $('why').hidden = !message; if (message) $('why').scrollIntoView({ block: 'center' }); };
/** 파일 여는 일: 안 되면 첫 화면에 까닭을 적음 */
async function open(label, work, option) {
  let failed;
  say('');
  const got = await busy(label, () => work().catch((e) => { failed = reason(e); console.warn(e); }), option);
  if (failed) say(failed);
  return got;
}

/* ---------- 첫 화면: 할 일 고르기 ---------- */
const subsIn = async (file) => ({ subs: await readSubs(file), name: file.name });
const PAIRS = {
  auto: {
    ask: '영상과 자막을 하나씩 넣어 주세요',
    films: true,
    slots: [['영상 고르기', 'MP4, MKV, 녹음 파일'], ['자막 고르기', 'SMI, SRT, VTT, ASS']],
    note: '영상 대신 싱크가 맞는 다른 나라 자막을 넣어도 돼요.',
    read: [async (file) => (isFilm(file) ? { film: { file, name: baseName(file) }, name: file.name } : { guide: await readSubs(file), name: `${file.name} (이 자막에 맞춰요)` }), subsIn],
    run: ([one, two]) => autoFit(two.subs, one),
  },
  burn: {
    ask: '영상과 자막을 하나씩 넣어 주세요',
    films: true,
    slots: [['영상 고르기', 'MP4, MOV, MKV'], ['자막 고르기', 'SMI, SRT, VTT, ASS']],
    note: '새긴 자막은 다시 못 지워요. 원래 영상은 그대로 남아요.',
    read: [async (file) => { if (!isFilm(file)) throw new Error('첫 칸에는 영상을 넣어 주세요'); return { film: { file, name: baseName(file) }, name: file.name }; }, subsIn],
    run: async ([one, two]) => {
      begin(two.subs, { film: one.film, name: one.film.name });
      if (await shows()) askSave('mp4'); else state('이 브라우저에서는 화면이 안 열리는 파일이라 자막을 새길 수 없어요. MP4 영상으로 해 보세요.');
    },
  },
  merge: {
    ask: '합칠 자막 두 개를 넣어 주세요',
    slots: [['위에 보일 자막', '예: 한글 자막'], ['아래에 보일 자막', '예: 영어 자막']],
    note: '두 자막의 시각이 다르면 위에 보일 자막에 맞춰요.',
    read: [subsIn, subsIn],
    run: ([one, two]) => merge(one.subs, two.subs),
  },
};
let pair = null; // { ...PAIRS 하나, put: [넣은 것, 넣은 것] }

function showPair(job) {
  pair = job && { ...PAIRS[job], put: [] };
  $('pair').hidden = !pair;
  $('jobs').hidden = Boolean(pair);
  $('askJob').textContent = pair?.ask ?? '자막을 어떻게 할까요?';
  if ($('askJob').getBoundingClientRect().top < 0) $('start').scrollIntoView({ block: 'start' }); // 아래쪽 칸을 눌렀으면 첫 칸이 화면 위로 숨음
  if (!pair) return;
  $('pairNote').textContent = pair.note;
  $('pairSample').hidden = job !== 'auto';
  $('pairGo').hidden = true;
  ['one', 'two'].forEach((id, i) => {
    const [title, hint] = pair.slots[i];
    const put = pair.put[i];
    $(id).querySelector('b').textContent = put ? `${i + 1}. 넣었어요` : `${i + 1}. ${title}`;
    $(id).querySelector('span').textContent = hint;
    $(id).classList.remove('is-in');
  });
}
async function fill(i, file) {
  const mine = pair;
  const got = await open('파일을 여는 중', () => mine.read[i](file));
  if (!got || pair !== mine) return;
  mine.put[i] = got;
  const slot = $(['one', 'two'][i]);
  slot.classList.add('is-in');
  slot.querySelector('b').textContent = `${i + 1}. 넣었어요`;
  slot.querySelector('span').textContent = got.name;
  if (mine.put[0] && mine.put[1]) await go();
}
/** 두 칸이 찼으면 시작. 그만두면 이 화면에 남으니 다시 시작할 단추를 보임 */
async function go() {
  $('pairGo').hidden = false;
  await pair.run(pair.put);
}
/** 빈 칸에 알맞게 넣음 (여러 개를 한꺼번에 골랐거나 끌어다 놓았을 때) */
async function fillAll(files, first) {
  const films = files.filter(isFilm);
  const subs = files.filter((file) => !isFilm(file));
  if (files.length > 1 && films.length && subs.length) { await fill(0, films[0]); await fill(1, subs[0]); } else if (files.length > 1) { await fill(0, files[0]); await fill(1, files[1]); } else await fill(first, files[0]);
}

/** 자막 하나를 열고 바로 그 일을 물어봄 */
async function openThen(ask, files) {
  const subs = await open('자막을 여는 중', async () => readSubs((files ?? await choose({}))[0]));
  if (subs) { begin(subs); ask(); }
}
const JOBS = {
  auto: () => showPair('auto'),
  merge: () => showPair('merge'),
  burn: () => showPair('burn'),
  shift: (files) => openThen(askShift, files),
  polish: () => openThen(askPolish),
  async convert(files) { askConvert(files ?? await choose({ many: true })); },
  async takeOut(files) { takeOut((files ?? await choose({ films: true }))[0]); },
};

async function takeOut(file) {
  let stop = false;
  const { unzlib } = await zipLib();
  const found = await open('영상을 훑어보는 중', () => subtitlesIn(file, {
    unzip: (bytes) => new Promise((ok, no) => { unzlib(bytes, (e, data) => (e ? no(e) : ok(data))); }),
    onProgress: (r) => progress(r, `자막을 찾는 중 ${Math.round(r * 100)}%`), stopped: () => stop,
  }), { stop: () => { stop = true; } });
  if (!found) return;
  begin({ tracks: found, name: baseName(file), kind: 'srt' }, { film: { file, name: baseName(file) } });
  state(found.length > 1 ? `자막 ${found.length}개가 들어 있었어요. 하나를 골라서 저장하세요.` : `${found[0].name ? `${found[0].name} ` : ''}자막을 꺼냈어요. 저장하기를 누르세요.`);
}

/* ---------- 소리에 맞추기 ---------- */
/** 영상을 끝까지 듣고 말이 들리는 때를 찾음. 그만두면 null */
async function listen(one) {
  if (one.voice) return one.voice;
  const quit = new AbortController();
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  const stopped = new Promise((ok) => { quit.signal.onabort = () => ok(null); });
  const began = performance.now();
  try {
    const got = await busy('영상을 여는 중', () => Promise.race([stopped, voiceIn(one.file, {
      signal: quit.signal,
      onProgress: (heard, got) => progress(heard, got < 1 ? '듣는 프로그램을 받는 중' : `영상 속 말소리를 듣는 중 ${Math.round(heard * 100)}%\n${remaining(heard, (performance.now() - began) / 1000)}`.trim()),
    })]).catch((e) => { one.failed = reason(e); console.warn(e); }), { stop: () => quit.abort() });
    Object.assign(one, got);
  } finally { awake?.release().catch(() => {}); }
  return one.voice;
}

/** 자막을 영상(또는 싱크가 맞는 자막)에 맞춤 */
async function autoFit(subs, { film: movie, guide }) {
  const voice = movie ? await listen(movie) : voiceOf(guide.tracks[0].cues);
  if (!voice && !movie.failed) return; // 그만둠
  begin(subs, { film: movie, name: movie?.name });
  await align(voice, movie?.failed);
}
async function align(voice, failed) {
  if (!voice) { state(`${failed}. 영상을 틀고 '직접 맞추기'로 말 한 줄만 맞춰 주세요.`.replace('요..', '요.')); return; }
  const result = await busy('자막을 맞추는 중', () => fit(voice, cues()));
  if (!result) return;
  if (result.sure < NOT_MINE) {
    const cut = film?.cut ? '영상의 소리가 중간에 끝나서 ' : '';
    state(film ? `${cut}말소리와 맞는 자리를 찾지 못했어요. 이 영상의 자막이 맞는지 보고, 맞으면 '직접 맞추기'를 써 주세요.` : `두 자막이 겹치는 자리를 찾지 못했어요. 같은 영상의 자막인지 보고, 맞으면 '몇 초 옮기기'를 써 주세요.`);
    return;
  }
  const was = cues();
  const message = explain(result, was);
  change(tracks.map((track) => ({ ...track, cues: moveAll(track.cues, result) })));
  state(message + (film && result.parts[1] ? ' 영상을 틀면 그 자리부터 나와요.' : '') + dropped(was.length, cues().length) + (film?.cut ? ' 영상의 소리가 중간에 끝나서 앞부분만 듣고 맞췄어요.' : ''));
  const [, turn] = result.parts; // 나눠 맞췄으면 바뀐 자리부터, 아니면 첫 자막부터 보임
  const at = turn ? cues().findIndex(({ n }) => n === was.find(({ from }) => from >= turn.since)?.n) : 0;
  if (film && cues()[at]) player.currentTime = Math.max(0, cues()[at].from - 1.5);
}

async function merge(one, two) {
  const [top, low] = [one.tracks[0].cues, two.tracks[0].cues];
  const result = await busy('두 자막을 견주는 중', () => fit(voiceOf(top), low));
  if (!result) return;
  const far = result.sure > 1.5 && (result.rate !== 1 || result.parts.some(({ shift }) => Math.abs(shift) > 0.3));
  begin({ ...one, name: `${one.name}_합침`, tracks: [{ name: '', cues: together(top, far ? moveAll(low, result) : low) }] });
  safe = false;
  state(`자막 두 개를 합쳤어요.${far ? ` 아래 자막이 ${result.parts.length > 1 || result.rate !== 1 ? '군데군데' : spell(result.parts[0].shift)} 어긋나 있어서 위 자막에 맞췄어요.` : result.sure < NOT_MINE ? ' 두 자막이 같은 영상의 것인지 확인해 보세요.' : ''}`);
}

/* ---------- 고치는 화면 ---------- */
const state = (text) => { $('state').textContent = text; };
const summary = () => `자막 ${cues().length.toLocaleString('ko-KR')}개, 첫 자막은 ${clock(cues()[0]?.from ?? 0)}에 나와요.`;

function begin(subs, { film: movie = null, name: title } = {}) {
  let n = 0;
  tracks = subs.tracks.map((track) => ({ ...track, cues: track.cues.map((cue) => ({ ...cue, n: n++ })) }));
  [view, past, safe, picked] = [0, [], true, -1];
  name = title ?? subs.name;
  kind = { smi: 'smi', vtt: 'vtt' }[subs.kind] ?? 'srt';
  endHand();
  $('name').textContent = name;
  $('tongueBox').hidden = tracks.length < 2;
  $('tongue').replaceChildren(...tracks.map((track, i) => make('option', { value: i, textContent: `${LANGUAGE[track.name] ?? track.name ?? ''} (${track.cues.length}개)`.trim() })));
  setFilm(movie);
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  draw(true);
  state(summary());
  $('work').scrollIntoView({ block: 'start' });
}
const LANGUAGE = { Korean: '한국어', English: '영어', Japanese: '일본어', '': '이름 없는 자막' };

function setFilm(movie) {
  film = movie;
  if (player.src) URL.revokeObjectURL(player.src);
  player.pause();
  $('playerBox').hidden = !film;
  $('noPlay').hidden = true;
  $('hand').hidden = !film;
  $('addFilm').textContent = film ? '영상 소리에 맞추기' : '영상 넣고 맞추기';
  if (film) player.src = URL.createObjectURL(film.file); else player.removeAttribute('src');
}
player.addEventListener('error', () => {
  if (!film || !player.src) return;
  $('playerBox').hidden = $('hand').hidden = true;
  $('noPlay').textContent = '이 영상은 브라우저에서 틀 수 없는 종류라 여기서는 안 보여요. 자막을 저장해서 쓰던 플레이어로 확인해 주세요.';
  $('noPlay').hidden = false;
});
player.addEventListener('loadedmetadata', () => $('playerBox').classList.toggle('is-sound', !player.videoWidth));

/** 영상이 화면에 나오는지 (열릴 때까지 기다림) */
const shows = () => new Promise((ok) => {
  if (player.readyState > 0 || player.error) { ok(player.videoWidth > 0); return; }
  for (const type of ['loadedmetadata', 'error']) player.addEventListener(type, () => ok(player.videoWidth > 0), { once: true });
});

/** 바꾸고, 되돌릴 수 있게 앞의 것을 남겨 둠 */
function change(next) {
  if (next.some((track) => !track.cues.length)) { toast('자막이 하나도 안 남아서 그대로 두었어요'); return false; }
  past.push(tracks);
  tracks = next;
  safe = false;
  draw();
  return true;
}
function undo() {
  if (!past.length) return;
  tracks = past.pop();
  draw();
  state('되돌렸어요. ' + summary());
}

/** 목록 다시 그림. 줄 수가 그대로면 바뀐 글자만 (읽던 자리가 안 움직이게) */
function draw(fresh = false) {
  const list = $('list');
  const all = cues();
  $('undo').hidden = !past.length;
  shown = flatten(all.map((cue) => ({ ...cue, text: bare(cue.text) })).filter(({ text }) => text));
  if (fresh || list.children.length !== all.length) {
    list.replaceChildren(...all.map(() => { const p = make('p', { contentEditable: hand ? 'false' : EDITABLE, spellcheck: false }); p.setAttribute('role', 'textbox'); p.setAttribute('aria-label', '자막 글'); return make('li', {}, make('button', { type: 'button' }), p); }));
  }
  all.forEach((cue, i) => {
    const [button, p] = list.children[i].children;
    const [time, text] = [clock(cue.from), bare(cue.text)];
    if (button.textContent !== time) button.textContent = time;
    if (p.textContent !== text) p.textContent = text;
  });
  follow();
}

const REST = 6000; // 목록을 직접 넘기고 나서 이만큼은 저절로 안 따라감 (ms)
let touched = -REST;
for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, () => { touched = performance.now(); }, { passive: true });
let now = -1;
function follow() {
  const t = player.currentTime;
  const said = film ? captionAt(shown, t) : '';
  if ($('over').textContent !== said) $('over').textContent = said;
  $('over').hidden = !said;
  let next = -1;
  if (film) cues().forEach((cue, i) => { if (cue.from <= t && t < cue.to) next = i; });
  if (next === now) return;
  $('list').children[now]?.classList.remove('is-now');
  now = next;
  const row = $('list').children[now];
  row?.classList.add('is-now');
  if (row && !player.paused && !hand && performance.now() - touched > REST && !$('list').contains(document.activeElement?.closest('p'))) row.scrollIntoView({ block: 'nearest' });
}
(function watch() { if (film && !player.paused) follow(); requestAnimationFrame(watch); }());
for (const type of ['seeked', 'pause']) player.addEventListener(type, follow);

/* ---------- 옮기기 ---------- */
const moveBy = (seconds, since = -Infinity) => change(tracks.map((track) => ({ ...track, cues: slide(track.cues, seconds, Math.max(0, track.cues.findIndex(({ from }) => from >= since))) })));

function nudge(seconds) {
  const was = cues().length;
  if (moveBy(seconds)) state(`${spell(seconds)} ${seconds < 0 ? '당겼어요' : '늦췄어요'}.${dropped(was, cues().length)} ${summary()}`);
}

function askShift() {
  player.pause();
  const row = cues()[picked];
  askOptions({
    name: '몇 초 옮기기', button: '옮기기',
    fields: [
      { name: 'way', type: 'radio', label: '지금 어떤가요?', start: 'late', options: [['late', '자막이 말보다 늦게 나와요 (당기기)'], ['early', '자막이 말보다 먼저 나와요 (늦추기)']] },
      { name: 'amount', type: 'text', label: '얼마나요? (예: 2.5초, 1분 20초)', start: '', need: '몇 초인지 적어 주세요' },
      ...(row && picked > 0 ? [{ name: 'range', type: 'select', label: '어디를', start: 'all', options: [['all', '처음부터 끝까지'], ['since', `${clock(row.from)} '${bare(row.text).replace(/\n/g, ' ').slice(0, 14)}'부터 끝까지`]] }] : []),
    ],
  }, ({ way, amount, range }) => {
    const seconds = parseSeconds(amount);
    if (!(seconds > 0)) { toast(`'${amount.trim()}'은 몇 초인지 모르겠어요. 2.5나 1분 20초처럼 적어 주세요`); return; }
    const by = way === 'late' ? -seconds : seconds;
    const was = cues().length;
    if (range === 'since' ? moveBy(by, row.from) : moveBy(by)) state(`${range === 'since' ? `${clock(row.from)}부터 ` : '모두 '}${spell(by)} ${by < 0 ? '당겼어요' : '늦췄어요'}.${dropped(was, cues().length)} ${summary()}`);
  });
}

/* ---------- 직접 맞추기 ---------- */
const HOW = '영상을 틀고, 말이 시작될 때 멈춘 다음 그 말이 적힌 글자를 누르세요. 시각을 누르면 영상이 그 근처로 가요.';
const APART = 60; // 두 곳이 이만큼(초) 떨어져 있어야 빠르기까지 맞춤
/** 직접 맞추는 동안에는 글을 눌러도 고치는 칸이 안 열리게 */
const canWrite = (yes) => { for (const p of $('list').querySelectorAll('p')) p.contentEditable = yes ? EDITABLE : 'false'; };
function startHand() {
  hand = { base: tracks, spots: [] };
  $('handSay').textContent = HOW;
  $('mainBar').hidden = true;
  $('handBar').hidden = false;
  $('list').classList.add('is-hand');
  canWrite(false);
  $('playerBox').scrollIntoView({ block: 'start' });
}
function endHand() {
  hand = null;
  $('mainBar').hidden = false;
  $('handBar').hidden = true;
  $('list').classList.remove('is-hand');
  canWrite(true);
}
function pin(i) {
  player.pause();
  const { n } = cues()[i];
  const { from: was } = hand.base[view].cues.find((cue) => cue.n === n);
  const spot = { was, now: player.currentTime };
  hand.spots = [...hand.spots.filter((one) => Math.abs(one.was - was) >= APART).slice(-1), spot];
  const result = between(hand.spots);
  if (!(result.rate > 0.5 && result.rate < 2)) { hand.spots.pop(); toast('앞에서 맞춘 곳과 차례가 안 맞아요. 다른 줄인지 봐 주세요'); return; }
  if (!change(hand.base.map((track) => ({ ...track, cues: moveAll(track.cues, result) })))) return;
  $('handSay').textContent = hand.spots.length > 1 ? '두 곳에 맞췄어요. 사이의 자막도 고르게 맞췄어요.' : '이 줄에 맞춰 모두 옮겼어요. 뒤쪽이 또 어긋나면 뒤쪽 말로 한 번 더 하세요.';
  state(`직접 맞췄어요. ${summary()}`);
}

/* ---------- 다듬기 ---------- */
function askPolish() {
  player.pause();
  askOptions({
    name: '자막 다듬기', button: '다듬기',
    fields: [
      { name: 'notes', type: 'check', label: '효과음과 노래 지우기: [문 닫는 소리], (웃음), ♪ 가사 ♪', start: true },
      { name: 'names', type: 'check', label: "말하는 사람 이름 지우기: '철수: 안녕' → '안녕'", start: false },
      { name: 'looks', type: 'check', label: '글자 색과 기울임 지우기', start: false },
      { name: 'short', type: 'check', label: '너무 빨리 사라지는 자막을 읽을 만큼 늘리기', start: false },
    ],
  }, (what) => {
    const next = tracks.map((track) => ({ ...track, cues: polish(track.cues, what) }));
    const was = cues();
    const left = new Map(next[view].cues.map((cue) => [cue.n, cue]));
    const fixed = was.filter((cue) => left.has(cue.n) && left.get(cue.n) !== cue).length;
    const gone = was.length - left.size;
    if (!fixed && !gone) { toast('다듬을 곳이 없어요'); return; }
    if (change(next)) state(polished({ fixed, gone, left: left.size }));
  });
}

/* ---------- 저장 ---------- */
const KINDS = [['smi', 'SMI (곰플레이어, 팟플레이어, TV)'], ['srt', 'SRT (거의 모든 플레이어, 유튜브)'], ['vtt', 'VTT (웹사이트에 올린 영상)'], ['txt', 'TXT (시각 없이 대사만)']];
const CODE = { name: 'code', type: 'select', label: '글자가 깨지면 바꿔 보세요', start: 'utf8', options: [['utf8', '보통 (UTF-8)'], ['euckr', '옛 TV·차량용 (EUC-KR)']], when: ({ type }) => type === 'smi' || type === 'srt' };
const MIME = { smi: 'application/x-sami', srt: 'application/x-subrip', vtt: 'text/vtt', txt: 'text/plain' };

/** 자막 → 파일 하나 */
function toFile(type, code, title, list) {
  const good = list.map((cue) => ({ ...cue, text: tidy(cue.text) })).filter(({ text }) => bare(text));
  if (!good.length) throw new Error('저장할 자막이 없어요. 글을 모두 지웠는지 확인해 주세요');
  const text = write(type, good);
  const old = code === 'euckr' && (type === 'smi' || type === 'srt') ? toEucKr(text) : null;
  return {
    name: `${fileName(title)}.${type}`,
    blob: new Blob(old ? [old.bytes] : type === 'vtt' ? [text] : ['\ufeff', text], { type: MIME[type] }),
    note: `자막 ${good.length.toLocaleString('ko-KR')}개${old?.lost ? `. EUC-KR에 없는 글자 ${old.lost}개는 물음표로 적었어요` : ''}${type === 'smi' || type === 'srt' ? '. 영상과 같은 폴더에 같은 이름으로 두면 자막이 저절로 떠요' : ''}`,
  };
}

function askSave(start = kind) {
  player.pause();
  const canBurn = film && player.videoWidth > 0;
  askOptions({
    name: '무엇으로 저장할까요?', button: '저장하기', hint: film ? '' : '파일 이름을 영상과 똑같이 하면 영상을 틀 때 자막이 저절로 떠요.',
    fields: [
      { name: 'type', type: 'radio', label: '파일 종류', start, options: [...KINDS, ...(canBurn ? [['mp4', '자막을 새긴 영상 (MP4)']] : [])] },
      CODE,
      ...(canBurn ? [
        { name: 'look', type: 'select', label: '글씨 모양', start: 'edge', options: [['edge', '흰 글씨, 검은 테두리'], ['yellow', '노란 글씨'], ['band', '검은 띠']], when: ({ type }) => type === 'mp4' },
        { name: 'size', type: 'select', label: '글씨 크기', start: '1', options: [['0.8', '작게'], ['1', '보통'], ['1.3', '크게']], when: ({ type }) => type === 'mp4' },
        { name: 'place', type: 'select', label: '자리', start: 'low', options: [['low', '아래'], ['middle', '가운데'], ['high', '위']], when: ({ type }) => type === 'mp4' },
      ] : []),
      { name: 'title', type: 'text', label: '파일 이름', start: name, need: '파일 이름을 적어 주세요' },
    ],
  }, async ({ type, code, title, ...look }) => {
    if (type === 'mp4') { burn(title, look); return; }
    kind = type;
    const file = await busy('파일을 만드는 중', async () => toFile(type, code, title, cues()));
    if (file) { safe = true; showResult([file], { save: true }); }
  });
}

/** 영상에 자막을 그려 넣음 */
async function burn(title, look) {
  let [cancel, stopped] = [null, false];
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  const began = performance.now();
  const captions = shown;
  const made = await busy('자막을 새기는 중', async () => {
    try {
      await readyFont(captions.map(({ text }) => text).join('').slice(0, 3000));
      return await paintOver(await openMovie(film.file), (ctx, t, canvas) => drawCaption(ctx, captionAt(captions, t), canvas, look), {
        onProgress: (r) => progress(r, `자막을 새기는 중 ${Math.round(r * 100)}%\n${remaining(r, (performance.now() - began) / 1000)}\n화면을 켜 두세요`),
        onCancel: (fn) => { cancel = fn; },
      });
    } catch (e) { if (stopped) return null; throw e; }
  }, { stop: () => { stopped = true; cancel?.(); } });
  awake?.release().catch(() => {});
  if (!made) return;
  safe = true;
  showResult([{ name: `${fileName(title)}_자막.mp4`, blob: made.blob, ...(made.silent && { note: '이 브라우저가 풀지 못하는 소리라 소리 없이 저장했어요' }) }], { save: true });
}

/* ---------- 여러 개 한꺼번에 바꾸기 ---------- */
function askConvert(files) {
  askOptions({
    name: files.length > 1 ? `자막 ${files.length}개를 무엇으로 바꿀까요?` : '무엇으로 바꿀까요?', button: '바꾸기',
    fields: [{ name: 'type', type: 'radio', label: '파일 종류', start: files.every(({ name: n }) => /\.srt$/i.test(n)) ? 'smi' : 'srt', options: KINDS }, CODE],
  }, async ({ type, code }) => {
    const failed = [];
    say('');
    const made = await busy('자막을 바꾸는 중', async () => {
      const out = [];
      for (const file of files) {
        try {
          const subs = await readSubs(file);
          for (const track of subs.tracks) out.push(toFile(type, code, subs.tracks.length > 1 ? `${subs.name}_${LANGUAGE[track.name] ?? track.name}` : subs.name, track.cues));
        } catch (e) { failed.push(`${file.name}: ${reason(e)}`); }
      }
      const seen = new Map(); // 같은 이름이 둘이면 뒤에 번호
      for (const one of out) { const again = (seen.get(one.name) ?? 0) + 1; seen.set(one.name, again); if (again > 1) one.name = one.name.replace(/(\.\w+)$/, ` (${again})$1`); }
      return out.length > 1 ? pack('바꾼_자막', out) : out;
    });
    if (failed.length) say(`${failed.length}개는 바꾸지 못했어요. ${failed.slice(0, 5).join(' / ')}`);
    if (made?.length) showResult(made, { save: true });
  });
}

/* ---------- 잇기 ---------- */
const sure = () => safe || window.confirm('고친 자막을 아직 저장하지 않았어요. 버리고 처음으로 갈까요?');
function leave() {
  endHand();
  setFilm(null);
  $('start').hidden = false;
  for (const id of ['work', 'bar']) $(id).hidden = true;
  say('');
  showPair(null);
  safe = true;
  $('start').scrollIntoView({ block: 'start' });
}

setupUi({ undo });
$('jobs').addEventListener('click', (e) => { const { job } = e.target.closest('button')?.dataset ?? {}; if (job) { say(''); JOBS[job](); } });
$('one').addEventListener('click', async () => fillAll(await choose({ films: pair.films, many: true }), 0));
$('two').addEventListener('click', async () => fillAll(await choose({ films: pair.films, many: true }), 1));
$('pairGo').addEventListener('click', go);
$('pairBack').addEventListener('click', () => { say(''); showPair(null); });
for (const id of ['trySample', 'pairSample']) $(id).addEventListener('click', trySample);
async function trySample() {
  const got = await open('예시를 여는 중', async () => {
    const [movie, text] = await Promise.all([sample('sample.mp4'), sample('sample.json')]);
    const rows = JSON.parse(await text.text());
    return { movie: new File([movie], '식빵 굽기.mp4', { type: 'video/mp4' }), subs: { kind: 'srt', name: '식빵 굽기', tracks: [{ name: '', cues: rows.map(([from, to, said]) => ({ from, to, text: said })) }] } };
  });
  if (!got) return;
  await autoFit(got.subs, { film: { file: got.movie, name: '식빵 굽기' } });
  if (past.length) state(`${$('state').textContent} '되돌리기'를 누르면 어긋났던 모습을 볼 수 있어요.`);
}
document.querySelector('.sy-nudge').addEventListener('click', (e) => { const { by } = e.target.closest('button')?.dataset ?? {}; if (by) nudge(Number(by)); });
$('undo').addEventListener('click', undo);
$('shift').addEventListener('click', askShift);
$('polish').addEventListener('click', askPolish);
$('hand').addEventListener('click', () => (hand ? endHand() : startHand()));
$('handEnd').addEventListener('click', endHand);
$('addFilm').addEventListener('click', async () => {
  if (!film) { const [file] = await choose({ films: true }); setFilm({ file, name: baseName(file) }); name = film.name; $('name').textContent = name; }
  const voice = await listen(film);
  if (voice || film.failed) await align(voice, film.failed);
});
$('tongue').addEventListener('change', () => { view = Number($('tongue').value); picked = -1; endHand(); draw(true); state(summary()); });
$('list').addEventListener('click', (e) => {
  const row = e.target.closest('li');
  if (!row) return;
  picked = [...$('list').children].indexOf(row);
  const jump = e.target.closest('button');
  if (hand && !jump) { pin(picked); return; }
  if (jump && film) { touched = -REST; player.currentTime = Math.max(0, cues()[picked].from - 0.6); player.play().catch(() => {}); }
});
let editing = -1; // 고치기 시작한 줄은 한 번만 되돌릴 거리로 남김
$('list').addEventListener('focusin', (e) => { const row = e.target.closest('p')?.parentElement; if (row) { picked = [...$('list').children].indexOf(row); editing = -1; } });
$('list').addEventListener('input', (e) => {
  const p = e.target.closest('p');
  const i = [...$('list').children].indexOf(p.parentElement);
  if (editing !== i) { past.push(tracks); editing = i; $('undo').hidden = false; }
  tracks = tracks.map((track, k) => (k === view ? { ...track, cues: track.cues.map((cue, j) => (j === i ? { ...cue, text: p.innerText.replace(/\n$/, '') } : cue)) } : track));
  shown = flatten(cues().map((cue) => ({ ...cue, text: bare(cue.text) })).filter(({ text }) => text));
  safe = false;
});
$('other').addEventListener('click', () => { if (sure()) leave(); });
$('save').addEventListener('click', () => askSave());
window.addEventListener('beforeunload', (e) => { if (!safe) e.preventDefault(); });

/** 끌어다 놓기: 넣은 것을 보고 할 일을 정함 */
async function drop(files) {
  if (!files.length) return;
  if (pair) { await fillAll(files, pair.put[0] ? 1 : 0); return; }
  const films = files.filter(isFilm);
  if (films.length || files.length === 2) { showPair(films.length ? 'auto' : 'merge'); await fillAll(files, 0); } else if (files.length === 1) await JOBS.shift(files); else JOBS.convert(files);
}
for (const type of ['dragover', 'dragleave', 'drop']) {
  root.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    root.classList.toggle('is-over', type === 'dragover');
    if (type !== 'drop' || root.querySelector('dialog[open]')) return;
    const files = [...e.dataTransfer.files];
    if (!$('work').hidden) { if (!sure()) return; leave(); }
    drop(files);
  });
}
root.classList.add('is-ready');
