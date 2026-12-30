// 근무표 자동 짜기 화면. 달력 days.js, 규칙 rules.js, 짜기 solve.js(worker.js), 쓰던 표 읽기 read.js, 저장 paper.js·write.js
import { firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { openFile } from '../../excel/js/libs.js';
import { zip } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, askPassword, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { badTurn, crewOf, cyclesFor, CYCLES, readCycle, rowsBy, rulesBy, turnOf } from './cycle.js';
import { monthDays, moveMonth, WEEK } from './days.js';
import * as shelf from './keep.js';
import { hueOf, HUES } from './look.js';
import { CARD, cardOf, tablePages, trim, WIDE } from './paper.js';
import { readNames, readRoster, readShift, readShifts } from './read.js';
import { canFollow, canOf, check, countDay, countRow, helpers, isNight, isWork, KINDS, LEAVE, needOf, OFF, offGoal, printed, sumIn, sumsOf, TAIL } from './rules.js';
import { supply } from './solve.js';
import { KEPT, toIcs, toXlsx } from './write.js';

const $ = (id) => document.getElementById(id);
const root = document.querySelector('.pt');
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const hasTouch = matchMedia('(pointer:coarse)').matches;
const NAMES = ['김민지', '이수진', '박서연', '최은영', '정하늘', '강지우', '조예린', '윤도현', '장미래', '임준호', '한소희', '오지훈', '서유나'];
const [SWAP, WIPE] = ['#swap', '#wipe'];

let team = null; // { plan: { kind, title, year, month, shifts, need, weekly, rules, people }, months: { '2027-02': { rows, locks, flips, special } } }
let days = [];
let brush = OFF;
let picked = null; // 맞바꾸기에서 먼저 고른 칸 { p, d }
let past = [];
let takes = []; // 다시 짠 표들. 서로 견주어 고르게
let take = 0;
let drag = null; // 마우스로 끌어 칠하는 중 { p, d, on }

/* ---------- 지금 달 ---------- */
const keyOf = ({ year, month }) => `${year}-${String(month).padStart(2, '0')}`;
const month = () => team.months[keyOf(team.plan)];
/** 짜기와 검사에 넘기는 것: 이번 달에만 정한 것과 지난달 끝까지 합침 */
function planNow() {
  const { plan, months } = team;
  const before = months[keyOf(moveMonth(plan, -1))];
  const tailOf = (person, p) => (before?.names[p] === person.name ? before.rows[p] : before?.rows[before.names.indexOf(person.name)])?.slice(-TAIL).filter(Boolean) ?? person.tail ?? [];
  const steps = plan.cycle && readCycle(plan.cycle.text, plan.shifts);
  return { ...plan, rules: steps ? { ...plan.rules, ...rulesBy(steps, plan.shifts) } : plan.rules, special: month().special, people: plan.people.map((person, p) => ({ ...person, tail: tailOf(person, p) })) };
}
/** 달을 펼침. 사람이 바뀌었으면 이름으로 줄을 맞춤 */
function openMonth() {
  const { plan, months } = team;
  const old = months[keyOf(plan)];
  days = monthDays(plan.year, plan.month, old?.flips);
  const names = plan.people.map(({ name }) => name);
  const rowOf = (list, name, blank) => list?.[old.names.indexOf(name)]?.slice(0, days.length) ?? days.map(() => blank);
  months[keyOf(plan)] = { rows: names.map((name) => rowOf(old?.rows, name, '')), locks: names.map((name) => rowOf(old?.locks, name, false)), flips: old?.flips ?? {}, special: old?.special ?? {}, names, note: old?.note };
  picked = null;
}
const isMade = () => month().rows.every((row) => row.every(Boolean));

/* ---------- 되돌리기와 넣어 두기 ---------- */
function remember() { past.push(JSON.stringify(team)); if (past.length > 40) past.shift(); $('undo').disabled = false; }
function undo() {
  if (!past.length) return;
  team = JSON.parse(past.pop());
  $('undo').disabled = !past.length;
  openMonth();
  const now = JSON.stringify(month().rows);
  take = takes.findIndex((rows) => JSON.stringify(rows) === now);
  if (take < 0) takes = [];
  draw();
}
function store() { if (!team.isExample) shelf.save(team); }
/** 바꾸고 다시 그림. 열어 둔 달의 표도 새 사람·새 근무에 맞춤 */
function change(act) { remember(); takes = []; act(); openMonth(); draw(); }

/** 그 사람이 늘 쉬기로 한 날 */
const restsOn = ({ weekOff, noHoliday }, { week, holiday }) => Boolean(weekOff?.includes(week) || (noHoliday && holiday));

/* ---------- 그리기 ---------- */
const sheetName = (plan) => (plan.kind === 'duty' ? '당직표' : '근무표');
const title = () => `${team.plan.title ? `${team.plan.title} ` : ''}${team.plan.year}년 ${team.plan.month}월 ${sheetName(team.plan)}`;
const hasOwnNeed = () => Object.keys(team.plan.weekly ?? {}).length + Object.keys(month().special).length > 0;
const list = (items) => items.filter(Boolean).join(' · ');
function draw() {
  const { plan } = team;
  const now = planNow();
  const { rows, locks } = month();
  const bads = check(now, rows, days);
  $('monthName').textContent = `${plan.year}년 ${plan.month}월`;
  const cant = plan.people.filter(({ not, weekOff, noHoliday }) => not?.length || weekOff?.length || noHoliday).length;
  $('sayPeople').textContent = list([`${plan.people.length}명`, plan.cycle && `${plan.cycle.crews}조`, cant && `따로 정한 사람 ${cant}명`, team.isExample && '예시']);
  $('sayNeed').textContent = ['평일', '빨간 날'].map((text, red) => `${text} ${plan.shifts.map(({ code }) => `${code}${plan.need[code][red]}`).join(' ')}`).join(' · ') + (hasOwnNeed() ? ' · 따로 정한 날 있음' : '');
  const goal = offGoal({ ...now }, {}, days);
  $('sayRules').textContent = plan.cycle ? `차례대로: ${plan.cycle.text.replace(/\s/g, '')}` : list([!plan.rules.isDuty && `이어서 ${plan.rules.run}일까지`, plan.rules.nights > 1 && `밤 ${plan.rules.nights}번까지`, plan.rules.rest > 0 && `${plan.rules.isDuty ? '당직' : '밤'} 뒤 ${plan.rules.rest}일 쉼`, goal !== null && `한 달 ${goal}일 쉼`, plan.rules.chief && '책임자 한 명씩']);
  $('sayShifts').textContent = plan.shifts.map(({ code, start, end }) => `${code} ${start}~${end}`).join(', ');
  drawLack(now);
  $('tip').textContent = isMade() ? '맞바꾸기는 같은 날의 두 사람을 차례로 눌러요. 다른 것을 넣으려면 아래에서 먼저 고르고 칸을 누르세요. 손댄 칸은 다시 짜도 그대로예요.' : month().note ?? '쉬는 날 신청처럼 미리 정해진 것이 있으면 아래에서 골라 표에 칠하세요. 없으면 바로 짜도 돼요. 밤에 못 서는 사람이나 늘 쉬는 요일이 있는 사람은 표에서 이름을 누르세요.'.replace('밤에 못 서는 사람이나 ', plan.shifts.some(isNight) && !plan.rules.isDuty && !plan.cycle ? '밤에 못 서는 사람이나 ' : '');
  drawBrushes();
  drawGrid(now, rows, locks, bads);
  drawBads(bads);
  $('go').textContent = isMade() ? '저장하기' : '자동으로 짜기';
  $('again').hidden = !isMade();
  store();
}
/** 사람이 모자라면 짜기 전에 알리고, 쉬는 날을 줄여서 되는 것이면 단추 하나로 */
function drawLack(now) {
  const el = $('lack');
  const { need, have } = now.cycle ? { need: 0, have: 0 } : supply(now, days);
  el.hidden = need <= have;
  if (el.hidden) return;
  const n = now.people.length;
  const goal = offGoal(now, {}, days);
  const less = Math.floor((days.length * n - need) / n);
  if (goal !== null && less >= days.length / 7) {
    el.replaceChildren(`한 달에 ${goal}일씩 쉬면 근무 ${need - have}번을 설 사람이 없어요. ${less}일씩 쉬면 빈자리 없이 짤 수 있어요. `, make('button', { type: 'button', textContent: `쉬는 날 ${less}일로 바꾸기`, onclick: () => change(() => { team.plan.rules.offs = less; }) }));
  } else el.textContent = `한 달에 필요한 근무는 ${need}번인데 지금 사람으로는 ${have}번까지예요. ${Math.ceil((need - have) / Math.max(1, have / n))}명쯤 모자라요.`;
}
function drawBrushes() {
  const { shifts } = team.plan;
  const items = [[OFF, '쉬는 날'], [LEAVE, '연차'], ...shifts.map(({ code, name }) => [code, name]), [WIPE, '지우기'], ...(isMade() ? [[SWAP, '맞바꾸기']] : [])];
  if (!items.some(([value]) => value === brush)) brush = OFF;
  $('brushes').replaceChildren(...items.map(([value, textContent]) => {
    const el = make('button', { type: 'button', textContent, onclick: () => { brush = value; picked = null; draw(); } });
    el.setAttribute('aria-pressed', String(value === brush));
    if (isWork(value, shifts)) { const { back, text } = hueOf(value, shifts, OFF); Object.assign(el.style, { background: back, color: text }); }
    return el;
  }));
}
function drawGrid(now, rows, locks, bads) {
  const { shifts, people } = now;
  const marks = new Set(bads.filter(({ p, d }) => p >= 0 && d >= 0).map(({ p, d }) => `${p}/${d}`));
  const sums = sumsOf(now);
  const hasPast = people.some(({ tail }) => tail.length);
  const dayHead = (day, d) => {
    const el = make('th', { scope: 'col', className: day.holiday || day.week === 0 ? 'is-red' : day.isRed ? 'is-red is-sat' : '' }, make('button', { type: 'button', ariaLabel: `${day.day}일 ${WEEK[day.week]}요일${day.holiday ? ` ${day.holiday}` : ''} 바꾸기`, title: day.holiday, onclick: () => setDay(d) }, String(day.day), make('small', { textContent: WEEK[day.week] })));
    return el;
  };
  const cell = (value, p, d) => {
    const isRest = !value && restsOn(people[p], days[d]); // 짜기 전에도 늘 쉬는 날이 보이게
    const { back, text } = hueOf(value, shifts, OFF);
    const el = make('td', {}, make('button', { type: 'button', textContent: isRest ? OFF : locks[p][d] ? value : printed(value, now), ariaLabel: `${people[p].name} ${d + 1}일 ${value || (isRest ? '늘 쉬는 날' : '비어 있음')}` }));
    el.classList.toggle('is-rest', !isWork(value, shifts));
    el.classList.toggle('is-fixed', locks[p][d] && Boolean(value));
    el.classList.toggle('is-bad', marks.has(`${p}/${d}`));
    el.classList.toggle('is-picked', picked?.p === p && picked?.d === d);
    Object.assign(el.style, { background: value === OFF && days[d].isRed ? '#fdf6f5' : back, color: text });
    Object.assign(el.dataset, { p, d });
    return el;
  };
  const pastCell = (value = '') => { const { back, text } = hueOf(value, shifts, OFF); const el = make('td', { className: 'rs-past', textContent: value }); Object.assign(el.style, { background: back, color: text }); return el; };
  const pastOf = ({ tail }) => (hasPast ? Array.from({ length: PAST }, (_, i) => pastCell(tail.at(i - PAST))) : []);
  const pastHead = hasPast ? [make('th', { scope: 'col', colSpan: PAST, className: 'rs-past', textContent: '지난달 끝' })] : [];
  const nameOf = (person, p) => [person.name, ...(person.chief && now.rules.chief ? [' ★'] : []), ...(now.cycle ? [make('small', { textContent: ` ${crewOf(now, p) + 1}조` })] : [])];
  const { scrollLeft, scrollTop } = $('sheet');
  $('grid').replaceChildren(
    make('thead', {}, make('tr', {}, make('th', { scope: 'col', textContent: '이름' }), ...pastHead, ...days.map(dayHead), ...sums.map((code) => make('th', { scope: 'col', className: 'rs-sum', textContent: code })))),
    make('tbody', {}, ...people.map((person, p) => {
      const count = countRow(rows[p], now, days);
      return make('tr', {}, make('th', { scope: 'row' }, make('button', { type: 'button', ariaLabel: `${person.name} 고치기`, onclick: () => setPerson(p) }, ...nameOf(person, p))), ...pastOf(person), ...rows[p].map((value, d) => cell(value, p, d)), ...sums.map((code) => make('td', { className: 'rs-sum', textContent: sumIn(count, code) })));
    })),
    make('tfoot', {}, ...shifts.map(({ code, name }) => make('tr', {}, make('th', { scope: 'row', textContent: name }), ...(hasPast ? [make('td', { colSpan: PAST })] : []), ...days.map((day, d) => { const n = countDay(rows, d, code); const need = needOf(now, day, code); return make('td', { textContent: `${n}`, title: `필요한 사람 ${need}명`, className: rows.every((row) => row[d]) && n < need ? 'is-short' : '' }); }), ...sums.map(() => make('td', { className: 'rs-sum' }))))),
  );
  Object.assign($('sheet'), { scrollLeft, scrollTop });
}
const PAST = 3; // 표 앞에 보여 주는 지난달 날 수
const MOST_BADS = 12;
function drawBads(bads) {
  const made = isMade();
  $('bads').hidden = !made && !bads.length;
  const show = ({ text, p, d, kind, code }) => make('li', {}, make('button', { type: 'button', textContent: text, onclick: () => (kind === 'short' ? askHelper(d, code, text) : seek(p, d)) }));
  const short = bads.filter(({ kind }) => kind === 'short').length;
  const title = !bads.length ? '규칙을 모두 지켰어요' : short ? `사람이 모자란 곳 ${short}군데${bads.length > short ? `, 규칙이 깨진 곳 ${bads.length - short}군데` : ''}` : `규칙이 깨진 곳 ${bads.length}군데`;
  const say = (text) => make('p', { className: 'rs-say', textContent: text });
  $('bads').replaceChildren(
    make('h2', { textContent: title }),
    ...(made ? [say(evenness())] : []),
    ...drawExtra(made),
    ...(takes.length > 1 ? [make('div', { className: 'rs-takes', role: 'group', ariaLabel: '짠 표 고르기' }, ...takes.map((_, i) => { const el = make('button', { type: 'button', textContent: `${i + 1}번째 표`, onclick: () => pick(i) }); el.setAttribute('aria-pressed', String(i === take)); return el; }))] : []),
    ...(bads.length ? [say(short && made ? (team.plan.cycle ? '모자란 날을 누르면 대신 설 수 있는 사람을 보여 드려요.' : '모자란 날을 누르면 대신 설 수 있는 사람을 보여 드려요. 여러 날이 모자라면 사람을 더하거나, 필요한 사람 수나 쉬는 날을 줄여 다시 짜세요.') : '표에 빨간 테두리로 보이는 칸이에요. 아래를 누르면 그 칸으로 가요.'), make('ul', {}, ...bads.slice(0, MOST_BADS).map(show))] : []),
    ...(bads.length > MOST_BADS ? [say(`이 밖에 ${bads.length - MOST_BADS}군데가 더 있어요. 위의 것부터 고치면 같이 줄어요.`)] : []),
  );
}
/** 필요한 수보다 더 세웠으면 알리고, 딱 맞추는 단추 */
function drawExtra(made) {
  const { plan } = team;
  const one = plan.shifts.find(({ code }) => code === plan.rules.fill);
  if (!made || !one || plan.cycle) return [];
  const now = planNow();
  const more = days.reduce((n, day, d) => n + Math.max(0, countDay(month().rows, d, one.code) - needOf(now, day, one.code)), 0);
  if (!more) return [];
  return [make('p', { className: 'rs-say' }, `사람이 남아서 평일 ${one.name}에 필요한 수보다 ${more}번 더 넣었어요. `, make('button', { type: 'button', textContent: '필요한 만큼만 넣고 더 쉬게', onclick: async () => { change(() => { plan.rules.fill = ''; }); await makeOne(true); } }))];
}
/** 모자란 날에 대신 설 사람 고르기 */
const MOST_HELPERS = 6;
function askHelper(d, code, text) {
  const { rows, locks } = month();
  const list = helpers(planNow(), rows, days, locks, d, code).slice(0, MOST_HELPERS);
  if (!list.length) { toast('그날 쉬는 사람 가운데 대신 설 수 있는 사람이 없어요', false, 6000); seek(0, d); return; }
  askOptions({
    name: text, button: '이 사람 넣기', hint: '그날 쉬는 사람들이에요. 걸리는 것이 적은 사람부터 보여요.',
    fields: [{ name: 'p', label: '대신 설 사람', type: 'radio', start: String(list[0].p), options: list.map(({ p, name, news, works }) => [String(p), `${name}: ${news.length ? news.join(', ') : '걸리는 것 없음'} (이 달 ${works}번)`]) }],
  }, ({ p }) => { remember(); rows[p][d] = code; locks[p][d] = true; draw(); });
}
/** 얼마나 고른지 한 줄로: '한 사람에 밤 근무 4~5번 · 빨간 날 근무 5~6번 · 쉬는 날 11일' */
function evenness() {
  const { plan } = team;
  const all = month().rows.map((row) => countRow(row, plan, days));
  const range = (list) => { const [a, b] = [Math.min(...list), Math.max(...list)]; return a === b ? String(a) : `${a}~${b}`; };
  const dark = plan.shifts.filter(isNight);
  const nights = all.filter((_, p) => dark.some(({ code }) => canOf(plan.people[p], plan.shifts).includes(code))).map(({ by }) => dark.reduce((n, { code }) => n + by[code], 0));
  return `한 사람에 ${list([nights.length && !plan.rules.isDuty && `밤 근무 ${range(nights)}번`, plan.rules.isDuty && `근무 ${range(all.map((one) => sumIn(one, plan.shifts[0].code)))}번`, `빨간 날 근무 ${range(all.map(({ red }) => red))}번`, !plan.rules.isBlank && `쉬는 날 ${range(all.map(({ off }) => off))}일`])}`;
}
/** 다시 짠 표들 가운데 하나로. 보던 표에서 고친 것도 남김 */
function pick(i) {
  if (i === take) return;
  takes[take] = month().rows;
  remember();
  take = i;
  month().rows = takes[i].map((row) => [...row]);
  draw();
}
/** 살펴볼 칸으로 옮겨 가기 */
function seek(p, d) {
  const el = d < 0 ? $('grid').tBodies[0].rows[p].cells[0] : $('grid').querySelector(`td[data-p="${Math.max(0, p)}"][data-d="${d}"]`);
  $('sheet').scrollIntoView({ block: 'start' });
  const box = $('sheet');
  box.scrollTo({ left: Math.max(0, el.offsetLeft - box.clientWidth / 2), top: Math.max(0, el.offsetTop - box.clientHeight / 2) });
  el.querySelector('button').focus({ preventScroll: true });
}

/* ---------- 칸 칠하기 ---------- */
const nameAt = (p) => team.plan.people[p].name;
function paint(p, d) {
  const { rows, locks } = month();
  if (brush === SWAP) { swap(p, d); return; }
  const value = brush === WIPE || (rows[p][d] === brush && locks[p][d]) ? '' : brush;
  remember();
  rows[p][d] = value;
  locks[p][d] = Boolean(value);
  draw();
  if (value === LEAVE && team.plan.cycle && turnOf(team.plan, p, days[d].key) === OFF) toast(`${nameAt(p)}: ${d + 1}일은 차례로도 쉬는 날이라 연차를 안 써도 돼요`, false, 6000);
}
/** 마우스로 끌면 지나간 칸을 모두 칠함 (손가락은 표를 미는 데 씀) */
function dragTo(p, d) {
  if (!drag || (drag.p === p && drag.d === d)) return;
  if (!drag.on) { drag.on = true; remember(); }
  const { rows, locks } = month();
  const value = brush === WIPE ? '' : brush;
  const [from, to] = drag.p === p ? [Math.min(drag.d, d), Math.max(drag.d, d)] : [d, d]; // 빨리 끌어 건너뛴 칸도
  for (const [row, day] of [[drag.p, drag.d], ...Array.from({ length: to - from + 1 }, (_, i) => [p, from + i])]) { rows[row][day] = value; locks[row][day] = Boolean(value); }
  Object.assign(drag, { p, d });
  draw();
}
/** 같은 날의 두 사람을 맞바꿈 */
function swap(p, d) {
  const { rows, locks } = month();
  if (!picked || picked.d !== d || picked.p === p) { picked = picked?.p === p && picked?.d === d ? null : { p, d }; draw(); if (picked) toast(`${d + 1}일의 ${nameAt(p)} 칸을 골랐어요. 같은 날의 다른 사람을 누르세요`); return; }
  const other = picked.p;
  const before = new Set(check(planNow(), rows, days).map(({ text }) => text));
  remember();
  [rows[p][d], rows[other][d]] = [rows[other][d], rows[p][d]];
  locks[p][d] = locks[other][d] = true;
  picked = null;
  draw();
  const fresh = check(planNow(), rows, days).filter(({ text }) => !before.has(text));
  toast(fresh.length ? `바꿨는데 새로 살펴볼 곳이 생겼어요. ${fresh[0].text}` : `${d + 1}일의 ${nameAt(other)}, ${nameAt(p)} 근무를 바꿨어요`, false, fresh.length ? 8000 : 4200);
}

/* ---------- 바꾸는 창 ---------- */
const whole = (text) => (/^\d{1,2}$/.test(String(text).trim()) ? Number(text) : null);
const count = (value) => (Number.isInteger(value) && value >= 0 && value <= 99 ? '' : '0부터 99까지 적어 주세요');
const nameField = (start) => ({ name: 'names', label: '이름 (한 줄에 한 명)', type: 'area', start, need: '이름을 적어 주세요', placeholder: '김민지\n이수진\n박서연', check: (text) => (readNames(text).length > 80 ? '한 번에 80명까지 짤 수 있어요' : '') });
/** 같은 이름이 있으면 번호를 붙였다고 알림 */
function tellSame(text) {
  const names = text.split('\n').map((one) => one.trim());
  const added = readNames(text).find((name) => !names.includes(name) && names.includes(name.replace(/\d+$/, '')));
  if (added) toast(`같은 이름이 있어 한 사람은 '${added}'로 적었어요`, false, 7000);
}
function setPeople() {
  const { plan } = team;
  askOptions({
    name: '일하는 사람', button: '이대로 하기', hint: '한 사람의 사정(밤 근무 안 함, 늘 쉬는 요일)은 표에서 그 이름을 눌러 정해요.',
    fields: [nameField(team.isExample ? '' : plan.people.map(({ name }) => name).join('\n')), { name: 'title', label: '부서·가게 이름 (안 적어도 돼요)', type: 'text', start: plan.title ?? '', placeholder: '예: 내과병동, 총무과' }],
  }, ({ names, title: text }) => { change(() => { plan.people = peopleOf(names, plan.people); plan.title = text.trim(); if (team.isExample) { team.isExample = false; team.months = {}; } }); tellSame(names); });
}
/** 적은 이름들 → 사람들. 있던 사람은 정해 둔 것을 그대로 */
const peopleOf = (text, old = []) => readNames(text).map((name) => old.find((one) => one.name === name) ?? { name });
function setPerson(p) {
  const { plan } = team;
  const person = plan.people[p];
  const { shifts } = plan;
  const can = canOf(person, shifts);
  const weekText = (person.weekOff ?? []).map((w) => WEEK[w]).join(', ');
  askOptions({
    name: person.name, button: '이대로 하기',
    fields: [
      { name: 'name', label: '이름', type: 'text', start: person.name, need: '이름을 적어 주세요', check: (name) => (plan.people.some((one, i) => i !== p && one.name === name.trim()) ? '같은 이름이 있어요. 뒤에 A, B를 붙여 주세요' : '') },
      ...(shifts.length > 1 ? shifts.map(({ code, name }, i) => ({ name: `can${i}`, label: `${name} 할 수 있음`, type: 'check', start: can.includes(code) })) : []),
      ...(plan.cycle ? [{ name: 'crew', label: '몇 조', type: 'select', start: String(crewOf(plan, p)), options: Array.from({ length: plan.cycle.crews }, (_, i) => [String(i), `${i + 1}조`]) }] : []),
      { name: 'week', label: '늘 쉬는 요일', type: 'text', start: weekText, placeholder: '예: 수, 일' },
      { name: 'noHoliday', label: '공휴일에도 늘 쉼', type: 'check', start: Boolean(person.noHoliday) },
      ...(plan.rules.isDuty || plan.cycle ? [] : [{ name: 'offs', label: '한 달에 쉬는 날 (비우면 모두 같게)', type: 'text', start: person.offs ?? '', placeholder: String(offGoal(plan, {}, days)), check: (text) => (text.trim() && whole(text) === null ? '숫자만 적어 주세요' : '') }]),
      { name: 'tail', label: '지난달 마지막 며칠', type: 'text', start: (person.tail ?? []).join(' '), placeholder: `예: ${plan.rules.isDuty ? OFF : shifts.at(-1).code} ${shifts.at(-1).code} ${OFF}` },
      { name: 'chief', label: '책임자 (경력자)', type: 'check', start: Boolean(person.chief) },
      { name: 'out', label: '이 사람 빼기', type: 'check', start: false },
    ],
  }, (v) => change(() => {
    if (v.out) { if (plan.people.length > 1) plan.people.splice(p, 1); else toast('한 사람은 있어야 해요'); return; }
    const name = v.name.trim();
    const now = month();
    now.names[p] = name; // 이름을 바꿔도 표가 이어지게
    const weekOff = WEEK.flatMap((w, i) => (v.week.replace(/요일/g, '').includes(w) ? [i] : []));
    plan.people[p] = {
      name, chief: v.chief, weekOff, noHoliday: v.noHoliday, crew: v.crew === undefined || Number(v.crew) === crewOf(plan, p) ? person.crew : Number(v.crew), offs: whole(v.offs ?? '') ?? undefined, tail: v.tail.trim() ? v.tail.trim().split(/[\s,]+/).slice(-TAIL) : undefined,
      not: shifts.length > 1 ? shifts.filter((_, i) => !v[`can${i}`]).map(({ code }) => code) : [],
    };
    if (v.chief) plan.rules.chief ??= false;
  }));
}
function setNeed() {
  const { plan } = team;
  askOptions({
    name: '하루에 필요한 사람', button: '이대로 하기', hint: '하루만 다르게 하려면 표에서 그 날짜를 누르세요.',
    fields: plan.shifts.flatMap(({ code, name }, i) => [0, 1].map((red) => ({ name: `n${i}${red}`, label: `${name} · ${red ? '토·일·공휴일' : '평일'}`, type: 'number', start: plan.need[code][red], check: count }))).concat(hasOwnNeed() ? [{ name: 'clear', label: '날짜·요일마다 따로 정한 수 지우기', type: 'check', start: false }] : []),
  }, (v) => change(() => { if (v.clear) { plan.weekly = {}; month().special = {}; } plan.shifts.forEach(({ code }, i) => { plan.need[code] = [v[`n${i}0`], v[`n${i}1`]]; }); }));
}
/** 날짜를 누름: 그날만, 또는 그 요일마다 */
function setDay(d) {
  const { plan } = team;
  const day = days[d];
  askOptions({
    name: `${plan.month}월 ${day.day}일 (${WEEK[day.week]})${day.holiday ? ` ${day.holiday}` : ''}`, button: '이대로 하기',
    fields: [
      { name: 'red', label: '쉬는 날로 셈 (빨간 날)', type: 'check', start: day.isRed },
      ...plan.shifts.map(({ code, name }, i) => ({ name: `n${i}`, label: `${name}에 필요한 사람`, type: 'number', start: needOf(planNow(), day, code), check: count })),
      { name: 'all', label: `${WEEK[day.week]}요일마다 이 사람 수로`, type: 'check', start: false },
    ],
  }, (v) => change(() => {
    const now = month();
    const need = Object.fromEntries(plan.shifts.map(({ code }, i) => [code, v[`n${i}`]]));
    if (v.red !== day.isRed) now.flips[day.key] = v.red;
    const isSame = plan.shifts.every(({ code }) => need[code] === needOf(planNow(), day, code));
    if (v.all) { plan.weekly = { ...plan.weekly, [day.week]: need }; delete now.special[day.key]; } else if (!isSame) now.special[day.key] = need;
  }));
}
function setRules() {
  const { rules, shifts } = team.plan;
  const hasNight = shifts.some(isNight);
  const tight = shifts.flatMap((a) => shifts.map((b) => [a, b])).find(([a, b]) => a !== b && !canFollow(a, b));
  const free = (v) => !v.cycle; // 차례대로 도는 근무에서는 안 쓰는 칸
  askOptions({
    name: '지킬 규칙', button: '이대로 하기', hint: `${tight ? `쉬고 다시 나올 때까지 11시간이 안 되는 순서(${tight.map(({ name }) => name).join(' 다음 날 ')} 같은 것)는 늘 피해요. ` : ''}`,
    fields: [
      ...(cyclesFor(shifts).length ? cycleFields(shifts) : []),
      ...(rules.isDuty ? [] : [{ name: 'run', label: '이어서 일하는 날 (최대)', type: 'number', when: free, start: rules.run, check: (n) => (n >= 1 && n <= 31 ? '' : '1부터 31까지 적어 주세요') }]),
      ...(hasNight && !rules.isDuty ? [{ name: 'nights', label: '밤 근무 이어서 (최대)', type: 'number', when: free, start: rules.nights, check: (n) => (n >= 1 && n <= 31 ? '' : '1부터 31까지 적어 주세요') }] : []),
      ...(hasNight ? [{ name: 'rest', label: `${rules.isDuty ? '당직' : '밤 근무'} 뒤 쉬는 날 (최소)`, type: 'number', when: free, start: rules.rest, check: (n) => (n >= 0 && n <= 7 ? '' : '0부터 7까지 적어 주세요') }] : []),
      ...(rules.isDuty ? [] : [
        { name: 'offs', label: '한 달에 쉬는 날 (비우면 빨간 날 수대로)', type: 'text', when: free, start: rules.offs ?? '', placeholder: String(days.filter(({ isRed }) => isRed).length), check: (text) => (text.trim() && (whole(text) === null || whole(text) > days.length) ? '숫자만 적어 주세요' : '') },
        { name: 'fill', label: '사람이 남으면', type: 'select', when: free, start: rules.fill, options: [['', '더 쉬게 하기'], ...shifts.map(({ code, name }) => [code, `평일 ${name}에 더 넣기`])] },
      ]),
      { name: 'chief', label: '근무마다 책임자(경력자)가 한 명은 있게', type: 'check', start: Boolean(rules.chief) },
      { name: 'chiefs', label: '책임자 이름 (한 줄에 한 명)', type: 'area', start: team.plan.people.filter(({ chief }) => chief).map(({ name }) => name).join('\n'), when: (v) => v.chief, need: '책임자 이름을 적어 주세요', check: (text) => { const none = readNames(text).find((name) => !team.plan.people.some((one) => one.name === name)); return none ? `${none}: 사람 목록에 없는 이름이에요` : ''; } },
    ],
  }, (v) => change(() => {
    if (v.cycle !== undefined) turnOn(v);
    if (!team.plan.cycle) { for (const key of ['run', 'nights', 'rest', 'fill']) if (v[key] !== undefined) rules[key] = v[key]; if (v.offs !== undefined) rules.offs = whole(v.offs) ?? undefined; }
    rules.chief = v.chief;
    if (v.chief) { const names = readNames(v.chiefs); for (const one of team.plan.people) one.chief = names.includes(one.name); }
  }));
}
/** 돌아가는 차례를 고르는 칸들. shifts 가 없으면(시작 창) 조별 교대에 쓰는 것 모두 */
const OWN = 'own';
function cycleFields(shifts, list = cyclesFor(shifts), start = team?.plan.cycle) {
  const known = list.some(({ text }) => text === start?.text);
  return [
    { name: 'cycle', label: '돌아가는 차례', type: 'select', start: start ? (known ? start.text : OWN) : shifts ? '' : list[0].text, options: [...(shifts ? [['', '없음 (날마다 고르게 나눔)']] : []), ...list.map(({ text, name }) => [text, `${name}: ${text.replace(/\s/g, '')}`]), [OWN, '직접 적기']] },
    { name: 'own', label: '차례 (예: 주주야야휴휴)', type: 'text', start: start && !known ? start.text : '', when: (v) => v.cycle === OWN, need: '차례를 적어 주세요', check: (text) => { const own = shifts ?? shiftsFor(text); const steps = readCycle(text, own); const bad = steps && badTurn(steps, own); return !steps ? `${own.map(({ code }) => code).join(', ')}, 휴 로만 적어 주세요` : bad ? `${bad[0].name} 다음 날 ${bad[1].name}은 쉬는 시간이 11시간이 안 돼요` : ''; } },
    { name: 'crews', label: '몇 조로 도나요', type: 'number', start: start?.crews ?? 4, when: (v) => v.cycle === OWN, check: (n) => (n >= 2 && n <= 12 ? '' : '2부터 12까지 적어 주세요') },
    ...list.map(({ text }, i) => ({ name: `step${i}`, label: `${monthOf()}월 1일에 1조가 서는 것`, type: 'select', start: String(start?.text === text ? stepNow() : 0), options: stepNames(text, shifts), when: (v) => v.cycle === text })),
    { name: 'step', label: `${monthOf()}월 1일에 1조는 차례의 몇 번째 날인가요`, type: 'number', start: start && !known ? stepNow() + 1 : 1, when: (v) => v.cycle === OWN, check: (n) => (n >= 1 && n <= 60 ? '' : '1부터 60까지 적어 주세요') },
  ];
}
const monthOf = () => ($('work').hidden ? nextMonth() : team.plan).month;
/** 차례의 날들 → ['0', '야간 첫째 날'] … */
const NTH = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째'];
function stepNames(text, shifts) {
  const own = shifts ?? shiftsFor(text);
  let run = 0;
  return readCycle(text, own).map((one, i, all) => { run = one === all[i - 1] ? run + 1 : 0; return [String(i), `${one === OFF ? '쉬는 날' : own.find(({ code }) => code === one).name} ${NTH[run]} 날`.replace('쉬는 날 ', '쉬는 ')]; });
}
/** 이 달 1일에 1조가 차례의 몇 번째인지 (0부터) */
function stepNow() { const { cycle, shifts } = team.plan; const { length } = readCycle(cycle.text, shifts); const gap = Math.round((Date.parse(days[0].key) - Date.parse(cycle.first.key)) / 86400000); return (((gap + cycle.first.step) % length) + length) % length; }
/** 고른 차례를 켜고, 조마다 사람 수로 하루에 몇 명이 되는지 맞춤 */
function turnOn(v, cycleList = cyclesFor(team.plan.shifts)) {
  const { plan } = team;
  if (!v.cycle) { delete plan.cycle; return; }
  const text = v.cycle === OWN ? v.own.trim() : v.cycle;
  const crews = v.cycle === OWN ? v.crews : CYCLES.find((one) => one.text === text).crews;
  const key = `${keyOf(plan)}-01`;
  const isSame = plan.cycle?.text === text && plan.cycle.crews === crews;
  plan.cycle = { text, crews, first: { key, step: v.cycle === OWN ? v.step - 1 : Number(v[`step${cycleList.findIndex((one) => one.text === text)}`]) } };
  if (isSame) return;
  const steps = readCycle(text, plan.shifts);
  const round = Array.from({ length: steps.length }, (_, d) => new Date(Date.parse(key) + d * 86400000).toISOString().slice(0, 10));
  const least = (code) => Math.min(...round.map((day) => plan.people.filter((_, p) => turnOf(plan, p, day) === code).length));
  plan.need = Object.fromEntries(plan.shifts.map(({ code }) => { const n = least(code); return [code, [n, n]]; }));
  Object.assign(plan, { weekly: {} });
}
/** 색이 없는 근무에 안 쓴 색을 줌 */
function colour(shifts) {
  const used = new Set(shifts.map(({ hue }) => hue));
  for (const one of shifts) if (one.hue === undefined) { one.hue = HUES.findIndex((_, hue) => !used.has(hue)); used.add(one.hue); }
}
function setShifts() {
  const { plan } = team;
  const lineOf = ({ code, name, start, end }) => `${code} ${name} ${start}~${end}`;
  const read = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean).map(readShift);
  const times = (own) => [...new Set([...Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`), own])].sort().map((time) => [time, time]);
  const simple = plan.shifts.length <= 3;
  askOptions({
    name: '근무 시간', button: '이대로 하기',
    fields: [
      ...(simple ? plan.shifts.flatMap(({ name, start, end }, i) => [['a', start, '시작'], ['b', end, '끝']].map(([key, time, word]) => ({ name: `${key}${i}`, label: `${name} ${word}`, type: 'select', start: time, options: times(time), when: (v) => !v.more }))) : []),
      ...(simple ? [{ name: 'more', label: '근무를 더하거나 이름 바꾸기', type: 'check', start: false }] : []),
      { name: 'text', label: '한 줄에 하나씩: 표에 적을 글자, 이름, 시간', type: 'area', when: (v) => !simple || v.more, start: plan.shifts.map(lineOf).join('\n'), need: '근무를 한 줄은 적어 주세요', check: (text) => {
      const all = read(text);
      if (all.some((one) => !one)) return "'D 데이 07:00~15:00' 모양으로 적어 주세요";
      if (all.length > 6) return '근무는 여섯 가지까지 돼요';
      const codes = all.map(({ code }) => code);
      return new Set(codes).size < codes.length || codes.some((code) => [OFF, LEAVE].includes(code)) ? '표에 적을 글자는 서로 달라야 해요' : '';
    } }],
  }, (v) => change(() => {
    const text = simple && !v.more ? plan.shifts.map((one, i) => lineOf({ ...one, start: v[`a${i}`], end: v[`b${i}`] })).join('\n') : v.text;
    const old = plan.shifts;
    plan.shifts = read(text).map((one, i) => { const was = old.find(({ code }) => code === one.code) ?? (old[i] && !old.some(({ code }) => code === one.code) ? old[i] : null); return { ...one, was, hue: was?.hue }; });
    colour(plan.shifts);
    const renamed = new Map(plan.shifts.filter(({ was, code }) => was && was.code !== code && !plan.shifts.some((one) => one.code === was.code)).map(({ was, code }) => [was.code, code]));
    const gone = new Set(old.map(({ code }) => code).filter((code) => !renamed.has(code) && !plan.shifts.some((one) => one.code === code)));
    const turn = (value) => (gone.has(value) ? '' : renamed.get(value) ?? value);
    for (const one of Object.values(team.months)) one.rows = one.rows.map((row) => row.map(turn));
    plan.need = Object.fromEntries(plan.shifts.map(({ code, was }) => [code, plan.need[was?.code] ?? [1, 1]]));
    const keys = (need) => Object.fromEntries(Object.entries(need).map(([code, n]) => [turn(code), n]).filter(([code]) => code));
    plan.weekly = Object.fromEntries(Object.entries(plan.weekly ?? {}).map(([week, need]) => [week, keys(need)]));
    for (const one of Object.values(team.months)) one.special = Object.fromEntries(Object.entries(one.special).map(([key, need]) => [key, keys(need)]));
    for (const person of plan.people) person.not = person.not?.map(turn).filter(Boolean);
    plan.rules.fill = turn(plan.rules.fill ?? '');
    if (plan.cycle && !readCycle(plan.cycle.text, plan.shifts)) delete plan.cycle;
    if (plan.shifts.some(isNight)) plan.rules.nights ||= 3;
    plan.shifts.forEach((one) => { delete one.was; });
    const hard = plan.rules.isDuty ? null : plan.shifts.find((one) => !canFollow(one, one));
    if (hard) toast(`${hard.name}(${hard.start}~${hard.end})은 끝나고 다음 날 시작까지 11시간이 안 돼서 이틀 이어서 못 서요`, false, 9000);
  }));
}

/* ---------- 짜기 ---------- */
let worker = null;
function run(message) {
  const file = new URL('worker.js', import.meta.url).href;
  worker = new Worker(import.meta.resolve?.(file) ?? file, { type: 'module' });
  return new Promise((ok, no) => {
    worker.onmessage = ({ data }) => { if (data.result) ok(data.result); else progress(data.ratio); };
    worker.onerror = (e) => { e.preventDefault(); no(new Error('근무표를 짜는 부품을 못 켰어요. 새로고침한 뒤 다시 해 주세요')); };
    worker.stop = () => ok(null);
    worker.postMessage(message);
  }).finally(() => { worker.terminate(); worker = null; });
}
async function makeOne(isAgain) {
  const { rows, locks } = month();
  const plan = planNow();
  const isKept = (p, d) => locks[p][d] && rows[p][d];
  const fixed = rows.map((row, p) => row.map((value, d) => (isKept(p, d) ? value : restsOn(plan.people[p], days[d]) ? OFF : '')));
  if (fixed.every((row) => row.every(Boolean))) { toast('모든 칸이 정해져 있어요. 다시 짤 칸을 지우기로 비워 주세요'); return; }
  const next = isAgain && !plan.cycle;
  const now = month().rows.map((row) => [...row]);
  const done = plan.cycle ? { rows: rowsBy(plan, days, fixed) } : await busy(`${plan.people.length}명의 한 달을 짜는 중`, () => run({ plan, days, fixed, seed: next ? (takes.length || 1) + 1 : 1 }), { stop: () => worker?.stop() });
  if (!done) return;
  if (next) { if (takes.length) takes[take] = now; else takes = [now]; }
  remember();
  takes = next ? [...takes, done.rows.map((row) => [...row])].slice(-MOST_TAKES) : [];
  take = Math.max(0, takes.length - 1);
  month().rows = done.rows;
  brush = SWAP;
  draw();
  const bads = check(planNow(), done.rows, days);
  toast(bads.length ? `다 짰어요. 표 아래에 살펴볼 곳이 ${bads.length}군데 있어요` : '규칙을 모두 지켜서 짰어요');
  $('brushes').scrollIntoView({ block: 'start' });
}
const MOST_TAKES = 5;

/* ---------- 저장 ---------- */
const SAVES = [['xlsx', '엑셀 파일'], ['png', '그림 한 장 (카톡방에 올리기)'], ['pdf', 'PDF (인쇄하기)'], ['cards', '사람마다 달력 그림'], ['ics', '사람마다 휴대폰 달력에 넣는 파일']];
const signsOf = (text = '') => text.split(/[,\s]+/).filter(Boolean);
function saveAs() {
  const { plan } = team;
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', fields: [
    { name: 'kind', label: '종류', type: 'radio', options: SAVES, start: hasTouch ? 'png' : 'xlsx' },
    { name: 'title', label: '제목에 넣을 부서·가게 이름 (안 적어도 돼요)', type: 'text', start: plan.title, when: ({ kind }) => kind === 'pdf' },
    { name: 'hasSign', label: '결재란 넣기', type: 'check', start: Boolean(plan.sign), when: ({ kind }) => kind === 'pdf' },
    { name: 'sign', label: '결재 칸 이름', type: 'text', start: plan.sign || '담당, 팀장, 부장', when: ({ kind, hasSign }) => kind === 'pdf' && hasSign, check: (text) => (signsOf(text).length <= 5 ? '' : '다섯 칸까지 넣을 수 있어요') },
  ] }, async ({ kind, title: name, hasSign, sign }) => {
    if (kind === 'pdf') { Object.assign(plan, { title: name.trim(), sign: hasSign ? sign : '' }); store(); }
    const file = await busy('만드는 중', () => fileOf(kind));
    if (file) showResult([file], { save: true });
  });
}
async function fileOf(kind) {
  const plan = planNow();
  const { rows } = month();
  const name = safeName(title());
  const names = plan.people.map((person, p) => (plan.cycle ? `${person.name} (${crewOf(plan, p) + 1}조)` : person.name));
  const all = { title: title(), plan, rows, days, names, kept: JSON.stringify({ version: 1, id: team.id, plan: team.plan, month: month(), tails: plan.people.map(({ tail }) => tail) }) };
  if (kind === 'xlsx') return { name: `${name}.xlsx`, blob: new Blob([await toXlsx(all)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
  const measure = measurer();
  if (kind === 'pdf') { const pages = tablePages(all, measure, { isWall: true, sign: signsOf(plan.sign) }); return { name: `${name}.pdf`, note: `A4 가로 ${pages.length}장. 파일을 열어 인쇄를 누르면 종이로 나와요`, blob: await makePdf(pages, title(), () => true, { page: WIDE }), look: await firstLook(pages, WIDE) }; }
  if (kind === 'png') {
    const pages = tablePages(all, measure);
    const pieces = await Promise.all(pages.map(async (ops, i) => ({ name: `${name}${pages.length > 1 ? `_${i + 1}` : ''}.png`, blob: await firstLook([ops], trim(ops), 2.4) })));
    return pieces.length > 1 ? bundle(name, pieces) : pieces[0];
  }
  const pieces = [];
  for (const [p, person] of plan.people.entries()) {
    const own = safeName(`${person.name} ${plan.month}월 근무`);
    pieces.push(kind === 'ics'
      ? { name: `${own}.ics`, blob: new Blob([toIcs({ name: person.name, plan, row: rows[p], days })], { type: 'text/calendar' }) }
      : { name: `${own}.png`, blob: await firstLook([cardOf({ month: plan.month, name: person.name, plan, row: rows[p], days }, measure)], CARD, 2.4) });
    progress((p + 1) / plan.people.length);
  }
  return bundle(`${name}_한_명씩`, pieces, kind === 'ics' ? '자기 파일을 받은 사람이 휴대폰에서 열면 달력에 근무가 들어가요' : '자기 것을 카톡으로 보내 주세요');
}
async function bundle(name, pieces, note = '') {
  if (pieces.length < 2) return pieces[0];
  const files = await Promise.all(pieces.map(async (one) => [one.name, new Uint8Array(await one.blob.arrayBuffer())]));
  return { name: `${name}.zip`, blob: new Blob([await zip(Object.fromEntries(files))], { type: 'application/zip' }), pieces, note };
}

/* ---------- 시작 ---------- */
const nextMonth = () => { const now = new Date(); return moveMonth({ year: now.getFullYear(), month: now.getMonth() + 1 }, 1); };
/** 해가 안 적힌 달은 다음 달에서 가장 가까운 해로 */
const nearYear = (m) => { const { year, month: now } = nextMonth(); return year + (m - now > 6 ? -1 : now - m > 6 ? 1 : 0); };
function begin(kind, people, more = {}) {
  const { shifts, need, rules } = structuredClone(KINDS[kind]);
  [past, takes] = [[], []];
  $('undo').disabled = true;
  const mine = [...(team ? [team] : []), ...shelf.load()].find(({ plan }) => plan.shifts.map(({ code }) => code).join() === shifts.map(({ code }) => code).join()); // 전에 바꿔 둔 근무 시간을 새 표에도
  team = { id: String(Date.now()), plan: { kind, title: '', ...nextMonth(), shifts: more.shifts ?? (mine ? structuredClone(mine.plan.shifts) : shifts), need, weekly: {}, rules, people, ...more.plan }, months: more.months ?? {}, isExample: Boolean(more.isExample) };
  brush = OFF;
  enter();
}
function enter() {
  takes = [];
  openMonth();
  if (isMade()) brush = SWAP;
  showStart(false);
  draw();
}
const MOST_OLDS = 3;
function showStart(isHome) {
  $('start').hidden = !isHome;
  $('work').hidden = $('bar').hidden = isHome;
  $('why').hidden = true;
  $('toast').hidden = true;
  const olds = shelf.load().slice(0, MOST_OLDS);
  const names = olds.map(({ plan }) => `${plan.title || `${plan.people[0].name} 등 ${plan.people.length}명`} ${plan.month}월 ${sheetName(plan)}`);
  const when = ({ savedAt }) => new Date(savedAt).toLocaleString('ko', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('olds').replaceChildren(...olds.map((one, i) => make('button', { type: 'button', className: i ? '' : 'pt-main', textContent: `${names[i]} 이어서 하기${names.indexOf(names[i]) !== names.lastIndexOf(names[i]) && one.savedAt ? ` (${when(one)}에 쓰던 것)` : ''}`, onclick: () => { [team, past] = [one, []]; $('undo').disabled = true; enter(); } })));
  root.scrollIntoView();
}
/** 직접 적은 차례에 맞는 근무: 주·야가 있으면 2교대 */
const shiftsFor = (text) => KINDS[/[주야]/.test(text) ? 'two' : /당/.test(text) ? 'guard' : 'three'].shifts;
/** 조별 교대와 경비: 이름과 차례만 물음 */
function askCrew(kind) {
  const list = CYCLES.filter(({ text }) => /당/.test(text) === (kind === 'guard'));
  askOptions({
    name: `${KINDS[kind].name} 근무표`, button: '표 만들기', hint: '이름을 1조부터 차례로 적으면 조를 똑같이 나눠요. 다음 화면에서 이름을 누르면 조를 바꿀 수 있어요.',
    fields: [nameField(''), ...cycleFields(null, list, null)],
  }, (v) => {
    const text = v.cycle === OWN ? v.own : v.cycle;
    begin(kind === 'guard' && !/[주야DEN]/i.test(text) ? 'guard' : /[주야]/.test(text) ? 'two' : 'three', peopleOf(v.names));
    change(() => turnOn(v, list));
    past = [];
    $('undo').disabled = true;
  });
}
function askNew(kind) {
  const { name, hasCycle, other } = KINDS[kind];
  if (hasCycle) { askCrew(kind); return; }
  const kinds = other ? [kind, other] : [kind]; // 매장: 하루 두 번과 세 번
  const isMine = (v, i) => !other || v.way === kinds[i];
  const fields = kinds.flatMap((key, k) => {
    const { shifts, need } = KINDS[key];
    const isUneven = shifts.some(({ code }) => need[code][0] !== need[code][1]);
    const field = (red) => shifts.map((one, i) => ({ name: `n${k}${i}${red}`, label: `${red ? '토·일·공휴일' : isUneven ? '평일' : '하루'} ${one.name} 몇 명`, type: 'number', start: need[one.code][red], when: (v) => isMine(v, k) && (!red || v[`uneven${k}`]), check: count }));
    return [...field(0), { name: `uneven${k}`, label: '토·일·공휴일은 사람 수가 달라요', type: 'check', start: isUneven, when: (v) => isMine(v, k) }, ...field(1)];
  });
  askOptions({
    name: `${name} ${kind === 'duty' ? '당직표' : '근무표'}`.replace('당직 당직표', '당직표'), button: '표 만들기',
    fields: [...(other ? [{ name: 'way', label: '하루를 어떻게 나누나요', type: 'radio', start: kind, options: kinds.map((key) => [key, KINDS[key].way]) }] : []), nameField(''), ...fields],
  }, (v) => {
    const k = other ? kinds.indexOf(v.way) : 0;
    begin(kinds[k], peopleOf(v.names), { plan: { need: Object.fromEntries(KINDS[kinds[k]].shifts.map(({ code }, i) => [code, [v[`n${k}${i}0`], v[`uneven${k}`] ? v[`n${k}${i}1`] : v[`n${k}${i}0`]]])) } });
    tellSame(v.names);
  });
}
function showExample() { begin('three', NAMES.map((name, i) => ({ name, chief: i % 3 === 0 })), { isExample: true }); const { rows, locks } = month(); [[1, 5], [1, 6], [4, 12], [4, 13], [8, 20]].forEach(([p, d]) => { rows[p][d] = OFF; locks[p][d] = true; }); draw(); }
/** 이 도구로 저장한 엑셀이면 그때의 규칙·신청 → { plan, month, tails }. 아니거나 망가졌으면 null */
function keptIn(sheets) {
  try {
    const { grid } = sheets.find(({ name }) => name === KEPT);
    const one = JSON.parse(grid.map(([cell]) => String(cell ?? '')).join(''));
    const { plan, month: own, tails } = one;
    const n = plan.people.length;
    const isRight = KINDS[plan.kind] && n && plan.shifts.every((shift) => readShift(`${shift.code} ${shift.name} ${shift.start}~${shift.end}`) && shift.hue >= 0) && plan.shifts.every(({ code }) => plan.need[code].length === 2) && plan.rules && [own.rows, own.locks, own.names, tails].every((list) => list.length === n) && own.flips && own.special;
    return isRight ? one : null;
  } catch { return null; }
}
/** 저장한 뒤 엑셀에서 고친 것을 kept 에 옮김: 칸(손댄 칸으로), 바꾼 이름, 더하거나 지운 사람 → 무엇을 옮겼는지 글들 */
function takeEdits(kept, sheets) {
  const { plan, month: own, tails } = kept;
  const read = sheets.filter(({ name }) => name !== KEPT).map(({ grid }) => readRoster(grid, plan.shifts)).find(Boolean);
  if (!read) return [];
  const bare = (name) => (plan.cycle ? name.replace(/\s*\(\d+조\)$/, '') : name);
  const now = read.people.map(({ name, row }) => ({ name: bare(name), row }));
  const was = plan.people.map(({ name }) => name);
  const isNew = ({ name }) => !was.includes(name);
  const says = [];
  if (now.length === was.length) now.forEach((one, p) => { // 줄 수가 같고 그 자리만 이름이 다르면 이름을 바꾼 것
    if (!isNew(one) || now.some(({ name }) => name === was[p])) return;
    says.push(`${was[p]} → ${one.name}`);
    plan.people[p].name = one.name;
  });
  const names = plan.people.map(({ name }) => name);
  const gone = names.filter((name) => !now.some((one) => one.name === name));
  const added = now.filter(({ name }) => !names.includes(name));
  const stay = names.flatMap((name, p) => (gone.includes(name) ? [] : [p]));
  let edits = 0;
  const rows = stay.map((p) => {
    const { row } = now.find(({ name }) => name === names[p]);
    return own.rows[p].map((value, d) => {
      const next = row[d] || (plan.rules.isBlank && value !== LEAVE ? OFF : '');
      if (next === value || (!value && next === OFF)) return value;
      edits += 1;
      own.locks[p][d] = Boolean(row[d]);
      return next;
    });
  });
  const length = own.rows[0].length;
  const more = added.map(({ row }) => Array.from({ length }, (_, d) => row[d] || ''));
  plan.people = [...stay.map((p) => plan.people[p]), ...added.map(({ name }) => ({ name }))];
  kept.tails = [...stay.map((p) => tails[p]), ...added.map(() => undefined)];
  Object.assign(own, { rows: [...rows, ...more], locks: [...stay.map((p) => own.locks[p]), ...more.map((row) => row.map(Boolean))], names: plan.people.map(({ name }) => name) });
  if (edits) says.unshift(`고친 칸 ${edits}개`);
  if (added.length) says.push(`더한 사람 ${added.map(({ name }) => name).join(', ')}`);
  if (gone.length) says.push(`뺀 사람 ${gone.join(', ')}`);
  return says;
}
function askKept(kept, sheets) {
  const { plan, id } = kept;
  const key = keyOf(plan);
  const before = JSON.stringify(kept.month.rows);
  const edits = takeEdits(kept, sheets);
  askOptions({
    name: `${plan.year}년 ${plan.month}월 ${sheetName(plan)}를 찾았어요`, button: '열기', hint: `규칙과 신청해 둔 날도 그대로 살아나요.${edits.length ? ` 엑셀에서 고친 것도 넣었어요: ${edits.join(', ')}` : ''}`,
    fields: [{ name: 'how', label: '무엇을 할까요?', type: 'radio', options: [['next', '이 표에 이어서 다음 달 짜기'], ['fix', '이 표를 고치기']], start: 'next' }],
  }, ({ how }) => {
    plan.people.forEach((person, p) => { person.tail = kept.tails[p]; });
    [past, takes] = [[], []];
    $('undo').disabled = true;
    const old = shelf.load().find((one) => one.id === id); // 저장한 뒤 여기서 더 고친 것이 없으면 같은 표로 이어 씀
    const isSame = old && JSON.stringify(old.months[key]?.rows) === before;
    team = { id: isSame ? id : String(Date.now()), plan, months: { ...(isSame ? old.months : {}), [key]: kept.month } };
    if (how === 'next') Object.assign(plan, moveMonth(plan, 1));
    brush = OFF;
    enter();
  });
}
async function openOld(file) {
  if (!file) return;
  $('why').hidden = true;
  const book = await busy('근무표를 읽는 중', () => openFile(file, askPassword));
  if (!book) return;
  const kept = keptIn(book.sheets);
  if (kept) { askKept(kept, book.sheets); return; }
  const kindOf = (grid) => { const words = grid.flat().map((cell) => String(cell ?? '').trim()); return words.some((w) => /^(?:N|나이트)$/i.test(w)) ? 'three' : words.some((w) => w === '밤') ? 'day' : words.some((w) => /^(?:야|야간)$/.test(w)) ? 'two' : words.some((w) => /^당직?$/.test(w)) ? 'duty' : words.some((w) => /^(?:마|마감|오픈)$/.test(w)) ? 'shop' : 'three'; };
  const found = book.sheets.filter(({ hidden }) => !hidden).map(({ grid }) => { const kind = kindOf(grid); const own = readShifts(grid); const shifts = own.length ? own.map((one) => ({ hue: KINDS[kind].shifts.find(({ code }) => code === one.code)?.hue, ...one })) : KINDS[kind].shifts; colour(shifts); const read = readRoster(grid, shifts); return read && { ...read, kind, shifts }; }).filter(Boolean);
  if (!found.length) { $('why').textContent = '이 파일에서 근무표를 못 찾았어요. 한 줄에 1일, 2일, 3일이 차례로 있고 그 아래에 사람 이름이 있는 표여야 해요.'; $('why').hidden = false; return; }
  const [{ people, kind, shifts, year, month: m }] = found;
  const guess = m ? { year: year || nearYear(m), month: m } : moveMonth(nextMonth(), -1);
  askOptions({
    name: `${people.length}명의 근무표를 찾았어요`, button: '열기',
    fields: [
      { name: 'when', label: '몇 월 표인가요? (예: 2027-01)', type: 'text', start: keyOf(guess), need: '몇 월 표인지 적어 주세요', check: (text) => (/^20\d\d\D{1,2}(?:0?[1-9]|1[0-2])\D?$/.test(text.trim()) ? '' : '2027-01 처럼 적어 주세요') },
      { name: 'how', label: '무엇을 할까요?', type: 'radio', options: [['next', '이 표에 이어서 다음 달 짜기'], ['fix', '이 표를 고치기']], start: 'next' },
    ],
  }, ({ when, how }) => {
    const [y, mon] = when.match(/\d+/g).map(Number);
    const names = readNames(people.map(({ name }) => name).join('\n'));
    const old = { year: y, month: mon };
    const { length } = monthDays(y, mon);
    const rows = people.map(({ row }) => Array.from({ length }, (_, d) => row[d] ?? ''));
    begin(kind, names.map((name) => ({ name })), { plan: { ...(how === 'next' ? moveMonth(old, 1) : old), need: needIn(rows, old, shifts) }, months: { [keyOf(old)]: { rows, locks: rows.map((row) => row.map(() => false)), flips: {}, special: {}, names } }, shifts });
    if (how === 'next') { month().note = `하루에 필요한 사람은 ${mon}월 표에 나온 사람 수를 세어 넣었어요. 다르면 위의 '하루에 필요한 사람'을 눌러 고치세요.`; draw(); }
  });
}
/** 쓰던 표에서 하루에 몇 명씩 나왔는지 (가운데 값) */
function needIn(rows, { year, month: m }, shifts) {
  const all = monthDays(year, m);
  const middle = (list) => (list.length ? list.sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] : 0);
  return Object.fromEntries(shifts.map(({ code }) => [code, [false, true].map((red) => middle(all.flatMap((day, d) => (day.isRed === red ? [countDay(rows, d, code)] : []))))]));
}
function turnMonth(by) { [past, takes] = [[], []]; $('undo').disabled = true; $('toast').hidden = true; Object.assign(team.plan, moveMonth(team.plan, by)); openMonth(); brush = isMade() ? SWAP : OFF; draw(); }

/* ---------- 켜기 ---------- */
setupUi({});
$('kinds').append(...Object.entries(KINDS).filter(([, { isPart }]) => !isPart).map(([kind, { name, note }]) => make('button', { type: 'button', onclick: () => askNew(kind) }, name, make('small', { textContent: note }))));
$('example').addEventListener('click', showExample);
$('openOld').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; openOld(file); });
for (const [id, act] of Object.entries({ before: () => turnMonth(-1), after: () => turnMonth(1), setPeople, setNeed, setRules, setShifts, undo, home: () => showStart(true), again: () => makeOne(true), go: () => (isMade() ? saveAs() : makeOne(false)) })) $(id).addEventListener('click', act);
const cellAt = (e) => { const td = e.target.closest?.('td[data-p]'); return td ? [Number(td.dataset.p), Number(td.dataset.d)] : null; };
$('grid').addEventListener('pointerdown', (e) => { const at = cellAt(e); drag = at && e.pointerType === 'mouse' && e.button === 0 && brush !== SWAP ? { p: at[0], d: at[1], on: false } : null; });
$('grid').addEventListener('pointerover', (e) => { const at = cellAt(e); if (at && e.buttons === 1) dragTo(...at); });
$('grid').addEventListener('dragstart', (e) => e.preventDefault());
addEventListener('pointerup', () => { if (drag && !drag.on) drag = null; else setTimeout(() => { drag = null; }); });
$('grid').addEventListener('click', (e) => { if (drag?.on) return; const td = e.target.closest('td[data-p]'); if (td) paint(Number(td.dataset.p), Number(td.dataset.d)); });
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { const [file] = e.dataTransfer?.files ?? []; if (file) { e.preventDefault(); openOld(file); } });
showStart(true);
root.classList.add('is-ready');
