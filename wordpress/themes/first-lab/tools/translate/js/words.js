// 옮기기 전과 뒤에 글을 다듬는 일. 화면 없이 검사할 수 있는 계산만

const HANGUL = /[가-힣]/g;
const KANA = /[\u3041-\u3096\u30a1-\u30fa]/g;
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff]/g;
const LATIN = /[A-Za-z\u00c0-\u024f]/g;
const count = (text, kind) => text.match(kind)?.length ?? 0;
const COMMON = /\b(?:the|of|and|to|in|is|are|for|that|with|you|this|on|be|or|not|by|it|as|from|at|we|your|i|a|an|if|do|have|will|please)\b/gi;

export const LANGUAGES = { en: '영어', ja: '일본어', zh: '중국어' };

/** 어느 나라 말인지 → 'en'·'ja'·'zh'·'ko', 로마자를 쓰는 다른 말이면 'other', 글자가 없으면 null */
export function languageOf(text) {
  const some = text.slice(0, 200000);
  const [ko, kana, han, latin] = [HANGUL, KANA, HAN, LATIN].map((kind) => count(some, kind));
  if (!ko && !kana && !han && !latin) return null;
  const east = ko * 2 + (kana + han) * 2; // 한 글자가 로마자 두셋 몫
  if (east < latin) {
    const words = some.match(/[A-Za-z\u00c0-\u024f']+/g).length;
    return words > 40 && count(some, COMMON) / words < 0.12 ? 'other' : 'en';
  }
  if (ko > kana + han) return 'ko';
  return kana > (kana + han) * 0.06 ? 'ja' : 'zh';
}

const SOURCE = { en: /[A-Za-z]{2}/, ja: /[\u3041-\u3096\u30a1-\u30fa\u3400-\u9fff]/, zh: /[\u3400-\u9fff]/ };
const KEEP = [
  /^\S+@\S+\.\w+$/, /^(?:https?:\/\/|www\.)\S+$/i, // 메일·홈페이지 주소
  /^[^a-z]*\d[^a-z]*$/, // 'AB-1234', 'SKU 00812' 같은 번호
  /^[A-Z]{1,5}(?:[/&.-][A-Z]{1,4})*\.?$/, // USB, N/A, Q&A
];
/** 참고 문헌 한 줄. 옮기면 원문을 찾을 수 없어짐: '[3] Denny Britz, … 2017.' */
const REFERENCE = /^\s*\[\d+\]\s+\p{Lu}[\s\S]*\b(?:19|20)\d{2}\b/u;
const CITED = /^\p{Lu}[\p{L}\s.,&'’-]{1,60}\((?:19|20)\d{2}[a-z]?\)\s*(?:\[\d+\])?$/u; // 표 속 'Dyer et al. (2016) [8]'
/** 옮길 글인지. 숫자·주소·이미 한글인 것은 그대로 둠 */
export function worthSaying(text, lang) {
  const bare = text.trim();
  if (REFERENCE.test(bare) || CITED.test(bare)) return false;
  if (!SOURCE[lang].test(bare) || (lang === 'en' && !/[a-z]/.test(bare) && KEEP.some((one) => one.test(bare))) || KEEP.slice(0, 2).some((one) => one.test(bare))) return false;
  return count(bare, HANGUL) <= count(bare, LATIN) + count(bare, HAN) + count(bare, KANA);
}

/* ---------- 표 머리처럼 짧은 말 ---------- */
const SHORT = {
  en: `qty=수량|quantity=수량|unit price=단가|price=가격|unit=단위|amount=금액|total=합계|total amount=합계 금액|grand total=총합계|subtotal=소계|tax=세금|vat=부가세|discount=할인|shipping=배송비|balance due=남은 금액|
    item=품목|items=품목|description=내용|remarks=비고|remark=비고|note=참고|notes=참고|no.=번호|no=번호|date=날짜|due date=기한|invoice=송장|invoice no.=송장 번호|invoice number=송장 번호|invoice date=송장 날짜|
    po number=발주 번호|purchase order=발주서|quotation=견적서|packing list=포장 명세서|name=이름|address=주소|phone=전화|tel=전화|email=이메일|e-mail=이메일|fax=팩스|contact=연락처|signature=서명|title=직함|position=직책|department=부서|company=회사|
    customer=고객|supplier=공급업체|seller=판매자|buyer=구매자|bill to=청구처|ship to=배송지|status=상태|yes=예|no,=아니요|page=쪽|abstract=초록|references=참고 문헌|acknowledgements=감사의 글|acknowledgments=감사의 글|appendix=부록|
    love=사랑을 담아|with love=사랑을 담아|lots of love=사랑을 담아|best regards=감사합니다|warm regards=감사합니다|kind regards=감사합니다|regards=감사합니다|sincerely=감사합니다|yours sincerely=감사합니다|sincerely yours=감사합니다|running time=사용 시간|run time=사용 시간|sales=매출|revenue=매출|growth=성장률|market share=시장 점유율|warning=경고|caution=주의|danger=위험|contents=차례|table of contents=차례|index=찾아보기|specifications=사양|features=특징|troubleshooting=문제 해결|warranty=보증|model=모델|weight=무게|size=크기|color=색상|q&a=질의응답|
    january=1월|february=2월|march=3월|april=4월|may=5월|june=6월|july=7월|august=8월|september=9월|october=10월|november=11월|december=12월|
    jan=1월|feb=2월|mar=3월|apr=4월|jun=6월|jul=7월|aug=8월|sep=9월|oct=10월|nov=11월|dec=12월|mon=월|tue=화|wed=수|thu=목|fri=금|sat=토|sun=일`,
  ja: '数量=수량|単価=단가|金額=금액|合計=합계|小計=소계|消費税=소비세|納期=납기|備考=비고|品名=품명|品番=품번|型番=모델 번호|単位=단위|日付=날짜|氏名=이름|住所=주소|電話番号=전화번호|会社名=회사명|見積書=견적서|請求書=청구서|注文書=주문서|納品書=납품서|目次=차례|注意=주의|警告=경고|危険=위험|仕様=사양|保証書=보증서|定休日=정기 휴무|取扱説明書=사용 설명서|契約書=계약서|甲=갑|乙=을',
  zh: '数量=수량|單價=단가|单价=단가|金额=금액|金額=금액|合计=합계|合計=합계|总计=총계|小计=소계|交货期=납기|备注=비고|備註=비고|品名=품명|型号=모델|规格=규격|单位=단위|日期=날짜|姓名=이름|地址=주소|电话=전화|公司名称=회사명|报价单=견적서|发票=송장|合同=계약서|目录=차례|注意=주의|警告=경고|危险=위험|使用说明书=사용 설명서|说明书=설명서|甲方=갑|乙方=을',
};
const shorts = Object.fromEntries(Object.entries(SHORT).map(([lang, list]) => [lang, new Map(list.split('|').map((pair) => pair.trim().split(/=(?=[^=]+$)/)))]));
/** 'Qty:' → '수량:'. 모르는 말이면 undefined */
export function shortWord(text, lang) {
  const [, word, tail] = text.trim().match(/^(.*?)\s*([:：,]?)$/s);
  const whole = shorts[lang].get(text.trim().toLowerCase());
  if (whole) return whole;
  const found = shorts[lang].get(word.toLowerCase());
  return found && found + (tail === ',' ? ',' : tail && ':');
}

/* ---------- 옮기기 전 ---------- */
const PROPER = /^(?:[IVX]+|USA?|UK|EU|UN|LED|LCD|USB|CD|DVD|TV|PC|AC|DC|CEO|CFO|CTO|HR|IT|AI|PDF|URL|ID|FAQ|VAT|FOB|CIF|ISO|CE|FCC|KC|SMS|GPS|API|OK|PIN|QR|NASA|WHO|GDP|SKU|NATO|HDMI|WI-?FI)$/;
/** 모두 큰 글자로 쓴 문장은 틀리게 옮기므로 보통 글로: 'DO NOT OPEN THE COVER.' → 'Do not open the cover.' */
export function calm(text) {
  const words = text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  const loud = words.filter((w) => w.length > 1 && w === w.toUpperCase());
  if (loud.length < 2 || loud.length < words.length * 0.75) return text;
  let first = true;
  return text.replace(/[A-Za-z][A-Za-z'’-]*|[.!?:]\s/g, (part) => {
    if (/^[.!?:]\s$/.test(part)) { first = true; return part; }
    const small = PROPER.test(part) || part === 'I' ? part : part.toLowerCase();
    const out = first ? small[0].toUpperCase() + small.slice(1) : small;
    first = false;
    return out;
  });
}

/* ---------- 옮긴 뒤 ---------- */
const UNIT = '년|월|일|시|분|초|세|개|명|원|건|번|회|배|쪽|장|대|주|퍼센트|달러|유로|엔|위안|시간|개월|일간|년간|가지|단계|킬로|센티|미터|그램|만|억|천';
const FIXES = [
  [new RegExp(`(\\d) (?=(?:${UNIT})(?![가-힣]*습니))`, 'g'), '$1'], // '30 일' → '30일'
  [/([가-힣](?:는|은|에게|에서|를|을))이 (?=[가-힣])/g, '$1 이 '], // '우리는이 계약' → '우리는 이 계약'
  [/([가-힣]적) (인|으로) /g, '$1$2 '], // '간접적 인 손해'
  [/수(있|없)/g, (all, what, i, whole) => (/[을를할될일릴칠울열날낼설]\s$/.test(whole.slice(0, i)) ? `수 ${what}` : all)], // '할 수없는'
  [/([를]|[으]로|대상으로)(하지|하는|하여|합니다|하고|하며)/g, '$1 $2'],
  [/(책임을|의무를|영향을|도움을)(지지|지며|집니다|주지|줍니다|받지|받습니다)/g, '$1 $2'],
  [/(\d) %/g, '$1%'],
  [/([가-힣](?:에|까지|부터|하고|하여|때))이 (?=[가-힣])/g, '$1 이 '], // '사용 전에이 설명서'
  [/([가-힣]*[가-힣])을(?=[가-힣]{2})(?!지로|수록|지라도|지도|뿐|거리|거야|거예|것|까요|때|텐데|테니|정도|만큼)/g, (all, word) => (/(?:^|[^가-힣])(?:가|마|노|고)$|[있없했었았겠받먹읽찾많같높낮넣놓닫믿싶]$/.test(word) ? all : `${all} `)], // '사양을주의 깊게'
  [/알게(되|된|돼)/g, '알게 $1'],
  [/([는은할될갈볼을]) ?거(야|예요|죠)(?=[\s.,!?]|$)/g, '$1 거$2'], // '하는거야'
  [/(^|\s)(\d{1,2}월) (\d{4})(?=$|[^\d년])/g, '$1$3년 $2'], // '2월 2027'
  [/([가-힣]+) (된|됨|됩니다|되었습니다|되지|되는|되어|되고)(?=[\s.,)]|$)/g, (all, word, end) => (/^(?:잘|다|안|못|덜|더|꼭|이미|아직|수|것|게|지|도|만)$|[이가은는도만게지]$/.test(word) ? all : word + end)], // '누락 된'
  [/([가-힣]{2})를(?=[가-힣]{2})/g, '$1를 '], // '가이드를주의 깊게'
  [/\$ (\d)/g, '$$$1'],
  [/ +([.,!?])(?=\s|$)/g, '$1'],
];
/** 모델의 버릇(띄어쓰기) 바로잡기 */
const tidy = (ko) => FIXES.reduce((text, [from, to]) => text.replace(from, to), ko);

const ADDRESS = /[^\s<>()[\]]+@[A-Za-z\d-]+(?:\.[A-Za-z\d-]+)+/g;
const SITE = /(?:https?:\/\/|www\.)[^\s<>()가-힣]*[^\s<>()가-힣.,;:]/g;
/** 메일·홈페이지 주소까지 옮긴 것을 원래대로 */
const restore = (text, source) => [ADDRESS, SITE].reduce((out, kind) => {
  const real = source.match(kind) ?? [];
  let i = 0;
  return real.length && real.length === out.match(kind)?.length ? out.replace(kind, () => real[i++]) : out;
}, text);

/** 한두 글자를 고쳐 같은 말이 되는지 */
function close(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++) next.push(Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] <= most;
}
const WORD = /[A-Za-z][A-Za-z\d]{4,}/g;
/** 로마자로 남긴 이름을 잘못 베낀 것을 원문대로: 'tensor2tsenor' → 'tensor2tensor' */
function spell(text, source) {
  const real = [...new Set(source.match(WORD) ?? [])];
  const known = new Set(real.map((w) => w.toLowerCase()));
  return text.replace(WORD, (word) => (known.has(word.toLowerCase()) ? word : real.find((w) => close(word.toLowerCase(), w.toLowerCase(), word.length > 6 ? 2 : 1)) ?? word));
}

/** 모델이 자주 틀리는 말: [원문에 있으면, 이렇게 옮긴 것을, 이렇게] */
const TERMS = [
  [/\bTransformers?\b(?=.*\b(?:model|attention|encoder|decoder|layers?|network)\b)|\bthe Transformer\b|^Transformer \(/is, /변압기/g, '트랜스포머'],
  [/\bcordless\b/i, /코드가 ?없는|무선의/g, '무선'],
  [/\b(?:power|electric|cordless|hammer|impact) drill|\bdrill bits?\b/i, /교련|훈련/g, '드릴'],
  [/\bmanagement team\b/i, /관리 ?팀/g, '경영진'],
  [/説明書|说明书|說明書/, /사양(을|은|이|과|으로|에|의)?(?=[\s.,]|$)/g, (all, from = '') => tail('설명서', from)],
  [/濡らさない/, /물을 젖히지/g, '물에 적시지'],
  [/\bshare of (?:visitors|users|customers|sales)\b/i, /의 몫/g, ' 비중'],
];
const tail = (word, from) => word + ({ 을: '를', 은: '는', 이: '가', 과: '와', 으로: '로' }[from] ?? from); // 받침 없는 말로 바꿀 때 조사도
const PAPER = [ // 인공지능 논문의 말
  [/\bself-attention\b/i, /자해|자기 ?주의력?|자체 ?주의력?|자기 ?관심|셀프 ?주의/g, '셀프 어텐션'],
  [/\battention\b(?=.*\b(?:heads?|layers?|models?|mechanism|encoder|decoder|function|weights?|softmax|quer(?:y|ies))\b)|\b(?:heads?|layers?|multi-head|dot-product|encoder|decoder)\b.*\battention\b/is, /(^|[^가-힣])(?:주의력|주의|관심)(?! ?깊|하)/g, '$1어텐션'],
  [/\battention\b/i, /([가-힣])(?:주의력|주의|관심)(?= (?:메커니즘|머리|헤드|함수|기능|레이어|계층|가중치))/g, '$1 어텐션'],
  [/\battention\b/i, /어텐션(를|는|가|와|로)(?=[\s.,])/g, (_, end) => `어텐션${{ 를: '을', 는: '은', 가: '이', 와: '과', 로: '으로' }[end]}`],
  [/\bconstituency pars/i, /선거구 ?(?:구문 ?)?(?:파싱|분석)|선거구/g, '구문 구조 분석'],
  [/\bcheckpoints?\b/i, /검문소|체크 포인트/g, '체크포인트'], [/\bbeam (?:search|size)/i, /광속|광선/g, '빔'],
  [/\blabel smoothing\b/i, /(?:상표|라벨) ?(?:smoothing|스무딩|평활화)?/g, '레이블 스무딩'], [/\bperplexit/i, /난독증|혼란|당혹감/g, '퍼플렉서티'],
  [/\bdropout\b/i, /중퇴율|중퇴|탈락률|탈락/g, '드롭아웃'], [/\bdiscriminative\b/i, /차별적?/g, '판별'], [/\bconvolution/i, /컨볼루쿠탈|컨볼루션|컨볼루셔널/g, '합성곱'],
];
const terms = (text, source) => [...TERMS, ...PAPER].reduce((out, [when, from, to]) => (when.test(source) ? out.replace(from, to) : out), text);

const AGAIN = /(\S{1,12})(?:\s+\1){3,}/g;
/** 같은 말을 되풀이하는지: '당 당 당 당' */
const isLooping = (ko, source) => ko.search(AGAIN) >= 0 && source.search(AGAIN) < 0;

/** 옮기지 못하고 영어 문장이 그대로 남았는지 (낱말 여섯 개가 이어짐) */
export const isStray = (ko, source, lang) => isLooping(ko, source) || (lang === 'en' && /[a-z]/.test(source) && /[A-Za-z][a-z'’-]*(?:[ ,]+[a-z][a-z'’-]*){5}/.test(ko));

/** 문장 하나씩, 그래도 길면 쉼표·이음말에서 한 번 더 나눔. 꼬리표를 가르지는 않음 */
export function halves(text) {
  const spots = [...text.matchAll(/[.!?;:]\s+(?=[A-Z<(“"])|[。！？]|,\s+|\s(?=(?:and|which|that|where|while|because|but|to|with)\s)/g)].map((m) => m.index + m[0].length)
    .filter((i) => (text.slice(0, i).match(/<b /g) ?? []).length === (text.slice(0, i).match(/<\/b>/g) ?? []).length && i > text.length * 0.2 && i < text.length * 0.8);
  if (!spots.length) return [text];
  const ends = spots.filter((i) => /[.!?;:]\s+$|[。！？]$/.test(text.slice(0, i)));
  const cut = (ends.length ? ends : spots).reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a));
  return [text.slice(0, cut).trim(), text.slice(cut).trim()];
}

const ECHO = [/(^|[.!?] )([A-Z][^가-힣<]{24,}?[.!?]?) ?\((?=[가-힣])/g, /([가-힣]\.) ?([A-Z][^가-힣<]{24,})$/g];
/** 옮긴 글 앞뒤에 원문을 한 번 더 적은 것을 뗌: 'Unlisted values are ….(적지 않은 값은 …' */
export const unecho = (ko, source) => ECHO.reduce((out, kind) => out.replace(kind, (all, before, copy) => (source.includes(copy.trim()) && (copy.match(/[a-z]{2,}/g) ?? []).length > 4 ? before : all)), ko);
/** 띄어쓰기·주소·이름·되풀이를 바로잡음 */
const mend = (ko, source) => { const text = terms(spell(restore(tidy(ko), source), source), source); return isLooping(text, source) ? text.replace(AGAIN, '$1') : text; };
const ends = (source) => /[.。!?！？]["')\]]?$/.test(source.trim()) && !/\bNo\.$/.test(source.trim());
/** 꼬리표(<b id>)가 든 글도 화면에 보이는 것과 똑같이 다듬음 */
export function polishTagged(ko, source) {
  const text = mend(ko, source);
  return ends(source) ? text : text.replace(/([가-힣])\.((?:\s|<\/b>)*)$/, '$1$2');
}

/** 원문 끝의 부호와 앞뒤 빈칸을 되살림. 제목에 붙은 마침표, 약자에 붙은 조사도 뗌 */
export function polish(ko, source) {
  let text = mend(ko.trim(), source);
  text = text.replace(/([A-Za-z0-9.)])(?:은|는|이|가|을|를)$/, '$1');
  if (/^\s*\d+(?:\.\d+)*\s/.test(source)) text = text.replace(/^(\d+(?:\.\d+)*)(?=[가-힣])/, '$1 '); // '2 Background' → '2배경'
  if (!ends(source)) text = text.replace(/([가-힣])\.$/, '$1');
  return source.match(/^\s*/)[0] + text + source.match(/\s*$/)[0];
}

/* ---------- 관용구와 말투 ---------- */
/** 모델이 낱말 그대로 옮기는 영어 관용구를 쉬운 말로 풀어서 맡김: [찾을 말, 풀어 쓴 말] */
const EASY = [
  [/\bcan(?:'|’)?(?:t|not) wait to\b/gi, 'really want to'],
  [/\bcan(?:'|’)?(?:t|not) wait for\b/gi, 'am really looking forward to'],
  [/\blook(?:ing)? forward to hearing (?:back )?from you\b/gi, (all) => (/^looking/i.test(all) ? 'waiting for your reply' : 'will wait for your reply')],
  [/\bif (we|I) (?:don(?:'|’)t|do not) hear (?:back )?from you\b/gi, 'if you do not reply'],
  [/\b(school) is out\b/gi, '$1 vacation has started'],
  [/\b(I|he|she|they|we|you) made the (\w+ )?team(?=[.!?,;]|\s+(?:and|this|last|at|when|because|in)\b|$)/gi, (_, who, kind = '') => `${who} ${/^(?:they|we|you)$/i.test(who) ? 'were' : 'was'} selected for the ${kind}team`],
  [/\bplease find (?:attached|enclosed)\b/gi, 'I have attached'],
  [/\b(?:am|'m|’m) running late\b/gi, ' will be late'],
  [/\b(?:are|'re|’re) running late\b/gi, ' will be late'],
  [/\bgive (me|us) a call\b/gi, 'call $1'],
  [/(^|[.!?]\s+)sounds good(?=[.!,]|$)/gi, '$1That is a good idea'],
  [/(^|[.!?]\s+)take care(?=[.!,]|$)/gi, '$1Stay healthy'],
  [/\b(?:reply|text) (?:with )?["“]?([A-Z]{1,6}|\d)["”]? to\b/gi, 'send a reply with $1 to'],
  [/\bhow are you( doing)?\?/gi, 'How are you doing these days?'],
  [/\b(not (?:eat|drink|have|take)[^.!?]{0,40}) after midnight/gi, '$1 from midnight'],
  [/\bthis is a (?:friendly )?reminder (?:of|about|for|that)\b/gi, (all) => (/that$/i.test(all) ? 'please remember that' : 'this is a notice about')],
  [/\bget back to (you|me|us)\b/gi, 'reply to $1'],
];
/** 점을 찍은 줄임말. 그대로 두면 모델이 점을 문장 끝으로 알고 이름·날짜를 가름: 'Dr. Lee on Jan. 5' */
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const DAYS = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
const fullOf = (names, short) => names.find((name) => name.toLowerCase().startsWith(short.toLowerCase().slice(0, 3)));
const MONTH = '(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)';
const DOTTED = [
  [new RegExp(`\\b${MONTH}\\b\\.?(?= \\d)`, 'g'), (_, m) => fullOf(MONTHS, m)],
  [new RegExp(`(\\d(?:st|nd|rd|th)?) ${MONTH}\\b(?:\\.(?= \\d|,))?`, 'g'), (_, day, m) => `${day} ${fullOf(MONTHS, m)}`],
  [new RegExp(`\\b(Sun|Mon|Tues?|Wed|Thur?s?|Fri|Sat)\\b\\.?(?=,? (?:\\d|${MONTHS.join('|')}))`, 'g'), (_, d) => fullOf(DAYS, d)],
  [/\b(Dr|Mr|Mrs|Ms|Prof|Rev|Gen|Capt|Lt|Sgt|St|Mt)\.(?= ?\p{Lu})/gu, '$1'],
  [/\b(Figs?|Eqs?|Secs?|Ch|Chap|Vol|No|Nos|pp?|Art|Para|Ext|Tel|Ref|Refs|Tab|Apt|Rm)\.(?= ?[\d(])/gi, '$1'],
  [/\b(Co|Corp|Inc|Ltd|Dept|Univ|Assn|Bros)\.(?=,? (?:[a-z\d&(]|Ltd|Inc))/g, '$1'],
  [/\bal\.(?= |,)/g, 'al'],
  [/\be\. ?g\.,?/gi, 'for example'], [/\bi\. ?e\.,?/gi, 'that is,'], [/\bapprox\./gi, 'about'], [/\bvs\./gi, 'versus'],
  [/\betc\.(?= [a-z(]|[,;)])/gi, 'and so on'], [/\bw\/o\b/gi, 'without'],
  [/\b(a|p)\. ?m\.(?= \p{Lu}|$)/gu, (_, half) => `${half.toUpperCase()}M.`], [/\b(a|p)\. ?m\./g, (_, half) => `${half.toUpperCase()}M`],
  [/\bU\. ?S\.(?: ?A\.)?(?= )/g, 'US'], [/\bU\. ?K\.(?= )/g, 'UK'],
];
export const easy = (text) => [...DOTTED, ...EASY].reduce((out, [from, to]) => out.replace(from, to), text).replace(/ {2,}/g, ' ');

const NOUNS = /(?:바다|캐나다|소다|판다|수다|잔치마다|때마다|날마다|보다|마다)$/;
const bottom = (c) => (c.charCodeAt(0) - 0xac00) % 28; // 받침 (0 이면 없음)
const swapBottom = (c, to) => String.fromCharCode(c.charCodeAt(0) - bottom(c) + to);
/** 한 글 안에서 '했다'와 '합니다'가 섞이지 않게 문장 끝을 합니다체로 */
export function formally(ko) {
  return ko.replace(/^친애하는 ([^,.]{1,20}),$/, '$1께,').replace(/^안녕(?=[ ,!])/, '안녕하세요').replace(/([가-힣]*)([가-힣])니\?/g, (all, head, c) => (/[습머주언아]/.test(c) || bottom(c) === 17 ? all : `${head}${c}나요?`)).replace(/([가-힣]*)([가-힣])다(?=[.!]["”’]?(?:\s|<|$))/g, (all, head, c) => {
    if (c === '니' && head && bottom(head.at(-1)) === 17) return all; // 이미 '합니다'
    if (NOUNS.test(all)) return all;
    if (c === '는' && head) return `${head}습니다`; // 먹는다
    return head + ([0, 4, 8].includes(bottom(c)) ? `${swapBottom(c, 17)}니다` : `${c}습니다`); // 크다·한다·길다 / 있다
  }).replace(/([가-힣])어(?=[.!]["”’]?(?:\s|<|$))/g, (all, c) => ([18, 20].includes(bottom(c)) || c === '싶' ? `${c}습니다` : all)); // 있어·없어·했어·싶어
}

/* ---------- 긴 글을 문단으로 ---------- */
const END = /[.!?。！？:;]["'”’)\]]?$/;
/** 메일·PDF 에서 복사한 글은 문장 가운데서 줄이 바뀜 → 이어 붙임. 줄마다 길이가 비슷하고 끝맺지 않은 줄만 */
export function rejoin(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const widest = lines.map((l) => l.length).sort((a, b) => b - a)[Math.floor(lines.length / 10)] ?? 0;
  if (widest < 40 || widest > 130) return lines.join('\n');
  const out = [];
  for (const line of lines) {
    const last = out.at(-1);
    const joins = last && line.trim() && last.length > 0 && lastLine(last).length > widest * 0.7 && !END.test(last) && !/^\s*(?:[-*•·]|\d+[.)]|\([a-z\d]\))\s/.test(line);
    if (!joins) out.push(line);
    else if (/[a-z]-$/.test(last) && /^[a-z]/.test(line.trim())) out[out.length - 1] = last.slice(0, -1) + line.trim();
    else out[out.length - 1] = `${last}${/[\u3040-\u9fff]$/.test(last) ? '' : ' '}${line.trim()}`;
  }
  return out.join('\n');
}
const lastLine = (text) => text.slice(-130);
