// 타자 연습의 계산 부분 검사: node --test tests/test_typing_tool.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const at = (name) => import(`../wordpress/themes/first-lab/tools/typing/js/${name}.js`);
const [hangul, score, lesson, texts] = await Promise.all(['hangul', 'score', 'lesson', 'texts'].map(at));
const { align, findKey, KEYS, nextKey, strokes, strokesOf, syllable } = hangul;
const judge = (a, b) => align(a, b).states;
const states = (a, b) => judge(a, b).map((s) => s.state).join(' ');
/** 늘 같은 차례로 섞이는 난수 */
const fixed = () => { let n = 1; return () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; };

test('글자를 누르는 글쇠로 풂', () => {
  for (const [char, want] of [['가', 'ㄱㅏ'], ['값', 'ㄱㅏㅂㅅ'], ['꿔', 'ㄲㅜㅓ'], ['의', 'ㅇㅡㅣ'], ['a', 'a'], [' ', ' '], ['ㅘ', 'ㅗㅏ'], ['😀', '😀']]) assert.equal(strokes(char).join(''), want);
  for (let code = 0xac00; code <= 0xd7a3; code += 1) { const char = String.fromCharCode(code); assert.ok(strokes(char).every((k) => findKey(k)), char); } // 모든 글자가 자판으로 쳐짐
  assert.equal(syllable('ㄱ', 'ㅏ', 'ㅂㅅ'), '값');
});

test('치는 도중의 글자는 틀린 것이 아님', () => {
  assert.equal(states('가나', ''), 'wait wait');
  assert.equal(states('가나', 'ㄱ'), 'half wait');
  assert.equal(states('가나', '간'), 'half wait'); // 받침으로 붙었다가 다음 글자로 넘어감
  assert.equal(states('가나', '가나'), 'ok ok');
  assert.equal(states('가나', '갇'), 'bad wait');
  assert.equal(states('가나다', '가ㄴ'), 'ok half wait');
  assert.equal(states('나가', '낙'), 'half wait');
  assert.equal(states('가 나', '간'), 'bad wait wait'); // 띄어쓰기를 빠뜨림
  assert.equal(states('값을', '갑'), 'half wait');
});

test('모든 연습 글을 두벌식으로 차례대로 쳐도 한 번도 틀렸다고 나오지 않음', () => {
  const lines = [...texts.PROVERBS, ...texts.SHORT, ...texts.ENGLISH, ...texts.LONG.flatMap((t) => lesson.myLines(t.text)), ...texts.STEPS.map((s) => s.words.join(' ')), texts.WORDS.join(' ')];
  const LAST = [...'ㄱㄲㄴㄷㄹㅁㅂㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
  for (const line of lines) {
    const chars = [...line];
    chars.forEach((char, i) => {
      const before = chars.slice(0, i).join('');
      const [first, ...rest] = strokes(char);
      const steps = /[가-힣]/.test(char) ? [first, ...Array.from({ length: 28 }, (_, k) => String.fromCharCode(char.codePointAt(0) - ((char.codePointAt(0) - 0xac00) % 28) + k)).filter((c) => strokes(c).every((k, n) => [first, ...rest][n] === k))] : [char];
      // 앞 글자에 받침으로 잠깐 붙는 모습
      const prior = chars[i - 1];
      if (/[가-힣]/.test(char) && /[가-힣]/.test(prior ?? '') && (prior.codePointAt(0) - 0xac00) % 28 === 0 && LAST.includes(first)) assert.ok(!judge(line, chars.slice(0, i - 1).join('') + Array.from({ length: 28 }, (_, k) => String.fromCharCode(prior.codePointAt(0) + k)).find((c) => strokes(c).join('') === strokes(prior).join('') + first)).some((s) => s.state === 'bad'), `${line} ${i}`);
      for (const step of steps) assert.ok(!judge(line, before + step).some((s) => s.state === 'bad'), `${before}${step}`);
    });
    assert.equal(nextKey(line, line), 'enter');
    assert.ok(strokesOf(line).every((k) => findKey(k)), `자판에 없는 글쇠: ${line}`);
  }
});

test('다음에 누를 글쇠', () => {
  for (const [target, typed, want] of [['가나', '', 'ㄱ'], ['가나', '가', 'ㄴ'], ['가나', '간', 'ㅏ'], ['꿈', '꾸', 'ㅁ'], ['가', '나', 'back'], ['안녕', '안녕', 'enter'], ['가', '가나', 'back'], ['a b', 'a', ' ']]) assert.equal(nextKey(target, typed), want, `${target} ← ${typed}`);
});

test('한 글자를 빼먹거나 더 쳐도 그 한 곳만 틀림', () => {
  for (const [target, typed, wrong, missed] of [['우물을 파도 한 우물을 파라.', '우물을파도 한 우물을 파라.', 1, [' ']], ['우물을 파도 한 우물을 파라.', '우물을 파도 한 우물을 파라', 1, []], ['가나다라', '가나나다라', 1, []], ['가나다라', '나다라', 1, ['ㄱ']], ['abc def', 'abcdef', 1, [' ']], ['가나다라', '가나다라마', 1, []]]) {
    const got = score.lineScore(target, typed);
    assert.deepEqual([got.wrong, got.missed], [wrong, missed], `${target} ← ${typed}`);
  }
  const redAt = (a, b) => align(a, b, true).states.flatMap((x, i) => (x.state === 'bad' ? [i] : []));
  assert.deepEqual(redAt('여든까지 간다.', '여든까지지 간다.'), [3]); // 두 번 친 '지'만 (12/30 방문자: '까'가 빨개짐)
  assert.equal(align('우물을 파도', '우물을파').states.filter((s) => s.state === 'bad').length, 1);
  assert.equal(score.lineScore('가나다', '전혀 다른 말을 아주 길게 침').right, 0);
  assert.equal(score.lineScore('가나다', '').wrong, 3);
});

test('문장마다 새 줄, 긴 문장은 고르게 나눔', () => {
  assert.deepEqual(lesson.wrap('짧은 문장이다. 또 하나! 1.5배 크다.', 34), ['짧은 문장이다.', '또 하나!', '1.5배 크다.']);
  for (const { text } of texts.LONG) for (const most of [26, 34]) for (const l of lesson.myLines(text, most)) assert.ok([...l].length <= most, l);
  const parts = lesson.wrap('모든 국민은 인간으로서의 존엄과 가치를 가지며, 행복을 추구할 권리를 가진다.', 34);
  assert.deepEqual(parts, ['모든 국민은 인간으로서의 존엄과 가치를 가지며,', '행복을 추구할 권리를 가진다.']);
});

test('연습마다 가장 빠른 것과 가운데 값', () => {
  assert.deepEqual(score.bests([{ mode: 'short', speed: 200 }, { mode: 'minute', speed: 150 }, { mode: 'short', speed: 180 }]), [['short', 200], ['minute', 150]]);
  assert.equal(score.middle([218, 300, 217]), 218);
});

test('자판 그림: 글쇠마다 손가락이 있고 시프트를 알려 줌', () => {
  for (const row of KEYS) for (const key of row) assert.ok(key.en && key.ko && key.shift && key.finger >= 0 && key.finger <= 7, JSON.stringify(key));
  assert.deepEqual([findKey('ㄲ').shift, findKey('ㄱ').shift, findKey('A').shift, findKey('?').shift, findKey('.').shift], [true, false, true, true, false]);
  assert.deepEqual(['ㅁ', 'ㄴ', 'ㅇ', 'ㄹ', 'ㅓ', 'ㅏ', 'ㅣ', ';'].map((k) => findKey(k).key.finger), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('타수와 정확도', () => {
  assert.equal(score.speedOf(300, 60000), 300);
  assert.equal(score.speedOf(10, 100), 0); // 막 시작했을 때 엄청난 숫자가 안 나오게
  const line = (...args) => { const { wrongAt, ...rest } = score.lineScore(...args); return { ...rest, at: [...wrongAt] }; };
  assert.deepEqual(line('값 가', '값 나'), { keys: 5, right: 2, wrong: 1, missed: ['ㄱ'], at: [2] });
  assert.deepEqual(line('가나', '가나', new Set([0])), { keys: 4, right: 1, wrong: 1, missed: [], at: [0] }); // 고쳐도 틀린 적은 남음
  assert.deepEqual(score.lineScore('가나다', '가').wrong, 2);
  assert.equal(score.exact(0, 0), 0);
  assert.equal(align('각', '갇').states[0].key, 'ㄱ');
});

test('기록: 날마다 가장 빠른 것과 이어서 한 날', () => {
  const now = new Date(2026, 11, 30, 12).getTime();
  const day = 864e5;
  const records = [{ at: now, speed: 200 }, { at: now - 1000, speed: 250 }, { at: now - day, speed: 180 }, { at: now - 3 * day, speed: 300 }, { at: now - 40 * day, speed: 999 }];
  assert.deepEqual(score.daily(records, 14, now).map((d) => d.speed), [300, 180, 250]);
  assert.equal(score.streak(records, now), 2);
  assert.equal(score.streak(records.slice(2), now), 1); // 오늘 아직 안 했어도 어제까지 이어짐
  assert.equal(score.streak([], now), 0);
});

test('자주 틀리는 글쇠와 그 글쇠로 만든 연습', () => {
  let tally = {};
  for (let i = 0; i < 20; i += 1) tally = score.addTally(tally, '빵 꽃', i < 5 ? ['ㅃ'] : []);
  assert.deepEqual(score.weakKeys(tally), ['ㅃ']);
  const { lines } = lesson.make('weak', {}, { weak: ['ㅃ', 'ㅖ'] }, fixed());
  assert.ok(lines.length && lines.join(' ').split(' ').every((w) => strokesOf(w).some((k) => 'ㅃㅖㅂ'.includes(k))), lines.join('/'));
  for (const key of KEYS.flat().flatMap((k) => [k.ko, k.en, k.shift])) assert.ok(lesson.make('weak', {}, { weak: [key] }, fixed()).lines.length, key);
});

test('어느 연습이든 칠 줄이 있고 한 줄이 너무 길지 않음', () => {
  for (const mode of Object.keys(lesson.MODES)) for (let no = 0; no < 7; no += 1) {
    if (mode === 'step' && no >= texts.STEPS.length) continue;
    const { lines } = lesson.make(mode, { no }, { weak: ['ㄲ'], mine: '내 글입니다' }, fixed());
    assert.ok(lines.length && lines.every((l) => l.trim() === l && l && [...l].length <= 90), `${mode} ${no}`);
  }
});

test('내 글: 못 치는 부호를 바꾸고 긴 글을 나눔', () => {
  assert.deepEqual(lesson.myLines('\u201c안녕\u201d\u2014 하세요\u2026\r\n\n  둘째\t줄  '), ['"안녕"- 하세요...', '둘째 줄']);
  const long = '가나다라 '.repeat(100).trim();
  assert.equal(lesson.myLines(long).join(' '), long);
  assert.equal(lesson.myLines('가'.repeat(200)).join(''), '가'.repeat(200));
  assert.deepEqual(lesson.myLines(' \n '), []);
  assert.equal(lesson.make('mine', {}, { mine: 'hello' }).english, true);
});

test('자리 익히기: 배운 글쇠만 나옴', () => {
  const known = new Set();
  const NEW = ['ㅁㄴㅇㄹㅓㅏㅣ', 'ㅎㅗ', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅋㅌㅊㅍㅠㅜㅡ', 'ㄲㄸㅃㅆㅉㅒㅖ', ''];
  texts.STEPS.forEach((step, i) => { for (const k of NEW[i]) known.add(k); for (const w of step.words) assert.ok(strokesOf(w).every((k) => known.has(k)), `${step.name}: ${w}`); });
});
