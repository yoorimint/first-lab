// 화면 묶기: 녹음 넣기 → 악보 보기·듣기·고치기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { draw } from './draw.js';
import { build, keyChoices, newNote, rewrite } from './edit.js';
import { played, secondsPerCell, toMidi, toMusicXml } from './files.js';
import { nameOf, spell } from './key.js';
import { listener, sample } from './libs.js';
import { hear } from './listen.js';
import { toNotes } from './notes.js';
import { pagesOf, toPdf, toPng } from './paper.js';
import { arrange } from './score.js';
import { canRecord, record } from './record.js';
import { LONGEST, play, readSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const START = { meter: null, speed: 1, shift: 0, move: 0, part: 'all' }; // meter 가 없으면 스스로 찾음

let notes = []; // 녹음에서 찾은 음 + 사람이 넣은 음
let found = null; // arrange() 의 결과
let title = '';
let choice = { ...START };
let edits = new Map();
let score = null;
let marks = []; // 화면에 그린 음표
let picked = null; // { ids: [고른 자리의 음 번호], id, at: 칸, side: 0 오른손 1 왼손 }
let mine = null; // 내 녹음 소리
let player = null; // 지금 나는 소리 { cell(), stop() }
let past = []; // 되돌릴 앞 상태들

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
  past = [];
  picked = null;
  $('fix').open = false;
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  $('cut').hidden = heard.seconds <= LONGEST;
  $('cut').textContent = `전체 ${Math.floor(heard.seconds / 60)}분 ${Math.floor(heard.seconds % 60)}초 중 앞의 ${LONGEST / 60}분만 악보로 만들었어요. 뒤쪽은 곡마다 따로 녹음한 파일로 넣어 주세요.`;
  await refresh();
  $('work').scrollIntoView({ block: 'start' });
}

function fillChoices() {
  $('key').replaceChildren(...keyChoices(found.key).map(([by, text]) => make('option', { value: by, textContent: text })));
  for (const [id, value] of Object.entries({ ...choice, key: choice.move, meter: found.meter })) if ($(id)) $(id).value = value;
}

/* ---------- 그리기 ---------- */
async function refresh() {
  const next = build(found, choice, edits);
  if (!next) { undo(); toast('마지막 음은 지울 수 없어요'); return; }
  score = next;
  fillChoices();
  const width = Math.min(940, $('sheet').clientWidth - 16);
  marks = await draw(score, $('sheet'), { width, names: $('names').checked, onPick: pick });
  $('info').textContent = `${score.staves[0].bars.length}마디`;
  for (const b of root.querySelectorAll('[data-undo]')) b.hidden = !past.length;
  $('info').hidden = past.length > 0;
  showPicked();
}

/** 되돌릴 수 있게 바꿈 */
function change(what, message) {
  stopSound();
  past.push({ choice, edits, found, notes });
  what();
  refresh();
  if (message) toast(message, true);
}

function undo() {
  if (!past.length) return;
  stopSound();
  ({ choice, edits, found, notes } = past.pop());
  refresh();
}

/** 위쪽 고르는 칸이 바뀜. 박자표와 음표 길이는 처음 찾은 음에서 다시 셈 */
function choose(name, value) {
  picked = null;
  change(() => {
    choice = { ...choice, [name]: value };
    if (name === 'meter') choice.shift = 0;
    if (name === 'meter' || name === 'speed') found = { ...rewrite(notes, choice), key: found.key };
  });
}

/* ---------- 음표 고치기 ---------- */
function pick({ entry, side }) {
  stopSound();
  const ids = entry.notes.map((n) => n.id);
  picked = { ids, id: ids.at(-1), at: entry.at, side };
  showPicked();
}

function showPicked() {
  const own = picked ? score.staves.flatMap((s) => s.bars.flat().flatMap((e) => e.notes)).filter((n) => picked.ids.includes(n.id)) : [];
  if (picked?.ids.length && !own.length) picked = null; // 고른 음을 지웠거나 되돌림
  if (own.length && !own.some((n) => n.id === picked.id)) picked.id = own.at(-1).id;
  for (const m of marks) m.box?.classList.toggle('is-picked', isPicked(m));
  $('noteBar').hidden = !picked;
  $('mainBar').hidden = Boolean(picked);
  if (!picked) return;
  const one = own.find((n) => n.id === picked.id);
  $('noteNames').replaceChildren(...(one ? own.map(nameButton) : ['쉼표']));
  for (const b of root.querySelectorAll('[data-edit]')) b.hidden = !one && b.dataset.edit !== 'add';
  const [hand, add] = ['hand', 'add'].map((kind) => root.querySelector(`[data-edit=${kind}]`));
  hand.textContent = one?.left ? '오른손으로' : '왼손으로';
  if (choice.part !== 'all') hand.hidden = true;
  add.textContent = one ? '음 하나 더' : '여기에 음 넣기';
}
const isPicked = (m) => Boolean(picked) && (picked.ids.length ? m.entry.notes.some((n) => picked.ids.includes(n.id)) : m.side === picked.side && m.entry.at === picked.at);

function nameButton(n) {
  const b = make('button', { type: 'button', textContent: nameOf(spell(n.pitch, score.key)), onclick: () => { picked.id = n.id; showPicked(); } });
  b.setAttribute('aria-pressed', n.id === picked.id);
  return b;
}

function edit(kind) {
  if (kind === 'add') { addNote(); return; }
  const { id } = picked;
  const base = { ...found.events.find((e) => e.id === id), ...edits.get(id) };
  const by = Number(kind);
  const fixed = by ? { pitch: Math.min(108, Math.max(21, base.pitch + by)) } : kind === 'hand' ? { left: !base.left } : { gone: true };
  change(() => { edits = new Map(edits).set(id, { ...edits.get(id), ...fixed }); }, kind === 'drop' ? '음표를 지웠어요' : null);
}

/** 쉼표 자리에는 바로 앞 음과 같은 높이로, 음표 자리에는 고른 음보다 3도 위에 */
function addNote() {
  const row = marks.filter((m) => m.side === picked.side);
  const here = score.staves.flatMap((s) => s.bars.flat().flatMap((e) => e.notes)).find((n) => n.id === picked.id);
  const before = row.filter((m) => m.entry.at < picked.at && m.entry.notes.length).at(-1) ?? row.find((m) => m.entry.notes.length);
  const pitch = (here ? here.pitch + 4 : before?.entry.notes.at(-1).pitch ?? (picked.side ? 48 : 72)) - choice.move;
  const at = picked.at - choice.shift * score.beat;
  const added = newNote(found, { id: Math.max(...notes.map((n) => n.id)) + 1, pitch, at, left: picked.side === 1 });
  change(() => {
    notes = [...notes, added];
    found = { ...found, events: [...found.events, added] };
    edits = new Map(edits).set(added.id, { left: added.left });
    picked = { ...picked, ids: here ? [...picked.ids, added.id] : [added.id], id: added.id };
  }, here ? null : '음을 넣었어요. 위아래 단추로 높이를 맞추세요');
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
const startCell = () => marks.find(isPicked)?.entry.at ?? Math.min(...marks.map((m) => m.entry.at));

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
  try { recording = await record({ name: '내 연주' }); } catch (e) { toast(e.message, false, 9000); return; }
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

setupUi({ undo });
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
for (const [id, name] of [['meter', 'meter'], ['speed', 'speed'], ['shift', 'shift'], ['key', 'move'], ['part', 'part']]) $(id).addEventListener('change', ({ target: { value } }) => choose(name, Number.isNaN(Number(value)) ? value : Number(value)));
for (const b of root.querySelectorAll('[data-undo]')) b.addEventListener('click', undo);
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && score && !e.target.closest('dialog,input[type=text]')) { e.preventDefault(); undo(); } });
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
