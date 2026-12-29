// 화면 묶기: 카드·통장 내역 넣기 → 달마다 어디에 썼는지 보기·분류 고치기 → 엑셀로 저장
import { button, make } from '../../excel/js/parts.js';
import { openFile } from '../../excel/js/libs.js';
import { textOf } from '../../excel/js/cells.js';
import { parseCsv } from '../../excel/js/open.js';
import { letter } from '../../excel/js/table.js';
import { dayOf as pageDay, shelf } from '../../pdf/js/shelf.js';
import { askOptions, askPassword, busy, reason, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { changeOf, merge, monthName, monthOf, nextMonth, ruleKey, steady, tally } from './book.js';
import { makerOf, readMessages, readSheet } from './read.js';
import { sample } from './sample.js';
import { toFile } from './save.js';
import { ASIDE, EARNED, nameOf, SORTS } from './sorts.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const num = (n) => n.toLocaleString('ko-KR');
const won = (n) => `${num(n)}원`;
const store = shelf('fl-ledger', 'book');
const SMALL = matchMedia('(max-width:760px)').matches;
const PAGE = SMALL ? 20 : 60; // 한 번에 보여 주는 줄
const FRESH = { rows: [], rules: {}, start: 1 };

/** 가계부. rows 넣은 줄(고치지 않은 것), rules { 가게: 분류 }, start 한 달 시작일, bills 통장의 카드값도 셀지 */
let book = structuredClone(FRESH);
let now = null; // tally 가 셈한 것
let month = '';
let only = null; // 이 분류만 보기
let shown = PAGE;
let example = false;
let before = null; // 되돌릴 것

/* ---------- 간직하기 ---------- */
const keep = () => { if (!example) store.put({ book, at: Date.now() }); };
/** 가계부를 바꾸는 일은 모두 여기로: 바꾸기 → 다시 셈 → 간직 → 다시 그림 */
function change(patch, say = '') {
  before = book;
  book = { ...book, ...patch };
  refresh();
  if (say) toast(say, true);
}
function refresh() {
  now = tally(book.rows, book);
  if (only && !(only === 'none' ? unsorted().length : now.months.get(month)?.sorts[only])) only = null; // 다 나누면 전체 내역으로
  if (!now.months.has(month)) month = [...now.months.keys()].sort().at(-1) ?? monthOf(today(), book.start);
  keep();
  draw();
}
/** 처음 보여 줄 달: 가장 새 달. 막 시작한 달(이레가 안 지남)이면 거의 비어 있으니 그 앞 달 */
function bestMonth(days, start = book.start) {
  const months = [...new Set(days.map((d) => monthOf(d, start)))].sort();
  const newest = months.at(-1);
  if (!newest) return '';
  const from = new Date(`${newest}-${String(start).padStart(2, '0')}T00:00:00`);
  const passed = (new Date(`${today()}T00:00:00`) - from) / 864e5;
  return passed < 7 && months.at(-2) === nextMonth(newest, -1) ? months.at(-2) : newest;
}
/** 아직 안 나눈 줄. 달을 옮겨 다니며 찾지 않게 모든 달에서 모음 */
const unsorted = () => now.rows.filter((r) => r.sort === 'none' && r.way === 'out');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---------- 넣기 ---------- */
const TIP = '카드사·은행이 보낸 파일은 생년월일 6자리(예: 900101)일 때가 많아요';
async function take(files) {
  if (!files.length) return;
  const lines = [];
  const loads = [];
  let picture = false;
  await busy('내역을 읽는 중', async () => {
    for (const file of files) {
      try {
        if (/\.html?$/i.test(file.name) && !/<table/i.test(await file.text())) throw new Error(`'${file.name}'은 잠긴 보안메일이라 여기서 못 읽어요. 카드사 홈페이지나 앱의 '이용내역'에서 엑셀로 받아 넣어 주세요`);
        if (/\.pdf$|\.(jpe?g|png|heic)$/i.test(file.name)) throw new Error(`'${file.name}'은 엑셀이 아니에요. 엑셀로 바꾼 뒤 넣어 주세요`, { cause: 'picture' });
        const opened = await openFile(file, (name, wrong) => askPassword(name, wrong, TIP));
        if (opened) loads.push({ name: opened.name, sheets: opened.sheets });
      } catch (e) { lines.push(reason(e)); picture ||= e.cause === 'picture'; }
    }
  });
  await put(loads, lines, picture ? [make('a', { href: '/photo-to-excel/', textContent: '사진·PDF 표를 엑셀로 바꾸기' })] : []);
}

/** 연 파일들을 가계부에 더함. 제목 줄을 못 알아본 파일은 어느 칸인지 물어봄 */
async function put(loads, lines = [], more = []) {
  let rows = example ? [] : book.rows;
  const days = [];
  const twice = [];
  for (const { name, sheets } of loads) {
    let reads = sheets.map((sheet) => [sheet, readSheet(sheet, { year: new Date().getFullYear() })]).filter(([, read]) => read?.rows.length);
    if (!reads.length) {
      const sheet = sheets.reduce((a, b) => (b.grid.length > a.grid.length ? b : a));
      const pick = await askColumns(name, sheet);
      const read = pick && readSheet(sheet, { year: new Date().getFullYear(), pick });
      if (!read?.rows.length) { lines.push(`'${name}'에서 날짜와 금액을 찾지 못해 넣지 않았어요.`); continue; }
      reads = [[sheet, read]];
    }
    const got = { added: 0, twice: 0, lines: [], abroad: [] };
    for (const [sheet, read] of reads) {
      const next = merge(rows, read.rows, makerOf(name, sheet));
      rows = next.rows;
      got.added += next.added; got.twice += next.twice.length; got.lines.push(...read.rows); got.abroad.push(...read.abroad);
      twice.push(...next.twice);
      days.push(...read.rows.map((r) => r.day));
    }
    lines.push(sayPut(name, got));
  }
  if (!days.length) { if (lines.length) tell(lines, more); return; }
  if (example) { example = false; book = structuredClone(FRESH); }
  adopt(rows, days, lines, twice, more);
}
/** 넣은 결과로 가계부를 바꾸고 보여 줌. twice: 이미 있어서 뺀 줄 */
function adopt(rows, days, lines, twice, more = []) {
  before = rows.length > book.rows.length ? book : null;
  month = bestMonth(days);
  only = null;
  book = { ...book, rows };
  open(lines, [...(twice.length ? [twiceBox(twice)] : []), ...more]);
}
const dayName = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const few = (list, most = 3) => `${list.slice(0, most).join(', ')}${list.length > most ? ` 등` : ''}`;
/** 파일 하나를 넣은 결과를 말로. 목록의 건수와 다르면 까닭이 여기 있어야 함 */
function sayPut(name, { added, twice, lines, abroad }) {
  const off = lines.filter((r) => r.off);
  const split = lines.filter((r) => /^할부/.test(r.note) && !r.off).length;
  return [
    added || !twice ? `${name}: ${num(added)}건 넣었어요.` : `${name}: 이미 다 들어 있어요.`,
    twice && added ? `${num(twice)}건은 이미 있어서 뺐어요.` : '',
    off.length && added ? `취소된 결제 ${num(off.length)}건(${few(off.map((r) => `${r.who} ${won(Math.abs(r.amount))}`))})은 쓴 돈에서 뺐어요.` : '',
    split && added ? `할부 ${num(split)}건은 산 날에 전체 금액으로 넣었어요.` : '',
    abroad.length ? `원화 금액이 없는 해외 결제 ${num(abroad.length)}건(${few(abroad)})은 못 넣었어요. '직접 적기'로 넣어 주세요.` : '',
  ].filter(Boolean).join(' ');
}
/** 이미 있어서 뺀 줄을 보여 주고, 정말 따로 쓴 것이면 다시 넣게 함 */
function twiceBox(rows) {
  const box = make('details', { className: 'lg-twice' }, make('summary', { textContent: `이미 있어서 뺀 ${num(rows.length)}건 보기` }));
  box.append(button('그래도 모두 넣기', () => { box.remove(); change({ rows: [...book.rows, ...rows] }, `${num(rows.length)}건을 더 넣었어요`); }), make('ul', {}, ...rows.slice(0, 100).map((r) => make('li', { textContent: `${dayName(r.day)} ${r.who} ${won(r.amount)}` })), ...(rows.length > 100 ? [make('li', { textContent: `그 밖에 ${num(rows.length - 100)}건` })] : [])));
  return box;
}
/** 넣지 못한 까닭. 파일을 고르던 화면에 그대로 남겨 둠 */
function tell(lines, more = []) {
  const box = $('work').hidden ? $('trouble') : $('said');
  box.replaceChildren(...lines.map((textContent) => make('p', { textContent })), make('div', { className: 'xl-row' }, ...more, button('알겠어요', () => { box.hidden = true; })));
  box.hidden = false;
  box.scrollIntoView({ block: 'nearest' });
}

/** 날짜·쓴 곳·금액이 어느 칸인지 → { row, day, who, amount } · 그만두면 null */
function askColumns(name, sheet) {
  const at = Math.max(0, sheet.head?.row ?? 0);
  const width = Math.max(...sheet.grid.slice(at, at + 20).map((r) => r.length));
  const options = Array.from({ length: width }, (_, c) => [String(c), `${textOf(sheet.grid[at]?.[c]) || `${letter(c)}열`} (예: ${textOf(sheet.grid.slice(at + 1).find((r) => textOf(r[c]))?.[c]).slice(0, 14) || '빈칸'})`]);
  return new Promise((ok) => {
    let done = null;
    $('ask').addEventListener('close', () => ok(done), { once: true });
    askOptions({ name: '어느 칸인지 알려 주세요', hint: `'${name}'의 열 이름을 알아보지 못했어요.`, button: '이대로 넣기', fields: [['day', '날짜'], ['who', '쓴 곳'], ['amount', '금액']].map(([key, label], i) => ({ type: 'select', name: key, label, options, start: String(Math.min(i, width - 1)) })) }, () => {});
    $('askForm').addEventListener('submit', () => { const f = $('askForm').elements; done = { row: (sheet.head?.row ?? -1) < 0 ? -1 : at, day: Number(f.day.value), who: Number(f.who.value), amount: Number(f.amount.value) }; }, { once: true, capture: true });
  });
}

function takePaste() {
  const text = $('pasteText').value.trim();
  if (!text) { toast('붙여 넣은 글이 없어요'); return; }
  $('pasteBox').close();
  if (text.split('\n').filter((l) => l.includes('\t')).length > 1) { // 홈페이지 표를 긁은 것
    put([{ name: '붙여 넣은 표', sheets: [{ name: '표', merges: [], grid: parseCsv(text).map((r) => r.map((c) => c.trim() || null)), head: { row: 0 } }] }]);
    return;
  }
  const { rows, odd } = readMessages(text);
  if (!rows.length) { toast('승인 문자를 찾지 못했어요. 금액과 날짜가 들어 있는 문자 전체를 복사해 주세요', false, 9000); return; }
  const next = merge(example ? [] : book.rows, rows, '카드 문자');
  if (example) { example = false; book = structuredClone(FRESH); }
  $('pasteText').value = '';
  adopt(next.rows, rows.map((r) => r.day), [`${sayPut('카드 문자', { added: next.added, twice: next.twice.length, lines: rows, abroad: [] })}${odd ? ` 못 읽은 문자가 ${num(odd)}개 있어요.` : ''}`], next.twice);
}

/** 가계부 화면 열기 */
function open(lines = [], more = []) {
  $('trouble').hidden = true;
  $('start').hidden = true;
  $('work').hidden = $('bar').hidden = false;
  shown = PAGE;
  $('find').value = '';
  $('said').hidden = !lines.length;
  $('said').replaceChildren(...lines.map((textContent) => make('p', { textContent })), ...more, example ? button('내 내역 넣기', () => $('file').click()) : make('div', { className: 'xl-row' }, ...(before ? [button('방금 넣은 것 빼기', () => { undo(); $('said').hidden = true; toast('뺐어요'); })] : []), button('알겠어요', () => { $('said').hidden = true; $('month').focus(); })));
  refresh();
  $('work').scrollIntoView({ block: 'start' });
}
function goHome() {
  $('start').hidden = false;
  $('work').hidden = $('bar').hidden = true;
  if (example) { example = false; book = structuredClone(FRESH); }
  showLast();
  root.scrollIntoView({ block: 'start' });
}
async function showLast() {
  const kept = await store.get('book');
  const has = Boolean(kept?.rows.length);
  if (has && !example) book = { ...structuredClone(FRESH), ...kept };
  $('last').hidden = $('forget').hidden = !has;
  if (has) $('lastName').textContent = `${num(kept.rows.length)}건, ${pageDay(await store.get('at'))}에 고침`;
}

/* ---------- 그리기 ---------- */
const spentBy = (rows) => rows.reduce((n, r) => n + (r.counted && r.way === 'out' ? r.amount : 0), 0);
function draw() {
  const m = now.months.get(month) ?? { spent: 0, earned: 0, sorts: {}, count: 0 };
  const all = [...now.months.keys()].sort();
  $('month').replaceChildren(...[...all].reverse().map((v) => make('option', { value: v, textContent: monthName(v, book.start) })));
  $('month').value = month;
  const rows = now.rows.filter((r) => r.month === month);
  $('spentName').textContent = `${Number(month.slice(5))}월에 쓴 돈`;
  $('spent').textContent = won(m.spent);
  $('against').textContent = compare(rows, m.spent);
  $('earned').textContent = m.earned ? `들어온 돈 ${won(m.earned)}` : '';
  drawSorts(m, rows);
  drawAside(rows);
  drawList(rows);
  drawMonths(all);
  drawSteady();
}

/** 견줄 지난달 줄들. 아직 안 끝난 달이면 지난달도 같은 날까지만 → { rows, until } · 지난달이 없으면 null */
function lastRows(rows) {
  const last = nextMonth(month, -1);
  if (!now.months.has(last)) return null;
  const going = month === monthOf(today(), book.start);
  const until = going ? rows.reduce((d, r) => (r.day > d ? r.day : d), '') : '';
  const place = (day) => { const d = Number(day.slice(8)); return d >= book.start ? d : d + 31; }; // 그달의 며칠째인지
  return { rows: now.rows.filter((r) => r.month === last && (!until || place(r.day) <= place(until))), until };
}
function compare(rows, spent) {
  const last = lastRows(rows);
  if (!last) return '';
  const old = spentBy(last.rows);
  const gap = spent - old;
  const name = last.until ? `${monthName(nextMonth(last.until.slice(0, 7), -1), 1, true)} ${Number(last.until.slice(8))}일까지 쓴 ${won(old)}` : `지난달(${won(old)})`;
  const place = (r) => (r.hand || !r.from ? '' : r.from.split(' ')[0]);
  const had = new Set(now.rows.filter((r) => r.month === nextMonth(month, -1)).map(place));
  const missing = [...new Set(rows.map(place))].filter((p) => p && !had.has(p)); // 지난달 파일을 안 넣은 카드·통장이 있으면 견준 값이 부풀려짐
  return (gap ? `${name}보다 ${won(Math.abs(gap))} ${gap > 0 ? '더' : '덜'} 썼어요` : `${name}과 같아요`) + (missing.length ? `. 지난달 내역에는 ${few(missing)} 것이 없어요` : '');
}

const WORTH = 10000; // 이보다 적게 바뀐 분류는 말하지 않음
function drawSorts(m, rows) {
  const last = lastRows(rows)?.rows;
  const left = unsorted();
  const each = Object.entries({ ...(left.length ? { none: 0 } : {}), ...m.sorts }).filter(([id, sum]) => sum || (id === 'none' && left.length)).sort((a, b) => (a[0] === 'none') - (b[0] === 'none') || b[1] - a[1]); // 안 나눈 것은 맨 아래
  const most = Math.max(1, ...each.filter(([id]) => id !== 'none').map(([, sum]) => sum));
  $('sorts').replaceChildren(...each.map(([id, sum]) => {
    const mine = rows.filter((r) => r.sort === id && r.counted && r.way === 'out');
    const old = last ? spentBy(last.filter((r) => r.sort === id)) : 0;
    const gap = old ? sum - old : 0; // 지난달에 없던 분류는 견주지 않음
    const places = new Map();
    for (const r of mine) places.set(r.who, (places.get(r.who) ?? 0) + r.amount);
    const names = [...places].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([who]) => who).join(', ');
    const el = make('button', { type: 'button', className: id === 'none' ? 'is-none' : '', onclick: () => { only = only === id ? null : id; shown = PAGE; draw(); if (only && SMALL) $('listTitle').scrollIntoView({ block: 'start' }); } },
      make('span', {}, id === 'none' ? '아직 안 나눈 것 정하기' : nameOf(id), ' ', make('small', { textContent: m.spent > 0 && sum > 0 ? `${Math.round((sum / m.spent) * 100)}%` : '' })), make('b', { textContent: sum ? won(sum) : '' }), make('i'),
      make('small', { textContent: [id === 'none' && left.length > mine.length ? `${mine.length ? `이달 ${num(mine.length)}건, ` : ''}다른 달 ${num(left.length - mine.length)}건` : `${num(mine.length)}건`, Math.abs(gap) >= WORTH && id !== 'none' ? `지난달보다 ${num(Math.round(Math.abs(gap) / 1e4))}만 원 ${gap > 0 ? '늘어남' : '줄어듦'}` : '', names].filter(Boolean).join(' · ') }));
    el.style.setProperty('--part', Math.max(0, sum) / most);
    el.setAttribute('aria-pressed', only === id);
    return el;
  }));
}

/** 쓴 돈에서 뺀 것이 있으면 까닭을 적음 */
function drawAside(rows) {
  const bills = rows.filter((r) => r.sort === 'bill' && r.way === 'out');
  const moves = rows.filter((r) => r.sort === 'move' && r.way === 'out');
  const sum = (list) => won(list.reduce((n, r) => n + r.amount, 0));
  const say = [];
  if (bills.length) {
    const [out, kept] = [bills.filter((r) => !r.counted), bills.filter((r) => r.counted)];
    const names = [...new Set(kept.map((r) => r.who))].slice(0, 3).join(', ');
    if (out.length) say.push(`통장에서 나간 카드값 ${sum(out)}은 카드 내역으로 이미 세고 있어서 쓴 돈에 안 넣었어요. `);
    if (kept.length) say.push(`통장에서 나간 카드값 ${sum(kept)}(${names})은 쓴 돈에 넣었어요. ${book.bills === undefined ? '그 카드의 내역 파일을 넣으면 저절로 빠져요. ' : ''}`);
    say.push(button(kept.length ? '카드값 빼기' : '카드값도 넣기', () => change({ bills: !kept.length }, kept.length ? '카드값을 뺐어요' : '카드값도 넣었어요')));
  }
  $('aside').replaceChildren(...say);
  const split = now.rows.map((r) => [r, Number(/^할부 (\d+)개월/.exec(r.note)?.[1] ?? 0)]).filter(([r, n]) => n && r.counted && r.month <= month && month < nextMonth(r.month, n));
  $('split').textContent = split.length ? `할부는 산 달에 전체 금액으로 셌어요: ${few(split.map(([r, n]) => `${r.who} ${won(r.amount)}(${Number(r.month.slice(5))}월, ${n}개월)`))}.` : '';
  $('moved').textContent = moves.length ? `옮긴 돈 ${sum(moves)}(${few([...new Set(moves.map((r) => r.who))])})은 쓴 돈으로 안 셌어요.` : '';
}

const choices = (way) => Object.entries(way === 'in' ? { ...EARNED, move: ASIDE.move } : { ...SORTS, ...ASIDE });
function drawList(rows) {
  const word = $('find').value.normalize('NFC').replace(/\s/g, '').toLowerCase();
  const list = (only === 'none' ? unsorted() : rows).filter((r) => (!only || (r.sort === only && r.way === 'out')) && (!word || `${r.who}${r.note}`.replace(/\s/g, '').toLowerCase().includes(word)));
  $('listTitle').textContent = `${only ? nameOf(only) : '내역'} ${num(list.length)}건`;
  $('all').hidden = !only;
  $('listSay').textContent = only === 'none' ? '모든 달에서 모았어요. 어디에 쓴 돈인지 골라 주세요. 같은 가게는 한꺼번에 바뀌고 다음에도 기억해요.' : word ? `모두 ${won(spentBy(list))}` : '분류가 틀리면 바꾸세요. 같은 가게는 한꺼번에 바뀌고 다음에도 기억해요. 이름을 누르면 금액을 고치거나 지울 수 있어요.';
  $('list').replaceChildren(...list.slice(0, shown).map(rowOf));
  $('rest').hidden = list.length <= shown;
  $('rest').textContent = `${num(Math.min(PAGE, list.length - shown))}건 더 보기`;
}
function rowOf(row) {
  const select = make('select', { onchange: () => sortPlace(row, select.value) }, ...choices(row.way).map(([value, textContent]) => make('option', { value, textContent })));
  select.value = row.sort;
  select.setAttribute('aria-label', `${row.who} 분류`);
  const who = button('', () => editRow(row), 'lg-who');
  who.append(row.who, make('small', { textContent: [row.from, row.note, row.amount < 0 ? '돌려받음' : ''].filter(Boolean).join(' · ') }));
  who.title = '눌러서 고치기';
  return make('li', { className: row.way === 'in' ? 'is-in' : row.counted ? '' : 'is-out' }, make('time', { dateTime: row.day, textContent: `${Number(row.day.slice(5, 7))}/${Number(row.day.slice(8))}` }), who, make('b', { textContent: (row.way === 'in' ? '+' : '') + won(row.amount) }), select);
}

/** 이 가게의 분류를 바꿈 (지난 것·앞으로 올 것까지) */
function sortPlace(row, sort) {
  const key = ruleKey(row);
  const many = now.rows.filter((r) => ruleKey(r) === key).length;
  change({ rules: { ...book.rules, [key]: sort }, rows: book.rows.map((r) => (r.own && ruleKey(r) === key ? { ...r, own: undefined } : r)) }, many > 1 ? `'${row.who}' ${num(many)}건을 '${nameOf(sort)}'로 바꿨어요` : `'${nameOf(sort)}'로 바꿨어요`);
}

/** 한 줄 고치기 · 새로 적기(row 없음) */
function editRow(row) {
  const way = row?.way ?? 'out';
  askOptions({
    name: row ? '내역 고치기' : '직접 적기',
    hint: row ? '' : '현금으로 쓴 돈이나 빠진 내역을 적어요.',
    button: row ? '고치기' : '넣기',
    fields: [
      ...(row ? [] : [{ type: 'select', name: 'way', label: '무엇인가요', options: [['out', '쓴 돈'], ['in', '들어온 돈']], start: 'out' }]),
      { type: 'date', name: 'day', label: '날짜', start: row?.day ?? today(), need: '날짜를 골라 주세요' },
      { type: 'text', name: 'who', label: '쓴 곳', start: row?.who ?? '', placeholder: '예: 붕어빵', need: '쓴 곳을 적어 주세요' },
      { type: 'text', name: 'amount', label: '금액', start: row ? num(row.amount) : '', placeholder: '예: 3,000', need: '금액을 적어 주세요' },
      { type: 'select', name: 'sort', label: '분류', options: [...(row ? [] : [['', '이름 보고 알아서']]), ...choices(way)], start: row?.sort ?? '', when: (v) => (v.way ?? way) === 'out' || Boolean(row) },
      ...(row ? [{ type: 'check', name: 'drop', label: '이 내역 지우기', start: false }] : []),
    ],
  }, (v) => {
    const amount = Number(v.amount.replace(/[^\d.-]/g, ''));
    if (!v.drop && !amount) { toast('금액을 숫자로 적어 주세요'); return; }
    if (!row) {
      month = monthOf(v.day, book.start);
      const line = { day: v.day, time: '', who: v.who.trim(), amount: Math.abs(amount), way: v.way, approve: '', card: '', sort: '', trade: '', note: '', from: '직접 적음', hand: true, ...(v.sort && v.way === 'out' ? { own: v.sort } : {}) };
      change({ rows: [...book.rows, line] }, '넣었어요');
      return;
    }
    if (v.drop) { change({ rows: book.rows.filter((r) => r !== row.base) }, '지웠어요'); return; }
    const own = v.sort !== row.sort ? { own: v.sort } : {};
    change({ rows: book.rows.map((r) => (r === row.base ? { ...r, day: v.day, who: v.who.trim(), amount, ...own } : r)) }, '고쳤어요');
  });
  const drop = $('askForm').elements.drop;
  drop?.addEventListener('change', () => { $('askGo').textContent = drop.checked ? '이 내역 지우기' : '고치기'; });
}

const LAST = 12;
function drawMonths(all) {
  const list = all.slice(-LAST);
  $('monthsBox').hidden = all.length < 2;
  const most = Math.max(1, ...list.map((m) => now.months.get(m).spent));
  $('months').replaceChildren(...list.map((m) => {
    const { spent } = now.months.get(m);
    const el = make('button', { type: 'button', title: `${monthName(m, book.start)} ${won(spent)}`, onclick: () => { month = m; shown = PAGE; draw(); $('work').scrollIntoView({ block: 'start' }); } }, make('b', { textContent: list.length <= 6 || m === month ? `${num(Math.round(spent / 10000))}만` : '' }), make('i'), make('span', { textContent: monthName(m, 1, true) }));
    el.children[1].style.setProperty('--part', Math.max(0, spent) / most);
    el.setAttribute('aria-label', `${monthName(m, book.start)} ${won(spent)}`);
    el.setAttribute('aria-pressed', m === month);
    return el;
  }));
}

function drawSteady() {
  const list = steady(now.rows);
  $('steadyBox').hidden = now.months.size < 2;
  const sum = list.reduce((n, f) => n + f.amount, 0);
  $('steadySay').textContent = list.length ? `한 달에 한 번, 비슷한 금액이 나가는 곳이에요. 모두 ${won(sum)}, 1년이면 ${won(sum * 12)}이에요.` : '달마다 비슷한 날에 같은 돈이 나간 곳을 아직 못 찾았어요.';
  $('steady').replaceChildren(...list.map((f) => make('li', {}, make('span', { textContent: f.who }), make('b', { textContent: won(f.amount) }), make('small', { textContent: `${f.date}일쯤, ${f.months}달째` }), ...(f.since ? [make('small', { className: f.amount > f.before ? 'is-up' : '', textContent: changeOf(f) })] : []))));
}

/* ---------- 설정·저장 ---------- */
function openSettings() {
  askOptions({
    name: '설정', button: '이대로 하기',
    fields: [
      { type: 'select', name: 'start', label: '한 달을 며칠부터 셀까요 (월급날이 25일이면 25일)', options: Array.from({ length: 28 }, (_, i) => [String(i + 1), `${i + 1}일부터`]), start: String(book.start) },
      { type: 'check', name: 'forget', label: '내가 바꾼 분류 모두 잊기', start: false },
      { type: 'check', name: 'wipe', label: '가계부 모두 지우고 새로 시작하기', start: false },
    ],
  }, (v) => {
    if (v.wipe) { wipe(); return; }
    if (Number(v.start) !== book.start) month = bestMonth(now.rows.map((r) => r.day), Number(v.start));
    change({ start: Number(v.start), ...(v.forget ? { rules: {}, rows: book.rows.map((r) => (r.own && !r.hand ? { ...r, own: undefined } : r)) } : {}) }, '바꿨어요');
  });
}
function wipe() {
  askOptions({ name: '가계부를 모두 지울까요?', hint: `${num(now?.rows.length || book.rows.length)}건이 모두 지워지고 되돌릴 수 없어요. 남겨 두려면 먼저 엑셀로 저장하세요.`, button: '모두 지우기' }, async () => {
    if (!example) await store.clear();
    [book, example] = [structuredClone(FRESH), false];
    goHome();
    toast('가계부를 모두 지웠어요');
  });
}

async function save() {
  const bytes = await busy('엑셀로 만드는 중', () => toFile(now));
  if (!bytes) return;
  showResult([{ name: `가계부_${today()}.xlsx`, blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), note: `${num(now.rows.length)}건. ${unsorted().length ? `아직 안 나눈 것이 ${num(unsorted().length)}건 있어요. ` : ''}달마다 합계와 내역이 시트로 나뉘어 있어요. 다른 기기에서는 이 파일을 넣으면 이어서 쓸 수 있어요` }], { save: true });
}

/* ---------- 잇기 ---------- */
const undo = () => { if (!before) return; book = before; before = null; if (book.rows.length) refresh(); else { keep(); goHome(); } };
setupUi({ undo });
const pickFiles = () => $('file').click();
$('pickFile').addEventListener('click', pickFiles);
$('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; take(files); });
$('paste').addEventListener('click', () => { $('pasteBox').showModal(); $('pasteText').focus(); });
$('pasteGo').addEventListener('click', takePaste);
$('pasteClose').addEventListener('click', () => $('pasteBox').close());
$('sample').addEventListener('click', () => { example = true; book = { ...structuredClone(FRESH), rows: sample() }; month = ''; only = null; open(['가짜로 만든 예시예요. 마음껏 눌러 보세요.']); });
$('last').addEventListener('click', () => { before = null; month = bestMonth(book.rows.map((r) => r.day)); only = null; open(); });
$('forget').addEventListener('click', wipe);
$('add').addEventListener('click', () => askOptions({ name: '무엇을 더 넣을까요?', button: '다음', fields: [{ type: 'radio', name: 'how', label: '', options: [['file', '엑셀 파일'], ['text', '카드 문자나 표 붙여 넣기']], start: 'file' }] }, ({ how }) => (how === 'file' ? pickFiles() : $('paste').click())));
$('write').addEventListener('click', () => editRow(null));
$('more').addEventListener('click', openSettings);
$('reset').addEventListener('click', goHome);
$('all').addEventListener('click', () => { only = null; shown = PAGE; draw(); });
$('month').addEventListener('change', () => { month = $('month').value; shown = PAGE; draw(); });
$('find').addEventListener('input', () => { shown = PAGE; drawList(now.rows.filter((r) => r.month === month)); });
$('rest').addEventListener('click', () => { shown += PAGE; drawList(now.rows.filter((r) => r.month === month)); });
$('save').addEventListener('click', save);
root.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); root.classList.add('is-over'); } });
root.addEventListener('dragleave', () => root.classList.remove('is-over'));
root.addEventListener('drop', (e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); root.classList.remove('is-over'); take([...e.dataTransfer.files]); });
showLast().then(() => root.classList.add('is-ready'));
