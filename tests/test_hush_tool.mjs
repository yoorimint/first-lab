// 녹음 잡음 없애기: 셈만 하는 부분
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const from = new URL('../wordpress/themes/first-lab/tools/hush/js/', import.meta.url);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-'));
const load = (name) => { fs.copyFileSync(new URL(`${name}.js`, from), path.join(folder, `${name}.mjs`)); return import(pathToFileURL(path.join(folder, `${name}.mjs`))); };
const P = await load('plan');
const C = await load('clean');

test('소리 → 주파수 그림 → 소리 가 처음과 같음', () => {
  const sound = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 7) * 0.4 + Math.sin(i / 1.9) * 0.2 + ((i * 7919) % 101) / 500);
  const { frames, re, im } = C.spectrum(sound);
  const back = C.listenTo({ re, im }, frames, sound.length);
  assert.equal(back.length, sound.length);
  back.forEach((v, i) => assert.ok(Math.abs(v - sound[i]) < 1e-4, `${i}: ${v} ${sound[i]}`));
});
test('말소리만 있는 높이의 힘이 그 칸에 모임', () => {
  const tone = Float32Array.from({ length: 9600 }, (_, i) => Math.sin((2 * Math.PI * 1000 * i) / 48000));
  const { re, im } = C.spectrum(tone);
  const row = Array.from({ length: 481 }, (_, k) => re[8 * 481 + k] ** 2 + im[8 * 481 + k] ** 2);
  assert.equal(row.indexOf(Math.max(...row)), 20); // 1000Hz ÷ 50Hz
});
test('토막마다 필요한 원본의 자리', () => {
  for (const rate of [8000, 11025, 16000, 44100, 48000]) for (const i of [0, 1, 2, 170]) {
    const { from: a, to, offset, length, skip } = P.needOf(i, rate);
    assert.ok(a >= 0 && Number.isInteger(a) && Number.isInteger(length) && Number.isInteger(skip));
    const first = (a + offset) / rate; // 첫 점의 시각
    assert.ok(Math.abs(first + skip / P.RATE - i * P.PIECE) < 1e-6, `${rate} ${i}`);
    assert.ok(first + length / P.RATE >= (i + 1) * P.PIECE && to / rate > first + length / P.RATE);
  }
});
test('5.1 채널은 두 쪽으로, 가운데 말소리는 양쪽에', () => {
  const side = (v) => new Float32Array(4).fill(v);
  const [left, right] = P.twoSides([side(0), side(0), side(0.5), side(0), side(0), side(0)]);
  assert.ok(left[0] > 0.2 && left[0] === right[0]);
  assert.equal(P.twoSides([side(1)]).length, 1);
});
test('작은 목소리는 키우고 말 없는 곳은 크게 키우지 않음', () => {
  const louds = [...Array(80).fill(-45), ...Array(80).fill(-90), ...Array(80).fill(-18)];
  const gains = P.gainsOf(louds);
  assert.equal(gains.length, louds.length);
  assert.ok(gains[30] >= 18 && gains[30] <= 20, `작은 말 ${gains[30]}`);
  assert.ok(gains[120] <= 6, `쉬는 곳 ${gains[120]}`);
  assert.ok(Math.abs(gains[200] + 2) < 1, `큰 말 ${gains[200]}`);
  assert.ok(gains.every(Number.isFinite));
  assert.deepEqual(P.gainsOf(Array(9).fill(-100)), Array(9).fill(0));
  assert.equal(P.isFaint(louds.slice(0, 80)), true);
  assert.equal(P.isFaint(louds.slice(160)), false);
});
test('섞기: 원래 소리·모두 없앤 소리·키운 소리', () => {
  const [before, after] = [[Int16Array.of(16384, -16384)], [Int16Array.of(8192, 0)]];
  assert.deepEqual([...P.mix(before, after, { leave: 1, gains: null }, 0)[0]], [0.5, -0.5]);
  assert.deepEqual([...P.mix(before, after, { leave: 0, gains: null }, 0)[0]], [0.25, 0]);
  const [loud] = P.mix(before, after, { leave: 1, gains: [20, 20] }, 0);
  assert.ok(loud[0] > 0.8 && loud[0] <= 1 && loud[1] === -loud[0]); // 넘치지 않음
});
test('말소리를 못 찾았을 때 알림', () => {
  assert.equal(P.noteOf(Array(50).fill(-25), Array(50).fill(-27)), '');
  assert.ok(P.isEmpty(Array(50).fill(-90), 5) && P.isEmpty(Array(4).fill(-20), 0.2) && !P.isEmpty(Array(50).fill(-50), 5));
  assert.match(P.noteOf(Array(50).fill(-20), Array(50).fill(-70)), /말소리를 거의 찾지/);
});
test('막대는 0~1', () => {
  const bars = P.barsOf(Array(37).fill(-20), Array(37).fill(-30), 300);
  assert.equal(bars.length, 300);
  assert.ok(bars.flat().every((n) => n >= 0 && n <= 1));
});
