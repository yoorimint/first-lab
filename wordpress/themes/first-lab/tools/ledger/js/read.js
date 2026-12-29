// 카드사·은행 파일의 표 → 거래 줄. 회사마다 다른 열 이름을 뜻으로 맞춤 (회사별 양식은 정하지 않음: 양식이 바뀌어도 읽히게)
import { dateOf, isBlank, isDate, dayText, numberOf, textOf } from '../../excel/js/cells.js';

/** 열 이름 → 견줄 꼴: 띄어쓰기·괄호 안·기호를 뺌. '이용\n금액(원)' → '이용금액' */
const plain = (name) => String(name).normalize('NFKC').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s·:*_-]+/g, '').toLowerCase();

/** 뜻마다 열 이름. 앞에 적은 것부터 고름 */
const NAMES = {
  day: '이용일자 이용일 이용일시 이용날짜 승인일자 승인일 승인일시 거래일자 거래일 거래일시 거래날짜 사용일자 사용일 사용일시 매출일자 매출일 결제일시 결제일자 날짜 일자 일시 date 접수일자 접수일 매입일자',
  time: '이용시간 승인시간 거래시간 사용시간 시간 이용시각 거래시각 time',
  who: '이용가맹점명 이용가맹점 가맹점명 이용하신가맹점 이용하신곳 이용하신가맹점명 가맹점 이용가맹점/은행명 가맹점명/국가명 사용처 이용처 쓴곳 거래기록사항 기재내용 보낸분/받는분 받는분/보낸분 의뢰인/수취인 상대방 상대방명 거래처명 거래처 상호명 상호 상품명 내용 거래내용 이용내용 이용내역 사용내역 적요 description merchant',
  amount: '국내이용금액 이용금액 승인금액 매출금액 거래금액 사용금액 결제금액 이용원금 원화금액 매입금액 합계금액 금액 청구금액 결제원금 원금 amount',
  out: '출금액 출금금액 찾으신금액 출금 지급금액 지급액 인출금액 보내신금액 쓴돈 세지않은나간돈 지출',
  in: '입금액 입금금액 맡기신금액 입금 받으신금액 들어온돈 세지않은들어온돈 수입',
  left: '잔액 거래후잔액 거래후잔고 통장잔액 balance',
  gone: '취소금액 매입취소금액 승인취소금액',
  status: '취소여부 승인구분 승인상태 거래상태 매입상태 매출구분 상태 취소구분 승인취소구분 이용상태',
  type: '타입 입출금구분 수입/지출 구분 거래구분 거래유형 거래종류',
  approve: '승인번호 거래번호',
  split: '할부/회차 할부개월 할부개월수 할부기간 할부기간/회차 할부 일시불할부구분 이용구분 매출구분 회차 할부회차 개월',
  card: '이용카드 이용카드명 카드번호 카드명 카드 결제수단 어디서 계좌번호',
  sort: '분류 대분류 카테고리',
  trade: '업종 업종명 가맹점업종 가맹점업종명',
  note: '메모 비고 적요 거래구분 거래유형 거래내용 거래종류',
  abroad: '해외이용금액 현지이용금액 현지금액 외화금액',
};
const ROLES = Object.entries(NAMES).map(([role, names]) => [role, names.split(' ')]);

/** 제목 줄의 칸들 → { 뜻: [열 번호, …좋은 것부터] }. 같은 열이 여러 뜻을 가질 수 있음 (적요는 쓴 곳이기도 메모이기도) */
function rolesOf(names) {
  const plained = names.map(plain);
  return Object.fromEntries(ROLES.map(([role, list]) => [role, list.flatMap((want) => plained.flatMap((name, c) => (name === want ? [c] : [])))]));
}
const isHead = (roles) => roles.day.length > 0 && (roles.amount.length > 0 || roles.out.length > 0) && roles.who.length > 0;

/* ---------- 칸 읽기 ---------- */
/** '12,000원'·'-12,000'·'(12,000)'·'△12,000' → 숫자. 'USD 7.96' 처럼 다른 돈이면 null */
export function moneyOf(cell) {
  const n = numberOf(cell);
  if (n !== null && !isDate(cell)) return Math.round(n);
  const t = textOf(cell).normalize('NFKC').replace(/[\s,원₩\\]|krw/gi, '');
  const m = /^(\(|[-−–△▲])?\+?(\d+)(?:\.\d+)?\)?$/.exec(t);
  return m ? (m[1] ? -1 : 1) * Number(m[2]) : null;
}

/** 날짜 칸 → { day: '2026-12-03', time: '18:20' }. '12/03' 처럼 해가 없으면 year 를 씀 */
export function dayOf(cell, year) {
  if (isDate(cell)) { const min = Math.round((cell.v % 1) * 1440); return { day: dayText(cell.v), time: min ? clock(Math.floor(min / 60), min % 60) : '' }; }
  const t = textOf(cell).normalize('NFKC').trim();
  const long = /^(?:20)?\d{2}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}(?!\d)\s*일?|^20\d{6}(?=\D|\d{4,6}$|$)/.exec(t);
  const head = (long ?? /^\d{1,2}\s*[-./월]\s*\d{1,2}(?!\d)\s*일?/.exec(t))?.[0];
  if (!head) return null;
  const day = long ? dateOf(head)?.w ?? null : shortDay(head, year);
  return day ? { day, time: timeOf(t.slice(head.length)) } : null;
}
function shortDay(text, year) {
  const m = /^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[일.]?$/.exec(text.trim());
  return m && year ? dateOf(`${year}-${m[1]}-${m[2]}`)?.w ?? null : null;
}
const clock = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
export function timeOf(cell) {
  if (cell && typeof cell === 'object' && cell.v < 1) { const min = Math.round(cell.v * 1440); return clock(Math.floor(min / 60), min % 60); }
  const m = /(오전|오후|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{2})/i.exec(textOf(cell)) ?? /^()(\d{2})(\d{2})\d{0,2}$/.exec(textOf(cell).trim());
  if (!m || Number(m[2]) > 23 || Number(m[3]) > 59) return '';
  const h = Number(m[2]);
  return clock(/오후|pm/i.test(m[1] ?? '') && h < 12 ? h + 12 : /오전|am/i.test(m[1] ?? '') && h === 12 ? 0 : h, Number(m[3]));
}

/* ---------- 표 읽기 ---------- */
const CANCEL = /취소|반품|환불|refund|cancel/i;
const YES = /^(y|yes|예|o|○|취소)$/i;
const NOT_ROW = /^(합계|총계|소계|누계|총합계|합\s*계|총\s*계|소\s*계)/;
/** 할부 칸들 → '할부 12개월'. 일시불이면 빈 글. '12/3' 은 큰 쪽이 개월 수 (회사마다 앞뒤가 다름) */
function splitOf(cells) {
  const said = cells.map((c) => textOf(c).trim()).filter(Boolean);
  const months = Math.max(0, ...said.flatMap((t) => (/^\d{1,2}(?:\s*개월)?$|^\d{1,2}\s*\/\s*\d{1,2}$|^할부\s*\d/.test(t) ? t.match(/\d+/g).map(Number) : [])));
  if (months < 1 && !said.some((t) => /^할부/.test(t))) return '';
  return months > 1 ? `할부 ${months}개월` : '할부';
}
const wordy = (row) => row.some((c) => !isBlank(c)) && row.every((c) => isBlank(c) || (typeof c === 'string' && !/\d/.test(c)));

/** 옆이나 아래로 넓힌 칸을 채운 사본 */
function spread({ grid, merges }) {
  const out = grid.map((row) => [...row]);
  for (const [r1, c1, r2, c2] of merges) {
    if (isBlank(grid[r1]?.[c1]) || (r2 - r1 + 1) * (c2 - c1 + 1) > 2000) continue;
    for (let r = r1; r <= r2; r += 1) for (let c = c1; c <= c2; c += 1) if (out[r]) out[r][c] = grid[r1][c1];
  }
  return out;
}

/** 표 앞쪽의 '조회기간 2026.12.01 ~' 에서 해를 찾음 (날짜에 해가 없는 명세서) */
function yearIn(grid) {
  for (const row of grid.slice(0, 30)) for (const c of row) { const m = /\b(20\d{2})\s*[-./년]/.exec(isDate(c) ? dayText(c.v) : textOf(c)); if (m) return Number(m[1]); }
  return null;
}

/** 어느 카드·은행 파일인지: 파일 이름과 표 위쪽 글에서 찾음 */
export function makerOf(name, sheet) {
  const top = sheet.grid.slice(0, 12).flat().map(textOf).join(' ');
  for (const text of [name.normalize('NFC'), top]) {
    const m = /(카카오뱅크|토스뱅크|케이뱅크|(?:신한|삼성|현대|롯데|하나|우리|KB국민|국민|NH농협|농협|IBK기업|기업|BC|비씨|씨티|수협|새마을금고|신협|우체국|부산|경남|대구|iM|광주|전북|제주|SC제일)\s?(?:카드|은행|뱅크)|새마을금고|신협|우체국|뱅크샐러드|토스)/i.exec(text);
    if (m) return m[1].replace(/\s/g, '');
  }
  return name.normalize('NFC').replace(/\.[^.]+$/, '').slice(0, 20);
}

/** 시트 하나. pick: 사람이 고른 { row: 제목 줄, day, who, amount: 열 번호 } → { rows, bank: 통장인지, abroad: 다른 나라 돈이라 못 읽은 줄들의 글, odd: 날짜나 금액을 못 읽은 줄 } · 제목 줄을 못 찾으면 null */
export function readSheet(sheet, { year = null, pick = null } = {}) {
  const grid = spread(sheet);
  const thisYear = yearIn(grid) ?? year;
  const found = { rows: [], bank: false, abroad: [], odd: 0 };
  let now = pick && { ...rolesOf([]), day: [pick.day], who: [pick.who], amount: [pick.amount] }; // 지금 쓰는 제목 줄 (한 시트에 일시불·할부 표가 따로 있기도 함)
  for (let r = pick ? pick.row + 1 : 0; r < grid.length; r += 1) {
    const row = grid[r];
    const names = row.map(textOf);
    const roles = !pick && names.filter(Boolean).length > 2 ? rolesOf(names) : null;
    if (roles && isHead(roles) && !dayOf(row[roles.day[0]], thisYear)) {
      const under = grid[r + 1] ?? [];
      const twoLines = wordy(under) && !isHead(rolesOf(under.map(textOf)));
      if (twoLines) { const more = rolesOf(under.map(textOf)); for (const role of Object.keys(roles)) roles[role] = [...new Set([...roles[role], ...more[role]])]; r += 1; }
      now = { ...roles, ours: names.some((n) => plain(n) === '쓴돈') };
      continue;
    }
    if (!now) continue;
    readRow(row, now, thisYear, found);
  }
  return now ? found : null;
}

const first = (row, cols, good = (c) => !isBlank(c)) => { const c = cols.find((i) => good(row[i])); return c === undefined ? null : row[c]; };
const words = (cell) => textOf(cell).normalize('NFKC').replace(/\s+/g, ' ').trim();

function readRow(row, at, year, found) {
  const when = dayOf(first(row, at.day), year);
  const who = words(first(row, at.who, (c) => !isBlank(c) && !/^[-\d,.\s]+$/.test(textOf(c))) ?? first(row, at.who));
  if (!when) return; // 합계 줄, 안내문
  if (NOT_ROW.test(who)) return;
  const [out, into] = [moneyOf(first(row, at.out)), moneyOf(first(row, at.in))];
  const bank = at.ours ? /은행|뱅크/.test(words(first(row, at.card))) : at.left.length > 0 || (at.out.length > 0 && at.in.length > 0);
  const type = words(first(row, at.type));
  const status = words(first(row, at.status));
  const line = { day: when.day, time: when.time || timeOf(first(row, at.time)), who: who || '이름 없음', approve: words(first(row, at.approve)), card: words(first(row, at.card)), sort: words(first(row, at.sort)), trade: words(first(row, at.trade)) };
  line.note = [...new Set(at.note.map((c) => words(row[c])).filter((t) => t && t !== line.who))].join(' ');
  const split = bank ? '' : splitOf([...at.split, ...at.type].map((c) => row[c]));
  if (split && !line.note.includes('할부')) line.note = `${split} ${line.note}`.trim();
  if (at.ours) { line.from = line.card; line.card = ''; }
  if (bank) found.bank = true;
  if (at.out.length && (out || into)) { // 나간 돈과 들어온 돈 칸이 따로 있는 통장
    found.rows.push({ ...line, amount: at.ours ? out || into : Math.abs(out || into), way: out ? 'out' : 'in', bank });
    return;
  }
  const amount = moneyOf(first(row, at.amount, (c) => moneyOf(c)));
  if (amount === null || amount === 0) {
    const other = words(first(row, at.abroad, (c) => !isBlank(c) && !/^[0.]*$/.test(textOf(c))) ?? first(row, at.amount, (c) => /[a-z]{3}/i.test(textOf(c))));
    if (other) found.abroad.push(`${Number(when.day.slice(5, 7))}/${Number(when.day.slice(8))} ${line.who} ${other}`); else if (first(row, at.amount) === null && !at.out.length) found.odd += 1;
    return;
  }
  const said = /^(입금|수입|들어온)/.test(type) ? 'in' : /^(출금|지출|나간)/.test(type) ? 'out' : '';
  if (bank || said) {
    if (!bank && /^이체$/.test(type)) line.sort ||= '이체';
    found.rows.push({ ...line, amount: Math.abs(amount), way: said || (amount < 0 ? 'out' : 'in'), bank });
    return;
  }
  // 카드: 양수는 쓴 돈, 음수는 돌려받은 돈
  const gone = moneyOf(first(row, at.gone)) ?? 0;
  const off = CANCEL.test(status) || at.status.some((c) => YES.test(words(row[c]))) || (CANCEL.test(type) && !/취소\s*가능/.test(type));
  const rest = off || !gone ? amount : amount - Math.abs(gone);
  if (rest === 0) { found.rows.push({ ...line, amount, way: 'out', off: 'gone' }); return; }
  found.rows.push({ ...line, amount: rest, way: 'out', ...(off && amount > 0 ? { off: /전표|매출|환불|반품/.test(status + type) ? 'refund' : 'gone' } : {}) });
}

/* ---------- 카드 문자 붙여 넣기 ---------- */
const REST = /^(?:누적|잔액|한도|총)/;
const NAMED = /[가-힣]\*+[가-힣]*\s*(?:님)?|[가-힣]{2,4}님/g;
/** 카드 승인 문자 여러 개 → { rows, odd }. 문자에는 해가 없어서 오늘보다 뒤면 지난해로 봄 */
export function readMessages(text, today = new Date()) {
  const parts = [];
  let now = [];
  const next = () => { if (now.length) parts.push(now.join('\n')); now = []; };
  const paid = () => now.some((l) => /\d\s*원/.test(l) && !REST.test(l));
  for (const line of text.normalize('NFKC').replace(/\r/g, '').split('\n').map((l) => l.trim())) {
    if (/^\[Web발신\]/i.test(line)) { next(); if (line.length > 9) now.push(line.slice(9).trim()); continue; }
    if (paid() && (!line || /승인|취소|^\[/.test(line))) next(); // 문자끼리 바로 이어 붙인 것
    if (line) now.push(line);
  }
  next();
  const rows = [];
  let odd = 0;
  for (const part of parts) {
    const money = /(-?[\d,]*\d)\s*원/.exec(part.replace(/(?:누적|잔액|한도|총)[^\n]*/g, ''));
    const date = /(?:(20\d{2})[-./])?(\d{1,2})[/.-](\d{1,2})(?:\s*\([^)]*\))?\s*(\d{1,2}:\d{2})?/.exec(part.replace(money?.[0] ?? '', ' '));
    if (!money || !date || !/승인|사용|결제|출금|취소|입금/.test(part)) { odd += 1; continue; }
    let year = Number(date[1] ?? today.getFullYear());
    let day = dateOf(`${year}-${date[2]}-${date[3]}`)?.w;
    if (day && !date[1] && new Date(`${day}T00:00:00`) > today) { year -= 1; day = dateOf(`${year}-${date[2]}-${date[3]}`)?.w; }
    const card = /(신한|삼성|현대|롯데|하나|우리|국민|KB|BC|비씨|NH|농협|IBK|기업|씨티|카카오뱅크|토스뱅크|케이뱅크)[^\s\d(]*/i.exec(part)?.[0].replace(/승인|취소|체크|사용/g, '') ?? '';
    const names = (text) => text.replace(NAMED, '\n').replace(/일시불|할부|\d+\s*개월|\((?:체크|신용|일시불|금액|\d+)\)|해외|국내/g, '\n').split('\n').map((l) => l.replace(/^[\s,/()[\]-]+|[\s,/()[\]-]+$/g, '')).filter((l) => l && !/승인|취소|결제|사용|출금|입금|^[\d*]+$|카드$|^\[?KB\]?$/.test(l));
    const body = part.replace(/(?:누적|잔액|한도|총)[^\n]*/g, '').replace(money[0], '\n');
    const [front, back = ''] = body.split(date[0]);
    const who = names(back)[0] ?? names(front).at(-1); // 가게 이름은 날짜 바로 뒤에 옴
    if (!day || !who) { odd += 1; continue; }
    rows.push({ day, time: date[4] ? timeOf(date[4]) : '', who, amount: Math.abs(Number(money[1].replace(/,/g, ''))), way: /입금/.test(part) && !/승인/.test(part) ? 'in' : 'out', approve: '', card, sort: '', trade: '', note: /(\d+)\s*개월/.test(part) ? `할부 ${/(\d+)\s*개월/.exec(part)[1]}개월` : '', ...(/취소/.test(part) ? { off: 'gone' } : {}) });
  }
  return { rows, odd };
}
