// 사진 표 도구의 계산 부분 (화면·모델 없이): 선 찾기, 칸 나누기, 귀퉁이, 합계 확인
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const tools = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const { doubtOdd, fillGrid, looseTable, ruledGrid, spaceOut, splitWide, totals } = await import(new URL('photo/js/grid.js', tools));
const { findCorners, hasEdges, linesOnly, mapping, movePoint } = await import(new URL('photo/js/image.js', tools));
const { lineTable } = await import(new URL('photo/js/lines.js', tools));
const { mostlyDark, smooth } = await import(new URL('photo/js/image.js', tools));
const { asNumber } = await import(new URL('pdf/js/text.js', tools));

/** 선 [x1, y1, x2, y2] 을 그은 그림 */
function ink(width, height, lines, thick = 2) {
  const data = new Uint8Array(width * height);
  for (const [x1, y1, x2, y2] of lines) for (let y = y1; y < y2 + thick; y++) for (let x = x1; x < x2 + thick; x++) data[y * width + x] = 1;
  return { data, width, height };
}
const piece = (text, x, y, step = 10, h = 16) => ({ text, sure: 0.99, x, y, w: text.length * step, h, xs: [...text].map((_, i) => x + step / 2 + i * step) });
const FRAME = [[20, 20, 380, 20], [20, 80, 380, 80], [20, 140, 380, 140], [20, 20, 20, 140], [200, 20, 200, 140], [380, 20, 380, 140]];
const BOX = { left: 15, top: 15, right: 390, bottom: 150 };

test('선이 있는 표: 줄·칸 수와 글자 자리', () => {
  const grid = ruledGrid(ink(400, 170, FRAME), BOX);
  assert.deepEqual([grid.rows.length - 1, grid.cols.length - 1], [2, 2]);
  const { table } = fillGrid(grid, [piece('품목', 40, 40), piece('금액', 220, 40), piece('우유', 40, 100), piece('2,980', 220, 100)]);
  assert.deepEqual(table.map((r) => r.map((c) => c.text)), [['품목', '금액'], ['우유', '2,980']]);
});

test("테두리와 떨어진 글자 획('ㅣ')은 표 선으로 보지 않음", () => {
  const withStroke = ink(400, 170, [...FRAME, [100, 26, 100, 74], [100, 86, 100, 134]]);
  const grid = ruledGrid(linesOnly(withStroke, BOX), BOX);
  assert.equal(grid.cols.length - 1, 2);
});

test('선이 없는 영수증: 벌어진 자리에서 칸을 나눔', () => {
  const rows = [['우유', '2,980', '5,960'], ['라면', '4,100', '4,100'], ['두부', '1,890', '5,670']];
  const { table } = looseTable(rows.flatMap((r, i) => r.map((t, c) => piece(t, 10 + c * 120, 10 + i * 30))));
  assert.deepEqual(table.map((r) => r.map((c) => c.text)), rows);
});

test('글자 간격이 넓은 인쇄체는 낱글자로 갈라지지 않음 (실제 영수증 TOTAL 91000)', () => {
  const wide = piece('TOTAL', 10, 10, 30);
  assert.deepEqual(splitWide(wide).map((p) => p.text), ['TOTAL']);
  const two = { ...piece('TOTAL91000', 10, 10, 30), xs: [25, 55, 85, 115, 145, 245, 275, 305, 335, 365] };
  assert.deepEqual(splitWide(two).map((p) => p.text), ['TOTAL', '91000']);
});

test('빠진 띄어쓰기는 살리되, 금액은 가르지 않음', () => {
  const blank = { data: new Uint8Array(200 * 40), width: 200 };
  const letters = (p) => { const data = new Uint8Array(blank.data); for (const x of p.xs) for (let y = p.y; y < p.y + p.h; y++) for (let d = -4; d <= 4; d++) data[y * 200 + x + d] = 1; return { data, width: 200 }; };
  const words = { ...piece('회원명단', 10, 10), xs: [15, 25, 42, 52] };
  assert.equal(spaceOut(words, letters(words)).text, '회원 명단');
  const money = { ...piece('7,000', 10, 10), xs: [15, 25, 42, 52, 62] };
  assert.equal(spaceOut(money, letters(money)).text, '7,000');
});

test('합계를 위 숫자와 견줌. 소계가 섞이면 판단하지 않음', () => {
  const rows = [['품목', '수량', '금액'], ['우유', '2', '5,960'], ['라면', '1', '4,100'], ['합계', '3', '10,000']];
  assert.deepEqual(totals(rows, asNumber), [{ name: '수량', sum: 3, written: 3 }, { name: '금액', sum: 10060, written: 10000 }]);
  assert.deepEqual(totals([...rows.slice(0, 3), ['소계', '3', '1'], ['합계', '3', '1']], asNumber), []);
});

test("말이 안 되는 금액은 자신 있게 읽었어도 의심 (12/29 방문자: 650 → '65', 89,000 → ',000' 이 흰 칸)", () => {
  const table = [['수량', '단가', '금액'], ['120', '65', '78,000'], ['15', '7,800', '117,000'], ['1', ',000', '89,000']].map((r) => r.map((text) => ({ text, sure: 0.99 })));
  doubtOdd(table, asNumber);
  assert.deepEqual(table.map((r) => r.map((c) => c.sure > 0)), [[true, true, true], [false, false, false], [true, true, true], [true, false, true]]);
});

test('귀퉁이: 기울어진 표를 찾고, 네모로 폈다가 되돌아옴', () => {
  const [w, h] = [400, 300];
  const gray = { data: new Uint8Array(w * h).fill(230), width: w, height: h };
  const q = [{ x: 60, y: 50 }, { x: 340, y: 70 }, { x: 330, y: 250 }, { x: 50, y: 230 }];
  q.forEach((a, i) => { const b = q[(i + 1) % 4]; for (let t = 0; t <= 600; t++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) gray.data[Math.round(a.y + ((b.y - a.y) * t) / 600 + dy) * w + Math.round(a.x + ((b.x - a.x) * t) / 600 + dx)] = 20; });
  const found = findCorners(gray);
  assert.equal(found.kind, 'table');
  found.corners.forEach((p, i) => assert.ok(Math.hypot(p.x - q[i].x, p.y - q[i].y) < 6, `${i}번 귀퉁이`));
  const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
  const p = movePoint(mapping(q, square), q[2]);
  assert.ok(Math.hypot(p.x - 100, p.y - 50) < 0.01);
});

test('양옆 테두리가 없고 선이 끊겨도, 나뭇결 위에서도 표를 찾음 (12/29 운영자 전화번호표 사진)', () => {
  const [w, h] = [400, 600];
  const data = new Uint8Array(w * h);
  const draw = (x1, y1, x2, y2) => { for (let t = 0; t <= 1200; t++) for (const d of [0, 1]) { const [x, y] = [Math.round(x1 + ((x2 - x1) * t) / 1200), Math.round(y1 + ((y2 - y1) * t) / 1200) + d]; if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = 1; } };
  for (let i = 0; i < 14; i++) { draw(0, i * 60, 78, i * 60 - 40); draw(322, i * 60, 400, i * 60 - 40); } // 비스듬한 나뭇결
  for (let r = 0; r <= 8; r++) { const y = 60 + r * 55; if (r === 3) { draw(80, y, 180, y + 5); draw(200, y + 6, 320, y + 12); } else draw(80, y, 320, y + 12); }
  draw(190, 65, 190, 505);
  const { corners } = lineTable({ data, width: w, height: h });
  [{ x: 80, y: 60 }, { x: 320, y: 72 }, { x: 320, y: 512 }, { x: 80, y: 500 }].forEach((p, i) => assert.ok(Math.hypot(p.x - corners[i].x, p.y - corners[i].y) < 8, `${i}번 귀퉁이 ${JSON.stringify(corners[i])}`));
});

test('양옆 테두리가 없는 표도 끝까지 칸으로 봄', () => {
  const grid = ruledGrid(ink(400, 170, FRAME.filter(([x1, , x2]) => x1 !== x2 || x1 === 200)), { left: 20, top: 15, right: 382, bottom: 150 });
  assert.equal(grid.cols.length - 1, 2);
});

test('휨 보정은 매끈한 곡선일 때만: 글자를 따라 뚝뚝 튀면 펴지 않음 (글자가 찢어짐)', () => {
  const curve = Array.from({ length: 300 }, (_, x) => 100 + 20 * Math.sin((x / 300) * Math.PI));
  assert.ok(smooth(curve).every((v, x) => Math.abs(v - curve[x]) < 1));
  assert.equal(smooth(curve.map((v, x) => (x % 100 > 60 ? v + 25 : v))), null);
});

test('종이를 쥔 손까지 한 덩어리로 잡힌 네모는 종이로 보지 않음', () => {
  const paper = ink(200, 200, [[50, 40, 150, 140]], 1);
  for (let y = 40; y <= 140; y++) for (let x = 50; x <= 150; x++) paper.data[y * 200 + x] = 1;
  const real = [{ x: 50, y: 40 }, { x: 150, y: 40 }, { x: 150, y: 140 }, { x: 50, y: 140 }];
  assert.ok(hasEdges(paper, real));
  assert.ok(!hasEdges(paper, [real[0], real[1], { x: 190, y: 190 }, { x: 50, y: 150 }]));
});

test('표 복사: 칸은 나뉘고, 전화번호·날짜는 글자로', async () => {
  const { asTable, asTabs } = await import(new URL('photo/js/copy.js', tools));
  const rows = [['이름', '연락처', '근무'], ['김<b>', '010-1234-5678', '09-18'], ['합', '1,200', '두\n줄']];
  assert.equal(asTabs(rows).split('\n')[1], '김<b>\t010-1234-5678\t09-18');
  const table = asTable(rows);
  assert.equal(table.split('mso-number-format').length - 1, 2);
  assert.match(table, /김&lt;b(&gt;|>)/);
  assert.match(table, /<td>1,200<\/td><td>두<br>줄<\/td>/);
});

test('지울 줄의 이름을 단추에 보여 줌', async () => {
  const js = readFileSync(new URL('photo/js/sheet.js', tools), 'utf8');
  const namesOf = new Function(`${js.match(/export function namesOf[\s\S]*?\n}/)[0].replace('export ', '')}; return namesOf;`)();
  const rows = [['회원 명단', ''], ['성명', '연락처'], ['황보라', '010']].map((r) => r.map((text) => ({ text })));
  assert.deepEqual(namesOf(rows, [2, 0]), ["'황보라'", "'성명'"]);
  assert.match(js, /at = null; \/\/ 고른 칸을 풀어 둠/); // 12/29 방문자: 안 지워진 줄 알고 한 번 더 눌러 다음 사람까지 지움
});

test('단추와 코드가 짝이 맞음', () => {
  const [app, js] = ['photo/app.html', 'photo/js/sheet.js'].map((f) => readFileSync(new URL(f, tools), 'utf8'));
  for (const [, name] of app.matchAll(/data-edit="(\w+)"/g)) assert.match(js, new RegExp(`\\b${name}:`));
});

test('검은 바탕 화면을 알아봄 (흰 종이를 어두운 책상에서 찍은 사진은 아님)', () => {
  const gray = (dark) => ({ data: Uint8Array.from({ length: 100 }, (_, i) => (i < dark ? 20 : 230)), width: 10, height: 10 });
  assert.equal(mostlyDark(gray(85)), true);
  assert.equal(mostlyDark(gray(40)), false);
});

test('숫자에 영문이 섞인 칸은 의심으로 표시: 35,50e', () => {
  const cells = ['35,50e', '12,e0e', '12,000', 'A4, 80g', 'e-mail'].map((text) => ({ text, sure: 0.99 }));
  assert.deepEqual(doubtOdd([cells], asNumber)[0].map((c) => c.sure), [0, 0, 0.99, 0.99, 0.99]);
});
