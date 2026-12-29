// 화면 묶기: 동영상 고르기 → 남길 곳·크기 고르기 → 만들기
import { isInApp, safeName } from '../../pdf/js/output.js';
import { fileSize } from '../../pdf/js/ranges.js';
import { busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { MAX_GIF, SIZES, caption, gifSize, makeGif } from './gif.js';
import { canCopy, cleanStart, cut, frames, openMovie, shrink, takeSound } from './movie.js';
import { gifTooLong, remember, setupOptions, showOptions, shrinkPlan, values } from './options.js';
import { clock, length, remaining, seconds as readTime } from './plan.js';
import { isWhole, pick, picked, playhead, setupStrip, showStrip } from './strip.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const video = $('video');
let movie = null;
let job = 'shrink';
let sound = true;
let turn = 0;
let early = 0; // 화질 그대로 자르면 앞에 더 들어가는 길이(초)
let unsaved = false;
let other = { from: 0, to: 0 }; // 움짤에서 고른 곳과 다른 일에서 고른 곳은 따로 기억 (움짤의 3초가 '소리'로 넘어가지 않게)

/* ---------- 열기 ---------- */
async function take(file) {
  if (!file) return;
  const opened = await busy('동영상을 여는 중', () => openMovie(file));
  if (!opened) return;
  if (movie) { movie.closed = true; URL.revokeObjectURL(video.src.split('#')[0]); }
  movie = opened;
  [sound, turn, early, other] = [true, 0, 0, { from: 0, to: movie.seconds }];
  root.querySelector('.vd-marks').classList.toggle('is-hours', movie.seconds >= 3600);
  root.classList.add('has-movie');
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  $('blind').hidden = movie.readable;
  $('mute').setAttribute('aria-pressed', 'false');
  $('mute').hidden = !movie.sound;
  video.hidden = false;
  video.style.transform = '';
  video.src = `${URL.createObjectURL(file)}#t=0.001`; // 아이폰은 틀기 전에 첫 장면을 안 보여 줌
  $('movieName').textContent = file.name;
  $('movieInfo').textContent = `${length(movie.seconds)}, ${fileSize(movie.size)}, ${movie.width}×${movie.height}`;
  showStrip(movie).catch(() => {}); // 띠 그림은 없어도 고를 수 있음
  open(job);
  $('work').scrollIntoView({ block: 'start' });
}

/* ---------- 보기 ---------- */
function open(next) {
  if (next !== job && $('options').childElementCount) remember(job);
  const swap = (next === 'gif') !== (job === 'gif');
  job = next;
  if (swap) { const now = picked(); pick(other); other = now; }
  for (const b of root.querySelectorAll('[data-job]')) b.setAttribute('aria-pressed', b.dataset.job === job);
  $('trim').hidden = job === 'shrink' && isWhole();
  $('openTrim').hidden = !$('trim').hidden;
  $('mute').hidden = !movie.sound || job === 'gif' || job === 'sound';
  $('turn').hidden = job === 'sound';
  video.controls = job !== 'gif';
  video.muted = video.loop = job === 'gif';
  $('strip').classList.toggle('is-carry', job === 'gif');
  if (job === 'gif' && gifTooLong(span())) { const from = Math.min(video.currentTime, Math.max(0, movie.seconds - 3)); pick({ from, to: from + 3 }); }
  refresh();
  if (job === 'gif') playPart(); else video.pause();
}

const span = () => { const { from, to } = picked(); return to - from; };
const state = () => ({ movie, seconds: span(), sound, early });

/** 고른 것이 바뀔 때마다 숫자와 단추를 맞춤 */
function refresh() {
  const { from, to } = picked();
  if (document.activeElement !== $('from')) $('from').value = clock(from);
  if (document.activeElement !== $('to')) $('to').value = clock(to);
  const over = job === 'gif' && gifTooLong(to - from);
  $('lengthText').textContent = over ? `${length(to - from)} — 움짤은 ${MAX_GIF}초까지 돼요` : isWhole() ? `전체 ${length(to - from)}` : `고른 부분 ${length(to - from)}`;
  $('lengthText').classList.toggle('is-over', over);
  $('whole').hidden = isWhole() || (job === 'gif' && gifTooLong(movie.seconds));
  if ($('options').childElementCount && $('options').classList.contains(`is-${job}`)) remember(job);
  showOptions(job, state());
  words();
  const stuck = [
    [job === 'sound' && !movie.sound, '소리가 없는 영상이에요'],
    [!movie.readable && (job === 'shrink' || job === 'gif'), '이 영상은 자르기와 소리만 돼요'],
    [job === 'cut' && isWhole() && sound && !turn, '남길 부분을 먼저 고르세요'],
  ].find(([is]) => is)?.[1] ?? '';
  $('go').textContent = { shrink: '용량 줄이기', cut: '잘라서 저장', gif: '움짤 만들기', sound: '소리 꺼내기' }[job];
  $('go').disabled = over || !!stuck;
  $('barInfo').textContent = stuck;
}

/** 화질 그대로 자를 때 어디서 시작하게 되는지 (손잡이를 놓은 뒤에) */
let looking;
function lookStart() {
  clearTimeout(looking);
  looking = setTimeout(async () => {
    const [{ from }, mine] = [picked(), movie];
    const start = canCopy(mine) ? await cleanStart(mine, from).catch(() => from) : from;
    if (mine !== movie || picked().from !== from) return;
    early = from - start;
    if (job === 'cut' && !$('options').contains(document.activeElement)) refresh();
  }, 200);
}

/** 움짤에 넣을 글을 영상 위에 미리 보여 줌 */
function words() {
  const text = job === 'gif' ? values('gif').text ?? '' : '';
  $('words').hidden = !text.trim();
  if (!text.trim()) return;
  const canvas = $('words');
  Object.assign(canvas, gifSize(turn % 180 ? { width: movie.height, height: movie.width } : movie, SIZES.big.long));
  caption(canvas.getContext('2d'), text, canvas);
}

/* ---------- 틀기 ---------- */
let stopAt = null;
const seek = (t) => { stopAt = null; if (job !== 'gif') video.pause(); video.currentTime = Math.min(t, movie.seconds - 0.01); playhead(t); };
function playPart() {
  const { from, to } = picked();
  video.currentTime = from;
  stopAt = to;
  video.play().catch(() => {});
}
function tick() {
  if (movie && !video.paused) {
    playhead(video.currentTime);
    if (stopAt !== null && video.currentTime >= stopAt - 0.03) { if (job === 'gif') video.currentTime = picked().from; else { stopAt = null; video.pause(); } }
  }
  requestAnimationFrame(tick);
}

/* ---------- 만들기 ---------- */
const SAY = { shrink: '영상을 줄이는 중', cut: '자르는 중', gif: '움짤을 만드는 중', sound: '소리를 꺼내는 중' };

/** 오래 걸리는 일을 화면이 꺼지지 않게 하고, 남은 시간과 그만두기를 보여 주며 함 */
async function long(run) {
  const label = SAY[job];
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  let [stopped, cancel, began] = [false, () => {}, performance.now()];
  let last = 0;
  const onProgress = (ratio) => {
    if (ratio < last) began = performance.now(); // 다시 만드는 중이면 시간도 새로 잼
    last = ratio;
    const passed = (performance.now() - began) / 1000;
    progress(ratio, [`${label} ${Math.floor(ratio * 100)}%`, remaining(ratio, passed)].filter(Boolean).join('\n'));
  };
  try {
    return await busy(label, async () => {
      try { return await run({ onProgress, stopped: () => stopped, onCancel: (fn) => { cancel = fn; } }); } catch (e) { if (stopped) return null; throw e; }
    }, { stop: () => { stopped = true; cancel(); } });
  } finally { awake?.release().catch(() => {}); }
}

async function make() {
  document.activeElement?.blur?.();
  const { from, to } = picked();
  const v = values(job);
  const part = { from, to, sound, turn };
  const name = (tail, ext) => `${safeName(movie.name)}_${tail}.${ext}`;
  let ask;
  try { ask = job === 'shrink' ? shrinkPlan(v, state()) : null; } catch (e) { toast(e.message, false, 7000); $('options').querySelector('.vd-mb')?.focus(); return; }
  video.pause();
  const JOB = {
    shrink: async (w) => ({ name: name('줄임', 'mp4'), ...(await shrink(movie, { ...part, ...ask }, w)) }),
    cut: async (w) => ({ name: name('자름', 'mp4'), ...(await cut(movie, { ...part, exact: v.exact === 'yes' }, w)) }),
    gif: async (w) => { const blob = await makeGif(movie, { ...part, ...v }, w); return blob && { name: name('움짤', 'gif'), blob }; },
    sound: async (w) => ({ name: name('소리', v.kind), ...(await takeSound(movie, { from, to, kind: v.kind }, w)) }),
  };
  const made = await long(JOB[job]);
  if (!made) return;
  if (job === 'shrink' && made.blob.size >= movie.size) { toast('이미 충분히 작은 영상이라 더 줄지 않았어요. ‘더 작게’를 골라 보세요', false, 8000); return; }
  unsaved = true;
  const size = fileSize(made.blob.size);
  const note = job === 'shrink' ? `${fileSize(movie.size)} → ${size}` : job === 'gif' && made.blob.size > 20 * 1024 * 1024 ? `${size}. 크기를 작게 하거나 짧게 자르면 더 잘 보내져요` : `${length(to - from)}, ${size}`;
  showResult([{ name: made.name, blob: made.blob, note: made.silent ? `${note}. 이 브라우저가 소리를 풀지 못해 소리 없이 만들었어요` : note }]);
}

async function still() {
  const at = video.currentTime;
  const blob = await busy('사진으로 바꾸는 중', async () => {
    for await (const canvas of frames(movie, [at], { poolSize: 0 })) if (canvas) return canvas.convertToBlob ? canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) : new Promise((r) => { canvas.toBlob(r, 'image/jpeg', 0.95); });
    throw new Error('이 장면을 꺼내지 못했어요');
  });
  if (blob) showResult([{ name: `${safeName(movie.name)}_${clock(at).replace(/[:.]/g, '-')}.jpg`, blob }]);
}

/* ---------- 이벤트 ---------- */
setupUi({ saved: () => { unsaved = false; } });
setupStrip({ seek, change: () => { refresh(); lookStart(); } });
setupOptions(() => { remember(job); words(); });

for (const b of root.querySelectorAll('[data-start]')) b.addEventListener('click', () => { job = b.dataset.start; $('file').click(); });
for (const b of root.querySelectorAll('[data-job]')) b.addEventListener('click', () => open(b.dataset.job));
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; take(file); });
$('other').addEventListener('click', () => $('file').click());
$('openTrim').addEventListener('click', () => { $('trim').hidden = false; $('openTrim').hidden = true; });
$('markFrom').addEventListener('click', () => pick({ from: video.currentTime }, 'from'));
$('markTo').addEventListener('click', () => { video.pause(); pick({ to: video.currentTime }, 'to'); });
$('playPart').addEventListener('click', playPart);
$('whole').addEventListener('click', () => pick({ from: 0, to: movie.seconds }));
for (const b of root.querySelectorAll('[data-step]')) {
  const [edge, step] = b.dataset.step.split(' ');
  b.addEventListener('click', () => { pick({ [edge]: picked()[edge] + Number(step) }, edge); seek(picked()[edge]); });
}
for (const id of ['from', 'to']) {
  $(id).addEventListener('focus', () => $(id).select());
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $(id).blur(); });
  $(id).addEventListener('blur', () => {
    const t = readTime($(id).value);
    if (t === null) toast('시간은 1:23처럼 적어 주세요');
    else if (Math.abs(t - picked()[id]) >= 0.05) { pick({ [id]: t }, id); seek(picked()[id]); return; }
    refresh();
  });
}
$('mute').addEventListener('click', () => { sound = !sound; $('mute').setAttribute('aria-pressed', !sound); refresh(); });
$('turn').addEventListener('click', () => {
  turn = (turn + 90) % 360;
  const scale = turn % 180 ? Math.min(movie.width / movie.height, movie.height / movie.width) : 1;
  video.style.transform = turn ? `rotate(${turn}deg) scale(${scale})` : '';
  refresh();
});
$('still').addEventListener('click', still);
$('go').addEventListener('click', make);
video.addEventListener('error', () => { if (movie && video.src) { $('blind').hidden = false; video.hidden = true; } });
video.addEventListener('timeupdate', () => playhead(video.currentTime));
requestAnimationFrame(tick);

$('inApp').hidden = !isInApp();
if (matchMedia('(pointer:coarse)').matches) root.querySelector('.vd-drop').hidden = true;
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); take(e.dataTransfer.files[0]); });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
root.classList.add('is-ready');
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
