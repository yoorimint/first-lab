// 문서 비교 도구: 글 맞대기, 문단 짝짓기, PDF 줄 잇기, 번호 매기기, 대조표 모양, 변경 추적
import assert from 'node:assert/strict';
import test from 'node:test';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`diff/js/${name}.js`, TOOLS));
const { compare, headOf, textOf, WRAP } = await at('rows');
const { bodyOnly, fromPages, numberText, plain } = await at('paras');
const { toSheet, toTable, toText, toTracked, toWordTable, woven } = await at('table');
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
  assert.ok(now.some((t) => /^제3조\(청소 횟수\) ① -+두-+$/.test(t)), now.join('\n'));
  assert.ok(now.includes('② (현행과 같음)') && now.includes('<삭 제>') && now.includes('제6조(비밀) (현행 제5조와 같음)'));
  assert.ok(law.rows.some((r) => textOf(r.old) === '<신 설>'));
});
test('대조표: 표에서 뺀 줄은 안 들어가고, 옮긴 조는 한 번만', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  assert.equal(toTable(rows).rows.length, 7);
  rows.find((r) => r.kind === 'cut').off = true;
  const table = toTable(rows);
  assert.equal(table.rows.length, 6);
  assert.equal(toSheet(table, '제목').length, 8);
  assert.ok(toText(table, '제목').startsWith('제목\n\n[고침] 제2조(기간)\n고치기 전: '));
  assert.match(toWordTable(table, 'A<B', esc), /A&lt;B/);
});
test('변경 추적: 모두 받아들이면 새 글, 모두 되돌리면 옛 글', () => {
  const { rows } = compare(plain(OLD), plain(NOW));
  const xml = toTracked(rows, esc, '2026-01-01T00:00:00');
  const words = (x) => x.replace(/<[^>]+>/g, '').replace(/\s/g, '');
  assert.equal(words(xml.replace(/<w:del [\s\S]*?<\/w:del>/g, '')), NOW.replace(/\s/g, ''));
  assert.equal(words(xml.replace(/<w:ins [\s\S]*?<\/w:ins>/g, '')), OLD.replace(/\s/g, ''));
  assert.deepEqual(woven([{ text: '가', on: true }, { text: '다' }], [{ text: '나', on: true }, { text: '다' }]).map((p) => p.side), ['old', 'now', 'same']);
});
