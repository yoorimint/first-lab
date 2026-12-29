// 화면 묶기: 노래 넣기 → 목소리 가르기 → 듣고 맞추기 → 저장
import { safeName } from '../../pdf/js/output.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { clock, length, remaining } from '../../video/js/plan.js';
import { LONGEST, openDesk, readSong, sides } from './desk.js';
import { sample, splitter } from './libs.js';
import { drawWave, loudness } from './look.js';
import { toMp3, toWav } from './save.js';
import { RATE, takeVoice } from './split.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const NAMES = { mr: 'MR', guide: 'MR', voice: '목소리', song: '노래' };
const KEYS = 7; // 위아래로 옮길 수 있는 반음

let desk = null;
let bars = [];
let title = '';
let key = 0;

/* ---------- 가르기 ---------- */
async function take(file, name) {
  if (!file) return;
  desk?.pause();
  let stopped = false;
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // 화면이 꺼지면 멈추므로
  const made = await busy('노래를 읽는 중', async () => {
    const read = await readSong(file);
    progress(0, '부품을 받는 중 (처음 한 번만)');
    const team = await splitter((r) => progress(r));
    try {
      const began = performance.now();
      const { left, right } = sides(read.song);
      const done = !stopped && await takeVoice(left, right, team.run, {
        into: sides(read.voice), stopped: () => stopped,
        progress: (r) => progress(r, `목소리를 가르는 중 ${Math.round(r * 100)}%\n${remaining(r, (performance.now() - began) / 1000)}`),
      });
      return done && read;
    } finally { team.close(); }
  }, { stop: () => { stopped = true; $('busyText').textContent = '그만두는 중'; } });
  awake?.release();
  if (!made) { showPlaying(); return; }
  desk?.close();
  desk = openDesk(made.song, made.voice);
  bars = loudness(sides(made.song), sides(made.voice));
  title = name;
  key = 0;
  $('speed').value = '1';
  root.querySelector('[name=kind][value=mr]').checked = true;
  $('songName').textContent = name;
  $('seek').max = desk.seconds;
  $('start').hidden = true;
  for (const id of ['work', 'bar']) $(id).hidden = false;
  refresh();
  $('work').scrollIntoView({ block: 'start' });
  if (made.whole > LONGEST + 1) toast(`길어서 앞의 ${LONGEST / 60}분만 했어요`, false, 7000);
}

/* ---------- 듣고 맞추기 ---------- */
const kind = () => root.querySelector('[name=kind]:checked').value;
const sound = () => ({ mr: { voice: 0, music: 1 }, guide: { voice: Number($('guide').value) / 100, music: 1 }, voice: { voice: 1, music: 0 }, song: { voice: 1, music: 1 } }[kind()]);
const setting = () => ({ ...sound(), key, speed: Number($('speed').value) });
const keyText = (n) => (n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}` : '그대로');

function refresh() {
  $('guideRow').hidden = kind() !== 'guide';
  $('key').textContent = keyText(key);
  $('keyDown').disabled = key <= -KEYS;
  $('keyUp').disabled = key >= KEYS;
  $('save').textContent = `${NAMES[kind()]} 저장하기`;
  drawWave($('wave'), bars, sound());
  showPlaying();
}

function showPlaying() {
  if (!desk) return;
  $('play').textContent = desk.isPlaying() ? '멈추기' : `${NAMES[kind()]} 듣기`;
  $('seek').value = desk.now();
  $('seek').setAttribute('aria-valuetext', length(desk.now()));
  $('clock').textContent = `${clock(desk.now()).replace(/\.\d$/, '')} / ${clock(desk.seconds).replace(/\.\d$/, '')}`;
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
    name: `${NAMES[now.kind]} 저장하기`, button: '만들기', hint: changed && `${changed}(으)로 저장해요`,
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
  const name = safeName(`${title} ${label}${key ? ` ${keyText(key)}키` : ''}`);
  const blob = type === 'wav' ? toWav([0, 1].map((c) => audio.getChannelData(c)), RATE) : await toMp3(audio, `${title} (${label})`, (r) => progress(r, `${label}: MP3로 바꾸는 중 ${Math.round(r * 100)}%`));
  return { name: `${name}.${type}`, blob, note: [length(audio.duration), changed].filter(Boolean).join(', ') };
}

/* ---------- 잇기 ---------- */
const nameOfFile = (file) => file.name.replace(/\.\w{1,5}$/, '');

setupUi({});
$('pickFile').addEventListener('click', () => $('file').click());
$('other').addEventListener('click', () => { desk.pause(); showPlaying(); $('file').click(); });
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; if (file) take(file, nameOfFile(file)); });
$('trySample').addEventListener('click', async () => { const file = await sample().catch((e) => { toast(e.message); return null; }); take(file, 'Slow Motion Dream'); });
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
