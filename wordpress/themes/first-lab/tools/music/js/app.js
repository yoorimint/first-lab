// 화면 묶기: 녹음 넣기 → 악보 보기·듣기·고치기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { draw } from './draw.js';
import { build, keyChoices } from './edit.js';
import { played, secondsPerCell, toMidi, toMusicXml } from './files.js';
import { nameOf, spell } from './key.js';
import { listener, sample } from './libs.js';
import { hear } from './listen.js';
import { toNotes } from './notes.js';
import { pagesOf, toPdf, toPng } from './paper.js';
import { arrange } from './score.js';
import { LONGEST, canRecord, play, readSound, record } from './sound.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const START = { shift: 0, move: 0, part: 'all' };

let notes = []; // 녹음에서 찾은 음 (고치지 않음)
let found = null; // arrange() 의 결과
let title = '';
let choice = { ...START };
let edits = new Map();
let score = null;
let marks = []; // 화면에 그린 음표
let picked = null; // { ids: [고른 자리의 음 번호], id }
let mine = null; // 내 녹음 소리
let player = null; // 지금 나는 소리 { cell(), stop() }
let undo = () => {};

/* ---------- 듣고 악보로 ---------- */
async function take(file, name) {
  if (!file) return;
  let stopped = false;
  const heard = await busy('녹음을 읽는 중', async () => {
    const { sound, seconds } = await readSound(file);
    progress(0, '피아노 소리를 듣는 중\n(처음 한 번은 4MB를 받아요)');
    const run = await listener();
    const chances = await hear(sound, run, { progress: (r) => progress(r, `피아노 소리를 듣는 중 ${Math.round(r * 100)}%`), stopped: () => stopped });
    if (!chances) return null;
    const list = toNotes(chances).map((n, id) => ({ ...n, id }));
    if (list.length < 4) throw new Error('피아노 소리를 찾지 못했어요. 피아노 가까이에서 다시 녹음해 보세요');
    return { list, seconds };
  }, { stop: () => { stopped = true; $('busyText').textContent = '그만두는 중'; } });
  if (!heard) return;
  notes = heard.list;
  title = name;
  choice = { ...START };
  edits = new Map();
  found = arrange(notes);
  stopSound();
  if (mine) URL.revokeObjectURL(mine.src);
  mine = new Audio(URL.createObjectURL(file));
  $('part').value = 'all';
  $('fix').open = false;
  fillChoices();
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  await refresh();
  $('work').scrollIntoView({ block: 'start' });
  if (heard.seconds > LONGEST) toast(`길어서 앞의 ${LONGEST / 60}분만 악보로 만들었어요`, false, 7000);
}

function fillChoices() {
  $('meter').value = found.meter;
  $('key').replaceChildren(...keyChoices(found.key).map(([by, text]) => make('option', { value: by, textContent: text, selected: by === choice.move })));
}

/* ---------- 그리기 ---------- */
async function refresh() {
  score = build(found, choice, edits);
  if (!score) { toast('남은 음이 없어요'); return; }
  const width = Math.min(940, $('sheet').clientWidth - 16);
  marks = await draw(score, $('sheet'), { width, names: $('names').checked, onPick: pick });
  $('info').textContent = `${score.staves[0].bars.length}마디`;
  showPicked();
}

/** 되돌릴 수 있게 바꿈 */
function change(what, message) {
  const old = { choice, edits, found };
  undo = () => { ({ choice, edits, found } = old); fillChoices(); $('part').value = choice.part; refresh(); };
  what();
  refresh();
  if (message) toast(message, true);
}

function rearrange(options, message) {
  const next = arrange(notes, options);
  change(() => { found = { ...next, key: found.key }; choice = { ...choice, shift: 0 }; fillChoices(); }, message);
}

/* ---------- 음표 고치기 ---------- */
function pick({ entry }) {
  if (!entry.notes.length) return;
  stopSound();
  const ids = entry.notes.map((n) => n.id);
  picked = { ids, id: ids.at(-1) };
  showPicked();
}

function showPicked() {
  const all = score.staves.flatMap((s, side) => s.bars.flat().flatMap((e) => e.notes.map((n) => ({ ...n, side }))));
  const own = picked?.ids.map((id) => all.find((n) => n.id === id)).filter(Boolean) ?? [];
  if (!own.length) picked = null; else if (!own.some((n) => n.id === picked.id)) picked.id = own.at(-1).id;
  for (const m of marks) m.box?.classList.toggle('is-picked', Boolean(picked) && m.entry.notes.some((n) => picked.ids.includes(n.id)));
  $('noteBar').hidden = !picked;
  $('mainBar').hidden = Boolean(picked);
  if (!picked) return;
  $('noteNames').replaceChildren(...own.map((n) => {
    const b = make('button', { type: 'button', textContent: nameOf(spell(n.pitch, score.key)), onclick: () => { picked.id = n.id; showPicked(); } });
    b.setAttribute('aria-pressed', n.id === picked.id);
    return b;
  }));
  root.querySelector('[data-edit=hand]').textContent = own.find((n) => n.id === picked.id).left ? '오른손으로' : '왼손으로';
  root.querySelector('[data-edit=hand]').hidden = choice.part !== 'all';
}

function edit(kind) {
  const { id } = picked;
  const base = { ...found.events.find((e) => e.id === id), ...edits.get(id) };
  const step = { up: 1, down: -1 }[kind];
  const fixed = step ? { pitch: base.pitch + step } : kind === 'hand' ? { left: !base.left } : { gone: true };
  change(() => { edits = new Map(edits).set(id, { ...edits.get(id), ...fixed }); }, kind === 'drop' ? '음표를 지웠어요' : null);
}

/* ---------- 듣기 ---------- */
function stopSound() {
  if (!player) return;
  player.stop();
  player = null;
  $('playMine').textContent = '내 녹음 듣기';
  $('playSheet').textContent = '악보 소리 듣기';
  for (const m of marks) m.box?.classList.remove('is-now');
}

/** 고른 음표가 있으면 거기부터 */
const startCell = () => (picked ? marks.find((m) => m.entry.notes.some((n) => picked.ids.includes(n.id))).entry.at : Math.min(...marks.map((m) => m.entry.at)));

function listenMine() {
  const beat = score.beat * choice.shift;
  const times = found.events.map((e) => ({ at: e.at + beat, start: e.start })).sort((a, b) => a.start - b.start);
  const from = startCell();
  mine.currentTime = Math.max(0, (times.find((t) => t.at >= from)?.start ?? 0) - 0.15);
  mine.onended = stopSound;
  mine.play().catch(() => { stopSound(); toast('이 브라우저가 이 녹음을 틀지 못해요. 악보 소리는 들을 수 있어요'); });
  return { stop: () => mine.pause(), cell: () => { let at = -1; for (const t of times) { if (t.start > mine.currentTime + 0.03) break; at = Math.max(at, t.at); } return at; } };
}

function listenSheet() {
  const cell = secondsPerCell(score);
  const from = startCell();
  const list = played(score).filter((n) => n.at + n.len > from).map((n) => ({ pitch: n.pitch, start: Math.max(0, n.at - from) * cell, end: (n.at + n.len - from) * cell }));
  const sound = play(list, stopSound);
  return { stop: sound.stop, cell: () => from + sound.now() / cell };
}

function toggleSound(id, begin, label) {
  const again = player?.id === id;
  stopSound();
  if (again) return;
  player = { id, ...begin() };
  $(id).textContent = label;
  let shown;
  const follow = () => {
    if (!player) return;
    const now = player.cell();
    for (const m of marks) {
      const on = m.entry.notes.length > 0 && m.entry.at <= now && now < m.entry.at + m.entry.len;
      m.box?.classList.toggle('is-now', on);
      const line = on && m.box?.ownerSVGElement;
      if (line && line !== shown) { shown = line; keepInView(line); }
    }
    requestAnimationFrame(follow);
  };
  follow();
}

function keepInView(line) {
  const { top, bottom } = line.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight - $('bar').offsetHeight) line.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

/* ---------- 저장 ---------- */
const KINDS = [['pdf', 'PDF (A4, 인쇄용)'], ['png', '그림 (카톡으로 보내기 좋음)'], ['xml', '뮤즈스코어에서 고칠 파일 (MusicXML)'], ['midi', '소리 파일 (MIDI)']];

function askSave() {
  stopSound();
  askOptions({
    name: '악보 저장하기', button: '만들기',
    fields: [{ name: 'kind', type: 'radio', label: '어떤 파일로 만들까요?', options: KINDS, start: 'pdf' }, { name: 'title', type: 'text', label: '곡 이름', start: title, placeholder: '악보 맨 위에 적혀요' }],
  }, async (v) => {
    title = v.title.trim();
    const files = await busy('악보를 만드는 중', () => filesOf(v.kind));
    if (files) showResult(files);
  });
}

async function filesOf(kind) {
  const name = safeName(title || '악보');
  if (kind === 'midi') return [{ name: `${name}.mid`, blob: new Blob([toMidi(score)], { type: 'audio/midi' }), note: '음악 프로그램에서 열려요' }];
  if (kind === 'xml') return [{ name: `${name}.musicxml`, blob: new Blob([toMusicXml(score, title)], { type: 'application/vnd.recordare.musicxml+xml' }), note: '뮤즈스코어 같은 악보 프로그램에서 열려요' }];
  const pages = await pagesOf(score, { title, names: $('names').checked });
  if (kind === 'pdf') return [{ name: `${name}.pdf`, blob: await toPdf(pages, title || '악보'), note: `${pages.length}쪽`, look: await toPng(pages[0]), closed: true }];
  const pictures = await Promise.all(pages.map(toPng));
  return pictures.map((blob, i) => ({ name: `${name}${pages.length > 1 ? `-${i + 1}` : ''}.png`, blob, note: `그림 ${pages.length}장` }));
}

/* ---------- 녹음 ---------- */
let recording = null;
async function openMic() {
  try { recording = await record(); } catch (e) { toast(e.message, false, 9000); return; }
  const began = performance.now();
  $('mic').showModal();
  const tick = () => {
    if (!recording) return;
    const sec = (performance.now() - began) / 1000;
    $('micTime').textContent = clock(sec);
    $('micLevel').style.transform = `scaleX(${recording.level()})`;
    if (sec >= LONGEST) finishMic(); else requestAnimationFrame(tick);
  };
  tick();
}

async function finishMic() {
  const { stop } = recording;
  recording = null;
  $('mic').close();
  take(await stop(), '내 연주');
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');

setupUi({ undo: () => undo() });
$('openMic').hidden = !canRecord();
$('openMic').addEventListener('click', openMic);
$('micDone').addEventListener('click', finishMic);
$('micCancel').addEventListener('click', () => $('mic').close());
$('mic').addEventListener('close', () => { recording?.cancel(); recording = null; });
$('pickFile').addEventListener('click', () => $('file').click());
$('other').addEventListener('click', () => { stopSound(); if (canRecord()) { for (const id of ['work', 'bar']) $(id).hidden = true; $('start').hidden = false; root.scrollIntoView(); } else $('file').click(); });
$('file').addEventListener('change', async (e) => { const [file] = e.target.files; e.target.value = ''; if (file) await take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => { const file = await sample().catch((e) => { toast(e.message); return null; }); take(file, '엘리제를 위하여'); });
$('playMine').addEventListener('click', () => toggleSound('playMine', listenMine, '녹음 멈추기'));
$('playSheet').addEventListener('click', () => toggleSound('playSheet', listenSheet, '소리 멈추기'));
$('names').addEventListener('change', refresh);
$('meter').addEventListener('change', (e) => { stopSound(); rearrange({ meter: e.target.value }); });
$('key').addEventListener('change', (e) => { stopSound(); change(() => { choice = { ...choice, move: Number(e.target.value) }; }); });
$('part').addEventListener('change', (e) => { stopSound(); picked = null; change(() => { choice = { ...choice, part: e.target.value }; }); });
for (const b of root.querySelectorAll('[data-shift]')) b.addEventListener('click', () => { stopSound(); change(() => { choice = { ...choice, shift: choice.shift + Number(b.dataset.shift) }; }); });
for (const b of root.querySelectorAll('[data-speed]')) b.addEventListener('click', () => { stopSound(); rearrange({ meter: found.meter, around: found.tempo * Number(b.dataset.speed) }); });
for (const b of root.querySelectorAll('[data-edit]')) b.addEventListener('click', () => edit(b.dataset.edit));
$('noteClose').addEventListener('click', () => { picked = null; showPicked(); });
$('save').addEventListener('click', askSave);

let lastWidth = 0;
let resizing;
new ResizeObserver(([{ contentRect: { width } }]) => {
  clearTimeout(resizing);
  if (!score || !width || Math.abs(width - lastWidth) < 8) return;
  if (lastWidth) resizing = setTimeout(refresh, 200);
  lastWidth = width;
}).observe($('sheet'));

root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); const [file] = e.dataTransfer.files; if (file) take(file, nameOfFile(file)); });
root.classList.add('is-ready');
