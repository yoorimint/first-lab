// 화면 묶기: 연습 고르기 → 한 줄씩 따라 치기 → 결과와 기록
import { askOptions, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { shelf } from '../../pdf/js/shelf.js';
import { FINGER_NAMES, findKey, judge, KEYS, nextKey, strokesOf } from './hangul.js';
import { MODES, make } from './lesson.js';
import { addTally, daily, exact, lineScore, slipKey, speedOf, streak, weakKeys } from './score.js';
import { LONG, STEPS } from './texts.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const box = shelf('fl-typing', 'kept');
const MINUTE = 60000;
const REST = 4000; // 이보다 오래 손을 놓으면 쉬는 것으로 보고 시간에서 뺌
const FINGER_COLORS = ['#c4281c', '#c77700', '#2b8a3e', '#1746b8', '#6b3fa0', '#2b8a3e', '#c77700', '#c4281c', '#b9bfcc'];
const phone = matchMedia('(pointer:coarse)').matches;

let kept = { records: [], tally: {}, mine: '' };
let run = null; // 지금 하는 연습 { mode, option, title, lines, at, keys, right, wrong, spent, last, slips, missed, limit }
let last = null; // 마지막에 한 것 (한 번 더)

/* ---------- 기록 ---------- */
const save = () => box.put({ all: kept }).catch(() => {}); // 저장을 막아 둔 브라우저에서는 이번 방문에서만
function showPast() {
  const weak = weakKeys(kept.tally);
  $('weakJob').hidden = !weak.length;
  $('weakKeys').textContent = weak.join(' ');
  $('past').hidden = !kept.records.length;
  if (!kept.records.length) return;
  const best = Math.max(...kept.records.map((r) => r.speed));
  const days = streak(kept.records);
  $('pastSay').textContent = `가장 빨랐을 때 ${best}타${days > 1 ? `, ${days}일째 이어서 하는 중` : ''}`;
  const bars = daily(kept.records).slice(-7);
  $('chart').hidden = bars.length < 2;
  $('chart').setAttribute('aria-label', `날마다 가장 빨랐던 타수: ${bars.map((b) => `${b.day.slice(5).replace('-', '월 ')}일 ${b.speed}타`).join(', ')}`);
  $('chart').replaceChildren(...bars.map((b) => { const i = document.createElement('i'); i.textContent = b.speed; i.style.setProperty('--v', Math.max(0.05, b.speed / best)); i.title = b.day; return i; }));
}

/* ---------- 자판 그림 ---------- */
function drawBoard(english) {
  const cap = ({ en, ko, shift, finger }) => { const el = document.createElement('span'); el.dataset.key = en; el.textContent = english ? en : ko; if (!english && ko !== en) el.append(Object.assign(document.createElement('small'), { textContent: en })); else if (/[^a-z]/.test(en)) el.append(Object.assign(document.createElement('small'), { textContent: shift })); el.style.setProperty('--f', FINGER_COLORS[finger]); return el; };
  const wide = (key, text, more = 'is-wide') => { const el = Object.assign(document.createElement('span'), { className: more, textContent: text }); el.dataset.key = key; return el; };
  const rows = KEYS.map((row) => { const div = document.createElement('div'); div.append(...row.map(cap)); return div; });
  rows[0].append(wide('back', '지우기'));
  rows[2].append(wide('enter', '엔터'));
  rows[3].prepend(wide('shift', '시프트'));
  rows[3].firstChild.style.marginLeft = '-109px';
  const space = document.createElement('div');
  space.append(wide(' ', '띄어쓰기', 'is-space'));
  $('board').replaceChildren(...rows, space);
}
function light(name) {
  for (const el of $('board').querySelectorAll('.is-next')) el.classList.remove('is-next');
  const on = (key) => { for (const el of $('board').querySelectorAll('span')) if (el.dataset.key === key) el.classList.add('is-next'); };
  if (name === 'back' || name === 'enter') { on(name); return; }
  const found = findKey(name);
  if (!found) return;
  on(found.key.en);
  if (found.shift) on('shift');
}
function hint(name) {
  if (run.mode !== 'step' || phone) return '';
  if (name === 'back') return '틀렸어요. 지우고 다시 치세요.';
  const found = name === 'enter' ? null : findKey(name);
  if (!found) return name === 'enter' ? '엔터를 누르면 다음 줄로 가요.' : '';
  return found.key.finger > 7 ? '엄지로 띄어쓰기를 누르세요.' : `${name}: ${FINGER_NAMES[found.key.finger]}${found.shift ? ' (반대쪽 새끼손가락으로 시프트)' : ''}`;
}

/* ---------- 치기 ---------- */
function start(mode, option = {}) {
  const lesson = make(mode, option, { weak: weakKeys(kept.tally), mine: kept.mine });
  last = { mode, option };
  run = { mode, option, ...lesson, at: 0, keys: 0, right: 0, wrong: 0, spent: 0, last: 0, slips: new Set(), missed: [], slipped: [], limit: mode === 'minute' ? MINUTE : 0 };
  for (const id of ['start', 'result']) $(id).hidden = true;
  $('work').hidden = false;
  root.classList.add('has-pages');
  drawBoard(lesson.english);
  showLine();
  root.scrollIntoView({ block: 'start' });
  $('typed').focus({ preventScroll: true });
}

function showLine() {
  $('typed').value = '';
  $('before').textContent = run.lines[run.at - 1] ?? '';
  $('after').textContent = run.lines[run.at + 1] ?? '';
  run.slips = new Set();
  paint();
}

function paint() {
  const target = run.lines[run.at];
  const typed = $('typed').value.replace(/\n/g, '');
  const states = judge(target, typed);
  const tail = states[[...typed].length - 1];
  if (phone && tail?.state === 'bad') tail.state = 'half'; // 아직 만드는 중인 글자
  const now = Math.min([...typed].length - (states.some((s) => s.state === 'half') ? 1 : 0), states.length - 1);
  $('line').replaceChildren(...states.map(({ char, state }, i) => {
    const el = document.createElement('span');
    el.textContent = state === 'bad' && char === ' ' ? '␣' : char;
    if (state === 'ok' || state === 'bad') el.className = `is-${state}`;
    if (i === now) el.classList.add('is-now');
    return el;
  }));
  const key = nextKey(target, typed);
  light(key);
  $('say').textContent = hint(key) || (key === 'enter' ? (phone ? '다 쳤어요. 자판의 다음(엔터)을 누르세요.' : '다 쳤어요. 엔터를 누르세요.') : run.at === 0 && !typed ? '치기 시작하면 시간을 재요. 틀리면 지우고 고쳐도 돼요.' : '');
  meter(typed);
}

const elapsed = () => run.spent + (run.last ? Math.min(REST, performance.now() - run.last) : 0);
function meter(typed = $('typed').value) {
  const target = run.lines[run.at];
  const done = judge(target, typed).reduce((n, s) => n + (s.state === 'ok' ? strokesOf(s.char).length : 0), 0);
  $('speed').textContent = speedOf(run.keys + done, elapsed());
  $('exact').textContent = `${Math.round(run.right + run.wrong + run.slips.size ? exact(run.right + Math.max(0, [...typed].length - run.slips.size), run.wrong + run.slips.size) : 100)}%`;
  $('left').textContent = run.limit ? `${Math.max(0, Math.ceil((run.limit - elapsed()) / 1000))}초` : `${run.at + 1} / ${run.lines.length}`;
}

/** 친 사이의 시간만 더함 */
function beat() {
  const now = performance.now();
  if (run.last) run.spent += Math.min(REST, now - run.last);
  run.last = now;
}

function typing(e) {
  if (!run) return;
  beat();
  const target = run.lines[run.at];
  const typed = $('typed').value;
  const plain = typed.replace(/\n/g, '');
  const length = [...target].length;
  const got = [...plain];
  judge(target, plain).forEach((s, i) => {
    if (s.state !== 'bad' || run.slips.has(i) || (phone && i === got.length - 1)) return; // 천지인 자판은 'ㅣ→ㅏ'처럼 다른 글자를 거쳐 감
    run.slips.add(i);
    run.slipped.push(slipKey(s.char, got[i]));
  });
  if (run.limit && elapsed() >= run.limit) { finishLine(plain, true); return; }
  // 엔터를 쳤거나, 줄 끝까지 다 친 뒤 한 글자를 더 치면 (띄어쓰기) 다음 줄로
  if ((typed.includes('\n') && got.length) || (got.length > length && got.at(-1) === ' ')) { finishLine(got.slice(0, length).join('')); return; }
  if (typed.includes('\n')) $('typed').value = plain;
  paint();
}

/** 시간이 끝났을 때 줄에서 셀 만큼만. 치다 만 마지막 글자는 틀린 것으로 세지 않음 */
function cutShort(whole, typed) {
  const states = judge(whole, typed);
  let length = Math.min([...typed].length, states.length);
  if (length && states[length - 1].state !== 'ok') length -= 1;
  return [...whole].slice(0, length).join('');
}
function finishLine(typed, stop = false) {
  const whole = run.lines[run.at];
  const target = stop ? cutShort(whole, typed) : whole;
  const got = lineScore(target, stop ? [...typed].slice(0, [...target].length).join('') : typed, new Set([...run.slips].filter((i) => i < [...target].length)));
  run.keys += got.keys;
  run.right += got.right;
  run.wrong += got.wrong;
  kept.tally = addTally(kept.tally, target, run.slipped);
  run.missed.push(...run.slipped);
  run.slipped = [];
  run.slips = new Set();
  run.at += 1;
  if (stop || run.at >= run.lines.length) { finish(); return; }
  showLine();
}

function finish() {
  const done = run;
  run = null;
  $('typed').blur();
  const speed = speedOf(done.keys, done.spent);
  const right = exact(done.right, done.wrong);
  const before = kept.records.filter((r) => r.mode === done.mode);
  const best = Math.max(0, ...before.map((r) => r.speed));
  const good = done.right + done.wrong >= 10;
  if (good) kept.records = [...kept.records, { at: Date.now(), mode: done.mode, speed, exact: right }].slice(-1000);
  save();
  $('work').hidden = true;
  $('result').hidden = false;
  $('gotSpeed').textContent = speed;
  $('gotSay').textContent = !good ? '너무 짧게 쳐서 기록에는 남기지 않았어요.' : best && speed > best ? `전에 가장 빨랐던 ${best}타보다 ${speed - best}타 빨라졌어요.` : best ? `이 연습에서 가장 빨랐던 기록은 ${best}타예요.` : '첫 기록이에요. 내일 다시 쳐서 견줘 보세요.';
  const count = done.missed.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
  const worst = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k === ' ' ? '띄어쓰기' : k} ${n}번`).join(', ');
  const secs = Math.round(done.spent / 1000);
  const rows = [['정확도', `${right}%`], ['걸린 시간', secs >= 60 ? `${Math.floor(secs / 60)}분 ${secs % 60}초` : `${secs}초`], ['친 글자', `${done.right + done.wrong}자`], ...(worst ? [['틀린 글쇠', worst]] : [])];
  $('gotMore').replaceChildren(...rows.map(([k, v]) => { const div = document.createElement('div'); div.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })); return div; }));
  $('weakGo').hidden = !weakKeys(kept.tally).length || done.mode === 'weak';
  $('again').focus({ preventScroll: true });
  root.scrollIntoView({ block: 'start' });
}

function home() {
  run = null;
  $('work').hidden = $('result').hidden = true;
  $('start').hidden = false;
  root.classList.remove('has-pages');
  showPast();
}

/* ---------- 고르기 ---------- */
function choose(mode) {
  if (mode === 'long') { askOptions({ name: '긴 글 고르기', button: '시작', fields: [{ type: 'radio', name: 'no', label: '', start: '0', options: LONG.map((t, i) => [String(i), `${t.title} (${t.by})`]) }] }, (v) => start('long', { no: Number(v.no) })); return; }
  if (mode === 'step') { askOptions({ name: '자리 익히기', button: '시작', hint: '처음이면 위에서부터 차례로 하세요.', fields: [{ type: 'radio', name: 'no', label: '', start: '0', options: STEPS.map((s, i) => [String(i), `${i + 1}. ${s.name}`]) }] }, (v) => start('step', { no: Number(v.no) })); return; }
  if (mode === 'mine') { openMine(); return; }
  start(mode);
}
function openMine() {
  const text = { type: 'area', name: 'text', label: '연습할 글', start: () => kept.mine, need: '연습할 글을 적어 주세요' };
  askOptions({ name: '내 글로 연습', button: '시작', hint: '붙여 넣은 글을 읽기 좋은 길이로 잘라 한 줄씩 보여 드려요.', fields: [text] }, (v) => { kept.mine = v.text; save(); start('mine'); });
}

/* ---------- 이벤트 ---------- */
setupUi({});
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => choose(b.dataset.mode));
$('typed').addEventListener('input', typing);
$('typed').addEventListener('paste', (e) => { e.preventDefault(); toast('붙여 넣지 말고 직접 쳐 보세요'); });
$('sheet').addEventListener('click', () => $('typed').focus({ preventScroll: true }));
$('quit').addEventListener('click', () => { if (run.right + run.wrong + [...$('typed').value].length >= 10) finishLine($('typed').value.replace(/\n/g, ''), true); else home(); });
$('again').addEventListener('click', () => start(last.mode, last.option));
$('weakGo').addEventListener('click', () => start('weak'));
$('home').addEventListener('click', home);
$('share').addEventListener('click', async () => {
  const text = `타자 연습 ${MODES[last.mode]}: ${$('gotSpeed').textContent}타/분, ${$('gotMore').querySelector('dd').textContent} ${location.origin}${location.pathname}`;
  try { await navigator.clipboard.writeText(text); toast('결과를 복사했어요. 카톡에 붙여 넣으세요'); } catch { showResult([{ name: '타자 결과.txt', text, blob: new Blob([text], { type: 'text/plain' }) }]); }
});
$('forget').addEventListener('click', () => askOptions({ name: '기록을 모두 지울까요?', button: '지우기', hint: '타수 기록과 자주 틀리는 글쇠가 지워지고, 되돌릴 수 없어요.' }, async () => { kept = { ...kept, records: [], tally: {} }; await save(); showPast(); toast('기록을 지웠어요'); }));
setInterval(() => { if (!run || !run.last) return; meter(); if (run.limit && elapsed() >= run.limit) { beat(); finishLine($('typed').value.replace(/\n/g, ''), true); } }, 250);

box.get('all').then((was) => { if (was) kept = { ...kept, ...was }; }).catch(() => {}).finally(() => { showPast(); root.classList.add('is-ready'); });
