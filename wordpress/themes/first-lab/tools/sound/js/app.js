// 화면 묶기: 파일 넣기 → 파형에서 고르기 → 다듬기 → 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { long } from '../../video/js/long.js';
import { clock, length, seconds as readTime } from '../../video/js/plan.js';
import { quieter } from './libs.js';
import { cutRange, dropFile, files, gainOf, keepRange, KINDS, moveFile, NEW_WORK, newPart, RING, tighten, timeline, weightOf } from './plan.js';
import { openPlayer } from './play.js';
import { saveSound } from './save.js';
import { openSound, PEAKS } from './source.js';
import { chosen, isWhole, look, pick, playhead, reveal, seen, setupWave, showWave, zoom, zoomed } from './wave.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.sn');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const LONGEST = 4 * 3600; // 모두 더한 길이(초)
const isApple = /iPhone|iPad/.test(navigator.userAgent);

let work = { ...NEW_WORK };
let job = 'cut';
let past = [];
let at = 0; // 듣는 곳(초)
let saved = true;
const sources = new Map(); // key → 연 파일
const sourceOf = (key) => sources.get(key);
const player = openPlayer({ onTime: (t) => { at = t; playhead(t); follow(t); }, onEnd: () => { $('listen').textContent = '듣기'; at = chosen().from; playhead(at); } });

/* ---------- 보여 주기 ---------- */
const peaksOf = (key) => sourceOf(key).peaks;
const gainFor = (part) => gainOf(work.level, sourceOf(part.key).loud);
const HINT = {
  cut: '그림 위를 끌어서 남길 곳이나 지울 곳을 고르세요. 빨간 손잡이로 조금씩 맞출 수 있어요.',
  ring: '가장 소리가 큰 곳 29초를 골라 뒀어요. 다른 곳이 좋으면 그림 위를 끌어서 다시 고르세요.',
  join: '차례대로 이어 붙였어요. 아래에서 순서와 사이를 바꿀 수 있어요.',
  clear: '잡음을 줄이고 크기를 고르게 맞췄어요. "원래 소리 듣기"와 견줘 보세요.',
  alone: '아래 "파일 더 넣기"로 이을 파일을 더 넣으세요.',
  pull: '영상에서 소리를 꺼냈어요. 그대로 저장하면 돼요. 일부만 쓰려면 그림 위를 끌어 고르세요.',
};
let offered = null; // 벨소리로 미리 골라 준 곳. 바꾸면 안내도 바뀜
const hintNow = (whole, { from, to }) => { if (offered && offered.from === from && offered.to === to) return HINT.ring; if (whole) return HINT[{ ring: 'cut', clear: work.clean.length ? 'clear' : 'cut', join: files(work).length > 1 ? 'join' : 'alone' }[job] ?? job]; return '이대로 저장하면 고른 곳만 저장돼요. 이 부분을 빼려면 "고른 곳 지우기"를 누르세요.'; };
function render(all = false) {
  halt();
  showWave(work, { peaksOf, gainFor, all, nameOf: (key) => sourceOf(key).name });
  const list = files(work);
  $('soundList').replaceChildren(...list.map((f, i) => make('li', {}, make('b', { textContent: sourceOf(f.key).name }), make('span', { textContent: length(f.seconds) }),
    ...(list.length > 1 ? [make('button', { type: 'button', textContent: '앞으로', disabled: !i, onclick: () => change(moveFile(work, i, -1), true) }), make('button', { type: 'button', textContent: '뒤로', disabled: i === list.length - 1, onclick: () => change(moveFile(work, i, 1), true) }), make('button', { type: 'button', textContent: '빼기', onclick: () => change(dropFile(work, i), true) }), make('label', { className: 'pt-choice' }, make('input', { type: 'checkbox', checked: work.clean.includes(f.key), onchange: (e) => setClean([f.key], e.target.checked) }), '잡음 줄이기')] : []))));
  $('joinBox').hidden = list.length < 2;
  for (const k of ['level', 'fadeIn', 'fadeOut', 'join']) $(k).value = work[k];
  const keys = [...new Set(list.map((f) => f.key))];
  $('clean').checked = keys.length > 0 && keys.every((k) => work.clean.includes(k));
  $('raw').hidden = !work.clean.length;
  root.classList.toggle('is-join', job === 'join');
  $('undo').disabled = !past.length;
  showRange();
  if (at > timeline(work).total) at = 0;
  playhead(at);
}
function showRange() {
  const { from, to } = chosen();
  for (const [id, t] of [['from', from], ['to', to]]) if (document.activeElement !== $(id)) $(id).value = clock(t);
  const whole = isWhole();
  $('keep').disabled = $('cut').disabled = $('all').disabled = whole;
  $('total').textContent = whole ? `전체 ${length(to - from)}` : `고른 곳 ${length(to - from)}`;
  $('save').textContent = whole ? '파일로 저장' : '고른 곳만 저장';
  $('hint').textContent = hintNow(whole, { from, to });
  const { a, b, total } = seen();
  $('scroll').hidden = $('farther').hidden = !zoomed();
  $('scroll').value = total - (b - a) > 0 ? a / (total - (b - a)) : 0;
}
/** 듣는 동안 보이는 곳이 따라감 */
function follow(t) { const { a, b } = seen(); if (player.playing && zoomed() && (t > b || t < a)) { look(t); showRange(); } }

/* ---------- 바꾸기 ---------- */
function change(next, all = false) {
  past = [...past.slice(-60), { work, range: chosen() }];
  work = next;
  saved = false;
  render(all);
}
function undo() {
  const was = past.pop();
  if (!was) return;
  work = was.work;
  render(true);
  pick(was.range);
}
const setClean = (keys, on) => change({ ...work, clean: [...work.clean.filter((k) => !keys.includes(k)), ...(on ? keys : [])] });
function halt() { player.stop(); $('listen').textContent = '듣기'; }
/** raw: 잡음 줄이기를 뺀 소리로 (견줘 보게) */
async function play(raw = false) {
  if (player.playing) { halt(); return; }
  const { from, to } = chosen();
  const begin = at > from + 0.05 && at < to - 0.05 ? at : from;
  if (!raw && work.clean.length && !(await busy('잡음 줄이는 부품을 받는 중', async () => { await quieter(); return true; }))) return;
  $('listen').textContent = '멈추기';
  player.play(raw ? { ...work, clean: [] } : work, sourceOf, begin, to).catch((e) => { halt(); toast(reason(e), false, 8000); });
}
const replay = () => { if (player.playing) { halt(); play(); } };

/* ---------- 넣기 ---------- */
let serial = 0;
async function add(list) {
  halt();
  const fails = [];
  const parts = [];
  const done = await long('소리를 읽는 중', async ({ onProgress, stopped }) => {
    for (const [i, file] of list.entries()) {
      try {
        const source = await openSound(file, { onProgress: (r) => onProgress((i + r) / list.length), stopped });
        if (!source) return null;
        const key = `s${(serial += 1)}`;
        sources.set(key, source);
        parts.push(newPart(key, source.seconds));
      } catch (e) { fails.push(`${file.name}: ${reason(e)}`); }
    }
    return true;
  });
  if (!done) return;
  if (fails.length) toast(`${fails.length}개는 못 넣었어요. ${fails[0]}`, false, 9000);
  if (!parts.length) return;
  const first = !work.parts.length;
  const next = { ...work, parts: [...work.parts, ...parts] };
  if (timeline(next).total > LONGEST) { toast('모두 더해 네 시간까지만 돼요', false, 7000); return; }
  if (first) {
    work = { ...next, ...{ ring: { fadeOut: 2, level: 'loud' }, clear: { clean: parts.map((p) => p.key), level: 'even' }, join: { level: parts.length > 1 ? 'even' : 'keep' } }[job] };
    [past, at, saved] = [[], 0, true];
    $('start').hidden = true;
    $('work').hidden = $('bar').hidden = false;
    render(true);
    if (job === 'ring') { pick(liveliest(RING)); offered = isWhole() ? null : chosen(); showRange(); }
    root.scrollIntoView({ block: 'start' });
    return;
  }
  if (job === 'clear') next.clean = [...work.clean, ...parts.map((p) => p.key)];
  change(next, true);
}
/** 가장 소리가 큰 곳 (노래면 대개 후렴) */
function liveliest(many) {
  const { spans, total } = timeline(work);
  if (total <= many) return { from: 0, to: total };
  const peaks = peaksOf(spans[0].part.key);
  const size = many * PEAKS;
  let [sum, best, where] = [0, -1, 0];
  for (let i = 0; i < peaks.length; i += 1) { sum += peaks[i] ** 2 - (i >= size ? peaks[i - size] ** 2 : 0); if (i >= size - 1 && sum > best * 1.02) [best, where] = [sum, i - size + 1]; }
  return { from: where / PEAKS, to: where / PEAKS + many };
}
function reset() { halt(); sources.clear(); [work, past, at, saved] = [{ ...NEW_WORK }, [], 0, true]; }
function goHome() {
  halt();
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  $('back').hidden = !work.parts.length;
  $('start').scrollIntoView({ block: 'start' });
}

/* ---------- 저장 ---------- */
function askSave() {
  halt();
  const { from, to } = chosen();
  const { total } = timeline(work);
  const size = (kind) => fileSize(weightOf(kind, to - from));
  askOptions({ name: '파일로 저장', hint: job === 'ring' && isApple ? (to - from >= 29.95 ? '아이폰에 바로 넣으려면 30초보다 짧아야 해요. ' : '') + '받은 파일을 파일 앱에서 열고 공유 단추를 눌러 "벨소리로 사용"을 고르세요 (iOS 26부터)' : '', button: '만들기', fields: [
    ...(isWhole() ? [] : [{ name: 'what', type: 'radio', label: '무엇을', start: 'part', options: [['part', `고른 곳만 (${length(to - from)})`], ['all', `전체 (${length(total)})`]] }]),
    { name: 'kind', type: 'radio', label: '형식', start: 'mp3', options: [['mp3', `MP3: 어디서나 열림 (약 ${size('mp3')})`], ['small', `작은 MP3: 강의·회의 녹음용 (약 ${size('small')})`], ['m4a', `M4A: 아이폰·맥 (약 ${size('m4a')})`], ['wav', `WAV: 편집용, 큼 (약 ${size('wav')})`], ['m4r', 'M4R: 컴퓨터로 옮겨 넣는 아이폰 벨소리']] },
  ] }, save);
}
async function save({ what, kind }) {
  const { from, to } = chosen();
  const part = what === 'part' ? keepRange(work, from, to) : work;
  const seconds = timeline(part).total;
  if (kind === 'm4r' && seconds > 40.5) { toast('아이폰 벨소리는 40초까지예요. 30초 안쪽으로 골라 주세요', false, 7000); return; }
  if (work.clean.length && !(await busy('잡음 줄이는 부품을 받는 중', async () => { await quieter(); return true; }))) return;
  const first = sourceOf(files(part)[0].key).name;
  const name = `${safeName(first)}${{ ring: '_벨소리', join: files(part).length > 1 ? '_합침' : '', clear: part.clean.length ? '_또렷하게' : undefined, pull: what === 'part' ? undefined : '' }[job] ?? (what === 'part' ? '_자름' : past.length ? '_편집' : '')}`;
  const blob = await long('파일을 만드는 중', (watch) => saveSound(part, sourceOf, { kind, title: first }, watch));
  if (!blob) return;
  saved = true;
  showResult([{ name: `${name}.${KINDS[kind].ext}`, blob, note: `${length(seconds)}, ${fileSize(blob.size)}` }]);
}

/* ---------- 이벤트 ---------- */
setupUi({ undo });
setupWave({ seek(t) { at = t; playhead(t); if (player.playing) { const { from, to } = chosen(); if (t < from || t > to) pick({ from: 0, to: seen().total }); halt(); play(); } }, change: showRange, picked(edge) { at = edge === 'to' && player.playing ? Math.max(chosen().from, chosen().to - 3) : chosen().from; playhead(at); replay(); } });
let adding = false;
for (const b of root.querySelectorAll('[data-start]')) b.addEventListener('click', () => { adding = false; job = b.dataset.start; $('files').click(); });
$('more').addEventListener('click', () => { adding = true; $('files').click(); });
$('files').addEventListener('change', () => { const list = [...$('files').files]; $('files').value = ''; if (!list.length) return; if (!adding) reset(); add(list); });
$('listen').addEventListener('click', () => play());
$('raw').addEventListener('click', () => { halt(); play(true); });
$('keep').addEventListener('click', () => { const { from, to } = chosen(); at = 0; change(keepRange(work, from, to), true); toast('고른 곳만 남겼어요', true); });
$('cut').addEventListener('click', () => { const { from, to } = chosen(); at = Math.max(0, from - 2); change(cutRange(work, from, to), true); toast('고른 곳을 지웠어요. 들어 보세요', true); });
$('all').addEventListener('click', () => { halt(); pick({ from: 0, to: seen().total }); at = 0; playhead(0); });
$('undo').addEventListener('click', undo);
$('tighten').addEventListener('click', () => {
  const before = timeline(work).total;
  const next = tighten(work, peaksOf, { rate: PEAKS, quiet: quietOf() });
  const less = before - timeline(next).total;
  if (less < 0.3) { toast('줄일 만큼 긴 조용한 곳이 없어요'); return; }
  at = 0;
  change(next, true);
  toast(`말 없는 곳 ${length(less)}를 줄였어요`, true);
});
/** 이 녹음에서 '조용함'의 기준: 바닥 소리보다 조금 위, 말소리보다는 한참 아래 */
function quietOf() {
  const all = [...new Set(work.parts.map((p) => p.key))].flatMap((k) => [...peaksOf(k)].filter((_, i) => i % 7 === 0)).sort((a, b) => a - b);
  const [floor, loud] = [all[Math.floor(all.length * 0.1)], all[Math.floor(all.length * 0.95)]];
  return Math.min(loud * 0.12, Math.max(0.004, floor * 1.8));
}
for (const k of ['level', 'join']) $(k).addEventListener('change', () => change({ ...work, [k]: $(k).value }));
for (const k of ['fadeIn', 'fadeOut']) $(k).addEventListener('change', () => change({ ...work, [k]: Number($(k).value) }));
$('clean').addEventListener('change', () => setClean([...new Set(work.parts.map((p) => p.key))], $('clean').checked));
$('closer').addEventListener('click', () => { const { from, to } = chosen(); zoom(true, at > from && at < to ? at : from); showRange(); playhead(at); });
$('farther').addEventListener('click', () => { const { a, b } = seen(); zoom(false, (a + b) / 2); showRange(); playhead(at); });
$('scroll').addEventListener('input', () => { const { a, b, total } = seen(); look(Number($('scroll').value) * (total - (b - a))); playhead(at); });
for (const b of root.querySelectorAll('[data-step]')) {
  const [edge, step] = b.dataset.step.split(' ');
  b.addEventListener('click', () => { pick({ [edge]: chosen()[edge] + Number(step) }, edge); reveal(edge); showRange(); });
}
for (const id of ['from', 'to']) {
  $(id).addEventListener('focus', () => $(id).select());
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $(id).blur(); });
  $(id).addEventListener('input', () => { const t = readTime($(id).value); const { from, to } = chosen(); if (t !== null && (id === 'from' ? t < to : t > from)) pick({ [id]: t }, id); });
  $(id).addEventListener('blur', () => { const t = readTime($(id).value); const { from, to } = chosen(); if (t === null) toast('시간은 1:23처럼 적어 주세요'); else if (id === 'from' ? t >= to : t <= from) toast(id === 'from' ? `시작은 끝(${clock(to)})보다 앞이어야 해요` : `끝은 시작(${clock(from)})보다 뒤여야 해요`); else if (Math.abs(t - chosen()[id]) >= 0.05) { pick({ [id]: t }, id); reveal(id); at = chosen().from; playhead(at); } showRange(); });
}
$('home').addEventListener('click', goHome);
$('back').addEventListener('click', () => { $('start').hidden = true; $('work').hidden = $('bar').hidden = false; render(); root.scrollIntoView({ block: 'start' }); });
$('save').addEventListener('click', askSave);
addEventListener('keydown', (e) => { if (e.key === ' ' && !$('work').hidden && (e.target.dataset?.edge || !e.target.closest('button,input,select,summary,dialog'))) { e.preventDefault(); play(); } });
if (matchMedia('(pointer:coarse)').matches) root.querySelector('.sn-drop').hidden = true;
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); if ($('work').hidden) { reset(); job = 'cut'; } add([...e.dataTransfer.files]); });
addEventListener('beforeunload', (e) => { if (!saved) e.preventDefault(); });
root.classList.add('is-ready');
