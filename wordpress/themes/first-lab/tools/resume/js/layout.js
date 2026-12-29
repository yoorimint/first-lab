// 이력서 → A4 쪽. 자리 계산만 하고, 그리는 것은 카톡 대화 도구의 paper.js (단위 pt)
import { PAGE, wrap } from '../../chat/js/layout.js';
import { ageOf, careerMonths, period, spanText, tidyMonth, tidyPhone } from './model.js';

export const COLORS = { black: '#17191e', blue: '#1746b8', green: '#1f6f43', wine: '#8c2332' };
const INK = '#17191e';
const SOFT = '#555b66';
const LINE = '#8b919d';
const TINT = '#eef0f4';
const EDGE = 48;
const TOP = 50;
const BOTTOM = PAGE.height - 52;
const ROOM = PAGE.width - EDGE * 2;
const PHOTO = { w: 85, h: 113.4 }; // 3 × 4cm
const SIZE = 10;
/** 줄 사이를 얼마나 좁힐지. 몇 줄이 다음 쪽으로 넘칠 때만 차례로 좁혀 봄 */
const SNUG = [1, 0.93, 0.86];

export const birthLine = (birth, today) => { const age = ageOf(birth, today); return birth ? birth + (age === null ? '' : ` (만 ${age}세)`) : ''; };
/** '한 일'이 길면 회사 줄 아래에 종이 너비로 (좁은 칸에서 잘게 꺾이지 않게) */
export const isWideWork = (jobs) => jobs.some((j) => j.work.length > 60);
export const contacts = (d) => [d.name, tidyPhone(d.phone), d.email].map((t) => t.trim()).filter(Boolean).join('   ');
export const schoolName = (s, hide) => (hide ? '(블라인드)' : s.name);

/** d: toPaper() 결과. measure(글, 크기, 굵게) → 너비, image: 사진 → 쪽마다 그릴 것들 */
export function layout(d, tools) {
  const loose = build(d, tools, SNUG[0]);
  for (const snug of loose.length > 1 ? SNUG.slice(1) : []) {
    const pages = build(d, tools, snug);
    if (pages.length < loose.length) return pages;
  }
  return loose;
}

function build(d, { measure, image = null, jpeg = null, today = new Date() }, snug) {
  const TALL = 15.5 * snug;
  const PAD = 5 * snug;
  const color = COLORS[d.color] ?? COLORS.black;
  const shortName = d.name.trim().slice(0, 20); // 한 줄에 들어가야 하는 자리
  const pages = [];
  let ops;
  let y;
  const text = (t, x, base, size = SIZE, more = {}) => { if (t) ops.push({ op: 'text', text: t, x, y: base, size, color: INK, ...more, width: measure(t, size, more.bold) }); };
  const center = (t, base, size, more = {}) => text(t, (PAGE.width - measure(t, size, more.bold)) / 2, base, size, more);
  const box = (x, top, w, h, fill) => ops.push({ op: 'box', x, y: top, w, h, fill, r: 0 });
  const frame = (x, top, w, h) => { box(x, top, w, 0.6, LINE); box(x, top + h, w, 0.6, LINE); box(x, top, 0.6, h, LINE); box(x + w, top, 0.6, h + 0.6, LINE); };
  const lines = (t, w, size = SIZE, bold = false) => wrap(String(t ?? ''), w, (s) => measure(s, size, bold)).map((l) => l.trimEnd());
  const turn = () => { ops = []; pages.push(ops); y = TOP; };
  const need = (h) => { if (y + h > BOTTOM && y > TOP) turn(); };
  const photo = (x, top) => { if (image) ops.push({ op: 'photo', image, jpeg, x, y: top, w: PHOTO.w, h: PHOTO.h }); };

  /** 표의 한 줄. 한 쪽보다 긴 칸은 다음 쪽으로 이어 그림 */
  function row(cells, { x = EDGE, head = null } = {}) {
    const all = cells.map((c) => lines(c.text, c.w - 11, SIZE, c.bold));
    const most = Math.max(...all.map((l) => l.length));
    for (let at = 0; at < most;) {
      let fits = Math.floor((BOTTOM - y - PAD * 2) / TALL);
      if (fits < Math.min(most - at, 3)) { turn(); if (head) row(head); fits = Math.floor((BOTTOM - y - PAD * 2) / TALL); }
      const n = Math.min(most - at, fits);
      const h = n * TALL + PAD * 2;
      let left = x;
      cells.forEach((c, i) => {
        if (c.tint) box(left, y, c.w, h, TINT);
        frame(left, y, c.w, h);
        const shown = all[i].slice(at, at + n);
        const down = c.tall ? 0 : ((n - shown.length) * TALL) / 2; // 짧은 칸은 가운데
        shown.forEach((l, k) => { const w = measure(l, SIZE, c.bold); text(l, c.center ? left + (c.w - w) / 2 : left + 6, y + PAD + down + TALL * (k + 0.72), SIZE, { bold: c.bold }); });
        left += c.w;
      });
      y += h;
      at += n;
    }
  }
  const heading = (t, note = '') => {
    need(70); // 제목만 쪽 끝에 남지 않게
    if (d.look === 'table') { y += 16 * snug; text(t, EDGE, y + 11, 11.5, { bold: true, color }); if (note) text(note, EDGE + measure(t, 11.5, true) + 8, y + 11, 9.5, { color: SOFT }); y += 18; return; }
    y += 20 * snug; text(t, EDGE, y + 11, 13, { bold: true, color }); if (note) text(note, EDGE + measure(t, 13, true) + 8, y + 11, 9.5, { color: SOFT });
    y += 18; box(EDGE, y, ROOM, 1.2, color); y += 8;
  };
  /** 표: columns [[제목, 너비, 값, 꾸밈]] */
  const grid = (columns, rows, under = () => '') => {
    const head = columns.map(([name, w]) => ({ text: name, w, bold: true, tint: true, center: true }));
    need(60);
    row(head);
    for (const r of rows) {
      const more = under(r).trim();
      if (more) need(TALL * 2 + PAD * 4);
      row(columns.map(([, w, value, look]) => ({ text: value(r), w, ...look })), { head });
      if (more) row([{ text: more, w: ROOM, tall: true }]);
    }
  };
  /** 왼쪽에 날짜, 오른쪽에 굵은 이름과 설명 */
  const DAY = 116;
  const entry = (when, name, side, body = '') => {
    const x = EDGE + DAY;
    const w = ROOM - DAY;
    const names = lines([name, side].filter(Boolean).join(' · '), w, 11, true);
    need(names.length * 17 + (body ? TALL : 0) + 4);
    text(when, EDGE, y + 12, SIZE, { color: SOFT });
    if (names.length === 1 && name && side) { text(name, x, y + 12, 11, { bold: true }); text(side, x + measure(name, 11, true) + 8, y + 12, SIZE, { color: SOFT }); y += 17; } else for (const l of names) { text(l, x, y + 12, 11, { bold: true }); y += 17; }
    if (body.trim()) for (const l of lines(body, w)) { need(TALL); text(l, x, y + 11, SIZE); y += TALL; }
    y += 7;
  };
  const months = careerMonths(d.jobs, today);
  const career = months ? `총 ${spanText(months)}` : '';
  const stateOf = (s) => s.state;

  function tableLook() {
    center('이 력 서', y + 22, 24, { bold: true });
    y += 44;
    const top = y;
    const x = image ? EDGE + PHOTO.w + 10 : EDGE;
    const w = ROOM - (x - EDGE);
    photo(EDGE, top);
    const facts = [['이름', d.name], ['생년월일', birthLine(d.birth, today)], ['휴대폰', d.phone], ['이메일', d.email], ['주소', d.address], ['지원 분야', d.goal], ['병역', d.army]].filter(([, v]) => v.trim());
    for (const [name, value] of facts) row([{ text: name, w: 70, bold: true, tint: true, center: true }, { text: value, w: w - 70 }], { x });
    if (image) y = Math.max(y, top + PHOTO.h);
    if (d.schools.length) { heading('학력'); 
      const hasMajor = d.schools.some((s) => s.major.trim()); // 고등학교만 적으면 전공 칸이 필요 없음
      grid([['기간', 120, period, { center: true }], ['학교', hasMajor ? 160 : ROOM - 190, (s) => schoolName(s, d.hide)], ...(hasMajor ? [['전공', ROOM - 350, (s) => s.major]] : []), ['구분', 70, stateOf, { center: true }]], d.schools);
    }
    if (d.jobs.length) { heading('경력', career); 
      if (isWideWork(d.jobs)) grid([['기간', 120, period, { center: true }], ['회사', 190, (j) => j.name], ['부서·직위', ROOM - 310, (j) => j.role]], d.jobs, (j) => j.work);
      else grid([['기간', 120, period, { center: true }], ['회사', 110, (j) => j.name], ['부서·직위', 90, (j) => j.role], ['한 일', ROOM - 320, (j) => j.work, { tall: true }]], d.jobs);
    }
    if (d.papers.length) { heading('자격증·어학'); grid([['취득일', 120, (p) => tidyMonth(p.date), { center: true }], ['이름', ROOM - 290, (p) => p.name], ['발급 기관·점수', 170, (p) => p.by]], d.papers); }
    if (d.others.length) { heading('교육·활동·수상'); grid([['기간', 120, period, { center: true }], ['이름', 150, (o) => o.name], ['내용', ROOM - 270, (o) => o.work, { tall: true }]], d.others); }
    if (d.about.trim()) { heading('소개·기술'); row([{ text: d.about.trim(), w: ROOM, tall: true }]); }
  }
  function plainLook() {
    const top = y;
    const room = ROOM - (image ? PHOTO.w + 16 : 0);
    photo(PAGE.width - EDGE - PHOTO.w, top);
    for (const l of lines(d.name || '이름', room, 26, true)) { text(l, EDGE, y + 26, 26, { bold: true }); y += 34; }
    for (const l of lines(d.goal, room, 12.5)) if (l) { text(l, EDGE, y + 14, 12.5, { color }); y += 20; }
    y += 6;
    for (const [name, value] of [['휴대폰', d.phone], ['이메일', d.email], ['생년월일', birthLine(d.birth, today)], ['주소', d.address], ['병역', d.army]]) {
      if (!value.trim()) continue;
      text(name, EDGE, y + 11, SIZE, { color: SOFT });
      for (const l of lines(value, room - 58)) { text(l, EDGE + 58, y + 11, SIZE); y += TALL; }
    }
    if (image) y = Math.max(y, top + PHOTO.h);
    if (d.about.trim()) { heading('소개·기술'); for (const l of lines(d.about.trim(), ROOM)) { need(TALL); text(l, EDGE, y + 11, SIZE); y += TALL; } }
    if (d.jobs.length) { heading('경력', career); for (const j of d.jobs) entry(period(j), j.name, j.role, j.work); }
    if (d.schools.length) { heading('학력'); for (const s of d.schools) entry(period(s), schoolName(s, d.hide), [s.major, s.state].filter(Boolean).join(' · ')); }
    if (d.papers.length) { heading('자격증·어학'); for (const p of d.papers) entry(tidyMonth(p.date), p.name, p.by); }
    if (d.others.length) { heading('교육·활동·수상'); for (const o of d.others) entry(period(o), o.name, '', o.work); }
  }
  /** 맨 아래 날짜와 이름 */
  function signature() {
    if (!d.sign) return;
    need(97 * snug);
    y += 26 * snug;
    center('위에 적은 내용은 사실과 다름이 없습니다.', y + 11, 10.5); y += 26 * snug;
    center(`${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`, y + 11, 10.5); y += 24 * snug;
    const who = `지원자  ${shortName}  (서명)`;
    text(who, PAGE.width - EDGE - measure(who, 11), y + 11, 11);
    y += 16;
  }
  function essays() {
    turn();
    if (d.look === 'table') { center('자 기 소 개 서', y + 20, 21, { bold: true }); y += 46; } else { text('자기소개서', EDGE, y + 20, 20, { bold: true }); y += 34; box(EDGE, y, ROOM, 1.2, color); y += 14; }
    if (!d.resume) { // 자기소개서만 낼 때는 누가 어디에 내는 것인지
      for (const l of [contacts(d), d.goal.trim()].flatMap((t) => lines(t, ROOM)).filter(Boolean)) { text(l, EDGE, y + 10, SIZE, { color: SOFT }); y += 15; }
      y += 12;
    }
    for (const e of d.essays) {
      const asks = lines(e.ask.trim(), ROOM, 12, true).filter(Boolean);
      need(asks.length * 18 + 44);
      for (const l of asks) { text(l, EDGE, y + 13, 12, { bold: true, color }); y += 18; }
      y += 4;
      for (const l of lines(e.text.trim(), ROOM, 10.5)) { need(18 * snug); text(l, EDGE, y + 12, 10.5); y += 18 * snug; }
      y += 18;
    }
  }

  if (d.resume) { turn(); if (d.look === 'table') tableLook(); else plainLook(); signature(); }
  pages.essayAt = pages.length; // 자기소개서가 시작하는 쪽
  if (d.essays.length || !d.resume) essays();
  if (pages.length > 1) pages.forEach((page, i) => { ops = page; center([shortName, `${i + 1} / ${pages.length}`].filter(Boolean).join('   '), PAGE.height - 26, 8.5, { color: SOFT }); });
  return pages;
}
