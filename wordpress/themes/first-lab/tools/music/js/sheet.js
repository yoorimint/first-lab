// 악보 화면: 보기·고치기·듣기·저장. 피아노 녹음 악보와 노래 악보 도구가 같이 씀 (음을 찾는 일은 저마다의 app.js)
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { draw } from './draw.js';
import { build, keyChoices, newNote, rewrite, splitNote } from './edit.js';
import { played, secondsPerCell, toMidi, toMusicXml } from './files.js';
import { callOf } from './key.js';
import { pagesOf, toPdf, toPng, trim } from './paper.js';
import { arrange } from './score.js';
import { play } from './sound.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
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
let kept = null; // 마지막으로 저장한 때의 고친 것
let voice = false; // 노래: 한 줄 악보, 가사를 적음
let onPicked = () => {};
let onDrawn = () => {};
let mineLabel = '';

/** 새로 찾은 음으로 악보를 펼침. list: 찾은 음 [{ id, pitch, start, end, power }], file: 들어 볼 소리 */
export async function openSheet({ list, name, file }) {
  notes = list;
  title = name;
  choice = { ...START };
  edits = new Map();
  found = arrange(notes);
  stopSound();
  if (mine) URL.revokeObjectURL(mine.src);
  mine = new Audio(URL.createObjectURL(file));
  past = [];
  kept = null;
  picked = null;
  $('toast').hidden = true; // 앞 악보의 '되돌리기'
  $('fix').open = false;
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  await refresh();
  $('work').scrollIntoView({ block: 'start' });
}

/** 지금 악보 (노래 도구가 가사를 얹을 때) */
export const sheet = () => ({ found, edits, choice, score, title });

/** 조옮김 (반음) */
export const moveKeyTo = (by) => choose('move', by);

/** 음마다 고칠 것 Map(id → { … }) 을 한꺼번에 입힘 */
export function editAll(fixes, message) {
  change(() => { edits = new Map(edits); for (const [id, fix] of fixes) edits.set(id, { ...edits.get(id), ...fix }); }, message);
}

function fillChoices() {
  $('key').replaceChildren(...keyChoices(found.key).map(([by, text]) => make('option', { value: by, textContent: text })));
  for (const [id, value] of Object.entries({ ...choice, key: choice.move, meter: found.meter })) if ($(id)) $(id).value = value;
}

/* ---------- 그리기 ---------- */
const hasWords = () => voice && score.staves[0].bars.some((bar) => bar.some((e) => e.notes.some((n) => n.word)));

/** 적을 계이름: false, 'fixed'(건반 자리), 'movable'(으뜸음이 도) */
const nameStyle = () => $('names').checked && ($('nameStyle')?.value ?? 'fixed');

async function refresh() {
  const next = build(found, choice, edits);
  if (!next) { undo(); toast('마지막 음은 지울 수 없어요'); return; }
  score = next;
  fillChoices();
  const { paddingLeft, paddingRight } = getComputedStyle($('sheet'));
  const width = Math.min(940, $('sheet').clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - 8); // 8: draw() 가 그림에 더하는 여백
  marks = await draw(score, $('sheet'), { width, names: nameStyle(), words: hasWords(), onPick: pick });
  $('info').textContent = `${score.staves[0].bars.length}마디`;
  for (const b of root.querySelectorAll('[data-undo]')) b.hidden = !past.length;
  $('info').classList.toggle('is-extra', past.length > 0); // 휴대폰에서는 되돌리기 단추에 자리를 내줌
  onDrawn(sheet());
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
  onPicked(picked && own.find((n) => n.id === picked.id));
  if (!picked) return;
  const one = own.find((n) => n.id === picked.id);
  $('noteNames').replaceChildren(...(one ? own.map(nameButton) : ['쉼표']));
  for (const b of root.querySelectorAll('[data-edit]')) b.hidden = !one && b.dataset.edit !== 'add';
  const [hand, add] = ['hand', 'add'].map((kind) => root.querySelector(`[data-edit=${kind}]`));
  if (hand) {
    hand.textContent = one?.left ? '오른손으로' : '왼손으로';
    if (choice.part !== 'all') hand.hidden = true;
  }
  if (voice) add.hidden = Boolean(one); // 노래는 한 번에 한 음
  add.textContent = one ? '음 하나 더' : '여기에 음 넣기';
}
const isPicked = (m) => Boolean(picked) && (picked.ids.length ? m.entry.notes.some((n) => picked.ids.includes(n.id)) : m.side === picked.side && m.entry.at === picked.at);

function nameButton(n) {
  const b = make('button', { type: 'button', textContent: callOf(n.pitch, score.key, $('nameStyle')?.value === 'movable'), onclick: () => { picked.id = n.id; showPicked(); } });
  b.setAttribute('aria-pressed', n.id === picked.id);
  return b;
}

function edit(kind) {
  if (kind === 'add') { addNote(); return; }
  if (kind === 'split') { splitPicked(); return; }
  const { id } = picked;
  const base = { ...found.events.find((e) => e.id === id), ...edits.get(id) };
  const by = Number(kind);
  const fixed = by ? { pitch: Math.min(108, Math.max(21, base.pitch + by)) } : kind === 'hand' ? { left: !base.left } : { gone: true };
  change(() => { edits = new Map(edits).set(id, { ...edits.get(id), ...fixed }); }, kind === 'drop' ? '음표를 지웠어요' : null);
}

const nextId = () => Math.max(...notes.map((n) => n.id)) + 1;

/** 고른 음을 둘로. 가사가 두 글자 넘게 몰려 있으면 첫 글자만 남기고 뒤 음으로 */
function splitPicked() {
  const { id } = picked;
  const parts = splitNote(found.events.find((e) => e.id === id), nextId());
  if (!parts) { toast('너무 짧아서 나눌 수 없어요'); return; }
  const { first, second } = parts;
  const fixed = edits.get(id) ?? {};
  const [head = '', ...rest] = fixed.word ?? '';
  change(() => {
    const swap = (list) => list.flatMap((n) => (n.id === id ? [{ ...n, ...first }, { ...n, ...second }] : [n]));
    notes = swap(notes);
    found = { ...found, events: swap(found.events) };
    edits = new Map(edits).set(id, { ...fixed, word: head }).set(second.id, { ...fixed, word: rest.join('') });
  }, '음을 둘로 나눴어요');
}

/** 쉼표 자리에는 바로 앞 음과 같은 높이로, 음표 자리에는 고른 음보다 3도 위에 */
function addNote() {
  const row = marks.filter((m) => m.side === picked.side);
  const here = score.staves.flatMap((s) => s.bars.flat().flatMap((e) => e.notes)).find((n) => n.id === picked.id);
  const before = row.filter((m) => m.entry.at < picked.at && m.entry.notes.length).at(-1) ?? row.find((m) => m.entry.notes.length);
  const pitch = (here ? here.pitch + 4 : before?.entry.notes.at(-1).pitch ?? (picked.side ? 48 : 72)) - choice.move;
  const at = picked.at - choice.shift * score.beat;
  const added = newNote(found, { id: nextId(), pitch, at, left: picked.side === 1 });
  change(() => {
    notes = [...notes, added];
    found = { ...found, events: [...found.events, added] };
    edits = new Map(edits).set(added.id, { left: added.left });
    picked = { ...picked, ids: here ? [...picked.ids, added.id] : [added.id], id: added.id };
  }, here ? null : '음을 넣었어요. 반음 단추로 높이를 맞추세요');
}

/* ---------- 듣기 ---------- */
export function stopSound() {
  if (!player) return;
  player.stop();
  player = null;
  $('playMine').textContent = mineLabel;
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
const KINDS = [['pdf', 'PDF (A4, 인쇄용)'], ['png', '그림 (휴대폰에서 보기, 카톡으로 보내기)'], ['xml', '뮤즈스코어에서 고칠 파일 (MusicXML)'], ['midi', '소리 파일 (MIDI)']];

function askSave() {
  stopSound();
  askOptions({
    name: '악보 저장하기', button: '만들기',
    fields: [{ name: 'kind', type: 'radio', label: '어떤 파일로 만들까요?', options: KINDS, start: 'pdf' }, { name: 'title', type: 'text', label: '곡 이름', start: title, placeholder: '악보 맨 위에 적혀요' }],
  }, async (v) => {
    title = v.title.trim();
    const files = await busy('악보를 만드는 중', () => filesOf(v.kind));
    if (files) { kept = edits; showResult(files); }
  });
}

async function filesOf(kind) {
  const name = safeName(title || '악보');
  if (kind === 'midi') return [{ name: `${name}.mid`, blob: new Blob([toMidi(score)], { type: 'audio/midi' }), note: '음악 프로그램에서 열려요' }];
  if (kind === 'xml') return [{ name: `${name}.musicxml`, blob: new Blob([toMusicXml(score, title, { voice })], { type: 'application/vnd.recordare.musicxml+xml' }), note: '뮤즈스코어 같은 악보 프로그램에서 열려요' }];
  const pages = await pagesOf(score, { title, names: nameStyle(), words: hasWords(), kind: kind === 'png' ? 'phone' : 'print' });
  if (kind === 'pdf') return [{ name: `${name}.pdf`, blob: await toPdf(pages, title || '악보'), note: `${pages.length}쪽`, look: await toPng(pages[0]), closed: true }];
  const pictures = await Promise.all(pages.map((p) => toPng(trim(p))));
  return pictures.map((blob, i) => ({ name: `${name}${pages.length > 1 ? `-${i + 1}` : ''}.png`, blob, note: `그림 ${pages.length}장`, look: pages.length > 1 ? undefined : blob }));
}

/* ---------- 잇기 ---------- */
/** isVoice: 노래 악보. onPick(고른 음 또는 null). onDraw(지금 악보): 새로 그릴 때마다. onOther: '다른 녹음' 을 누름 */
export function setupSheet({ isVoice = false, onPick = () => {}, onDraw = () => {}, onOther }) {
  voice = isVoice;
  onPicked = onPick;
  onDrawn = onDraw;
  mineLabel = $('playMine').textContent;
  setupUi({ undo });
  $('other').addEventListener('click', () => {
    stopSound();
    if (!edits.size || edits === kept) { onOther(); return; }
    askOptions({ name: '저장하지 않은 악보예요', hint: '다른 노래를 넣으면 지금까지 고친 것이 사라져요.', button: '그래도 바꾸기' }, onOther);
  });
  $('playMine').addEventListener('click', () => toggleSound('playMine', listenMine, '녹음 멈추기'));
  $('playSheet').addEventListener('click', () => toggleSound('playSheet', listenSheet, '소리 멈추기'));
  for (const id of ['names', 'nameStyle']) $(id)?.addEventListener('change', refresh);
  for (const [id, name] of [['meter', 'meter'], ['speed', 'speed'], ['shift', 'shift'], ['key', 'move'], ['part', 'part']]) $(id)?.addEventListener('change', ({ target: { value } }) => choose(name, Number.isNaN(Number(value)) ? value : Number(value)));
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
}
