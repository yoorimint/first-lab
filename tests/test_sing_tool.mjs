// 노래 악보 도구: 목소리에서 음 찾기, 가사 얹기
import assert from 'node:assert/strict';
import test from 'node:test';

const tools = '../wordpress/themes/first-lab/tools';
const { KEYS, LOWEST, RATE, STEP } = await import(`${tools}/music/js/listen.js`);
const { drift, toTune } = await import(`${tools}/sing/js/tune.js`);
const { linesOf, place, shifted, toSyllables, toTimes, withTimes } = await import(`${tools}/sing/js/words.js`);
const { toAbc } = await import(`${tools}/music/js/abc.js`);
const { toMusicXml } = await import(`${tools}/music/js/files.js`);
const { arrange, toScore } = await import(`${tools}/music/js/score.js`);

const cells = (sec) => Math.round((sec * RATE) / STEP);
/** 부른 음 [[높이, 길이(초), 음이 시작된 티]] → 모델의 결과를 흉내. 높이 0 은 쉼, 소수는 건반 사이 */
function heard(sung) {
  const frames = cells(sung.reduce((a, [, sec]) => a + sec, 0)) + 2;
  const [contour, onset] = [new Float32Array(frames * KEYS * 3).fill(0.01), new Float32Array(frames * KEYS).fill(0.01)];
  let at = 0;
  for (const [pitch, sec, hit = 0.9] of sung) {
    const [from, to] = [cells(at), cells(at + sec)];
    at += sec;
    if (!pitch) continue;
    const middle = (pitch - LOWEST) * 3 + 1;
    for (let t = from; t < to; t += 1) for (let b = Math.floor(middle) - 3; b <= middle + 4; b += 1) contour[t * KEYS * 3 + b] = Math.max(0.01, 0.95 * Math.exp(-((b - middle) ** 2) / 2));
    for (let t = from; t < from + 3; t += 1) onset[t * KEYS + Math.round(pitch) - LOWEST] = hit;
  }
  return { contour, onset, frames };
}
const pitches = (sung) => toTune(heard(sung)).map((n) => n.pitch);

test('부른 음을 차례로, 같은 음을 두 번 부르면 둘로', () => {
  assert.deepEqual(pitches([[60, 0.4], [62, 0.4], [64, 0.8]]), [60, 62, 64]);
  assert.deepEqual(pitches([[60, 0.4], [60, 0.4], [0, 0.5], [60, 0.4]]), [60, 60, 60]);
  assert.deepEqual(pitches([[60, 0.4], [60, 0.4, 0.01]]), [60], '새로 부른 티가 없으면 하나');
});

test('짧게 밀어 올린 소리는 다음 음에 합치고, 내려가는 짧은 음은 남김', () => {
  const [first] = toTune(heard([[62, 0.15], [64, 0.6], [60, 0.5]]));
  assert.equal(first.pitch, 64);
  assert.ok(first.start < 0.05, '밀어 올리기 시작한 때부터');
  assert.deepEqual(pitches([[64, 0.15], [62, 0.6]]), [64, 62]);
});

test('건반 사이 높이로 불러도 가장 가까운 음으로 고르게', () => {
  for (const off of [-0.4, -0.2, 0.2, 0.4]) {
    const sung = [60, 62, 64, 65, 67].map((p) => [p + off, 0.4]);
    assert.ok(Math.abs(drift(heard(sung)) / 3 - off) < 0.12, `${off}`);
    assert.deepEqual(pitches(sung), [60, 62, 64, 65, 67], `${off}`);
  }
});

test('아무 소리도 없으면 음이 없음', () => { assert.deepEqual(pitches([[0, 2]]), []); });

test('가사를 글자로 나눔: 한글은 한 글자, 영어는 낱말', () => {
  assert.deepEqual(toSyllables('나는 love야!\n\n3번').map((s) => s.text), ['나', '는', 'love', '야', '3', '번']);
  assert.deepEqual(toSyllables('가나\n다').map((s) => s.ends), [false, true, true]);
  assert.deepEqual(toSyllables('😀 ♪ ...'), []);
});

const notes = [0, 0.5, 1, 1.5, 2.5, 3].map((start) => ({ start, end: start + 0.45 }));
test('글자를 음에 하나씩. 한 글자도 잃지 않음', () => {
  assert.deepEqual(place(toSyllables('아리랑고개로'), notes), [...'아리랑고개로']);
  assert.equal(place(toSyllables('아리랑고개로넘어간다'), notes).join(''), '아리랑고개로넘어간다', '글자가 많으면 붙여서');
  assert.equal(place(toSyllables('가'), notes).filter(Boolean).length, 1);
  assert.deepEqual(place([], notes), notes.map(() => ''));
});

test('들은 때를 알면 끌어 부른 곳을 비움', () => {
  const at = (text, sec) => ({ text, at: sec + 0.15, ends: false });
  assert.deepEqual(place([at('아', 0), at('리', 1), at('랑', 1.5), at('요', 3)], notes), ['아', '', '리', '랑', '', '요']);
});

test('사람이 적은 가사가 들은 때를 물려받음. 틀리게 들은 글자도', () => {
  const times = toTimes([{ text: '아미랑', from: 0, to: 1 }, { text: '고게로', from: 2, to: 3 }]);
  const list = withTimes(toSyllables('아리랑 고개로'), times);
  assert.deepEqual(list.map((s) => s.at), [0, 0.5, 1, 2, 2.5, 3]);
  const more = withTimes(toSyllables('아리리랑'), toTimes([{ text: '아랑', from: 0, to: 3 }]));
  assert.ok(more[1].at > 0 && more[2].at > more[1].at && more[2].at < 3, '못 들은 글자는 사이를 고르게');
});

test('1절만 적은 가사는 1절에. 뒤쪽 글자가 2절로 끌려가지 않음 (12/31 방문자)', () => {
  const times = toTimes([{ text: '숲속을걸어요', from: 0, to: 2 }, { text: '꽃향기', from: 3, to: 4 }, { text: '숲속을걸어요', from: 10, to: 12 }, { text: '산노루', from: 13, to: 14 }]);
  const list = withTimes(toSyllables('숲속을 걸어요 꽃향기'), times);
  assert.ok(list.every((s) => s.at <= 4), list.map((s) => s.at).join());
  const both = [0, 0.4, 0.8, 1.2, 1.6, 2, 3, 3.5, 4, 10, 10.4, 10.8, 11.2, 11.6, 12, 13, 13.5, 14].map((start) => ({ start, end: start + 0.35 }));
  assert.equal(place(list, both).slice(0, 9).join('|'), '숲|속|을|걸|어|요|꽃|향|기');
});

test('가사 밀기·당기기는 붙은 글자만, 글자는 잃지 않음', () => {
  const two = [0, 0.5, 1, 1.5, 3, 3.5].map((start) => ({ start, end: start + 0.4 }));
  const move = (words, from, by) => shifted([...words].map((w) => w.trim()), two, from, by).map((w) => w || '-').join(' ');
  assert.equal(move('가나 라마바', 0, 1), '- 가 나 라 마 바', '빈 음에서 멈춤');
  assert.equal(move('가나다라마바', 1, 1), '가 나 다 라 마 바', '빈 음이 없으면 그대로');
  assert.equal(move('가 나다마바', 1, -1), '가 나 다 - 마 바');
  assert.equal(move('가 나 마바', 1, -1), '가 나 - - 마 바', '이어진 글자만');
  assert.equal(move('가나다라마바', 0, -1), '가 나 다 라 마 바');
  const crowd = (words, from) => shifted(words, two, from, 1).map((w) => w || '-').join(' ');
  assert.equal(crowd(['가나', '다', '', '라', '마', '바'], 0), '가 나 다 라 마 바', '몰린 글자는 첫 글자를 남김');
  assert.equal(crowd(['가나', '다', '라', '아', '마', '바'], 0), '가 나다 라 아 마 바', '자리가 없으면 옆 음에만');
  for (let from = 0; from < 6; from += 1) for (const by of [1, -1]) assert.equal(move('가나다라마바', from, by).replace(/[ -]/g, ''), '가나다라마바');
});

test('받아 적은 글: 띄어쓰기와 줄 바꿈', () => {
  const list = linesOf(toTimes([{ text: '숲속을', from: 0, to: 0.6 }, { text: '걸어요', from: 0.9, to: 1.5 }, { text: '산새', from: 4, to: 4.3 }]));
  assert.deepEqual(list.filter((s) => s.ends).map((s) => s.text), ['요', '새']);
  assert.deepEqual(list.filter((s) => s.gap).map((s) => s.text), ['을', '요', '새']);
});

test('악보에 가사가 적힘: ABC 에서 뜻이 있는 글자는 빼고, 이어진 음의 뒤는 비움', () => {
  const list = [60, 62, 64, 65, 67, 65, 64, 62].map((pitch, id) => ({ id, pitch, start: id * 0.5, end: id * 0.5 + 0.48, power: 1 }));
  const found = arrange(list);
  const events = found.events.map((e) => ({ ...e, word: e.id === 0 ? '가-|*' : e.id === 1 ? '<나>&' : '' }));
  const score = toScore({ meter: found.meter, events, twoHands: false, key: found.key, tempo: found.tempo });
  const abc = toAbc(score, { words: true, names: true });
  const [words, names] = abc.split('\n').filter((l) => l.startsWith('w:'));
  assert.match(words, /^w: 가 <나>& \* /);
  assert.match(names, /^w: 도 레 미/);
  assert.equal(abc.split('\n').filter((l) => l.startsWith('w:')).length, 2 * abc.split('\n').filter((l) => l.startsWith('[V:1]')).length);
  const xml = toMusicXml(score, '제목', { voice: true });
  assert.match(xml, /<text>가-\|\*<\/text>/);
  assert.match(xml, /<text>&#60;나&#62;&#38;<\/text>/);
  assert.match(xml, /Voice/);
});
