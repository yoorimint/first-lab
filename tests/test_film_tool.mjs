// 영상 합치기 도구의 차례표 검사 (실제로 만드는 것은 브라우저가 있어야 해서 automation/film_walk.cjs 로)
import assert from 'node:assert/strict';
import test from 'node:test';

const plan = await import(new URL('../wordpress/themes/first-lab/tools/film/js/plan.js', import.meta.url));
const { NEW_FILM, drop, facing, frameSize, insert, loudness, move, musicLoudness, newClip, patch, placeIn, showing, split, timeline, turnOf, valueAt, weightOf } = plan;
const clips = [newClip('video', 'a', 6), newClip('photo', 'b', 4), newClip('card', null, 3)];
const film = { ...NEW_FILM, clips };
const near = (a, b, gap = 1e-6) => assert.ok(Math.abs(a - b) < gap, `${a} ≠ ${b}`);

test('이어 붙인 길이: 빠르기와 겹치는 시간까지', () => {
  assert.equal(timeline(film).total, 13);
  assert.equal(timeline(patch(film, clips[0].id, { speed: 2 })).total, 10);
  near(timeline({ ...film, join: 'fade' }).total, 13 - 0.7 * 2);
  assert.deepEqual(timeline({ ...NEW_FILM }), { spans: [], total: 0 });
});

test('겹치는 시간은 짧은 장면의 절반이 안 됨 (셋이 한꺼번에 겹치지 않게)', () => {
  const short = { ...film, join: 'fade', clips: [newClip('photo', 'x', 0.4), newClip('photo', 'y', 5), newClip('photo', 'z', 0.4)] };
  const { spans, total } = timeline(short);
  near(spans[1].fade, 0.196);
  assert.ok(spans.every((s, i) => !i || s.start >= spans[i - 1].start) && total > 5);
});

test('어느 순간에도 보일 장면이 있음 (모든 길이 × 넘어가는 모양)', () => {
  for (const join of ['cut', 'fade']) for (const long of [0.3, 1, 7.77]) for (const speed of [0.5, 1, 4]) {
    const one = { ...film, join, clips: clips.map((c) => ({ ...c, to: long, speed })) };
    const line = timeline(one);
    for (let i = 0; i <= 200; i += 1) {
      const got = showing(line, (line.total * i) / 200);
      assert.ok(got.length === 1 || got.length === 2, `${join} ${long} ${speed} ${i}: ${got.length}`);
      assert.ok(got.every((s) => s.local >= -1e-6 && s.local <= long + 1e-6 && s.alpha >= 0 && s.alpha <= 1));
    }
  }
});

test('나누면 길이는 그대로, 너무 끝에서는 나누지 않음', () => {
  const got = split(film, 2);
  assert.equal(got.film.clips.length, 4);
  assert.equal(timeline(got.film).total, 13);
  assert.deepEqual([got.film.clips[0].to, got.film.clips[1].from, got.film.clips[1].id], [2, 2, got.id]);
  assert.equal(split(film, 0.1), null);
  assert.equal(split(film, 5.9), null);
  const fast = patch(film, clips[0].id, { speed: 2 });
  assert.equal(split(fast, 1).film.clips[0].to, 2);
});

test('옮기고 끼우고 지워도 원래 것은 바뀌지 않음', () => {
  const kinds = (f) => f.clips.map((c) => c.kind).join();
  assert.equal(kinds(move(film, clips[0].id, 1)), 'photo,video,card');
  assert.equal(kinds(move(film, clips[0].id, -1)), 'video,photo,card');
  assert.equal(kinds(insert(film, [newClip('card', null, 3)], clips[0].id)), 'video,card,photo,card');
  assert.equal(kinds(insert(film, [newClip('video', 'q', 1)], null)), 'video,photo,card,video');
  assert.equal(kinds(drop(film, clips[1].id)), 'video,card');
  assert.equal(kinds(film), 'video,photo,card');
});

test('화면 크기: 모양마다 짝수, 첫 장면 모양대로, 돌린 것까지', () => {
  const sizeOf = () => ({ width: 1921, height: 1081 });
  for (const [shape, want] of Object.entries({ wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080], feed: [1080, 1350] })) assert.deepEqual(Object.values(frameSize({ ...film, shape }, sizeOf)), want);
  const own = frameSize(film, sizeOf);
  assert.ok(own.width % 2 === 0 && own.height === 1080 && own.width > 1900);
  assert.ok(frameSize(patch(film, clips[0].id, { turn: 90 }), sizeOf).height > 1900);
  assert.deepEqual(Object.values(frameSize({ ...NEW_FILM, clips: [clips[2]] }, sizeOf)), [1920, 1080]); // 글 화면뿐
  assert.ok(frameSize(film, () => ({ width: 6000, height: 300 })).width <= 1080 * 2.41); // 아주 긴 그림
  assert.deepEqual(facing({ width: 3, height: 2 }, 270), { width: 2, height: 3 });
});

test('놓을 자리: 맞추면 다 보이고, 꽉 채우면 빈 곳이 없음', () => {
  const box = { width: 1080, height: 1920 };
  for (const own of [{ width: 100, height: 300 }, { width: 300, height: 100 }, { width: 9, height: 16 }]) {
    const fit = placeIn(own, box, false);
    const full = placeIn(own, box, true);
    assert.ok(fit.x >= -1e-6 && fit.y >= -1e-6 && fit.width <= 1080.001 && fit.height <= 1920.001);
    assert.ok(full.x <= 1e-6 && full.y <= 1e-6 && full.width >= 1079.999 && full.height >= 1919.999);
    near(fit.width / fit.height, own.width / own.height);
  }
});

test('소리: 겹치는 동안 합이 커지지 않고, 음악은 끝에서 사라짐', () => {
  const { spans } = timeline({ ...film, join: 'fade' });
  const [a, b] = [loudness(spans[0], spans[1]), loudness(spans[1], spans[2])];
  for (let t = spans[1].start; t < spans[0].end; t += 0.05) assert.ok(valueAt(a, t) + valueAt(b, t) <= 1.001);
  const long = (seconds) => ({ spans: [], total: seconds });
  assert.equal(valueAt(musicLoudness(long(60), 0.3), 30), 0.3);
  near(valueAt(musicLoudness(long(60), 0.3), 60), 0);
  assert.ok(musicLoudness(long(1), 1).every(([t], i, all) => !i || t > all[i - 1][0])); // 아주 짧은 영상
});

test('배경 음악: 영상 소리 아래에서만 작아짐', () => {
  const line = timeline({ ...film, clips: [clips[1], clips[0], clips[2], newClip('video', 'c', 0.4)] }); // 사진 4초, 영상 6초, 글 3초, 짧은 영상
  const loud = musicLoudness(line, 1, (c) => c.kind === 'video');
  assert.equal(valueAt(loud, 2), 1);
  near(valueAt(loud, 4), 0.3);
  near(valueAt(loud, 9.9), 0.3);
  near(valueAt(loud, 11), 1);
  assert.ok(loud.every(([t], i, all) => t <= line.total && (!i || t > all[i - 1][0])));
  near(valueAt(musicLoudness(timeline(film), 1, (c) => c.kind === 'video'), 0), 0.3); // 첫 장면이면 처음부터
  near(valueAt(musicLoudness(timeline({ ...film, clips: [clips[0], clips[0]] }), 1, () => true), 6), 0.3); // 이어지면 사이에서 커지지 않음
});

test('짧은 음악 되풀이: 이음매에서 두 소리의 힘을 더하면 늘 1', () => {
  for (const seconds of [0.5, 3, 200]) {
    const { step } = turnOf(seconds, 0);
    for (let t = 0.001; t < step * 3; t += step / 37) { const sum = [0, 1, 2, 3].reduce((n, k) => { const { line } = turnOf(seconds, k); return n + (t < line[0][0] || t > line.at(-1)[0] ? 0 : valueAt(line, t) ** 2); }, 0); near(sum, 1, 0.03); }
  }
});

test('어림 용량은 1080p 1분에 40~70MB', () => {
  const mb = weightOf({ width: 1920, height: 1080 }, 60) / 1024 / 1024;
  assert.ok(mb > 30 && mb < 70, mb);
});
