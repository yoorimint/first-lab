// 카드뉴스 도구의 계산 검사: node --test tests/test_cards_tool.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/cards/', import.meta.url);
const { carry, fit, isCrowded, plain, spread, toggleStrong, toPages } = await import(new URL('js/text.js', TOOL));

const measure = (text, size) => [...text].reduce((n, c) => n + (c === ' ' ? 0.28 : /[가-힣]/.test(c) ? 0.92 : 0.55), 0) * size;
const lineText = (line) => line.map((w) => w.bits.map((b) => b.text).join('')).join(' ');

test('빈 줄마다 새 장, 첫 줄이 큰 글', () => {
  assert.deepEqual(toPages('겨울 [난방비]\r\n작은 글\r\n\r\n\r\n둘째 장'), [{ title: '겨울 [난방비]', body: '작은 글' }, { title: '둘째 장', body: '' }]);
  assert.deepEqual(toPages(' \n\n '), []);
});

test('인공지능이 써 준 글의 표시를 걷어 내고 나눔', () => {
  assert.deepEqual(toPages('슬라이드 1: 겨울 난방비\n부제: 부제\n\n슬라이드 2\n제목: **외출 모드**\n- 첫째\n\n- 둘째'), [{ title: '겨울 난방비', body: '부제' }, { title: '[외출 모드]', body: '· 첫째\n· 둘째' }]);
  assert.deepEqual(toPages('# 제목\n본문\n---\n둘째\n---\n셋째').map((p) => p.title), ['제목', '둘째', '셋째']);
  assert.deepEqual(toPages('**[카드 1]**\n하나\n\n**[카드 2]**\n둘').map((p) => p.title), ['하나', '둘']);
  assert.deepEqual(toPages('3장 이상 사세요\n좋아요\n\n2026년 결산').map((p) => p.title), ['3장 이상 사세요', '2026년 결산'], '숫자로 시작하는 보통 글은 그대로');
});

test('긴 글은 문장에서 끊어 여러 장으로, 글자는 잃지 않음', () => {
  const text = `제목\n${Array.from({ length: 24 }, (_, i) => `${i + 1}번째로 할 일은 창문을 닫는 것입니다.`).join(' ')}`;
  assert.ok(isCrowded(toPages(text)));
  const pages = toPages(spread(text));
  assert.ok(pages.length > 4 && !isCrowded(pages));
  for (let i = 1; i <= 24; i += 1) assert.ok(pages.some((p) => `${p.title}\n${p.body}`.includes(`${i}번째로`)), `${i}`);
});

test('글은 상자를 넘지 않고, 낱말 가운데서 끊지 않음', () => {
  for (const text of ['겨울 난방비 아끼는 [방법 세 가지]를 알려 드립니다', '아', '[강]조된 말\n둘째 줄', '하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열'.repeat(6)]) {
    for (const [width, height] of [[900, 400], [300, 900], [1100, 200]]) {
      const { size, lines, height: tall } = fit(text, { width, height, most: 220, least: 10 }, measure);
      assert.ok(tall <= height + 1, `${text} ${width}x${height}`);
      for (const line of lines) assert.ok(measure(lineText(line), size) <= width + 1, lineText(line));
      assert.equal(lines.map(lineText).join(' '), plain(text).replace(/\s+/g, ' '));
    }
  }
});

test('붙어 다니는 말은 줄 끝에서 갈라지지 않음 (12/29 방문자 네 명)', () => {
  const together = { '전세 계약 전 [꼭 볼 것] 3가지': ['계약 전', '꼭 볼 것'], '설명회 1월 9일 토요일 오전 11시': ['1월 9일', '오전 11시'], '사 먹을 때는 한 끼 11,000원': ['한 끼', '먹을 때는'], '월요일의 나 ㅋㅋㅋ 😹': ['ㅋㅋㅋ 😹'] };
  for (const [text, words] of Object.entries(together)) {
    for (const width of [500, 640, 780, 900, 1100]) {
      const lines = fit(text, { width, height: 500, most: 200, least: 20 }, measure).lines.map(lineText);
      for (const word of words) assert.ok(lines.some((line) => line.includes(word)), `${width}: ${lines.join(' / ')}`);
    }
  }
});

test('줄을 안 나누고 이어 쓴 글도 여러 장으로', () => {
  const text = '특강 설명회 안내드립니다. 안녕하세요, 햇살학원입니다. 설명회는 1월 9일 토요일 오전 11시에 3층에서 열립니다. 특강은 1월 11일에 시작합니다.';
  assert.ok(isCrowded(toPages(text)));
  const pages = toPages(spread(text));
  assert.equal(pages[0].title, '특강 설명회 안내드립니다');
  assert.ok(pages.length > 1 && !isCrowded(pages));
  assert.ok(!isCrowded(toPages('제목 하나.\n짧은 글입니다. 두 문장입니다.')));
});

test('마지막 줄에 한 낱말만 남기지 않음', () => {
  const { lines } = fit('처음 가는 제주 동쪽 하루에 다 도는 길', { width: 1000, height: 260, most: 100, least: 20 }, measure);
  const long = lines.map((line) => measure(lineText(line), 1));
  assert.ok(lines.length === 1 || Math.min(...long) > Math.max(...long) * 0.5, lines.map(lineText).join(' / '));
});

test('장을 끼우거나 빼도 사진이 제 글을 따라감', () => {
  const pages = (...titles) => titles.map((title) => ({ title, body: '' }));
  assert.deepEqual(carry(['a', 'b', 'c'], pages(1, 2, 3), pages(1, 9, 2, 3)), ['a', undefined, 'b', 'c']);
  assert.deepEqual(carry(['a', 'b', 'c'], pages(1, 2, 3), pages(1, 3)), ['a', 'c']);
  assert.deepEqual(carry(['a', 'b'], pages(1, 2), pages(1, 7)), ['a', 'b'], '글만 고치면 그대로');
  assert.deepEqual(carry(carry(['a'], pages(1), []), [], pages(5)), ['a'], '글을 비워도 사진은 남음');
});

test('강조는 감쌌다 풀었다', () => {
  assert.equal(toggleStrong('겨울 난방비 줄이기', 4, 4).text, '겨울 [난방비] 줄이기');
  assert.equal(toggleStrong('겨울 [난방비] 줄이기', 5, 5).text, '겨울 난방비 줄이기');
  assert.equal(toggleStrong('가 나\n다 라', 0, 7).text, '[가 나]\n[다 라]');
  assert.equal(toggleStrong('  ', 1, 1), null);
});

test('오리기 모델은 허가서와 함께, 원본 이름 그대로', () => {
  assert.match(readFileSync(new URL('vendor/modnet-1.0.0/LICENSE', TOOL), 'utf8'), /Apache License/);
  assert.match(readFileSync(new URL('card-news.html', TOOL), 'utf8'), /MODNet/);
});
