// 화면 녹화 도구: 멈춘 동안 시계가 안 가는지, 뒤늦게 고쳐 쓰는 파일 조각이 맞는지. node --test tests/test_record_tool.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const { watch } = await import(new URL('record/js/recorder.js', TOOLS));
const { pieces } = await import(new URL('video/js/pieces.js', TOOLS));

test('시계: 멈춘 동안은 안 가고, 두 번 눌러도 안 어긋남', () => {
  let t = 0;
  const clock = watch(() => t);
  t = 2000; clock.pause(); clock.pause();
  t = 9000; assert.equal(clock.now(), 2); assert.equal(clock.paused, true);
  clock.resume(); clock.resume();
  t = 10500; assert.equal(clock.now(), 3.5); assert.equal(clock.paused, false);
  clock.reset(); t = 11500; assert.equal(clock.now(), 1);
});

test('녹화 파일 조각: 지금까지의 크기를 알고, 앞쪽을 고쳐 써도 크기가 안 늘어남', async () => {
  const box = pieces();
  const out = box.writable.getWriter();
  await out.write({ data: new Uint8Array(100).fill(1), position: 0 });
  await out.write({ data: new Uint8Array(50).fill(2), position: 100 });
  assert.equal(box.size, 150);
  await out.write({ data: new Uint8Array(4).fill(9), position: 98 });
  assert.equal(box.size, 150);
  assert.deepEqual([...new Uint8Array(await box.blob('video/mp4').arrayBuffer())].slice(96, 104), [1, 1, 9, 9, 9, 9, 2, 2]);
});
