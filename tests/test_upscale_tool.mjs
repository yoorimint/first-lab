// 사진 화질 개선 도구의 계산 부분 검사: node --test tests/test_upscale_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';

const TOOL = new URL('../wordpress/themes/first-lab/tools/upscale/', import.meta.url);
const T = await import(new URL('js/tiles.js', TOOL));
const { boxOf } = await import(new URL('js/cut.js', TOOL));

test('조각이 사진을 빠짐없이 한 번씩 덮고, 가운데부터 함', () => {
  for (const [width, height] of [[1, 1], [50, 700], [168, 168], [169, 336], [1000, 1000], [3000, 20]]) {
    const seen = new Uint8Array(width * height);
    const tiles = T.tilesOf(width, height);
    for (const { x, y, w, h } of tiles) for (let j = y; j < y + h; j += 1) for (let i = x; i < x + w; i += 1) seen[j * width + i] += 1;
    assert.ok(seen.every((n) => n === 1), `${width}×${height}`);
  }
  const [first] = T.tilesOf(1000, 1000);
  assert.ok(first.x > 200 && first.x < 700 && first.y > 200 && first.y < 700);
});

test('모델에 넣고 뺀 조각의 자리와 색이 맞음 (모델 대신 그냥 4배로 늘림)', () => {
  const [width, height] = [400, 230];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set([x % 256, y, (x + y) % 256, 255], (y * width + x) * 4);
  const size = T.TILE;
  for (const tile of T.tilesOf(width, height)) {
    const input = T.cutTile({ data, width, height }, tile);
    const output = new Float32Array(3 * (size * 4) ** 2);
    for (let c = 0; c < 3; c += 1) for (let j = 0; j < size * 4; j += 1) for (let i = 0; i < size * 4; i += 1) output[c * (size * 4) ** 2 + j * size * 4 + i] = input[c * size * size + (j >> 2) * size + (i >> 2)];
    const image = T.tileImage(output, tile);
    assert.deepEqual([image.width, image.height], [tile.w * 4, tile.h * 4]);
    for (const [i, j] of [[0, 0], [tile.w * 4 - 1, tile.h * 4 - 1], [5, 3]]) {
      const [x, y] = [tile.x + (i >> 2), tile.y + (j >> 2)];
      const got = [...image.data.slice((j * image.width + i) * 4, (j * image.width + i) * 4 + 4)];
      assert.deepEqual(got, [x % 256, y, (x + y) % 256, 255]);
    }
    assert.ok(T.looksRight(input, output));
  }
});

test('엉뚱한 결과를 알아챔', () => {
  const input = new Float32Array(30).fill(0.5);
  assert.ok(!T.looksRight(input, new Float32Array(30)));
  assert.ok(!T.looksRight(input, new Float32Array(30).fill(NaN)));
  assert.ok(T.looksRight(input, new Float32Array(30).fill(0.52)));
});

test('크기 정하기: 비율을 지키고, 그릴 수 있는 만큼만', () => {
  for (const [w, h] of [[1, 1], [300, 200], [1400, 933], [4000, 3000], [9000, 100], [3000, 4000]]) for (const times of [1, 2, 4]) for (const engine of ['gpu', 'cpu']) for (const care of [false, true]) {
    const p = T.planOf(w, h, times, engine, care);
    const at = `${w}×${h} ×${times} ${engine} ${care} ${JSON.stringify(p)}`;
    assert.ok(p.to.width * p.to.height <= T.MOST_OUT && p.to.width <= w * times, at);
    assert.ok(p.from.width * 4 * p.from.height * 4 <= T.MOST_OUT, at);
    assert.ok(p.from.width >= 1 && p.from.height >= 1 && p.slower >= 1 - 1e-9, at);
    if (care || engine === 'gpu') assert.equal(p.slower, 1, at);
    if (w * h * times * times <= T.MOST_OUT) assert.deepEqual(p.to, { width: w * times, height: h * times }, at);
    if (w > 200 && h > 200) assert.ok(Math.abs(p.to.width / p.to.height - w / h) < 0.02, at);
  }
  assert.deepEqual([T.startTimes(300, 200), T.startTimes(1400, 900), T.startTimes(4000, 3000)], [4, 2, 1]);
});

test('한 부분 고르기: 어느 쪽으로 끌어도, 사진 밖으로 나가도', () => {
  const photo = { width: 500, height: 300 };
  assert.deepEqual(boxOf({ x: 400, y: 200 }, { x: 100, y: 50 }, photo), { x: 100, y: 50, w: 300, h: 150 });
  assert.deepEqual(boxOf({ x: -50, y: -9 }, { x: 900, y: 900 }, photo), { x: 0, y: 0, w: 500, h: 300 });
  assert.equal(boxOf({ x: 10, y: 10 }, { x: 20, y: 200 }, photo), null);
});

test('남은 시간 말', () => {
  assert.equal(T.leftSay(3), '곧 끝나요');
  assert.equal(T.leftSay(12), '약 15초 남음');
  assert.equal(T.leftSay(130), '약 2분 남음');
  assert.equal(T.leftSay(NaN), '');
});

test('모델 파일이 온전하고 적은 크기와 맞음', () => {
  const engine = fs.readFileSync(new URL('js/engine.js', TOOL), 'utf8');
  for (const [name, layers] of [['photo', 34], ['drawing', 18]]) {
    const file = fs.readFileSync(new URL(`vendor/realesrgan-0.2.5/${name}.onnx.gz.bin`, TOOL));
    const told = Number(new RegExp(`${name}\\.onnx\\.gz\\.bin', ([\\d.e]+)`).exec(engine)[1]);
    assert.ok(Math.abs(told - file.length) < file.length * 0.03, name);
    assert.equal(zlib.gunzipSync(file).toString('latin1').split('ConvTranspose').length, 1);
    assert.ok((zlib.gunzipSync(file).toString('latin1').match(/_half/g) ?? []).length >= layers);
  }
});
