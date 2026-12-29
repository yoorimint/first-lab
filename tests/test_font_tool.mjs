// 손글씨 폰트 도구: 글자 나누기, 조립, TTF 파일, 종이 읽기
import assert from 'node:assert/strict';
import { test } from 'node:test';

const at = (name) => import(`../wordpress/themes/first-lab/tools/font/js/${name}.js`);
const { MORE, TO_WRITE, basics, compose, decompose, layout, modelOf } = await at('hangul');
const { split, boxOf } = await at('split');
const { buildFont, check } = await at('build');
const { outline } = await at('outline');
const { findLetters, readPaper } = await at('paper');
const { strokesOf } = await at('trace');
const { fit, wrap } = await at('card');

const written = (change = (p) => p, inOrder = true) => Object.fromEntries(TO_WRITE.map((c) => [c, { strokes: modelOf(c).map((s) => s.map(change)), inOrder }]));
const FONT = await buildFont(written(), { family: '시험 글씨', latin: 'Test' });

/** TTF 에서 필요한 것만 읽음 */
function readTtf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = {};
  for (let i = 0; i < v.getUint16(4); i += 1) { const p = 12 + i * 16; tables[String.fromCharCode(...bytes.slice(p, p + 4))] = { sum: v.getUint32(p + 4), at: v.getUint32(p + 8), size: v.getUint32(p + 12) }; }
  const map = tables.cmap.at + 12;
  const n = v.getUint16(map + 6) / 2;
  const glyphOf = (code) => {
    for (let i = 0; i < n; i += 1) {
      const [end, start] = [v.getUint16(map + 14 + i * 2), v.getUint16(map + 16 + n * 2 + i * 2)];
      if (code <= end) return code < start ? 0 : (code + v.getUint16(map + 16 + n * 4 + i * 2)) & 0xffff;
    }
    return 0;
  };
  const box = (id) => { const [a, b] = [0, 4].map((d) => v.getUint32(tables.loca.at + id * 4 + d)); return a === b ? null : [2, 4, 6, 8].map((d) => v.getInt16(tables.glyf.at + a + d)); };
  const advance = (id) => v.getUint16(tables.hmtx.at + id * 4);
  return { v, tables, glyphOf, box, advance, glyphs: v.getUint16(tables.maxp.at + 4) };
}

test('쓸 28자에 필요한 낱자가 모두 들어 있음', () => {
  assert.equal(new Set(TO_WRITE).size, 28);
  const [side, under, vowels, tails] = [new Set(), new Set(), new Set(), new Set()];
  for (const c of TO_WRITE) {
    const [cho, jung, jong] = decompose(c);
    ('ㅗㅛㅜㅠㅡ'.includes(jung) ? under : side).add(cho);
    vowels.add(jung);
    if (jong) tails.add(jong);
  }
  for (const set of [side, under]) assert.equal([...set].sort().join(''), 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ');
  assert.equal([...vowels].sort().join(''), 'ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ');
  assert.equal([...tails].sort().join(''), 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ');
});

test('글자 나누기와 합치기', () => {
  assert.deepEqual(decompose('값'), ['ㄱ', 'ㅏ', 'ㅄ']);
  assert.equal(compose('ㅃ', 'ㅞ', 'ㅀ'), '쀓');
  assert.deepEqual(basics('ㅙ'), ['ㅗ', 'ㅏ', 'ㅣ']);
  assert.deepEqual(layout('읽').map((r) => r.jamo), ['ㅇ', 'ㅣ', 'ㄺ']);
});

test('쓴 획을 제 낱자에 넣음: 차례를 알 때, 모를 때, 작게 치우쳐 썼을 때', () => {
  for (const c of TO_WRITE) {
    const model = modelOf(c);
    const small = model.map((s) => s.map(([x, y]) => [x * 0.55 + 60, y * 0.5 + 300]));
    for (const [strokes, inOrder] of [[model, true], [[...model].reverse(), false], [small, true]]) {
      const got = split(c, strokes, inOrder);
      const count = (jamo) => modelOf(c) && layout(c).flatMap((r) => r.parts).find(([j]) => j === jamo) && got.find((p) => p.jamo === jamo).strokes.length;
      for (const p of got) { assert.ok(p.strokes.length, `${c} 의 ${p.jamo} 가 비었음`); assert.equal(count(p.jamo), p.model.length, `${c} 의 ${p.jamo}`); }
    }
  }
});

test('빠뜨린 받침과 다른 글자는 알려 줌', () => {
  const only = modelOf('같').slice(0, 1);
  assert.ok(check('같', { strokes: only, inOrder: true }).odd || check('같', { strokes: only, inOrder: true }).missing.length);
  const seen = TO_WRITE.filter((c) => check(c, { strokes: modelOf(c), inOrder: true }).odd);
  assert.deepEqual(seen, [], '제대로 쓴 글자에 잔소리하지 않음');
  const wrong = TO_WRITE.filter((c, i) => { const r = check(c, { strokes: modelOf(TO_WRITE[(i + 9) % 28]), inOrder: true }); return r.odd || r.missing.length; });
  assert.ok(wrong.length >= 8, `다른 글자를 쓴 것을 알아본 수 ${wrong.length}`);
});

test('겹친 획은 한 윤곽으로, ㅇ 은 구멍이 있음', () => {
  assert.equal(outline([[[0, 0], [200, 0]], [[100, -100], [100, 100]]], 20).length, 1);
  const ring = Array.from({ length: 21 }, (_, i) => [100 * Math.cos((i / 20) * 2 * Math.PI), 100 * Math.sin((i / 20) * 2 * Math.PI)]);
  const loops = outline([ring], 20);
  assert.equal(loops.length, 2);
  const area = (loop) => loop.reduce((s, [x, y], i) => { const [a, b] = loop[(i + 1) % loop.length]; return s + x * b - a * y; }, 0);
  assert.ok(area(loops[0]) * area(loops[1]) < 0, '안팎이 반대로 돌아야 구멍이 뚫림');
});

test('폰트에 한글 11,172자와 낱자·부호가 다 있음', () => {
  const f = readTtf(FONT);
  for (let code = 0xac00; code <= 0xd7a3; code += 1) { const id = f.glyphOf(code); assert.ok(id > 0 && id < f.glyphs && f.box(id), String.fromCodePoint(code)); }
  for (const c of 'ㅋㅎㅠㅜㄳㅙ.,!?~-…()\'"“”:;/+=^♡') assert.ok(f.box(f.glyphOf(c.codePointAt(0))), c);
  assert.ok(f.advance(f.glyphOf(32)) > 200);
  assert.equal(f.glyphOf('A'.codePointAt(0)), 0, '안 쓴 영어는 비워 둬야 기본 글꼴로 나옴');
  assert.ok(FONT.length < 900000, `파일 크기 ${FONT.length}`);
});

test('파일 검사값이 맞음', () => {
  const f = readTtf(FONT);
  let sum = 0;
  for (let i = 0; i < FONT.length; i += 4) sum = (sum + f.v.getUint32(i)) >>> 0;
  assert.equal(sum, 0xb1b0afba);
  assert.deepEqual(Object.keys(f.tables), ['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post']);
  assert.equal(f.tables['OS/2'].size, 96);
});

test('작게 써도, 좁게 써도 획이 겹쳐 다른 글자로 보이지 않음 (세 → 서)', async () => {
  const f = readTtf(await buildFont(written(([x, y]) => [x * 0.55 + 20, y * 0.7 + 40]), { family: 'a' }));
  const width = (c) => { const b = f.box(f.glyphOf(c.codePointAt(0))); return b[2] - b[0]; };
  assert.ok(width('세') > width('서') + 40, `${width('세')} ${width('서')}`);
  const tall = (c) => { const b = f.box(f.glyphOf(c.codePointAt(0))); return b[3] - b[1]; };
  assert.ok(tall('같') > 780, '작게 쓴 글씨도 칸에 맞게 키움');
});

test("'과'에는 '고'에 쓰는 ㄱ 이 들어감 (좌로 보이지 않게)", async () => {
  const w = written();
  w['곧'] = { strokes: [[[250, 90], [700, 80], [700, 300]], ...modelOf('곧').slice(1)], inOrder: true }; // 다리가 곧은 ㄱ
  w['같'] = { strokes: [[[110, 130], [520, 110], [110, 470]], ...modelOf('같').slice(1)], inOrder: true }; // 다리가 비스듬한 ㄱ
  const f = readTtf(await buildFont(w, { family: 'a' }));
  const first = (c) => f.v.getUint16(f.tables.glyf.at + f.v.getUint32(f.tables.loca.at + f.glyphOf(c.codePointAt(0)) * 4) + 12);
  const bent = (c) => { const b = f.box(first(c)); return (b[2] - b[0]) / (b[3] - b[1]); };
  assert.ok(first('과') !== first('가'));
  assert.ok(bent('과') > 1, '납작한 ㄱ');
});

test("ㅜ 의 다리를 길게 써도 '국'의 받침을 뚫지 않음", async () => {
  const w = written();
  const long = modelOf('춤');
  const leg = long.findIndex((s) => s.length === 2 && s[0][0] === s[1][0]); // ㅜ 의 세로획
  long[leg] = [long[leg][0], [long[leg][1][0], long[leg][1][1] + 90]];
  w['춤'] = { strokes: long, inOrder: true };
  const f = readTtf(await buildFont(w, { family: 'a' }));
  const at = f.tables.glyf.at + f.v.getUint32(f.tables.loca.at + f.glyphOf('국'.codePointAt(0)) * 4) + 10;
  const [, vowel, last] = [0, 1, 2].map((i) => f.box(f.v.getUint16(at + i * 8 + 2)));
  assert.ok(vowel[1] - last[3] >= 30, `모음 아래 ${vowel[1]}, 받침 위 ${last[3]}`);
});

test('이름이 다르면 폰트 안의 영문 이름도 다름 (둘 다 설치할 수 있게)', async () => {
  const latin = async (family) => Buffer.from(await buildFont(written(), { family })).toString('latin1').replaceAll('\0', '').match(/MyHandwriting \w+/)[0];
  assert.notEqual(await latin('할머니체'), await latin('엄마체'));
});

test('더 쓴 숫자는 그대로 들어감', async () => {
  const f = readTtf(await buildFont({ ...written(), 7: { strokes: [[[300, 200], [650, 200], [450, 830]]], inOrder: true } }, { family: 'a' }));
  assert.ok(f.box(f.glyphOf(55))[3] > 600);
  assert.equal(MORE.digit.list.length + MORE.small.list.length + MORE.big.list.length, 62);
});

/** 28자를 종이에 쓴 사진처럼 점으로 찍음 */
function paper({ skip = -1, line = false } = {}) {
  const [width, height, cell] = [1400, 820, 150];
  const data = new Uint8ClampedArray(width * height * 4).fill(235);
  const dot = (x, y) => { for (let j = -3; j <= 3; j += 1) for (let i = -3; i <= 3; i += 1) if (i * i + j * j < 12) { const p = (Math.round(y + j) * width + Math.round(x + i)) * 4; data[p] = data[p + 1] = data[p + 2] = 40; } };
  TO_WRITE.forEach((c, n) => {
    if (n === skip) return;
    const [ox, oy] = [40 + (n % 7) * 192 + ((n * 7) % 11), 20 + Math.floor(n / 7) * 200 + ((n * 5) % 9)];
    for (const s of modelOf(c)) for (let i = 1; i < s.length; i += 1) for (let t = 0; t <= 1; t += 0.02) dot(ox + ((s[i - 1][0] * (1 - t) + s[i][0] * t) / 1000) * cell, oy + ((s[i - 1][1] * (1 - t) + s[i][1] * t) / 1000) * cell);
  });
  if (line) for (let x = 5; x < width - 5; x += 0.5) dot(x, 805);
  return { data, width, height };
}

test('종이에 쓴 28자를 찾아 나눔', () => {
  for (const image of [paper(), paper({ line: true })]) {
    const got = readPaper(image, TO_WRITE);
    assert.equal(Object.keys(got.letters).length, 28);
    const bad = TO_WRITE.filter((c) => { const r = check(c, got.letters[c]); return r.odd || r.missing.length; });
    assert.ok(bad.length <= 1, bad.join(''));
    assert.ok(got.pen > 12 && got.pen < 30, `펜 ${got.pen}`);
  }
});

test('글자가 모자란 종이는 못 읽는다고 함', () => {
  assert.equal(findLetters({ data: new Uint8Array(100 * 100), width: 100, height: 100 }, 28), null);
});

test('굵은 획에서 가운데 줄만 남김', () => {
  const [w, h] = [60, 40];
  const mask = new Uint8Array(w * h);
  for (let y = 15; y < 23; y += 1) for (let x = 8; x < 52; x += 1) mask[y * w + x] = 1;
  const { strokes, pen } = strokesOf(mask, w, h);
  assert.equal(strokes.length, 1);
  const b = boxOf(strokes[0]);
  assert.ok(b[2] - b[0] > 30 && b[3] - b[1] < 5);
  assert.ok(pen > 3 && pen < 6);
});

test('편지 사진의 줄 나누기', () => {
  const lines = wrap('하나 둘셋 넷\n다섯', 5, (t) => [...t].length);
  assert.deepEqual(lines, ['하나 둘셋', '넷', '다섯']);
  assert.deepEqual(wrap('가나다라마바사', 3, (t) => [...t].length), ['가나다', '라마바', '사']);
});

test('사진의 글씨는 칸에 꽉 차게, 넘치지는 않게', () => {
  const measure = (t, size) => [...t].length * size * 0.8;
  const short = fit('생일 축하해', 900, 900, measure);
  assert.ok(short.size >= 200, `${short.size}`);
  const long = fit('가나다 라마바 '.repeat(40), 900, 900, measure);
  assert.ok(long.lines.length * long.size * 1.5 <= 900 || long.size <= 44);
  assert.deepEqual(fit('아주아주긴낱말하나', 900, 900, measure).lines, ['아주아주긴낱말하나'], '낱말이 잘리지 않게 줄임');
});

test('사진 카드: 가장 작은 글씨로도 안 들어가면 말없이 자르지 않고 알림', () => {
  const measure = (t, size) => [...t].length * size;
  assert.equal(fit('짧은 글', 1000, 1000, measure).over, false);
  const long = fit('가나다 라마바 '.repeat(100), 1000, 1000, measure, [260, 32]);
  assert.deepEqual([long.size <= 32, long.over], [true, true]);
});
