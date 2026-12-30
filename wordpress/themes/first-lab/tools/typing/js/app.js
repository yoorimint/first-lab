// 화면 묶기: 연습 고르기 → 한 줄씩 따라 치기 → 결과와 기록
import { askOptions, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { shelf } from '../../pdf/js/shelf.js';
import { align, FINGER_NAMES, findKey, KEYS, nextKey, strokesOf } from './hangul.js';
import { MODES, make } from './lesson.js';
import { addTally, bests, daily, exact, lineScore, middle, speedOf, streak, weakKeys } from './score.js';
import { LONG, STEPS } from './texts.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const box = shelf('fl-typing', 'kept');
const MINUTE = 60000;
const REST = 4000; // 이보다 오래 손을 놓으면 쉬는 것으로 보고 시간에서 뺌
const FINGER_COLORS = ['#c4281c', '#c77700', '#2b8a3e', '#1746b8', '#6b3fa0', '#2b8a3e', '#c77700', '#c4281c', '#b9bfcc'];
const phone = matchMedia('(pointer:coarse)').matches;

const LINE = phone ? 26 : 34; // 한 줄에 넣을 글자 수
const HOLD = 1500; // 치던 띄어쓰기·엔터가 막 뜬 결과를 지우지 않게 막는 시간

let kept = { records: [], tally: {}, mine: '', steps: 0 }; // steps: 자리 익히기를 몇 단계까지 했는지
let run = null; // 지금 하는 연습 { mode, option, title, lines, at, keys, right, wrong, spent, last, slips, missed, limit }
let last = null; // 마지막에 한 것 (한 번 더)
let finished = 0; // 결과가 뜬 때

/* ---------- 기록 ---------- */
const save = () => box.put({ all: kept }).catch(() => {}); // 저장을 막아 둔 브라우저에서는 이번 방문에서만
const timeOf = (at) => new Date(at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function showPast() {
  const weak = weakKeys(kept.tally);
  $('weakJob').hidden = !weak.length;
  $('weakKeys').textContent = weak.join(' ');
  $('mineNote').textContent = kept.mine.trim() ? `지난 글: ${[...kept.mine.trim().replace(/\s+/g, ' ')].slice(0, 16).join('')}…` : '외울 글·업무 문구 붙여 넣기';
  $('stepNote').textContent = kept.steps && kept.steps < STEPS.length ? `${kept.steps + 1}단계 할 차례` : '자판을 안 보고 치려면';
  $('past').hidden = !kept.records.length;
  if (!kept.records.length) return;
  const top = bests(kept.records);
  const days = streak(kept.records);
  $('pastSay').textContent = `가장 빨랐을 때: ${top.slice(0, 4).map(([mode, speed]) => `${MODES[mode]} ${speed}타`).join(', ')}${days > 1 ? `. ${days}일째 이어서 하는 중` : ''}`;
  $('log').replaceChildren(...kept.records.slice(-10).reverse().map((r) => Object.assign(document.createElement('li'), { textContent: `${timeOf(r.at)}  ${r.name ?? MODES[r.mode]} ${r.speed}타, 정확도 ${r.exact}%` })));
  const [[mode, best]] = top; // 막대는 마지막에 한 연습만 (연습마다 빠르기가 달라 섞으면 견줄 수 없음)
  const bars = daily(kept.records.filter((r) => r.mode === mode)).slice(-7);
  $('chart').hidden = bars.length < 2;
  $('chart').setAttribute('aria-label', `${MODES[mode]}, 날마다 가장 빨랐던 타수: ${bars.map((b) => `${b.day.slice(5).replace('-', '월 ')}일 ${b.speed}타`).join(', ')}`);
  $('chart').replaceChildren(...bars.map((b) => { const i = document.createElement('i'); i.textContent = b.speed; i.style.setProperty('--v', Math.max(0.05, b.speed / best)); i.title = b.day; return i; }));
}

/* ---------- 자판 그림 ---------- */
function drawBoard(english) {
  const cap = ({ en, ko, shift, finger }) => { const el = document.createElement('span'); el.dataset.key = en; el.textContent = english ? en : ko; if (!english && ko !== en) el.append(Object.assign(document.createElement('small'), { textContent: en })); else if (/[^a-z]/.test(en)) el.append(Object.assign(document.createElement('small'), { textContent: shift })); el.classList.toggle('is-bump', en === 'f' || en === 'j'); el.style.setProperty('--f', FINGER_COLORS[finger]); return el; };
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
const nameOf = (mode, { no } = {}) => (mode === 'step' ? `자리 익히기 ${no + 1}단계` : mode === 'long' ? LONG[no].title : mode === 'weak' ? `${weakKeys(kept.tally).join(' ')} 연습` : MODES[mode]);
function start(mode, option = {}) {
  const lesson = make(mode, option, { weak: weakKeys(kept.tally), mine: kept.mine, most: LINE });
  last = { mode, option };
  run = { mode, option, ...lesson, at: 0, keys: 0, right: 0, wrong: 0, spent: 0, last: 0, slips: new Set(), wrongNow: new Map(), length: 0, missed: [], slipped: [], name: nameOf(mode, option), limit: mode === 'minute' ? MINUTE : 0 };
  for (const id of ['start', 'result']) $(id).hidden = true;
  $('work').hidden = false;
  root.classList.add('has-pages');
  $('hands').hidden = mode !== 'step';
  $('what').textContent = nameOf(mode, option);
  $('before').textContent = phone ? nameOf(mode, option) : ''; // 휴대폰은 위쪽이 좁아 첫 줄 자리에
  drawBoard(lesson.english);
  showLine();
  root.scrollIntoView({ block: 'start' });
  $('typed').focus({ preventScroll: true });
}

/** 다음에 칠 줄 둘. 휴대폰에서 긴 줄은 두 줄로 접히므로 하나만 */
function coming() {
  const next = run.lines.slice(run.at + 1, run.at + 3);
  return phone && next.some((l) => [...l].length > 18) ? next.slice(0, 1) : next;
}
function showLine() {
  $('typed').value = '';
  $('after').textContent = coming().join('\n');
  Object.assign(run, { slips: new Set(), wrongNow: new Map(), length: 0 });
  paint();
}

function paint() {
  const target = run.lines[run.at];
  const typed = $('typed').value.replace(/\n/g, '');
  const { states, end } = align(target, typed);
  const tail = states[end - 1];
  if (phone && tail?.state === 'bad') tail.state = 'half'; // 아직 만드는 중인 글자
  const now = Math.min(end - (states.some((s) => s.state === 'half') ? 1 : 0), states.length - 1);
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

const rest = () => (run.limit ? Infinity : REST); // 1분 타수는 쉬어도 시계대로
const elapsed = () => run.spent + (run.last ? Math.min(rest(), performance.now() - run.last) : 0);
function meter(typed = $('typed').value) {
  const target = run.lines[run.at];
  const { states, end } = align(target, typed);
  const done = states.reduce((n, s) => n + (s.state === 'ok' ? strokesOf(s.char).length : 0), 0);
  const slips = new Set([...run.slips, ...run.wrongNow.keys()]).size;
  const speed = speedOf(run.keys + done, elapsed());
  $('speed').textContent = speed;
  if (run.english) $('what').textContent = `${run.name} ${Math.round(speed / 5)} WPM`;
  $('exact').textContent = `${Math.floor(end || run.right + run.wrong + slips ? exact(run.right + Math.max(0, end - slips), run.wrong + slips) : 100)}%`;
  $('left').textContent = run.limit ? `${Math.max(0, Math.ceil((run.limit - elapsed()) / 1000))}초` : `${run.at + 1}/${run.lines.length}`;
}

/** 친 사이의 시간만 더함 */
function beat() {
  const now = performance.now();
  if (run.last) run.spent += Math.min(rest(), now - run.last);
  run.last = now;
}

/** 틀린 자리 세기. 지워서 고친 것은 slips 에 남기고, 뒤를 더 치니 맞춰진 것(한 글자를 더 친 곳의 다음 글자)은 세지 않음 */
function noteSlips(target, line) {
  const { states, end } = align(target, line);
  const length = strokesOf(line).length;
  const wrong = new Map(states.flatMap((s, i) => (s.state === 'bad' && !(phone && i === end - 1) ? [[i, s.key]] : []))); // 천지인 자판은 'ㅣ→ㅏ'처럼 다른 글자를 거쳐 감
  if (length < run.length) for (const [i, key] of run.wrongNow) if (!wrong.has(i) && !run.slips.has(i)) { run.slips.add(i); if (key) run.slipped.push(key); }
  Object.assign(run, { wrongNow: wrong, length });
}

function typing(e) {
  if (!run) return;
  beat();
  const target = run.lines[run.at];
  const typed = $('typed').value;
  const plain = typed.replace(/\n/g, '');
  // 줄을 다 치고 한 번 더 친 띄어쓰기는 '다음 줄로'
  const full = plain.endsWith(' ') && align(target, plain.slice(0, -1)).end === [...target].length;
  const line = full ? plain.slice(0, -1) : plain;
  noteSlips(target, line);
  if (run.limit && elapsed() >= run.limit) { finishLine(line, true); return; }
  if (full || (line && typed.includes('\n'))) { finishLine(line); return; }
  if (typed.includes('\n')) $('typed').value = plain;
  paint();
}

/** 시간이 끝났을 때 줄에서 셀 만큼만. 치다 만 마지막 글자는 틀린 것으로 세지 않음 */
function cutShort(whole, typed) {
  const { states, end } = align(whole, typed);
  const undone = end > 0 && states[end - 1].state !== 'ok' ? 1 : 0;
  return [[...whole].slice(0, end - undone).join(''), undone ? [...typed].slice(0, -1).join('') : typed];
}
/** 막 친 줄에서 틀린 글자를 빨갛게 남겨 둠 */
function showBefore(text, wrongAt) {
  $('before').replaceChildren(...[...text].map((c, i) => (wrongAt.has(i) ? Object.assign(document.createElement('span'), { className: 'is-bad', textContent: c === ' ' ? '␣' : c }) : c)));
}
function finishLine(all, stop = false) {
  const [target, typed] = stop ? cutShort(run.lines[run.at], all) : [run.lines[run.at], all];
  const got = lineScore(target, typed, new Set([...run.slips].filter((i) => i < [...target].length)));
  showBefore(target, got.wrongAt);
  if (got.wrong > got.right) run.slipped = []; // 통째로 다른 줄을 친 것은 글쇠 버릇이 아님
  else run.slipped.push(...got.missed);
  run.keys += got.keys;
  run.right += got.right;
  run.wrong += got.wrong;
  kept.tally = addTally(kept.tally, target, run.slipped);
  run.missed.push(...run.slipped);
  run.slipped = [];
  if (!stop) run.at += 1; // 그만둔 줄은 다 친 줄로 세지 않음
  if (stop || run.at >= run.lines.length) { finish(); return; }
  showLine();
}

/** 1분 타수: 여러 번 재면 가운데 값 */
function middleSay() {
  const three = kept.records.filter((r) => r.mode === 'minute').slice(-3).map((r) => r.speed);
  return three.length < 3 ? ` ${3 - three.length}번 더 재면 가운데 값을 알려 드려요.` : ` 최근 세 번(${three.join(', ')})의 가운데 값은 ${middle(three)}타예요.`;
}

function finish() {
  const done = run;
  run = null;
  $('typed').blur();
  const speed = speedOf(done.keys, done.spent);
  const right = exact(done.right, done.wrong);
  const before = kept.records.filter((r) => (done.mode === 'step' ? r.name === done.name : r.mode === done.mode)); // 자리 익히기는 단계마다 글쇠가 달라 따로 견줌
  const whole = !!done.limit || done.at >= done.lines.length; // 끝까지 쳤는지
  const best = Math.max(0, ...before.map((r) => r.speed));
  const good = done.right + done.wrong >= 10;
  if (good) kept.records = [...kept.records, { at: Date.now(), mode: done.mode, name: done.name, speed, exact: right }].slice(-1000);
  if (done.mode === 'step' && good && whole) kept.steps = Math.max(kept.steps, done.option.no + 1);
  save();
  $('work').hidden = true;
  $('result').hidden = false;
  $('gotSpeed').textContent = speed;
  $('gotName').textContent = whole ? done.name : `${done.name} (${done.lines.length}줄 가운데 ${done.at}줄)`;
  $('gotSay').textContent = !good ? '너무 짧게 쳐서 기록에는 남기지 않았어요.' : `${best && speed > best ? `전에 가장 빨랐던 ${best}타보다 ${speed - best}타 빨라졌어요.` : best ? `${done.mode === 'step' ? done.name : MODES[done.mode]}에서 가장 빨랐던 기록은 ${best}타예요.` : `${done.mode === 'step' ? done.name : MODES[done.mode]} 첫 기록이에요.`}${done.limit ? middleSay() : ''}`;
  const count = done.missed.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
  const worst = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k === ' ' ? '띄어쓰기' : `‘${k}’`} ${n}번`).join(', ');
  const secs = Math.round(done.spent / 1000);
  const rows = [['정확도', `${right}%`], ['걸린 시간', secs >= 60 ? `${Math.floor(secs / 60)}분 ${secs % 60}초` : `${secs}초`], ['친 글자', `${done.right + done.wrong}자`], ...(done.english ? [['영어 낱말로', `1분에 ${Math.round(speed / 5)}낱말 (WPM)`]] : []), ...(worst ? [['틀린 글쇠', worst]] : [])];
  $('gotMore').replaceChildren(...rows.map(([k, v]) => { const div = document.createElement('div'); div.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v })); return div; }));
  $('weakGo').hidden = !weakKeys(kept.tally).length || done.mode === 'weak';
  const next = done.mode === 'step' && good && whole && STEPS[done.option.no + 1] ? done.option.no + 1 : 0;
  $('nextStep').hidden = !next;
  $('nextStep').textContent = next ? `다음 단계: ${STEPS[next].name}` : '';
  $('again').classList.toggle('pt-main', !next);
  finished = performance.now();
  $('result').focus({ preventScroll: true });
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
  if (mode === 'step') { askOptions({ name: '자리 익히기', button: '시작', hint: '처음이면 위에서부터 차례로 하세요.', fields: [{ type: 'radio', name: 'no', label: '', start: String(Math.min(kept.steps, STEPS.length - 1)), options: STEPS.map((s, i) => [String(i), `${i + 1}. ${s.name}${i < kept.steps ? ' (해 봤어요)' : ''}`]) }] }, (v) => start('step', { no: Number(v.no) })); return; }
  if (mode === 'mine') { openMine(); return; }
  start(mode);
}
function openMine() {
  const text = { type: 'area', name: 'text', label: '연습할 글', start: () => kept.mine, need: '연습할 글을 적어 주세요' };
  askOptions({ name: '내 글로 연습', button: '시작', hint: '문장마다 한 줄씩 보여 드려요. 적은 글은 다음에 와도 남아 있어요.', fields: [text] }, (v) => { kept.mine = v.text; save(); start('mine'); });
}

/* ---------- 이벤트 ---------- */
setupUi({});
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => choose(b.dataset.mode));
$('typed').addEventListener('input', typing);
$('typed').addEventListener('paste', (e) => { e.preventDefault(); toast('붙여 넣지 말고 직접 쳐 보세요'); });
$('sheet').addEventListener('click', () => $('typed').focus({ preventScroll: true }));
$('quit').addEventListener('click', () => { if (run.right + run.wrong + [...$('typed').value].length >= 10) finishLine($('typed').value.replace(/\n/g, ''), true); else home(); });
$('again').addEventListener('click', () => start(last.mode, last.option));
$('nextStep').addEventListener('click', () => start('step', { no: last.option.no + 1 }));
addEventListener('keydown', (e) => { if (!$('result').hidden && performance.now() - finished < HOLD && (e.key === ' ' || e.key === 'Enter')) e.preventDefault(); }, true);
$('weakGo').addEventListener('click', () => start('weak'));
$('home').addEventListener('click', home);
const canSend = phone && !!navigator.share;
$('share').textContent = canSend ? '친구에게 보내기' : '결과 복사';
$('share').addEventListener('click', async () => {
  const text = `타자 연습 ${$('gotName').textContent}: ${$('gotSpeed').textContent}타/분, 정확도 ${$('gotMore').querySelector('dd').textContent} ${location.origin}${location.pathname}`;
  if (canSend) { navigator.share({ text }).catch(() => {}); return; }
  if (await copied(text)) toast('결과를 복사했어요. 카톡에 붙여 넣으세요'); else showResult([{ name: '타자 결과.txt', text, blob: new Blob([text], { type: 'text/plain' }) }]);
});
/** 복사. 새 방식이 막힌 브라우저에서는 옛 방식으로 */
async function copied(text) {
  if (await navigator.clipboard?.writeText(text).then(() => true, () => false)) return true;
  const area = Object.assign(document.createElement('textarea'), { value: text });
  root.append(area);
  area.select();
  const done = document.execCommand('copy');
  area.remove();
  return done;
}
$('forget').addEventListener('click', () => askOptions({ name: '기록을 모두 지울까요?', button: '지우기', hint: '타수 기록과 자주 틀리는 글쇠가 지워지고, 되돌릴 수 없어요.' }, async () => { kept = { ...kept, records: [], tally: {}, steps: 0 }; await save(); showPast(); toast('기록을 지웠어요'); }));
setInterval(() => { if (!run || !run.last) return; meter(); if (performance.now() - run.last > rest()) $('say').textContent = '쉬는 동안은 시간이 멈춰 있어요.'; if (run.limit && elapsed() >= run.limit) { beat(); finishLine($('typed').value.replace(/\n/g, ''), true); } }, 250);

box.get('all').then((was) => { if (was) kept = { ...kept, ...was }; }).catch(() => {}).finally(() => { showPast(); root.classList.add('is-ready'); });
