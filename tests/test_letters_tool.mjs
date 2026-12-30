// 글자 수·글 정리 도구의 계산 부분 검사: node --test tests/test_letters_tool.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/letters/js/', import.meta.url);
const C = await import(new URL('count.js', TOOL));
const F = await import(new URL('fix.js', TOOL));
const G = await import(new URL('grid.js', TOOL));
const K = await import(new URL('keys.js', TOOL));
const S = await import(new URL('spell.js', TOOL));
const slips = (t) => S.findSlips(t).map((s) => `${s.from}>${s.to}`);
const fixed = (t) => S.fixSlips(t, S.findSlips(t).map((s) => s.key));

test('여러 방법으로 셈', () => {
  const c = C.countsOf('안녕 하세요. 반갑습니다\n\n둘째 줄 abc 12');
  assert.deepEqual([c.all, c.tight, c.bytes, c.utf8, c.words, c.lines, c.paragraphs, c.sentences, c.sheets], [26, 19, 39, 52, 7, 2, 2, 3, 1]);
  assert.deepEqual([C.countsOf('').all, C.countsOf('').sheets, C.countsOf('').sentences, C.countsOf(' \n ').lines], [0, 0, 0, 0]);
  assert.equal(C.countsOf('😀👍').all, 2);
  assert.equal(C.countsOf('a\r\nb').all, 3);
  assert.equal(C.overAt('가나다라', 2), 2);
  assert.equal(C.overAt('가 나 다', 2, 'tight'), 4);
  assert.equal(C.overAt('가나a', 4, 'bytes'), 2);
  assert.equal(C.overAt('가나', 5), -1);
  assert.equal(C.overAt('😀가나', 2), 3);
  assert.deepEqual([C.spoken(40), C.spoken(60), C.spoken(135)], ['40초', '1분', '2분 15초']);
});

test('되풀이한 낱말은 조사를 떼고 셈', () => {
  const list = C.repeated('고객의 의견을 듣고 고객을 만나 고객과 이야기했습니다. 고객에게 의견을 물었습니다. 의견이 많았습니다. 그리고 그리고 그리고');
  assert.deepEqual(list, [['고객', 4], ['의견', 3]]);
  assert.deepEqual(C.repeated(''), []);
});

test('끊긴 줄 잇기', () => {
  const pdf = '공고\n이 사업은 청년의 주거비 부담을 줄이기 위하여 마련되었습\n니다. 신청하려는 사람은 먼저 주민센터에 방문하여야 하며\n서류를 냅니다.\n1. 신청서\n2. 통장 사본\n\n둘째 문단입니다. 그리고 이어지는 글은 다음과 같이 길게\n이어집니다.';
  const { text, count } = F.joinLines(pdf);
  assert.equal(text, '공고\n이 사업은 청년의 주거비 부담을 줄이기 위하여 마련되었습니다. 신청하려는 사람은 먼저 주민센터에 방문하여야 하며 서류를 냅니다.\n1. 신청서\n2. 통장 사본\n\n둘째 문단입니다. 그리고 이어지는 글은 다음과 같이 길게 이어집니다.');
  assert.equal(count, 3);
  // 12/30 방문자: 칸이 차면 낱말 가운데서 끊는 공문
  const letter = '이 사업은 부모와 떨어져 사는 청년의 주거비 부담을 줄이기 위하여 마련되었습\n니다. 신청하려는 사람은 신청서와 임대차계약서 사본을 가지고 주소지 주민센터\n에 방문하여야 합니다. 접수 기간은 2026년 3월 2일부터 3월 31일까지이며, 기간\n이 지나면 받지 않습니다. 중위소득 60퍼센트 이하인 사람이 받고 소득이 100퍼\n센트를 넘으면 받을 수 없으며, 한 달에 20만 원을 받습니다. 군에 입대하거\n나 다른 시도로 이사하면 지급을 멈춥니다. 자세한 내용은 주거복지과로 문의하시\n기 바랍니다. 신청서는 주민센터에서 받을 수 있고 우편으로도 받을 수 있는\n데 등기로 보내야 합니다.';
  const whole = F.joinLines(letter).text;
  for (const part of ['되었습니다', '주민센터에 방문', '기간이 지나면', '100퍼센트를', '입대하거나 다른', '문의하시기 바랍']) assert.ok(whole.includes(part), `${part} | ${whole}`);
  const byWord = '이 사업은 부모와 떨어져 사는 청년의 주거비 부담을\n줄이기 위하여 마련되었습니다. 신청하려는 사람은 신청서와\n임대차계약서 사본을 가지고 주소지 주민센터에\n이 서류와 함께 방문하여야 합니다. 접수 기간\n안내는 누리집을 보세요.';
  assert.equal(F.joinLines(byWord).text, byWord.replaceAll('\n', ' '));
  assert.equal(F.joinLines('This is a long sen-\ntence that goes on and on\nuntil the end.').text, 'This is a long sentence that goes on and on until the end.');
  assert.equal(F.joinLines(text).count, 0); // 두 번 눌러도 그대로
  assert.equal(F.joinLines('This is a long line that ends here.\nShort one').count, 0);
  assert.equal(F.joinLines('사과\n배\n감').count, 0); // 짧은 목록은 안 이음
  assert.match(F.joinLines('가나다라마바사아자차\n카타파하가나다라마바', { glue: 'none' }).text, /차카/);
  assert.match(F.joinLines('가나다라마바사아자차\n카타파하가나다라마바', { glue: 'space' }).text, /차 카/);
});

test('빈 줄·빈칸·기호', () => {
  assert.equal(F.tidy('  가  나 \n\n\n\n다\u200b\u00a0라  \n').text, '가 나\n\n다 라');
  assert.equal(F.tidy('가\n\n나', { blank: 'none' }).text, '가\n나');
  assert.deepEqual(F.strip('좋아요😀👍🏽 ★추천★ 1️⃣번 🇰🇷'), { text: '좋아요 추천 번 ', count: 6 });
  assert.equal(F.strip('★좋아요😀', { what: 'emoji' }).text, '★좋아요');
  assert.equal(F.strip('【공지】 50% 할인~ ^^', { what: 'all' }).text.trim(), '공지 50% 할인~');
  assert.equal(F.strip('전화 02-123-4567 (내선 1#)', { what: 'emoji' }).text, '전화 02-123-4567 (내선 1#)');
});

test('줄: 겹침·순서·붙이기·세로와 가로', () => {
  assert.deepEqual(F.unique('사과\n 사과 \n배\n\n\n배'), { text: '사과\n배\n\n', count: 2 });
  assert.equal(F.sortLines('10번\n2번\n나\n가').text, '2번\n10번\n가\n나');
  assert.equal(F.sortLines('가나\n가\n가나다', { how: 'long' }).text, '가나다\n가나\n가');
  assert.equal(F.sortLines('1\n2\n3', { how: 'flip' }).text, '3\n2\n1');
  assert.deepEqual(F.sortLines('1\n2\n3', { how: 'mix' }).text.split('\n').sort(), ['1', '2', '3']);
  assert.equal(F.wrapLines('가\n\n나', { num: 'dot', before: '"', after: '",' }).text, '1. "가",\n\n2. "나",');
  assert.equal(F.reshape('가\n나\n\n다').text, '가, 나, 다');
  assert.equal(F.reshape('가, 나 ,다', { to: 'line' }).text, '가\n나\n다');
  assert.equal(F.reshape('홍길동 김철수', { to: 'line' }).text, '홍길동\n김철수');
  assert.equal(F.reshape('가 나\t다', { to: 'line' }).text, '가 나\n다');
});

test('찾아 바꾸기·뽑기·글자 모양', () => {
  assert.deepEqual(F.replaceAll('a.b.c', { find: '.', put: '$&' }), { text: 'a$&b$&c', count: 2 });
  assert.deepEqual(F.replaceAll('Aa', { find: 'a', put: '', loose: true }), { text: '', count: 2 });
  assert.equal(F.replaceAll('가\n나', { find: '\\n', put: ' ' }).text, '가 나');
  assert.equal(F.replaceAll('가', { find: '' }).count, 0);
  const memo = '홍길동 010-1234-5678, 사무실 02-345-6789 / 대표번호 1588-1234 계좌 110-123-456789012 메일 a.b@c.co.kr https://first-lab.kr/a?b=1. 금액 1,234,500원 -3.5도 010-1234-5678';
  assert.equal(F.pull(memo).text, '010-1234-5678\n02-345-6789\n1588-1234');
  assert.equal(F.pull('01055551234, +82 10-2222-3333, 02) 345-6789, 0212345678').text, '010-5555-1234\n010-2222-3333\n02-345-6789\n02-1234-5678');
  assert.equal(F.sortLines('1588-1234\n01055551234\n010 9876 5432\n02-345-6789\n010-1234-5678').text, '010-1234-5678\n01055551234\n010 9876 5432\n02-345-6789\n1588-1234');
  assert.equal(F.pull(memo, { what: 'mail' }).text, 'a.b@c.co.kr');
  assert.equal(F.pull(memo, { what: 'link' }).text, 'https://first-lab.kr/a?b=1');
  assert.ok(F.pull(memo, { what: 'number' }).text.includes('1,234,500'));
  assert.equal(F.recase('hello WORLD', { to: 'title' }).text, 'Hello World');
  assert.equal(F.recase('ＡＢＣ　１', { to: 'half' }).text, 'ABC 1');
  assert.equal(F.recase('한글'.normalize('NFD'), { to: 'nfc' }).text, '한글');
});

test('한영 자판', () => {
  const words = '안녕하세요 값어치 괜찮아 뷁 읽다 꽃밭 뿌리 얘기 의외 없다 왔다 닭고기 앉아 삶은 쌍둥이 예의 까닭';
  assert.equal(K.toKorean(K.toEnglish(words)), words);
  for (let code = 0xac00; code < 0xac00 + 11172; code += 7) { const c = String.fromCharCode(code); assert.equal(K.toKorean(K.toEnglish(c)), c); }
  assert.equal(K.turnKeys('dkssudgktpdy! 123'), '안녕하세요! 123');
  assert.equal(K.turnKeys('ㅗ디ㅣㅐ'), 'hello');
  assert.equal(K.turnKeys('DKSSUD'), '안녕');
  assert.equal(K.turnKeys(''), '');
});

test('틀리기 쉬운 말: 틀린 것만 고침', () => {
  assert.equal(fixed('할께요 되요. 몇 일 동안 구지 가지 안습니다. 드릴께. 않 하고 왠만하면 됬다. 먹을께 김치찌게'), '할게요 돼요. 며칠 동안 굳이 가지 않습니다. 드릴게. 안 하고 웬만하면 됐다. 먹을게 김치찌개');
  for (const good of ['대구지역 친구지만 선생님들께 하늘께 어르신께 함께', '안 돼요 되고 되면 됩니다 며칠 금세 오랜만 역할', '몇 일반인은 왔다', '집안에서 지 안에', '하지 않습니다 않았다 않은', '살찌게 된다', '만듬새', '금새록', '그 방안 하나로', '치루 수술', '할머니께서 아버지께 오늘께', '바람 잠금 담금 요세미티']) assert.deepEqual(slips(good), [], good);
  const all = slips('되요 되요 됬다');
  assert.deepEqual(all, ['되요>돼요', '됬>됐']);
  assert.equal(S.fixSlips('되요 됬다', ['됬>됐']), '되요 됐다'); // 고른 것만
  assert.equal(fixed(fixed('않되요 할려고 바꼈어')), fixed('않되요 할려고 바꼈어'));
});

test('원고지: 칸 규칙', () => {
  const [page] = G.gridOf('어느 날, 형이 말했다. 2026년은 good Day!\n"그래. 가자." 그가 웃었다', { title: '나의 하루', school: '한빛초 5학년', name: '홍길동' });
  assert.equal(page.length, 10);
  assert.ok(page.every((row) => row.length === 20));
  assert.equal(page[1].join(''), '나의하루');
  assert.deepEqual(page[3].slice(-5), ['5', '학', '년', '', '']);
  assert.equal(page[4].join(''), '홍길동');
  assert.deepEqual(page[6].slice(0, 7), ['', '어', '느', '', '날', ',', '형']); // 첫 칸 비움, 반점 뒤 안 비움
  assert.ok(page[6].includes('20') && page[6].includes('go') && page[7].includes('D'));
  assert.deepEqual(page[8].slice(0, 9), ['', '“', '그', '래', '.', '가', '자', '.”', '']);
  const long = G.gridOf('가'.repeat(19) + '. 나'); // 줄 끝의 온점은 마지막 글자와 한 칸
  assert.equal(long[0][0][19], '가.');
  assert.equal(long[0][1][0], '나');
  assert.equal(G.gridOf('가'.repeat(19) + ' 나')[0][1][0], '나'); // 줄 첫 칸은 안 비움
  assert.equal(G.gridOf('가'.repeat(199)).length, 1);
  assert.equal(G.gridOf('가'.repeat(200)).length, 2);
  for (const text of ['', ' ', '"', '“”‘’', '😀'.repeat(50), 'a'.repeat(401), '1'.repeat(39), '.'.repeat(60)]) for (const pageOf of G.gridOf(text)) assert.ok(pageOf.length === 10 && pageOf.every((r) => r.length === 20), text.slice(0, 5));
  const plain = '긴 글을 옮겨도 글자가 빠지지 않는다. 그리고 123, abc도 그대로다! ';
  assert.equal(G.gridOf(plain.repeat(12)).flat(2).join(''), G.curly(plain.repeat(12)).replace(/\s/g, ''));
});
