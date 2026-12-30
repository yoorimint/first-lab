// 영어 쉐도잉: 셈만 하는 부분과 준비된 대화
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const tools = fileURLToPath(new URL('../wordpress/themes/first-lab/tools/', import.meta.url));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'));
fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}');
for (const part of ['shadow/js', 'recall/js', 'recall/vendor', 'subs/js']) fs.cpSync(path.join(tools, part), path.join(folder, part), { recursive: true });
const load = (name) => import(pathToFileURL(path.join(folder, `shadow/js/${name}.js`)));
const [M, { LESSONS, LEVELS, PLACES }, P, W, C, { fromTyped, titleOf }] = await Promise.all(['match', 'lessons', 'plan', 'wave', 'captions', 'typed'].map(load));
const { heardAs } = M;

test('적는 법만 다른 말은 같은 말로 침', () => {
  for (const [text, said] of [
    ["It's twelve hundred a month.", 'it is 1200 a month'], ["That'll be four dollars.", 'That will be $4.'], ["Four o'clock works better for me.", "4 o'clock works better for me"],
    ['How does five thirty sound?', 'how does 5:30 sound'], ["What's the Wi-Fi password?", 'what is the wifi password'], ['Sales went up by twenty percent.', 'sales went up by 20%'],
    ["I’m going to the bank.", "I'm gonna the bank"], ['An eighty-year-old woman is here.', 'an 80 year old woman is hear'], ['See you at ten.', 'sea you at 10'], ['It costs 3,500 won.', 'it costs three thousand five hundred one'],
  ]) assert.equal(heardAs(text, said).score, 1, `${text} / ${said}`);
});
test('낱말마다 시작하는 때: 못 알아들은 낱말은 사이를 나눔', () => {
  const at = (text, from) => ({ text, from });
  assert.deepEqual(M.wordStarts('Can I see it?', [at('Can', 0.05), at('I', 0.3), at('see', 0.5), at('it?', 0.9)], 1.2), [0, 0.3, 0.5, 0.9]);
  assert.deepEqual(M.wordStarts('It is four dollars.', [at('It', 0), at('is$4', 0.4), at('dollars.', 1)], 2), [0, 0.4, 0.63, 1]);
  const none = M.wordStarts('We never met before', [], 2);
  assert.ok(none.length === 4 && none.every((v, i) => !i || v > none[i - 1]) && none[3] < 2, String(none));
});
test('높낮이가 밋밋한지: 오르내림이 거의 없을 때만', () => {
  const rate = 16000;
  const voice = (half) => { let turn = 0; return { rate, wave: Float32Array.from({ length: rate * 2 }, (_, i) => { turn += (2 * Math.PI * 180 * 2 ** ((half * Math.sin((2 * Math.PI * i) / rate)) / 12)) / rate; return 0.3 * (Math.sin(turn) + 0.5 * Math.sin(2 * turn)); }) }; };
  assert.equal(W.liveliness(voice(4), voice(1)), 'flat');
  assert.equal(W.liveliness(voice(4), voice(4)), 'alive');
  assert.equal(W.liveliness(voice(1), voice(1)), null); // 원래도 평평하면 말하지 않음
  assert.equal(W.liveliness(voice(4), voice(2.4)), null); // 애매하면 말하지 않음
});
test('틀린 낱말 아래에는 적은 그대로', () => {
  const { words } = heardAs("No, we haven't. I'm Jenny.", 'No I dont think so. Im jeny');
  assert.ok(words.some((w) => w.heard === 'dont') && words.at(-1).heard === 'jeny' && !words.some((w) => /do not/.test(w.heard)), JSON.stringify(words));
});
test('이어서 할 줄은 마지막에 한 문장 다음, 뺀 줄 뒤는 당겨짐', () => {
  const kept = P.fresh();
  for (const n of [2, 3]) P.practiced(kept, 'x', n);
  assert.equal(P.nextLine(kept, 'x', 5), 4);
  P.practiced(kept, 'x', 4);
  assert.equal(P.nextLine(kept, 'x', 5), 0);
  P.markHard(kept, 'x:3'); P.markHard(kept, 'x:2'); P.markHard(kept, 'y:3');
  kept.own = [{ id: 'x', count: 5 }];
  P.dropLine(kept, 'x', 2);
  assert.deepEqual([kept.seen.x, Object.keys(kept.cards).sort(), kept.own[0].count], [[2, 3], ['x:2', 'y:3'], 4]);
});
test('적어 넣은 글을 문장으로, 우리말은 앞 문장의 뜻으로', () => {
  const { lines, more } = fromTyped('1. I work at a bank.\n은행에서 일합니다.\nMr. Kim is my boss. He is kind! | 친절해요\n**Thank you.**');
  assert.deepEqual(lines, [{ en: 'I work at a bank.', ko: '은행에서 일합니다.' }, { en: 'Mr. Kim is my boss.', ko: '' }, { en: 'He is kind!', ko: '친절해요' }, { en: 'Thank you.', ko: '' }]);
  assert.equal(more, 0);
  assert.equal(fromTyped('One. '.repeat(70)).more, 10);
  assert.deepEqual(fromTyped('우리말만 있어요.').lines, []);
  const long = fromTyped('I led a team of six people for three years, and during that time we cut the cost of every project by about twenty percent while keeping all of our customers happy.').lines;
  assert.ok(long.length === 2 && long.map((l) => l.en).join(' ').includes('years, and during'), JSON.stringify(long));
  assert.equal(titleOf({ en: 'I led a team of six people.' }), 'I led a team of…');
});
test('시각을 붙여 받아써도 같은 말', () => { assert.equal(heardAs('How does five thirty sound?', 'How does 530 sound?').score, 1); assert.equal(heardAs('It is 530 won.', 'It is 530 won.').score, 1); assert.equal(heardAs('Five hundred thirty.', '530').score, 1); });
test('다르게 들린 낱말을 짚음', () => {
  const { score, words, extra } = heardAs('Keep the change. Thank you.', 'keep the chain thank you so');
  assert.deepEqual(words.filter((w) => !w.ok).map((w) => [w.text, w.heard]), [['change.', 'chain']]);
  assert.deepEqual(extra, ['so']);
  assert.ok(score > 0.6 && score < 0.8);
  assert.equal(heardAs("I can't go.", 'I can go').words[1].ok, false); // 뜻이 반대가 되는 것
  assert.equal(heardAs('Where are you from?', '안녕하세요').score, 0);
  assert.equal(heardAs('Where are you from?', '').words.every((w) => !w.ok && w.heard === ''), true);
});

test('준비된 대화: 빈 줄이 없고 자리마다 여덟 가지까지, 둘이 말하면 누구 말인지 있음', () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  for (const place of PLACES) { const n = LESSONS.filter((l) => l.place === place).length; assert.ok(n >= 3 && n <= 8, `${place}: ${n}`); }
  assert.ok(LESSONS.every((l) => PLACES.includes(l.place) && LEVELS[l.level]));
  for (const { id, lines } of LESSONS) {
    assert.equal(lines.length, 10, id);
    assert.ok(new Set(lines.map((l) => l.who)).size === 1 || (lines.every((l) => l.by) && new Set(lines.map((l) => l.by)).size === 2), id);
    for (const { who, en, ko, read } of lines) {
      assert.match(who, /^[AB]$/, id);
      assert.match(en, /^[A-Z][\x20-\x7e]*[.?!]$/, en);
      assert.match(ko, /[가-힣].*[.?!]$/, ko);
      assert.equal(heardAs(en, en).score, 1, en);
      assert.match(read, /^[가-힣 ,.?]+$/, en);
      const beats = (en.match(/[aeiouy]+/gi) ?? []).length; // 소리마디 수가 크게 다르면 다른 문장의 것
      assert.ok(read.replace(/[^가-힣]/g, '').length > beats * 0.75, `${en} / ${read}`);
      assert.equal(read.split(',').length, en.split(',').length, `${en} / ${read}`);
    }
  }
});
test('소개 글의 문장 수가 진짜와 같음', () => {
  const page = JSON.parse(fs.readFileSync(path.join(tools, 'shadow/pages.json'), 'utf8'))['english-shadowing'];
  assert.match(page.description, new RegExp(`대화 ${LESSONS.length * 10}문장`));
  assert.ok(page.features.some((f) => f.includes(`대화 ${LESSONS.length}가지`)));
});
test('소리가 지금 글로 만든 것임 (글을 고쳤으면 automation/make_shadow_sounds.cjs)', () => {
  const maker = fs.readFileSync(new URL('../automation/make_shadow_sounds.cjs', import.meta.url), 'utf8');
  const speeds = JSON.parse(maker.match(/const SPEEDS = (\[[^\]]+\])/)[1]);
  const times = JSON.parse(fs.readFileSync(path.join(tools, 'shadow/sounds/times.json'), 'utf8'));
  const starts = JSON.parse(fs.readFileSync(path.join(tools, 'shadow/sounds/words.json'), 'utf8')); // 낱말마다 시작하는 때
  assert.deepEqual(Object.keys(times).sort(), LESSONS.map((l) => l.id).sort());
  for (const { id, level, lines } of LESSONS) {
    assert.equal(times[id].of, createHash('sha1').update(speeds[level] + lines.map((l) => `${l.who}|${l.en}`).join('\n')).digest('hex').slice(0, 12), id);
    assert.equal(times[id].at.length, lines.length, id);
    assert.equal(starts[id].of, times[id].of, id);
    lines.forEach(({ en }, i) => { const at = starts[id].at[i]; assert.ok(at.length === en.split(' ').length && at.every((v, k) => !k || v > at[k - 1]) && at.at(-1) < times[id].at[i][1] - times[id].at[i][0], `${en} ${at}`); });
    times[id].at.forEach(([from, to], i, all) => {
      assert.ok(to > from && (!i || from > all[i - 1][1]), id);
      const words = lines[i].en.split(' ').length;
      assert.ok((to - from) / words < 0.95 && (to - from) / words > 0.12, `${lines[i].en} ${to - from}초`); // 너무 늘어지거나 빠르지 않음
    });
    assert.ok(fs.statSync(path.join(tools, `shadow/sounds/${id}.mp3`)).size > 50000, id);
  }
});

test('어려운 문장은 내일 다시, 잘하면 점점 뜸하게', () => {
  const kept = P.fresh();
  P.practiced(kept, 'cafe', 3, 100);
  P.practiced(kept, 'cafe', 3, 100);
  assert.equal(P.seenCount(kept, 'cafe'), 1);
  assert.equal(P.todayCount(kept, 100), 2);
  P.markHard(kept, 'cafe:3', 100);
  assert.deepEqual(P.dueKeys(kept, 100), []);
  assert.deepEqual(P.dueKeys(kept, 101), ['cafe:3']);
  assert.deepEqual(P.nextReview(kept, 100), { days: 1, count: 1 });
  let [day, last] = [101, 0];
  for (let i = 0; i < 4; i += 1) { P.reviewed(kept, 'cafe:3', true, day); const wait = kept.cards['cafe:3'].at.d - day; assert.ok(wait > last, `${wait} > ${last}`); last = wait; day += wait; }
  P.reviewed(kept, 'cafe:3', false, day);
  assert.equal(kept.cards['cafe:3'].at.d, day + 1);
  P.unmark(kept, 'cafe:3');
  assert.equal(P.nextReview(kept, day), null);
  assert.deepEqual(P.partsOf('own17:12'), { id: 'own17', at: 12 });
});
test('다음에 할 대화와 줄', () => {
  const kept = P.fresh();
  assert.equal(P.nextLesson(kept, LESSONS), LESSONS[0]);
  P.practiced(kept, LESSONS[4].id, 0);
  P.practiced(kept, LESSONS[4].id, 1);
  assert.equal(P.nextLesson(kept, LESSONS), LESSONS[4]); // 하다 만 것 먼저
  assert.equal(P.nextLine(kept, LESSONS[4].id, 10), 2);
  for (const l of LESSONS) kept.seen[l.id] = l.lines.map((_, i) => i);
  assert.equal(P.nextLesson(kept, LESSONS), LESSONS[0]);
  assert.equal(P.nextLine(kept, LESSONS[0].id, 10), 0);
});
test('망가진 기록은 버리고 나머지는 살림', () => {
  assert.deepEqual(P.read(null), P.fresh());
  assert.deepEqual(P.read('x'), P.fresh());
  const { cards, set } = P.read({ cards: { a: { at: { d: 'x' } }, b: { at: { d: 1, s: 1, h: 1, l: 1, n: 1 } } }, set: { way: 'write' } });
  assert.deepEqual(Object.keys(cards), ['b']);
  assert.deepEqual(set, { way: 'write', en: true, ko: true, read: false });
});

const RATE = 16000;
const tone = (hz, seconds, size = 0.3) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => size * (Math.sin((2 * Math.PI * hz * i) / RATE) + 0.5 * Math.sin((4 * Math.PI * hz * i) / RATE)));
const join = (...parts) => Float32Array.from(parts.flatMap((p) => [...p]));
test('말 앞뒤의 조용한 곳만 자름', () => {
  const hiss = Float32Array.from({ length: RATE }, (_, i) => (((i * 7919) % 101) / 101 - 0.5) * 0.006);
  const cut = W.trim(join(hiss, tone(150, 1), hiss), RATE);
  assert.ok(Math.abs(cut.length / RATE - 1.24) < 0.06, String(cut.length / RATE));
  assert.equal(W.trim(hiss, RATE).length, 0);
  assert.equal(W.trim(new Float32Array(0), RATE).length, 0);
});
test('목소리 높이: 한 옥타브 틀리지 않고, 사람이 달라도 오르내림이 같음', () => {
  for (const hz of [90, 140, 220, 330]) { const got = W.pitches(tone(hz, 0.6), RATE).filter(Boolean); assert.ok(got.length > 15, `${hz}: ${got.length}`); got.forEach((v) => assert.ok(Math.abs(v - hz) < hz * 0.04, `${hz} → ${v}`)); }
  const rise = (hz) => { const line = W.melody(W.pitches(join(tone(hz, 0.4), tone(hz * 1.2, 0.4)), RATE)).filter((v) => v !== null); return line.at(-1) - line[0]; };
  assert.ok(Math.abs(rise(110) - rise(220)) < 0.5);
  assert.ok(Math.abs(rise(110) - 3.16) < 0.4);
  assert.ok(W.melody([0, 0, 100]).every((v) => v === null));
});
test('크기 맞추기는 깨지지 않게', () => {
  assert.ok(Math.max(...W.even(tone(200, 0.3, 0.01))) > 0.08);
  assert.ok(Math.max(...W.even(join(tone(200, 0.3, 0.01), [0.9]))) <= 0.951);
  assert.equal(W.bars(tone(200, 0.3), 20).length, 20);
  assert.ok(W.bars(new Float32Array(100), 10).every((v) => v === 0));
});

const srt = (...cues) => cues.map(([from, to, text], i) => `${i + 1}\n00:00:${String(from).padStart(2, '0')},000 --> 00:00:${String(to).padStart(2, '0')},000\n${text}\n`).join('\n');
test('자막 여러 개에 나뉜 문장을 잇고 우리말을 짝지음', () => {
  const en = srt([1, 3, 'Look Celia,'], [3, 5, '...we have to go.'], [8, 9, '- Mr.'], [9, 11, 'Smith is here!'], [20, 22, '[door closes]'], [23, 25, 'JOHN: ♪ La la ♪ Hi.']);
  const ko = srt([1, 5, '실리아, 가야 해.'], [8, 11, '스미스 씨가 왔어!']);
  for (const texts of [[en, ko], [ko, en]]) {
    assert.deepEqual(C.linesFrom(texts), [
      { from: 1, to: 5, en: 'Look Celia, we have to go.', ko: '실리아, 가야 해.' },
      { from: 8, to: 11, en: 'Mr. Smith is here!', ko: '스미스 씨가 왔어!' },
      { from: 23, to: 25, en: 'La la Hi.', ko: '' },
    ]);
  }
});
test('한 파일에 두 말이 같이 있는 자막', () => {
  assert.deepEqual(C.linesFrom([srt([1, 3, 'Where are you?\n너 어디야?'])]), [{ from: 1, to: 3, en: 'Where are you?', ko: '너 어디야?' }]);
  const smi = '<SAMI><STYLE><!-- .KRCC {Name:Korean;} .ENCC {Name:English;} --></STYLE><BODY><SYNC Start=1000><P Class=ENCC>Hello there.<P Class=KRCC>안녕.<SYNC Start=3000><P Class=ENCC>&nbsp;<P Class=KRCC>&nbsp;</BODY></SAMI>';
  assert.deepEqual(C.linesFrom([smi]), [{ from: 1, to: 3, en: 'Hello there.', ko: '안녕.' }]);
});
test('영어가 없는 자막은 까닭을 알림', () => {
  assert.throws(() => C.linesFrom([srt([1, 3, '너 어디야?'])]), /영어 자막이 아니에요/);
  assert.throws(() => C.linesFrom(['아무 글']), /자막 시각을 찾지 못했어요/);
});
test('글이 영어인지', () => {
  assert.equal(C.looksEnglish('Hello, 3 people!'), true);
  assert.equal(C.looksEnglish('안녕 hello'), false);
  assert.equal(C.looksEnglish('123'), false);
});
