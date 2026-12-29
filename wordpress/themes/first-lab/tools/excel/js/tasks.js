// 표로 하는 일. 모두 { cols, rows } 를 받아 { cols, rows, marks, … } 를 돌려줌 (받은 표는 고치지 않음)
// marks: Map(줄 번호 → 노란 칸 번호들). 줄 전체면 'all'
import { cellOf, dateOf, isBlank, isDate, keyOf, numberOf, phoneOf, textOf } from './cells.js';
import { same } from './table.js';

const uniq = (list) => [...new Set(list)];

/* ---------- 합치기 ---------- */
/** 이름은 달라도 같은 뜻으로 자주 쓰는 열 */
const ALIKE = ['이름 성명 성함', '전화번호 연락처 휴대폰 핸드폰 휴대전화 전화 휴대폰번호 핸드폰번호', '주소 거주지 배송지 배송지주소', '날짜 일자 거래일 거래일자 거래날짜', '금액 합계금액 총금액', '수량 개수 갯수', '비고 메모 참고', '상품명 품명 제품명 품목 품목명', '거래처 거래처명 상호 상호명 업체명 업체', '생년월일 생일', '이메일 메일 e-mail email 이메일주소', '단가 가격', '부서 부서명 소속'].map((words) => words.split(' '));
const meaning = (name) => ALIKE.findIndex((words) => words.includes(same(name)));

/** 같은 내용으로 보이는데 이름만 다른 열 → [{ from, to }]. 뜻이 같은 말이거나 '판매금액'·'금액'처럼 한쪽이 다른 쪽에 들어 있을 때. 한 표에 둘 다 있으면 다른 열로 봄 */
export function alike(tables) {
  const names = uniq(tables.flatMap((t) => t.cols.map(same)));
  const label = (key) => tables.flatMap((t) => t.cols).find((c) => same(c) === key);
  const out = [];
  const keys = tables.map((t) => new Set(t.cols.map(same)));
  const used = new Set();
  for (const [i, a] of names.entries()) {
    const free = names.slice(0, i).filter((n) => !used.has(n) && !keys.some((k) => k.has(a) && k.has(n)));
    const b = free.find((n) => meaning(n) >= 0 && meaning(n) === meaning(a)) ?? free.find((n) => Math.min(a.length, n.length) > 1 && (a.includes(n) || n.includes(a)));
    if (b) { used.add(a); out.push({ from: label(a), to: label(b) }); }
  }
  return out;
}

/** { 원래 이름: 새 이름 } → 이름을 바꿔 주는 함수 */
export function renamer(rename = {}) {
  const to = new Map(Object.entries(rename).map(([from, name]) => [same(from), name]));
  return (c) => to.get(same(c)) ?? c;
}

/** tables: [{ name, cols, rows }], source: 어느 파일인지 적는 열 이름(없으면 안 적음), rename: { 원래 이름: 새 이름 }. 이름이 같아지면 한 열로 모음 */
export function join(tables, { source = '', rename } = {}) {
  const name = renamer(rename);
  const cols = source ? [name(source)] : [];
  const place = new Map(cols.map((c, i) => [same(c), i]));
  const spots = tables.map((t) => {
    const taken = []; // [자리, 이 표의 열 번호]
    return t.cols.map((c, n) => {
      let title = name(c);
      const clash = (p) => p === 0 && source ? true : taken.some(([q, m]) => q === p && t.rows.some((r) => !isBlank(r[m]) && !isBlank(r[n]))); // 한 줄에 값이 둘 다 있으면 합칠 수 없음
      for (let k = 2; place.has(same(title)) && clash(place.get(same(title))); k++) title = `${name(c)} (${k})`;
      if (!place.has(same(title))) { place.set(same(title), cols.length); cols.push(title); }
      taken.push([place.get(same(title)), n]);
      return place.get(same(title));
    });
  });
  const rows = [];
  for (const [i, t] of tables.entries()) {
    for (const row of t.rows) {
      const out = Array(cols.length).fill(null);
      if (source) out[0] = t.name;
      row.forEach((cell, c) => { if (!isBlank(cell)) out[spots[i][c]] = cell; });
      rows.push(out);
    }
  }
  const missing = cols.slice(source ? 1 : 0).map((c) => ({ col: c, files: tables.filter((t) => !t.cols.some((x) => same(name(x)) === same(c))).map((t) => t.name) })).filter(({ files }) => files.length);
  return { cols, rows, missing };
}

/* ---------- 나누기 ---------- */
export const BLANK = '(빈칸)';
/** by: 열 번호, 또는 every: 몇 줄마다 → [{ name, cols, rows }]. 처음 나온 차례대로 */
export function split({ cols, rows }, { by, every }) {
  if (every) return Array.from({ length: Math.ceil(rows.length / every) }, (_, i) => ({ name: `${i + 1}`, cols, rows: rows.slice(i * every, (i + 1) * every) }));
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row[by]);
    if (!groups.has(key)) groups.set(key, { name: textOf(row[by]).trim() || BLANK, cols, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()];
}

/** 나누기 좋은 열: 같은 값이 여러 번 나오고 종류가 적당한 글자 열. 지점·담당자 같은 이름이면 먼저. 없으면 종류가 가장 적은 열 */
export function splitColumn({ cols, rows }) {
  const sizes = cols.map((_, c) => new Set(rows.map((r) => keyOf(r[c]))).size);
  const score = (c) => {
    const kinds = sizes[c];
    if (kinds < 2 || kinds > Math.max(2, rows.length * 0.6) || kinds > 200) return 0;
    const words = rows.filter((r) => typeof r[c] === 'string').length / rows.length;
    return words * (1 + (/지점|매장|담당|부서|거래처|업체|지역|구분|분류|반$|팀|팀명/.test(cols[c]) ? 3 : 0)) * (1 - kinds / rows.length);
  };
  const best = cols.map((_, c) => [score(c), c]).sort((a, b) => b[0] - a[0])[0];
  if (best?.[0] > 0) return best[1];
  return Math.max(0, sizes.indexOf(Math.min(...sizes.filter((n) => n > 1))));
}

/* ---------- 겹친 줄 ---------- */
const lineKey = (row, by) => by.map((c) => keyOf(row[c])).join('\u0001');

/** by: 견줄 열 번호들. 견줄 칸이 모두 빈 줄은 겹친 것으로 보지 않음 */
export function dedupe({ cols, rows }, { by, last = false }) {
  const seen = new Map();
  rows.forEach((row, i) => {
    const key = lineKey(row, by);
    if (!key.replace(/\u0001/g, '')) return;
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(i);
  });
  const drop = new Set();
  let groups = 0;
  for (const list of seen.values()) if (list.length > 1) { groups += 1; (last ? list.slice(0, -1) : list.slice(1)).forEach((i) => drop.add(i)); }
  const differ = cols.filter((_, c) => !by.includes(c) && [...seen.values()].some((list) => list.length > 1 && new Set(list.map((i) => keyOf(rows[i][c]))).size > 1)); // 겹친 줄끼리 내용이 다른 열
  return { cols, rows: rows.filter((_, i) => !drop.has(i)), dropped: rows.filter((_, i) => drop.has(i)), groups, differ };
}

/** 겹치는지 볼 열: 번호·전화번호·이메일 같은 이름. 같은 값이 원래 여러 번 나오는 표(주문 목록의 고객 번호 따위)이거나 그런 열이 없으면 모든 열 */
export function dedupeColumns({ cols, rows }) {
  const mostlyOnce = (c) => new Set(rows.map((r) => keyOf(r[c]))).size >= rows.length * 0.5;
  const best = [/주민|사번|학번|(주문|회원|관리|접수|고객|등록)\s*번호|^(id|no)$|아이디/i, /전화|연락처|휴대|핸드폰|폰번호|^(tel|phone|mobile|hp|h\.p)/i, /메일|^e-?mail/i].map((re) => cols.findIndex((c, i) => re.test(c.trim()) && mostlyOnce(i))).find((c) => c >= 0);
  return best === undefined ? cols.map((_, i) => i) : [best];
}

/* ---------- 두 표 ---------- */
/** 두 표를 잇는 열 짝 [왼쪽, 오른쪽]. 이름이 같고 값이 많이 겹치는 것, 이름이 달라도 값이 겹치면 그것 */
export function matchColumns(a, b) {
  const keys = (t) => t.cols.map((_, c) => new Set(t.rows.slice(0, 3000).map((r) => keyOf(r[c])).filter(Boolean)));
  const [left, right] = [keys(a), keys(b)];
  let best = [0, 0, -1];
  left.forEach((x, i) => right.forEach((y, j) => {
    if (!x.size || !y.size) return;
    let hit = 0;
    for (const k of x) if (y.has(k)) hit += 1;
    const alone = Math.min(x.size / Math.min(3000, a.rows.length), y.size / Math.min(3000, b.rows.length)); // 겹치지 않는 값일수록 이음매로 좋음
    const named = same(a.cols[i]) === same(b.cols[j]) ? 0.6 : meaning(a.cols[i]) >= 0 && meaning(a.cols[i]) === meaning(b.cols[j]) ? 0.4 : 0;
    const code = /번호|코드|아이디|^id$|사번|학번/i.test(a.cols[i]) ? 0.2 : 0;
    const score = (hit / Math.min(x.size, y.size)) * (0.2 + alone) + (hit ? named + code : 0);
    if (score > best[2]) best = [i, j, score];
  }));
  return best[2] > 0.3 ? best.slice(0, 2) : null;
}

/** a 의 줄마다 b 에서 같은 값을 찾아 take(b 의 열 번호들)를 붙임. 여럿이면 첫 줄 */
export function lookup(a, b, { on: [left, right], take }) {
  const found = new Map();
  const many = new Set();
  for (const row of b.rows) { const k = keyOf(row[right]); if (!k) continue; if (found.has(k)) many.add(k); else found.set(k, row); }
  const have = new Set(a.cols.map(same));
  const cols = [...a.cols, ...take.map((c) => (have.has(same(b.cols[c])) ? `${b.cols[c]} (가져옴)` : b.cols[c]))];
  const marks = new Map();
  const absent = new Map(); // 못 찾은 값 → 줄 수
  let doubled = 0;
  const rows = a.rows.map((row, i) => {
    const k = keyOf(row[left]);
    const hit = k ? found.get(k) : undefined;
    if (!hit) { const t = textOf(row[left]).trim(); absent.set(t, (absent.get(t) ?? 0) + 1); marks.set(i, [left, ...take.map((_, n) => a.cols.length + n)]); }
    if (many.has(k)) doubled += 1;
    return [...a.cols.map((_, c) => row[c] ?? null), ...take.map((c) => hit?.[c] ?? null)];
  });
  return { cols, rows, marks, absent, missed: marks.size, doubled };
}

/** 앞(예전)과 뒤(새) 표에서 달라진 줄. on: 줄을 맞추는 열 짝 */
export function compare(a, b, { on: [left, right] }) {
  const pair = b.cols.map((c, j) => (j === right ? left : a.cols.findIndex((x) => same(x) === same(c))));
  const group = (t, c) => { const m = new Map(); t.rows.forEach((row, i) => { const k = keyOf(row[c]); if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  const spots = group(a, left);
  const count = { 새로생김: 0, 바뀜: 0, 없어짐: 0, 그대로: 0 };
  const rows = [];
  const marks = new Map();
  const title = b.cols.findIndex((c, j) => j !== right && /이름|성명|명$|품목|제목/.test(c)); // 무엇이 바뀌었는지 알아볼 이름
  const changes = [];
  const was = new Map(); // 견준 값·열 이름 → 예전 값
  const used = new Set();
  const put = (state, cells, marked) => { if (marked) marks.set(rows.length, marked); rows.push([state, ...cells]); };
  for (const row of b.rows) {
    const old = spots.get(keyOf(row[right]))?.find((i) => !used.has(i));
    if (old === undefined) { count.새로생김 += 1; put('새로 생김', row, 'all'); continue; }
    used.add(old);
    const past = a.rows[old];
    const diff = pair.flatMap((i, j) => (i >= 0 && keyOf(past[i]) !== keyOf(row[j]) ? [[i, j]] : []));
    if (!diff.length) { count.그대로 += 1; put('', row); continue; }
    count.바뀜 += 1;
    put('바뀜', row, [0, ...diff.map(([, j]) => j + 1)]);
    for (const [i, j] of diff) {
      const [x, y] = [numberOf(past[i]), numberOf(row[j])];
      was.set(`${textOf(row[right])}\u0001${b.cols[j]}`, past[i]);
      changes.push([row[right], ...(title >= 0 ? [row[title]] : []), b.cols[j], past[i], row[j], x === null || y === null ? null : isDate(row[j]) ? null : Number((y - x).toPrecision(12))]);
    }
  }
  a.rows.forEach((row, i) => { if (!used.has(i)) { count.없어짐 += 1; put('없어짐', pair.map((x) => (x >= 0 ? row[x] ?? null : null)), 'all'); } });
  const again = spots.size < a.rows.length || group(b, right).size < b.rows.length; // 같은 값이 여러 줄이면 짝이 어긋날 수 있음
  return { cols: ['달라진 점', ...b.cols], rows, marks, count, was, again, changes: { cols: [b.cols[right], ...(title >= 0 ? [b.cols[title]] : []), '바뀐 열', '예전 값', '새 값', '차이'], rows: changes } };
}

/* ---------- 정리 ---------- */
const clean = (cell) => (typeof cell === 'string' ? cell.normalize('NFC').replace(/[\u00a0\u200b\ufeff]/g, ' ').replace(/[^\S\n]+/g, ' ').trim() || null : cell);
const asNumber = (cell) => { // '1,200원'·'₩1,200'·"'1200" 같은 글자 숫자
  if (typeof cell !== 'string') return cell;
  const got = cellOf(cell.trim().replace(/^[₩￦\\]\s*|\s*원$/g, ''));
  return typeof got === 'string' ? cell : got;
};
const FIX = {
  space: { label: '앞뒤 빈칸·이중 빈칸 없애기', run: clean },
  phone: { label: '전화번호를 010-0000-0000 모양으로', run: (cell) => { const p = phoneOf(cell); return p && p !== textOf(cell) ? p : cell; } },
  date: { label: '날짜를 2026-01-05 모양으로', run: (cell) => { if (isDate(cell)) return /[hs]/i.test(cell.z) || cell.z === 'yyyy-mm-dd' ? cell : { ...cell, z: 'yyyy-mm-dd', w: dateOf(new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.v) * 86400000).toISOString().slice(0, 10)).w }; return typeof cell === 'string' ? dateOf(cell) ?? cell : cell; } },
  number: { label: '글자로 된 숫자를 숫자로 (합계가 되게)', run: asNumber },
};
const NOT_NUMBER = /번호|코드|전화|연락처|휴대|핸드폰|우편|계좌|아이디|^id$|주민|사번|학번/i;
const PHONE = /전화|연락처|휴대|핸드폰|폰|팩스|tel/i;
const DATE = /날짜|일자|일시|생년|생일|기한|만료|[가-힣]일$|date/i;

/** 열마다 무엇을 고칠지 정함 → 고치는 일마다 바뀌는 칸 수 */
export function tidy({ cols, rows }, use) {
  const count = Object.fromEntries(Object.keys(FIX).map((k) => [k, 0]));
  const plan = cols.map((name, c) => {
    const some = rows.map((r) => r[c]).filter((v) => !isBlank(v));
    const share = (test) => some.filter(test).length / (some.length || 1);
    const phone = !isDate(some[0]) && share((v) => phoneOf(v)) > (PHONE.test(name) ? 0.3 : 0.9) && (PHONE.test(name) || share((v) => typeof v === 'string') > 0.5);
    const date = !phone && share((v) => isDate(v) || (typeof v === 'string' && dateOf(v) && (!/^\d+$/.test(v.trim()) || DATE.test(name)))) > 0.6;
    const number = !phone && !date && !NOT_NUMBER.test(name) && share((v) => typeof asNumber(v) !== 'string') > 0.8;
    return ['space', ...(phone ? ['phone'] : []), ...(date ? ['date'] : []), ...(number ? ['number'] : [])];
  });
  const marks = new Map();
  const out = rows.map((row, r) => cols.map((_, c) => {
    let cell = row[c] ?? null;
    for (const kind of plan[c]) {
      const next = FIX[kind].run(cell);
      if (next === cell) continue;
      count[kind] += 1;
      if (!use.includes(kind)) continue;
      cell = next;
      if (kind !== 'space') { if (!marks.has(r)) marks.set(r, []); marks.get(r).push(c); }
    }
    return cell;
  }));
  if (use.includes('number')) plan.forEach((kinds, c) => { // 한 열에 30,000 과 30000 이 섞이지 않게
    const form = kinds.includes('number') && out.map((r) => r[c]).find((v) => v?.z?.startsWith('#,##0'))?.z;
    if (form) for (const r of out) if (Number.isInteger(r[c])) r[c] = { v: r[c], z: '#,##0', w: r[c].toLocaleString('ko-KR') };
  });
  return { cols, rows: out, marks, count };
}
export const FIXES = Object.entries(FIX).map(([key, { label }]) => [key, label]);

/* ---------- 마지막 손질 ---------- */
/** plan: { order: [이름], hide: [이름], sort: { col, down } | null } */
export function arrange(table, { order = [], hide = [], sort = null } = {}) {
  const names = table.cols.map(same);
  const first = order.map(same).map((n) => names.indexOf(n)).filter((i) => i >= 0);
  const pick = [...first, ...names.keys()].filter((c, i, all) => all.indexOf(c) === i && !hide.some((h) => same(h) === names[c]));
  let index = [...table.rows.keys()];
  const by = sort ? names.indexOf(same(sort.col)) : -1;
  if (by >= 0) {
    const value = table.rows.map((r) => numberOf(r[by]) ?? textOf(r[by]));
    const side = sort.down ? -1 : 1;
    index = index.sort((x, y) => {
      const [a, b] = [value[x], value[y]];
      if (a === '' || b === '') return a === b ? x - y : a === '' ? 1 : -1; // 빈칸은 늘 아래
      return (typeof a === typeof b ? (typeof a === 'number' ? a - b : a.localeCompare(b, 'ko', { numeric: true })) : typeof a === 'number' ? -1 : 1) * side || x - y;
    });
  }
  const marks = new Map();
  index.forEach((old, now) => { const m = table.marks?.get(old); if (m) marks.set(now, m === 'all' ? m : m.map((c) => pick.indexOf(c)).filter((c) => c >= 0)); });
  return { ...table, cols: pick.map((c) => table.cols[c]), rows: index.map((i) => pick.map((c) => table.rows[i][c] ?? null)), marks };
}
