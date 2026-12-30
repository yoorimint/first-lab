// 암기 카드 도구의 계산 부분 검사: node --test tests/test_recall_tool.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/recall/js/', import.meta.url);
const R = await import(new URL('read.js', TOOL));
const P = await import(new URL('plan.js', TOOL));
const { sheets, wrap } = await import(new URL('sheet.js', TOOL));
const { READY } = await import(new URL('ready.js', TOOL));
const pairs = (text) => R.readCards(text).cards.map((c) => `${c.front}|${c.back}`);
const measure = (text, size) => [...text].reduce((n, c) => n + (c.charCodeAt(0) < 128 ? 0.55 : 1), 0) * size;

test('붙여 넣은 글을 앞뒤로 나눔', () => {
  const two = ['apple|사과', 'look for|~을 찾다'];
  for (const text of ['apple\t사과\nlook for\t~을 찾다', 'apple = 사과\nlook for = ~을 찾다', 'apple: 사과\n\nlook for : ~을 찾다', 'apple - 사과\nlook for - ~을 찾다', 'apple, 사과\nlook for, ~을 찾다', 'apple 사과\nlook for ~을 찾다', '1. apple 사과\n2. look for ~을 찾다', 'apple   사과\r\nlook for   ~을 찾다\r\n', 'apple\n사과\nlook for\n~을 찾다', '1\tapple\t사과\n2\tlook for\t~을 찾다', '\tapple\t사과\n\tlook for\t~을 찾다', '#separator:tab\n#html:true\napple\t<b>사과</b>\nlook for\t~을&nbsp;찾다']) {
    assert.deepEqual(pairs(text), two, text);
  }
  assert.deepEqual(pairs('apple\t사과\t빨간 과일\nsky\t하늘\t'), ['apple|사과 / 빨간 과일', 'sky|하늘']); // 셋째 칸
  assert.deepEqual(pairs('"to\nbe"\t~이다\nsay "hi"\t인사하다'), ['to / be|~이다', 'say "hi"|인사하다']); // 엑셀 칸 안의 줄 바꿈
  assert.deepEqual(pairs('水 물 수\n火 불 화'), ['水|물 수', '火|불 화']);
  assert.deepEqual(pairs('2 + 3 = 5\nE = mc2'), ['2 + 3|5', 'E|mc2']);
  assert.deepEqual(pairs('시간 = 10:30\n조선을 세운 사람 = 이성계'), ['시간|10:30', '조선을 세운 사람|이성계']);
  assert.deepEqual(pairs('apple = 사과\napple = 사과'), ['apple|사과']);
  assert.deepEqual(R.readCards('').cards, []);
});

test('짝이 없는 줄은 알려 주고 빠짐', () => {
  const odd = R.readCards('1) apple 사과\n\n2) banana\n   바나나\n3) cherry : 체리\n그냥 적은 줄\n=\ndog = \n= 고양이\n5) egg　달걀\nfish\t생선\t물고기\n'); // 12/30 방문자의 글
  assert.deepEqual(odd.cards.slice(0, 4), [{ front: 'apple', back: '사과' }, { front: 'banana', back: '바나나' }, { front: 'cherry', back: '체리' }, { front: 'egg', back: '달걀' }]);
  assert.ok(odd.cards.every((c) => c.front !== '=') && ['그냥 적은 줄', '= 고양이'].every((t) => odd.lost.includes(t)), JSON.stringify(odd));
  const { cards, lost } = R.readCards('apple = 사과\nbanana\ncat = 고양이\ndog = 개');
  assert.equal(cards.length, 3);
  assert.deepEqual(lost, ['banana']);
  assert.equal(R.readCards('그냥 적은 긴 문장입니다').cards.length, 0);
});

test('고쳐 쓰기: 글로 바꿨다 되읽어도 같고, 외운 기록은 이어짐', () => {
  for (const { cards } of Object.values(READY)) { const all = cards(); assert.deepEqual(R.readCards(R.writeCards(all)).cards, all); }
  const odd = [{ front: 'a = b', back: 'c = d' }, { front: 'x', back: 'y' }];
  assert.deepEqual(R.readCards(R.writeCards(odd)).cards, odd);
  const before = [{ front: 'a', back: '1', at: { d: 9 } }, { front: 'b', back: '2', at: { d: 8 } }, { front: 'c', back: '3', at: { d: 7 } }];
  assert.deepEqual(R.keepRecords(before, [{ front: 'c', back: '3' }, { front: 'a', back: '하나' }, { front: 'z', back: '2' }, { front: 'new', back: '4' }]).map((c) => c.at?.d), [7, 9, 8, undefined]);
});

test('쓴 답 맞춰 보기', () => {
  for (const [typed, answer] of [['사과', '사과'], ['Apple ', 'apple'], ['알리다', '알리다, 발표하다'], ['발표하다, 알리다', '알리다, 발표하다'], ['칼륨', '칼륨(포타슘)'], ['이 되다', '~이 되다'], ['쇠금', '쇠 금 / 성 김'], ['성 김', '쇠 금 / 성 김'], ['ＡＢ', 'ab'], ['워싱턴 DC', '워싱턴 D.C.'], ['3x2', '2 × 3'], ['2*1', '2 × 1'], ['2 X 1', '2 × 1'], ['2미터 이상', '2m 이상'], ['18퍼센트', '18%'], ['taxi', 'taxi']]) assert.ok(R.isRight(typed, answer), `${typed} = ${answer}`);
  for (const [typed, answer] of [['', '사과'], ['사', '사과'], ['알리다, 먹다', '알리다, 발표하다'], ['?', '사과'], ['되다', '~이 되다'], ['3x3', '2 × 3'], ['6', '2 × 3'], ['미터', 'm']]) assert.ok(!R.isRight(typed, answer), `${typed} ≠ ${answer}`);
});

test('한 글자 차이', () => {
  for (const t of ['activ', 'actives', 'aktive', 'ctive']) assert.ok(R.isNear(t, 'active'), t);
  for (const t of ['acti', 'passive', '', 'dog']) assert.ok(!R.isNear(t, 'active'), t);
  assert.ok(!R.isNear('개', '게'));
});

test('링크에 담았다 꺼냄', async () => {
  const deck = { name: '한자 8급 50자', cards: READY.hanja.cards() };
  const code = await R.toLink(deck);
  assert.match(code, /^[\w-]+$/);
  assert.ok(code.length < 1800, String(code.length));
  assert.deepEqual(await R.fromLink(code), deck);
  await assert.rejects(R.fromLink(code.slice(0, 40)));
});

test('다시 물을 날: 알면 점점 멀어지고, 모르면 내일', () => {
  let card = { front: 'a', back: 'b' };
  let day = 20000;
  const waits = [];
  for (let i = 0; i < 6; i += 1) { card = P.rate(card, 'yes', day); waits.push(card.at.d - day); day = card.at.d; }
  assert.ok(waits.every((w, i) => !i || w > waits[i - 1] || w === 365), waits.join());
  assert.deepEqual(waits.slice(0, 3), [3, 14, 57]);
  assert.equal(P.stateOf(card), 'known');
  const hard = P.rate({ front: 'a', back: 'b' }, 'hard', 20000);
  assert.ok(hard.at.d - 20000 < 3);
  const lost = P.rate(card, 'no', day);
  assert.equal(lost.at.d - day, 1);
  assert.equal(lost.at.m, 1);
  assert.equal(P.stateOf(lost), 'learning');
  assert.equal(P.waitSay(lost, 'no', day), '조금 뒤 다시');
  assert.equal(P.waitSay({}, 'yes', day), '3일 뒤');
  for (const g of ['no', 'hard', 'yes']) { const late = P.rate(P.rate({}, 'yes', 20000), g, 20090); assert.ok(late.at.d > 20090 && Number.isFinite(late.at.s), g); } // 오래 밀린 뒤
  for (const g of ['no', 'hard', 'yes']) assert.ok(P.rate(P.rate({}, 'yes', 20000), g, 20000).at.d > 20000); // 같은 날 두 번
});

test('오늘 몫: 다시 볼 것 먼저, 새 카드는 하루 몫만', () => {
  const cards = Array.from({ length: 50 }, (_, i) => ({ front: `${i}`, back: `${i}!` }));
  const deck = { cards, daily: 20 };
  assert.equal(P.todayList(deck, 100).length, 20);
  cards[7].at = { d: 99, l: 90, s: 9, h: 5, n: 1, m: 0 }; cards[9].at = { d: 95, l: 90, s: 9, h: 5, n: 1, m: 0 }; cards[11].at = { d: 120, l: 90, s: 40, h: 5, n: 3, m: 0 };
  assert.deepEqual(P.todayList(deck, 100).slice(0, 3), [9, 7, 0]);
  deck.begun = { day: 100, count: 15 };
  assert.deepEqual([P.countsOf(deck, 100).today, P.countsOf(deck, 101).today], [7, 22]);
  assert.deepEqual(P.countsOf(deck, 100), { all: 50, new: 47, learning: 2, known: 1, due: 2, fresh: 5, today: 7 });
  assert.deepEqual(P.nextTime({ cards: [cards[11]], daily: 20 }, 100), { days: 20, count: 1 });
  assert.equal(P.streakOf({ 98: 3, 99: 1, 100: 2, 96: 1 }, 100), 3);
  assert.equal(P.streakOf({ 98: 3, 99: 1 }, 100), 2);
  assert.equal(P.streakOf({}, 100), 0);
  assert.equal(P.dayNo(new Date(2026, 11, 31, 2).getTime()), P.dayNo(new Date(2026, 11, 30, 23).getTime())); // 새벽 2시는 아직 어제
  assert.equal(P.dayNo(new Date(2026, 11, 31, 5).getTime()), P.dayNo(new Date(2026, 11, 30, 23).getTime()) + 1);
});

test('보기 넷: 정답이 하나만 있고 겹치지 않음', () => {
  for (const { cards } of Object.values(READY)) {
    const all = cards();
    for (const side of ['front', 'back']) for (let i = 0; i < all.length; i += 3) {
      const four = P.choicesOf(all, i, side);
      assert.equal(new Set(four).size, all[i].front.includes('(') && side === 'back' ? 2 : 4, all[i].front);
      assert.ok(four.includes(all[i][side]));
    }
  }
  const few = [{ front: 'a', back: '1' }, { front: 'b', back: '2' }];
  assert.deepEqual(P.choicesOf(few, 0, 'back').sort(), ['1', '2']);
  const same = [{ front: 'bear', back: '곰' }, { front: 'bear', back: '참다' }, { front: 'dog', back: '개' }];
  assert.ok(!P.choicesOf(same, 0, 'back').includes('참다'));
});

test('종이: 칸이 겹치거나 밖으로 안 나가고, 모든 카드가 한 번씩', () => {
  const long = [{ front: 'a very long phrase that needs more than one line to fit', back: '아주 긴 뜻이라 한 줄에 다 들어가지 않는 경우를 살펴봄. 그래도 다음 줄로 넘어가야 함' }, { front: '가'.repeat(60), back: 'W'.repeat(90) }];
  for (const cards of [READY.english.cards(), READY.hanja.cards().slice(0, 1), [...long, ...READY.spelling.cards()]]) {
    for (const kind of ['test', 'list', 'cut']) for (const ask of ['back', 'front', 'mix']) for (const answers of [true, false]) {
      const pages = sheets(cards, { kind, ask, answers, title: '단어 시험 1회' }, measure);
      const at = `${cards.length} ${kind} ${ask} ${answers}`;
      assert.ok(pages.length >= 1 && pages.every((ops) => ops.length), at);
      for (const ops of pages) for (const o of ops) assert.ok(o.x >= 0 && o.y >= 0 && o.x + (o.width ?? o.w) <= 596 && o.y + (o.h ?? 0) <= 843, `${at} ${JSON.stringify(o)}`);
      const text = pages.flat().filter((o) => o.op === 'text').map((o) => o.text).join('');
      if (kind !== 'test' || answers) for (const c of cards) assert.ok(text.replace(/\s/g, '').includes(c.front.replace(/\s/g, '')), `${at} ${c.front}`);
      if (kind === 'test' && !answers && ask === 'back' && cards.length === 285) assert.ok(!text.includes('받아들이다'));
    }
  }
  assert.deepEqual(wrap('', 100, 10, measure), ['']);
});

test('들어 있는 카드에 빠진 것·겹친 것이 없음', () => {
  for (const [key, { name, cards }] of Object.entries(READY)) {
    const all = cards();
    assert.ok(name && all.length >= 30, key);
    assert.equal(new Set(all.map((c) => c.front)).size, all.length, key);
    for (const c of all) assert.ok(c.front.trim() && c.back.trim() && !/undefined|=/.test(c.front + c.back), `${key} ${c.front}`);
  }
  assert.equal(READY.hanja.cards().length, 50);
  assert.equal(READY.times.cards().find((c) => c.front === '7 × 8').back, '56');
  for (const { front, back } of READY.spelling.cards()) assert.ok(front.replace(/\s/g, '').includes(back.replace(/\s/g, '')), front); // 답이 보기 안에 있음
});
