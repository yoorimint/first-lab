// 화면 묶기: 녹음 넣기 → 잡음 걷어 내기 → 견줘 듣기 → 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawWave } from '../../mr/js/look.js';
import { openPlayer } from '../../sound/js/play.js';
import { writeSound } from '../../sound/js/save.js';
import { long } from '../../video/js/long.js';
import { isReady as canWrite, WEIGHT as WRITER } from '../../dictation/js/libs.js';
import { passTo } from '../../pdf/js/pass.js';
import { openMovie, swapSound } from '../../video/js/movie.js';
import { clock, length } from '../../video/js/plan.js';
import { cleaners, isReady, sample, WEIGHT } from './libs.js';
import { barsOf, gainsOf, isEmpty, isFaint, LEAVE, noteOf, RATE } from './plan.js';
import { cleanAll, open } from './work.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const isPhone = () => matchMedia('(pointer: coarse)').matches;
const LONGEST = () => (isPhone() ? 3600 : 3 * 3600); // 초
const WHY_STOP = '이 파일은 열지 못했어요. 다른 파일을 골라 주세요';

const EMPTY = '소리가 들어 있지 않은 녹음이에요. 보낸 분께 원본을 다시 받거나 다른 파일을 골라 주세요';
const wish = { leave: null, louder: null }; // 손님이 고른 것은 다음 파일에도 그대로
let leaving = false; // 다른 도구로 넘어가는 중
let work = null; // { name, file, picture, store, gains }
let at = 0; // 듣는 자리(초)

/* ---------- 듣기 ---------- */
/** 지금 고른 대로의 소리를 조금씩: 듣기와 저장이 같이 씀 */
async function* soundOf(one, way, { from = 0, chunk = 5 } = {}) {
  const { store } = one;
  for (let spot = Math.round(from * RATE); spot < store.length; spot += chunk * RATE) {
    const [left, right = left] = await store.take(spot, Math.min(chunk * RATE, store.length - spot), way);
    yield [left, right];
  }
}
const player = openPlayer({ make: soundOf, onTime: (t) => { at = t; showTime(); }, onEnd: () => { at = 0; showPlaying(); } });
const picked = (name) => root.querySelector(`[name=${name}]:checked`).value;
const isOriginal = () => picked('ear') === 'before';
const wayOf = () => ({ leave: LEAVE[picked('leave')], gains: $('louder').checked ? work.gains : null });

function play() {
  if (at >= work.store.seconds - 0.1) at = 0;
  player.play(work, isOriginal() ? { leave: 1, gains: null } : wayOf(), at, work.store.seconds).catch((e) => { console.warn(e); toast('소리를 틀지 못했어요. 다시 눌러 주세요'); });
  showPlaying();
}
/** 듣던 자리에서 앞뒤로 */
function jump(by) { at = Math.max(0, Math.min(work.store.seconds - 0.2, at + by)); if (player.playing) play(); else showPlaying(); }
function pause() { player.stop(); showPlaying(); }
/** 듣는 중에 바꾸면 그 자리에서 이어서 */
function again() { if (player.playing) play(); refresh(); }

function showTime() {
  $('seek').value = at;
  const now = clock(at).replace(/\.\d$/, '');
  $('seek').setAttribute('aria-valuetext', now);
  $('clock').textContent = `${now} / ${clock(work.store.seconds).replace(/\.\d$/, '')}`;
}
function showPlaying() {
  $('play').textContent = player.playing ? '멈추기' : isOriginal() ? '원래 소리 듣기' : '깨끗한 소리 듣기';
  showTime();
}
function refresh() {
  const { before, after } = work.store;
  const wide = $('wave').clientWidth;
  const left = isOriginal() ? 1 : LEAVE[picked('leave')]; // 남긴 만큼만 회색 막대로
  Object.assign($('wave'), { width: wide * 2, height: 220 }); // 막대가 화면의 점에 딱 맞아야 얼룩지지 않음
  drawWave($('wave'), barsOf(before, after, Math.floor(wide / 3)).map(([voice, noise]) => [voice, noise * left]), { voice: 1, music: 1 });
  showPlaying();
}

/* ---------- 걷어 내기 ---------- */
const nameOf = (file) => file.name.normalize('NFC').replace(/\.\w{1,5}$/, '') || '녹음';
function why(message) { $('why').textContent = message; $('why').hidden = !message; }

/** 못 연 까닭. 앞에 연 것이 있으면 그것이 새 파일인 줄 알지 않게 이름을 적어 남겨 둠 */
function sorry(file, problem) {
  if (!work) { why(problem); return; }
  $('note').textContent = `'${file.name}' 파일은 못 열었어요. ${problem}. 아래는 앞에서 연 '${work.name}'이에요.`;
  $('note').hidden = false;
  $('work').scrollIntoView({ block: 'start' });
}

async function take(file) {
  if (!file) return;
  if (work) pause();
  why('');
  let problem = '';
  const opened = await busy('파일을 여는 중', () => open(file).catch((e) => { problem = /[가-힣]/.test(e.message) ? e.message : WHY_STOP; console.warn(e); }));
  if (opened && opened.seconds > LONGEST()) problem = `${isPhone() ? '휴대폰에서는 1시간' : '한 번에 3시간'}까지 돼요. 이 파일은 ${length(opened.seconds)}예요. ${isPhone() ? 'PC에서 하거나 ' : ''}소리 자르기 도구로 나눠서 넣어 주세요`;
  if (!opened || problem) { sorry(file, problem); return; }
  const team = await load();
  if (!team) return;
  const store = await long('잡음을 없애는 중', (watch) => cleanAll(opened, team, watch).catch((e) => { problem = /[가-힣]/.test(e.message) ? e.message : WHY_STOP; console.warn(e); }));
  if (!store) { if (problem) sorry(file, problem); else toast('그만뒀어요'); return; }
  const { before, after } = store;
  if (isEmpty(before, store.seconds)) { sorry(file, EMPTY); return; }
  if (work?.file.sample) Object.assign(wish, { leave: null, louder: null }); // 예시로 이것저것 눌러 본 것은 내 파일에 안 가져감
  work = { name: nameOf(file), file, picture: opened.picture, store, gains: gainsOf(after) };
  at = 0;
  root.querySelector('[name=ear][value=after]').checked = true;
  root.querySelector(`[name=leave][value=${wish.leave ?? 'all'}]`).checked = true;
  $('louder').checked = wish.louder ?? isFaint(after);
  $('name').textContent = work.name;
  $('other').textContent = file.sample ? '내 파일 고르기' : '다른 파일';
  $('note').textContent = noteOf(before, after) || (opened.soundOnly ? '옛 휴대폰의 영상이라 소리만 꺼내 저장할 수 있어요.' : '');
  $('note').hidden = !$('note').textContent;
  $('seek').max = store.seconds;
  $('back').hidden = $('ahead').hidden = store.seconds < 60; // 긴 녹음은 그림에서 조금만 옮기기가 어려움
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  refresh();
  $('work').scrollIntoView({ block: 'start' });
}

/** 부품은 처음 한 번만 받음 */
async function load() {
  const halt = new AbortController();
  const first = !(await isReady());
  return busy('준비하는 중', () => cleaners((r) => progress(r, first ? `잡음을 가려내는 프로그램을 받는 중 ${Math.round(r * 100)}%\n(처음 한 번만, ${Math.round(WEIGHT / 1e6)}MB)` : '준비하는 중'), halt.signal)
    .catch((e) => { if (halt.signal.aborted) return null; throw e; }), { stop: () => halt.abort() });
}

/* ---------- 저장 ---------- */
const KINDS = { mp3: 'MP3 (어디서나 열려요)', m4a: 'M4A (아이폰 녹음과 같은 종류예요)', wav: 'WAV (편집용, 커요)' };
function askSave() {
  pause();
  const { picture } = work;
  askOptions({
    name: '깨끗한 소리 저장하기', button: '저장하기',
    fields: [{ name: 'kind', type: 'radio', label: '파일 종류', start: picture ? 'movie' : 'mp3', options: [...(picture ? [['movie', '동영상 (화면은 그대로, 소리만 바꿔요)']] : []), ...Object.entries(KINDS)] }],
  }, async ({ kind }) => {
    const way = wayOf();
    const file = await long('파일을 만드는 중', (watch) => (kind === 'movie' ? movieFile(way, watch) : soundFile(way, kind, watch)));
    if (file) showResult([{ ...file, next: await nextStep() }], { save: true });
  });
}
const madeFile = (blob, end, note = '') => blob && { name: `${safeName(work.name)}_잡음제거.${end}`, blob, note: `길이 ${clock(work.store.seconds).replace(/\.\d$/, '')}, ${fileSize(blob.size)}${note}` };
/** 받아쓰기는 잡음을 걷어 내기 전의 녹음을 더 정확히 적음 (12/30 세 녹음으로 견줌) */
async function nextStep() {
  const first = await canWrite() ? '' : ` (처음 한 번 ${Math.round(WRITER / 1e6)}MB)`;
  return { label: `글로 바꾸기${first}`, go() { leaving = true; passTo('speech-to-text', work.file); } };
}
const isMono = () => work.store.sides === 1;

async function soundFile(way, kind, watch) {
  const bits = isMono() ? 96e3 : 192e3;
  return madeFile(await writeSound(soundOf(work, way), { kind, title: work.name, total: work.store.seconds, mono: isMono(), ...(kind !== 'wav' && { bits }) }, watch), kind);
}
async function movieFile(way, watch) {
  const { store, file } = work;
  const { blob } = await swapSound(await openMovie(file), { rate: RATE, sides: store.sides, bits: isMono() ? 128e3 : 192e3, soundOf: (from, count) => store.take(Math.round(from * RATE), count, way) }, watch);
  return madeFile(blob, 'mp4');
}

/* ---------- 잇기 ---------- */
setupUi({});
$('pick').addEventListener('click', () => $('file').click());
$('other').addEventListener('click', () => { pause(); $('file').click(); });
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; take(file); }); // 같은 파일을 또 고를 수 있게 비움
$('trySample').addEventListener('click', async () => { const file = await sample().then((got) => Object.assign(got, { sample: true })).catch(() => { toast('예시를 받지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요'); }); take(file); });
$('play').addEventListener('click', () => { if (player.playing) pause(); else play(); });
$('back').addEventListener('click', () => jump(-10));
$('ahead').addEventListener('click', () => jump(10));
$('seek').addEventListener('input', () => { const on = player.playing; player.stop(); at = Number($('seek').value); if (on) play(); else showPlaying(); });
$('ears').addEventListener('change', () => { if (player.playing) again(); else { refresh(); play(); } });
$('leaves').addEventListener('change', () => { wish.leave = picked('leave'); root.querySelector('[name=ear][value=after]').checked = true; again(); });
$('louder').addEventListener('change', () => { wish.louder = $('louder').checked; root.querySelector('[name=ear][value=after]').checked = true; again(); });
$('save').addEventListener('click', askSave);
addEventListener('beforeunload', (e) => { if (work && !leaving) e.preventDefault(); });
addEventListener('resize', () => { if (work) refresh(); });
root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); take(e.dataTransfer.files[0]); });
root.classList.add('is-ready');
