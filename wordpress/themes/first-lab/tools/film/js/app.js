// 화면 묶기: 파일 넣기 → 장면마다 자르고 고치기 → 음악 → MP4 저장
import { fileSize } from '../../pdf/js/ranges.js';
import { safeName } from '../../pdf/js/output.js';
import { dayOf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { readyFont } from '../../dictation/js/burn.js';
import { long } from '../../video/js/long.js';
import { frames } from '../../video/js/movie.js';
import { clock, length, seconds as readTime } from '../../video/js/plan.js';
import { pick, playhead, setupStrip, showStrip } from '../../video/js/strip.js';
import { forget, keep, kept, keptFile } from './keep.js';
import { makeFilm } from './make.js';
import { talksOf } from './mix.js';
import { openPlayer } from './play.js';
import { drop, facing, frameSize, insert, lengthOf, move, NEW_FILM, newClip, patch, showing, split, timeline, weightOf } from './plan.js';
import { closeSource, isSound, openMusic, openSource } from './source.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.fm');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const [PHOTO, CARD, MOST, LONGEST] = [4, 3, 100, 60 * 60]; // 사진·글 화면의 처음 길이(초), 장면 수, 전체 길이(초)
const ACCEPT = { video: 'video/*,.mkv,.ts', photo: 'image/*,.heic,.heif', both: 'video/*,image/*,.mkv,.heic,.heif' };

let film = { ...NEW_FILM };
let chosen = null; // 고른 장면의 id
let past = [];
let mark = { key: '', at: 0 }; // 이어서 바꾸는 것은 한 번에 되돌림
let saved = true;
const sources = new Map(); // key → 연 파일
const sourceOf = (key) => sources.get(key);
const clip = () => film.clips.find((c) => c.id === chosen);
const player = openPlayer($('view'), { film: () => film, sourceOf, onTime: showTime, onEnd: () => { $('play').textContent = '재생'; choose(film.clips.at(-1)?.id, false); } });

/* ---------- 바꾸기 ---------- */
/** key 가 같은 일이 1초 안에 이어지면 (손잡이 끌기, 글 치기) 되돌릴 때 하나로 침 */
function change(next, key = '') {
  if (!key || key !== mark.key || performance.now() - mark.at > 1000) past = [...past.slice(-60), { film, chosen }];
  mark = { key, at: performance.now() };
  film = next;
  saved = false;
  remember();
}
function undo() {
  const was = past.pop();
  if (!was) return;
  ({ film, chosen } = was);
  mark = { key: '', at: 0 };
  if (!clip()) chosen = film.clips[0]?.id;
  remember();
  const s = spanOf(chosen);
  render(s ? s.start + s.fade + 0.01 : 0); // 고른 장면과 보이는 장면이 어긋나지 않게
}
const spanOf = (id) => timeline(film).spans.find((s) => s.clip.id === id);
const edit = (values, key) => change(patch(film, chosen, values), key);

/* ---------- 보여 주기 ---------- */
const pictures = new Map(); // 작은 그림: `${key}@${초}` → canvas
async function thumb(c) {
  const id = `${c.key}@${c.from.toFixed(1)}`;
  if (!pictures.has(id)) {
    pictures.set(id, (async () => {
      const source = sourceOf(c.key);
      let picture = source.picture;
      if (c.kind === 'video') for await (const one of frames(source.movie, [c.from + Math.min(0.3, (c.to - c.from) / 2)], { height: 116, poolSize: 0 })) picture = one;
      const { width, height } = source;
      const small = make('canvas', { width: Math.round((116 * width) / height), height: 116 });
      if (picture) small.getContext('2d').drawImage(picture, 0, 0, small.width, small.height);
      return small;
    })().catch(() => null));
  }
  return pictures.get(id);
}
function showClips() {
  const { scrollLeft } = $('clips');
  const nodes = film.clips.map((c, i) => {
    const own = c.kind === 'card' ? { width: 16, height: 9 } : facing(sourceOf(c.key), c.turn);
    const canvas = make('canvas', { height: 116, width: 176 });
    const ctx = canvas.getContext('2d');
    const scale = Math.min(176 / own.width, 116 / own.height);
    if (c.kind === 'card') { Object.assign(ctx, { fillStyle: c.color }); ctx.fillRect(0, 0, canvas.width, 116); Object.assign(ctx, { fillStyle: '#fff', font: '700 26px sans-serif', textAlign: 'center' }); ctx.fillText(c.words.text.split('\n')[0].slice(0, 14) || '글', canvas.width / 2, 68, canvas.width - 12); } else {
      thumb(c).then((small) => { if (!small) return; ctx.translate(canvas.width / 2, 58); ctx.rotate((c.turn * Math.PI) / 180); const [w, h] = c.turn % 180 ? [own.height * scale, own.width * scale] : [own.width * scale, own.height * scale]; ctx.drawImage(small, -w / 2, -h / 2, w, h); });
    }
    const b = make('button', { type: 'button', ariaPressed: String(c.id === chosen), onclick: () => choose(c.id) }, canvas, make('span', { textContent: String(i + 1) }), make('small', { textContent: `${{ video: '영상', photo: '사진', card: '글' }[c.kind]} ${length(lengthOf(c))}` }));
    b.draggable = true;
    b.setAttribute('aria-label', `${i + 1}번째 장면, ${length(lengthOf(c))}`);
    return b;
  });
  $('clips').replaceChildren(...nodes);
  $('clips').scrollLeft = scrollLeft;
  follow();
}
function follow() {
  const at = film.clips.findIndex((c) => c.id === chosen);
  [...$('clips').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
  const [box, el] = [$('clips'), $('clips').children[at]];
  if (el && (el.offsetLeft < box.scrollLeft + box.offsetLeft || el.offsetLeft + el.offsetWidth > box.scrollLeft + box.offsetLeft + box.clientWidth)) box.scrollLeft = el.offsetLeft - box.offsetLeft - box.clientWidth / 3;
}
const nameOf = { video: '영상', photo: '사진', card: '글 화면' };
let strip = null; // 지금 띠에 그린 것
let loading = false; // 띠를 맞추는 중에는 자른 것으로 치지 않음
function showPanel() {
  const c = clip();
  if (!c) return;
  const at = film.clips.indexOf(c);
  const isVideo = c.kind === 'video';
  $('clipName').textContent = `${at + 1}번째 장면: ${isVideo || c.kind === 'photo' ? sourceOf(c.key).name : nameOf[c.kind]}`;
  $('trim').hidden = !isVideo;
  $('stayBox').hidden = isVideo;
  $('wordAll').hidden = film.clips.length < 2;
  $('textAll').hidden = c.kind === 'card' || film.clips.length < 2 || !c.words.text.trim();
  $('stayAll').hidden = c.kind !== 'photo' || film.clips.filter((x) => x.kind === 'photo').length < 2;
  $('volumeBox').hidden = !isVideo || !sourceOf(c.key).movie.sound;
  $('speedBox').hidden = !isVideo;
  $('turn').hidden = c.kind === 'card';
  $('colorBox').hidden = c.kind !== 'card';
  $('soundBox').firstElementChild.textContent = { video: '소리·빠르기·돌리기', photo: '돌리기', card: '바탕색' }[c.kind];
  if (!isVideo) $('stay').value = [...$('stay').options].map((o) => o.value).find((v) => Number(v) === c.to - c.from) ?? '4';
  if (document.activeElement !== $('words')) $('words').value = c.words.text;
  for (const k of ['place', 'size', 'look']) $(k).value = c.words[k];
  for (const k of ['volume', 'speed', 'color']) $(k).value = c[k];
  $('left').disabled = at === 0;
  $('right').disabled = at === film.clips.length - 1;
  if (isVideo) { showCut(c); if (strip?.key !== c.key || strip.id !== c.id) drawStrip(c); else sync(c); }
}
const showCut = (c) => { for (const k of ['from', 'to']) if (document.activeElement !== $(k)) $(k).value = clock(c[k]); $('trimInfo').textContent = c.to - c.from < sourceOf(c.key).seconds - 0.05 ? `원래 ${length(sourceOf(c.key).seconds)} 가운데 ${length(c.to - c.from)}만 써요.` : '빨간 손잡이를 끌어 앞뒤를 잘라요.'; };
const sync = (c) => { loading = true; pick({ from: c.from, to: c.to }); loading = false; };
function drawStrip(c) {
  if (strip) strip.movie.closed = true; // 앞의 띠를 그리던 일은 그만둠
  strip = { key: c.key, id: c.id, movie: Object.assign(Object.create(sourceOf(c.key).movie), { closed: false }) };
  showStrip(strip.movie).catch(() => {});
  sync(c);
}
function showAll() {
  for (const k of ['shape', 'fill', 'join']) $(k).value = film[k];
  $('motion').checked = film.motion;
  $('tuneBox').hidden = $('tuneName').hidden = !film.music;
  $('pickTune').textContent = film.music ? '다른 음악으로' : '배경 음악 넣기';
  if (film.music) { $('tuneVolume').value = film.music.volume; $('tuneName').textContent = `음악: ${sourceOf(film.music.key).name} (${length(sourceOf(film.music.key).seconds)}${sourceOf(film.music.key).seconds < timeline(film).total - 0.5 ? ', 끝까지 되풀이돼요' : ''})`; }
  const own = [...new Set(film.clips.filter((c) => c.kind === 'video' && sourceOf(c.key).movie.sound).map((c) => c.volume))];
  $('ownBox').hidden = !own.length;
  $('own').value = own.length === 1 && [0, 0.4, 1].includes(own[0]) ? own[0] : '';
  const { total } = timeline(film);
  $('total').replaceChildren(make('span', { className: 'fm-many', textContent: `${film.clips.length}장면, ` }), length(total));
  const less = film.clips.reduce((n, c) => n + lengthOf(c), 0) - total;
  $('overlap').hidden = less < 0.1;
  $('overlap').textContent = `장면이 서서히 겹치며 넘어가서 모두 더한 것보다 ${length(less)} 짧아요.`;
  $('undo').disabled = !past.length;
}
function showTime(t = player.now) {
  const { total } = player;
  $('seek').max = total || 1;
  $('seek').value = t;
  $('time').textContent = `${clock(t)} / ${clock(total)}`;
  const s = spanOf(chosen);
  if (s && t >= s.start - 0.01 && t <= s.end + 0.01) playhead(s.clip.from + (t - s.start) * s.clip.speed);
  if (player.playing) { const one = showing(timeline(film), t).at(-1); if (one && one.clip.id !== chosen) { chosen = one.clip.id; follow(); showPanel(); } }
}
/** 바뀐 뒤 모두 다시 */
function render(t = player.now) {
  if (!film.clips.length) { goHome(); return; }
  if (!clip()) chosen = film.clips[0].id;
  const size = frameSize(film, (c) => sourceOf(c.key), 540);
  if ($('view').width !== size.width || $('view').height !== size.height) Object.assign($('view'), size);
  halt();
  player.load();
  showClips();
  showPanel();
  showAll();
  player.show(t);
  showTime(Math.min(t, player.total));
}
/** 가벼운 변화: 그림만 다시 */
function redraw() { halt(); player.load(); player.show(player.now); showAll(); showTime(); }
function choose(id, seek = true) {
  if (!id) return;
  halt();
  chosen = id;
  follow();
  showPanel();
  if (seek) { const s = spanOf(id); jump(s.start + s.fade + 0.01); }
}
function jump(t) { player.show(t); showTime(t); }
function halt() { if (player.playing) player.stop(); $('play').textContent = '재생'; }

/* ---------- 넣기 ---------- */
let serial = 0;
async function add(files) {
  const list = [...files].slice(0, MOST - film.clips.length);
  if (!list.length) return;
  halt();
  const fails = [];
  const clips = [];
  let tune = null;
  await busy('파일을 여는 중', async () => {
    for (const [i, file] of list.entries()) {
      progress(i / list.length, `파일을 여는 중 ${i + 1}/${list.length}`);
      const key = `${Date.now().toString(36)}${(serial += 1)}`;
      try {
        if (isSound(file)) { sources.set(key, await openMusic(file)); tune = key; continue; }
        const source = await openSource(file);
        sources.set(key, source);
        clips.push(newClip(source.kind, key, source.kind === 'video' ? source.seconds : PHOTO));
      } catch (e) { fails.push(`${file.name}: ${reason(e)}`); }
    }
  });
  if (fails.length) toast(`${fails.length}개는 못 넣었어요. ${fails[0]}`, false, 9000);
  if (!clips.length && !tune) return;
  const first = !film.clips.length;
  if (first && !clips.length) { toast('음악만으로는 영상을 만들 수 없어요. 사진이나 영상도 골라 주세요', false, 7000); return; }
  let next = insert(film, clips, chosen);
  if (tune) next = { ...next, music: { key: tune, volume: next.music?.volume ?? 1, from: 0 } };
  if (first) next = { ...next, ...look(clips) };
  if (timeline(next).total > LONGEST) { toast('모두 더해 1시간까지만 돼요. 짧게 자르거나 나눠서 만들어 주세요', false, 8000); return; }
  change(next);
  if (first) { past = []; saved = true; }
  chosen = clips[0]?.id ?? chosen;
  open();
  render(spanOf(chosen).start + spanOf(chosen).fade + 0.01);
  if (first) root.scrollIntoView({ block: 'start' });
}
/** 처음 넣은 것에 맞춘 모양: 가로·세로가 섞이면 많은 쪽, 사진만이면 서서히 넘어가게 */
function look(clips) {
  const tall = clips.filter((c) => { const s = sourceOf(c.key); return s.height > s.width; }).length;
  return { shape: tall && tall < clips.length && tall * 2 !== clips.length ? (tall * 2 > clips.length ? 'tall' : 'wide') : 'first', ...(clips.every((c) => c.kind === 'photo') && { join: 'fade' }) };
}
async function putTune(file) {
  if (!file) return;
  const source = await busy('음악을 여는 중', () => openMusic(file));
  if (!source) return;
  const key = `m${Date.now().toString(36)}`;
  sources.set(key, source);
  change({ ...film, music: { key, volume: film.music?.volume ?? 1, from: 0 } });
  redraw();
  toast(film.clips.some(talksOf(sourceOf)) ? '음악을 넣었어요. 영상 소리가 나올 때는 저절로 작아져요' : '음악을 넣었어요. 짧으면 되풀이되고 끝에서 서서히 작아져요', true);
}
function open() {
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
}
function goHome() {
  halt();
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  $('start').scrollIntoView({ block: 'start' });
  showLast();
}
/** 새로 시작: 앞의 것을 치움 */
function reset() {
  halt();
  for (const one of sources.values()) closeSource(one);
  sources.clear();
  pictures.clear();
  [film, chosen, past, strip, saved] = [{ ...NEW_FILM }, null, [], null, true];
  player.load();
}

/** 제목·끝인사처럼 글만 나오는 화면 */
function askCard() {
  const hasTitle = film.clips[0].kind === 'card';
  askOptions({ name: '글 화면 넣기', hint: '제목이나 끝인사처럼 글만 나오는 화면이에요', button: '넣기', fields: [
    { name: 'text', type: 'text', label: '보일 글', start: '', placeholder: hasTitle ? '예: 봐 주셔서 고맙습니다' : '예: 우리 여행', need: '보일 글을 적어 주세요' },
    { name: 'where', type: 'radio', label: '어디에', start: hasTitle ? 'last' : 'first', options: [['first', '맨 앞'], ['here', '고른 장면 바로 뒤'], ['last', '맨 끝']] },
  ] }, ({ text, where }) => {
    const c = newClip('card', null, CARD);
    c.words.text = text.trim();
    change(insert(film, [c], { first: 'first', here: chosen, last: null }[where]));
    chosen = c.id;
    render(spanOf(c.id).start + spanOf(c.id).fade + 0.01);
    readyFont(text).then(redraw);
  });
}

/* ---------- 이어서 하기 ---------- */
let later = 0;
let told = false;
let stored = true; // 지금 모습이 이 브라우저에 남아 있는지
function remember() {
  clearTimeout(later);
  stored = false;
  later = setTimeout(async () => {
    if (!film.clips.length) return;
    const mine = film;
    const ok = await keep(film, sources);
    if (ok && mine === film) stored = true;
    if (!ok && !told) { told = true; toast('파일이 커서 이 작품은 남겨 두지 못해요. 창을 닫기 전에 저장해 주세요', false, 7000); }
  }, 700);
}
async function showLast() {
  const work = await kept();
  $('last').hidden = $('lastNote').hidden = !work?.clips.length;
  if (work?.clips.length) $('lastName').textContent = `${work.clips.length}장면 (${dayOf(work.day)})`;
}
async function openLast() {
  const work = await kept();
  if (!work) return;
  if (film.clips.length && film.clips.every((c) => work.clips.some((w) => w.id === c.id))) { open(); render(0); root.scrollIntoView({ block: 'start' }); return; } // 방금 하던 것
  reset();
  const ok = await busy('여는 중', async () => {
    const keys = [...new Set(work.clips.map((c) => c.key).filter(Boolean))];
    for (const [i, key] of keys.entries()) { progress(i / keys.length, `여는 중 ${i + 1}/${keys.length}`); sources.set(key, await openSource(await keptFile(key))); }
    if (work.music) sources.set(work.music.key, await openMusic(await keptFile(work.music.key)));
    return true;
  });
  if (!ok) { reset(); return; }
  const { day, ...rest } = work;
  film = rest;
  chosen = film.clips[0].id;
  open();
  render(0);
  root.scrollIntoView({ block: 'start' });
}

/* ---------- 저장 ---------- */
function askSave() {
  halt();
  const { total } = timeline(film);
  const size = (side) => fileSize(weightOf(frameSize(film, (c) => sourceOf(c.key), side), total));
  askOptions({ name: 'MP4로 저장', hint: `${length(total)}짜리 영상이에요. 만드는 동안 이 화면을 켜 두세요`, button: '만들기', fields: [
    { name: 'side', type: 'radio', label: '화질', start: '1080', options: [['1080', `선명하게: 유튜브·쇼츠·텔레비전 (1080p, 약 ${size(1080)})`], ['720', `가볍게: 카톡으로 보낼 때 (720p, 약 ${size(720)})`]] },
  ] }, save);
}
async function save({ side }) {
  await readyFont(film.clips.map((c) => c.words.text).join('')); // 글씨를 다 받은 뒤에 그림
  const got = await long('영상을 만드는 중', (watch) => makeFilm(film, sourceOf, { side: Number(side), ...watch }));
  if (!got) return;
  saved = true;
  const title = film.clips.find((c) => c.kind === 'card' && c.words.text.trim())?.words.text.trim().split('\n')[0].slice(0, 30); // 나중에 알아보기 쉽게
  const first = film.clips.find((c) => c.key);
  showResult([{ name: `${safeName(title || (first ? `${sourceOf(first.key).name}_편집` : '내 영상'))}.mp4`, blob: got.blob, note: `${got.size.width}×${got.size.height}, ${length(timeline(film).total)}, ${fileSize(got.blob.size)}` }]);
}

/* ---------- 이벤트 ---------- */
setupUi({ undo });
setupStrip({
  seek(t) { const s = spanOf(chosen); if (s) jump(Math.min(s.end - 0.02, Math.max(s.start + s.fade, s.start + (t - s.clip.from) / s.clip.speed))); },
  change() {
    const c = clip();
    if (loading || c?.kind !== 'video') return;
    const at = (n) => Number($('strip').querySelector(`[data-edge=${n}]`).getAttribute('aria-valuenow'));
    if (Math.abs(at('from') - c.from) < 0.05 && Math.abs(at('to') - c.to) < 0.05) return;
    edit({ from: Math.min(at('from'), c.to), to: Math.min(sourceOf(c.key).seconds, at('to')) }, `trim${c.id}`);
    showCut(clip());
    player.load();
    showAll();
    clearTimeout(showClips.later);
    showClips.later = setTimeout(showClips, 300);
  },
});
for (const b of root.querySelectorAll('[data-step]')) {
  const [edge, step] = b.dataset.step.split(' ');
  b.addEventListener('click', () => trimTo(edge, clip()[edge] + Number(step)));
}
/** 시간을 적거나 단추로 자름 */
function trimTo(edge, t) { pick({ [edge]: t }, edge); const s = spanOf(chosen); jump(edge === 'from' ? s.start + s.fade + 0.01 : s.end - 0.04); }
for (const id of ['from', 'to']) {
  $(id).addEventListener('focus', () => $(id).select());
  $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') $(id).blur(); });
  $(id).addEventListener('blur', () => {
    const t = readTime($(id).value);
    if (t === null) toast('시간은 1:23처럼 적어 주세요'); else if (Math.abs(t - clip()[id]) >= 0.05) trimTo(id, t);
    showCut(clip());
  });
}
let adding = false;
for (const b of root.querySelectorAll('[data-start]')) b.addEventListener('click', () => { adding = false; $('files').accept = ACCEPT[b.dataset.start]; $('files').click(); });
$('more').addEventListener('click', () => { adding = true; $('files').accept = ACCEPT.both; $('files').click(); });
$('files').addEventListener('change', async () => { const files = [...$('files').files]; $('files').value = ''; if (!files.length) return; if (!adding) { reset(); await forget(); } add(files); });
$('card').addEventListener('click', askCard);
$('last').addEventListener('click', openLast);
$('forget').addEventListener('click', async () => { reset(); await forget(); showLast(); toast('지난번 것을 지웠어요'); });
$('home').addEventListener('click', goHome);
$('undo').addEventListener('click', undo);
$('play').addEventListener('click', () => { if (player.playing) { halt(); player.show(player.now); return; } $('play').textContent = '멈추기'; player.play(); });
$('seek').addEventListener('input', () => { halt(); const t = Number($('seek').value); const one = showing(timeline(film), t).at(-1); if (one && one.clip.id !== chosen) { chosen = one.clip.id; follow(); showPanel(); } jump(t); });
$('split').addEventListener('click', () => { halt(); const got = split(film, player.now); if (!got) { toast('나눌 곳까지 재생하거나 아래 막대를 옮긴 뒤 눌러 주세요', false, 6000); return; } change(got.film); chosen = got.id; render(spanOf(got.id).start + spanOf(got.id).fade + 0.01); toast('둘로 나눴어요', true); });
for (const [id, step] of [['left', -1], ['right', 1]]) $(id).addEventListener('click', () => { change(move(film, chosen, step)); render(spanOf(chosen).start + spanOf(chosen).fade + 0.01); });
/* 컴퓨터에서는 장면을 끌어서도 옮김 */
let carried = -1;
const target = (e) => [...$('clips').children].indexOf(e.target.closest('button'));
const aim = (at) => [...$('clips').children].forEach((b, i) => b.classList.toggle('is-target', i === at && at !== carried));
$('clips').addEventListener('dragstart', (e) => { halt(); carried = target(e); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
$('clips').addEventListener('dragover', (e) => { if (carried < 0) return; e.preventDefault(); aim(target(e)); });
$('clips').addEventListener('dragend', () => { carried = -1; aim(-1); });
$('clips').addEventListener('drop', (e) => {
  const to = target(e);
  if (carried < 0 || to < 0 || to === carried) return;
  e.preventDefault();
  chosen = film.clips[carried].id;
  change(move(film, chosen, to - carried));
  render(spanOf(chosen).start + spanOf(chosen).fade + 0.01);
});
$('drop').addEventListener('click', () => { const at = film.clips.indexOf(clip()); if (film.clips.length === 1) { toast('하나 남은 장면이에요. 다른 것으로 하려면 처음으로 가세요'); return; } change(drop(film, chosen)); chosen = film.clips[Math.min(at, film.clips.length - 1)].id; render(spanOf(chosen).start + 0.01); toast('장면을 지웠어요', true); });
$('stay').addEventListener('change', () => { edit({ to: Number($('stay').value) }); render(spanOf(chosen).start + spanOf(chosen).fade + 0.01); });
$('stayAll').addEventListener('click', () => { const to = clip().to; change({ ...film, clips: film.clips.map((c) => (c.kind === 'photo' ? { ...c, to } : c)) }); render(); toast(`모든 사진을 ${to}초씩으로 맞췄어요`, true); });
let typing = 0;
$('words').addEventListener('input', () => { const text = $('words').value; edit({ words: { ...clip().words, text } }, `words${chosen}`); $('textAll').hidden = clip().kind === 'card' || film.clips.length < 2 || !text.trim(); readyFont(text).then(redraw); clearTimeout(typing); typing = setTimeout(showClips, 500); });
for (const k of ['place', 'size', 'look']) $(k).addEventListener('change', () => { edit({ words: { ...clip().words, [k]: k === 'size' ? Number($(k).value) : $(k).value } }); redraw(); });
$('wordAll').addEventListener('click', () => { const { text, ...shape } = clip().words; change({ ...film, clips: film.clips.map((c) => (c.kind === 'card' ? c : { ...c, words: { ...c.words, ...shape } })) }); redraw(); toast('모든 장면의 글을 같은 모양으로 맞췄어요', true); });
$('textAll').addEventListener('click', () => { const { words } = clip(); change({ ...film, clips: film.clips.map((c) => (c.kind === 'card' ? c : { ...c, words })) }); redraw(); showPanel(); toast('모든 장면에 같은 글을 넣었어요', true); });
$('own').addEventListener('change', () => { const volume = Number($('own').value); change({ ...film, clips: film.clips.map((c) => (c.kind === 'video' ? { ...c, volume } : c)) }); redraw(); showPanel(); });
for (const k of ['volume', 'speed']) $(k).addEventListener('change', () => { edit({ [k]: Number($(k).value) }); render(spanOf(chosen).start + spanOf(chosen).fade + 0.01); });
$('color').addEventListener('change', () => { edit({ color: $('color').value }); render(); });
$('turn').addEventListener('click', () => { edit({ turn: (clip().turn + 90) % 360 }); render(); });
for (const k of ['shape', 'fill', 'join']) $(k).addEventListener('change', () => { change({ ...film, [k]: $(k).value }); render(); });
$('motion').addEventListener('change', () => { change({ ...film, motion: $('motion').checked }); redraw(); });
$('pickTune').addEventListener('click', () => $('tune').click());
$('tune').addEventListener('change', () => { const [f] = $('tune').files; $('tune').value = ''; putTune(f); });
$('tuneVolume').addEventListener('change', () => { change({ ...film, music: { ...film.music, volume: Number($('tuneVolume').value) } }); redraw(); });
$('dropTune').addEventListener('click', () => { change({ ...film, music: null }); redraw(); toast('음악을 뺐어요', true); });
$('save').addEventListener('click', askSave);
addEventListener('keydown', (e) => { if (e.key === ' ' && !$('work').hidden && !e.target.closest('button,input,select,textarea,summary,dialog')) { e.preventDefault(); $('play').click(); } });
if (matchMedia('(pointer:coarse)').matches) root.querySelector('.fm-drop').hidden = true;
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('is-over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) root.classList.remove('is-over'); });
addEventListener('drop', async (e) => { if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('is-over'); const files = [...e.dataTransfer.files]; if ($('work').hidden) { reset(); await forget(); } add(files); });
addEventListener('beforeunload', (e) => { if (!saved && !stored) e.preventDefault(); });
showLast();
root.classList.add('is-ready');
