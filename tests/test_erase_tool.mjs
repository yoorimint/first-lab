// 사진 지우개의 계산 부분 검사: node --test tests/test_erase_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/erase/', import.meta.url);
const A = await import(new URL('js/area.js', TOOL));
const { fillIn } = await import(new URL('js/fill.js', TOOL));

const painted = (w, h, ...boxes) => { const mask = new Uint8Array(w * h); for (const [x, y, bw, bh] of boxes) for (let j = y; j < y + bh; j += 1) for (let i = x; i < x + bw; i += 1) mask[j * w + i] = 1; return mask; };

test('떨어진 칠은 따로, 붙은 칠과 작은 칠끼리는 함께 지움', () => {
  const [w, h] = [1600, 1000];
  const near = A.groupsOf(painted(w, h, [100, 100, 20, 20], [140, 100, 20, 20]), w, h, 140);
  assert.equal(near.boxes.length, 1);
  const far = A.groupsOf(painted(w, h, [100, 100, 20, 20], [1400, 800, 20, 20]), w, h, 140);
  assert.equal(far.boxes.length, 2);
  const ids = new Set(far.ids);
  assert.deepEqual([...ids].sort(), [0, 1, 2]);
  assert.equal(A.groupsOf(painted(w, h), w, h, 140).boxes.length, 0);
});
test('묶음의 네모가 칠한 점을 모두 담고, 칠한 점마다 번호가 있음', () => {
  const [w, h] = [1000, 700];
  const mask = painted(w, h, [3, 5, 300, 10], [280, 5, 12, 400], [900, 690, 100, 10]);
  const { ids, boxes } = A.groupsOf(mask, w, h, 60);
  for (let i = 0; i < mask.length; i += 1) {
    assert.equal(ids[i] > 0, mask[i] === 1);
    if (!mask[i]) continue;
    const [x, y, b] = [i % w, Math.floor(i / w), boxes[ids[i] - 1]];
    assert.ok(x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
  }
});
test('보여 줄 네모는 지울 것을 다 담고, 될 수 있으면 사진 안에 있음', () => {
  for (const [box, w, h] of [[{ x: 10, y: 10, w: 50, h: 20 }, 4000, 3000], [{ x: 3900, y: 2900, w: 100, h: 100 }, 4000, 3000], [{ x: 0, y: 0, w: 4000, h: 3000 }, 4000, 3000], [{ x: 100, y: 0, w: 60, h: 400 }, 6000, 400], [{ x: 2, y: 2, w: 5, h: 5 }, 40, 30]]) {
    const s = A.squareOf(box, w, h, 256);
    assert.ok(s.x <= box.x && s.y <= box.y && s.x + s.side >= box.x + box.w && s.y + s.side >= box.y + box.h, JSON.stringify([box, s]));
    if (s.side <= w) assert.ok(s.x >= 0 && s.x + s.side <= w);
    if (s.side <= h) assert.ok(s.y >= 0 && s.y + s.side <= h);
  }
});
test('칠을 넓히는 만큼이 맞음', () => {
  const wide = A.grow(painted(20, 20, [10, 10, 1, 1]), 20, 2);
  assert.equal(wide.reduce((a, b) => a + b, 0), 25);
  assert.equal(wide[8 * 20 + 8], 1);
  assert.equal(wide[7 * 20 + 10], 0);
});

/** 모래밭 사진에서 네모를 지우는 시늉. 모델은 결 없는 평평한 색을 그렸다고 침 */
function sand(scale, texture) {
  const n = 256;
  const side = Math.round(n * scale);
  let s = 5;
  const random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 - 0.5; };
  const big = new Uint8ClampedArray(side * side * 4);
  for (let i = 0; i < side * side; i += 1) { const v = random() * texture; big.set([180 + v, 150 + v, 110 + v, 255], i * 4); }
  const small = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < n * n; i += 1) small.set([180, 150, 110, 255], i * 4);
  const out = new Float32Array(n * n * 3);
  out.fill(180, 0, n * n); out.fill(150, n * n, 2 * n * n); out.fill(110, 2 * n * n);
  const hole = painted(n, n, [100, 90, 60, 80]);
  return { big, side, small, out, hole, n };
}
const spread = ({ data }, wanted) => { let [sum, square, count] = [0, 0, 0]; for (let i = 0; i < data.length; i += 4) if (wanted(i / 4)) { sum += data[i]; square += data[i] ** 2; count += 1; } const mean = sum / count; return [mean, Math.sqrt(square / count - mean * mean)]; };

test('지울 곳 밖의 점은 하나도 안 바뀜', () => {
  const got = sand(3, 60);
  const made = fillIn(got);
  const k = got.side / got.n;
  for (let y = 0; y < made.h; y += 1) for (let x = 0; x < made.w; x += 1) {
    const [cx, cy] = [(made.x + x + 0.5) / k, (made.y + y + 0.5) / k];
    if (cx > 96 && cx < 164 && cy > 86 && cy < 174) continue;
    for (let c = 0; c < 4; c += 1) assert.equal(made.data[(y * made.w + x) * 4 + c], got.big[((made.y + y) * got.side + made.x + x) * 4 + c]);
  }
});
test('큰 사진에서도 지운 자리에 둘레와 같은 잔결이 생김', () => {
  const got = sand(4, 60);
  const made = fillIn(got);
  const inner = (i) => { const [x, y] = [i % made.w, Math.floor(i / made.w)]; return x > 40 && y > 40 && x < made.w - 40 && y < made.h - 40; };
  const [mean, rough] = spread(made, inner);
  assert.ok(Math.abs(mean - 180) < 2, `밝기 ${mean}`);
  assert.ok(rough > 11 && rough < 22, `결 ${rough}`); // 둘레는 17쯤
});
test('매끈한 곳에는 없던 무늬가 안 생김', () => {
  const got = sand(4, 0);
  const [, rough] = spread(fillIn(got), () => true);
  assert.ok(rough < 0.6, `결 ${rough}`);
});
test('모두 칠해서 가져올 결이 없어도 멈추지 않음', () => {
  const got = sand(2, 40);
  got.hole.fill(1);
  const { data } = fillIn(got);
  assert.ok(data.every((v) => Number.isFinite(v)));
});
test('모델 파일과 설계도가 있고, 저작권 글이 함께 있음', () => {
  const home = new URL('vendor/lama-1.0.0/', TOOL);
  for (const [name, most] of [['weights.bin.gz.bin', 48e6], ['graph-256.onnx.gz.bin', 3e5], ['graph-512.onnx.gz.bin', 3e5]]) {
    const { size } = fs.statSync(new URL(name, home));
    assert.ok(size > 1e5 && size < most, `${name} ${size}`);
  }
  assert.match(fs.readFileSync(new URL('LICENSE', home), 'utf8'), /Apache License/);
});
