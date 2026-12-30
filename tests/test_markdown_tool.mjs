// 문서를 AI용 글로 바꾸는 도구의 계산 검사
import assert from 'node:assert/strict';
import test from 'node:test';

const at = (name) => import(new URL(`../wordpress/themes/first-lab/tools/markdown/js/${name}.js`, import.meta.url));
const { fromPlain, parse, tableOf, together, toMarkdown } = await at('md');
const { findSecrets, hide, restore, wordsOf } = await at('mask');
const { orderText, ORDERS, split, toPaste } = await at('plan');
const { fromPages, glue, gutterOf, markTorn } = await at('paper');
const block = (html, more = {}) => ({ html, text: html.replace(/<[^>]*>/g, ''), ...more });

test('글씨 꾸밈과 주소', () => {
  const md = (html) => toMarkdown([block(html)]);
  assert.equal(md('<p>가 <b> 나 </b>다 <i>라</i></p>'), '가 **나** 다 *라*');
  assert.equal(md('<p><b>가</b><b>나</b> 다</p>'), '**가나** 다');
  assert.equal(md('<p>10m<sup>2</sup> &amp; &lt;표&gt; &#44032;</p>'), '10m² & <표> 가');
  assert.equal(md('<p><a href="https://a.kr/b?c=1&amp;d=2">여기</a></p>'), '[여기](https://a.kr/b?c=1&d=2)');
  assert.equal(md('<p><b> , </b>끝</p>'), ', 끝');
  assert.equal(parse('<p>가<br/>나</p>').kids[0].kids.length, 3);
});
test('제목은 가장 큰 것이 한 단계, 책 이름이 있으면 그 아래', () => {
  assert.equal(toMarkdown([block('<p>가</p>', { level: 2 }), block('<p>나</p>', { level: 3 })]), '# 가\n\n## 나');
  assert.equal(toMarkdown([block('<p>책</p>', { name: true }), block('<p>가</p>', { level: 1 })]), '# 책\n\n## 가');
  assert.equal(together([{ name: '하나', md: '# 가\n\n글' }, { name: '둘', md: '나' }]), '# 하나\n\n## 가\n\n글\n\n# 둘\n\n나');
  assert.equal(together([{ name: '하나', md: '# 가' }]), '# 가');
  assert.equal(toMarkdown([block('<p>제1장 총칙</p>'), block('<p>제1조 목적</p>')]), '## 제1장 총칙\n\n제1조 목적');
});
test('목록', () => assert.equal(toMarkdown([block('<ol><li><p>가</p><ul><li>나</li></ul></li><li>다</li></ol>')]), '1. 가\n   - 나\n2. 다'));
test('표: 합친 칸은 덮는 자리마다, 세로줄은 그대로 읽히게', () => {
  assert.equal(toMarkdown([block('<table><tr><td rowspan="2">구분</td><td colspan="2">2026년</td></tr><tr><td>상반기</td><td>하반기</td></tr><tr><td>매출</td><td>1|2</td><td><p>3</p><p>4</p></td></tr></table>')]), '| 구분 | 2026년 | 2026년 |\n| --- | --- | --- |\n| 구분 | 상반기 | 하반기 |\n| 매출 | 1\\|2 | 3<br>4 |');
});
test('표 이름과 덧붙인 말은 표 밖으로, 되풀이되는 제목 줄에서 나눔', () => {
  assert.equal(tableOf([['표 이름', ''], ['이름', '값'], ['가', '1'], ['둘째', ''], ['이름', '값'], ['나', '2'], ['소계', ''], ['다', '3'], ['※ 참고', '']]), '표 이름\n\n| 이름 | 값 |\n| --- | --- |\n| 가 | 1 |\n\n둘째\n\n| 이름 | 값 |\n| --- | --- |\n| 나 | 2 |\n| 소계 |  |\n| 다 | 3 |\n\n※ 참고');
  assert.equal(tableOf([['', ''], ['', '']]), '');
  assert.equal(tableOf([['한 칸']]), '한 칸');
});
test('합계 줄만 칸을 다르게 나눈 표는 열을 모아 표로 둠', () => {
  const side = [[false, false, true, false, true], [false, false, true, false, true], [false, false, true, false, true], [false, true, true, false, true]];
  const grid = [['번호', '품목', '품목', '금액', '금액'], ['1', '의자', '의자', '10', '10'], ['2', '책상', '책상', '20', '20'], ['합계', '합계', '합계', '30', '30']];
  assert.equal(tableOf(grid, side), '| 번호 | 품목 | 금액 |\n| --- | --- | --- |\n| 1 | 의자 | 10 |\n| 2 | 책상 | 20 |\n| 합계 |  | 30 |');
});
test('스캔에서 읽은 표는 제자리에, 떨어진 글머리표는 목록으로', () => {
  const line = (y, ...runs) => ({ y, size: 10, runs: runs.map(([x, text]) => ({ x, y, w: text.length * 8, size: 10, text })) });
  const md = fromPages([{ width: 600, lines: [line(20, [50, '위의 글이다.']), line(200, [50, '●'], [90, '첫째 할 일']), line(240, [50, '아래의 글이다.'])], tables: [{ md: '| 가 | 나 |\n| --- | --- |\n| 1 | 2 |', x: 50, y: 60, w: 400 }] }]);
  assert.equal(md, '위의 글이다.\n\n| 가 | 나 |\n| --- | --- |\n| 1 | 2 |\n\n- 첫째 할 일\n\n아래의 글이다.');
});
test('줄마다 칸이 다른 신청서는 줄로 풂', () => {
  const row = (...cells) => `<tr>${cells.map(([text, wide]) => `<td colspan="${wide}">${text}</td>`).join('')}</tr>`;
  assert.equal(toMarkdown([block(`<table>${row(['성명', 3], ['생년월일', 5])}${row(['주소', 4], ['전화', 4])}${row(['가', 1], ['나', 2], ['다', 2], ['라', 3])}</table>`)]), '- 성명 | 생년월일\n- 주소 | 전화\n- 가 | 나 | 다 | 라');
});
test('엑셀 표에 빈 칸이나 줄을 바꾼 칸이 있어도 안 끊김', () => {
  assert.equal(fromPlain('해\t값\t비고\n2023\t1\t예시\n2024\t2\t\n2025\t3\t"첫 줄\n둘째 ""줄"""\n합계\t6'),
    '| 해 | 값 | 비고 |\n| --- | --- | --- |\n| 2023 | 1 | 예시 |\n| 2024 | 2 |  |\n| 2025 | 3 | 첫 줄<br>둘째 "줄" |\n| 합계 | 6 |  |');
});
test('붙여 넣은 표', () => assert.equal(fromPlain('\ufeff안내\r\n\r\n이름\t값\r\n가\t1\r\n끝'), '안내\n\n| 이름 | 값 |\n| --- | --- |\n| 가 | 1 |\n\n끝'));

test('개인정보: 이름표로 바꾸고 그대로 되돌림', () => {
  const text = '성명: 김하늘\n연락처 010-1234-5678, 김하늘님 앞. 주민번호 900101-1234567\n| 주소 | 서울시 강남구 테헤란로 12길 3, 101동 202호 (역삼동) |\n전화 010-1234-5678 로 연락 주세요. 매출 1,234,567원, 2026-12-30 회의, 제2026-123호';
  const list = findSecrets(text);
  const said = hide(text, list);
  assert.deepEqual(list.map(({ label }) => label).sort(), ['이름1', '전화1', '주민번호1', '주소1'].sort());
  for (const { text: value } of list) assert.ok(!said.includes(value), value);
  assert.match(said, /매출 1,234,567원, 2026-12-30 회의, 제2026-123호/);
  assert.match(said, /성명: \[이름1\]\n연락처 \[전화1\], \[이름1\]님 앞/);
  assert.equal(restore(said, list).text, text);
});
test('주소 뒤의 문장은 남김', () => {
  const [one] = findSecrets('물건은 서울시 마포구 월드컵로 25길 7 3층으로 보내고 돈은 나중에 냅니다.');
  assert.equal(one.text, '서울시 마포구 월드컵로 25길 7 3층');
});
test('직접 적은 말', () => {
  assert.deepEqual(wordsOf('한빛상사, 김 , a\n한빛상사'), ['한빛상사', '김']);
  const list = findSecrets('한빛상사와 한빛은 다릅니다', ['한빛상사', '한빛']);
  assert.equal(hide('한빛상사와 한빛은 다릅니다', list), '[회사1]와 [가림1]은 다릅니다');
});
test('AI 가 이름표를 조금 바꿔 적어도 되돌림', () => {
  const list = [{ label: '전화1', text: '010-1' }, { label: '전화11', text: '010-11' }];
  assert.deepEqual(restore('\\[전화1\\], [전화 11], 【전화1】, [전화2], [1]', list), { text: '010-1, 010-11, 010-1, [전화2], [1]', count: 3, left: ['전화2'] });
});
test('긴 번호의 속은 안 건드림', () => assert.equal(hide('12345678 1234', [{ label: '카드1', text: '1234' }]), '12345678 [카드1]'));

test('길이대로 나눔: 빠지는 글이 없고, 제목과 빈 줄에서 끊고, 표에는 제목 줄을 다시', () => {
  const text = Array.from({ length: 40 }, (_, i) => `# 제목 ${i}\n\n${'가나다 '.repeat(30)}`).join('\n\n');
  const parts = split(text, 1000);
  assert.ok(parts.every((part) => part.length <= 1000 && part.startsWith('# 제목')));
  assert.equal(parts.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
  const table = ['| 이름 | 값 |', '| --- | --- |', ...Array.from({ length: 100 }, (_, i) => `| 줄${i} | ${i} |`)].join('\n');
  const cut = split(table, 400);
  assert.ok(cut.length > 3 && cut.every((part) => part.startsWith('| 이름 | 값 |\n| --- | --- |\n| 줄')));
  assert.equal(split('가'.repeat(2500), 1000).join('').length, 2500);
});
test('붙여 넣을 글', () => {
  assert.deepEqual(toPaste('글', { order: '' }), ['글']);
  assert.match(toPaste('글', { order: 'sum' })[0], /요약[^]*지어내지 말고[^]*---\n\n글$/);
  assert.match(orderText({ order: '', labels: ['전화1', '계좌1', '주소1'] }), /^\[전화1\], \[계좌1\]처럼.*이름표/);
  assert.match(orderText({ order: 'own', own: '맞는지 봐 줘' }), /^맞는지 봐 줘\.$/);
  assert.equal(orderText({ order: 'own', own: ' ' }), '');
  const parts = toPaste('가 '.repeat(1000), { order: 'easy', size: 900 });
  assert.ok(parts.length > 1 && /'네'라고만/.test(parts[0]) && !/쉬운 말/.test(parts[0]) && /쉬운 말/.test(parts.at(-1)));
  assert.ok(ORDERS.length <= 10);
});

const line = (y, ...cells) => ({ y, size: cells[0].size ?? 10, tail: cells.at(-1).tail ?? false, runs: cells.map(({ x = 50, w, text, size = 10 }) => ({ x, y, w: w ?? text.length * size, size, text })) });
test('PDF: 큰 글씨는 제목, 칸이 나란하면 표', () => {
  const lines = [line(50, { text: '계약서', size: 20 }), line(90, { text: '아래와 같이 정한다.' }), line(120, { text: '품목' }, { x: 200, text: '값' }), line(140, { text: '사과' }, { x: 200, text: '100' }), line(180, { text: '제2장 끝' })];
  assert.equal(fromPages([{ lines, width: 600 }]), '# 계약서\n\n아래와 같이 정한다.\n\n| 품목 | 값 |\n| --- | --- |\n| 사과 | 100 |\n\n## 제2장 끝');
});
const { mend } = await import(new URL('../wordpress/themes/first-lab/tools/markdown/js/paper.js', import.meta.url));
test('PDF: 낱말 가운데서 넘어간 줄은 붙이고, 띄어야 할 곳은 띄움', () => {
  assert.equal(mend(glue('exam-\u000bple word\u000bnext')), 'example word next');
  const lines = [line(50, { text: '가'.repeat(48), w: 480, tail: true }), line(65, { text: `${'나'.repeat(47)}보`, w: 480 }), line(80, { text: '낸다.' })];
  assert.equal(fromPages([{ lines, width: 600 }]), `${'가'.repeat(48)} ${'나'.repeat(47)}보낸다.`);
  assert.equal(markTorn([[line(1, { text: '가나' })]])[0][0].runs[0].text, '가나');
});
test('PDF: 두 단이면 왼쪽을 먼저', () => {
  const lines = Array.from({ length: 20 }, (_, i) => line(50 + i * 15, { text: `왼쪽${i} ${'가'.repeat(17)}`, w: 220 }, { x: 320, text: `오른${i} ${'나'.repeat(17)}`, w: 220 }));
  assert.ok(gutterOf(lines, 600) >= 270);
  const md = fromPages([{ lines, width: 600 }]);
  assert.ok(!md.includes('|') && md.indexOf('왼쪽19') < md.indexOf('오른0'), md.slice(0, 200));
  assert.equal(gutterOf(Array.from({ length: 20 }, (_, i) => line(50 + i * 15, { text: '이름' }, { x: 320, text: '값' })), 600), null);
});
/** 칸마다 선이 있는 표 */
const ruled = (rows, cols) => ({ rows, cols, cells: rows.slice(1).flatMap((_, row) => cols.slice(1).map((__, col) => ({ row, col, rowSpan: 1, colSpan: 1, x: cols[col], y: rows[row], w: cols[col + 1] - cols[col], h: rows[row + 1] - rows[row] }))) });
test('PDF: 선이 있는 표는 칸 안에서 넘어간 줄을 한 칸으로', () => {
  const lines = [line(60, { text: '부문' }, { x: 150, text: '하는 일' }), line(90, { text: '운영', w: 80 }, { x: 150, text: '입고와 출고를', w: 90 }), line(104, { x: 150, text: '관리함', w: 30 }), line(130, { text: '전산' }, { x: 150, text: '점검' })];
  assert.equal(fromPages([{ lines, width: 600, grids: [ruled([48, 70, 110, 140], [45, 145, 250])] }]), '| 부문 | 하는 일 |\n| --- | --- |\n| 운영 | 입고와 출고를 관리함 |\n| 전산 | 점검 |');
});
test('PDF: 몇 줄마다 가로선만 그은 표는 글자 자리로 나눔', () => {
  const lines = [line(60, { text: '이름' }, { x: 250, text: '값' }), line(90, { text: '가' }, { x: 250, text: '1.5' }), line(105, { text: '나' }, { x: 250, text: '2.5' }), line(120, { text: '다' }, { x: 250, text: '3.5' })];
  assert.equal(fromPages([{ lines, width: 600, grids: [ruled([48, 70, 130], [45, 240, 400])] }]), '| 이름 | 값 |\n| --- | --- |\n| 가 | 1.5 |\n| 나 | 2.5 |\n| 다 | 3.5 |');
});
test('PDF: 번호가 붙은 큰 글씨는 제목, 점은 목록', () => {
  const lines = [line(50, { text: '1. 모집 부문', size: 14 }), line(80, { text: '• 학력 제한 없음' }), line(100, { text: '1. 이력서 한 부' })];
  assert.equal(fromPages([{ lines, width: 600 }]), '# 1. 모집 부문\n\n- 학력 제한 없음\n\n1. 이력서 한 부');
});
test('PDF: 옆 단에 큰 제목이 나란히 있어도 본문은 제목이 아님', () => {
  const lines = Array.from({ length: 20 }, (_, i) => line(50 + i * 15, { text: `왼쪽${i} ${'가'.repeat(17)}`, w: 220 }, { x: 320, text: `오른${i} ${'나'.repeat(17)}`, w: 220, size: i === 5 ? 16 : 10 })).map((one, i) => ({ ...one, size: i === 5 ? 16 : 10 }));
  assert.ok(!/# 왼쪽/.test(fromPages([{ lines, width: 600 }])));
});

/** 저절로 가리는 것과, 찾았지만 그대로 두는 것 */
const sorted = (text) => { const list = findSecrets(text); return [list.filter(({ quiet }) => !quiet).map(({ text: value }) => value), list.filter(({ quiet }) => quiet).map(({ text: value }) => value)]; };
test('이름: 계약서의 문장과 표 안에서 찾고, 회사 이름은 그대로 둠', () => {
  const text = '주식회사 한빛물류(이하 "회사")와 김도윤(이하 "근로자")은 맺는다.\n\n| 성명 | 김도윤 | 연락처 | 010-2345-6789 |\n| --- | --- | --- | --- |\n\n근로자 김도윤의 계좌로 준다.\n\n회사 대표: 박서연 (서명)';
  const [secret, open] = sorted(text);
  assert.deepEqual([secret.sort(), open], [['010-2345-6789', '김도윤', '박서연'], ['한빛물류']]);
  assert.ok(!/김도윤|박서연/.test(hide(text, findSecrets(text).filter(({ quiet }) => !quiet))));
});
test('이름: 명단의 이름 열은 두 글자·네 글자도', () => {
  assert.deepEqual(sorted('| 번호 | 성명 | 부서 |\n| --- | --- | --- |\n| 1 | 이수 | 전산 |\n| 2 | 남궁민수 | 영업 |\n\n이수하면 됩니다')[0], ['이수', '남궁민수']);
  assert.equal(hide('이수, 과정 이수', [{ label: '이름1', text: '이수' }]), '[이름1], 과정 [이름1]');
});
test('이름: 서식의 칸 이름은 이름이 아님', () => {
  assert.deepEqual(sorted('| 신청인 | 성명 | 생년월일 |\n| --- | --- | --- |\n| 사업주 성명(법인인 경우 대표자 성명) | 주소 | 전화번호 |\n\n신청인 성명 (서명 또는 인)\n담당자 연락처, 대표자 서명, 고객 여러분'), [[], []]);
});
test('회사 이름에 붙은 말은 떼고, 이름의 끝은 남김', () => {
  assert.deepEqual(sorted('주식회사 한빛물류에서 뽑습니다')[1], ['한빛물류']);
  assert.deepEqual(sorted('주식회사 대한제과 귀중')[1], ['대한제과']);
});
test('이름: 문장 속 다른 말은 이름이 아니고, 점장 열과 한 칸의 여러 이름은 이름', () => {
  assert.deepEqual(sorted('사용자는 근로자 명부를 만들고 근로자 위원회와 직원 현황을 살핀다. 주식회사 또는 주식회사로 바꾼다'), [[], []]);
  assert.deepEqual(sorted('| 지점 | 점장 |\n| --- | --- |\n| 서울 | 최민아 |\n| 부산 | 정우성, 한지수 |')[0], ['최민아', '정우성', '한지수']);
});
test('카톡: 말한 사람을 가리고, 성을 떼고 부른 말은 같은 사람이라고 알림', () => {
  const text = '[김서준] [오후 7:01] 지호야 언제 와\n[엄마] [오후 7:02] 하나도 모르겠다\n2026. 12. 28. 오후 7:03, 박지호 : 서준아 나 늦어\n2026년 12월 28일 오후 7:04, 이하나 : 응';
  const list = findSecrets(text);
  const said = hide(text, list);
  assert.ok(!/서준|지호|엄마|이하나/.test(said), said);
  assert.match(said, /하나도 모르겠다/);
  assert.equal(list.find(({ text: value }) => value === '서준').of, list.find(({ text: value }) => value === '김서준').label);
  assert.equal(restore(said, list).text, text);
  assert.match(orderText({ order: '', labels: ['이름1', '이름4'], same: [['이름4', '이름1']] }), /같은 사람: \[이름1\] = \[이름4\]\.$/);
});
const { attachSmall } = await import(new URL('../wordpress/themes/first-lab/tools/markdown/js/small.js', import.meta.url));
test('PDF: 지수와 아래 글자, 각주 번호는 제 글자에', () => {
  const run = (text, x, y, size = 10, w = text.length * size * 0.5) => ({ text, x, y, w, size });
  const { runs, count } = attachSmall([run('보통 글자가 많은 줄입니다', 50, 80), run('3.3 · 10', 50, 100), run('18', 90.5, 96, 7), run('d', 50, 120), run('model', 55.2, 121.5, 7), run('5', 50, 136, 6), run('각주 내용', 53.2, 140, 9), run('작은 글', 200, 160, 7)]);
  assert.deepEqual(runs.map(({ text }) => text), ['보통 글자가 많은 줄입니다', '3.3 · 10¹⁸', 'd_model', '⁵ 각주 내용', '작은 글']);
  assert.equal(count, 3);
});
test('PDF: 3.2.1 처럼 번호가 붙은 짧은 줄은 제목', () => {
  const md = fromPages([{ lines: [line(50, { text: '3.2 자료 모으기' }), line(90, { text: '3.2.1 물어본 사람' }), line(130, { text: '1.1 계약 기간은 1년으로 한다' }), line(170, { text: '2.5 kg' })], width: 600 }]);
  assert.equal(md, '#### 3.2 자료 모으기\n\n##### 3.2.1 물어본 사람\n\n1.1 계약 기간은 1년으로 한다\n\n2.5 kg');
});
test('PDF: 줄 끝의 영어 줄표는 문서의 다른 낱말로 가려 없애거나 남김', () => {
  const g = (text) => mend(glue(text));
  assert.equal(g('the English language, English and to them, to go. English-\u000bto-German'), 'the English language, English and to them, to go. English-to-German');
  assert.equal(g('attention is good. self-atten-\u000btion'), 'attention is good. self-attention');
  assert.equal(g('English-to-\u000bGerman'), 'English-to-German');
  assert.equal(g('trans-\u000blation'), 'translation');
});
test('PDF: 거듭제곱 속의 글자와 위아래가 같이 붙은 것', () => {
  const run = (text, x, y, size, w = text.length * size * 0.5) => ({ text, x, y, w, size });
  const { runs } = attachSmall([run('보통 글자가 많은 줄입니다', 50, 80, 10), run('10000', 50, 100, 10), run('2', 75.5, 96, 7), run('i/d', 79.2, 96, 7), run('model', 90, 97.2, 5), run('d', 50, 120, 10), run('model', 55.2, 122.5, 7), run('−0.5', 55.2, 115, 7)]);
  assert.deepEqual(runs.map(({ text }) => text), ['보통 글자가 많은 줄입니다', '10000^(2i/d_model)', 'd_model^(-0.5)']);
});

test('"배송업자(이하" 의 끝 세 글자는 이름이 아님', () => {
  assert.deepEqual(findSecrets('의약품 배송업자(이하 "업자"라 한다)가 전한다'), []);
});
test('PDF: 본문보다 작은 글줄의 띄어쓰기는 그대로', () => {
  const { runs } = attachSmall([{ text: '보통 글자가 많은 줄입니다', x: 50, y: 80, w: 60, size: 10 }, { text: '근로기준법 ', x: 50, y: 20, w: 30, size: 7 }, { text: '시행규칙', x: 80.5, y: 20, w: 25, size: 7 }]);
  assert.deepEqual(runs.map(({ text }) => text), ['보통 글자가 많은 줄입니다', '근로기준법 ', '시행규칙']);
});
