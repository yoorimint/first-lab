// 화면 묶기: 묶음 고르기 → 오늘 몫 외우기 → 결과. 읽기는 read.js, 날짜 계산은 plan.js, 종이는 sheet.js
import { firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { safeName } from '../../pdf/js/output.js';
import { shelf } from '../../pdf/js/shelf.js';
import { askOptions, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { choicesOf, countsOf, dayNo, nextTime, rate, shuffle, stateOf, streakOf, todayList, waitSay } from './plan.js';
import { fromLink, isRight, keepRecords, readCards, toLink, writeCards } from './read.js';
import { READY } from './ready.js';
import { sheets } from './sheet.js';
import { canSpeak, hush, speak } from './voice.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const box = shelf('fl-recall', 'kept');
const SCREENS = ['start', 'deck', 'study', 'result'];
const LINK_MOST = 6000; // 이보다 긴 주소는 메신저에서 잘릴 수 있음
const AHEAD = 4; // 몰랐던 카드는 이만큼 뒤에 다시

let kept = { decks: [], log: {} }; // log: { 날 번호: 그날 본 카드 수 }
let deck = null; // 지금 연 묶음 { id, name, cards, daily, side, voice, way, begun: { day, count } }
let run = null; // 지금 외우는 것 { queue, total, done, misses, first, practice, shown, grade }
let undo = null; // 지운 것 되돌리기

/* ---------- 넣어 두기 ---------- */
let blocked = false;
async function save() {
  if (await box.put({ all: kept }) || blocked) return;
  blocked = true;
  toast('이 브라우저가 저장을 막아 두어, 창을 닫으면 외운 기록이 사라져요', false, 9000);
}
const freshDeck = (name, cards, more = {}) => ({ id: `d${Date.now()}${Math.floor(Math.random() * 1000)}`, name, cards, daily: 20, side: 'front', voice: 'tap', way: 'flip', ...more });
const cardsOf = (list) => list.map((c) => ({ front: String(c.front), back: String(c.back), ...(c.at && [c.at.d, c.at.s, c.at.h, c.at.l, c.at.n].every(Number.isFinite) ? { at: c.at } : {}) }));

/* ---------- 화면 바꾸기 ---------- */
function show(id) {
  hush();
  for (const name of SCREENS) $(name).hidden = name !== id;
  root.classList.toggle('is-studying', id === 'study');
  if (root.getBoundingClientRect().top < 0 || id === 'study') root.scrollIntoView({ block: 'start' });
}
function home() {
  const today = dayNo();
  deck = null;
  const list = kept.decks.map((d) => ({ d, counts: countsOf(d, today) }));
  $('mine').hidden = $('saveAll').hidden = !list.length;
  const left = list.reduce((n, { counts }) => n + counts.today, 0);
  const days = streakOf(kept.log, today);
  $('mineSay').textContent = `${left ? `오늘 외울 카드 ${left}장` : '오늘 몫은 다 했어요'}${days > 1 ? `, ${days}일째 이어서` : ''}`;
  const first = list.find(({ counts }) => counts.today);
  $('mineList').replaceChildren(...list.map((item) => {
    const { d, counts } = item;
    const open = make('button', { type: 'button', className: item === first ? 'pt-main' : '', textContent: counts.today ? '외우기' : '열기', onclick: () => openDeck(d) });
    open.setAttribute('aria-label', `${d.name} ${open.textContent}`);
    return make('li', {}, make('div', {}, make('b', { textContent: d.name }), make('span', { textContent: `${counts.today ? `오늘 ${counts.today}장` : '오늘은 끝'}, 외운 것 ${counts.known} / ${counts.all}` })), open);
  }));
  show('start');
}

function openDeck(d) {
  deck = d;
  drawDeck();
  show('deck');
}
const wordOf = { new: '새 카드', learning: '외우는 중', known: '외움' };
function drawDeck() {
  const counts = countsOf(deck);
  $('deckName').textContent = deck.name;
  $('deckSay').textContent = counts.today
    ? `오늘은 ${[counts.due && `다시 볼 카드 ${counts.due}장`, counts.fresh && `새 카드 ${counts.fresh}장`].filter(Boolean).join('과 ')}이에요.`
    : `오늘 몫은 다 했어요. ${nextSay()}`;
  const width = (n) => `${(n / counts.all) * 100}%`;
  $('deckBar').replaceChildren(...['known', 'learning'].map((k) => { const i = make('i', { className: `is-${k}` }); i.style.width = width(counts[k]); return i; }));
  const text = `외움 ${counts.known}, 외우는 중 ${counts.learning}, 새 카드 ${counts.new}`;
  $('deckBar').setAttribute('aria-label', text);
  $('deckCount').textContent = `${text}. 3주 뒤에 물어도 될 만큼 익힌 카드를 '외움'으로 세요.`;
  $('go').textContent = counts.today ? `${counts.today}장 외우기` : '연습으로 한 번 더';
  const waiting = counts.new - counts.fresh;
  $('more').hidden = Boolean(counts.today) || !waiting;
  $('more').textContent = `새 카드 ${Math.min(waiting, 10)}장 더 외우기`;
  for (const input of document.querySelectorAll('[name=way]')) input.checked = input.value === deck.way;
  for (const key of ['side', 'daily', 'voice']) $(key).value = String(deck[key]);
  $('cardsTitle').textContent = `카드 ${counts.all}장 모두 보기`;
  drawCards();
}
/** 접어 둔 목록은 펼칠 때만 그림 (수천 장이어도 화면이 안 느려지게) */
function drawCards() {
  const list = $('cards');
  list.replaceChildren(...(list.closest('details').open ? deck.cards.map((c) => make('li', {}, make('b', { textContent: c.front }), make('span', { textContent: c.back }), make('small', { textContent: wordOf[stateOf(c)] }))) : []));
}
function nextSay() {
  const next = nextTime(deck);
  if (!next) return '';
  return `다음은 ${next.days === 1 ? '내일' : `${next.days}일 뒤`} ${next.count}장이에요.`;
}

/* ---------- 카드 넣기·고치기 ---------- */
let editing = null; // 고치는 묶음. 새로 만들면 null
let taken = []; // 읽은 카드
function openWrite(of = null, text = null, name = '') {
  editing = of;
  $('writeTitle').textContent = of ? '카드 고치기' : '외울 것 넣기';
  $('text').value = text ?? (of ? writeCards(of.cards) : '');
  $('writeName').value = of?.name ?? name;
  $('writeGo').textContent = of ? '고친 대로 두기' : '카드 만들기';
  readText();
  $('write').showModal();
  $('text').setSelectionRange(0, 0);
  $('text').scrollTop = 0;
}
function readText() {
  const { cards, lost } = readCards($('text').value);
  taken = cards;
  const say = $('writeSay');
  say.classList.toggle('is-bad', !cards.length && Boolean($('text').value.trim()));
  if (!$('text').value.trim()) { say.textContent = ''; return; }
  const [one] = cards;
  say.textContent = one ? `카드 ${cards.length}장. 첫 장은 앞 '${one.front}', 뒤 '${one.back}'` : "앞면과 뒷면을 나누지 못했어요. 사이에 = 를 넣어 주세요. 예: apple = 사과";
  if (one && lost.length) say.append(make('em', { textContent: `짝이 없는 줄 ${lost.length}개는 빠져요: ${lost.slice(0, 3).join(', ')}${lost.length > 3 ? ' …' : ''}` }));
}
function finishWrite() {
  if (!taken.length) { readText(); toast(editing ? '카드가 한 장도 없어요. 묶음을 없애려면 [더 정하기]에서 지울 수 있어요' : '앞면 = 뒷면 모양으로 적어 주세요'); $('text').focus(); return; }
  const name = $('writeName').value.trim() || `내 카드 ${new Date().getMonth() + 1}월 ${new Date().getDate()}일`;
  $('write').close();
  if (editing) {
    const before = { cards: editing.cards, name: editing.name };
    const target = editing;
    Object.assign(target, { cards: keepRecords(before.cards, taken), name });
    undo = () => { Object.assign(target, before); save(); if (deck === target) drawDeck(); };
    save();
    drawDeck();
    toast(`카드 ${taken.length}장으로 고쳤어요`, true);
    return;
  }
  addDeck(freshDeck(name, taken));
}
function addDeck(d) { kept.decks.unshift(d); save(); openDeck(d); }

/* ---------- 외우기 ---------- */
const asked = () => deck.side;
const answered = () => (deck.side === 'front' ? 'back' : 'front');
function startStudy(list, practice = false) {
  if (!list.length) return;
  run = { queue: shuffleNear(list), total: list.length, done: 0, misses: new Set(), first: new Set(), practice };
  show('study');
  ask();
}
/** 순서만 외우지 않게 가까운 것끼리 섞음 (다시 볼 것이 먼저인 차례는 대체로 지킴) */
const shuffleNear = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => shuffle(list.slice(i * 10, i * 10 + 10))).flat();
/** 고르기는 서로 다른 답이 둘은 있어야 함 */
const wayNow = () => (deck.way === 'pick' && new Set(deck.cards.map((c) => c[answered()])).size < 2 ? 'flip' : deck.way);

function ask() {
  hush();
  const [at] = run.queue;
  if (at === undefined) { finish(); return; }
  const card = deck.cards[at];
  const way = wayNow();
  run.shown = false;
  run.grade = null;
  $('share').value = run.done / run.total;
  $('left').textContent = `${run.queue.length}장 남음`;
  $('question').textContent = card[asked()];
  $('question').classList.toggle('is-long', card[asked()].length > 18);
  $('answer').hidden = true;
  $('judge').textContent = '';
  $('judge').className = 'rc-judge';
  $('flip').hidden = way !== 'flip';
  $('grades').hidden = $('nextBox').hidden = true;
  $('picks').hidden = way !== 'pick';
  $('typeForm').hidden = way !== 'type';
  $('typeForm').classList.remove('is-done');
  showHear(card[asked()]);
  if (way === 'pick') {
    $('picks').replaceChildren(...choicesOf(deck.cards, at, answered()).map((text, i) => {
      const b = make('button', { type: 'button', onclick: () => choose(b, text) }, make('i', { textContent: i + 1 }), make('span', { textContent: text }));
      return b;
    }));
  }
  if (way === 'type') { $('typed').value = ''; $('typed').readOnly = false; $('typed').focus({ preventScroll: true }); } else $('card').focus({ preventScroll: true });
  if (deck.voice === 'auto' && canSpeak(card[asked()])) speak(card[asked()]);
}
let hearing = '';
function showHear(text) { hearing = text; $('hear').hidden = deck.voice === 'off' || !canSpeak(text); }
function reveal() {
  const card = deck.cards[run.queue[0]];
  run.shown = true;
  $('answer').textContent = card[answered()];
  $('answer').classList.toggle('is-long', card[answered()].length > 24);
  $('answer').hidden = false;
  if (!canSpeak(card[asked()])) { showHear(card[answered()]); if (deck.voice === 'auto' && canSpeak(card[answered()])) speak(card[answered()]); }
}
function flip() {
  reveal();
  $('flip').hidden = true;
  $('grades').hidden = false;
  const today = dayNo();
  for (const b of $('grades').children) b.lastElementChild.textContent = run.practice || run.first.has(run.queue[0]) ? (b.dataset.grade === 'no' ? '조금 뒤 다시' : '') : waitSay(deck.cards[run.queue[0]], b.dataset.grade, today);
}
/** 고르기·쓰기의 채점을 보여 줌 */
function judge(right) {
  reveal();
  run.grade = right ? 'yes' : 'no';
  $('judge').textContent = right ? '맞았어요' : '틀렸어요. 조금 뒤에 다시 물어볼게요';
  $('judge').className = `rc-judge ${right ? 'is-right' : 'is-wrong'}`;
  $('nextBox').hidden = false;
  $('typeForm').classList.add('is-done');
  $('next').focus({ preventScroll: true });
}
function choose(button, text) {
  if (run.shown) return;
  const right = text === deck.cards[run.queue[0]][answered()];
  for (const b of $('picks').children) { b.disabled = true; if (b.lastElementChild.textContent === deck.cards[run.queue[0]][answered()]) b.classList.add('is-right'); }
  if (!right) button.classList.add('is-wrong');
  $('wasRight').hidden = true;
  judge(right);
}
function check(typed) {
  if (run.shown) return;
  const question = deck.cards[run.queue[0]][asked()];
  const right = deck.cards.some((c) => c[asked()] === question && isRight(typed, c[answered()])); // 같은 물음에 답이 여럿일 때 (12 = 3 × 4 = 2 × 6)
  $('typed').readOnly = true;
  $('wasRight').hidden = right || !typed.trim(); // 뜻이 같은 다른 말을 썼을 때
  judge(right);
}
/** 처음 본 답으로만 다음 날을 정함. 몰랐던 카드는 알 때까지 조금 뒤에 다시 */
function grade(how) {
  const at = run.queue.shift();
  if (!run.first.has(at)) {
    run.first.add(at);
    if (how === 'no') run.misses.add(at);
    if (!run.practice) {
      const today = dayNo();
      if (!deck.cards[at].at) deck.begun = { day: today, count: (deck.begun?.day === today ? deck.begun.count : 0) + 1 };
      deck.cards[at] = rate(deck.cards[at], how, today);
    }
    const day = dayNo();
    kept.log[day] = (kept.log[day] ?? 0) + 1;
    save();
  }
  if (how === 'no') run.queue.splice(Math.min(AHEAD, run.queue.length), 0, at); else run.done += 1;
  ask();
}
function finish() {
  const right = run.first.size - run.misses.size;
  const days = streakOf(kept.log);
  const counts = countsOf(deck);
  $('endTitle').textContent = run.practice ? '연습을 마쳤어요' : counts.today ? '여기까지 했어요' : '오늘 몫을 다 했어요';
  $('endSay').textContent = `${run.first.size}장 가운데 ${right}장을 바로 맞혔어요.${days > 1 ? ` ${days}일째 이어서 하고 있어요.` : ''}`;
  $('endNext').textContent = counts.today ? `오늘 몫이 ${counts.today}장 남았어요.` : nextSay();
  const misses = [...run.misses];
  $('missBox').hidden = $('missAgain').hidden = !misses.length;
  $('missList').replaceChildren(...misses.map((i) => make('li', {}, make('b', { textContent: deck.cards[i].front }), make('span', { textContent: deck.cards[i].back }))));
  $('moreNew').hidden = Boolean(counts.today) || !counts.new;
  $('moreNew').textContent = `새 카드 ${Math.min(counts.new, 10)}장 더`;
  for (const id of ['missAgain', 'endDeck']) $(id).classList.toggle('pt-main', (id === 'missAgain') === Boolean(misses.length));
  show('result');
  $('result').focus({ preventScroll: true });
}
const newOnes = (count) => deck.cards.flatMap((c, i) => (c.at ? [] : [i])).slice(0, count);

/* ---------- 시험지 ---------- */
function askSheet() {
  askOptions({
    name: '종이로 만들기',
    button: 'PDF 만들기',
    fields: [
      { name: 'kind', type: 'radio', label: '무엇을 만들까요?', start: 'test', options: [['test', '시험지 (빈칸에 쓰기)'], ['list', '단어장 (앞뒤 모두)'], ['cut', '오려서 접는 카드']] },
      { name: 'ask', type: 'radio', label: '비워 둘 칸', start: deck.side === 'front' ? 'back' : 'front', when: ({ kind }) => kind === 'test', options: [['back', '뒷면 (뜻 쓰기)'], ['front', '앞면 (단어 쓰기)'], ['mix', '섞어서']] },
      { name: 'which', type: 'select', label: '넣을 카드', start: 'all', options: [['all', `모두 (${deck.cards.length}장)`], ...[[20, 20], [40, 40]].filter(([n]) => deck.cards.length > n).map(([n]) => [String(n), `아무거나 ${n}장`]), ...(deck.cards.some((c) => c.at && c.at.m + (c.at.s < 3 ? 1 : 0) > 0) ? [['weak', '잘 틀리는 것만']] : [])] },
      { name: 'mixed', type: 'check', label: '차례 섞기', start: true, when: ({ kind }) => kind === 'test' },
      { name: 'answers', type: 'check', label: '맨 뒤에 답 넣기', start: true, when: ({ kind }) => kind === 'test' },
      { name: 'title', type: 'text', label: '제목', start: deck.name, need: '제목을 적어 주세요' },
    ],
  }, async (v) => {
    const pick = { all: (c) => c, weak: (c) => c.filter(({ at }) => at && (at.m > 0 || at.s < 3)) }[v.which] ?? ((c) => shuffle(c).slice(0, Number(v.which)));
    let cards = pick(deck.cards);
    if (v.kind === 'test' && v.mixed) cards = shuffle(cards);
    const file = await busy('종이에 그리는 중', async () => {
      const pages = sheets(cards, v, measurer());
      const blob = await makePdf(pages, v.title, (i) => { progress((i + 1) / pages.length); });
      return { name: `${safeName(v.title)}_${{ test: '시험지', list: '단어장', cut: '카드' }[v.kind]}.pdf`, blob, look: await firstLook(pages), note: `A4 ${pages.length}쪽` };
    });
    if (file) showResult([file], { save: true });
  });
}

/* ---------- 나누기·옮기기 ---------- */
async function shareLink() {
  const link = await busy('링크를 만드는 중', async () => `${location.origin}${location.pathname}#c=${await toLink(deck)}`);
  if (!link) return;
  if (link.length > LINK_MOST) { toast('카드가 많아 링크 하나에 다 안 들어가요. 대신 파일로 만들었어요', false, 7000); showResult([deckFile([deck], deck.name, false)]); return; }
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title: deck.name, url: link }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(link); toast(`링크를 복사했어요. 열면 카드 ${deck.cards.length}장이 그대로 보여요`, false, 6000); } catch { askOptions({ name: '이 주소를 복사하세요', button: '닫기', fields: [{ name: 'link', type: 'text', label: '주소', start: link }] }, () => {}); }
}
const deckFile = (decks, name, records = true) => ({ name: `${safeName(name)}_암기카드.json`, blob: new Blob([JSON.stringify({ app: 'fl-recall', decks: records ? decks : decks.map((d) => ({ ...d, begun: undefined, cards: d.cards.map(({ front, back }) => ({ front, back })) })), ...(records ? { log: kept.log } : {}) })], { type: 'application/json' }), note: "다른 기기에서 이 페이지를 열고 '파일에서 가져오기'로 고르세요" });

async function readText8(file) { // 엑셀에서 저장한 CSV 는 옛 한글 부호일 때가 많음
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder(new Uint8Array(bytes)[0] === 0xff ? 'utf-16le' : 'euc-kr').decode(bytes); }
}
async function openFile(file) {
  if (/\.(xlsx?|hwpx?|docx?|pdf|apkg)$/i.test(file.name)) { toast('이 파일은 바로 못 읽어요. 파일을 열어 단어와 뜻을 복사한 뒤 붙여 넣어 주세요', false, 8000); return; }
  const text = await busy('파일을 읽는 중', () => readText8(file));
  if (text === undefined) return;
  const name = file.name.normalize('NFC').replace(/\.\w+$/, '');
  let got = null;
  try { got = JSON.parse(text); } catch { /* 글 파일 */ }
  if (got?.app === 'fl-recall' && Array.isArray(got.decks)) {
    const have = new Map(kept.decks.map((d) => [d.id, d]));
    let added = 0;
    for (const raw of got.decks) {
      const cards = cardsOf((raw.cards ?? []).filter((c) => c?.front && c?.back));
      if (!cards.length) continue;
      const d = freshDeck(String(raw.name || '이름 없는 묶음').slice(0, 60), cards, { daily: Number(raw.daily) || 20, side: raw.side === 'back' ? 'back' : 'front', ...(raw.id ? { id: String(raw.id) } : {}), ...(raw.begun ? { begun: raw.begun } : {}) });
      const old = have.get(d.id);
      const seen = (x) => x.cards.reduce((n, c) => n + (c.at?.n ?? 0), 0);
      if (!old) kept.decks.push(d); else if (seen(d) >= seen(old)) Object.assign(old, d); // 더 많이 외운 쪽을 남김
      added += 1;
    }
    for (const [day, n] of Object.entries(got.log ?? {})) if (Number.isFinite(n)) kept.log[day] = Math.max(kept.log[day] ?? 0, n);
    save();
    home();
    toast(added ? `묶음 ${added}개를 가져왔어요` : '이 파일에는 카드가 없어요');
    return;
  }
  if (got && typeof got === 'object') { toast('이 도구에서 만든 파일이 아니에요. 단어와 뜻을 복사해 붙여 넣어 주세요', false, 7000); return; }
  const commas = /\.csv$/i.test(file.name) && !text.includes('\t');
  openWrite(null, commas ? text.split(/\r?\n/).map((line) => line.replace(/^("(?:[^"]|"")*"|[^,]*),/, '$1\t')).join('\n') : text, name);
}
async function openShared() {
  const code = location.hash.match(/^#c=([\w-]+)$/)?.[1];
  if (!code) return;
  history.replaceState(null, '', location.pathname + location.search); // 새로 고쳐도 또 담기지 않게
  const got = await fromLink(code).catch(() => null);
  if (!got?.cards.length) { toast('링크가 중간에 잘렸어요. 보낸 사람에게 다시 받아 주세요', false, 8000); return; }
  const same = kept.decks.find((d) => d.name === got.name && d.cards.length === got.cards.length && d.cards.every((c, i) => c.front === got.cards[i].front && c.back === got.cards[i].back));
  if (same) { openDeck(same); toast('이미 받아 둔 묶음이라 이어서 열었어요'); return; }
  addDeck(freshDeck(got.name || '받은 카드', got.cards));
  toast(`'${got.name}' 카드 ${got.cards.length}장을 받았어요`, false, 6000);
}

/* ---------- 단추 ---------- */
setupUi({ undo() { undo?.(); undo = null; } });
$('paste').addEventListener('click', () => openWrite());
for (const b of document.querySelectorAll('[data-ready]')) {
  b.addEventListener('click', () => {
    const add = (key) => { const { name, cards, daily } = READY[key]; const old = kept.decks.find((d) => d.ready === key); if (old) openDeck(old); else addDeck(freshDeck(name, cards(), { ready: key, daily: daily ?? 20 })); };
    if (b.dataset.ready !== 'kana') { add(b.dataset.ready); return; }
    askOptions({ name: '어느 글자를 외울까요?', button: '카드 만들기', fields: [{ name: 'which', type: 'radio', label: '글자', start: 'kana', options: [['kana', '히라가나 (あ, い, う)'], ['katakana', '가타카나 (ア, イ, ウ)']] }] }, ({ which }) => add(which));
  });
}
$('text').addEventListener('input', readText);
$('swap').addEventListener('click', () => { if (!taken.length) return; $('text').value = writeCards(taken.map((c) => ({ front: c.back, back: c.front }))); readText(); });
$('writeGo').addEventListener('click', finishWrite);
$('writeClose').addEventListener('click', () => $('write').close());
$('openFile').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; if (file) openFile(file); });
$('saveAll').addEventListener('click', () => showResult([deckFile(kept.decks, '내')]));
for (const b of document.querySelectorAll('.rc-home')) b.addEventListener('click', home);

$('go').addEventListener('click', () => { const list = todayList(deck); if (list.length) startStudy(list); else startStudy(shuffle(deck.cards.map((_, i) => i)).slice(0, 20), true); });
$('more').addEventListener('click', () => startStudy(newOnes(10)));
for (const input of document.querySelectorAll('[name=way]')) input.addEventListener('change', () => { deck.way = input.value; save(); });
$('side').addEventListener('change', (e) => { deck.side = e.target.value; save(); });
$('voice').addEventListener('change', (e) => { deck.voice = e.target.value; save(); });
$('daily').addEventListener('change', (e) => { deck.daily = Number(e.target.value); save(); drawDeck(); });
$('cards').closest('details').addEventListener('toggle', () => deck && drawCards());
$('edit').addEventListener('click', () => openWrite(deck));
$('sheet').addEventListener('click', askSheet);
$('link').addEventListener('click', shareLink);
$('rename').addEventListener('click', () => askOptions({ name: '이름 바꾸기', button: '바꾸기', fields: [{ name: 'name', type: 'text', label: '묶음 이름', start: deck.name, need: '이름을 적어 주세요' }] }, ({ name }) => { deck.name = name.trim().slice(0, 60); save(); drawDeck(); }));
$('forget').addEventListener('click', () => { const target = deck; const before = { cards: target.cards, begun: target.begun }; undo = () => { Object.assign(target, before); save(); if (deck === target) drawDeck(); }; target.cards = target.cards.map(({ front, back }) => ({ front, back })); target.begun = undefined; save(); drawDeck(); toast('외운 기록을 지우고 새 카드로 되돌렸어요', true); });
$('remove').addEventListener('click', () => { const target = deck; const at = kept.decks.indexOf(target); undo = () => { kept.decks.splice(at, 0, target); save(); home(); }; kept.decks.splice(at, 1); save(); home(); toast(`'${target.name}' 묶음을 지웠어요`, true); });

$('flip').addEventListener('click', flip);
$('card').addEventListener('click', (e) => { if (!run.shown && wayNow() === 'flip' && !e.target.closest('button')) flip(); });
$('hear').addEventListener('click', () => speak(hearing));
for (const b of $('grades').children) b.addEventListener('click', () => grade(b.dataset.grade));
$('typeForm').addEventListener('submit', (e) => { e.preventDefault(); if (run.shown) grade(run.grade); else if ($('typed').value.trim()) check($('typed').value); else $('typed').focus(); });
$('giveUp').addEventListener('click', () => check(''));
$('next').addEventListener('click', () => grade(run.grade));
$('wasRight').addEventListener('click', () => grade('yes'));
$('stop').addEventListener('click', () => {
  if (run.shown && run.grade) grade(run.grade); // 채점이 나온 카드까지는 적어 둠
  if ($('study').hidden) return;
  if (run.first.size) finish(); else openDeck(deck);
});
$('missAgain').addEventListener('click', () => startStudy([...run.misses], true));
$('moreNew').addEventListener('click', () => startStudy(newOnes(10)));
$('endDeck').addEventListener('click', home);
addEventListener('keydown', (e) => {
  if ($('study').hidden || root.querySelector('dialog[open]') || e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  const way = wayNow();
  if (e.key === ' ' || e.key === 'Enter') { if (e.target.closest('button') && e.target.id !== 'flip') return; e.preventDefault(); if (way === 'flip') { if (run.shown) grade('yes'); else flip(); } else if (run.shown) grade(run.grade); return; }
  const n = Number(e.key);
  if (way === 'flip' && run.shown && n >= 1 && n <= 3) grade(['no', 'hard', 'yes'][n - 1]);
  if (way === 'pick' && !run.shown && n >= 1) $('picks').children[n - 1]?.click();
});
addEventListener('hashchange', openShared);

const found = await box.get('all');
if (Array.isArray(found?.decks)) kept = { decks: found.decks, log: found.log ?? {} };
home();
await openShared();
root.classList.add('is-ready');
