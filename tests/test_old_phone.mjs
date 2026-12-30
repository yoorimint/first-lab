// 옛 휴대폰의 통화 녹음(AMR·AWB·3GA·3GP)을 푸는 부분. 받아쓰기·자막·잡음 없애기·소리 자르기·악보가 함께 씀
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const tools = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'amr-')), 'amr.mjs');
fs.copyFileSync(new URL('video/js/amr.js', tools), copy);
const { build, decodeAmr, openAmr, wavHead } = await import(pathToFileURL(copy));
const engine = await build(fs.readFileSync(new URL('video/vendor/opencore-amr-0.1.6/amr.wasm', tools)));
const sample = (name) => new Blob([fs.readFileSync(new URL(`fixtures/old-phone/${name}`, import.meta.url))]);

for (const [name, wide, film] of [['call.amr', false], ['quiet.amr', false], ['wide.awb', true], ['call.3ga', true, false], ['film.3gp', false, true]]) {
  test(`${name}: 끝까지 풀림`, async () => {
    const got = await openAmr(sample(name));
    assert.equal(got.wide, wide);
    assert.equal(got.film, film);
    let [count, rate, power, top] = [0, 0, 0, 0];
    for await (const part of decodeAmr(got, engine)) {
      rate = part.rate;
      count += part.sound.length;
      for (const v of part.sound) { power += v * v; top = Math.max(top, Math.abs(v)); }
    }
    assert.equal(rate, wide ? 16000 : 8000);
    assert.ok(Math.abs(count / rate - 14.6) < 0.2, String(count / rate));
    assert.ok(Math.sqrt(power / count) > 0.02 && top <= 1, `${Math.sqrt(power / count)} ${top}`);
  });
}
test('AMR 이 아닌 것은 건드리지 않음', async () => {
  for (const bytes of ['', '#!AM', 'ID3 노래', '....ftypisom....']) assert.equal(await openAmr(new Blob([bytes])), null);
  assert.equal(await openAmr(new Blob([fs.readFileSync(new URL('hush/images/sample.m4a', tools))])), null);
});
test('끝이 잘린 녹음은 있는 데까지', async () => {
  const cut = sample('call.amr').slice(0, 10000);
  assert.equal((await openAmr(cut)).frames.length, Math.floor((10000 - 6) / 32));
});
test('WAV 머리', () => {
  const view = new DataView(wavHead(16000, 8000));
  assert.deepEqual([view.getUint32(4, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint32(40, true)], [32036, 8000, 16000, 32000]);
});
