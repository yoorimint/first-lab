// 가계부 도구: 카드사·은행마다 다른 표를 바르게 읽고, 겹침·취소·카드값을 두 번 세지 않는지. node --test tests/test_ledger_tool.mjs
// 열 이름은 공개된 가계부 코드들에서 모은 실제 양식의 이름, 내용은 모두 지어낸 것
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (path) => import(new URL(path, TOOLS));
const [R, B, S, { cellOf, dateOf }, { toXlsx }, { openBook }, XLSX, { toBook }, U] = await Promise.all(['ledger/js/read.js', 'ledger/js/book.js', 'ledger/js/sorts.js', 'excel/js/cells.js', 'excel/js/write.js', 'excel/js/open.js', 'excel/vendor/sheetjs-0.20.3/xlsx.js', 'ledger/js/save.js', 'excel/js/unlock.js'].map(at));

const sheet = (text, merges = []) => ({ name: '표', merges, grid: text.trim().split('\n').map((l) => l.split('|').map((c) => cellOf(c.trim()))) });
const read = (text, merges) => R.readSheet(sheet(text, merges), { year: 2026 });
const spent = (rows, set) => [...B.tally(rows, set).months.values()].reduce((n, m) => n + m.spent, 0);
const brief = (rows) => rows.map((r) => `${r.day} ${r.time} ${r.who} ${r.way === 'in' ? '+' : ''}${r.amount}${r.off ? ` ${r.off}` : ''}`);

/** 회사마다 같은 석 줄: 12/3 스타벅스 6,100 · 12/5 이마트 32,000 · 12/6 하이마트 230,000(할부) */
const CARDS = {
  신한카드: '이용일자|카드번호|이용가맹점|이용금액|승인번호\n2026.12.03|1234|스타벅스|6,100|111\n2026.12.05|1234|이마트|32,000|112\n2026.12.06|1234|하이마트|230,000|113',
  '신한카드 거래일': '거래일자|가맹점명|이용금액|승인번호\n2026.12.03 18:20|스타벅스|6100|111\n2026.12.05 10:10|이마트|32000|112\n2026.12.06 11:00|하이마트|230000|113',
  삼성카드: '카드번호|승인일자|승인시각|가맹점명|승인금액(원)|일시불할부구분|취소여부|승인번호\n1234|2026.12.03|18:20:01|스타벅스|6,100|일시불|N|111\n1234|2026.12.05|10:10:00|이마트|32,000|일시불|N|112\n1234|2026.12.06|11:00:00|하이마트|230,000|할부|N|113',
  현대카드: '홍*동님 이용대금명세서|||||\n결제일|2026년 12월 12일||||\n이용일|이용카드|이용가맹점|이용금액|할부/회차|결제원금\n26. 12. 03|본인|스타벅스|6,100||6,100\n26. 12. 05|본인|이마트|32,000||32,000\n26. 12. 06|본인|하이마트|230,000|3/1|76,667\n합계|||268,100||114,767',
  '현대카드 날짜': '이용일|이용카드|이용가맹점|이용금액|회차\n2026년 12월 03일|M|스타벅스|6,100원|\n2026년 12월 05일|M|이마트|32,000원|\n2026년 12월 06일|M|하이마트|230,000원|1/3',
  국민카드: '카드이용내역|||||||\n조회기간|2026.12.01 ~ 2026.12.31||||||\n이용일|이용시간|이용고객명|이용카드명|이용하신곳|국내이용금액(원)|해외이용금액($)|상태\n26.12.03|18:20|홍길동|노리|스타벅스|6,100|0|전표매입\n26.12.05|10:10|홍길동|노리|이마트|32,000|0|전표매입\n26.12.06|11:00|홍길동|노리|하이마트|230,000|0|전표매입',
  '국민카드 명세서': '이용일자|이용카드|구분|이용하신 가맹점|이용금액|할부개월|회차|원금\n26.12.03|노리|일시불|스타벅스|6,100|||6,100\n26.12.05|노리|일시불|이마트|32,000|||32,000\n26.12.06|노리|할부|하이마트|230,000|3|1|76,667\n|||일시불 소계|38,100|||38,100\n|||합계|268,100|||114,767',
  롯데카드: '이용일자|이용시간|이용카드|이용가맹점|이용금액|취소여부\n20261203|1820|로카|스타벅스|6100|N\n20261205|1010|로카|이마트|32000|N\n20261206|1100|로카|하이마트|230000|N',
  하나카드: '카드이용내역조회||||||\n2026.12.01~2026.12.31||||||\n이용일|이용시간|이용카드|승인번호|가맹점명|승인금액|상태\n2026.12.03|18:20|1Q|111|스타벅스|6,100|정상\n2026.12.05|10:10|1Q|112|이마트|32,000|정상\n2026.12.06|11:00|1Q|113|하이마트|230,000|정상\n정상승인건수|3||||268,100|',
  우리카드: '이용일자|이용시간|이용카드|이용가맹점(은행)명|매출구분|이용금액(원)|할부기간\n2026-12-03|18:20:00|정석|스타벅스|일시불|6,100|0\n2026-12-05|10:10:00|정석|이마트|일시불|32,000|0\n2026-12-06|11:00:00|정석|하이마트|할부|230,000|3',
  '비씨·기업': '이용구분|승인일시|카드번호|카드별명|이용가맹점명|승인금액|승인번호\n국내|2026-12-03 18:20:00|1|회식|스타벅스|6100|111\n국내|2026-12-05 10:10:00|1|회식|이마트|32000|112\n국내|2026-12-06 11:00:00|1|회식|하이마트|230000|113',
  '해가 없는 명세서': '2026년 12월 명세서|||\n이용일|이용하신 곳|이용금액|비고\n12/03|스타벅스|6,100|\n12/05|이마트|32,000|\n12/06|하이마트|230,000|할부',
};
test('카드사마다 다른 열 이름을 읽음', () => {
  for (const [name, text] of Object.entries(CARDS)) {
    const got = read(text);
    assert.ok(got, `${name}: 제목 줄을 못 찾음`);
    assert.deepEqual(got.rows.map((r) => [r.day, r.who, r.amount, r.way, r.off ?? '']), [['2026-12-03', '스타벅스', 6100, 'out', ''], ['2026-12-05', '이마트', 32000, 'out', ''], ['2026-12-06', '하이마트', 230000, 'out', '']], name);
    assert.equal(got.bank, false, name);
    assert.equal(spent(got.rows), 268100, name);
  }
});
test('카드사 파일 두 개를 어떤 짝으로 넣어도: 같은 카드면 한 번만, 다른 카드면 따로 셈', () => {
  const all = Object.entries(CARDS).map(([name, text]) => [name, read(text).rows]);
  for (const [a, one] of all) for (const [b, two] of all) {
    const [x, y] = [B.maker(a), B.maker(b)];
    const other = x && y && x !== y; // 12/29 방문자: 구독료를 카드 두 장으로 같은 날 냈더니 하나가 '이미 있음'으로 빠짐
    const got = B.merge(B.merge([], one, a).rows, two, b);
    assert.equal(got.twice.length, other ? 0 : 3, `${a} + ${b}`);
    assert.equal(spent(got.rows), other ? 536200 : 268100, `${a} + ${b}`);
  }
});

/** 은행마다: 12/3 체크카드 스타벅스 6,100 · 12/14 신한카드값 268,100 · 12/25 급여 +2,850,000 */
const BANKS = {
  카카오뱅크: '카카오뱅크 거래내역|||||\n거래일시|구분|거래금액|거래 후 잔액|거래구분|내용\n2026.12.03 18:20:11|출금|-6,100|993,900|체크카드결제|스타벅스\n2026.12.14 09:00:00|출금|-268,100|725,800|자동이체|신한카드\n2026.12.25 09:00:00|입금|2,850,000|3,575,800|일반입금|(주)퍼스트',
  토스뱅크: '거래 일시|적요|거래 유형|거래 기관|거래 금액|거래 후 잔액|메모\n2026.12.03 18:20:11|스타벅스|체크카드결제||-6,100|993,900|\n2026.12.14 09:00:00|신한카드|자동이체|신한은행|-268,100|725,800|\n2026.12.25 09:00:00|(주)퍼스트|입금|국민은행|2,850,000|3,575,800|',
  국민은행: '거래일시|적요|보낸분/받는분|송금메모|출금액|입금액|잔액|거래점\n2026.12.03 18:20:11|체크카드|스타벅스||6,100|0|993,900|\n2026.12.14 09:00:00|CMS|신한카드||268,100|0|725,800|\n2026.12.25 09:00:00|급여|(주)퍼스트||0|2,850,000|3,575,800|',
  신한은행: '거래일자|거래시간|적요|출금(원)|입금(원)|내용|잔액(원)|거래점\n2026-12-03|18:20:11|체크|6,100|0|스타벅스|993,900|\n2026-12-14|09:00:00|신용카드|268,100|0|신한카드|725,800|\n2026-12-25|09:00:00|급여|0|2,850,000|(주)퍼스트|3,575,800|',
  우리은행: 'No.|거래일시|적요|기재내용|찾으신금액|맡기신금액|거래후 잔액|취급점|메모\n1|2026.12.25 09:00|급여|(주)퍼스트|0|2850000|3575800||\n2|2026.12.14 09:00|카드|신한카드|268100|0|725800||\n3|2026.12.03 18:20|체크우리|스타벅스|6100|0|993900||',
  농협은행: '순번|거래일시|출금금액|입금금액|거래후잔액|거래내용|거래기록사항|거래점|거래메모\n1|2026/12/03 18:20:11|6,100|0|993,900|체크카드|스타벅스||\n2|2026/12/14 09:00:00|268,100|0|725,800|CMS|신한카드||\n3|2026/12/25 09:00:00|0|2,850,000|3,575,800|급여|(주)퍼스트||',
  케이뱅크: '거래일시|입출금구분|거래금액|거래후잔액|거래내용|메모\n2026-12-03 18:20:11|출금|6,100|993,900|스타벅스|체크카드\n2026-12-14 09:00:00|출금|268,100|725,800|신한카드|\n2026-12-25 09:00:00|입금|2,850,000|3,575,800|(주)퍼스트|',
};
test('은행마다 다른 열 이름, 카드값은 카드 내역이 없을 때만 셈', () => {
  for (const [name, text] of Object.entries(BANKS)) {
    const got = read(text);
    assert.ok(got?.bank, name);
    assert.deepEqual([...got.rows].sort((a, b) => (a.day < b.day ? -1 : 1)).map((r) => [r.day, r.who, r.amount, r.way]), [['2026-12-03', '스타벅스', 6100, 'out'], ['2026-12-14', '신한카드', 268100, 'out'], ['2026-12-25', '(주)퍼스트', 2850000, 'in']], name);
    assert.equal(spent(got.rows), 274200, `${name}: 통장만`);
    assert.equal(spent(got.rows, { bills: false }), 6100, `${name}: 카드값 빼기`);
    assert.equal(B.tally(got.rows).months.get('2026-12').earned, 2850000, name);
    assert.equal(spent(B.merge(got.rows, read(CARDS.삼성카드).rows, '삼성카드').rows), 268100 * 2, `${name}: 다른 카드의 파일만 있으면 카드값을 그대로 셈`);
    for (const list of Object.values(CARDS)) assert.equal(spent(B.merge(got.rows, read(list).rows, '신한카드').rows), 268100, `${name}: 체크카드와 카드값을 두 번 세지 않음`);
  }
});

test('취소: 줄이 따로 나와도, 원래 줄에 적혀도, 음수로 나와도 같은 값', () => {
  const head = '이용일자|이용가맹점|이용금액|승인번호|취소여부\n2026-12-01|이마트|10,000|1|N\n';
  for (const [name, tail, want] of [
    ['원래 줄에 Y', '2026-12-02|쿠팡|50,000|2|Y', 10000],
    ['원래 줄에 취소', '2026-12-02|쿠팡|50,000|2|취소', 10000],
    ['취소 줄이 따로', '2026-12-02|쿠팡|50,000|2|N\n2026-12-03|쿠팡|50,000|2|취소', 10000],
    ['음수 줄이 따로', '2026-12-02|쿠팡|50,000|2|N\n2026-12-03|쿠팡|-50,000|2|취소', 10000],
    ['승인번호가 없음', '2026-12-02|쿠팡|50,000||N\n2026-12-03|쿠팡|50,000||승인취소', 10000],
    ['같은 값이 두 번, 하나만 취소', '2026-12-02|쿠팡|50,000|2|N\n2026-12-02|쿠팡|50,000|3|N\n2026-12-03|쿠팡|50,000|3|취소', 60000],
    ['지난달에 산 것을 돌려받음', '2026-12-03|쿠팡|-50,000||', -40000],
  ]) assert.equal(spent(read(head + tail).rows), want, name);
  assert.equal(spent(read('이용일|가맹점명|승인금액|매입취소금액|상태\n2026-12-01|쿠팡|50,000|20,000|정상').rows), 30000, '일부 취소');
  assert.equal(spent(read('이용일|이용하신곳|국내이용금액|상태\n2026-12-01|쿠팡|50,000|취소전표매입').rows), -50000, '환불 전표');
  const [nov, dec] = [read('이용일자|이용가맹점|이용금액|승인번호|취소여부\n2026-11-30|쿠팡|50,000|2|N'), read('이용일자|이용가맹점|이용금액|승인번호|취소여부\n2026-12-01|쿠팡|50,000|2|취소')];
  assert.equal(spent(B.merge(nov.rows, dec.rows, '카드').rows), 0, '다음 달 파일에서 취소');
});

test('겹친 파일과 정말 두 번 쓴 것', () => {
  const head = '이용일자|이용가맹점|이용금액\n';
  const two = read(`${head}2026-12-01|GS25|1,500\n2026-12-01|GS25|1,500`).rows;
  assert.equal(spent(B.merge([], two, 'a').rows), 3000, '한 파일의 같은 줄은 둘 다');
  assert.equal(spent(B.merge(B.merge([], two, 'a').rows, two, 'b').rows), 3000, '같은 파일을 또 넣어도 그대로');
  const cut = read(`${head}2026-12-01|스타벅스강|6,100`).rows;
  assert.equal(B.merge(cut, read(`${head}2026-12-01|스타벅스강남점|6,100`).rows, 'b').twice.length, 1, '잘린 이름');
  assert.equal(B.merge(cut, read(`${head}2026-12-01|이디야커피|6,100`).rows, 'b').twice.length, 0, '다른 가게');
  const installment = read('이용일|이용가맹점|이용금액|회차\n2026-10-05|하이마트|600,000|1').rows;
  assert.equal(spent(B.merge(installment, read('이용일|이용가맹점|이용금액|회차\n2026-10-05|하이마트|600,000|2').rows, 'b').rows), 600000, '할부는 한 번');
});

test('같은 회사의 카드 두 장은 끝 번호로 가림', () => {
  const card = (no) => read(`카드번호|이용일자|이용가맹점|이용금액\n${no}|2026-12-07|넷플릭스|17,000`).rows;
  for (const [a, b, want] of [['5310-****-****-9912', '5310-****-****-1004', 34000], ['5310-****-****-9912', '본인 9912', 17000], ['본인 912', '9912', 17000], ['본인', '9912', 17000], ['가족 1234', '본인 9912', 34000]]) assert.equal(spent(B.merge(B.merge([], card(a), '신한카드').rows, card(b), '신한카드').rows), want, `${a} + ${b}`);
  const file = (name) => read('날짜|쓴 곳|금액\n2026-12-07|꽃집|17,000').rows.length && B.merge(B.merge([], read('날짜|쓴 곳|금액\n2026-12-07|꽃집|17,000').rows, '모임 2025').rows, read('날짜|쓴 곳|금액\n2026-12-07|꽃집|17,000').rows, name);
  assert.equal(file('모임 2026').twice.length, 1, '파일 이름의 숫자는 카드 번호가 아님');
});
test('통장과 카드의 같은 금액은 시간이 다르면 따로', () => {
  const bank = read('거래일시|내용|적요|출금액|입금액|잔액\n2026-12-03 09:00|스타벅스|체크카드|6,100|0|1').rows;
  for (const [time, want] of [['18:20', 12200], ['09:01', 6100], ['', 6100]]) assert.equal(spent(B.merge(bank, read(`이용일자|이용시간|이용가맹점|이용금액\n2026-12-03|${time}|스타벅스|6,100`).rows, '신한카드').rows), want, time);
});
test('할부는 산 날에 전액, 몇 개월인지 적어 둠', () => {
  for (const [head, value, want] of [['할부개월', '3', '할부 3개월'], ['할부/회차', '12/3', '할부 12개월'], ['할부/회차', '1/3', '할부 3개월'], ['회차', '1', '할부'], ['일시불할부구분', '할부', '할부'], ['일시불할부구분', '일시불', ''], ['할부개월', '0', ''], ['할부기간', '00', ''], ['할부/회차', '', ''], ['이용구분', '국내', '']]) {
    const [row] = read(`이용일|이용가맹점|이용금액|${head}\n2026-12-01|하이마트|90,000|${value}`).rows;
    assert.deepEqual([row.amount, row.note], [90000, want], `${head} ${value}`);
  }
});

test('못 읽는 줄은 지어내지 않음', () => {
  const got = read('이용일|가맹점명|이용금액|현지이용금액\n2026-12-01|AMAZON||USD 7.96\n2026-12-02|이마트|1,000|\n안내|금액은 달라질 수 있습니다||');
  assert.deepEqual(brief(got.rows), ['2026-12-02  이마트 1000']);
  assert.deepEqual(got.abroad, ['12/1 AMAZON USD 7.96']);
  assert.equal(R.readSheet(sheet('이름|주소\n가|서울')), null);
  assert.equal(R.dayOf('2026-02-30', 2026), null);
  for (const [text, want] of [['12,000원', 12000], ['-1,500', -1500], ['(2,000)', -2000], ['△3,000', -3000], ['₩4,000', 4000], ['USD 5', null], ['', null], ['12월', null]]) assert.equal(R.moneyOf(text), want, text);
});
test('두 줄로 된 제목, 한 시트에 표가 둘', () => {
  const got = R.readSheet(sheet('이용일자|이용가맹점|이용금액|이번 달 내실 금액|\n|||원금|수수료\n2026-12-01|이마트|30,000|10,000|100\n\n할부|||\n이용일|이용하신 곳|이용금액|회차\n2026-12-02|하이마트|90,000|1'));
  assert.deepEqual(brief(got.rows), ['2026-12-01  이마트 30000', '2026-12-02  하이마트 90000']);
});

test('카드 문자', () => {
  const text = '[Web발신]\n신한카드(1234)승인 홍*동 12,000원(일시불)12/03 18:20 스타벅스강남 누적1,234,567원\n[Web발신]\nKB국민카드1*2*승인\n홍*동\n5,500원 일시불\n12/04 08:10\n씨유역삼점\n누적512,000원\n\n[Web발신]\n삼성1234승인 홍*동\n230,000원 3개월\n12/30 12:00 하이마트\n누적1,000,000원\n현대카드 M 취소\n홍*동\n9,900원 일시불\n12/06 11:00\n올리브영\n안녕하세요 내일 봬요';
  const { rows } = R.readMessages(text, new Date(2026, 11, 29));
  assert.deepEqual(brief(rows), ['2026-12-03 18:20 스타벅스강남 12000', '2026-12-04 08:10 씨유역삼점 5500', '2025-12-30 12:00 하이마트 230000', '2026-12-06 11:00 올리브영 9900 gone']);
  assert.deepEqual(R.readMessages('내일 3시에 봐'), { rows: [], odd: 1 });
});

test('가게 이름으로 나누기', () => {
  const want = { cafe: '스타벅스강남점 메가엠지씨커피', food: '쿠팡이츠 우아한형제들 노브랜드버거 이자카야하루 김가네김밥', mart: 'CU강남 씨유역삼 이마트24 롯데마트', shop: '쿠팡(주) 신세계백화점 옷가게', ride: '카카오T택시 KTX 티머니지하철', car: 'GS칼텍스 카카오T주차', home: '한국전력공사', phone: '(주)케이티 넷플릭스 SKT', health: '온누리약국 서울내과', money: '현대해상화재 국민연금', none: '스마트정보통신 네이버페이 카카오페이 대성상회' };
  for (const [sort, list] of Object.entries(want)) for (const who of list.split(' ')) assert.equal(S.guess({ who, way: 'out' }), sort, who);
  assert.equal(S.guess({ who: '홍길동', way: 'out', bank: true }), 'none');
  for (const id of Object.keys({ ...S.SORTS, ...S.ASIDE })) if (id !== 'none') assert.equal(S.guess({ who: '모름', sort: S.nameOf(id), way: 'out' }), id, '우리 엑셀을 다시 읽음');
});
test('사람이 고친 분류가 이기고, 같은 가게의 다음 달 것에도 쓰임', () => {
  const rows = read('이용일자|이용가맹점|이용금액\n2026-11-01|대성상회|1,000\n2026-12-01|대성상회|2,000').rows;
  const { months } = B.tally(rows, { rules: { [B.ruleKey(rows[0])]: 'food' } });
  assert.deepEqual([...months.values()].map((m) => m.sorts), [{ food: 2000 }, { food: 1000 }]);
});

test('통장끼리 옮긴 돈은 안 셈', () => {
  const one = read('거래일시|내용|출금액|입금액|잔액\n2026-12-01 10:00|홍길동|500,000|0|0').rows;
  const two = read('거래일시|내용|출금액|입금액|잔액\n2026-12-01 10:00|홍길동|0|500,000|0').rows;
  const got = B.tally(B.merge(B.merge([], one, '국민은행').rows, two, '신한은행').rows);
  assert.deepEqual([got.months.get('2026-12').spent, got.months.get('2026-12').earned], [0, 0]);
});

test('한 달의 시작일', () => {
  assert.equal(B.monthOf('2026-12-24', 25), '2026-11');
  assert.equal(B.monthOf('2026-12-25', 25), '2026-12');
  assert.equal(B.monthOf('2026-01-03', 25), '2025-12');
  assert.equal(B.nextMonth('2026-12'), '2027-01');
  assert.equal(B.nextMonth('2026-01', -1), '2025-12');
  assert.equal(B.monthName('2026-12', 25), '2026년 12월 (12/25~1/24)');
});

test('매달 나가는 돈', () => {
  const lines = [];
  for (const m of ['10', '11', '12']) lines.push(`2026-${m}-07|넷플릭스|17,000`, `2026-${m}-21|SKT|${m === '12' ? '72,000' : '69,000'}`, `2026-${m}-0${Number(m) - 9}|이마트|${m}0,000`, `2026-${m}-10|스타벅스|5,000`, `2026-${m}-19|스타벅스|5,000`);
  lines.push('2026-10-03|끊은구독|9,900');
  const found = B.steady(B.tally(read(`이용일자|이용가맹점|이용금액\n${lines.join('\n')}`).rows).rows);
  assert.deepEqual(found.map((f) => [f.who, f.amount, f.months, f.before, f.since]), [['SKT', 72000, 3, 69000, '2026-12-21'], ['넷플릭스', 17000, 3, null, null]]);
  const raised = ['09|13,500', '10|13,500', '11|17,000', '12|17,000'].map((l) => l.split('|')).map(([m, won]) => `2026-${m}-07|어떤구독|${won}`).join('\n'); // 두 달 전에 오른 것도 말해야 함 (12/29 방문자)
  const [up] = B.steady(B.tally(read(`이용일자|이용가맹점|이용금액\n${raised}`).rows).rows);
  assert.equal(B.changeOf(up), '11월 7일부터 3,500원 올랐어요 (전에는 13,500원)');
  const [late] = B.steady(B.tally(read(`이용일자|이용가맹점|이용금액\n${raised}`).rows, { start: 25 }).rows);
  assert.equal(B.changeOf(late), B.changeOf(up), '한 달을 25일부터 세도 오른 날은 그대로');
});

for (const [name, card] of [['그 카드의 내역이 있을 때', '신한카드'], ['다른 카드의 내역만 있을 때', '삼성카드']]) test(`저장한 엑셀을 다시 넣으면 합계와 분류가 그대로: ${name}`, async () => {
  let rows = B.merge([], read(CARDS[card]).rows, card).rows;
  rows = B.merge(rows, read(BANKS.국민은행).rows, '국민은행').rows;
  rows = B.merge(rows, read('이용일자|이용가맹점|이용금액\n2026-12-09|쿠팡|-7,000\n2026-11-09|대성상회|7,000').rows, card).rows;
  const first = B.tally(rows, { rules: { [B.ruleKey(rows.at(-1))]: 'gift' } });
  const book = openBook(XLSX, await toXlsx(toBook(first)), 'a.xlsx');
  const [sums, list] = book.sheets.map((s) => s.grid.map((r) => r.map((c) => c?.v ?? c)));
  const col = (name) => list.slice(1).reduce((n, r) => n + (Number(r[list[0].indexOf(name)]) || 0), 0);
  const every = [...first.months.values()];
  assert.equal(col('쓴 돈'), every.reduce((n, m) => n + m.spent, 0), "'쓴 돈' 열을 더하면 합계와 같음 (카드값·적금은 다른 열)");
  assert.equal(col('들어온 돈'), every.reduce((n, m) => n + m.earned, 0));
  for (let c = 1; c < sums[0].length; c += 1) { const at = sums.findIndex((r) => r[0] === '쓴 돈 모두'); assert.equal(sums.slice(1, at).reduce((n, r) => n + r[c], 0), sums[at][c], `${sums[0][c]}: 분류를 더하면 합계`); }
  const again = book.sheets.map((s) => R.readSheet(s)).filter((r) => r?.rows.length);
  assert.equal(again.length, 1, '합계 시트는 내역으로 읽지 않음');
  const second = B.tally(B.merge([], again[0].rows, '가계부').rows);
  assert.deepEqual([...second.months.entries()].sort(), [...first.months.entries()].sort());
  assert.deepEqual(second.rows.map((r) => [r.day, r.who, r.sort, r.from]).sort(), first.rows.map((r) => [r.day, r.who, r.sort, r.from]).sort());
  assert.equal(B.merge(rows, again[0].rows, '가계부').added, 0, '쓰던 가계부에 다시 넣어도 안 늘어남');
});

/* ---------- 암호 걸린 엑셀 ---------- */
test('SHA-512 셈이 맞음', () => {
  for (let n = 0; n < 112; n += 1) { const b = crypto.randomBytes(n); assert.equal(Buffer.from(U.sha512(b)).toString('hex'), crypto.createHash('sha512').update(b).digest('hex'), `${n}바이트`); }
});
const LOCKED = JSON.parse((await import('node:fs')).readFileSync(new URL('fixtures/locked-xlsx.json', import.meta.url), 'utf8'));
test('암호 걸린 엑셀을 열고, 틀린 암호는 틀렸다고 함', async () => {
  for (const [name, text] of Object.entries(LOCKED)) { // 요즘 방식(agile)과 2007 방식(standard). 암호는 900101
    const bytes = new Uint8Array(Buffer.from(text, 'base64'));
    assert.deepEqual(openBook(XLSX, bytes, 'a.xlsx'), { locked: true, can: true }, name);
    assert.deepEqual(await U.unlock(bytes, '900102'), { wrong: true }, name);
    const { bytes: open } = await U.unlock(bytes, '900101');
    assert.equal(openBook(XLSX, open, 'a.xlsx').sheets[0].grid[1][1], '가게 0', name);
  }
});
