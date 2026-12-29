// 새 이름 정하기 (화면과 상관없는 계산). item: { name, folder, size, time, date?, handle? }
export const nfc = (text) => text.normalize('NFC');
/** '사진.tar.gz' → ['사진.tar', '.gz']. 점으로 시작하는 이름과 확장자답지 않은 꼬리('1.2차 견적')는 통째로 이름 */
export function parts(name) {
  const at = name.lastIndexOf('.');
  return at > 0 && /^\.[a-z0-9]{1,10}$/i.test(name.slice(at)) ? [name.slice(0, at), name.slice(at)] : [name, ''];
}
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini|\._.*|~\$.*|\.localized)$/i;
export const isJunk = (name) => JUNK.test(name);

const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** '사진.jpg' 가 '사진 (1).jpg' 보다 먼저 오게 확장자를 떼고 견줌 */
const byName = (a, b) => order.compare(nfc(parts(a.name)[0]), nfc(parts(b.name)[0])) || order.compare(a.name, b.name);
const timeOf = ({ date, time }) => date?.at ?? time ?? 0;
export const ORDERS = {
  name: ['이름 순서', (a, b) => order.compare(nfc(a.folder), nfc(b.folder)) || byName(a, b)],
  date: ['찍은 날 순서 (오래된 것부터)', (a, b) => timeOf(a) - timeOf(b) || byName(a, b)],
  recent: ['찍은 날 순서 (새것부터)', (a, b) => timeOf(b) - timeOf(a) || byName(a, b)],
};

const two = (n) => String(n).padStart(2, '0');
/** 날짜 적는 꼴 */
export const DAYS = {
  dash: ['2026-01-03', (d) => `${d.y}-${two(d.m)}-${two(d.d)}`],
  plain: ['20260103', (d) => `${d.y}${two(d.m)}${two(d.d)}`],
  short: ['260103', (d) => `${two(d.y % 100)}${two(d.m)}${two(d.d)}`],
  time: ['2026-01-03_143005', (d) => `${d.y}-${two(d.m)}-${two(d.d)}${d.h === undefined ? '' : `_${two(d.h)}${two(d.mi)}${two(d.s ?? 0)}`}`],
};
export const FOLDERS = {
  month: ['달마다 (예: 2026년 01월)', (d) => `${d.y}년 ${two(d.m)}월`],
  day: ['날마다 (예: 2026-01-03)', (d) => DAYS.dash[1](d)],
  year: ['해마다 (예: 2026년)', (d) => `${d.y}년`],
  both: ['해 폴더 안에 달 (2026년 → 01월)', (d) => `${d.y}년/${two(d.m)}월`],
};
export const UNKNOWN = '날짜 모름';
export const TWICE = '똑같은 파일';

/** 파일 이름에 못 쓰는 글자 */
export const BANNED = /[\\/:*?"<>|]/;
/** 윈도우와 맥에서 모두 쓸 수 있는 이름으로 */
export function clean(stem, ext = '') {
  let text = nfc(stem).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g, '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').replace(/^ +|[ .]+$/g, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(text)) text += '_';
  while (new TextEncoder().encode(text + ext).length > 240) text = [...text].slice(0, -1).join('').trimEnd();
  return text;
}

/* ---------- 이름 바꾸는 규칙 ---------- */
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 번호 붙이는 모양. 0 은 파일 수에 맞춘 자릿수 */
export const LOOKS = {
  _01: ['_01', (number) => `_${number(0)}`],
  _001: ['_001', (number) => `_${number(3)}`],
  ' 01': [' 01 (한 칸 띄고)', (number) => ` ${number(0)}`],
  ' 001': [' 001 (한 칸 띄고)', (number) => ` ${number(3)}`],
  '-01': ['-01', (number) => `-${number(0)}`],
  '(1)': [' (1)', (number) => ` (${number(1)})`],
};
/** 시작 번호를 001 처럼 적으면 그 자릿수를 따름 */
const numbered = (n, from, digits) => String(n + (Number(from) || 0)).padStart(/^0\d/.test(from) ? Math.max(String(from).length, digits) : digits, '0');
/** 이름 속 숫자. 날짜(2025-12-24, 20251224_101112)와 연도는 자릿수를 맞추지 않음 */
const DIGITS = /(?<date>(?:19|20)\d{2}-\d{2}-\d{2}(?:_\d{6})?|(?:19|20)\d{6}(?:_\d{6,9})?|(?:19|20)\d{2}(?!\d))|\d+/g;
/** 규칙마다 (지금 이름, 설정, { n: 몇 번째, item, wide: 번호 자릿수, nth: 그날 몇 번째 }) → 새 이름 */
export const RULES = {
  number: (stem, { word = '', look = '_01', from = 1 }, { n, wide }) => (word.includes('#') ? word.replace(/#+/, (mark) => numbered(n, from, Math.max(mark.length, wide))) : word.trim() ? word.trimEnd() + LOOKS[look][1]((digits) => numbered(n, from, digits || wide)) : stem),
  /** 찍은 날과 그날 몇 번째인지. 찍은 날을 모르면 그대로 */
  taken: (stem, { shape = 'dash', look = '_001' }, { item, nth }) => (item.date ? DAYS[shape][1](item.date) + LOOKS[look][1]((digits) => numbered(nth.n, 1, digits || Math.max(2, String(nth.of).length))) : stem),
  swap: (stem, { find = '', put = '' }) => (find ? stem.replace(new RegExp(escape(nfc(find)), 'gi'), () => nfc(put)) : stem),
  add: (stem, { front = '', back = '' }) => `${front}${stem}${back}`,
  day: (stem, { what = 'taken', shape = 'dash', where = 'front' }, { item }) => {
    const date = what === 'edit' ? item.time && dayOfTime(item.time) : item.date;
    if (!date) return stem;
    const day = DAYS[shape][1](date);
    return where === 'only' ? day : where === 'back' ? `${stem}_${day}` : `${day}_${stem}`;
  },
  pad: (stem, { digits = 0 }, { widths }) => stem.replace(DIGITS, (number, date, at) => (date ? number : number.padStart(Number(digits) || widths?.[stem.slice(0, at).replace(/\d+/g, '#')] || 0, '0'))),
  trim: (stem, { what = 'copy' }) => TRIMS[what][1](stem),
};
export const TRIMS = {
  copy: ["'(1)', ' - 복사본' 지우기", (stem) => stem.replace(/( ?\(\d{1,3}\)| ?- ?(복사본|Copy)( ?\(\d+\))?| 사본( \d+)?)+$/i, '') || stem],
  number: ['숫자 모두 지우기', (stem) => stem.replace(/\d+/g, '').replace(/^[ _.-]+|[ _.-]+$/g, '') || stem],
  mark: ['[ ] ( ) 안의 말 지우기', (stem) => stem.replace(/\s*(\[[^\]]*\]|\([^)]*\))/g, '').trim() || stem],
  space: ['띄어쓰기를 _ 로', (stem) => stem.trim().replace(/\s+/g, '_')],
  under: ['_ 를 띄어쓰기로', (stem) => stem.replace(/_+/g, ' ').trim() || stem],
};
/** '회의 1', '회의 10' → { '회의 ': 2 } 숫자 앞 글자가 같은 것끼리 가장 긴 자릿수 */
export function widthsOf(stems) {
  const widths = {};
  for (const stem of stems) for (const { 0: number, index, groups } of stem.matchAll(DIGITS)) {
    if (groups.date || number.length > 5) continue; // 사진·문서 번호처럼 긴 숫자는 빼고
    const key = stem.slice(0, index).replace(/\d+/g, '#');
    widths[key] = Math.max(widths[key] ?? 0, number.length);
  }
  return widths;
}

/** 이름이 같고 확장자만 다른 짝(사진+RAW, 라이브 포토)은 한 덩어리로 봄 */
const twin = (item) => `${item.folder}/${nfc(parts(item.name)[0]).toLowerCase()}`;
/** [{ item, stem, ext, folder }] 규칙을 차례로 */
export function rename(items, rules) {
  const seen = new Map();
  for (const item of items) if (!seen.has(twin(item))) seen.set(twin(item), seen.size);
  const wide = Math.max(2, String(seen.size).length);
  const days = new Map(); // 날마다 찍힌 순서 (짝은 한 덩어리)
  for (const item of [...items].sort(ORDERS.date[1])) {
    if (!item.date) continue;
    const day = days.get(DAYS.dash[1](item.date)) ?? new Set();
    days.set(DAYS.dash[1](item.date), day.add(twin(item)));
  }
  const nthOf = (item) => { const day = item.date && [...days.get(DAYS.dash[1](item.date))]; return day && { n: day.indexOf(twin(item)), of: day.length }; };
  let list = items.map((item) => { const [stem, ext] = parts(item.name); return { item, stem: nfc(stem), ext, folder: item.folder }; });
  for (const { kind, ...set } of rules) {
    const widths = kind === 'pad' ? widthsOf(list.map((x) => x.stem)) : null;
    list = list.map((x) => ({ ...x, stem: RULES[kind](x.stem, set, { n: seen.get(twin(x.item)), item: x.item, wide, widths, nth: kind === 'taken' ? nthOf(x.item) : null }) }));
  }
  return list;
}

/** 날짜별 폴더로. 짝 가운데 하나만 날짜를 알면 같이 감. loose: 찍은 날을 모르면 파일 날짜로 */
export function byDate(items, { folder = 'month', shape = '', loose = false, twice = false }) {
  const known = new Map();
  for (const item of items) if (item.date && !known.has(twin(item))) known.set(twin(item), item.date);
  return items.map((item) => {
    const [stem, ext] = parts(item.name);
    const date = item.date ?? known.get(twin(item)) ?? (loose && item.time ? dayOfTime(item.time) : null);
    const now = nfc(stem);
    const named = shape && date ? DAYS[shape][1](date) : '';
    return { item, ext, folder: twice && item.twice ? TWICE : date ? FOLDERS[folder][1](date) : UNKNOWN, stem: named && !now.startsWith(named) ? `${named}_${now}` : now };
  });
}
export function dayOfTime(time) {
  const t = new Date(time);
  return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate(), h: t.getHours(), mi: t.getMinutes(), s: t.getSeconds(), at: time, from: 'file' };
}

const key = (text) => nfc(text).trim().toLowerCase();
/** 엑셀에서 붙여 넣은 목록대로. 두 열이면 '지금 이름 → 새 이름', 한 열이면 차례대로. → { list, missed: 목록에 있는데 파일이 없는 이름 } */
export function byList(items, text) {
  const rows = text.replace(/\r/g, '').split('\n').filter((row) => row.trim()).map((row) => row.split('\t').map((cell) => cell.trim().replace(/^"(.*)"$/s, '$1')));
  const paired = rows.some((row) => row.length > 1 && row[1]);
  const missed = [];
  const picked = new Map();
  if (paired) {
    const [whole, bare] = [new Map(), new Map()];
    for (const item of items) { whole.set(key(item.name), item); const stem = key(parts(item.name)[0]); bare.set(stem, bare.has(stem) ? [...bare.get(stem), item] : [item]); }
    rows.forEach(([from, to], i) => {
      const found = whole.has(key(from)) ? [whole.get(key(from))] : bare.get(key(from));
      if (found && to) for (const item of found) picked.set(item, to);
      else if (!found && !(i === 0 && /이름|name|파일/i.test(`${from}${to}`))) missed.push(from);
    });
  } else {
    rows.slice(0, items.length).forEach(([to], i) => picked.set(items[i], to));
    missed.push(...rows.slice(items.length).map(([to]) => to));
  }
  const list = items.map((item) => {
    const [stem, ext] = parts(item.name);
    const to = picked.get(item);
    const same = to && key(parts(to)[1]) === key(ext);
    return { item, ext, folder: item.folder, stem: to ? (same && ext ? parts(to)[0] : to) : nfc(stem) };
  });
  return { list, missed, paired, picked, count: picked.size };
}

/** 겹치지 않는 마지막 이름으로: [{ item, folder, name, changed, bumped }]. taken: 이미 그 자리에 있는 남의 파일 (소문자 '폴더/이름') */
export function settle(list, taken = new Set()) {
  const used = new Set([...taken].map(key));
  const wants = ({ item, stem, ext, folder }) => `${folder}/${clean(stem, ext) || nfc(parts(item.name)[0])}${ext}` === `${item.folder}/${item.name}`;
  const stay = new Map(list.map((one) => [one.item, wants(one)]));
  for (const [item, still] of stay) if (still) used.add(key(`${item.folder}/${item.name}`)); // 안 바뀌는 파일이 제 이름을 먼저 지킴
  const one = ({ item, stem, ext, folder }) => {
    if (stay.get(item)) return { item, folder, name: item.name, bumped: false, changed: false };
    const base = clean(stem, ext) || clean(parts(item.name)[0], ext) || '이름 없음';
    let name = base + ext;
    let bumped = false;
    for (let n = 2; used.has(key(`${folder}/${name}`)); n += 1) { name = `${clean(base, ` (${n})${ext}`)} (${n})${ext}`; bumped = true; }
    used.add(key(`${folder}/${name}`));
    return { item, folder, name, bumped, changed: name !== item.name || folder !== item.folder };
  };
  // 겹치면 '(1)'·'복사본' 이 붙어 있던 쪽이 번호를 받음 — 원래 파일이 깔끔한 이름을 가짐
  const copied = ({ item }) => { const stem = nfc(parts(item.name)[0]); return TRIMS.copy[1](stem) !== stem; };
  const done = new Map([...list.filter((x) => !copied(x)), ...list.filter(copied)].map((x) => [x, one(x)]));
  return list.map((x) => done.get(x));
}
