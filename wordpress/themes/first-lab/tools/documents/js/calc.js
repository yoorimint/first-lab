// 금액·번호 계산만 (화면과 무관 — tests/test_documents_tool.mjs 로 검사)

export const VAT_MODES = { add: '부가세 별도', incl: '부가세 포함', none: '부가세 없음' };

/** '1,234.5' → 1234.5 (숫자가 아니면 0) */
export function toNumber(value) {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export const won = (n) => Math.round(n).toLocaleString('ko-KR');

/** 소수 수량(0.1 × 3 등)에서 1원이 어긋나지 않게 정수로 바꿔 곱함 */
const multiply = (qty, price) => Math.round((Math.round(qty * 1000) * Math.round(price * 100)) / 100000);

/** 한 줄의 공급가액·세액. 할인 줄은 음수. 세액의 원 미만은 버림 */
export function lineAmount(item, vat) {
  const gross = multiply(toNumber(item.qty), Math.abs(toNumber(item.price)));
  const sign = item.discount ? -1 : 1;
  let supply = gross;
  let tax = 0;
  if (vat === 'add') tax = Math.floor(gross / 10);
  if (vat === 'incl') {
    supply = Math.round((gross * 10) / 11);
    tax = gross - supply;
  }
  return { supply: sign * supply || 0, tax: sign * tax || 0, total: sign * (supply + tax) || 0 };
}

export const isBlank = (item) => !String(item.name || '').trim() && !toNumber(item.price);

/** 문서 합계. 줄별 금액의 합이라 표의 세로 합과 항상 같음 */
export function totals(doc) {
  const lines = doc.items.filter((it) => !isBlank(it)).map((it) => lineAmount(it, doc.vat));
  const sum = (key) => lines.reduce((acc, line) => acc + line[key], 0);
  const total = sum('total');
  const hasBalance = [doc.prevDue, doc.paid].some((v) => String(v ?? '').trim());
  return {
    supply: sum('supply'), tax: sum('tax'), total,
    due: hasBalance ? total + toNumber(doc.prevDue) - toNumber(doc.paid) : null, // 둘 다 비우면 외상을 안 적는 문서
  };
}

const DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const SMALL = ['', '십', '백', '천'];
const BIG = ['', '만', '억', '조'];

/** 1234500 → '일백이십삼만사천오백' (금액란 관례대로 '일백'의 일을 적음) */
export function hangulAmount(n) {
  let rest = Math.abs(Math.round(n));
  if (!rest) return '영';
  let out = '';
  for (let group = 0; rest > 0; group += 1, rest = Math.floor(rest / 10000)) {
    const four = String(rest % 10000).split('').reverse();
    const text = four.map((d, i) => (d === '0' ? '' : DIGITS[d] + SMALL[i])).reverse().join('');
    if (text) out = text + BIG[group] + out;
  }
  return (n < 0 ? '마이너스 ' : '') + out;
}

export const formatBizNo = (value) => {
  const d = String(value || '').replace(/\D/g, '').slice(0, 10);
  return [d.slice(0, 3), d.slice(3, 5), d.slice(5)].filter(Boolean).join('-');
};

/** 사업자등록번호 끝자리(검증번호)가 맞는지 — 오타 확인용, 실제 등록 여부는 모름 */
export function validBizNo(value) {
  const d = String(value || '').replace(/\D/g, '').split('').map(Number);
  if (d.length !== 10) return false;
  const sum = [1, 3, 7, 1, 3, 7, 1, 3, 5].reduce((acc, w, i) => acc + w * d[i], 0) + Math.floor((d[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === d[9];
}

/** 이 기기의 날짜 'YYYY-MM-DD' */
export function localDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(ymd, days) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return y && m && d ? localDate(new Date(y, m - 1, d + days)) : '';
}

/** 같은 날짜 문서 다음 번호: 20261229-01, -02 … */
export function nextNumber(ymd, docs) {
  const head = String(ymd).replace(/-/g, '');
  const used = docs.map((d) => String(d.no || '')).filter((no) => no.startsWith(`${head}-`)).map((no) => toNumber(no.slice(9)));
  return `${head}-${String(Math.max(0, ...used) + 1).padStart(2, '0')}`;
}
