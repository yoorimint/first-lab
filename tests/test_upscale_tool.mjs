// 사진 화질 개선 도구의 계산 부분 검사: node --test tests/test_upscale_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';

const TOOL = new URL('../wordpress/themes/first-lab/tools/upscale/', import.meta.url);
const T = await import(new URL('js/tiles.js', TOOL));
const P = await import(new URL('js/pixels.js', TOOL));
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

test('사진 밖은 거울처럼 접어 채움', () => {
  assert.deepEqual([-3, -1, 0, 4, 5, 6, 9].map((v) => T.fold(v, 5)), [3, 1, 0, 4, 3, 2, 1]);
  assert.deepEqual([-2, 0, 7].map((v) => T.fold(v, 1)), [0, 0, 0]);
});

test('비치는 그림: 비치는 곳에 옆 색이 번져 흰 테가 안 생김', () => {
  const [width, height] = [9, 7];
  const data = new Uint8ClampedArray(width * height * 4); // 비치는 곳은 색이 0 이거나 흰색으로 적혀 있음
  for (let i = 0; i < data.length; i += 4) data.set([255, 255, 255, 0], i);
  data.set([10, 20, 30, 255], (3 * width + 4) * 4);
  data.set([255, 255, 255, 12], (3 * width + 5) * 4);
  const full = P.spread({ data, width, height });
  for (let i = 0; i < full.data.length; i += 4) assert.deepEqual([...full.data.slice(i, i + 4)], [10, 20, 30, 255]);
  const mask = P.maskOf({ data, width, height });
  assert.deepEqual([...mask.data.slice((3 * width + 4) * 4, (3 * width + 6) * 4)], [255, 255, 255, 255, 12, 12, 12, 255]);
  const worn = P.wear({ data: new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 255, 1, 2, 3, 255]) }, { data: new Uint8ClampedArray([4, 4, 4, 255, 250, 250, 250, 255, 128, 128, 128, 255]) });
  assert.deepEqual([worn.data[3], worn.data[7], worn.data[11] > 110 && worn.data[11] < 145], [0, 255, true]);
  assert.ok(P.spread({ data: new Uint8ClampedArray(16), width: 2, height: 2 }).data.every((v) => v === 255)); // 모두 비침
});

test('글자 사진: 그늘진 종이의 흐린 글자를 진하게, 자리는 그대로', () => {
  const [width, height] = [240, 160];
  const isInk = (x, y) => y % 40 > 14 && y % 40 < 20 && x % 30 < 20;
  for (const dark of [false, true]) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const paper = 235 - (x / width) * 90; const v = isInk(x, y) ? paper * 0.62 : paper; data.set([dark ? 255 - v : v, dark ? 255 - v : v, dark ? 255 - v : v, 255], (y * width + x) * 4); }
    const { data: out } = P.crisp({ data, width, height });
    const at = (x, y) => (dark ? 255 - out[(y * width + x) * 4] : out[(y * width + x) * 4]);
    for (let y = 1; y < height; y += 7) for (let x = 1; x < width; x += 5) assert.ok(isInk(x, y) ? at(x, y) < 110 : at(x, y) > 200, `${dark} ${x},${y} ${isInk(x, y)} ${at(x, y)}`);
  }
});

test('로고 색 지키기: 색이 밀린 만큼 되돌림', () => {
  const flat = (w, h, color) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) data.set(color, i); return { data, width: w, height: h }; };
  const out = P.keepColor(flat(20, 12, [11, 21, 24, 255]), flat(5, 3, [11, 21, 24, 255]), flat(5, 3, [20, 20, 20, 255]));
  assert.ok(out.data.every((v, i) => v === (i % 4 === 3 ? 255 : 20)));
  const clear = P.keepColor(flat(4, 4, [9, 9, 9, 0]), flat(1, 1, [9, 9, 9, 0]), flat(1, 1, [90, 9, 9, 0]));
  assert.ok(clear.data.every((v, i) => v === (i % 4 === 3 ? 0 : 9)));
});

test('종이 크기 말', () => {
  assert.match(P.paperSay(800, 800), /6\.5×6\.5cm까지 또렷해요 \(손바닥보다 작은/);
  assert.match(P.paperSay(4000, 2667), /33×22cm.*A4/);
  assert.match(P.paperSay(1800, 1200), /15×10cm|엽서/);
  assert.equal(P.paperSay(150, 900), '');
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

test('이미 늘려서 퍼진 사진을 알아봄', () => {
  const draw = (w, h, at) => { const data = new Uint8ClampedArray(w * h * 4).fill(255); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.fill(at(x, y), (y * w + x) * 4, (y * w + x) * 4 + 3); return { data, width: w, height: h }; };
  const soft = (k) => draw(500, 400, (x, y) => 128 + 90 * Math.sin(x / k / 1.9) * Math.sin(y / k / 2.3));
  assert.equal(P.loosenessOf(soft(1)), 1);
  assert.ok(P.loosenessOf(soft(8)) >= 3);
  assert.ok(P.loosenessOf(soft(8)) >= P.loosenessOf(soft(4)));
  assert.equal(P.loosenessOf(draw(500, 400, (x) => (x % 97 < 48 ? 20 : 230))), 1); // 또렷한 줄
  assert.equal(P.loosenessOf(draw(500, 400, () => 200)), 1); // 밋밋한 그림
  assert.equal(P.loosenessOf(draw(30, 400, () => 200)), 1);
  assert.deepEqual(T.planOf(600, 400, 4, 'gpu', false, 2), { from: { width: 300, height: 200 }, to: { width: 2400, height: 1600 }, shrunk: false, slower: 1, capped: false });
});
