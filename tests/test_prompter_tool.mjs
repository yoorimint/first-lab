// 프롬프터: 들린 말로 대본의 자리를 찾는 셈 (화면은 automation/prompter_walk.cjs)
import assert from 'node:assert/strict';
import test from 'node:test';
import { alike, locate, scriptOf, skipped, stops, tracker } from '../wordpress/themes/first-lab/tools/prompter/js/follow.js';
import { cropTo } from '../wordpress/themes/first-lab/tools/prompter/js/camera.js';
import { SAMPLE } from '../wordpress/themes/first-lab/tools/prompter/js/sample.js';

const made = scriptOf(SAMPLE);
/** 그 말이 끝나는 자리 */
const endOf = (last) => { const i = made.words.findIndex((w) => w.text === last); return made.units.findLastIndex((u) => u.word === i) + 1; };
const near = (got, want, by = 2) => assert.ok(Math.abs(got - want) <= by, `${got} ≠ ${want}`);

test('숫자와 단위는 읽는 소리로 풂', () => {
  const { units } = scriptOf('2026년 물 200밀리리터');
  assert.equal(units.map((u) => u.c).join(''), '이천이십육년물이백밀리리터');
  assert.deepEqual([...new Set(units.map((u) => u.word))], [0, 1, 2]);
});
test('글자끼리 닮은 정도', () => {
  assert.deepEqual(['가가', '새세', '되돼', '가각', '제주', '가나', '가비', 'a가'].map(([a, b]) => alike(a, b)), [2, 1, 1, 1, 0, 0, -1, -1]);
});
test('괄호 안의 글은 읽지 않는 글', () => {
  const { words, units } = scriptOf('(웃으며) 안녕하세요[손 흔들기] 반갑습니다');
  assert.deepEqual(words.map((w) => w.aside), [true, false, true, false]);
  assert.equal(units.map((u) => u.c).join(''), '안녕하세요반갑습니다');
});
test('짝이 안 맞는 괄호와 부등호는 그대로 읽음', () => {
  assert.equal(scriptOf('1) 첫째 (둘째\n셋째)').units.length > 6, true);
});
test('받아쓴 글이 조금 틀려도 자리를 찾음', () => {
  near(locate(made.units, '끓는 물을 봐로 부으면 쓴맛이', 30).at, endOf('쓴맛이'));
  near(locate(made.units, '물 200리리터의 원두 12 그램면', 95).at, endOf('12그램이면'), 3);
});
test('대본에 없는 말에는 안 움직임', () => {
  const track = tracker(made.units, 62);
  for (const said of ['아 그런데 제가 어제 새로', '산 주전자가 하나 있는데요', '이게 정말 예쁩니다', '두번째.']) track.hear(said, 1);
  assert.equal(track.at, 62);
});
test('딴말이 이어지면 미리 가지 않음', () => {
  const track = tracker(made.units, 30);
  track.hear('먼저 물의 온도입니다', 1);
  assert.equal(track.isMoving, true);
  for (let i = 0; i < 3; i += 1) track.hear('먼저 물의 온도입니다', 2 + i);
  assert.equal(track.isMoving, false);
});
test('건너뛴 곳은 두어 마디 듣고 따라감', () => {
  const track = tracker(made.units, 20);
  track.hear('밥숟가락으로 가볍게 두 번 뜨면 그 정도가', 1);
  near(track.at, endOf('정도가'));
});
test('비슷한 말 한 마디로 멀리 뛰지 않고, 이어서 맞으면 옮김', () => {
  // 12/31 방문자: 처음부터 다시 읽자 '한 주간'이 마지막 문장 '이번 한 주는'에 붙어 끝으로 튐
  const sermon = scriptOf('사랑하는 성도 여러분, 한 주간 평안하셨습니까.\n오늘은 이웃을 돌보는 마음에 대해 함께 생각해 보려고 합니다.\n제가 사는 아파트에는 매일 아침 엘리베이터 앞에서 인사를 건네는 어르신이 계십니다.\n돌봄은 큰일이 아니라 작은 인사에서 시작합니다.\n이번 한 주는 옆집 문을 한 번 두드려 보시기 바랍니다.');
  const track = tracker(sermon.units, 60);
  track.hear('이번 한 주는', 1);
  assert.equal(track.at, 60);
  track.hear('사랑하는 성도 여러분', 2);
  track.hear('사랑하는 성도 여러분 한 주간 평안', 3);
  near(track.at, 15);
});
test('읽은 소리 수: 다시 읽으면 또 세고 건너뛴 곳은 안 셈', () => {
  const track = tracker(made.units, 30);
  track.hear('먼저 물의 온도입니다', 1);
  const once = track.said;
  track.hear('밥숟가락으로 가볍게 두 번 뜨면 그 정도가', 3); // 아흔 자 넘게 건너뜀
  assert.ok(track.said - once <= 22, `${track.said - once}`);
  const before = track.said;
  track.hear('먼저 물의 온도입니다', 5);
  assert.equal(track.said, before);
  track.hear('온도입니다 끓는 물을 바로 부으면', 7);
  assert.ok(track.said > before + 5);
});
test('문장이 끝나는 자리', () => {
  assert.deepEqual(stops(scriptOf('안녕하세요. 반가워요!\n(웃으며)\n시작할게요')), [5, 9, 14]);
});
test('아주 멀리 가면 몇 번 놓친 뒤 대본 전체에서 찾음', () => {
  const far = scriptOf(`${SAMPLE}\n${'가운데에 끼어 있는 긴 이야기입니다. '.repeat(30)}\n이제 정말 마지막으로 드릴 말씀은 건강입니다.`);
  const track = tracker(far.units, 10);
  for (let i = 0; i < 6; i += 1) track.hear('이제 정말 마지막으로 드릴 말씀은 건강', i);
  assert.ok(track.at > far.units.length - 6, `${track.at}/${far.units.length}`);
});
test('안 읽은 문장만 알려 줌', () => {
  const track = tracker(made.units);
  const said = SAMPLE.replace(/\([^)]*\)|\[[^\]]*\]/g, '').split(/(?<=[.])\s+/).map((s) => s.trim()).filter(Boolean);
  said.forEach((line, i) => { if (i !== 5) for (let n = 10; n < line.length + 8; n += 8) track.hear(line.slice(Math.max(0, n - 22), n), i * 5 + n / 10); });
  assert.deepEqual(skipped(made, track.read, track.at), [said[5].replace(/\s+/g, ' ')]);
});
test('빈 대본과 빈 말에도 안 멈춤', () => {
  assert.equal(scriptOf('').units.length, 0);
  assert.equal(locate([], '안녕하세요 여러분', 0), null);
  assert.equal(tracker(made.units).hear('', 0), false);
});
test('보이던 모양으로 가운데를 자름', () => {
  assert.equal(cropTo({ width: 1080, height: 1920 }, 9 / 16), undefined);
  assert.deepEqual(cropTo({ width: 1920, height: 1080 }, 9 / 16), { left: 656, top: 0, width: 606, height: 1080 });
  assert.deepEqual(cropTo({ width: 640, height: 480 }, 16 / 9), { left: 0, top: 60, width: 640, height: 360 });
});
