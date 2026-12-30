// 사진 용량 줄이기 도구의 계산 부분 검사: node --test tests/test_shrink_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/shrink/', import.meta.url);
const size = await import(new URL('js/size.js', TOOL));
const info = await import(new URL('js/info.js', TOOL));
const jobs = await import(new URL('js/jobs.js', TOOL));

/** 지어낸 사진 만들기: 픽셀 수와 화질로 용량이 정해짐 */
const pretend = (detail) => { const calls = []; const encode = async (w, h, q) => { calls.push([w, h, q]); return { size: Math.round(200 + w * h * detail * Math.exp((q - 92) / 24)) }; }; return { calls, encode }; };

test('어떤 사진이든 정한 용량 안에 들고, 너무 많이 줄이지 않음', async () => {
  for (const detail of [0.02, 0.1, 0.3, 0.8, 2]) for (const [width, height] of [[4032, 3024], [1080, 2340], [900, 700], [6000, 40]]) for (const limit of [2e6, 1e6, 5e5, 2e5, 1e5, 3e4]) {
    const { calls, encode } = pretend(detail);
    const got = await size.fitUnder({ width, height, limit }, encode);
    const at = `${detail} ${width}×${height} ${limit} → ${got.size}`;
    assert.ok(got.size <= limit && !got.over, at);
    if (got.quality < 90 || got.width < width) assert.ok(got.size > limit * 0.6, at);
    assert.ok(calls.length <= 8, `${at} ${calls.length}번`);
    assert.ok(got.quality >= 62, at);
  }
});

test('증명사진은 크기를 지키고, 안 되면 알림', async () => {
  const { encode } = pretend(1);
  const ok = await size.fitUnder({ width: 413, height: 531, limit: 1e5, fixed: true }, encode);
  assert.deepEqual([ok.width, ok.height, ok.over], [413, 531, false]);
  const no = await size.fitUnder({ width: 413, height: 531, limit: 5e3, fixed: true }, encode);
  assert.deepEqual([no.width, no.height, no.over], [413, 531, true]);
});

test('적은 용량 읽기', () => {
  for (const [text, want] of [['300', 300000], ['300KB', 300000], ['1.5MB', 1500000], ['1,5m', 1500000], ['200 kb 이하', 200000], ['', 0], ['가', 0], ['-5', 0]]) assert.equal(size.bytesOf(/^\d+$/.test(text) ? `${text}k` : text), want, text);
  assert.equal(jobs.limitOf({ limit: 'own', ownLimit: '300' }), 300000);
  assert.equal(jobs.limitOf({ limit: 'own', ownLimit: '1' }), null);
  assert.equal(jobs.limitOf({ limit: 'auto' }), 0);
  assert.equal(jobs.limitOf({ idLimit: '200' }), 200000);
});

test('새 크기는 비율을 지키고 키우지 않음', () => {
  assert.deepEqual(size.resized(4000, 3000, { by: 'width', to: 1000 }), { width: 1000, height: 750 });
  assert.deepEqual(size.resized(4000, 3000, { by: 'height', to: 300 }), { width: 400, height: 300 });
  assert.deepEqual(size.resized(3000, 4000, { by: 'long', to: 400 }), { width: 300, height: 400 });
  assert.deepEqual(size.resized(100, 100, { by: 'width', to: 9999 }), { width: 100, height: 100 });
  assert.deepEqual(size.resized(5000, 40, { by: 'width', to: 10 }), { width: 10, height: 1 });
  assert.deepEqual(size.resized(100, 100, { by: 'width', to: 0 }), { width: 100, height: 100 });
});

test('증명사진 자르기는 사진 밖으로 안 나가고 비율이 맞음', () => {
  for (const [w, h] of [[4000, 3000], [3000, 4000], [100, 2000]]) for (const zoom of [1, 2, 6]) for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) {
    const p = size.frame(w, h, 413 / 531, { x, y, zoom });
    assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= w + 0.01 && p.y + p.h <= h + 0.01);
    assert.ok(Math.abs(p.w / p.h - 413 / 531) < 1e-9);
  }
  for (const [name, { width, height }] of Object.entries(size.ID_SIZES)) if (width) { const [a, b] = /([\d.]+)×([\d.]+)cm/.exec(size.ID_SIZES[name].name).slice(1).map(Number); assert.ok(Math.abs(width - (a / 2.54) * 300) < 1 && Math.abs(height - (b / 2.54) * 300) <= 1, name); }
});

test('형식과 이름', () => {
  assert.equal(size.typeFor('keep', 'heic', false), 'jpg');
  assert.equal(size.typeFor('keep', 'gif', true), 'png');
  assert.equal(size.typeFor('keep', 'webp', true), 'webp');
  assert.equal(size.typeFor('png', 'jpg', false), 'png');
  assert.deepEqual(size.names([{ name: 'a.HEIC', type: 'jpg' }, { name: 'a.jpg', type: 'jpg' }, { name: '여행.2026.png', type: 'webp' }, { name: '.jpg', type: 'jpg' }]), ['a.jpg', 'a_2.jpg', '여행.2026.webp', '사진.jpg']);
});

test('찍은 정보: 방향만 고쳐서 옮기고, 인화 크기를 적음', () => {
  const tiff = Buffer.from('49492a0008000000010012010300010000000600000000000000', 'hex');
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, body.length + 2]);
  const jfif = Buffer.from('ffe000104a46494600010100000100010000', 'hex');
  const from = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8]), head, body, Buffer.from([0xff, 0xda, 0, 0])]));
  const piece = info.exifOf(from);
  assert.equal(piece[10 + 8 + 2 + 8], 1);
  assert.equal(from[2 + 10 + 8 + 2 + 8], 6); // 원래 것은 그대로
  const plain = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, Buffer.from([0xff, 0xda, 0, 0])]));
  assert.deepEqual(info.parts(info.withExif(plain, piece)).map((p) => p.mark), [0xe0, 0xe1]);
  assert.equal(info.exifOf(plain), null);
  assert.equal(new DataView(info.withDpi(plain, 300).buffer).getUint16(14), 300);
  assert.equal(info.exifOf(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1])), null);
});

test('고를 수 있는 칸이 모두 있고, 화면에 할 일이 모두 있음', () => {
  const app = fs.readFileSync(new URL('app.html', TOOL), 'utf8');
  for (const [name, job] of Object.entries(jobs.JOBS)) {
    assert.ok(app.includes(`data-job="${name}"`), name);
    for (const key of [...job.main, ...job.extra]) { assert.ok(jobs.FIELDS[key], key); assert.ok(key in job.start, `${name} ${key}`); }
    assert.ok('look' in job.start && 'type' in job.start, name);
  }
});

test('부품이 모두 있고 형식마다 만드는 것이 있음', () => {
  const worker = fs.readFileSync(new URL('js/worker.js', TOOL), 'utf8');
  for (const [, path] of worker.matchAll(/'(?:\.\.\/vendor\/)?([\w.-]+-\d+\.\d+\.\d+\/[\w.]+)'/g)) assert.ok(fs.existsSync(new URL(`vendor/${path}`, TOOL)), path);
  for (const type of Object.keys(size.TYPES)) assert.match(worker, new RegExp(`\\b${type}: async`));
});

test('화질을 그대로 두는 사진도 찍은 날·장소는 떼고, 눕혀 찍은 방향은 남김', () => {
  const piece = (mark, body) => [0xff, mark, 0, body.length + 2, ...body];
  const exif = (turn) => piece(0xe1, [69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 2, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 77, 77, 77, 77, 0, 0, 0, 0]);
  const photo = (turn) => Uint8Array.from([0xff, 0xd8, ...piece(0xe0, [74, 70, 73, 70, 0]), ...exif(turn), ...piece(0xe1, [104, 116, 116, 112]), ...piece(0xe2, [9]), ...piece(0xfe, [65]), ...piece(0xdb, [1, 2]), 0xff, 0xda, 5, 6]);
  assert.deepEqual(info.parts(info.bare(photo(1))).map((p) => p.mark), [0xe0, 0xe2, 0xdb]);
  const side = info.bare(photo(6));
  assert.deepEqual(info.parts(side).map((p) => p.mark), [0xe0, 0xe1, 0xe2, 0xdb]);
  assert.ok(!Buffer.from(side).includes(Buffer.from('MMMM')), '장소가 남음');
  const left = info.parts(side)[1];
  assert.equal(side[left.from + 28], 6);
  assert.deepEqual([...side.slice(-4)], [0xff, 0xda, 5, 6]);
  assert.ok(info.hasNotes(Buffer.from('RIFF....WEBPVP8X EXIF..')) && !info.hasNotes(Buffer.from('RIFF....WEBPVP8 ')));
});
