// 명단의 값 → 문서에 적을 글: 모양 바꾸기(쉼표·한글 금액·날짜)와 앞말에 맞는 조사. 화면 없이 계산만 (검사: tests/test_merge_tool.mjs)

/** 앞말의 끝소리: '' 받침 없음, 'ㄹ', '있음', null 알 수 없음 */
export function endingOf(word) {
  const last = [...word.replace(/[\s)\]}>'"’”」』.,]+$/, '')].at(-1) ?? '';
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code < 11172) return code % 28 === 0 ? '' : code % 28 === 8 ? 'ㄹ' : '있음';
  if (/\d/.test(last)) return { 1: 'ㄹ', 7: 'ㄹ', 8: 'ㄹ', 0: '있음', 3: '있음', 6: '있음' }[last] ?? '';
  if (/[a-z]/i.test(last)) return /[lr]/i.test(last) ? 'ㄹ' : /[mn]/i.test(last) ? '있음' : '';
  return null;
}
const PAIRS = [['은', '는'], ['이', '가'], ['을', '를'], ['과', '와']];
/** 본보기에 적힌 조사('은(는)', '는', '으로')를 앞말에 맞게 */
export function josaAfter(word, josa) {
  const end = endingOf(word);
  if (end === null) return josa;
  if (/^(?:\(으\)로|으로|로)$/.test(josa)) return end === '있음' ? '으로' : '로';
  const pair = PAIRS.find((two) => two.some((one) => josa.startsWith(one)));
  return pair ? pair[end ? 0 : 1] : josa;
}

const DIGIT = [...'영일이삼사오육칠팔구'];
/** 1234000 → '일백이십삼만사천' (돈을 적을 때는 '일'을 빼지 않음) */
export function wonOf(n) {
  if (!Number.isSafeInteger(n) || n < 0) return '';
  if (!n) return '영';
  const four = (part) => [...String(part).padStart(4, '0')].map((c, i) => (c === '0' ? '' : DIGIT[c] + ['천', '백', '십', ''][i])).join('');
  const out = [];
  for (let [left, i] = [n, 0]; left; left = Math.floor(left / 10000), i += 1) if (left % 10000) out.unshift(four(left % 10000) + ['', '만', '억', '조', '경'][i]);
  return out.join('');
}
const numberOf = (text) => { const m = /^\s*(?:금|₩)?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*원?\s*$/.exec(text); return m ? Number(m[1].replace(/,/g, '')) : null; };
/** '2027-01-05', '2027. 1. 5.', '2027년 1월 5일', '20270105' → [2027, 1, 5] */
export function dateOf(text) {
  const m = /^\s*(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*(?:일|\.)?\s*$/.exec(text) ?? /^\s*((?:19|20)\d{2})(\d{2})(\d{2})\s*$/.exec(text);
  const [y, month, d] = m ? m.slice(1).map(Number) : [];
  return m && month >= 1 && month <= 12 && d >= 1 && d <= new Date(Date.UTC(y, month, 0)).getUTCDate() ? [y, month, d] : null;
}
const isName = (text) => /^[가-힣]{2,4}$/.test(text.trim());

/** 글의 모양들. fits: 이 열에 어울리는지, to: 바꾸기 (못 바꾸는 값은 그대로 둠) */
export const LOOKS = {
  as: { name: '그대로', to: (text) => text },
  comma: { name: '1,234,000', fits: (text) => numberOf(text) >= 1000, to: (text) => numberOf(text)?.toLocaleString('ko-KR') ?? text },
  won: { name: '일백이십삼만사천', fits: (text) => numberOf(text) >= 1000, to: (text) => (numberOf(text) === null ? text : wonOf(numberOf(text))) },
  long: { name: '2027년 1월 5일', fits: (text) => Boolean(dateOf(text)), to: (text) => { const d = dateOf(text); return d ? `${d[0]}년 ${d[1]}월 ${d[2]}일` : text; } },
  dots: { name: '2027. 1. 5.', fits: (text) => Boolean(dateOf(text)), to: (text) => { const d = dateOf(text); return d ? `${d.join('. ')}.` : text; } },
  wide: { name: '홍 길 동', fits: isName, to: (text) => (isName(text) ? [...text.trim()].join(' ') : text) },
};
/** 이 값들에 쓸 만한 모양들. 띄어 쓴 이름은 이름 열에서만 */
export function looksFor(values, isNames) {
  const own = values.map((text) => text.trim()).filter(Boolean);
  return Object.keys(LOOKS).filter((look) => look === 'as' || ((look !== 'wide' || isNames) && own.length && own.filter((text) => LOOKS[look].fits(text)).length >= own.length * 0.8));
}
