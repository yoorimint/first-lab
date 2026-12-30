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
/** 성으로 시작하는 두세 글자 (두 글자 성이면 네 글자까지) */
export const PERSON = /^(?:(?:남궁|황보|제갈|선우|독고)[가-힣]{1,2}|[김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모은][가-힣]{1,2})$/;
export const mostly = (values, test) => { const own = values.filter(Boolean); return own.length > 0 && own.filter((text) => test.test(text)).length >= own.length * 0.8; };

/** 글의 모양들. fits: 이 열에 어울리는지, to: 바꾸기 (못 바꾸는 값은 그대로 둠) */
export const LOOKS = {
  as: { to: (text) => text },
  comma: { fits: (text) => numberOf(text) >= 1000, to: (text) => numberOf(text)?.toLocaleString('ko-KR') ?? text },
  won: { fits: (text) => numberOf(text) >= 1000, to: (text) => (numberOf(text) === null ? text : wonOf(numberOf(text))) },
  long: { fits: (text) => Boolean(dateOf(text)), to: (text) => { const d = dateOf(text); return d ? `${d[0]}년 ${d[1]}월 ${d[2]}일` : text; } },
  dots: { fits: (text) => Boolean(dateOf(text)), to: (text) => { const d = dateOf(text); return d ? `${d.join('. ')}.` : text; } },
  wide: { fits: isName, to: (text) => (isName(text) ? [...text.trim()].join(' ') : text) },
};
/** 이 값들에 쓸 만한 모양들. 띄어 쓴 이름은 이름 열에서만 */
export function looksFor(values, isNames) {
  const own = values.map((text) => text.trim()).filter(Boolean);
  return Object.keys(LOOKS).filter((look) => look === 'as' || ((look !== 'wide' || isNames) && own.length && own.filter((text) => LOOKS[look].fits(text)).length >= own.length * 0.8));
}
/** 처음에 골라 둘 모양: 돈은 쉼표, 엑셀의 날짜(2027-01-05)는 우리말 날짜 */
export function usualLook(values, name) {
  if (/금액|회비|비용|요금|가격|급여|대금|총액|납부|관리비|(?:비|료|금|원)$/.test(name) && looksFor(values).includes('comma')) return 'comma';
  return mostly(values, /^\d{4}-\d{2}-\d{2}$/) ? 'long' : 'as';
}
