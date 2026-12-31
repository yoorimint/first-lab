// 노래 → 음 찾기 → 악보 화면(music 의 sheet.js) → 가사 얹기
import { askOptions, busy, progress, toast } from '../../pdf/js/ui.js';
import { listener } from '../../music/js/libs.js';
import { hear, RATE } from '../../music/js/listen.js';
import { setupMic } from '../../music/js/mic.js';
import { canRecord } from '../../music/js/record.js';
import { editAll, moveKeyTo, openSheet, setupSheet, sheet } from '../../music/js/sheet.js';
import { sample } from './libs.js';
import { hearWords, isReady } from './lyrics.js';
import { toTune } from './tune.js';
import { readVoice } from './voice.js';
import { linesOf, place, shifted, toSyllables, withTimes } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const LONGEST = 600; // 초
const LOW = 57; // 가운데 음이 이보다 낮으면 한 옥타브 올려 적음 (보통 악보가 그럼)
const TALK = 16000; // 가사를 듣는 소리 (초당 점)

let voice = null; // readVoice() 의 결과
let times = null; // 노래에서 들은 글자 [{ text, at }]. 한 번만 들음
let lyric = ''; // 지금 얹은 가사 글

const minutes = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec / 10)) * 10}초` : `${Math.round(sec / 60)}분`);

/** 그만두기 단추가 있는 오래 걸리는 일 */
function long(label, run) {
  let stopped = false;
  return busy(label, () => run(() => stopped), { stop: () => { stopped = true; $('busyText').textContent = '그만두는 중'; } });
}

/** 반주를 빼는 데 오래 걸릴 때 → 앞부분만(true)·전체(false)·그만둠(null) */
function askLength(seconds, first) {
  return new Promise((ok) => {
    askOptions({
      name: '반주가 있는 노래예요', hint: '목소리만 골라낸 뒤 악보로 옮겨요', button: '시작하기',
      fields: [{ name: 'part', type: 'radio', label: '얼마나 할까요?', options: [['first', `처음 ${first / 60}분만 (빨리 보기)`], ['all', `전체 (약 ${minutes(seconds)})`]], start: 'first' }],
    }, (v) => ok(v.part === 'first'));
    $('ask').addEventListener('close', () => setTimeout(() => ok(null)), { once: true }); // 취소하면 null (먼저 답했으면 그대로)
  });
}

async function take(file, name, { alone = false } = {}) {
  if (!file) return;
  const heard = await long('노래를 읽는 중', async (stopped) => {
    const read = await readVoice(file, { alone, say: progress, ask: askLength, stopped });
    if (!read) return null;
    progress(0, '음을 찾는 중\n(처음 한 번은 4MB를 받아요)');
    const run = await listener();
    const chances = await hear(await read.as(RATE), run, { progress: (r) => progress(r, `음을 찾는 중 ${Math.round(r * 100)}%`), stopped });
    if (!chances) return null;
    const list = toTune(chances).map((n, id) => ({ ...n, id }));
    if (list.length < 4) throw new Error('노랫소리를 찾지 못했어요. 휴대폰을 입 가까이 두고 다시 불러 보세요');
    return { read, list };
  });
  if (!heard) return;
  const middle = heard.list.map((n) => n.pitch).sort((a, b) => a - b)[heard.list.length >> 1];
  const low = middle < LOW;
  [voice, times, lyric] = [heard.read, null, ''];
  const { seconds, whole, mixed } = voice;
  $('cut').hidden = whole - seconds < 1;
  $('cut').textContent = `전체 ${minutes(whole)} 중 앞의 ${minutes(seconds)}만 악보로 만들었어요.`;
  $('how').textContent = [mixed && '반주를 빼고 목소리만 적었어요.', low && '목소리가 낮아 한 옥타브 올려 적었어요.'].filter(Boolean).join(' ');
  $('how').hidden = !$('how').textContent;
  await openSheet({ list: low ? heard.list.map((n) => ({ ...n, pitch: n.pitch + 12 })) : heard.list, name, file });
}

/* ---------- 가사 ---------- */
/** 악보에 남아 있는 음을 부른 차례로 */
function sung() {
  const { found, edits } = sheet();
  return found.events.filter((e) => !edits.get(e.id)?.gone).sort((a, b) => a.at - b.at);
}

const EXAMPLE = '아리랑 아리랑 아라리요\n아리랑 고개로 넘어간다';

async function askWords() {
  const ready = times || await isReady();
  askOptions({
    name: '가사 넣기', button: '악보에 넣기',
    hint: ready ? '' : '두 방법 모두 노래를 들으며 글자 자리를 맞춰요. 노래를 알아듣는 부품(107MB)을 처음 한 번 받으니 와이파이에서 하세요.',
    fields: [
      { name: 'way', type: 'radio', label: '가사를 어떻게 넣을까요?', options: [['paste', '가사 붙여 넣기 (더 정확해요)'], ['hear', '노래를 듣고 저절로 받아 적기']], start: lyric ? 'paste' : 'hear' },
      { name: 'text', type: 'area', label: '가사', start: lyric, example: EXAMPLE, when: (v) => v.way === 'paste', need: '가사를 적어 주세요' },
    ],
  }, ({ way, text }) => putWords(way === 'paste' ? text.trim() : ''));
}

/** 받아 적은 가사는 틀린 글자가 많아, 줄글로 한 번에 고치게 바로 보여 줌 */
function askFix() {
  askOptions({
    name: '이렇게 들었어요', button: '악보에 넣기', hint: '틀린 글자를 고쳐 주세요. 노래는 말보다 알아듣기 어려워요.',
    fields: [{ name: 'text', type: 'area', label: '받아 적은 가사', start: lyric, example: EXAMPLE, need: '가사를 적어 주세요' }],
  }, ({ text }) => { if (text.trim() !== lyric) putWords(text.trim()); });
}

async function putWords(text) {
  const notes = sung();
  if (!times) {
    const heard = await long('가사를 들을 준비를 하는 중', async (stopped) => hearWords(await voice.as(TALK), notes, { say: progress, stopped }));
    if (!heard && !text) return;
    times = heard;
  }
  if (!text && !times?.length) { toast('가사를 알아듣지 못했어요. 가사를 붙여 넣어 주세요'); return; }
  const syllables = text ? withTimes(toSyllables(text), times) : linesOf(times);
  if (!syllables.length) { toast('가사로 쓸 글자가 없어요'); return; }
  lyric = text || syllables.map((s) => s.text + (s.ends ? '\n' : s.gap ? ' ' : '')).join('').trim();
  const put = place(syllables, notes);
  editAll(new Map(notes.map((n, i) => [n.id, { word: put[i] }])), '가사를 넣었어요');
  if (!text) askFix();
}

/** 고른 음의 가사를 한 칸 밀거나(1) 당김(-1) */
function slide(by) {
  const { edits } = sheet();
  const notes = sung();
  const from = notes.findIndex((n) => n.id === chosen);
  if (from < 0) return;
  const old = notes.map((n) => edits.get(n.id)?.word ?? '');
  const words = shifted(old, notes, from, by);
  if (words.every((w, i) => w === old[i])) { toast(by > 0 ? '옆에 빈 음표가 없어요. 글자를 직접 고쳐 주세요' : '더 당길 자리가 없어요'); return; }
  editAll(new Map(notes.map((n, i) => [n.id, { word: words[i] }])));
}

let chosen = null;
function showChosen(note) {
  chosen = note ? note.id : null;
  $('word').value = note?.word ?? '';
  for (const id of ['wordRow', 'push', 'pull']) $(id).hidden = !note;
}

/* ---------- 쉬운 조 ---------- */
const [DO, TOP] = [60, 84]; // 리코더·오카리나는 가운데 도보다 낮은 음이 없음
/** 올림표·내림표가 없는 조까지 가장 가까운 거리 (반음). 낮은 음이 있으면 한 옥타브 위로 */
function easy({ key: { tonic, minor }, events }) {
  const near = (((minor ? 9 : 0) - tonic + 18) % 12) - 6;
  const pitches = events.map((e) => e.pitch + near);
  return Math.min(...pitches) < DO && Math.max(...pitches) + 12 <= TOP ? near + 12 : near;
}
function showEasy({ found, choice }) {
  const by = easy(found);
  $('easyRow').hidden = by === 0;
  $('easy').checked = choice.move === by;
  $('easyText').textContent = by === 12 ? '한 옥타브 올려 적기' : '쉬운 조로 (♯♭ 적게)';
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');

setupSheet({
  isVoice: true, onPick: showChosen, onDraw: showEasy,
  onOther: () => { if (canRecord()) { for (const id of ['work', 'bar']) $(id).hidden = true; $('start').hidden = false; root.scrollIntoView(); } else $('file').click(); },
});
setupMic({ name: '내 노래', longest: LONGEST, onDone: (file) => take(file, '내 노래', { alone: true }) });
$('pickFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => { const [file] = e.target.files; e.target.value = ''; if (file) await take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => { const file = await sample().catch((e) => { toast(e.message); return null; }); take(file, '아리랑', { alone: true }); });
$('lyrics').addEventListener('click', askWords);
$('word').addEventListener('change', (e) => { if (chosen !== null) editAll(new Map([[chosen, { word: e.target.value.trim() }]])); });
$('push').addEventListener('click', () => slide(1));
$('pull').addEventListener('click', () => slide(-1));
$('easy').addEventListener('change', (e) => moveKeyTo(e.target.checked ? easy(sheet().found) : 0));
root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); const [file] = e.dataTransfer.files; if (file) take(file, nameOfFile(file)); });
root.classList.add('is-ready');
