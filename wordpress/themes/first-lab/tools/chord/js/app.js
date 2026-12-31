// 화면 묶기: 악보 넣기 → 코드 확인·키 바꾸기 → 저장하거나 연주하며 보기
import { safeName } from '../../pdf/js/output.js';
import { dayOf, shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { drawShape, howTo, SIZE } from './diagram.js';
import { readAt } from './find.js';
import { fixerOn } from './fix.js';
import { MOST, openFiles, readText } from './open.js';
import { COLORS, SIZES } from './paint.js';
import { SAMPLE } from './sample.js';
import { keyLine, keyTail, pagesOf, pdfOf, picturesOf, toBlob } from './save.js';
import { openScore } from './score.js';
import { capoPlans, isHard, PLAYERS } from './shapes.js';
import { readSheet } from './sheet.js';
import { byText, chordsIn, doubtsOf, heardKey, inOrder, isDoubt, isMoved, keyList, keyValue, namesOf, newSong, nowOf, splitByKey, stepTo } from './song.js';
import { openStand, setStand, setupStand } from './stand.js';
import { guessKey, keyName, keyOf, parse } from './theory.js';
import { readWords, writeWords } from './words.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const button = (textContent, onclick, more = {}) => make('button', { type: 'button', textContent, onclick, ...more });
const isTouch = matchMedia('(pointer:coarse)').matches;
const isSmall = () => innerWidth < 700;
const store = shelf('fl-chord', 'songs');
const TAP = 26; // 손가락으로 누른 자리에서 이만큼 안의 코드
const MOST_CAPO = 9;

let song = null;
let score = null; // 지금 곡의 그림들 (score.js)
let picked = null; // 고른 코드
let isAdding = false;
let isWas = false; // 원래 악보를 보는 중
let isBig = false;
let isSample = false;
let player = 'guitar';
let [past, next] = [[], []];

/* ---------- 그리기 ---------- */
function layPages() {
  $('sheets').replaceChildren(...score.pages.map(({ canvas }, p) => {
    canvas.className = 'cd-sheet';
    const page = make('div', { className: 'cd-page' }, canvas);
    page.addEventListener('click', (e) => tapped(e, p));
    return page;
  }));
}
function draw({ isLaid = false } = {}) {
  if (isWas) score.showWas(); else score.repaint();
  if (!isLaid || song.kind === 'words') layPages();
  $('sheets').classList.toggle('is-big', isBig);
  $('sheets').classList.toggle('is-adding', isAdding);
  drawMarks();
  drawKeys();
  drawOne();
  const doubts = doubtsOf(song);
  const n = song.chords.length;
  $('facts').textContent = isAdding ? '빠진 코드가 있는 자리를 눌러 주세요' : isWas ? '원래 악보예요' : factsOf(n, doubts.length);
  $('undo').disabled = !past.length;
  $('redo').disabled = !next.length;
  $('save').classList.toggle('pt-main', n > 0);
  $('add').classList.toggle('mm-key', !n);
  $('nextSong').hidden = !song.set;
  if (song.set) { const at1 = song.set.indexOf(song.id) + 1; $('nextSong').textContent = `${at1 === song.set.length ? '첫 곡으로' : '다음 곡'} (${at1}/${song.set.length})`; }
  $('check').hidden = !doubts.length;
  $('check').textContent = `코드 확인하기 (${doubts.length}개)`;
  $('add').hidden = $('was').hidden = song.kind !== 'sheet';
  $('edit').hidden = song.kind !== 'words';
  $('add').textContent = isAdding ? '넣기 그만' : '빠진 코드 넣기';
  $('add').setAttribute('aria-pressed', isAdding);
  $('was').textContent = isWas ? '바꾼 악보 보기' : '원래 악보 보기';
  $('was').setAttribute('aria-pressed', isWas);
  $('zoom').textContent = isBig ? '작게 보기' : '크게 보기';
}
function factsOf(n, doubts) {
  if (!n) return '코드를 못 찾았어요. 빠진 코드 넣기로 적어 주세요';
  const ask = doubts ? `노란 ${doubts}개는 확인해 주세요` : '';
  const now = isMoved(song) || song.capo ? [keyLine(song), byText(song.by), song.kind === 'sheet' && isMoved(song) ? '음표와 조표는 원래대로' : ''] : [`코드 ${n}개`];
  return [ask, ...now].filter(Boolean).join(' · ');
}
function drawMarks() {
  score.pages.forEach(({ canvas, spots }, p) => {
    const page = $('sheets').children[p];
    for (const old of page.querySelectorAll('i')) old.remove();
    for (const { chord, x, y, w, h } of spots) {
      const isPicked = chord === picked;
      if (!isPicked && (isWas || !isDoubt(song, chord))) continue;
      const mark = make('i', { className: isPicked ? 'is-picked' : '' });
      const m = h * 0.3;
      Object.assign(mark.style, { left: `${((x - m) / canvas.width) * 100}%`, top: `${((y - m) / canvas.height) * 100}%`, width: `${((w + m * 2) / canvas.width) * 100}%`, height: `${((h + m * 2) / canvas.height) * 100}%` });
      page.append(mark);
    }
  });
}
const options = (el, list, value) => { el.replaceChildren(...list.map(([v, text]) => make('option', { value: v, textContent: text }))); el.value = value; };
function drawKeys() {
  options($('from'), [...keyList(false), ...keyList(true)].map(([v, text]) => [`${v}${text.endsWith('m') ? 'm' : ''}`, text]), `${keyValue(song.key, keyName(song.key) !== keyName(keyOf(song.key.tonic, song.key.minor)))}${song.key.minor ? 'm' : ''}`);
  options($('to'), keyList(song.key.minor), keyValue(heardKey(song), song.isOther));
  options($('capo'), [['0', '없음'], ...Array.from({ length: MOST_CAPO }, (_, i) => [String(i + 1), `${i + 1}칸`])], String(song.capo));
}

/* ---------- 고른 코드 ---------- */
const cropAt = (el, chord) => { // 원래 악보에서 그 자리만 크게
  const isSheet = song.kind === 'sheet';
  el.hidden = !isSheet;
  if (!isSheet) return;
  const { canvas, lifts } = score.pages[chord.page];
  const one = lifts.get(chord.id);
  const { tall } = chord;
  const [x, y] = [Math.max(0, Math.round(chord.x - tall * 2)), Math.max(0, Math.round(chord.mid - tall * 1.6))];
  const [w, h] = [Math.round(Math.max(chord.w + tall * 4, tall * 8)), Math.round(tall * 3.4)];
  Object.assign(el, { width: w, height: h });
  const pen = el.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, w, h);
  pen.drawImage(canvas, -x, -y);
  for (const [id, lifted] of lifts) if (id !== chord.id) pen.putImageData(lifted.was, lifted.left - x, lifted.top - y); // 옆 코드도 원래대로
  if (one) pen.putImageData(one.was, one.left - x, one.top - y);
  pen.strokeStyle = '#c8102e';
  pen.lineWidth = Math.max(2, tall * 0.08);
  pen.strokeRect(chord.x - x - tall * 0.35, chord.y - y - tall * 0.35, chord.w + tall * 0.7, chord.h + tall * 0.7);
};
function drawOne() {
  $('one').hidden = !picked;
  $('tools').hidden = Boolean(picked);
  if (!picked) return;
  const now = nowOf(song, picked);
  const isAsk = isDoubt(song, picked);
  $('oneName').replaceChildren(...(isAsk ? ['악보에 ', make('b', { textContent: picked.text }), '라고 적혀 있나요?'] : now === picked.text ? [make('b', { textContent: now })] : [`${picked.text} → `, make('b', { textContent: now })]));
  cropAt($('oneWas'), picked);
  $('oneShape').hidden = isAsk || !parse(now);
  if (!$('oneShape').hidden) { Object.assign($('oneShape'), { width: SIZE.width * 2, height: SIZE.height * 2 }); const pen = $('oneShape').getContext('2d'); pen.scale(2, 2); drawShape(pen, now, player); }
  $('oneOk').hidden = !isAsk;
  $('oneOk').textContent = doubtsOf(song).length > 1 ? '맞아요, 다음' : '맞아요';
  $('oneDrop').hidden = song.kind !== 'sheet';
}
function pick(chord, isNear = false) {
  picked = chord;
  if (chord) { isWas = false; $('toast').hidden = true; }
  draw({ isLaid: true });
  if (chord) reveal(isNear);
}
/** 고른 코드가 보이게 */
function reveal(isNear) {
  const mark = $('sheets').querySelector('.is-picked');
  mark?.scrollIntoView({ block: isNear ? 'nearest' : 'center', inline: 'center' });
}
function tapped(e, p) {
  const { canvas, spots } = score.pages[p];
  const box = canvas.getBoundingClientRect();
  const k = canvas.width / box.width;
  const [x, y] = [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
  if (isAdding) { addAt(p, x, y); return; }
  const far = (s) => Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h));
  const [near] = spots.map((s) => ({ s, d: far(s) })).sort((a, b) => a.d - b.d);
  pick(near && near.d < TAP * k ? near.s.chord : null, true);
}
const nextDoubt = () => pick(inOrder(doubtsOf(song))[0] ?? null);

/* ---------- 바꾸기와 되돌리기 ---------- */
const PAST = 60;
const shot = () => structuredClone({ key: song.key, by: song.by, capo: song.capo, isOther: song.isOther, look: song.look, chords: song.chords, title: song.title, lines: song.lines });
function change(run) {
  past = [...past, shot()].slice(-PAST);
  next = [];
  run();
  settle();
}
function step(from, to) {
  if (!from.length) return;
  to.push(shot());
  Object.assign(song, from.pop());
  settle();
}
function settle() {
  isWas = false;
  isSample = false;
  score.refresh();
  if (picked) picked = song.chords.find((c) => c.id === picked.id) ?? null;
  draw({ isLaid: true });
  keep();
}

async function addAt(p, x, y) {
  const tall = song.chords.find((c) => c.page === p)?.tall ?? song.chords[0]?.tall ?? score.pages[p].canvas.width / 70;
  score.showWas();
  const found = await busy('그 자리의 코드를 읽는 중', () => readAt(score.pages[p].canvas, x, y, tall));
  if (!found) { draw({ isLaid: true }); return; }
  const isBlank = !parse(found.text) && (found.w <= tall * 0.6 + 1 || /[가-힣]/.test(found.raw ?? '')); // 빈 자리나 가사·제목 위
  if (isBlank) Object.assign(found, { x: x - tall * 0.3, y: y - tall / 2, w: tall * 0.6, h: tall, mid: y });
  delete found.raw;
  const chord = { ...found, page: p, id: `n${Date.now()}`, isSeen: true, isBlank };
  isAdding = false;
  draw({ isLaid: true });
  fixer.open({ chord, song, title: '빠진 코드 넣기', isNew: true, show: (el) => showSpot(el, p, chord) }, (text) => { change(() => { song.chords = inOrder([...song.chords, { ...chord, text }]); }); pick(song.chords.find((c) => c.id === chord.id), true); });
}
function showSpot(el, p, chord) {
  const { canvas } = score.pages[p];
  const { tall } = chord;
  Object.assign(el, { width: Math.round(Math.max(chord.w + tall * 4, tall * 8)), height: Math.round(tall * 3.4), hidden: false });
  const pen = el.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, el.width, el.height);
  pen.drawImage(canvas, -(chord.x - tall * 2), -(chord.mid - tall * 1.6));
}
const fixer = fixerOn();
function fixPicked() {
  const chord = picked;
  fixer.open({ chord, song, title: '코드 고치기', isNew: false, show: (el) => cropAt(el, chord) }, (text) => {
    const wasAsk = isDoubt(song, chord);
    change(() => { song.chords = song.chords.map((c) => (c.id === chord.id ? { ...c, text, isSeen: true, isFixed: c.isFixed || c.text !== text } : c)); });
    if (wasAsk && doubtsOf(song).length) nextDoubt();
  });
}
function dropPicked() {
  const wasAsk = isDoubt(song, picked);
  const { id } = picked;
  change(() => { song.chords = song.chords.filter((c) => c.id !== id); });
  toast('코드에서 뺐어요', true);
  if (wasAsk && doubtsOf(song).length) nextDoubt();
}

/* ---------- 키 ---------- */
const setBy = (by) => change(() => stepTo(song, by));
function takeKey() {
  const value = $('to').value;
  change(() => { stepTo(song, parseInt(value, 10) - song.key.tonic); song.isOther = value.endsWith('o'); });
}
const chordsNow = () => song.chords.map((c) => parse(c.text)).filter(Boolean);
const who = (box, list, redo) => $(box).replaceChildren(...list.map((id) => button(PLAYERS[id], () => { player = id; store.put({ player }); redo(); }, { ariaPressed: String(player === id) })));
function showCapos() {
  if (!song.chords.length) { toast('먼저 코드를 넣어 주세요'); return; }
  const strings = player === 'piano' ? 'guitar' : player;
  const plans = capoPlans(chordsNow(), song.key, song.by, strings).slice(0, 4);
  who('caposWho', ['guitar', 'ukulele'], showCapos);
  for (const el of $('caposWho').children) el.setAttribute('aria-pressed', el.textContent === PLAYERS[strings]);
  $('caposHint').textContent = `소리는 ${keyName(heardKey(song))} 키 그대로 두고, 카포를 끼워 잡기 쉬운 모양을 찾았어요. 한 손가락으로 여러 줄을 눌러야 하는 코드를 어려운 코드로 셉니다.${plans[0].capo === song.capo ? ' 지금이 가장 쉬운 모양이에요.' : ''}`;
  $('caposList').replaceChildren(...plans.map((plan, i) => {
    const row = button('', () => { $('capos').close(); change(() => { song.capo = plan.capo; }); toast(plan.capo ? `카포를 ${plan.capo}칸에 끼우고 ${plan.key} 모양으로 잡으세요` : '카포 없이 잡아요'); }, { ariaPressed: String(plan.capo === song.capo) });
    row.append(make('b', { textContent: `${plan.capo ? `카포 ${plan.capo}칸` : '카포 없이'} · ${plan.key} 모양${i === 0 ? ' (가장 쉬움)' : ''}${plan.capo === song.capo ? ' · 지금' : ''}` }), make('span', { textContent: plan.hard.length ? `어려운 코드 ${plan.hard.length}개: ${plan.hard.slice(0, 6).join(', ')}` : '어려운 코드가 없어요' }));
    return row;
  }));
  if (!$('capos').open) $('capos').showModal();
}
function showChart() {
  const names = namesOf(song);
  if (!names.length) { toast('먼저 코드를 넣어 주세요'); return; }
  who('chartWho', Object.keys(PLAYERS), showChart);
  $('chartTitle').textContent = `이 악보의 코드 ${names.length}가지${song.capo ? ` (카포 ${song.capo})` : ''}`;
  $('chartHow').textContent = howTo(player, song.capo);
  $('chartList').replaceChildren(...names.map((name) => {
    const canvas = make('canvas', { width: SIZE.width * 2, height: SIZE.height * 2, className: 'cd-shape' });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${name} ${PLAYERS[player]} 운지${player !== 'piano' && isHard(parse(name), player) ? ', 어려운 코드' : ''}`);
    const pen = canvas.getContext('2d');
    pen.scale(2, 2);
    drawShape(pen, name, player);
    return canvas;
  }));
  if (!$('chart').open) $('chart').showModal();
}
function askLook() {
  askOptions({ name: '코드 글씨', button: '바꾸기', fields: [
    { name: 'size', label: '크기', type: 'radio', start: String(song.look.size), options: SIZES.map(([v, text]) => [String(v), text]) },
    { name: 'color', label: '색', type: 'radio', start: song.look.color, options: Object.entries(COLORS) },
  ] }, ({ size, color }) => change(() => { song.look = { size: Number(size), color }; }));
}

/* ---------- 열고 닫기 ---------- */
async function open() {
  score = await busy('악보를 펴는 중', () => openScore(song, isSmall() ? 'phone' : 'page'));
  if (!score) { song = null; return; }
  [past, next, picked, isAdding, isWas, isBig] = [[], [], null, false, false, false];
  $('start').hidden = $('cut').hidden = true;
  $('desk').hidden = false;
  document.documentElement.classList.add('mm-lock');
  draw();
  $('sheets').scrollTop = 0;
}
const isWriting = (file) => /^text\/plain/.test(file.type) || /\.(?:txt|cho|chordpro|crd|pro)$/i.test(file.name);
async function take(files) {
  if (!files.length) return;
  $('why').hidden = true;
  if (files.every(isWriting)) { openWords(false); $('wordsText').value = (await Promise.all(files.map(readText))).join('\n\n'); return; }
  const got = await busy('악보를 여는 중', async () => {
    const { pictures, titles, isCut } = await openFiles(files);
    const pages = [];
    for (const [i, picture] of pictures.entries()) {
      const where = pictures.length > 1 ? ` (${pictures.length}장 가운데 ${i + 1}장째)` : '';
      const { canvas, chords, signs } = await readSheet(picture, (r) => progress((i + r) / pictures.length, `코드를 찾는 중${where}`));
      pages.push({ blob: await toBlob(canvas, 'image/jpeg', 0.92), chords, signs, title: titles[i] });
    }
    return { pages, isCut };
  });
  if (!got) { $('why').textContent = $('toast').textContent; $('why').hidden = false; return; }
  const rest = await songsOf(got.pages);
  isSample = false;
  await open();
  keep();
  const doubts = doubtsOf(song).length;
  $('cut').textContent = `한 번에 ${MOST}쪽까지 읽어요. 나머지 쪽은 따로 넣어 주세요`;
  $('cut').hidden = !got.isCut;
  if (!song.chords.length) toast('코드를 찾지 못했어요. 코드가 적힌 악보인지 봐 주세요', false, 8000);
  else toast(`코드 ${song.chords.length}개를 찾았어요. ${doubts ? `노란 ${doubts}개만 확인해 주세요` : '이제 키를 골라 보세요'}${rest ? `. 곡이 ${rest + 1}개예요. 이 곡을 맞춘 다음 위의 '다음 곡'을 누르세요` : ''}`, false, 6000);
}
/** 읽은 쪽들 → 지금 열 곡(song). 쪽마다 키가 다르면 다른 곡인지 묻고, 나머지는 내 악보에 넣어 둠. → 넣어 둔 곡 수 */
async function songsOf(pages) {
  const joined = (list, title) => newSong('sheet', { title, pages: list.map(({ blob }) => ({ blob })), chords: list.flatMap(({ chords }, page) => chords.map((c) => ({ ...c, page }))), signs: list.find(({ signs }) => signs !== null)?.signs ?? null });
  song = joined(pages, pages[0].title);
  const groups = splitByKey(pages);
  if (groups.length < 2 || !(await askSplit(groups.length))) return 0;
  const songs = groups.map((group, n) => { const { title } = pages[group[0]]; const isSame = groups.some((other) => other !== group && pages[other[0]].title === title); return joined(group.map((p) => pages[p]), isSame ? `${title || '악보'} ${n + 1}` : title); });
  const set = songs.map(({ id }) => id);
  for (const one of songs) one.set = set;
  for (const one of songs.slice(1).reverse()) if (!(await shelve(one))) return 0; // 남겨 둘 수 없는 브라우저면 한 묶음으로 엶
  [song] = songs;
  return songs.length - 1;
}
const askSplit = (n) => new Promise((ok) => {
  askOptions({ name: '쪽마다 다른 곡인가요?', hint: '조표를 보니 쪽마다 키가 달라요. 다른 곡이면 따로 열어야 키가 바르게 적혀요.', button: '이대로 열기', fields: [
    { name: 'how', label: '이 악보는', type: 'radio', start: 'many', options: [['many', `서로 다른 곡이에요 (${n}곡으로 나누기)`], ['one', '한 곡이에요 (중간에 키가 바뀜)']] },
  ] }, ({ how }) => ok(how === 'many'));
  $('ask').addEventListener('close', () => setTimeout(() => ok(false)), { once: true });
});
/** 한꺼번에 넣은 곡들 가운데 다음 곡 */
async function goNext() {
  await saveNow();
  const { set, id } = song;
  for (let i = 1; i < set.length; i += 1) {
    const one = await store.get(set[(set.indexOf(id) + i) % set.length]);
    if (one) { song = one; await open(); return; }
  }
  toast('다른 곡은 내 악보에서 지워졌어요');
}
async function openSample() {
  const blob = await busy('예시를 여는 중', async () => (await fetch(at(SAMPLE.picture))).blob());
  if (!blob) return;
  song = newSong('sheet', { title: SAMPLE.title, pages: [{ blob }], chords: SAMPLE.chords.map((c) => ({ ...c })) });
  isSample = true;
  await open();
  toast("바꿀 키를 골라 보세요. '+ 반음'을 눌러도 돼요");
}
const at = (path) => new URL(path, import.meta.url).href;

/* ---------- 가사 글 ---------- */
let isEditing = false;
const EXAMPLE = 'G         D/F#\n새벽 이슬이 내려앉은\nEm7         C\n들길을 따라 가면';
function openWords(edit) {
  isEditing = edit;
  $('wordsTitle').textContent = edit ? '글 고치기' : '가사·코드 글';
  $('wordsGo').textContent = edit ? '고치기' : '악보 만들기';
  $('wordsName').value = edit ? song.title : '';
  $('wordsText').value = edit ? writeWords({ lines: song.lines }, (i) => song.chords[i].text) : '';
  $('wordsText').placeholder = EXAMPLE;
  $('words').showModal();
  if (!isTouch) $('wordsText').focus();
}
async function takeWords() {
  const { title, lines } = readWords($('wordsText').value);
  const chords = chordsIn(lines);
  if (!lines.length) { toast('가사와 코드를 적어 주세요'); return; }
  if (!chords.length) { toast('코드가 하나도 없어요. 가사 윗줄에 G, D7 처럼 적어 주세요', false, 7000); return; }
  $('words').close();
  const name = $('wordsName').value.trim() || title;
  if (isEditing) { change(() => Object.assign(song, { lines, chords, title: name })); return; }
  song = newSong('words', { title: name, lines, chords });
  isSample = false;
  await open();
  keep();
  toast(`${keyName(song.key)} 키로 보여요. 바꿀 키를 골라 보세요`);
}

/* ---------- 간직하기 ---------- */
let timer;
let isDirty = false;
const titleOf = (one) => one.title || (one.kind === 'words' ? one.lines.flatMap(({ parts }) => (parts ?? []).map((p) => p.text)).join('').trim().slice(0, 14) : '') || '이름 없는 악보';
function keep() { isDirty = true; clearTimeout(timer); timer = setTimeout(saveNow, 600); }
async function saveNow() {
  clearTimeout(timer);
  if (!song || !isDirty || isSample) return;
  isDirty = false;
  if (!(await shelve({ ...song })) && !saveNow.isTold) { saveNow.isTold = true; toast('이 브라우저에는 남겨 둘 수 없어요. 나가기 전에 저장해 주세요', false, 9000); }
}
async function shelve(one) {
  const list = ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id);
  return store.put({ list: [{ id: one.id, name: titleOf(one), at: Date.now(), info: `${keyLine(one)} · 코드 ${one.chords.length}개` }, ...list], [one.id]: one });
}
async function goHome() {
  await saveNow();
  song = score = picked = null;
  $('sheets').replaceChildren();
  $('desk').hidden = true;
  $('start').hidden = false;
  $('toast').hidden = true;
  document.documentElement.classList.remove('mm-lock');
  await listMine();
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
}
const FEW = 3;
async function listMine(isAll = false) {
  const list = (await store.get('list')) ?? [];
  $('mine').hidden = !list.length;
  $('mineAll').hidden = isAll || list.length <= FEW;
  $('mineAll').textContent = `모두 보기 (${list.length}곡)`;
  $('mineSet').hidden = list.length < 2;
  $('mineList').replaceChildren(...(isAll ? list : list.slice(0, FEW)).map((one) => {
    const go = button('', async () => {
      const kept = await store.get(one.id);
      if (!kept) { toast('이 악보를 찾지 못했어요'); return; }
      [song, isSample] = [kept, false];
      await open();
    });
    go.append(make('b', { textContent: one.name }), make('span', { textContent: `${one.info} · ${dayOf(one.at)}` }));
    const drop = button('지우기', () => askOptions({ name: `'${one.name}'을 지울까요?`, hint: '되돌릴 수 없어요.', button: '지우기' }, async () => { await store.put({ list: ((await store.get('list')) ?? []).filter(({ id }) => id !== one.id), [one.id]: null }); await listMine(); toast('지웠어요'); }), { ariaLabel: `${one.name} 지우기` });
    return make('li', {}, go, drop);
  }));
}

/* ---------- 여러 곡 묶기 ---------- */
let order = [];
async function openPack() {
  order = [];
  const list = (await store.get('list')) ?? [];
  const redraw = () => $('packList').replaceChildren(...list.map((one) => {
    const n = order.indexOf(one.id);
    const row = button('', () => { order = n < 0 ? [...order, one.id] : order.filter((id) => id !== one.id); redraw(); }, { ariaPressed: String(n >= 0) });
    row.append(make('b', { textContent: `${n < 0 ? '' : `${n + 1}. `}${one.name}` }), make('span', { textContent: one.info }));
    return row;
  }));
  redraw();
  $('pack').showModal();
}
async function packed(run) {
  if (!order.length) { toast('묶을 곡을 눌러 주세요'); return; }
  $('pack').close();
  const songs = [];
  for (const id of order) { const one = await store.get(id); if (one) songs.push(one); }
  const pages = await busy('곡을 펴는 중', async () => { const all = []; for (const [i, one] of songs.entries()) { progress(i / songs.length, `${titleOf(one)} (${songs.length}곡 가운데 ${i + 1}곡째)`); all.push(...await pagesOf(one, { no: i + 1 })); } return all; });
  if (pages) await run(pages, songs);
}

/* ---------- 저장 ---------- */
let lastSave = {};
function saveAs(more = {}) {
  const start = { kind: isTouch ? 'png' : 'pdf', hasKey: true, shapes: '', ...lastSave, ...more };
  const kinds = [['pdf', 'PDF (A4 인쇄용)'], ['png', '그림 (카톡으로 보내기)'], ...(song.kind === 'words' ? [['txt', '글 (가사 위에 코드)']] : [])];
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', hint: song.kind === 'sheet' && isMoved(song) ? `코드만 ${song.capo ? '카포에 맞춰 ' : `${keyName(heardKey(song))} 키로 `}바뀌어요. 음표와 조표는 원래 키 그대로예요.` : '', fields: [
    { name: 'title', label: '곡 이름', type: 'text', start: song.title, placeholder: titleOf(song) },
    { name: 'kind', label: '종류', type: 'radio', start: kinds.some(([id]) => id === start.kind) ? start.kind : 'pdf', options: kinds },
    ...(song.set ? [{ name: 'isAll', label: `함께 넣은 ${song.set.length}곡 모두 넣기 (지금 맞춰 둔 키 그대로)`, type: 'check', start: true, when: (v) => v.kind !== 'txt' }] : []),
    { name: 'hasKey', label: '맨 위에 바꾼 키와 카포 적기', type: 'check', start: start.hasKey, when: (v) => v.kind !== 'txt' },
    { name: 'shapes', label: '운지표 붙이기', type: 'select', start: start.shapes, options: [['', '안 붙임'], ...Object.entries(PLAYERS)], when: (v) => v.kind !== 'txt' },
  ] }, async (v) => {
    lastSave = { kind: v.kind, hasKey: v.hasKey, shapes: v.shapes };
    if (v.title.trim() !== song.title) { song.title = v.title.trim(); isSample = false; if (song.kind === 'words') draw(); keep(); }
    const files = await busy('만드는 중', () => filesOf(v));
    if (files) showResult(files, { save: true });
  });
}
/** 함께 넣은 곡들 (지워진 것은 빼고) */
async function songsIn(ids) {
  await saveNow();
  const all = [];
  for (const id of ids) { const one = id === song.id ? song : await store.get(id); if (one) all.push(one); }
  return all;
}
async function filesOf({ kind, hasKey, shapes, isAll }) {
  let name = `${safeName(titleOf(song))}${keyTail(song)}`;
  if (kind === 'txt') { const text = writeWords(song, (i) => nowOf(song, song.chords[i])); return [{ name: `${name}.txt`, blob: new Blob([`\ufeff${text.replaceAll('\n', '\r\n')}`], { type: 'text/plain' }), text }]; }
  const songs = isAll ? await songsIn(song.set) : [song];
  const pictures = [];
  for (const [i, one] of songs.entries()) pictures.push(...await picturesOf(one, { hasKey, player: shapes, no: songs.length > 1 ? i + 1 : 0 }));
  if (songs.length > 1) name = `${safeName(titleOf(songs[0]))}_등_${songs.length}곡`;
  const look = pictures[0];
  if (kind === 'pdf') return [{ name: `${name}.pdf`, blob: await pdfOf(pictures, titleOf(song)), look: await toBlob(look, 'image/jpeg', 0.85), note: songs.length > 1 ? `${songs.length}곡 ${pictures.length}쪽` : `${pictures.length}쪽 · ${keyLine(song)}` }];
  const files = [];
  for (const [i, one] of pictures.entries()) files.push({ name: `${name}${pictures.length > 1 ? `_${i + 1}` : ''}.png`, blob: await toBlob(one) });
  return files;
}

/* ---------- 단추 잇기 ---------- */
setupUi({ undo: () => step(past, next) });
setupStand((stand) => store.put({ stand }));
store.get('stand').then((kept) => { if (kept) setStand(kept); });
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const files = [...$('file').files]; $('file').value = ''; take(files); });
$('write').addEventListener('click', () => openWords(false));
$('sample').addEventListener('click', openSample);
$('mineAll').addEventListener('click', () => listMine(true));
$('mineSet').addEventListener('click', openPack);
$('home').addEventListener('click', goHome);
$('nextSong').addEventListener('click', goNext);
$('undo').addEventListener('click', () => step(past, next));
$('redo').addEventListener('click', () => step(next, past));
$('from').addEventListener('change', () => { const v = $('from').value; change(() => { song.key = keyOf(parseInt(v, 10), v.endsWith('m'), v.includes('o')); stepTo(song, song.by); }); });
$('to').addEventListener('change', takeKey);
$('down').addEventListener('click', () => { setBy(song.by - 1); });
$('up').addEventListener('click', () => { setBy(song.by + 1); });
$('capo').addEventListener('change', () => change(() => { song.capo = Number($('capo').value); }));
$('easy').addEventListener('click', showCapos);
$('caposClose').addEventListener('click', () => $('capos').close());
$('table').addEventListener('click', showChart);
$('chartClose').addEventListener('click', () => { $('chart').close(); drawOne(); });
$('look').addEventListener('click', askLook);
$('add').addEventListener('click', () => { isAdding = !isAdding; isWas = false; draw({ isLaid: true }); });
$('was').addEventListener('click', () => { isWas = !isWas; isAdding = false; draw({ isLaid: true }); });
$('zoom').addEventListener('click', () => { const box = $('sheets'); const spot = box.scrollTop / box.scrollHeight; isBig = !isBig; draw({ isLaid: true }); box.scrollTop = spot * box.scrollHeight; });
$('edit').addEventListener('click', () => openWords(true));
$('check').addEventListener('click', nextDoubt);
$('oneOk').addEventListener('click', () => { const { id } = picked; change(() => { song.chords = song.chords.map((c) => (c.id === id ? { ...c, isSeen: true } : c)); }); if (doubtsOf(song).length) nextDoubt(); else { pick(null); toast(isMoved(song) ? '다 확인했어요. 저장하기를 누르면 돼요' : '다 확인했어요. 이제 키를 골라 보세요'); } });
$('oneFix').addEventListener('click', fixPicked);
$('oneDrop').addEventListener('click', dropPicked);
$('oneClose').addEventListener('click', () => pick(null));
$('wordsClose').addEventListener('click', () => $('words').close());
$('wordsGo').addEventListener('click', takeWords);
$('save').addEventListener('click', () => saveAs());
$('chartSave').addEventListener('click', () => { $('chart').close(); drawOne(); saveAs({ shapes: player, ...(lastSave.kind === 'txt' ? { kind: 'pdf' } : {}) }); });
$('play').addEventListener('click', async () => { const pictures = await busy('악보를 펴는 중', async () => (await openScore(song, isSmall() ? 'phone' : 'page')).pages); if (pictures) { $('desk').hidden = true; openStand(pictures, () => { $('desk').hidden = false; }); } });
$('packClose').addEventListener('click', () => $('pack').close());
$('packGo').addEventListener('click', () => packed(async (pages, songs) => { const pictures = pages.map(({ canvas }) => canvas); const blob = await busy('PDF 를 만드는 중', () => pdfOf(pictures, '콘티')); if (blob) showResult([{ name: `콘티_${songs.length}곡.pdf`, blob, look: await toBlob(pictures[0], 'image/jpeg', 0.85), note: `${songs.length}곡 ${pictures.length}쪽` }], { save: true }); }));
$('packPlay').addEventListener('click', () => packed((pages) => { $('start').hidden = true; openStand(pages, () => { $('start').hidden = false; document.documentElement.classList.remove('mm-lock'); }); }));
document.addEventListener('keydown', (e) => {
  if (!song || document.querySelector('dialog[open]') || !$('stand').hidden) return;
  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase();
    if (key === 's') { e.preventDefault(); saveAs(); } else if (key === 'z') { e.preventDefault(); if (e.shiftKey) step(next, past); else step(past, next); } else if (key === 'y') { e.preventDefault(); step(next, past); }
  } else if (e.key === 'Escape') { if (isAdding) { isAdding = false; draw({ isLaid: true }); } else if (picked) pick(null); }
});
for (const kind of ['dragover', 'drop']) root.addEventListener(kind, (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (kind === 'drop' && !song) take([...e.dataTransfer.files]); });
document.addEventListener('paste', (e) => {
  if (song || document.querySelector('dialog[open]')) return;
  const files = [...(e.clipboardData?.files ?? [])].filter(({ type }) => type.startsWith('image/'));
  if (files.length) { e.preventDefault(); take(files); return; }
  const text = e.clipboardData?.getData('text/plain') ?? '';
  if (chordsIn(readWords(text).lines).length > 1 && !e.target.closest?.('input,textarea')) { openWords(false); $('wordsText').value = text; }
});
addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
store.get('player').then((kept) => { if (PLAYERS[kept]) player = kept; });
listMine();
root.classList.add('is-ready');
