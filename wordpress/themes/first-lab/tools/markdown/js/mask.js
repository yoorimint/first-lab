// 개인정보를 [전화1] 같은 이름표로 바꾸고, AI 답에서 도로 원래 값으로. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { secretsIn } from '../../mark/js/secrets.js';
import { callsIn, isLabel, kindOfWord, namesIn } from './names.js';

/** 찾는 도구의 이름 → 이름표에 쓸 짧은 말 */
const LABEL = { 주민번호: '주민번호', 카드번호: '카드', '휴대폰 번호': '전화', 전화번호: '전화', 이메일: '이메일', 계좌번호: '계좌', 송장번호: '송장', 면허번호: '면허', 차량번호: '차량', 여권번호: '여권', 주소: '주소', 이름: '이름', 회사: '회사' };
const WORD = '가림'; // 직접 적은 말 가운데 이름도 회사도 아닌 것
const escape = (text) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');

const BUILDING = '[가-힣A-Za-z\\d]{1,14}\\s?(?:아파트|빌딩|빌라|타워|오피스텔|센터|맨션|주택|상가|파크|캐슬|자이|힐스테이트|푸르지오)';
/** 주소는 번지·동호수까지만: 뒤에 이어지는 문장은 남김 */
const PLACE = new RegExp(`^.*?(?:로|길|동|읍|면|리|가)\\s?(?:산\\s?)?\\d+(?:-\\d+)?(?:번?길\\s?\\d+(?:-\\d+)?)?(?:번지)?(?:,?\\s?(?:${BUILDING}|\\([^)]{1,20}\\)|(?:지하\\s?)?\\d+\\s?(?:층|호|동)(?=$|[^가-힣]|으로|로|에|이|은|을|과|의|까지|입니다|이에요|예요)))*`);
const ROOM = /^\d{1,4}\s?동\s?\d{2,4}\s?호/;

/** 줄 하나(표면 칸 하나) → [{ kind, text }] */
function findIn(line) {
  return secretsIn(line).map(({ kind, from, to }) => {
    const text = line.slice(from, to).trim();
    return { kind, text: kind === '주소' && !ROOM.test(text) ? PLACE.exec(text)?.[0].trim() ?? text : text };
  }).filter(({ kind, text }) => text.replace(/[*●•\s-]/g, '').length > 1 && !(kind === '이름' && isLabel(text)));
}
/** 글 전체 → [{ label: '전화1', text: '010-…', quiet }] (글에 나온 차례). words: 손님이 직접 적은 말. quiet: 따로 고르기 전에는 가리지 않는 것 (회사 이름). of: 성을 떼고 부른 말이면 그 사람의 이름표 */
export function findSecrets(text, words = []) {
  const found = new Map(); // 원래 값 → 이름표
  const count = new Map();
  const add = (name, value) => { if (!value || found.has(value)) return; count.set(name, (count.get(name) ?? 0) + 1); found.set(value, `${name}${count.get(name)}`); };
  for (const word of words) add(kindOfWord(word), word);
  for (const { kind, text: value } of namesIn(text)) add(kind, value);
  for (const line of text.split(/\n|<br>|\|/)) for (const { kind, text: value } of findIn(line)) if (!words.includes(value)) add(LABEL[kind] ?? kind, value);
  const calls = new Map(callsIn(text, [...found].filter(([, label]) => label.startsWith(LABEL.이름)).map(([value]) => value)).map(({ text: value, of }) => [value, of]));
  for (const value of calls.keys()) add(LABEL.이름, value);
  return [...found].map(([value, label]) => ({ label, text: value, of: found.get(calls.get(value)), quiet: label.startsWith(LABEL.회사) && !words.includes(value) }));
}
/** 직접 적은 칸 → 가릴 말들 */
export const wordsOf = (typed) => [...new Set(typed.split(/[,，\n]/).map((word) => word.trim()).filter((word) => word.length > 1 || /[^\x00-\x7f]/.test(word)))];

/** list 의 값을 모두 이름표로. 긴 값부터 바꿔야 짧은 값이 긴 값의 속을 깨지 않음 */
export function hide(text, list) {
  if (!list.length) return text;
  const labels = new Map(list.map((one) => [one.text, one.label]));
  const side = (word, at) => {
    if (/\d/.test(word.at(at))) return at ? '(?!\\d)' : '(^|[^\\d])'; // 긴 번호의 속을 바꾸지 않게
    return at ? '' : /^[가-힣]{2}$/.test(word) ? '(^|[^가-힣])' : '()'; // 두 글자 이름은 다른 낱말의 속에도 있음
  };
  const any = [...labels.keys()].sort((a, b) => b.length - a.length).map((word) => `${side(word, 0)}(${escape(word)})${side(word, -1)}`);
  return text.replace(new RegExp(any.join('|'), 'g'), (...m) => {
    const groups = m.slice(1, 1 + any.length * 2);
    const i = groups.findIndex((one, k) => k % 2 && one !== undefined);
    return `${groups[i - 1] ?? ''}[${labels.get(groups[i])}]`;
  });
}
/** AI 답의 이름표를 원래 값으로. '[전화 1]', '\[전화1\]', '【전화1】' 처럼 바꿔 적은 것도 → { text, count, left: 모르는 이름표 } */
export function restore(text, list) {
  const known = new Map(list.map((one) => [one.label, one.text]));
  const names = [...new Set([...Object.values(LABEL), WORD])].join('|');
  const left = new Set();
  let count = 0;
  const out = text.replace(new RegExp(`\\\\?[[【［]\\s*(${names})\\s*(\\d+)\\s*\\\\?[\\]】］]`, 'g'), (all, name, n) => {
    const value = known.get(name + n);
    if (value === undefined) { left.add(name + n); return all; }
    count += 1;
    return value;
  });
  return { text: out, count, left: [...left] };
}
