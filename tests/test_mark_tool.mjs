// 사진 가리기 도구의 계산 부분 검사: node --test tests/test_mark_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const { countKinds, secretBoxes, secretsIn, spanOf } = await import(new URL('mark/js/secrets.js', TOOLS));
const { cellOf, dragHandle, hits, inOrder, moved, normal, turned } = await import(new URL('mark/js/shapes.js', TOOLS));
const { apart, facesFrom, tilesOf } = await import(new URL('mark/js/face.js', TOOLS));

const said = (text) => secretsIn(text).map((f) => `${f.kind}:${text.slice(f.from, f.to)}`);
/** 글자마다 폭 10인 조각 */
const piece = (text, x, y, h = 20) => ({ text, x, y, w: [...text].length * 10, h, xs: [...text].map((_, i) => x + i * 10 + 5) });

test('가려야 할 번호와 주소를 찾음', () => {
  const FOUND = {
    '전화 010-1234-5678 로': '휴대폰 번호:010-1234-5678', '01012345678': '휴대폰 번호:01012345678', '010 9876 5432': '휴대폰 번호:010 9876 5432', '02-345-6789': '전화번호:02-345-6789',
    '900101-1234567': '주민번호:900101-1234567', '900101-1******': '주민번호:900101-1******', '1234-5678-9012-3456': '카드번호:1234-5678-9012-3456', 'a.b@naver.com': '이메일:a.b@naver.com',
    '국민은행 123456-04-123456': '계좌번호:123456-04-123456', '농협 3021234567891': '계좌번호:3021234567891', '송장번호 6123-4567-8901': '송장번호:6123-4567-8901', '11-12-123456-01': '면허번호:11-12-123456-01',
    '12가 3456': '차량번호:12가 3456', '받는분 홍길동': '이름:홍길동', '홍길동님 안녕하세요': '이름:홍길동', '101동 1203호': '주소:101동 1203호', '서울 강남구 테헤란로 152': '주소:강남구 테헤란로 152',
  };
  for (const [text, want] of Object.entries(FOUND)) assert.deepEqual(said(text), [want], text);
});

test('주소가 같은 줄의 전화 칸까지 삼키지 않음', () => {
  assert.deepEqual(said('주소 : 서울특별시 노원구 동일로 1234 전화 : 010-3333-4444'), ['주소:서울특별시 노원구 동일로 1234', '휴대폰 번호:010-3333-4444']);
  assert.deepEqual(said('주소 : 서울특별시 노원구 동일로 1234 전화 : 0103333'), ['주소:서울특별시 노원구 동일로 1234', '전화번호:0103333']);
});

test('숫자가 빠지게 읽혀도 앞말로 알아봄', () => {
  assert.deepEqual(said('주소:경기도 용인시수지구 성복로 88 전화: 10-111-22'), ['주소:경기도 용인시수지구 성복로 88', '전화번호:10-111-22']);
  assert.deepEqual(said('010-33-444'), ['휴대폰 번호:010-33-444']);
  assert.deepEqual(said('주민등록번호: 650312-123456'), ['주민번호:650312-123456']);
});

test('날짜·금액·주문번호·인사말은 가리지 않음', () => {
  for (const text of ['2026-12-29 14:30', '총 12,300원', '주문번호 20261229-0012345', '사업자번호 123-45-67890', '고객님 안녕하세요', '3월 5일 1234원', '강남구 역삼동 맛집 5곳', '가격 10000 주 2000', '1588-1234', '네 있습니다']) assert.deepEqual(said(text), [], text);
});

test('글줄 안에서 번호가 있는 자리만 가림', () => {
  const [box] = secretBoxes([piece('번호는 010-1234-5678 입니다', 100, 50)]);
  assert.ok(box.x > 125 && box.x < 145 && box.x + box.w > 265 && box.x + box.w < 285, JSON.stringify(box));
  assert.ok(box.y < 50 && box.y + box.h > 70);
});

test('떨어진 조각도 한 줄로 이어 읽음', () => {
  const boxes = secretBoxes([piece('받는 사람', 0, 0), piece('홍길동', 200, 2)]);
  assert.deepEqual(boxes.map((b) => [b.kind, Math.round(b.x) >= 195]), [['이름', true]]);
});

test('되풀이되는 대화방 이름과 신분증 이름', () => {
  const talk = [piece('박지훈', 0, 0), piece('네 있습니다', 0, 40), piece('박지훈', 0, 80), piece('감사', 0, 120), piece('감사', 0, 160)];
  assert.equal(countKinds(secretBoxes(talk)), '이름 2곳');
  assert.equal(countKinds(secretBoxes([piece('주민등록증', 0, 0), piece('홍길동(洪吉童)', 0, 50), piece('900101-1234567', 0, 85)])), '주민번호 1곳, 이름 1곳');
});

test('글자 자리: 맨 앞과 맨 끝은 조각 끝까지', () => {
  const p = piece('가나다라', 0, 0);
  const all = spanOf(p, 0, 3);
  assert.ok(all.x < 0 && all.x + all.w > 40);
});

test('모자이크 칸은 글자 높이의 절반을 넘게 커서 숫자를 알아볼 수 없음', () => {
  for (const [width, height] of [[1080, 2400], [1600, 1000], [4000, 3000]]) {
    const letter = Math.round(width / 45);
    assert.ok(cellOf({ w: letter * 8, h: letter }, { width, height }) >= letter * 0.5, `${width}`);
  }
});

test('네 번 돌리면 제자리', () => {
  const [w, h] = [300, 200];
  const start = [{ kind: 'hide', x: 10, y: 20, w: 50, h: 30 }, { kind: 'arrow', x: 5, y: 6, w: -4, h: 40 }, { kind: 'number', x: 9, y: 8, n: 1 }, { kind: 'text', x: 20, y: 30, tw: 40, th: 10 }, { kind: 'pen', points: [[1, 2], [3, 4]] }];
  for (const s of start) assert.deepEqual([h, w, h, w].reduce((t, high) => turned(t, high), s), s, s.kind);
});

test('옮기기와 모서리 끌기', () => {
  const box = { kind: 'hide', x: 10, y: 10, w: 20, h: 20 };
  assert.deepEqual(moved(box, 5, -5), { ...box, x: 15, y: 5 });
  assert.deepEqual(dragHandle(box, 'nw', 40, 40), { kind: 'hide', x: 30, y: 30, w: 10, h: 10 }); // 반대쪽을 넘어가도 뒤집힌 네모가 안 됨
  assert.deepEqual(normal({ x: 10, y: 10, w: -4, h: -6 }), { x: 6, y: 4, w: 4, h: 6 });
  assert.equal(hits(box, 11, 11, 0), true);
  assert.equal(hits({ ...box, kind: 'box', w: 200, h: 200 }, 110, 110, 5), false); // 네모는 테두리만 잡힘
});

test('표시는 늘 가린 것 위에', () => { assert.deepEqual(inOrder([{ kind: 'arrow' }, { kind: 'hide' }]).map((s) => s.kind), ['hide', 'arrow']); });

test('큰 사진은 나눠 보되 빠지는 곳이 없음', () => {
  for (const [w, h] of [[4000, 3000], [1080, 9000], [5000, 500], [1000, 1000]]) {
    const tiles = tilesOf(w, h).slice(1);
    for (const [x, y] of [[0, 0], [w - 1, h - 1], [w / 2, h / 2], [w * 0.37, h * 0.81]]) assert.ok(tiles.some((t) => x >= t.x && x < t.x + t.side + 1 && y >= t.y && y < t.y + t.side + 1), `${w}×${h} (${x},${y})`);
  }
});

test('같은 얼굴은 하나로', () => {
  assert.equal(apart([{ x: 0, y: 0, w: 10, h: 10, sure: 0.7 }, { x: 1, y: 1, w: 10, h: 10, sure: 0.9 }, { x: 50, y: 0, w: 10, h: 10, sure: 0.8 }]).length, 2);
});

test('얼굴 모델이 돌아가고, 빈 그림에서는 얼굴이 안 나옴', async () => {
  const runtime = new URL('photo/vendor/onnxruntime-1.31.1/', TOOLS);
  const ort = await import(new URL('ort.js', runtime));
  Object.assign(ort.env.wasm, { wasmBinary: zlib.gunzipSync(fs.readFileSync(new URL('ort.wasm.gz.bin', runtime))), numThreads: 1 });
  const session = await ort.InferenceSession.create(zlib.gunzipSync(fs.readFileSync(new URL('mark/vendor/yunet-2023.3.0/face.onnx.gz.bin', TOOLS))), { executionProviders: ['wasm'] });
  const out = await session.run({ input: new ort.Tensor('float32', new Float32Array(3 * 640 * 640).fill(120), [1, 3, 640, 640]) });
  assert.deepEqual(facesFrom(out), []);
});

test('더 긴 숫자의 속을 전화번호로 보지 않음', () => {
  assert.deepEqual(secretsIn('6 512 2048 1024 4096 8'), []);
  assert.equal(secretsIn('(02) 123-4567 로')[0].kind, '전화번호');
});

test('"이름으로", "성명 또는" 의 뒷말은 이름이 아님', () => {
  assert.deepEqual(secretsIn('본인의 이름으로 저축'), []);
  assert.deepEqual(secretsIn('대표자의 성명 또는 소재지'), []);
});
