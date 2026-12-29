// 말로 한 숫자를 숫자로: '천 구백 구십 년' → '1990년', '열한 시 삼십오 분' → '11시 35분'
const ONES = Object.fromEntries([...'영일이삼사오육칠팔구'].map((c, i) => [c, i]));
Object.assign(ONES, { 공: 0, 륙: 6 });
const TENS = { 십: 10, 백: 100, 천: 1000 };
const BIG = { 만: 1e4, 억: 1e8, 조: 1e12 };
const DIGIT = '영공일이삼사오육륙칠팔구';
const SAID = `[0-9${DIGIT}십백천만억조]`;
const COUNTED = '퍼센트|프로|개월|년|월|일|시간|분|초|원|달러|유로|엔|킬로|키로|미터|센티|밀리|그램|톤|리터|평|층|호|번|회|명|인분|세|살|도|대|권|페이지|쪽|장|주|위|등|점|배|개|칸|건|곳|마리|차|학년|기';
const PLAIN = /^(년|월|일|시|분|호|번|층|학년|차|기|회)/; // 1,990년처럼 쉼표를 찍지 않는 것
const NATIVE_TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 };
const NATIVE_ONES = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const NATIVE = '시간|시|명|개|살|번|마리|분|대|장|권|가지|곳|군데|잔|병|달|주';
const after = (find) => (text, at) => find.test(text[at - 1] ?? '');
/** 낱말 앞, 또는 조사에 붙어 나온 숫자 */
const starts = (text, at) => !after(/[가-힣0-9.,]/)(text, at) || (after(/[가-힣]/)(text, at) && /\d/.test(text[at]));
const some = (object) => Object.keys(object).join('|');

const SPLIT = new RegExp(`[${DIGIT.slice(2)}] ?[${DIGIT.slice(2)}] ?[십백천]`); // '사이 천 원' 은 42천이 아님
/** '삼백 오십 만' → 3500000 */
export function valueOf(said) {
  let [all, part, one] = [0, 0, null];
  for (const [bit] of said.matchAll(/\d+|[가-힣]/g)) {
    if (/\d/.test(bit)) one = one === null ? Number(bit) : Number(`${one}${bit}`);
    else if (bit in ONES) one = one === null ? ONES[bit] : one * 10 + ONES[bit]; // '일 구 구 공' 처럼 하나씩 부른 것
    else if (bit in TENS) { part += (one ?? 1) * TENS[bit]; one = null; } else { all += ((part + (one ?? 0)) || 1) * BIG[bit]; part = 0; one = null; }
  }
  return all + part + (one ?? 0);
}

/** 3500000 → '350만' */
function show(value, unit) {
  if (PLAIN.test(unit) && value < 1e4) return String(value);
  const out = [];
  let left = value;
  for (const [name, size] of [['조', 1e12], ['억', 1e8], ['만', 1e4]]) { const n = Math.floor(left / size); if (n) out.push(`${n.toLocaleString('ko-KR')}${name}`); left %= size; }
  if (left || !out.length) out.push(left.toLocaleString('ko-KR'));
  return out.join(' ');
}

const glue = (value, unit) => { const text = show(value, unit); return `${text}${/[만억조]$/.test(text) ? ' ' : ''}${unit === '퍼센트' || unit === '프로' ? '%' : unit}`; };

// [찾을 것, 바꿀 말, 앞 글자 보기(없으면 starts)]. 앞을 돌아보는 정규식은 옛 아이폰에서 도구가 통째로 안 열려 쓰지 않음
const RULES = [
  // 전화번호: 공일공 …
  [new RegExp(`[공영0] ?[일1] ?[공영0]((?: ?[0-9${DIGIT}]| ?-){8,10})(?![0-9${DIGIT}])`, 'g'), (whole, rest) => { const n = [...rest.replace(/[ -]/g, '')].map((c) => ONES[c] ?? c).join(''); return n.length === 8 ? `010-${n.slice(0, 4)}-${n.slice(4)}` : whole; }],
  // 삼 점 오 퍼센트
  [new RegExp(`(${SAID}(?: ?${SAID})*) 점 ([0-9${DIGIT}](?: ?[0-9${DIGIT}])*) ?(퍼센트|프로|배|킬로|키로|센티|밀리|미터|평|도)`, 'g'), (_, a, b, unit) => `${valueOf(a)}.${[...b.replaceAll(' ', '')].map((c) => ONES[c] ?? c).join('')}${/퍼|프/.test(unit) ? '%' : unit}`],
  // 삼백오십만 원, 이천이십육 년. '십·백·천·만'이나 숫자가 들어 있을 때만 ('이 일', '오 분' 은 다른 말일 수 있음)
  [new RegExp(`(만 (?=[^만]*(?:세|살)))?(${SAID}(?: ?${SAID})*?) ?(${COUNTED})`, 'g'), (whole, age, said, unit, at, all) => {
    if (!/[십백천만억조]/.test(said) || (said === '만' && unit !== '원' && unit !== '명') || SPLIT.test(said)) return whole;
    if (/^(일|월|기|도|대|주|위|등|차|장|점|세|번|회|호)$/.test(unit) && /^[가-힣]/.test(all.slice(at + whole.length)) && !TAIL.test(all.slice(at + whole.length))) return whole; // '십 일정', '백 도로'
    return `${age ?? ''}${glue(valueOf(said), unit)}`;
  }],
  // 일월 오일: 달과 날이 이어지면 숫자
  [new RegExp(`(십[일이]?|[일이삼사오유육칠팔구시]) ?월 ?((?:[이삼]?십)?[일이삼사오육칠팔구]|[이삼]?십) ?일(?=$|[ .,?!]|에|부터|까지|은|이|날|자)`, 'g'), (_, month, day) => `${{ 유: 6, 시: 10 }[month] ?? valueOf(month)}월 ${valueOf(day)}일`],
  // 칠 월
  [new RegExp(`([일이삼사오육칠팔구]) ?월(?=말|초|달|$|[ .,?!]|에|부터|까지|은|이|의|도|\\d)(?! ?세)`, 'g'), (whole, n) => (/[일이]/.test(n) && !whole.includes(' ') ? whole : `${ONES[n]}월`)],
  [new RegExp(`유월(?=[ .,?!]|에|부터|까지|$)`, 'g'), () => '6월'],
  [new RegExp(`시월(?=[ .,?!]|에|부터|까지|$)`, 'g'), () => '10월'],
  // 열한 시, 스물다섯 살
  [new RegExp(`(${some(NATIVE_TENS)}) ?(${some(NATIVE_ONES)})? ?(${NATIVE})(?=$|[^가-힣]|${'에|은|는|이|가|을|를|의|도|만|씩|쯤|정도|부터|까지|으로|로|이나|이서|반|째|입|였|이었'})`, 'g'), (_, ten, one, unit) => `${NATIVE_TENS[ten] + (NATIVE_ONES[one] ?? 0)}${unit}`],
  [new RegExp(`(두|세|네|다섯|여섯|일곱|여덟|아홉) ?시(?=$|[ .,?!]|에|부터|까지|쯤|경|반|정각|로|이)(?! ?간)`, 'g'), (_, n) => `${NATIVE_ONES[n]}시`],
  [/((?:오전|오후|새벽|아침|저녁|낮|밤) )한 ?시/g, (_, when) => `${when}1시`],
  // 시각·날짜 뒤에 붙은 한 자리: 3시 오 분, 7월 오 일
  [new RegExp(`(\\d시 )([일이삼사오육칠팔구]) ?분`, 'g'), (_, front, n) => `${front}${ONES[n]}분`, () => true],
  [new RegExp(`(\\d월 )([일이삼사오육칠팔구]) ?일(?![가-힣]*(?:정|이 있))`, 'g'), (_, front, n) => `${front}${ONES[n]}일`, () => true],
  // 숫자로 들은 전화번호: 010 2345 6789
  [/010[ -]?(\d{4})[ -]?(\d{4})(?!\d)/g, (_, a, b) => `010-${a}-${b}`, (text, at) => !after(/\d/)(text, at)],
  // 38000원 → 3만 8,000원, '9홉시' → '9시'
  [/(\d{4,9})원(고(?= ))?/g, (_, n, and) => `${show(Number(n), '원')}${n % 1e4 ? '' : ' '}원${and ? '이고' : ''}`],
  [/([2-9]|1[0-2])(?:홉|곱|덟|섯) ?시(?=$|[ .,?!]|에|부터|까지|쯤)/g, (_, n) => `${n}시`],
  // 앞말에 붙은 숫자는 띄움: '포맷은35밀리'
  [/[가-힣](?=\d)/g, (whole) => (/[제약만총단각매최월년시분억조천백십]/.test(whole) ? whole : `${whole} `), after(/[가-힣]/)],
  [/ (?=(?:년|월|일|시|분|초|원|명|살|%|가지|개|건|번|층|호|배|주|달|권|장|대|평|잔|마리)(?:$|[^가-힣]|에|은|는|이|가|을|를|의|도|만|씩|쯤|로|부터|까지|입|정도))/g, () => '', after(/\d/)],
  [/\d[년월일시](?=\d)/g, (whole) => `${whole} `, () => true],
];
const TAIL = /^(에|은|는|이|가|을|를|의|도|만|씩|쯤|정도|부터|까지|으로|로|이나|날|째|간|입|였|과|와|경|말|초|차|대|분)/;

/** 규칙 하나로 바꿀 곳 [{ from, to, now }] */
function places(text, [find, change, fits = starts]) {
  const out = [];
  find.lastIndex = 0;
  for (let m = find.exec(text); m; m = find.exec(text)) {
    const from = m.index;
    if (!fits(text, from)) { find.lastIndex = from + 1; continue; } // 한 글자 뒤부터 다시
    const now = change(...m, from, text);
    if (now !== m[0]) out.push({ from, to: from + m[0].length, now });
  }
  return out;
}

export const toDigits = (text) => RULES.reduce((line, rule) => places(line, rule).reverse().reduce((now, p) => now.slice(0, p.from) + p.now + now.slice(p.to), line), text);

/** 낱말 [{ text, from, to }] 에서 숫자를 바꿈. 여러 낱말이 한 숫자면 하나로 합침 */
export function tidyNumbers(words) {
  let list = words;
  for (const rule of RULES) {
    const text = list.map((w) => w.text).join(' ');
    const ends = [];
    list.reduce((n, w) => { ends.push(n + w.text.length); return n + w.text.length + 1; }, 0);
    for (const { from, to, now } of places(text, rule).reverse()) {
      const [a, b] = [ends.findIndex((e) => e >= from), ends.findIndex((e) => e >= to)];
      const begin = a ? ends[a - 1] + 1 : 0;
      const whole = text.slice(begin, from) + now + text.slice(to, ends[b]);
      const span = list.slice(a, b + 1);
      const parts = whole.split(' ');
      const [start, stop] = [span[0].from, span.at(-1).to];
      const each = (stop - start) / parts.length;
      list = [...list.slice(0, a), ...parts.map((part, i) => ({ text: part, from: start + i * each, to: start + (i + 1) * each, sure: Math.min(...span.map((w) => w.sure ?? 1)) })), ...list.slice(b + 1)];
    }
  }
  return list;
}
