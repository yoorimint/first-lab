// AI 답을 한글·워드 문서로 바꾸는 도구의 계산 검사
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const at = (name) => import(new URL(`../wordpress/themes/first-lab/tools/answer/js/${name}.js`, import.meta.url));
const { runsOf, textOf, toBlocks } = await at('parse');
const { tidy, topicOf } = await at('clean');
const { toLines, widthsOf } = await at('shape');
const { parseMath, toHwpMath, toPlainMath, toWordMath } = await at('math');
const { toHtml, toPlain, toWordBody } = await at('word');
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const types = (md) => toBlocks(md).map(({ type }) => type).join(' ');
const linesOf = (md, look = 'clean', how = {}) => toLines(tidy(toBlocks(md), how).blocks, { look });
const marks = (md, look) => linesOf(md, look).map(({ mark, runs }) => `${mark}|${textOf(runs)}`);

test('굵은 글씨·기울임·코드·주소와 돈의 달러 표시', () => {
  assert.deepEqual(runsOf('가 **나** *다* `라**`').map(({ text, b, i, code }) => [text, b, i, code].filter(Boolean)), [['가 '], ['나', true], [' '], ['다', true], [' '], ['라**', true]]);
  assert.equal(textOf(runsOf('1*2*3 a_b_c 5 < 6')), '1*2*3 a_b_c 5 < 6');
  assert.equal(textOf(runsOf('$5에서 $10로')), '$5에서 $10로');
  assert.equal(runsOf('식 $x^2$ 끝')[1].tex, 'x^2');
  assert.equal(textOf(runsOf('이름: ______')), '이름: ______');
});
test('토막: 제목·표·목록·수식·코드', () => {
  assert.equal(types('# 가\n\n글\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n\n- 하나\n\n$$\nx\n$$\n\n```\n**가**\n```\n\n---'), 'head para table item math code rule');
  assert.equal(types('구분 | 값\n--- | ---\n가 | 1'), 'table');
  assert.equal(types('______________'), 'para', '답 쓰는 줄은 가로줄이 아님');
  assert.equal(toBlocks('한\u200b글')[0].runs[0].text, '한글');
});
test('목록의 단계: 들여쓰지 않은 1. 가. 1) 도, 번호 아래 붙은 점도', () => {
  const deeps = (md) => toBlocks(md).map(({ deep }) => deep).join('');
  assert.equal(deeps('1. 가\n가. 나\n나. 다\n1) 라\n2) 마\n다. 바\n2. 사'), '0112210');
  assert.equal(deeps('1. 가\n- 나\n- 다\n2. 라'), '0110');
  assert.equal(deeps('- 가\n  - 나\n    - 다\n- 라'), '0120');
  assert.equal(types('나. 앞에 가가 없으면 글'), 'para');
});
test('인사말과 맺음말만 빼고, 본문의 비슷한 말은 둠', () => {
  const cut = (md) => tidy(toBlocks(md)).cut.length;
  for (const first of ['네, 요청하신 내용을 정리해 드리겠습니다.', '좋아요! 2박 3일 여행 일정을 짜봤어요 😊', '회의록 양식에 맞춰 정리해 드립니다.', "Certainly! Here's a polished draft:"]) assert.equal(cut(`${first}\n\n# 제목\n\n본문`), 1, first);
  for (const last of ['원하시면 표로도 바꿔 드릴게요.', '어떤 부분을 고치면 좋으신가요?', '👉 예산을 알려주시면 더 맞춤으로 짜드릴게요!', 'Let me know if you need any changes!']) assert.equal(cut(`# 제목\n\n본문\n\n${last}`), 1, last);
  for (const real of ['우리 회사는 매년 만족도를 조사한다.', '본 안내문은 다음과 같이 시행됩니다.', '문의는 시설팀으로 연락 주시기 바랍니다.', '연락처를 알려 주시면 안내해 드리겠습니다.']) assert.equal(cut(`${real}\n\n# 제목\n\n본문\n\n${real}`), 0, real);
  assert.equal(tidy(toBlocks('네, 정리해 드리겠습니다.\n\n본문'), { chat: false }).cut.length, 0);
});
test('그림 글자: 글에서는 빼고 표에서는 ○×로, 출처 표시도 뺌', () => {
  const [head, table] = tidy(toBlocks('## 📌 요약【12†source】\n\n| 가 | 나 |\n|---|---|\n| ✅ | ❌ 없음 |')).blocks;
  assert.equal(textOf(head.runs), '요약');
  assert.deepEqual(table.rows[1].map(textOf), ['○', '× 없음']);
  assert.equal(textOf(tidy(toBlocks('1️⃣ 신청')).blocks[0].runs), '1. 신청');
});
test('모양마다 번호와 글머리표', () => {
  const md = '# 제목\n\n## 1. 개요\n\n- 하나\n  - 아래\n\n## 2. 결과\n\n1. 가\n2. 나';
  assert.deepEqual(marks(md, 'office'), ['|제목', '□|개요', '○|하나', '-|아래', '□|결과', '①|가', '②|나'].map((one, i) => (i ? one : 'undefined|제목')));
  assert.deepEqual(marks(md, 'notice').slice(1), ['1.|개요', '가.|하나', '1)|아래', '2.|결과', '가.|가', '나.|나  끝.']);
  assert.deepEqual(marks(md, 'report').slice(1), ['1.|개요', '•|하나', '-|아래', '2.|결과', '1.|가', '2.|나']);
  assert.deepEqual(marks(md, 'clean').slice(1), ['|1. 개요', '•|하나', '-|아래', '|2. 결과', '1.|가', '2.|나']);
  assert.deepEqual(marks('1. 가\n\n가. 나\n\n글\n\n2. 다', 'notice'), ['1.|가', '가.|나', '|글', '2.|다  끝.'], '글이 끼어도 번호가 이어짐');
});
test('표: 숫자가 쪼개지지 않게 글씨를 줄이고 폭의 합은 1', () => {
  const row = (n) => `| ${Array.from({ length: 13 }, (_, i) => n * 1000 + i).join(' | ')} |`;
  const [line] = linesOf(`${row(1)}\n|${'---|'.repeat(13)}\n${row(2)}`, 'office');
  assert.ok(line.size < 12 && line.size >= 7);
  assert.ok(Math.abs(line.widths.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  const cells = (texts) => texts.map((text) => [{ text }]);
  const [year, note] = widthsOf([cells(['연도', '비고']), cells(['2023', '아주 긴 설명이 들어가는 칸입니다. 줄이 여러 번 바뀝니다.'])]);
  assert.ok(note > year * 3);
});
test('수식: 한글·워드·보통 글', () => {
  const tree = parseMath('\\frac{a+b}{2} = \\sqrt{x^2}');
  assert.match(toHwpMath(tree), /over .*sqrt/);
  assert.equal(toPlainMath(tree).replace(/ /g, ''), '(a+b)/2=√x²');
  const word = toWordMath(parseMath('\\sum_{i=1}^{n} x_i + 1 = 3'), esc);
  assert.match(word, /<m:nary>.*<m:e><m:sSub>.*<\/m:e><\/m:nary>.*=/s, '합 기호 뒤의 식을 품어야 빈 네모가 안 남음');
  assert.match(toWordMath(parseMath('\\lim_{x \\to 0} x'), esc), /<m:func><m:fName><m:limLow>/);
  assert.doesNotThrow(() => toHwpMath(parseMath('\\frac{1}{')));
});
test('워드: 표로 끝나거나 표끼리 붙으면 빈 문단을 넣음, 쪽 번호와 수식의 이름', async () => {
  const table = '| 가 |\n|---|\n| 1 |';
  const xml = toWordBody(linesOf(`${table}\n\n${table}`), { font: '바탕', space: 160 }, esc);
  assert.match(xml, /<\/w:tbl><w:p>.*<\/w:tbl><w:p>.*<\/w:p>$/s);
  const office = readFileSync(new URL('../wordpress/themes/first-lab/tools/pdf/js/office.js', import.meta.url), 'utf8');
  assert.match(office, /xmlns:m=/);
  assert.match(office, /footerReference/);
});
test('복사: 서식째와 글만', () => {
  const lines = linesOf('## 제목\n\n- 가\n\n| 이름 | 값 |\n|---|---|\n| 나 | 1 |');
  assert.match(toHtml(lines, { font: '바탕', space: 160 }, esc), /<b>제목<\/b>.*<table/s);
  assert.equal(toPlain(lines), '제목\n\n  • 가\n\n이름\t값\n나\t1');
});
test('저장한 HWP 의 쪽이 엉뚱한 데서 안 나뉘게 줄 자리를 문단마다 다시 잼', () => {
  const engine = readFileSync(new URL('../wordpress/themes/first-lab/tools/hwp/js/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /measureAgain\(again\);\s*const bytes = again\.exportHwp\(\)/);
});
test('인사말에서 문서 이름을 찾고, 없으면 비움', () => {
  assert.equal(topicOf('좋아요! 2박 3일 부산 여행 일정을 짜봤어요'), '2박 3일 부산 여행 일정');
  assert.equal(topicOf('네, 요청하신 내용을 바탕으로 회의 결과 보고서를 정리해 드리겠습니다.'), '회의 결과 보고서');
  assert.equal(topicOf('회의록 양식에 맞춰 정리해 드립니다.'), '회의록');
  assert.equal(topicOf('네, 요청하신 내용을 정리해 드리겠습니다.'), '');
  assert.equal(topicOf('다음은 세 요금제를 비교한 표입니다.'), '');
});
test('첨자 속 분수는 빗금으로 (층층이 쌓으면 옆으로 내려앉아 곱하기처럼 보임)', () => {
  assert.equal(toHwpMath(parseMath('e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}')), 'e ^{- ( x - mu ) ^{2} / LEFT ( 2 sigma ^{2} RIGHT )}');
  assert.match(toHwpMath(parseMath('\\frac{a}{b}')), /over/);
});
test('각주의 풀이와 그림 글자 뒤의 굵은 글씨', () => {
  assert.equal(marks('글[^1]\n\n[^1]: 풀이', 'clean').join(' '), '|글1) 1)|풀이');
  const hwp = readFileSync(new URL('../wordpress/themes/first-lab/tools/answer/js/hwp.js', import.meta.url), 'utf8');
  assert.doesNotMatch(hwp.replace(/lengthOf = .*/, ''), /text\.length/, '엔진은 글자를 코드 포인트로 셈');
});
test('공문: 붙임은 한 묶음으로 줄을 맞추고 끝.으로 맺음', () => {
  const lines = toLines(toBlocks('1. 협조 바랍니다.\n\n붙임 1. 점검표 1부.\n     2. 서식 1부. 끝.'), { look: 'notice' });
  const [one, two] = lines.slice(-2);
  assert.equal(one.mark, '붙임  1.');
  assert.equal(two.mark, '2.');
  assert.equal(one.left + one.hang, two.left + two.hang, '글이 시작하는 자리가 같아야 함');
  assert.equal(textOf(two.runs), '서식 1부.  끝.');
  const table = toLines(toBlocks('글\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |'), { look: 'notice' });
  assert.equal(textOf(table.at(-1).runs), '  끝.');
  assert.equal(textOf(toLines(toBlocks('글입니다.\n\n끝.'), { look: 'notice' }).at(-1).runs), '글입니다.  끝.');
  assert.equal(textOf(toLines(toBlocks('이제 끝입니다'), { look: 'notice', end: false }).at(-1).runs), '이제 끝입니다');
});
test('보고서: □ 아래에 1. 가. 1) 이 섞이지 않고, 할 일의 네모는 그대로', () => {
  assert.deepEqual(toLines(toBlocks('1. 하나\n   가. 둘\n      1) 셋\n2. 넷'), { look: 'office' }).map(({ mark }) => mark), ['□', '○', '-', '□']);
  assert.deepEqual(toLines(toBlocks('- [ ] 우산\n- [x] 표'), { look: 'clean' }).map(({ mark }) => mark), ['☐', '☑']);
});
test('글만 복사하면 문단 사이가 한 줄 비고, 한 문단 안은 안 비움', () => {
  assert.equal(toPlain(toLines(toBlocks('안녕하세요\n둘째 줄\n\n본문\n- 하나\n- 둘\n\n맺음'), { look: 'clean' })).replace(/^ +/gm, ''), '안녕하세요\n둘째 줄\n\n본문\n• 하나\n• 둘\n\n맺음');
});
test('이름만 남긴 주소를 알려 줌', () => {
  assert.equal(textOf(tidy(toBlocks('글 ([환경부](https://a.go.kr/x))'), { link: true }).blocks[0].runs), '글 (환경부, https://a.go.kr/x)');
  assert.deepEqual(tidy(toBlocks('글 ([환경부](https://a.go.kr/x?utm_source=chatgpt.com))')).links, [{ href: 'https://a.go.kr/x', text: '환경부' }]);
  assert.deepEqual(tidy(toBlocks('글 ([환경부](https://a.go.kr/x))'), { link: true }).links, []);
});
