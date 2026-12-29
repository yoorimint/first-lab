// 동영상 도구의 계산·파일 조립 검사 (실제 변환은 브라우저가 있어야 해서 automation/video_walk.cjs 로)
import assert from 'node:assert/strict';
import test from 'node:test';

const js = (name) => import(new URL(`../wordpress/themes/first-lab/tools/video/js/${name}.js`, import.meta.url));
const { LIMITS, choices, clock, easyPlan, fit, keepBits, length, lower, planUnder, quality, remaining, seconds } = await js('plan');
const { pieces } = await js('pieces');
const { SIZES, changed, gifSize, order, showFor, wrap } = await js('gif');

const MB = 1024 * 1024;
const phone = { width: 1920, height: 1080, fps: 30, seconds: 60, size: 130 * MB, sound: { bits: 192e3 } };

test('화면 크기는 비율을 지키고 짝수로, 키우지 않음', () => {
  assert.deepEqual(fit({ width: 1080, height: 1920 }, 720), { width: 720, height: 1280 });
  assert.deepEqual(fit({ width: 641, height: 361 }, 1080), { width: 642, height: 362 });
  assert.deepEqual(fit({ width: 640, height: 360 }, 1080), { width: 640, height: 360 });
});

test('화질 거의 그대로: 절반 아래로 줄고 1080p 는 그대로, 4K 는 1080p 로', () => {
  const plan = easyPlan(phone, 60);
  assert.equal(plan.side, 1080);
  assert.ok(plan.bytes < phone.size / 2 && plan.bytes > phone.size / 6, plan.bytes / MB);
  assert.equal(easyPlan({ ...phone, width: 3840, height: 2160, fps: 60, size: 700 * MB }, 60).fps, 30);
  assert.equal(easyPlan({ ...phone, width: 3840, height: 2160 }, 60).side, 1080);
});

test('이미 작은 영상도 원본보다 크게 만들지 않음', () => {
  const small = { width: 1280, height: 720, fps: 30, seconds: 60, size: 5 * MB, sound: { bits: 64e3 } };
  assert.ok(easyPlan(small, 60).bytes < small.size);
  assert.ok(easyPlan(small, 60).audio <= 64e3);
});

test('정한 크기를 넘지 않고, 모자랄수록 화면을 줄임', () => {
  let before = Infinity;
  for (const mb of [100, 20, 10, 5, 3, 2]) {
    const plan = planUnder(phone, 60, mb * MB);
    assert.ok(plan.bytes <= mb * MB, `${mb}MB`);
    assert.ok(plan.side <= before);
    before = plan.side;
  }
  assert.equal(planUnder(phone, 3600, 5 * MB), null, '한 시간을 5MB 로는 못 함');
  assert.equal(planUnder(phone, 60, 5 * MB, false).audio, 0, '소리를 빼면 그림에 다 씀');
});

test('카톡 항목은 300MB 를 넘을 영상에만 맨 앞에', () => {
  assert.ok(LIMITS.kakao < 300e6, '300MB 를 1000 단위로 세는 앱에서도 들어가게');
  assert.ok(!choices(phone, 60).some((c) => c.id === 'kakao'));
  const movie = { ...phone, seconds: 1800, size: 3900 * MB };
  const [first] = choices(movie, 1800);
  assert.equal(first.id, 'kakao');
  assert.ok(first.plan.bytes <= LIMITS.kakao);
  assert.notEqual(quality(first.plan, movie), '화질 차이가 거의 없어요');
});

test('고르기 목록은 큰 것부터 (12/29 방문자)', () => {
  const sizes = choices({ ...phone, seconds: 40, size: 333 * MB }, 40).map((c) => c.plan.bytes);
  assert.equal(sizes.length, 3);
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a));
});

test('넘치면 다음에는 반드시 더 적게', () => {
  assert.ok(lower({ video: 1e6 }, 11, 10) < 0.9e6);
  assert.ok(lower({ video: 1e6 }, 10.01, 10) <= 0.9e6);
  assert.ok(keepBits(phone) > easyPlan(phone, 60).video);
});

test('시간 읽고 쓰기', () => {
  for (const [text, want] of [['1:23.4', 83.4], ['83', 83], ['1분 23초', 83], ['1:02:03', 3723], ['0:05', 5], ['2분', 120]]) assert.equal(Math.round(seconds(text) * 10) / 10, want, text);
  for (const text of ['', 'abc', '1:2:3:4', '-5']) assert.equal(seconds(text), null, text);
  assert.deepEqual([clock(83.42), clock(59.96), clock(3723), clock(0)], ['1:23.4', '1:00.0', '1:02:03.0', '0:00.0']);
  for (const t of [0, 5.5, 59.9, 60, 3599.9, 7325.3]) assert.ok(Math.abs(seconds(clock(t)) - t) < 0.06, t);
  assert.deepEqual([length(83), length(3.24), length(120), length(3600), length(14.73), length(59.97)], ['1분 23초', '3.2초', '2분', '1시간', '14.7초', '1분']);
});

test('남은 시간은 어림이 맞을 때부터', () => {
  assert.equal(remaining(0.01, 10), '');
  assert.equal(remaining(0.5, 1), '');
  assert.equal(remaining(0.5, 60), '약 1분 남았어요');
  assert.equal(remaining(0.9, 200), '약 30초 남았어요');
  assert.equal(remaining(0.99, 60), '곧 끝나요');
});

test('파일 조각: 나중에 앞을 고쳐 적어도, 건너뛰어 적어도 한 파일로 이어짐', async () => {
  const want = new Uint8Array(100);
  const box = pieces();
  const writer = box.writable.getWriter();
  const put = async (position, bytes) => { want.set(bytes, position); await writer.write({ type: 'write', data: Uint8Array.from(bytes), position }); };
  await put(0, Array(30).fill(1));
  await put(30, Array(30).fill(2));
  await put(4, [9, 9, 9, 9]);
  await put(28, [7, 7, 7, 7]); // 두 조각에 걸침
  await put(70, Array(30).fill(3)); // 사이가 빔
  await put(60, Array(10).fill(4));
  await writer.close();
  const got = box.blob('video/mp4');
  assert.equal(got.type, 'video/mp4');
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), want);
});

test('움짤: 크기·차례·달라진 점만 남기기', () => {
  assert.deepEqual(gifSize({ width: 1920, height: 1080 }, 480), { width: 480, height: 270 });
  assert.deepEqual(gifSize({ width: 100, height: 50 }, 480), { width: 100, height: 50 });
  assert.deepEqual(order(4, false), [0, 1, 2, 3]);
  assert.deepEqual(order(4, true), [0, 1, 2, 3, 2, 1]);
  assert.deepEqual([...changed(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 5, 3))], [255, 2, 255]);
});

test('움짤 글은 낱말에서 줄을 바꾸고 긴 낱말만 자름', () => {
  const width = (t) => t.length;
  assert.deepEqual(wrap('퇴근하고 싶다 진짜로', 8, width), ['퇴근하고 싶다', '진짜로']);
  assert.deepEqual(wrap('가나다라마바사', 3, width), ['가나다', '라마바', '사']);
  assert.deepEqual(wrap('위\n아래', 10, width), ['위', '아래']);
  assert.deepEqual(wrap('   ', 10, width), []);
});

test('움짤 길이가 고른 길이와 같음 (장면 시간을 반올림해도 어긋나지 않음)', () => {
  for (const { fps } of Object.values(SIZES)) {
    const delays = Array.from({ length: fps * 5 }, (_, i) => showFor(i, fps));
    assert.equal(delays.reduce((a, b) => a + b, 0), 5000, `${fps}장`);
    assert.ok(delays.every((d) => d % 10 === 0 && d >= 20), '움짤은 0.01초 단위');
  }
});
