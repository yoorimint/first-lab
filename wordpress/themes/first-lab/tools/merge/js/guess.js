// 문서의 글과 명단을 견줘 '어디에 무엇을 넣을지' 짐작함. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)
import { mostly, PERSON } from './words.js';

export const bare = (text) => String(text).normalize('NFC').replace(/[\s_:：*()[\]{}<>«»·.]+/g, '').toLowerCase();
const NAMES = ['이름', '성명', '성함', '받는사람', '수상자', '수료자', '학생명', '학생이름', '회원명', '고객명', '참가자', '참석자', '신청인', '신청자', '교육생', '직원명', '사원명', '환자명', '세대주', '대상자'];
const RANKS = ['직위', '직책', '직급', '직함'];
const ALIKE = [NAMES, RANKS, ['전화', '전화번호', '연락처', '휴대폰', '휴대전화', '핸드폰', '휴대폰번호'], ['소속', '부서', '부서명', '학교', '학교명', '회사', '회사명', '학과', '학년반'], ['생년월일', '생일', '출생일'], ['금액', '납부금액', '납부할금액', '청구금액', '회비', '관리비'], ['주소', '배송지', '자택주소', '집주소', '동호수'], ['날짜', '일자', '수여일', '발급일', '작성일'], ['번호', '연번', '순번', 'no'], ['우편번호', '우편'], ['과정', '과정명', '교육명', '교육과정'], ['이메일', '메일', 'email', 'e-mail', '전자우편']];
/** 이 이름과 같은 뜻의 열 (없으면 -1) */
export function columnFor(name, cols) {
  const want = bare(name);
  if (!want) return -1;
  const same = cols.findIndex((col) => bare(col) === want);
  if (same >= 0) return same;
  const group = ALIKE.find((list) => list.includes(want));
  return group ? cols.findIndex((col) => group.includes(bare(col))) : -1;
}
const valuesOf = ({ rows }, c) => rows.map((row) => row[c] ?? '');
/** 사람 이름이 적힌 열: 열 이름으로, 없으면 내용으로 */
export function nameColumn(list) {
  const c = columnFor('이름', list.cols);
  return c >= 0 ? c : list.cols.findIndex((_, i) => mostly(valuesOf(list, i), PERSON));
}
export const rankColumn = ({ cols }) => columnFor('직위', cols);
/** 문서에 적힌 이름('성명') → 열 */
export function columnOf(name, list) {
  const c = columnFor(name, list.cols);
  return c < 0 && NAMES.includes(bare(name)) ? nameColumn(list) : c;
}

const STRONG = [/\{\{\s*([^{}\n]{1,30}?)\s*\}\}/g, /«\s*([^«»\n]{1,30}?)\s*»/g];
const WEAK = [/\[\s*([^[\]\n]{1,20}?)\s*\]/g, /<\s*([^<>\n]{1,20}?)\s*>/g, /\{\s*([^{}\n]{1,20}?)\s*\}/g, /\(\s*([^()\n]{1,20}?)\s*\)(?=[^\n])/g]; // 명단에 같은 이름의 열이 있을 때만
const RING = '[○◯〇]';
const UNIT = '(?:초등학교|중학교|고등학교|학교|학년|동|호|반|번|층|팀|부|점)';
const RINGS = new RegExp(`${RING}{1,5}\\s?${UNIT}(?:\\s?${RING}{1,5}\\s?${UNIT})*(?![가-힣])|${RING}{2,5}(?=(?:은|는|이|가|을|를|과|와|님|씨|의|에게|께)?(?![가-힣○◯〇]))`, 'g');
const STAND_IN = /홍\s?길\s?동|김\s?철\s?수|김\s?영\s?희|이\s?영\s?희/g;
/** ○ 로 비워 둔 글에 들어갈 열: '○○동 ○○호'는 값이 '101동 1203호' 꼴인 열, '○○○'은 이름 */
function ringColumn(text, list) {
  if (!new RegExp(UNIT).test(text)) return nameColumn(list);
  const shape = new RegExp(`^${text.replace(new RegExp(`${RING}+`, 'g'), '[^\\s]+?').replace(/\s/g, '\\s*')}$`);
  return list.cols.findIndex((_, c) => mostly(valuesOf(list, c), shape));
}

const NOT_PERSON = /(?:(?:신청|계약|이력|확인|증명|고지|통지|안내|동의|위임|의뢰|보고|계획|서약|추천|견적|제안|소개|각)서|(?:표창|임명|위촉|감사|상|추천|초대)장|(?:최?우수|장려|공로|인기|노력|특별|모범|개근|정근|[금은동대])상|(?:안내|공고|감사|회의)문|일람|명단|공문|안내|표지|성명|주소|전화|기간|제목|내용|금액|소속|과정|인원|비고|서명|선생님|원장|교장)$/;
const bareName = (text) => text.replace(/^\s*(?:성\s*명|이\s*름)\s*[:：]\s*/, '').replace(/\s/g, '').replace(/(?:님|귀하|씨)$/, '');
/** 줄에 혼자 적힌 사람 이름. 한 사람뿐일 때만 */
function lonePerson(paras) {
  const found = [...new Set(paras.map(({ text }) => bareName(text)).filter((text) => PERSON.test(text) && !NOT_PERSON.test(text)))];
  if (found.length !== 1) return '';
  const spaced = new RegExp([...found[0]].join('\\s*'));
  return paras.map(({ text }) => spaced.exec(text)?.[0]).find(Boolean) ?? '';
}

/**
 * paras: 문서의 문단들 [{ text, at: 자리, cell: { table, row, col, colSpan } | null }], fields: 누름틀 이름들, list: { cols, rows: [[글]] }
 * → [{ kind: 'word', text, wrap? } | { kind: 'spot', at, offset, lead, label } | { kind: 'field', text }  + col: 열 이름 또는 '' ]
 */
export function guess(paras, fields, list) {
  const { cols, rows } = list;
  const out = [];
  const whole = paras.map(({ text }) => text).join('\n');
  const taken = (c) => out.some(({ col }) => col === cols[c]);
  const known = (text) => out.some((one) => one.kind !== 'spot' && one.text.includes(text));
  const add = (place, c) => out.push({ ...place, col: c >= 0 ? cols[c] : '' });
  for (const name of fields) add({ kind: 'field', text: name }, columnOf(name, list));
  for (const mark of STRONG) for (const [text, name] of whole.matchAll(mark)) if (!known(text)) add({ kind: 'word', text }, columnOf(name, list));
  if (out.length) return out; // 자리를 표시해 둔 문서
  for (const mark of WEAK) for (const [text, name] of whole.matchAll(mark)) { const c = columnOf(name, list); if (c >= 0 && !known(text)) add({ kind: 'word', text }, c); }
  for (const [text] of whole.matchAll(RINGS)) { const c = ringColumn(text, list); if (c >= 0 && !known(text)) add({ kind: 'word', text }, c); }

  /* 이미 한 사람 것으로 채워 둔 문서: 명단의 한 줄과 가장 많이 겹치는 사람 */
  const varies = cols.map((_, c) => new Set(valuesOf(list, c)).size > 1 || rows.length === 1);
  const worth = (text) => text.length >= 2 && !/^\d{1,3}$/.test(text);
  const best = rows.slice(0, 200).map((row, r) => ({ r, found: row.map((text, c) => (varies[c] && worth(text) && whole.includes(text) ? c : -1)).filter((c) => c >= 0) })).sort((a, b) => b.found.length - a.found.length)[0];
  for (const c of best?.found ?? []) if (!taken(c) && !known(rows[best.r][c])) add({ kind: 'word', text: rows[best.r][c] }, c);
  const who = nameColumn(list);
  if (who >= 0 && !taken(who)) for (const [text] of whole.matchAll(STAND_IN)) if (!known(text)) add({ kind: 'word', text }, who);

  /* '성명' 옆의 빈칸, '성명: ' 뒤 */
  const isPlain = ({ text }) => /^(?:성명|이름|성함)$/.test(bare(text)); // '신청인'이라는 묶음 제목보다 그 안의 '성명' 칸이 먼저
  for (const para of [...paras.filter(isPlain), ...paras.filter((one) => !isPlain(one))]) {
    const c = columnOf(para.text.replace(/\((?:한글|서명 또는 인|인)\)/, ''), list);
    if (para.cell && c >= 0 && !taken(c)) {
      const { table, row, col, colSpan } = para.cell;
      const next = paras.filter((one) => one.cell?.table === table && one.cell.row === row && one.cell.col === col + colSpan);
      const isBlank = next.length && next.every((one) => !one.text.trim());
      add({ kind: 'spot', label: para.text.trim(), ...(isBlank ? { at: next[0].at, offset: 0, lead: '' } : { at: para.at, offset: [...para.text].length, lead: '  ' }) }, c);
      continue;
    }
    for (const m of para.text.matchAll(/(^|[\s(])([가-힣][가-힣 ]{0,8}?)\s*[:：](\s*)(?=$|\s{2}|\()/g)) {
      const own = columnOf(m[2], list);
      if (own >= 0 && !taken(own)) add({ kind: 'spot', at: para.at, offset: [...para.text.slice(0, m.index + m[0].length - m[3].length)].length, lead: ' ', label: m[2].trim() }, own);
    }
  }

  /* 지난번 것을 그대로 가져온 문서: 혼자 적힌 이름과 '제 3 호' */
  if (who >= 0 && !taken(who)) { const text = lonePerson(paras); if (text) add({ kind: 'word', text }, who); }
  const count = out.length && paras.map(({ text }) => /^\s*(제\s*)\d{1,4}(\s*호)\s*$/.exec(text)).find(Boolean);
  if (count) { const c = columnFor('번호', cols); add({ kind: 'word', text: count[0].trim(), wrap: [count[1], count[2]] }, c); if (c < 0) out.at(-1).col = '#no'; }
  return out;
}

/** 누른 글자의 낱말 → { from, to }. 괄호나 ○ 로 묶인 것은 그것만, 이름에 붙은 조사는 뺌 */
export function wordAt(text, offset) {
  const chars = [...text];
  const at = Math.min(offset, chars.length - 1);
  const place = (index) => [...text.slice(0, index)].length;
  for (const mark of [...STRONG, ...WEAK, RINGS]) for (const m of text.matchAll(mark)) {
    const [from, to] = [place(m.index), place(m.index) + [...m[0]].length];
    if (offset >= from && offset <= to) return { from, to };
  }
  let [from, to] = [offset, offset];
  while (from > 0 && chars[from - 1].trim()) from -= 1;
  while (to < chars.length && chars[to].trim()) to += 1;
  while (to > from && /[.,:：;]/.test(chars[to - 1])) to -= 1;
  const word = chars.slice(from, to).join('');
  const name = /^(.{2,4}?)(?:은|는|이|가|을|를|과|와|님|씨|의|에게|께)$/.exec(word)?.[1];
  if (name && name.length === 3 && PERSON.test(name)) to = from + 3;
  const amount = /^\d[\d,.:~-]*(?:년|월|일|시|분|원|명|호|차|회|학년도|학년|반)?(?=(?:까지|부터|에서|에|은|는|이|가|을|를|의|으로|로|입니다)+$)/.exec(word)?.[0]; // '25일까지'는 '25일'만
  if (amount && offset <= from + amount.length) to = from + amount.length;
  return at < 0 ? { from: 0, to: 0 } : { from, to };
}
/** 누른 글자나 칸 이름에 가장 어울리는 것: 열 이름, '#no', 못 고르면 '' */
export function bestFor(text, label, list) {
  const c = [() => columnOf(text, list), () => columnOf(label, list), () => (new RegExp(RING).test(text) ? ringColumn(text, list) : -1), () => list.cols.findIndex((_, i) => text.length > 1 && valuesOf(list, i).includes(text)), () => (PERSON.test(bareName(text)) && !NOT_PERSON.test(text) ? nameColumn(list) : -1), () => (/^\d{1,4}$/.test(text) ? columnFor('번호', list.cols) : -1)].reduce((found, find) => (found >= 0 ? found : find()), -1);
  return c >= 0 ? list.cols[c] : /^\d{1,4}$/.test(text) ? '#no' : '';
}
