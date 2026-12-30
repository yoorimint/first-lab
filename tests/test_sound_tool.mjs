// 소리 편집 도구의 계산 검사 (실제로 만드는 것은 브라우저가 있어야 해서 automation/sound_walk.cjs 로)
import assert from 'node:assert/strict';
import test from 'node:test';

const plan = await import(new URL('../wordpress/themes/first-lab/tools/sound/js/plan.js', import.meta.url));
const { GAP, NEW_WORK, cutRange, dropFile, envelope, files, gainOf, keepRange, loudness, lufs, moveFile, newPart, tighten, timeline } = plan;
const two = { ...NEW_WORK, parts: [newPart('a', 10), newPart('b', 6)] };
const near = (a, b, gap = 1e-6) => assert.ok(Math.abs(a - b) < gap, `${a} ≠ ${b}`);
const ranges = (w) => w.parts.map((p) => [p.key, +p.from.toFixed(3), +p.to.toFixed(3)]);

test('잇는 모양마다 길이', () => {
  assert.equal(timeline(two).total, 16);
  assert.equal(timeline({ ...two, join: 'gap' }).total, 16 + GAP);
  assert.equal(timeline({ ...two, join: 'fade' }).total, 14);
  assert.deepEqual(timeline(NEW_WORK), { spans: [], total: 0 });
});

test('고른 곳만 남기기·지우기는 서로 짝이 맞음 (모든 자리)', () => {
  for (let a = 0; a < 16; a += 1.3) for (let b = a + 0.5; b <= 16; b += 1.7) {
    near(timeline(keepRange(two, a, b)).total, b - a, 0.1);
    near(timeline(cutRange(two, a, b)).total, 16 - (b - a), 0.1);
  }
  assert.deepEqual(ranges(keepRange(two, 8, 12)), [['a', 8, 10], ['b', 0, 2]]);
  assert.deepEqual(ranges(cutRange(two, 3, 5)), [['a', 0, 3], ['a', 5, 10], ['b', 0, 6]]);
  assert.deepEqual(ranges(cutRange(two, 9, 11)), [['a', 0, 9], ['b', 1, 6]]);
  assert.deepEqual(cutRange(two, 0, 16).parts, []);
});

test('가운데를 지운 자리는 띄우거나 겹치지 않음', () => {
  const cut = cutRange(two, 3, 5);
  assert.equal(timeline({ ...cut, join: 'gap' }).total, 14 + GAP);
  assert.equal(timeline({ ...cut, join: 'fade' }).total, 12);
  assert.equal(files(cut).length, 2);
});

test('파일 옮기기·빼기는 나뉜 조각을 함께', () => {
  const cut = cutRange(two, 3, 5);
  assert.deepEqual(moveFile(cut, 0, 1).parts.map((p) => p.key).join(''), 'baa');
  assert.deepEqual(moveFile(cut, 0, -1).parts.map((p) => p.key).join(''), 'aab');
  assert.deepEqual(dropFile(cut, 0).parts.map((p) => p.key).join(''), 'b');
  assert.equal(new Set(cut.parts.map((p) => p.id)).size, 3);
});

test('조용한 곳 줄이기: 앞뒤 조용함은 빼고 가운데는 숨만 남김', () => {
  const rate = 100;
  const peaks = Float32Array.from({ length: 1000 }, (_, i) => (i < 200 || (i >= 400 && i < 700) || i >= 900 ? 0 : 0.5));
  const got = tighten({ ...NEW_WORK, parts: [newPart('a', 10)] }, () => peaks, { rate });
  assert.deepEqual(ranges(got).map(([, a, b]) => [a, b]), [[1.825, 4.175], [6.825, 9.175]]);
  const all = tighten({ ...NEW_WORK, parts: [newPart('a', 10)] }, () => new Float32Array(1000), { rate });
  assert.equal(all.parts.length, 1); // 다 조용하면 그대로
  const none = tighten({ ...NEW_WORK, parts: [newPart('a', 10)] }, () => new Float32Array(1000).fill(0.3), { rate });
  assert.deepEqual(ranges(none), [['a', 0, 10]]);
});

test('세기: 자른 자리는 0에서 시작, 처음·끝 서서히', () => {
  const { spans } = timeline(two);
  const line = loudness(spans[0], spans[1]);
  assert.equal(line[0][1], 0);
  assert.equal(line.at(-1)[1], 0);
  assert.ok(line.every(([t], i) => !i || t >= line[i - 1][0]));
  assert.deepEqual(envelope({ fadeIn: 2, fadeOut: 3 }, 10), [[0, 0], [2, 1], [7, 1], [10, 0]]);
  assert.deepEqual(envelope({ fadeIn: 5, fadeOut: 5 }, 4), [[0, 0], [2, 1], [2, 1], [4, 0]]);
  assert.equal(envelope({ fadeIn: 0, fadeOut: 0 }, 4).every(([, v]) => v === 1), true);
});

test('크기 맞추기: 작은 녹음은 키우고 큰 것은 줄이되, 끝없이 키우지는 않음', () => {
  near(gainOf('even', -26), 10 ** (10 / 20));
  assert.ok(gainOf('even', -8) < 1);
  assert.equal(gainOf('even', -80), 10 ** (24 / 20));
  assert.equal(gainOf('even', -Infinity), 1);
  assert.equal(gainOf('keep', -40), 1);
  near(lufs([0.01, 0.01, 0.01, 0, 1e-9]), -0.691 - 20);
  assert.equal(lufs([0, 0]), -Infinity);
});

test('표본 수를 바꿔도 소리가 그대로 (높은 소리까지)', async () => {
  const { resample } = await import(new URL('../wordpress/themes/first-lab/tools/video/js/resample.js', import.meta.url));
  for (const [from, to] of [[44100, 48000], [22050, 48000], [16000, 48000], [96000, 48000], [48000, 44100]]) for (const share of [0.02, 0.4, 0.8]) {
    const hz = (Math.min(from, to) / 2) * share;
    const line = Float32Array.from({ length: from / 2 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / from));
    const [out] = resample([line], from, to, 0.25, Math.round(to / 2.5));
    let [off, all] = [0, 0];
    for (let n = 200; n < out.length - 200; n += 1) { const want = Math.sin(2 * Math.PI * hz * (0.25 / from + n / to)); off += (out[n] - want) ** 2; all += want ** 2; }
    assert.ok(10 * Math.log10(off / all) < -50, `${from}→${to} ${hz}Hz ${10 * Math.log10(off / all)}`);
  }
});
