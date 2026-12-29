// 화면 묶기: 노래 넣기 → 목소리 가르기 → 듣고 맞추기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { clock, length, remaining } from '../../video/js/plan.js';
import { LONGEST, openDesk, readSong, sides } from './desk.js';
import { sample, splitter, stretcher } from './libs.js';
import { drawWave, loudness } from './look.js';
import { toMp3, toWav } from './save.js';
import { RATE, takeVoice } from './split.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const NAMES = { mr: 'MR', guide: '가이드 MR', voice: '목소리', song: '노래' };
const KEYS = 7; // 위아래로 옮길 수 있는 반음

let desk = null;
let bars = [];
let title = '';
let cut = ''; // 길어서 나눠 했으면 그 안내. 화면·저장 창·완료 창에 계속 보임
let rest = null; // 남은 부분을 할 일
let key = 0;

/* ---------- 가르기 ---------- */
const roughly = (seconds) => length(Math.floor(seconds)); // 재생 시계와 같은 숫자가 나오게 버림
const partOf = (whole, from, to) => `전체 ${roughly(whole)} 중 ${clock(from).slice(0, -2)}~${clock(to).slice(0, -2)} 부분`;

/** from: 긴 노래의 몇 초부터 */
async function take(file, name, from = 0) {
  if (!file) return;
  desk?.pause();
  let stopped = false;
  let halt;
  const halted = new Promise((ok) => { halt = ok; });
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // 화면이 꺼지면 멈추므로
  const made = await busy('노래를 읽는 중', async () => {
    const read = await readSong(file, from);
    const team = await splitter((r) => progress(r, r < 1 ? `준비하는 중 ${Math.round(r * 100)}%\n(처음 한 번만 조금 걸려요)` : '거의 준비됐어요'));
    try {
      const began = performance.now();
      const { left, right } = sides(read.song);
      const part = read.whole > LONGEST ? `${partOf(read.whole, from, from + read.song.duration)}을 하고 있어요\n` : '';
      const done = !stopped && await Promise.race([halted, takeVoice(left, right, team.workers, {
        into: sides(read.voice), stopped: () => stopped,
        progress: (r) => progress(r, `${name}\n${part}목소리를 빼는 중 ${Math.round(r * 100)}%\n${remaining(r, (performance.now() - began) / 1000)}`),
      })]);
      return done && !stopped && read; // 거의 끝날 때 눌러도 그만둠
    } finally { team.close(); }
  }, { stop: () => { stopped = true; halt(); $('busyText').textContent = '그만두는 중'; } });
  awake?.release();
  $('why').hidden = Boolean(made) || stopped || Boolean(desk);
  if (!made) {
    if (!stopped && !desk) { $('why').textContent = $('toast').textContent; $('toast').hidden = true; } // 잠깐 뜨고 사라지지 않게 단추 위에 남김
    showPlaying();
    if (stopped) toast(desk ? `그만뒀어요. 앞 노래(${title})로 돌아왔어요` : '그만뒀어요');
    return;
  }
  desk?.close();
  desk = openDesk(made.song, made.voice);
  stretcher().catch(() => {}); // 듣다가 키를 처음 바꿀 때 소리가 끊기지 않게 미리 받아 둠
  bars = loudness(sides(made.song), sides(made.voice));
  title = name;
  key = 0;
  $('speed').value = '1';
  root.querySelector('[name=kind][value=mr]').checked = true;
  $('songName').textContent = name;
  const to = from + desk.seconds;
  const left = made.whole - to;
  cut = made.whole > LONGEST ? `${partOf(made.whole, from, to)}이에요.${left > 1 ? ` 남은 ${roughly(left)}는 따로 해야 해요.` : ''}` : '';
  rest = left > 1 ? () => take(file, `${name.replace(/ \(\d+\)$/, '')} (${to / LONGEST + 1})`, to) : null;
  $('cut').hidden = !cut;
  $('cutText').textContent = cut;
  $('rest').hidden = !rest;
  $('seek').max = desk.seconds;
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  refresh();
  $('work').scrollIntoView({ block: 'start' });
}

/* ---------- 듣고 맞추기 ---------- */
const kind = () => root.querySelector('[name=kind]:checked').value;
const sound = () => ({ mr: { voice: 0, music: 1 }, guide: { voice: Number($('guide').value) / 100, music: 1 }, voice: { voice: 1, music: 0 }, song: { voice: 1, music: 1 } }[kind()]);
const setting = () => ({ ...sound(), key, speed: Number($('speed').value) });
const keyText = (n) => (n ? `${Math.abs(n)}개 ${n > 0 ? '올림' : '낮춤'}` : '그대로');

function refresh() {
  $('guideRow').hidden = kind() !== 'guide';
  $('guideSize').textContent = `${$('guide').value}%`;
  $('key').textContent = keyText(key);
  $('keyDown').disabled = key <= -KEYS;
  $('keyUp').disabled = key >= KEYS;
  $('save').textContent = `${NAMES[kind()]} 저장하기`;
  const { voice, music } = sound();
  drawWave($('wave'), bars, { voice, music });
  $('voiceName').textContent = `목소리${voice ? (voice < 1 ? ' (작게)' : '') : ' (뺐음)'}`;
  $('musicName').textContent = `반주${music ? '' : ' (뺐음)'}`;
  showPlaying();
}

function showPlaying() {
  if (!desk) return;
  $('play').textContent = desk.isPlaying() ? '멈추기' : `${NAMES[kind()]} 듣기`;
  $('seek').value = desk.now();
  const [now, all] = [desk.now(), desk.seconds].map((s) => clock(s / Number($('speed').value)).replace(/\.\d$/, '')); // 느리게 하면 그만큼 길어진 시간
  $('seek').setAttribute('aria-valuetext', now);
  $('clock').textContent = `${now} / ${all}`;
}

async function play() {
  try { await desk.play(setting(), showPlaying); } catch (e) { console.warn(e); toast('소리를 틀지 못했어요. 다시 눌러 주세요'); }
  showPlaying();
  const follow = () => { if (!desk.isPlaying()) return; showPlaying(); requestAnimationFrame(follow); };
  follow();
}
/** 듣는 중에 키·빠르기를 바꾸면 그 자리에서 이어서 */
const again = () => { refresh(); if (desk.isPlaying()) play(); };

/* ---------- 저장 ---------- */
function askSave() {
  desk.pause();
  showPlaying();
  const now = { ...setting(), kind: kind() };
  const changed = [key && `키 ${keyText(key)}`, now.speed !== 1 && `빠르기 ${Math.round(now.speed * 100)}%`].filter(Boolean).join(', ');
  askOptions({
    name: `${NAMES[now.kind]} 저장하기`, button: '만들기', hint: [cut, changed && `바꾼 것: ${changed}.`, '혼자 연습할 때 쓰세요. 영상에 넣어 올리려면 음반사와 작곡가의 허락이 필요해요.'].filter(Boolean).join(' '),
    fields: [
      { name: 'what', type: 'radio', label: '무엇을 저장할까요?', options: [['now', `지금 고른 소리 (${NAMES[now.kind]})`], ['both', 'MR과 목소리를 따로 (파일 2개)']], start: 'now' },
      { name: 'type', type: 'radio', label: '파일 종류', options: [['mp3', 'MP3 (작고 어디서나 열림)'], ['wav', 'WAV (편집용, 큼)']], start: 'mp3' },
    ],
  }, async ({ what, type }) => {
    const jobs = what === 'both' ? [['MR', { ...now, voice: 0, music: 1 }], ['목소리', { ...now, voice: 1, music: 0 }]] : [[NAMES[now.kind], now]];
    const files = await busy('소리를 만드는 중', async () => {
      const out = [];
      for (const [label, as] of jobs) out.push(await toFile(label, as, type, changed));
      return out;
    });
    if (files) showResult(files);
  });
}

async function toFile(label, as, type, changed) {
  progress(0, `${label}: 소리를 만드는 중`);
  const audio = await desk.render(as);
  const name = safeName(`${title} ${label}${key ? ` ${key > 0 ? '+' : ''}${key}키` : ''}${as.speed === 1 ? '' : ` 빠르기${Math.round(as.speed * 100)}`}`);
  const blob = type === 'wav' ? toWav([0, 1].map((c) => audio.getChannelData(c)), RATE) : await toMp3(audio, `${title} (${label})`, (r) => progress(r, `${label}: MP3로 바꾸는 중 ${Math.round(r * 100)}%`));
  return { name: `${name}.${type}`, blob, note: [[`길이 ${length(audio.duration)}`, changed].filter(Boolean).join(', '), cut].filter(Boolean).join('. ') };
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');

setupUi({});
$('pickFile').addEventListener('click', () => $('file').click());
$('other').addEventListener('click', () => { desk.pause(); showPlaying(); $('file').click(); });
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; if (file) take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => { const file = await sample().catch((e) => { toast(e.message); return null; }); take(file, 'Slow Motion Dream'); });
$('rest').addEventListener('click', () => rest());
$('play').addEventListener('click', () => { if (desk.isPlaying()) { desk.pause(); showPlaying(); } else play(); });
$('seek').addEventListener('input', (e) => { const on = desk.isPlaying(); desk.pause(); desk.seek(Number(e.target.value)); if (on) play(); else showPlaying(); });
$('kinds').addEventListener('change', () => { desk.level(sound()); refresh(); });
$('guide').addEventListener('input', () => { desk.level(sound()); refresh(); });
$('keyDown').addEventListener('click', () => { key -= 1; again(); });
$('keyUp').addEventListener('click', () => { key += 1; again(); });
$('speed').addEventListener('change', again);
$('save').addEventListener('click', askSave);

root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('is-over'); });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('is-over'); const [file] = e.dataTransfer.files; if (file) take(file, nameOfFile(file)); });
root.classList.add('is-ready');
