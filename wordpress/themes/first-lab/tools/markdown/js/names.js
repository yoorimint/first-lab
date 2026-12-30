// 글에서 사람 이름과 회사 이름 찾기. 화면 없이 계산만 (검사: tests/test_markdown_tool.mjs)
import { FAMILY } from '../../mark/js/secrets.js';

const NAME = `(?:남궁|황보|제갈|선우|독고|[${FAMILY}])[가-힣]{2}`; // 성 + 두 글자
const WHO = '성명|이름|성함|대표이사|대표자|대표|담당자|담당|근로자|사용자|임차인|임대인|매도인|매수인|신청인|신고인|보호자|환자|학생|작성자|예금주|수령인|수취인|계약자|계약인|보증인|대리인|위임인|수임인|본인|배우자|세대주|강사|직원|사원';
const RANK = '님|씨|대표|이사|부장|차장|과장|대리|주임|팀장|실장|원장|사원|교수|선생|변호사|기사';
const JOSA = '(?:의|은|는|이|가|을|를|과|와|에게|께|께서|도)(?![가-힣])|(?![가-힣])';
/** 성씨로 시작해도 이름이 아닌 말. 서식의 칸 이름이 대부분 */
const NOT = new Set('성명 성함 이름 서명 주소 전화 이메일 전화번호 연락처 주민번호 신청인 신고인 신청서 신고서 신청일 신고일 신분증 대표자 담당자 사업주 사업장 사업자 관계 관계인 직위 직책 직급 소속 부서 금액 수량 단가 비고 합계 품목 인원 날짜 기간 구분 내용 번호 업태 종목 상호 정규직 계약직 계약서 계약일 이력서 이메일 이용자 이용권 이사회 전문가 조합원 고객님 고객명 회원 회원님 주민등록 주문자 주문일 지원자 지원금 현장 현금 임차인 임대인 임직원 임원 근로자 보호자 배우자 남자 여자 미정 없음 해당 변호사 이사장 한국인 외국인 성별 신입 신규 전원 전체 정상 정산 주간 연간 연구원 선생님 원장님 문의처 문의 안내 강사님 교수님 방문자 구매자 이의 이후 이상 이하 오전 오후 위원회 위원장 손자녀 현황 명부 명단 모임 남녀 전체 안내문 주문서 견적서 영수증 이름표 근무 근무지 근무부서'.split(' '));
/** 사람 이름처럼 생겼나. 칸 하나를 다 차지할 때는 두 글자·네 글자 이름도 */
const isName = (text) => new RegExp(`^(?:남궁|황보|제갈|선우|독고|[${FAMILY}])[가-힣]{1,3}$`).test(text) && !NOT.has(text);

/** 글 속에서는 '명부를', '하였던' 처럼 낱말과 토씨가 이름 꼴이 됨 */
const WORDY = /[를는에과와의을던]$/;
const SAID = [
  new RegExp(`(?:${WHO})(?:\\s*[:：]\\s*|\\s+)(${NAME})(?:${JOSA})`, 'g'),
  new RegExp(`(?:^|[^가-힣])(${NAME})\\s?[(（]\\s?이하`, 'g'),
  new RegExp(`(?:^|[^가-힣])(${NAME})\\s?(?:${RANK})(?![가-힣]{2})`, 'g'),
  new RegExp(`(?:^|[^가-힣])(${NAME})\\s?[(（](?:인|서명|날인|印)[)）]`, 'g'),
];
const LABEL_CELL = new RegExp(`^(?:${WHO}|직원명|사원명|학생명|환자명|고객명|점장|지점장|매니저|책임자|관리자|결재자|검토자|기안자|발표자|참석자|참가자|운전자|기사|의사|회원|고객|수신인|발신인|수신|발신|팀장|원장|부장|과장|감독|선수)(?:\\s?[(（].*)?$`);
const SHOP_CELL = /^(?:상호|회사|회사명|업체|업체명|거래처|거래처명|법인명|사업장명)$/;
const bare = (cell) => cell.replace(/\*\*|\s?[(（](?:인|서명|날인|印)[)）]\s*$/g, '').replace(/^([가-힣]) ([가-힣]) ?([가-힣])$/, '$1$2$3').trim();

/** 표의 줄들: '성명' 옆 칸, '이름' 열의 아래 칸들 */
function inTable(rows) {
  const out = [];
  const take = (label, cell) => {
    const text = bare(cell ?? '');
    const people = text.split(/\s*(?:[,·/、]|<br>)\s*/).map(bare);
    if (LABEL_CELL.test(label) && people.every(isName)) out.push(...people.map((one) => ({ kind: '이름', text: one })));
    else if (SHOP_CELL.test(label) && /^[가-힣A-Za-z\d&().㈜ ]{2,20}$/.test(text) && !NOT.has(text) && !SHOP_CELL.test(text) && !LABEL_CELL.test(text)) out.push({ kind: '회사', text });
  };
  for (const row of rows) row.forEach((cell, c) => take(bare(cell), row[c + 1]));
  rows[0].forEach((cell, c) => { for (const row of rows.slice(1)) take(bare(cell), row[c]); });
  return out;
}

const NOT_FIRM = /^(?:또는|및|등|해당|모든|으로|로|각|위|이|그|기타|비상장|상장|외국)$/;
const FIRM = /(?:(?:주식회사|유한회사)\s|\(주\)\s?|㈜\s?)([가-힣A-Za-z\d&]{2,20})|([가-힣A-Za-z\d&]{2,20})\s?(?:주식회사|유한회사|\(주\)|㈜)/g;
/** '한빛물류에서' → '한빛물류'. '대한제과'처럼 회사 이름의 끝일 수도 있는 말은 떼고 난 이름이 글에 또 나올 때만 */
function firmName(said, text) {
  const sure = said.replace(/(?:에서|에게|으로|은|는|을|를|의|에)$/, '');
  if (sure !== said) return sure.length > 1 ? sure : said;
  const less = said.replace(/[이가과와로]$/, '');
  return less !== said && less.length > 1 && text.split(less).length > text.split(said).length ? less : said;
}

/** 카톡에서 내보낸 대화의 말한 사람: 컴퓨터 '[김하늘] [오후 7:01] …', 휴대폰 '2026. 12. 28. 오후 7:01, 김하늘 : …' */
const TALKER = /^(?:\[([^\]\n]{1,20})\] \[(?:오전|오후) \d{1,2}:\d\d\]|\d{4}(?:\. ?|년 )\d{1,2}(?:\. ?|월 )\d{1,2}(?:\.|일) (?:오전|오후) \d{1,2}:\d\d, ([^:\n]{1,20}?) : )/;
/** 성을 떼고 부른 말 '하늘아', '하늘이가' → [{ text: '하늘', of: '김하늘' }] */
export function callsIn(text, people) {
  return people.filter((name) => new RegExp(`^${NAME}$`).test(name)).map((name) => ({ text: name.slice(-2), of: name }))
    .filter(({ text: given }) => new RegExp(`(?:^|[^가-힣])${given}(?:아|야|씨|님|네|랑|한테|이(?:가|는|랑|도|한테|네))(?![가-힣])`, 'm').test(text));
}

/** 글 전체 → [{ kind: '이름' | '회사', text }] */
export function namesIn(text) {
  const out = [];
  let rows = [];
  const flush = () => { if (rows.length) out.push(...inTable(rows)); rows = []; };
  for (const line of text.split('\n')) {
    if (/^\| .* \|$/.test(line)) { if (!/^\|(?: --- \|)+$/.test(line)) rows.push(line.slice(2, -2).split(' | ')); } else flush();
    const talker = TALKER.exec(line);
    if (talker) out.push({ kind: '이름', text: (talker[1] ?? talker[2]).trim() });
    for (const shape of SAID) for (const m of line.matchAll(shape)) if (!NOT.has(m[1]) && !WORDY.test(m[1])) out.push({ kind: '이름', text: m[1] });
    for (const m of line.matchAll(FIRM)) { const name = firmName(m[1] ?? m[2], text); if (!NOT_FIRM.test(name) && !NOT_FIRM.test(m[1] ?? m[2])) out.push({ kind: '회사', text: name }); }
  }
  flush();
  return out;
}
/** 직접 적은 말이 무엇인지: 이름표에 쓸 말 */
export const kindOfWord = (word) => (new RegExp(`^${NAME}$`).test(word) && !NOT.has(word) ? '이름' : /주식회사|\(주\)|㈜|(?:상사|물류|전자|건설|산업|식품|은행|병원|학교|컴퍼니|테크|그룹)$/.test(word) ? '회사' : '가림');
export const isLabel = (text) => NOT.has(text);
