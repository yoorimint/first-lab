// 명단으로 문서를 여러 장 만드는 도구의 계산 검사
import assert from 'node:assert/strict';
import test from 'node:test';

const at = (name) => import(new URL(`../wordpress/themes/first-lab/tools/merge/js/${name}.js`, import.meta.url));
const { dateOf, endingOf, josaAfter, LOOKS, looksFor, usualLook, wonOf } = await at('words');
const { fillXml, markOf, repeat, setsIn, stemOf } = await at('fill');
const { bestFor, columnFor, guess, nameColumn, wordAt } = await at('guess');
const { cellsOf, fileNames, fromText } = await at('list');

test('받침과 조사', () => {
  assert.deepEqual(['민수', '길동', '서울', 'A동 1', '2', 'LG', 'Kim', '김철수(부장)', '♥'].map(endingOf), ['', '있음', 'ㄹ', 'ㄹ', '', '', '있음', '있음', null]);
  assert.deepEqual([['민수', '은(는)'], ['길동', '은(는)'], ['민수', '을'], ['서울', '(으)로'], ['부산', '로'], ['제주', '으로'], ['길동', '와'], ['민수', '이(가)']].map((two) => josaAfter(...two)), ['는', '은', '를', '로', '으로', '로', '과', '가']);
});
test('돈을 한글로', () => {
  assert.deepEqual([0, 10000, 1234000, 100000000, 20300050, 1000000000001].map(wonOf), ['영', '일만', '일백이십삼만사천', '일억', '이천삼십만오십', '일조일']);
  assert.equal(LOOKS.won.to('1,234,000원'), '일백이십삼만사천');
  assert.equal(LOOKS.won.to('미정'), '미정');
});
test('날짜와 모양 고르기', () => {
  assert.deepEqual(['2027-01-05', '2027. 1. 5.', '2027년 1월 5일', '20270105', '2027-02-30', '1/5'].map(dateOf), [[2027, 1, 5], [2027, 1, 5], [2027, 1, 5], [2027, 1, 5], null, null]);
  assert.deepEqual(looksFor(['50000', '1,200,000']), ['as', 'comma', 'won']);
  assert.deepEqual(looksFor(['2027-01-05', '']), ['as', 'long', 'dots']);
  assert.deepEqual(looksFor(['김민수', '남궁민'], true), ['as', 'wide']);
  assert.deepEqual(looksFor(['장려상', '금상'], false), ['as'], '상 이름은 띄어 쓴 이름이 아님');
  assert.deepEqual(looksFor([]), ['as']);
  assert.equal(LOOKS.wide.to('홍길동'), '홍 길 동');
  assert.deepEqual([[['50000'], '회비'], [['50000'], '우편번호'], [['1975-01-01'], '생년월일'], [['50,000'], '금액']].map((two) => usualLook(...two)), ['comma', 'as', 'long', 'comma']);
});
test('자리표 채우기: 글자 지키기, 줄바꿈, 조사, 글자 모양이 갈린 조사', () => {
  const [a, b] = [markOf(0), markOf(1)];
  const say = (k) => ['김민수', 'A&B <사>\n둘째'][k];
  assert.equal(fillXml(`<hp:t>${a}은(는) ${b}</hp:t>`, say), '<hp:t>김민수는 A&amp;B &lt;사&gt;<hp:lineBreak/>둘째</hp:t>');
  assert.equal(fillXml(`<hp:t>${a}</hp:t></hp:run><hp:run><hp:t>을 부름</hp:t>`, say), '<hp:t>김민수</hp:t></hp:run><hp:run><hp:t>를 부름</hp:t>');
  assert.equal(fillXml(`<hp:t>${a}은행 ${a}이라 ${a}가 ${a}로서</hp:t>`, () => '길동'), '<hp:t>길동은행 길동이라 길동이 길동으로서</hp:t>', '낱말의 첫 글자는 조사가 아님');
  assert.equal(fillXml(`<hp:t>${a}은 </hp:t>`, () => ''), '<hp:t>은 </hp:t>');
});
test('한 쪽에 여러 명: 되풀이된 자리마다 다음 사람', () => {
  const [a, b] = [markOf(0), markOf(1)];
  const xml = `<hp:t>${a}</hp:t><hp:t>${b}</hp:t><hp:t>${a}</hp:t><hp:t>${b}</hp:t>`;
  const cell = (text) => `<hp:tc name=""><hp:p><hp:t>${text}</hp:t></hp:p><hp:cellAddr/></hp:tc>`;
  const tableOf = (...cells) => `<hp:tbl id="1"><hp:tr>${cells.map(cell).join('')}</hp:tr></hp:tbl>`;
  assert.equal(setsIn([tableOf(a + b, a + b, a + b, a + b)]), 4);
  assert.equal(setsIn([tableOf(a, b, a, b, '')]), 2, '이름 칸과 소속 칸이 따로');
  assert.equal(setsIn([tableOf('성명', a, '금액', b)]), 1);
  assert.equal(setsIn([tableOf('성명', a) + tableOf('신청인', a)]), 1, '한 사람의 이름이 두 번 나오는 신청서');
  assert.equal(setsIn([tableOf(a, a) + `<hp:t>${a}</hp:t>`]), 1);
  assert.equal(setsIn([`<hp:t>${a} 귀하</hp:t><hp:t>${a}</hp:t>`]), 1, '이름이 두 번 나오는 편지');
  assert.equal(setsIn([tableOf(a, `${a} 님`)]), 1);
  assert.equal(fillXml(xml, (k, n) => `${n}${'가나'[k]}`), '<hp:t>0가</hp:t><hp:t>0나</hp:t><hp:t>1가</hp:t><hp:t>1나</hp:t>');
});
test('사람마다 구역을 늘려 이음', () => {
  const stem = stemOf({ 'Contents/section0.xml': `<s><hp:startNum pageStartsOn="BOTH" page="0" pic="0"/>${markOf(0)}</s>`, 'Contents/section1.xml': '<s><hp:startNum page="0"/>둘째 구역</s>', 'Contents/content.hpf': '<opf:manifest></opf:manifest><opf:spine></opf:spine>', 'Contents/header.xml': '<hh:head secCnt="2">' });
  const out = repeat(stem, 3, (n) => () => `사람${n}`);
  assert.equal(Object.keys(out).filter((name) => /section\d/.test(name)).length, 6);
  assert.match(out['Contents/section4.xml'], /page="1".*사람2/);
  assert.match(out['Contents/section5.xml'], /page="0"/);
  assert.equal(out['Contents/content.hpf'].split('<opf:itemref').length - 1, 4);
  assert.match(out['Contents/header.xml'], /secCnt="6"/);
  assert.match(repeat(stem, 1, () => () => '하나')['Contents/section0.xml'], /page="0"/, '한 사람이면 원래 쪽 번호 그대로');
});
test('명단 읽기: 제목 줄이 있을 때와 없을 때, 이름만, 빈 칸', () => {
  assert.deepEqual(fromText('이름\t금액\n김민수\t50,000\n이서연\t'), { cols: ['이름', '금액'], rows: [['김민수', '50,000'], ['이서연', '']] });
  assert.deepEqual(fromText('김민수\t금상\n이서연\t은상'), { cols: ['이름', 'B열'], rows: [['김민수', '금상'], ['이서연', '은상']] });
  assert.deepEqual(fromText('김민수\t010-1234-5678\n이서연\t010-2222-3333').cols, ['이름', '전화번호']);
  assert.deepEqual(fromText('김민수\n이서연\n'), { cols: ['이름'], rows: [['김민수'], ['이서연']] });
  assert.deepEqual(fromText('성명\n김민수'), { cols: ['성명'], rows: [['김민수']] });
  assert.deepEqual(fromText(' \n'), { cols: [], rows: [] });
  assert.deepEqual(fromText('이름\t전화\n김민수\t01012345678').rows, [['김민수', '01012345678']]);
  assert.deepEqual(cellsOf('가\t"첫 줄\n둘째 줄"\n나\t'), [['가', '첫 줄\n둘째 줄'], ['나', '']]);
  assert.deepEqual(fileNames(['가', '나', '가', '가']), ['가', '나', '가_2', '가_3']);
});
test('제목 없는 명단의 열 이름, 넣을 사람이 없는 칸', () => {
  assert.deepEqual(fromText('이수빈\t010-2222-3333\t서울특별시 마포구 월드컵로 212\n이준영\t010-1111-2222\t경기도 수원시 광교로 145, 302동').cols, ['이름', '전화번호', '주소']);
  const a = markOf(0);
  const cell = `<hp:tc id="1"><hp:t>주소</hp:t><hp:t>${a} 귀하</hp:t></hp:tc>`;
  assert.equal(fillXml(`<hp:tc id="0">${cell}${cell}<hp:t>제목</hp:t></hp:tc>`, (_, n) => (n ? null : '김민수')), '<hp:tc id="0"><hp:tc id="1"><hp:t>주소</hp:t><hp:t>김민수 귀하</hp:t></hp:tc><hp:tc id="1"><hp:t></hp:t><hp:t></hp:t></hp:tc><hp:t>제목</hp:t></hp:tc>');
});
test('자리 짐작: ○ 로 비운 글, 괄호, 지난번 문서', () => {
  const homes = { cols: ['동호수', '세대주', '금액'], rows: [['101동 1203호', '정승현', '241000'], ['102동 204호', '강채원', '200000']] };
  assert.equal(nameColumn(homes), 1);
  const found = (lines, list = homes) => guess(lines.map((text) => ({ text })), [], list).map(({ text, col }) => [text, col]);
  assert.deepEqual(found(['○○동 ○○호  ○○○ 님', '이번 달은 (금액)원입니다.']), [['(금액)', '금액'], ['○○동 ○○호', '동호수'], ['○○○', '세대주']]);
  assert.deepEqual(found(['○○지방노동위원회 위원장 귀하', '연락처 (금액)']), [], '사람 이름이 아닌 ○○, 설명으로 적은 괄호');
  const pupils = { cols: ['번호', '이름', '상 이름'], rows: [['1', '김민준', '금상'], ['2', '이서연', '은상']] };
  assert.deepEqual(found(['제 3 호', '상     장', '은상', '5학년 2반', '한보람', '2027년 1월 8일', '퍼스트초등학교장'], pupils), [['은상', '상 이름'], ['한보람', '이름'], ['제 3 호', '번호']]);
  assert.deepEqual(found(['신청서', '한보람', '김도윤'], pupils), [], '사람이 둘이면 짐작하지 않음');
});
test('누른 낱말과 거기에 어울리는 열', () => {
  const pick = (text, at) => { const { from, to } = wordAt(text, at); return [...text].slice(from, to).join(''); };
  assert.deepEqual([pick('이번 달은 (금액)원입니다', 8), pick('○○동 ○○호  ○○○ 님', 1), pick('○○동 ○○호  ○○○ 님', 11), pick('위 한보람은 상을', 3), pick('제 3 호', 2), pick('가  나', 2), pick('😀 홍길동, 끝', 3), pick('1월 25일까지 냅니다', 4), pick('2026학년도에는', 2), pick('3반장', 1)], ['(금액)', '○○동 ○○호', '○○○', '한보람', '3', '', '홍길동', '25일', '2026학년도', '3반장']);
  const list = { cols: ['동호수', '세대주', '금액'], rows: [['101동 1203호', '정승현', '241000']] };
  assert.deepEqual([['', '성명'], ['한보람', ''], ['(금액)', ''], ['○○○', ''], ['3', ''], ['어쩌구', '']].map((two) => bestFor(...two, list)), ['세대주', '세대주', '금액', '세대주', '#no', '']);
});
test('자리 짐작: 표시해 둔 문서', () => {
  const list = { cols: ['성명', '상 이름', '금액'], rows: [['김민수', '금상', '50000']] };
  assert.equal(columnFor('이름', list.cols), 0);
  assert.deepEqual(guess([{ text: '{{이름}} 님께 {{상이름}}과 {{도장}}을 [참고]' }], [], list).map(({ text, col }) => [text, col]), [['{{이름}}', '성명'], ['{{상이름}}', '상 이름'], ['{{도장}}', '']]);
  assert.deepEqual(guess([{ text: '제목' }], ['이름', '없는것'], list).map(({ kind, col }) => [kind, col]), [['field', '성명'], ['field', '']]);
});
test('자리 짐작: 한 사람 것으로 채워 둔 문서, ○○○, 표의 빈칸', () => {
  const list = { cols: ['이름', '상 이름', '학년'], rows: [['김민수', '금상', '3'], ['이서연', '은상', '3']] };
  assert.deepEqual(guess([{ text: '은상' }, { text: '성명 이서연' }], [], list).map(({ text, col }) => [text, col]), [['이서연', '이름'], ['은상', '상 이름']]);
  assert.deepEqual(guess([{ text: '위 ○○○ 학생은' }], [], list).map(({ text, col }) => [text, col]), [['○○○', '이름']]);
  const cell = (row, col) => ({ table: 't', row, col, colSpan: 1 });
  const found = guess([{ text: '성  명', cell: cell(0, 0), at: 'a' }, { text: '', cell: cell(0, 1), at: 'b' }, { text: '학년: ', at: 'c' }], [], list);
  assert.deepEqual(found.map(({ at: spot, offset, col }) => [spot, offset, col]), [['b', 0, '이름'], ['c', 3, '학년']]);
  assert.deepEqual(guess([{ text: '신청인', cell: cell(0, 0), at: 'a' }, { text: '성명', cell: cell(0, 1), at: 'b' }, { text: '생년월일', cell: cell(0, 2), at: 'c' }], [], list).map(({ at: spot }) => spot), ['b'], '묶음 제목이 아니라 성명 칸');
});
