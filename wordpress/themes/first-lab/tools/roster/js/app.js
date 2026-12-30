// 근무표 자동 짜기 화면. 달력 days.js, 규칙 rules.js, 짜기 solve.js(worker.js), 쓰던 표 읽기 read.js, 저장 paper.js·write.js
import { firstLook, makePdf, measurer } from '../../chat/js/paper.js';
import { openFile } from '../../excel/js/libs.js';
import { zip } from '../../pdf/js/office.js';
import { safeName } from '../../pdf/js/output.js';
import { askOptions, askPassword, busy, progress, setupUi, showResult, toast } from '../../pdf/js/ui.js';
import { monthDays, moveMonth, WEEK } from './days.js';
import * as shelf from './keep.js';
import { hueOf, HUES } from './look.js';
import { CARD, cardOf, tablePages, WIDE } from './paper.js';
import { readNames, readRoster, readShift, readShifts } from './read.js';
import { canOf, check, countDay, countRow, isNight, isWork, KINDS, LEAVE, needOf, OFF, offGoal, TAIL } from './rules.js';
import { supply } from './solve.js';
import { toIcs, toXlsx } from './write.js';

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
let seed = 1;

/* ---------- 지금 달 ---------- */
const keyOf = ({ year, month }) => `${year}-${String(month).padStart(2, '0')}`;
const month = () => team.months[keyOf(team.plan)];
/** 짜기와 검사에 넘기는 것: 이번 달에만 정한 것과 지난달 끝까지 합침 */
function planNow() {
  const { plan, months } = team;
  const before = months[keyOf(moveMonth(plan, -1))];
  const tailOf = (person, p) => (before?.names[p] === person.name ? before.rows[p] : before?.rows[before.names.indexOf(person.name)])?.slice(-TAIL).filter(Boolean) ?? person.tail ?? [];
  return { ...plan, special: month().special, people: plan.people.map((person, p) => ({ ...person, tail: tailOf(person, p) })) };
}
/** 달을 펼침. 사람이 바뀌었으면 이름으로 줄을 맞춤 */
function openMonth() {
  const { plan, months } = team;
  const old = months[keyOf(plan)];
  days = monthDays(plan.year, plan.month, old?.flips);
  const names = plan.people.map(({ name }) => name);
  const rowOf = (list, name, blank) => list?.[old.names.indexOf(name)]?.slice(0, days.length) ?? days.map(() => blank);
  months[keyOf(plan)] = { rows: names.map((name) => rowOf(old?.rows, name, '')), locks: names.map((name) => rowOf(old?.locks, name, false)), flips: old?.flips ?? {}, special: old?.special ?? {}, names };
  picked = null;
}
const isMade = () => month().rows.every((row) => row.every(Boolean));

/* ---------- 되돌리기와 넣어 두기 ---------- */
function remember() { past.push(JSON.stringify(team)); if (past.length > 40) past.shift(); $('undo').disabled = false; }
function undo() { if (!past.length) return; team = JSON.parse(past.pop()); $('undo').disabled = !past.length; openMonth(); draw(); }
function store() { if (!team.isExample) shelf.save(team); }
/** 바꾸고 다시 그림. 열어 둔 달의 표도 새 사람·새 근무에 맞춤 */
function change(act) { remember(); act(); openMonth(); draw(); }

/* ---------- 그리기 ---------- */
const title = () => `${team.plan.title ? `${team.plan.title} ` : ''}${team.plan.year}년 ${team.plan.month}월 근무표`;
const hasOwnNeed = () => Object.keys(team.plan.weekly ?? {}).length + Object.keys(month().special).length > 0;
const list = (items) => items.filter(Boolean).join(' · ');
function draw() {
  const { plan } = team;
  const now = planNow();
  const { rows, locks } = month();
  const bads = check(now, rows, days);
  $('monthName').textContent = `${plan.year}년 ${plan.month}월`;
  const cant = plan.people.filter(({ not }) => not?.length).length;
  $('sayPeople').textContent = list([`${plan.people.length}명`, cant && `근무를 가리는 사람 ${cant}명`, team.isExample && '예시']);
  $('sayNeed').textContent = ['평일', '빨간 날'].map((text, red) => `${text} ${plan.shifts.map(({ code }) => `${code}${plan.need[code][red]}`).join(' ')}`).join(' · ') + (hasOwnNeed() ? ' · 따로 정한 날 있음' : '');
  const goal = offGoal({ ...now }, {}, days);
  $('sayRules').textContent = list([!plan.rules.isDuty && `이어서 ${plan.rules.run}일까지`, plan.rules.nights > 1 && `밤 ${plan.rules.nights}번까지`, plan.rules.rest > 0 && `${plan.rules.isDuty ? '당직' : '밤'} 뒤 ${plan.rules.rest}일 쉼`, goal !== null && `한 달 ${goal}일 쉼`, plan.rules.chief && '책임자 한 명씩']);
  $('sayShifts').textContent = plan.shifts.map(({ code, start, end }) => `${code} ${start}~${end}`).join(', ');
  const { need, have } = supply(now, days);
  const lacks = need > have;
  $('lack').hidden = !lacks;
  if (lacks) $('lack').textContent = `한 달에 필요한 근무는 ${need}번인데 지금 사람으로는 ${have}번까지예요. ${Math.ceil((need - have) / Math.max(1, have / plan.people.length))}명쯤 모자라니, 필요한 사람 수나 쉬는 날을 줄여야 빈 곳이 없어요.`;
  $('tip').textContent = isMade() ? '바꾸고 싶은 칸은 직접 고치거나, 맞바꾸기로 같은 날의 두 사람을 차례로 누르세요. 손댄 칸은 다시 짜도 그대로예요.' : '쉬는 날 신청처럼 미리 정해진 것이 있으면 아래에서 골라 표에 칠하세요. 없으면 바로 짜도 돼요.';
  drawBrushes();
  drawGrid(now, rows, locks, bads);
  drawBads(bads);
  $('go').textContent = isMade() ? '저장하기' : '자동으로 짜기';
  $('again').hidden = !isMade();
  store();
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
  const sums = [...shifts.map(({ code }) => code), OFF];
  const dayHead = (day, d) => {
    const el = make('th', { scope: 'col', className: day.holiday || day.week === 0 ? 'is-red' : day.isRed ? 'is-red is-sat' : '' }, make('button', { type: 'button', ariaLabel: `${day.day}일 ${WEEK[day.week]}요일${day.holiday ? ` ${day.holiday}` : ''} 바꾸기`, title: day.holiday, onclick: () => setDay(d) }, String(day.day), make('small', { textContent: WEEK[day.week] })));
    return el;
  };
  const cell = (value, p, d) => {
    const { back, text } = hueOf(value, shifts, OFF);
    const el = make('td', {}, make('button', { type: 'button', textContent: value, ariaLabel: `${people[p].name} ${d + 1}일 ${value || '비어 있음'}` }));
    el.classList.toggle('is-rest', !isWork(value, shifts));
    el.classList.toggle('is-fixed', locks[p][d] && Boolean(value));
    el.classList.toggle('is-bad', marks.has(`${p}/${d}`));
    el.classList.toggle('is-picked', picked?.p === p && picked?.d === d);
    Object.assign(el.style, { background: value === OFF && days[d].isRed ? '#fdf6f5' : back, color: text });
    Object.assign(el.dataset, { p, d });
    return el;
  };
  const { scrollLeft, scrollTop } = $('sheet');
  $('grid').replaceChildren(
    make('thead', {}, make('tr', {}, make('th', { scope: 'col', textContent: '이름' }), ...days.map(dayHead), ...sums.map((code) => make('th', { scope: 'col', className: 'rs-sum', textContent: code })))),
    make('tbody', {}, ...people.map((person, p) => {
      const count = countRow(rows[p], now, days);
      return make('tr', {}, make('th', { scope: 'row' }, make('button', { type: 'button', textContent: person.chief && now.rules.chief ? `${person.name} ★` : person.name, ariaLabel: `${person.name} 고치기`, onclick: () => setPerson(p) })), ...rows[p].map((value, d) => cell(value, p, d)), ...sums.map((code) => make('td', { className: 'rs-sum', textContent: code === OFF ? count.off : count.by[code] })));
    })),
    make('tfoot', {}, ...shifts.map(({ code, name }) => make('tr', {}, make('th', { scope: 'row', textContent: name }), ...days.map((day, d) => { const n = countDay(rows, d, code); const need = needOf(now, day, code); return make('td', { textContent: `${n}`, title: `필요한 사람 ${need}명`, className: rows.every((row) => row[d]) && n < need ? 'is-short' : '' }); }), ...sums.map(() => make('td', { className: 'rs-sum' }))))),
  );
  Object.assign($('sheet'), { scrollLeft, scrollTop });
}
const MOST_BADS = 12;
function drawBads(bads) {
  $('bads').hidden = !isMade() && !bads.length;
  if (!bads.length) { $('bads').replaceChildren(make('h2', { textContent: '규칙을 모두 지켰어요' })); return; }
  const show = ({ text, p, d }) => make('li', {}, make('button', { type: 'button', textContent: text, onclick: () => seek(p, d) }));
  $('bads').replaceChildren(make('h2', { textContent: `살펴볼 곳 ${bads.length}가지` }), make('ul', {}, ...bads.slice(0, MOST_BADS).map(show)), ...(bads.length > MOST_BADS ? [make('p', { className: 'rs-say', textContent: `이 밖에 ${bads.length - MOST_BADS}가지가 더 있어요. 위의 것부터 고치면 같이 줄어요.` })] : []));
}
/** 살펴볼 칸으로 옮겨 가기 */
function seek(p, d) {
  const el = d < 0 ? $('grid').tBodies[0].rows[p].cells[0] : ($('grid').tBodies[0].rows[Math.max(0, p)].cells[d + 1]);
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
function setPeople() {
  const { plan } = team;
  askOptions({
    name: '일하는 사람', button: '이대로 하기', hint: '한 사람의 사정(밤 근무 안 함, 늘 쉬는 요일)은 표에서 그 이름을 눌러 정해요.',
    fields: [nameField(team.isExample ? '' : plan.people.map(({ name }) => name).join('\n')), { name: 'title', label: '병동·가게 이름 (안 적어도 돼요)', type: 'text', start: plan.title ?? '', placeholder: '예: 내과병동' }],
  }, ({ names, title: text }) => change(() => { plan.people = peopleOf(names, plan.people); plan.title = text.trim(); if (team.isExample) { team.isExample = false; team.months = {}; } }));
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
      { name: 'week', label: '늘 쉬는 요일', type: 'text', start: weekText, placeholder: '예: 수, 일' },
      ...(plan.rules.isDuty ? [] : [{ name: 'offs', label: '한 달에 쉬는 날 (비우면 모두 같게)', type: 'text', start: person.offs ?? '', placeholder: String(offGoal(plan, {}, days)), check: (text) => (text.trim() && whole(text) === null ? '숫자만 적어 주세요' : '') }]),
      { name: 'tail', label: '지난달 마지막 며칠', type: 'text', start: (person.tail ?? []).join(' '), placeholder: `예: ${shifts.at(-1).code} ${shifts.at(-1).code} ${OFF}` },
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
      name, chief: v.chief, weekOff, offs: whole(v.offs ?? '') ?? undefined, tail: v.tail.trim() ? v.tail.trim().split(/[\s,]+/).slice(-TAIL) : undefined,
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
  askOptions({
    name: '지킬 규칙', button: '이대로 하기', hint: '쉬고 다시 나올 때까지 11시간이 안 되는 순서(이브닝 다음 날 데이 같은 것)는 늘 피해요.',
    fields: [
      ...(rules.isDuty ? [] : [{ name: 'run', label: '이어서 일하는 날 (최대)', type: 'number', start: rules.run, check: (n) => (n >= 1 && n <= 31 ? '' : '1부터 31까지 적어 주세요') }]),
      ...(hasNight && !rules.isDuty ? [{ name: 'nights', label: '밤 근무 이어서 (최대)', type: 'number', start: rules.nights, check: (n) => (n >= 1 && n <= 31 ? '' : '1부터 31까지 적어 주세요') }] : []),
      ...(hasNight ? [{ name: 'rest', label: `${rules.isDuty ? '당직' : '밤 근무'} 뒤 쉬는 날 (최소)`, type: 'number', start: rules.rest, check: (n) => (n >= 0 && n <= 7 ? '' : '0부터 7까지 적어 주세요') }] : []),
      ...(rules.isDuty ? [] : [
        { name: 'offs', label: '한 달에 쉬는 날 (비우면 빨간 날 수대로)', type: 'text', start: rules.offs ?? '', placeholder: String(days.filter(({ isRed }) => isRed).length), check: (text) => (text.trim() && (whole(text) === null || whole(text) > days.length) ? '숫자만 적어 주세요' : '') },
        { name: 'fill', label: '사람이 남으면', type: 'select', start: rules.fill, options: [['', '더 쉬게 하기'], ...shifts.map(({ code, name }) => [code, `평일 ${name}에 더 넣기`])] },
      ]),
      { name: 'chief', label: '근무마다 책임자가 한 명은 있게', type: 'check', start: Boolean(rules.chief) },
    ],
  }, (v) => {
    change(() => { for (const key of ['run', 'nights', 'rest', 'fill']) if (v[key] !== undefined) rules[key] = v[key]; if (v.offs !== undefined) rules.offs = whole(v.offs) ?? undefined; rules.chief = v.chief; });
    if (v.chief && !team.plan.people.some(({ chief }) => chief)) toast('누가 책임자인지 표에서 이름을 눌러 정해 주세요', false, 7000);
  });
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
  askOptions({
    name: '근무 시간', button: '이대로 하기', hint: '한 줄에 하나씩, 표에 적을 글자·이름·시간 차례로 적어요. 줄을 더하면 근무가 늘어나요.',
    fields: [{ name: 'text', label: '근무', type: 'area', start: plan.shifts.map(lineOf).join('\n'), need: '근무를 한 줄은 적어 주세요', check: (text) => {
      const all = read(text);
      if (all.some((one) => !one)) return "'D 데이 07:00~15:00' 모양으로 적어 주세요";
      if (all.length > 6) return '근무는 여섯 가지까지 돼요';
      const codes = all.map(({ code }) => code);
      return new Set(codes).size < codes.length || codes.some((code) => [OFF, LEAVE].includes(code)) ? '표에 적을 글자는 서로 달라야 해요' : '';
    } }],
  }, ({ text }) => change(() => {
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
    if (plan.shifts.some(isNight)) plan.rules.nights ||= 3;
    plan.shifts.forEach((one) => { delete one.was; });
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
  const fixed = rows.map((row, p) => row.map((value, d) => (isKept(p, d) ? value : plan.people[p].weekOff?.includes(days[d].week) ? OFF : '')));
  if (fixed.every((row) => row.every(Boolean))) { toast('모든 칸이 정해져 있어요. 다시 짤 칸을 지우기로 비워 주세요'); return; }
  seed = isAgain ? seed + 1 : 1;
  const done = await busy(`${plan.people.length}명의 한 달을 짜는 중`, () => run({ plan, days, fixed, seed }), { stop: () => worker?.stop() });
  if (!done) return;
  remember();
  month().rows = done.rows;
  brush = SWAP;
  draw();
  const bads = check(planNow(), done.rows, days);
  toast(bads.length ? `다 짰어요. 살펴볼 곳이 ${bads.length}가지 있어요` : '규칙을 모두 지켜서 짰어요');
  $('sheet').scrollIntoView({ block: 'start' });
}

/* ---------- 저장 ---------- */
const SAVES = [['xlsx', '엑셀 파일'], ['png', '그림 한 장 (카톡방에 올리기)'], ['pdf', 'PDF (인쇄하기)'], ['cards', '사람마다 달력 그림'], ['ics', '사람마다 휴대폰 달력에 넣는 파일']];
function saveAs() {
  askOptions({ name: '무엇으로 저장할까요?', button: '저장하기', fields: [{ name: 'kind', label: '종류', type: 'radio', options: SAVES, start: hasTouch ? 'png' : 'xlsx' }] }, async ({ kind }) => {
    const file = await busy('만드는 중', () => fileOf(kind));
    if (file) showResult([file], { save: true });
  });
}
async function fileOf(kind) {
  const plan = planNow();
  const { rows } = month();
  const name = safeName(title());
  const all = { title: title(), plan, rows, days };
  if (kind === 'xlsx') return { name: `${name}.xlsx`, blob: new Blob([await toXlsx(all)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
  const measure = measurer();
  if (kind === 'pdf') { const pages = tablePages(all, measure); return { name: `${name}.pdf`, blob: await makePdf(pages, title(), () => true, { page: WIDE }), look: await firstLook(pages, WIDE) }; }
  if (kind === 'png') {
    const pages = tablePages(all, measure);
    const pieces = await Promise.all(pages.map(async (ops, i) => ({ name: `${name}${pages.length > 1 ? `_${i + 1}` : ''}.png`, blob: await firstLook([ops], WIDE, 2.4) })));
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
  return bundle(`${name}_한_명씩`, pieces);
}
async function bundle(name, pieces) {
  if (pieces.length < 2) return pieces[0];
  const files = await Promise.all(pieces.map(async (one) => [one.name, new Uint8Array(await one.blob.arrayBuffer())]));
  return { name: `${name}.zip`, blob: new Blob([await zip(Object.fromEntries(files))], { type: 'application/zip' }), pieces };
}

/* ---------- 시작 ---------- */
const nextMonth = () => { const now = new Date(); return moveMonth({ year: now.getFullYear(), month: now.getMonth() + 1 }, 1); };
/** 해가 안 적힌 달은 다음 달에서 가장 가까운 해로 */
const nearYear = (m) => { const { year, month: now } = nextMonth(); return year + (m - now > 6 ? -1 : now - m > 6 ? 1 : 0); };
function begin(kind, people, more = {}) {
  const { shifts, need, rules } = structuredClone(KINDS[kind]);
  past = [];
  $('undo').disabled = true;
  team = { plan: { kind, title: '', ...nextMonth(), shifts, need, weekly: {}, rules, people, ...more.plan }, months: more.months ?? {}, isExample: Boolean(more.isExample) };
  brush = OFF;
  enter();
}
function enter() {
  openMonth();
  if (isMade()) brush = SWAP;
  showStart(false);
  draw();
}
function showStart(isHome) {
  $('start').hidden = !isHome;
  $('work').hidden = $('bar').hidden = isHome;
  $('why').hidden = true;
  const kept = team ?? shelf.load();
  $('goOn').hidden = !kept;
  if (kept) $('goOn').textContent = `${kept.plan.title || kept.plan.people[0].name} ${kept.plan.month}월 근무표 이어서 하기`;
  root.scrollIntoView();
}
function askNew(kind) {
  const { name, shifts, need } = KINDS[kind];
  askOptions({
    name: `${name} 근무표`, button: '표 만들기', hint: '나머지 규칙은 다음 화면에서 바꿀 수 있어요.',
    fields: [nameField(''), ...shifts.map((one, i) => ({ name: `n${i}`, label: `하루에 ${one.name} 몇 명`, type: 'number', start: need[one.code][0], check: count })), { name: 'same', label: '토·일·공휴일에도 같은 수로', type: 'check', start: shifts.every(({ code }) => need[code][0] === need[code][1]) }],
  }, (v) => begin(kind, peopleOf(v.names), { plan: { need: Object.fromEntries(shifts.map(({ code }, i) => [code, [v[`n${i}`], v.same ? v[`n${i}`] : Math.min(v[`n${i}`], need[code][1])]])) } }));
}
function showExample() { begin('three', NAMES.map((name, i) => ({ name, chief: i % 3 === 0 })), { isExample: true }); const { rows, locks } = month(); [[1, 5], [1, 6], [4, 12], [4, 13], [8, 20]].forEach(([p, d]) => { rows[p][d] = OFF; locks[p][d] = true; }); draw(); }
async function openOld(file) {
  if (!file) return;
  $('why').hidden = true;
  const book = await busy('근무표를 읽는 중', () => openFile(file, askPassword));
  if (!book) return;
  const kindOf = (grid) => { const words = grid.flat().map((cell) => String(cell ?? '').trim()); return words.some((w) => /^(?:N|나이트)$/i.test(w)) ? 'three' : words.some((w) => /^(?:야|야간)$/.test(w)) ? 'two' : words.some((w) => /^당직?$/.test(w)) ? 'duty' : words.some((w) => /^(?:마|마감|오픈)$/.test(w)) ? 'shop' : 'three'; };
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
    begin(kind, names.map((name) => ({ name })), { plan: { ...(how === 'next' ? moveMonth(old, 1) : old), shifts, need: needIn(rows, old, shifts) }, months: { [keyOf(old)]: { rows, locks: rows.map((row) => row.map(() => false)), flips: {}, special: {}, names } } });
  });
}
/** 쓰던 표에서 하루에 몇 명씩 나왔는지 (가운데 값) */
function needIn(rows, { year, month: m }, shifts) {
  const all = monthDays(year, m);
  const middle = (list) => (list.length ? list.sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] : 0);
  return Object.fromEntries(shifts.map(({ code }) => [code, [false, true].map((red) => middle(all.flatMap((day, d) => (day.isRed === red ? [countDay(rows, d, code)] : []))))]));
}
function turnMonth(by) { remember(); Object.assign(team.plan, moveMonth(team.plan, by)); openMonth(); brush = isMade() ? SWAP : OFF; draw(); }

/* ---------- 켜기 ---------- */
setupUi({});
$('kinds').append(...Object.entries(KINDS).map(([kind, { name, note }]) => make('button', { type: 'button', onclick: () => askNew(kind) }, name, make('small', { textContent: note }))));
$('goOn').addEventListener('click', () => { team ??= shelf.load(); enter(); });
$('example').addEventListener('click', showExample);
$('openOld').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const [file] = e.target.files; e.target.value = ''; openOld(file); });
for (const [id, act] of Object.entries({ before: () => turnMonth(-1), after: () => turnMonth(1), setPeople, setNeed, setRules, setShifts, undo, home: () => showStart(true), again: () => makeOne(true), go: () => (isMade() ? saveAs() : makeOne(false)) })) $(id).addEventListener('click', act);
$('grid').addEventListener('click', (e) => { const td = e.target.closest('td[data-p]'); if (td) paint(Number(td.dataset.p), Number(td.dataset.d)); });
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { const [file] = e.dataTransfer?.files ?? []; if (file) { e.preventDefault(); openOld(file); } });
showStart(true);
root.classList.add('is-ready');
