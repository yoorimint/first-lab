// 숫자·단위·기호를 사람이 읽는 말로 풀어 줌. 목소리 모델은 숫자를 그대로 주면 전화번호와 '350g'을 뭉갬
const DIGITS = '영일이삼사오육칠팔구';
const SMALL = ['', '십', '백', '천'];
const BIG = ['', '만', '억', '조', '경'];
const ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];

const UNITS = { km: '킬로미터', cm: '센티미터', mm: '밀리미터', m: '미터', kg: '킬로그램', mg: '밀리그램', g: '그램', ml: '밀리리터', l: '리터', cc: '씨씨', kcal: '킬로칼로리', kwh: '킬로와트시', kw: '킬로와트', w: '와트', v: '볼트', hz: '헤르츠', tb: '테라바이트', gb: '기가바이트', mb: '메가바이트', kb: '킬로바이트', '㎡': '제곱미터', 'm²': '제곱미터', m2: '제곱미터', '㎏': '킬로그램', '㎝': '센티미터', '㎜': '밀리미터', '㎞': '킬로미터', '%p': '퍼센트포인트', '%': '퍼센트', '℃': '도', '°c': '도', '°': '도' };
const UNIT = Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|');
// 하나·둘로 세는 말. 뒤에 붙어 딴말이 되는 것(개월·개국, 대로, 장소…)은 뺌
const COUNTS = '시간|개(?!월|국|년|사|소|교|통)|명|마리|잔|병(?!동|실)|장(?!소)|권|벌|켤레|송이|그루|가지|곳|군데|조각|봉지|알|줄|달(?!러)|살|사람|통|그릇|공기|판|박스|상자|컵|캔|팩|채|건|곡|번째|끼|방울|숟갈|숟가락|스푼|큰술|작은술|모금|포기|자루|쌍|척|차례|바퀴|걸음|주먹|토막|배(?!송)|대(?!\\s*\\d)|시(?!간)';
const LETTERS = { A: '에이', B: '비', C: '씨', D: '디', E: '이', F: '에프', G: '지', H: '에이치', I: '아이', J: '제이', K: '케이', L: '엘', M: '엠', N: '엔', O: '오', P: '피', Q: '큐', R: '알', S: '에스', T: '티', U: '유', V: '브이', W: '더블유', X: '엑스', Y: '와이', Z: '지' };
const NAMES = { MP3: '엠피쓰리', MP4: '엠피포', '2D': '투디', '3D': '쓰리디', '4K': '포케이', '8K': '에잇케이', '4G': '포지', '5G': '파이브지', A4: '에이포', A3: '에이쓰리', B5: '비파이브', OK: '오케이', NASA: '나사', WIFI: '와이파이', 'WI-FI': '와이파이', KAIST: '카이스트', HOT: '핫', NEW: '뉴', SALE: '세일', OPEN: '오픈', BEST: '베스트', EVENT: '이벤트', VIP: '브이아이피' };

/** 1234 → 천이백삼십사 */
export function sino(text) {
  const n = String(text).replace(/,/g, '').replace(/^0+(?=\d)/, '');
  if (n === '0') return '영';
  if (n.length > 20) return spell(n);
  const groups = [];
  for (let end = n.length; end > 0; end -= 4) groups.push(n.slice(Math.max(0, end - 4), end));
  return groups.map((group, g) => {
    const said = [...group].map((d, i) => { const place = group.length - 1 - i; return d === '0' ? '' : (d === '1' && place ? '' : DIGITS[d]) + SMALL[place]; }).join('');
    if (!said) return '';
    return (g === 1 && said === '일' ? '' : said) + BIG[g]; // 일만이 아니라 만, 억부터는 일억
  }).reverse().join('');
}

/** 하나씩: 010 → 공일공 */
export const spell = (digits) => [...digits].map((d) => (d === '0' ? '공' : DIGITS[d])).join('');

/** 세는 말 앞: 3 → 세, 20 → 스무 */
function native(n) {
  if (n === 20) return '스무';
  return TENS[Math.floor(n / 10)] + ONES[n % 10];
}

const decimal = (text) => { const [whole, rest] = text.split('.'); return rest === undefined ? sino(whole) : `${sino(whole || '0')} 점 ${[...rest].map((d) => DIGITS[d]).join('')}`; };
const count = (text, unit) => {
  const n = Number(text.replace(/,/g, ''));
  const most = unit === '시' ? 12 : unit === '시간' ? 23 : unit === '살' ? 99 : 39; // 24시간·50명은 이십사 시간·오십 명
  if (unit === '대' && n % 10 === 0) return sino(text); // 20대는 나이
  return Number.isInteger(n) && n > 0 && n <= most ? native(n) : decimal(text.replace(/,/g, ''));
};
const month = (m) => ({ 6: '유', 10: '시' }[Number(m)] ?? sino(m)) + '월';
const hour = (h) => (Number(h) >= 1 && Number(h) <= 12 ? native(Number(h)) : sino(h));
const isDate = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
const NUM = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
const closed = (c) => (c.charCodeAt(0) - 0xac00) % 28 > 0; // 받침이 있는 글자

/** 차례가 중요함: 전화번호·날짜처럼 모양이 정해진 것 먼저, 남은 숫자는 마지막에 */
const RULES = [
  [/[\u200B\u2060\uFEFF\u00AD]+/g, ''], // 붙여 넣은 글에 숨은 글자
  [/https?:\/\/(?:www\.)?/gi, ''],
  // 알림말에 섞인 그림글자, ㅋㅋ, 끝을 끄는 물결
  [/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]+/gu, ' '],
  [/[ㄱ-ㅎㅏ-ㅣ]+/g, ' '],
  [/([가-힣])[~～]+(?=\s|[.!?,]|$)/g, '$1'],
  [/([.!?])\1+/g, '$1'],
  [/(^|[^가-힣])네가(?=[\s,.!?]|$)/g, '$1니가'], // '내가'와 같은 소리라 뜻이 바뀜
  // 전화번호·사업자번호·계좌번호
  [/(^|[^\d-])(0\d{1,2})[-.) ]{1,2}(\d{3,4})[-. ](\d{4})(?![\d-])/g, (_, a, ...p) => `${a}${p.slice(0, 3).map(spell).join(', ')}`],
  [/(^|[^\d-])(1\d{3})-(\d{4})(?![\d-])/g, (_, a, b, c) => `${a}${spell(b)}, ${spell(c)}`],
  [/(^|[^\d.,-])(11[29])(?=에|로|번(?:에|으로)|\s*(?:구급|신고|안전|상황실|소방|종합|[.!?]|$))/g, (_, a, n) => a + spell(n)], // 백십구가 아니라 일일구
  [/(^|[^\d.,-])(1\d{2,3})(?=(?:번)?(?:에|으로|로)\s*(?:바로\s*|먼저\s*)?(?:신고|전화|연락|문의|문자|상담))/g, (_, a, n) => a + spell(n)],
  // 날짜·시각
  [/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?!\d)/g, (all, y, m, d) => (isDate(m, d) ? `${sino(y)}년 ${month(m)} ${sino(d)}일` : all)],
  [/(\d+(?:-\d+){2,})/g, (all) => all.split('-').map(spell).join(', ')],
  [/((?:오전|오후)\s*)?(\d{1,2}):(\d{2})\s*[~～-]\s*((?:오전|오후)\s*)?(\d{1,2}):(\d{2})(?:까지|에(?![가-힣]))?/g, (_, half, a, b, half2, c, d) => {
    const [from, to] = [half ?? (a < 12 && c > 12 ? '오전 ' : ''), half2 ?? (a > 12 && c > 12 && c < 24 ? ' ' : '')]; // 13:00~21:00 은 오후 한 시부터 아홉 시까지
    return `${clock(a, b, from)}부터 ${clock(c, d, to).trim()}까지`;
  }],
  [/((?:오전|오후|새벽|아침|저녁|밤)\s*)?(\d{1,2}):(\d{2})(?!\d)/g, (all, half, h, m) => (Number(h) <= 24 && Number(m) < 60 ? clock(h, m, half) : all)],
  [/(\d+):(\d+)/g, (_, a, b) => `${sino(a)} 대 ${sino(b)}`],
  [/(\d{1,2})월(?!\s*[가-힣]*급)/g, (all, m) => (m >= 1 && m <= 12 ? month(m) : all)],
  [/(^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (all, a, x, y) => (Number(x) < Number(y) && Number(y) <= 10 && Number(x) <= 3 ? `${a}${sino(y)}분의 ${sino(x)}` : isDate(x, y) ? `${a}${month(x)} ${sino(y)}일` : all)],
  // 9시~오후 6시, 3~4명 → 세 명에서 네 명, 5~6만 원 → 오만 원에서 육만 원
  [/([시분일월년])\s*[~～]\s*(?=오전|오후|\d)/g, '$1부터 '],
  [new RegExp(`(${NUM})\\s*[~～]\\s*(${NUM})\\s*(${COUNTS})`, 'g'), (_, a, b, unit) => `${count(a, unit)} ${unit}에서 ${count(b, unit)} ${unit}`],
  [new RegExp(`(${NUM})\\s*[~～]\\s*(${NUM})\\s*((?:[천백십]?[만억]?\\s*원)|개월|일|월|년|분|초|층|주|세|도|위|호|회|인분|학년|${UNIT})`, 'gi'), '$1$3에서 $2$3'],
  [/([\d천백십만억조])\s*[~～]\s*(?=[\d₩$])/g, '$1에서 '],
  // 돈·온도·단위
  [new RegExp(`₩\\s*(${NUM}(?:[천백십]?[만억조]?))`, 'g'), '$1원'],
  [new RegExp(`\\$\\s*(${NUM}(?:[천백십]?[만억조]?))`, 'g'), '$1달러'],
  [new RegExp(`(^|[\\s(])[-−](${NUM})\\s*(?:℃|°C|도)`, 'gi'), '$1영하 $2도'],
  [/(^|[\s(])[-−](?=\d)/g, '$1마이너스 '],
  [new RegExp(`(${NUM})\\s*km\\/h`, 'gi'), '시속 $1km'],
  [new RegExp(`(${NUM})\\s*(${UNIT})(?![a-z])`, 'gi'), (_, n, unit) => `${decimal(n.replace(/,/g, ''))} ${UNITS[unit.toLowerCase()]}`],
  // 세는 말
  [new RegExp(`(^|[^\\d.,])(${NUM})\\s*(${COUNTS})`, 'g'), (_, a, n, unit) => `${a}${count(n, unit)} ${unit}`],
  [/((?:하루|한 달|일주일|매일|총|최대|최소|벌써|딱|각각|연속)(?:에)?\s*)(\d{1,2})\s*번(?!\s*(?:출구|버스|문제|국도|홈))/g, (_, a, n) => `${a}${count(n, '번')} 번`],
  [/(^|[^\d-])(\d{1,2})\s*번(?=\s*(?:더|씩|만|이나|정도|반복|이상|연속|연달아))/g, (_, a, n) => `${a}${count(n, '번')} 번`],
  // 로마자 줄임말
  [/(^|[^A-Za-z])B(\d{1,2})(?=층)/g, '$1지하 $2'],
  [/[A-Z0-9]+(?:-[A-Z]+)?(?![a-z])/g, (all) => NAMES[all] ?? all],
  [/\bWi-?Fi\b/gi, '와이파이'],
  [/(^|[^A-Za-z])([A-Z]{1,5})(?![A-Za-z])/g, (_, a, word) => a + [...word].map((c) => LETTERS[c]).join('')],
  [/\.com\b/gi, ' 닷컴'],
  [/@/g, ' 골뱅이 '],
  // 남은 숫자
  [/(\d)-(\d)/g, '$1 다시 $2'],
  [/(^|[^\d.,])(0\d+)(?![\d.])/g, (_, a, n) => a + spell(n)],
  [/(^|[^\d.,])0\s*원/g, '$1영 원'],
  [/(\d[\d,]*)([천백십])(?=[만억조]|\s*원|\s|$)/g, (_, n, tail) => (n === '1' ? '' : sino(n)) + tail],
  [/(^|[^\d.,])1만/g, '$1만'],
  [new RegExp(NUM, 'g'), (n) => decimal(n.replace(/,/g, ''))],
  // 기호
  [/\s*[×xX]\s*(?=[가-힣]*[영일이삼사오육칠팔구십백천만])/g, ' 곱하기 '],
  [/\s*\+\s*/g, ' 플러스 '],
  [/([가-힣])\s*=\s*/g, (_, c) => `${c}${closed(c) ? '은' : '는'} `],
  [/\s*&\s*/g, ' 앤드 '],
  [/[)\]」』>》〉](?=[가-힣])/g, ''],
  [/[([{「『<《〈)\]}」』>》〉·ㆍ|/•]+/g, ', '],
  [/["“”'‘’`*#_^\\→←©®™♥♡☆★※]+/g, ' '],
  [/[–—―]/g, ', '],
  [/[~～]/g, ' '],
  [/…/g, '.'],
  // 다듬기
  [/\s+/g, ' '],
  [/\s+([,.!?])/g, '$1'],
  [/,(?:\s*,)+/g, ','],
  [/,\s*([.!?])/g, '$1'],
  [/([.!?]),/g, '$1'],
  [/^[\s,]+|[\s,]+$/g, ''],
];

/** 13:30 → 오후 한 시 삼십 분. half 는 앞에 이미 적힌 오전·오후 */
const clock = (h, m, half) => {
  const late = Number(h) > 12 && Number(h) <= 24;
  return `${half || (Number(h) === 24 ? '밤 ' : late ? '오후 ' : '')}${hour(late ? h - 12 : h)} 시${Number(m) ? ` ${sino(m)} 분` : ''}`;
};

const solve = (text) => RULES.reduce((said, [find, say]) => said.replace(find, say), text).trim();
const FOREIGN = /[A-Za-z][A-Za-z'.&-]*(?:\s+[A-Za-z][A-Za-z'&-]*)*/g;

/** 한글로 못 푼 영어 이름들: 'Cafe Lune에서' → ['Cafe Lune'] */
export const foreign = (text) => [...new Set((solve(String(text).normalize('NFC')).match(FOREIGN) ?? []).map((word) => word.replace(/[.\s&'-]+$/, '')).filter((word) => /[a-z]{2}/i.test(word)))];

/** names: 이름마다 읽는 법 { 'Cafe Lune': '카페 룬' } */
export function reading(text, names = {}) {
  const known = Object.entries(names).filter(([, say]) => say?.trim()).sort(([a], [b]) => b.length - a.length);
  return solve(known.reduce((said, [word, say]) => said.replace(new RegExp(`(^|[^A-Za-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![A-Za-z])`, 'g'), (_, before) => before + say.trim()), String(text).normalize('NFC')));
}
