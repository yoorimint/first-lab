// 문서 비교 도구: 글 맞대기, 문단 짝짓기, PDF 줄 잇기, 번호 매기기, 대조표 모양, 변경 추적
import assert from 'node:assert/strict';
import test from 'node:test';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`diff/js/${name}.js`, TOOLS));
const { chosen, compare, headOf, textOf, weave, CELL, WRAP } = await at('rows');
const { bodyOnly, fromPages, joinCells, numberText, plain, closeUnits, typed, rowText } = await at('paras');
const { toSheet, toTable, toText, toTracked, toWordTable } = await at('table');
const { NOW, OLD } = await at('sample');
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kinds = (rows) => rows.filter((r) => r.kind !== 'same' && !r.from).map((r) => r.kind).join();
const marked = (paras) => paras.flat().filter(({ on }) => on).map(({ text }) => text);

test('예시: 고침·새로 넣음·뺌·자리 옮김을 가려냄', () => {
  const { rows, count } = compare(plain(OLD), plain(NOW));
  assert.deepEqual(count, { change: 4, add: 1, cut: 1, move: 1 });
  const pay = rows.find((r) => /대금/.test(r.label));
  assert.deepEqual([marked(pay.old), marked(pay.now)[0], pay.numbers], [['25일에 850,000원을'], '말일에 880,000원을', true]);
  const moved = rows.find((r) => r.kind === 'move' && !r.from);
  assert.ok(moved.renumbered && /비밀/.test(textOf(moved.now)));
});
test('같은 글이면 아무것도 안 나오고, 띄어쓰기는 켤 때만', () => {
  assert.equal(kinds(compare(['가 나 다'], ['가나 다']).rows), '');
  assert.equal(kinds(compare(['가 나 다'], ['가나 다'], { spaces: true }).rows), 'change');
  assert.equal(kinds(compare(['"매월" 낸다'], ['“매월” 낸다']).rows), '', '굽은 따옴표는 같은 글');
  assert.equal(kinds(compare(['ABC'], ['abc'], { cases: false }).rows), '');
});
test('PDF 줄이 끊긴 자리는 상대 문서를 보고 붙이거나 띄움', () => {
  const { rows } = compare([`근로자의 기${WRAP}본적 생활을${WRAP}보장한다`], ['근로자의 기본적 생활을 보장한다']);
  assert.equal(textOf(rows[0].old), '근로자의 기본적 생활을 보장한다');
});
test('번호와 내용이 함께 바뀐 조도 제목으로 짝지음', () => {
  const { rows } = compare(['제3조(임금) 월 임금은 매월 25일에 지급한다.', '제4조(비밀) 직원은 업무상 알게 된 비밀을 밖에 알리지 않는다.'], ['제3조(비밀) 직원은 업무상 알게 된 비밀을 밖에 알리지 않는다.', '제4조(임금) 월 임금은 매월 10일에 지급한다.']);
  assert.equal(kinds(rows), 'change,move');
});
test('날짜를 조문 번호로 보지 않음', () => {
  assert.equal(headOf('2024.10.22> 다음'), '');
  assert.equal(headOf('10.5% 를 더한다'), '');
  assert.equal(headOf('음. 그렇다'), '');
  assert.deepEqual(['제3조(목적) 이', '제43조의2(공개)', '3. 셋', '가. 봄', '② 둘'].map(headOf), ['제3조(목적)', '제43조의2(공개)', '3.', '가.', '②']);
});
test('글이 많아도 빠름', () => {
  const old = Array.from({ length: 3000 }, (_, i) => `제${i + 1}조(항목 ${i + 1}) 물품 ${i * 7}번은 ${i % 90}일 안에 돌려놓고 대장에 적는다.`);
  const now = old.flatMap((line, i) => (i % 100 === 5 ? [] : i % 100 === 50 ? [line.replace('적는다', '남긴다')] : [line]));
  const start = performance.now();
  const { count } = compare(old, now);
  assert.ok(count.cut === 30 && count.change === 30, JSON.stringify(count));
  assert.ok(performance.now() - start < 5000);
});

const line = (y, text, w = text.length * 10) => ({ y, size: 10, runs: [{ x: 50, y, w, size: 10, text }] });
test('PDF: 되풀이되는 머리말·쪽번호를 빼고 쪽을 넘은 문단을 이음', () => {
  const pages = [1, 2, 3].map((n) => [line(20, '사내 규정집 2026'), line(60, `${['가', '나', '다'][n - 1]} 쪽의 글은 이렇게 오른쪽 끝까지 길게 이어진 다음`, 400), line(75, `${['봄', '여름', '가을'][n - 1]}에 끝난다.`), line(800, `- ${n} -`)]);
  assert.equal(bodyOnly(pages).flat().length, 6, '머리말 셋과 쪽번호 셋만 빠짐');
  const body = [1, 2, 3].map((n) => [line(60, `제${n * 40}조(물품) 물품 ${n * 40}번은 제자리에 둔다.`), line(75, `${n * 7}`)]);
  assert.equal(bodyOnly(body).flat().length, 6, '숫자만 다른 본문은 안 빠짐');
  assert.deepEqual(fromPages(pages).length, 3);
  const over = [[line(60, '사용자는 임금 전부를 지급하여야', 400)], [line(60, '한다.')]];
  assert.deepEqual(fromPages(over), [`사용자는 임금 전부를 지급하여야${WRAP}한다.`]);
});
test('PDF: 긴 낱말이 넘어가 앞줄이 덜 차도 잇고, 새 조는 안 이음', () => {
  assert.equal(fromPages([[line(60, '첫 줄은 오른쪽 끝까지 다 찼다 그리고', 400), line(75, '산정한다. <신설', 340), line(90, '2024.10.22>', 80)]]).length, 1);
  assert.equal(fromPages([[line(60, '이렇게 끝까지 찬 문장으로 정한다.', 400), line(75, '제4조(대금) 매월 낸다.')]]).length, 2);
  assert.equal(fromPages([[line(60, '사용자는 제36조, 제42조,', 400), line(75, '제43조에 따라 지급한다.')]]).length, 1);
});
test('PDF: 숫자 옆이 저절로 벌어진 것은 띄어쓰기가 아님', async () => {
  const { toCells } = await import(new URL('pdf/js/text.js', TOOLS));
  const run = (x, text, w) => ({ x, y: 0, w, size: 10.5, text });
  assert.equal(toCells({ size: 10.5, runs: [run(0, '제', 10.5), run(12.6, '37', 13), run(27.7, '조', 10.5), run(41.6, '이', 10)] })[0].text, '제37조 이');
});
test('워드의 자동 번호', () => {
  const levels = [{ format: 'decimal', text: '제%1조' }, { format: 'decimalEnclosedCircle', text: '%2' }, { format: 'ganada', text: '%3.' }, { format: 'bullet', text: '' }];
  assert.deepEqual([numberText(0, [3], levels), numberText(1, [3, 2], levels), numberText(2, [3, 2, 2], levels), numberText(3, [3, 2, 2, 1], levels)], ['제3조', '②', '나.', '']);
  assert.equal(numberText(0, [4], [{ format: 'upperRoman', text: '%1.' }]), 'IV.');
});

test('대조표: 관공서 모양은 줄표와 (생 략)·<신 설>·<삭 제>', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  const law = toTable(rows, { style: 'law' });
  assert.deepEqual(law.heads, ['현 행', '개 정 안']);
  const now = law.rows.map((r) => textOf(r.now));
  assert.ok(now.some((t) => /^제3조\(청소 횟수\) ① [- ]+ 두 [- ]+\.$/.test(t)), now.join('\n'));
  assert.ok(now.includes('② (현행과 같음)') && now.includes('<삭 제>') && now.includes('제6조(비밀) (현행 제5조와 같음)') && textOf(law.rows.find((r) => /제5조와 같음/.test(textOf(r.now))).old) === '제5조(비밀) (생 략)');
  assert.deepEqual(law.rows.filter((r) => r.label.startsWith('제3조')).map((r) => r.joined), [false, true, true]);
  assert.ok(law.rows.some((r) => textOf(r.old) === '<신 설>'));
});
test('대조표: 표에서 뺀 줄은 안 들어가고, 옮긴 조는 한 번만', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  assert.equal(toTable(rows).rows.length, 7);
  rows.find((r) => r.kind === 'cut').off = true;
  const table = toTable(rows);
  assert.equal(table.rows.length, 6);
  assert.equal(toSheet(table, '제목').length, 8);
  assert.ok(toText(table, '제목').startsWith('제목\n고친 곳 4, 새로 넣은 곳 1, 자리 옮긴 곳 1\n\n[고침] 제2조(기간)\n고치기 전: '));
  assert.match(toWordTable(table, 'A<B', esc), /A&lt;B/);
});
test('변경 추적: 모두 받아들이면 새 글, 모두 되돌리면 옛 글', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  const xml = toTracked(rows, esc, '2026-01-01T00:00:00');
  const words = (x) => x.replace(/<[^>]+>/g, '').replace(/\s/g, '');
  assert.equal(words(xml.replace(/<w:del [\s\S]*?<\/w:del>/g, '')), NOW.replace(/\s/g, ''));
  assert.equal(words(xml.replace(/<w:ins [\s\S]*?<\/w:ins>/g, '')), OLD.replace(/\s/g, ''));
});
test('지운 글과 새 글을 제자리에 엮음', () => {
  const woven = (old, now) => { const [row] = compare(old, now).rows; return weave(row.old, row.now).map((para) => para.map(({ text, side }) => ({ old: `[-${text}-]`, now: `[+${text}+]`, same: text })[side]).join('')).join('/'); };
  assert.equal(woven(['하나 둘 셋 넷'], ['하나 셋 넷']), '하나 [-둘 -]셋 넷');
  assert.equal(woven(['매월 말일에 낸다. 다음 달로 미룬다'], ['매월 5일에 낸다. 다음 달로 미룬다']), '매월 [-말일에-][+5일에+] 낸다. 다음 달로 미룬다');
  assert.equal(woven([`출산${CELL}10일${CELL}유급`], [`출산${CELL}20일${CELL}무급`]).replaceAll(CELL, '|'), '출산|[-10일-][+20일+]|[-유급-][+무급+]');
});
test('표는 줄째로 견주고 칸 사이는 달라진 것이 아님', () => {
  const rows = [[['배우자 출산'], ['10일']], [['부모 사망'], ['5일']]];
  const paras = joinCells(['표', '배우자 출산', '10일', '부모 사망', '5일', '끝'], rows);
  assert.deepEqual(paras, ['표', `배우자 출산${CELL}10일`, `부모 사망${CELL}5일`, '끝']);
  assert.equal(kinds(compare(paras, ['표', '배우자 출산', '10일', '부모 사망 5일', '끝']).rows), '');
  const { rows: found } = compare(paras, ['표', `배우자 출산${CELL}20일`, `부모 사망${CELL}5일`, '끝']);
  assert.equal(textOf(toTable(found).rows[0].now), '배우자 출산 | 20일');
  assert.equal(kinds(compare(['배우자 출산', '10일', '끝'], [`배우자 출산${CELL}20일`, '끝']).rows), 'change', '한쪽만 칸마다 풀려도 한 줄로');
  assert.equal(rowText([['긴 글'.repeat(200)], ['옆']]).length, 2, '칸으로 쪽을 짠 문서는 문단마다');
  assert.deepEqual(joinCells(['가', '나'], [[['가'], ['다']]]), ['가', '나'], '못 찾으면 그대로');
});
test('PDF: 표의 칸 안에서 넘어간 줄을 그 칸에 이음', () => {
  const cell = (x, text, w) => ({ x, y: 0, w, size: 10, text });
  const [row] = fromPages([[{ y: 60, size: 10, runs: [cell(50, '차임', 20), cell(150, '금 백만 원, 매월 5', 200)] }, { y: 75, size: 10, runs: [cell(150, '일에 지급', 40)] }]]);
  assert.equal(row, `차임${CELL}금 백만 원, 매월 5${WRAP}일에 지급`);
});
test('숫자가 바뀐 곳: 조문 번호는 빼고, 한글로 쓴 수는 넣음', () => {
  const numbers = (old, now) => compare([old], [now]).rows[0].numbers;
  assert.equal(numbers('2. 프로그램 운영비', '2. 독서문화 프로그램 운영비'), false);
  assert.equal(numbers('제5조(환수) 돌려받는다', '제6조(환수) 돌려받는다'), false);
  assert.equal(numbers('차임을 세 번 넘게 밀리면', '차임을 두 번 넘게 밀리면'), true);
  assert.equal(numbers('매월 말일에 낸다', '매월 5일에 낸다'), true);
});
test('같은 조에서 잇달아 새로 든 항은 한 줄, 번호뿐인 문서는 제목까지', () => {
  const { rows, count } = compare(['제1조(목적) 이 규칙의 목적', '제2조(끝) 끝낸다'], ['제1조(목적) 이 규칙의 목적', '제2조(재택) ① 집에서 일하려면 신청한다.', '② 회사는 장비를 빌려준다.', '제3조(끝) 끝낸다']);
  assert.equal(count.add, 1);
  assert.equal(rows.find((r) => r.kind === 'add').now.length, 2);
  assert.equal(compare(['3. 결과', '평균 58점'], ['3. 결과', '평균 61점']).rows.at(-1).label, '3. 결과');
});
test('관공서 모양: 안 바뀐 항은 깊이대로 묶고 ①을 빠뜨리지 않음', () => {
  const law = ['제3조(지원) ① 구청장은 다음 비용을 지원할 수 있다.', '1. 책 구입비', '2. 프로그램 운영비', '3. 시설 관리비', '② 지원 금액은 예산으로 정한다.', '③ 신청은 30일 전에 한다.'];
  const now = law.map((t) => t.replace('2. 프로그램 운영비', '2. 독서문화 프로그램 운영비').replace('30일', '20일'));
  const said = toTable(compare(law, now).rows, { style: 'law' }).rows.map((r) => textOf(r.now));
  assert.deepEqual(said.filter((t) => /현행과/.test(t)), ['제3조(지원) ① (현행과 같음)', '  1. (현행과 같음)', '② (현행과 같음)']);
  assert.match(said[2], /^ {2}2\. 독서문화 [- ]+$/);
  assert.match(said.at(-1), /^③ [- ]+ 20일 [- ]+\.$/);
  assert.equal(toTable([], { style: 'law' }).color.now, '#000000');
});
test('고른 것만 반영한 글: 뺀 곳은 고치기 전 글로', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  assert.deepEqual(chosen(rows), plain(NOW));
  for (const row of rows) if (row.kind !== 'same' && !row.from) row.off = true;
  assert.deepEqual(chosen(rows), plain(OLD));
});
test('사진에서 읽은 글은 같은 글이면 상대의 띄어쓰기를 따름', () => {
  const [row] = compare(['제 2 조(회비) 연회비는100,000 원으로 한다.'], ['제2조(회비) 연회비는 120,000원으로 한다.'], { loose: 'old' }).rows;
  assert.equal(textOf(row.old), '제2조(회비) 연회비는 100,000원으로 한다.');
  assert.deepEqual(marked(row.old), ['100,000원으로']);
});
test('받는 표: 조의 중간 줄에는 조 이름을 달고, 표의 줄은 양쪽 모양을 맞춤', () => {
  const { rows } = compare(['제3조(시간) ① 여덟 시간 일한다.', '② 시작은 09시로 한다.', '배우자 출산', '10일'], ['제3조(시간) ① 여덟 시간 일한다.', '② 시작은 10시로 한다.', `배우자 출산${CELL}20일`]);
  const [first, second] = toTable(rows, { names: true }).rows;
  assert.equal(textOf(first.old), '제3조(시간)\n② 시작은 09시로 한다.');
  assert.equal(textOf(second.old), '배우자 출산 | 10일');
});
test('글만 담은 추적 파일도 표는 표로', () => {
  const xml = toTracked(compare([`가${CELL}1일`, `나${CELL}2일`], [`가${CELL}3일`, `나${CELL}2일`, `다${CELL}4일`]).rows, esc, '2026-01-01T00:00:00');
  assert.deepEqual([xml.split('<w:tbl>').length - 1, xml.split('<w:tr>').length - 1, xml.includes(' | ')], [1, 3, false]);
});
test('사진에서 읽은 글의 숫자와 단위, 붙여 넣은 표', () => {
  assert.equal(closeUnits('임기는 2 년으로 하고 이사 3 명, 총 100,000 원 부과, 2 부분'), '임기는 2년으로 하고 이사 3명, 총 100,000원 부과, 2 부분');
  assert.deepEqual(typed('제목\n가\t1일\n나\t2일\n제1조\t목적\n\n끝'), ['제목', `가${CELL}1일`, `나${CELL}2일`, `제1조${CELL}목적`, '끝']);
  assert.deepEqual(typed('제1조\t목적\n글'), ['제1조\t목적', '글']);
});
test('관공서 모양: 번호만 바뀐 조는 한 줄로, 속이 바뀐 조는 항까지 적음', () => {
  const old = ['제5조(휴가) ① 해마다 준다.', '② 미리 적어 낸다.', '제6조(퇴직) ① 한 달 전에 낸다.', '② 돈은 열흘 안에 준다.'];
  const now = ['제5조(재택) 집에서 일한다.', '제6조(휴가) ① 해마다 준다.', '② 미리 적어 낸다.', '제7조(퇴직) ① 한 달 전에 낸다.', '② 돈은 보름 안에 준다.'];
  const said = toTable(compare(old, now).rows, { style: 'law' }).rows.map((r) => [textOf(r.old), textOf(r.now)]);
  assert.deepEqual(said.slice(1, 3), [['제5조(휴가) (생 략)', '제6조(휴가) (현행 제5조와 같음)'], ['제6조(퇴직) ① (생 략)', '제7조(퇴직) ① (현행 제6조제1항과 같음)']]);
  assert.equal(said.length, 4);
});
