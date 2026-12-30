// 압축 풀기 도구의 계산 검사 (실제로 풀고 만드는 것은 브라우저가 있어야 해서 automation/unzip_walk.cjs 로)
import assert from 'node:assert/strict';
import test from 'node:test';

const { flatNames, folders, gather, isArchive, kindOf, pack, packNames, riskOf, safePath, soleFolder, splitOf, stemOf, unique } = await import(new URL('../wordpress/themes/first-lab/tools/unzip/js/plan.js', import.meta.url));
const file = (name, size = 1) => ({ name, size });
const names = (set) => set.files.map((f) => f.name);

test('첫 글자로 종류를 앎: 이름이 틀려도', () => {
  assert.equal(kindOf([0x50, 0x4b, 3, 4], 'a.alz'), 'zip');
  assert.equal(kindOf([0x41, 0x4c, 0x5a, 1], 'a.zip'), 'alz');
  assert.equal(kindOf([0x45, 0x47, 0x47, 0x41]), 'egg');
  assert.equal(kindOf([1, 2, 3], 'b.tar.gz'), 'other');
  assert.equal(kindOf([1, 2, 3], '글.txt'), null);
  assert.ok(isArchive('속.zip') && !isArchive('문서.docx') && !isArchive('사진.png'));
});

test('나뉜 압축: 순서를 섞어도 한 묶음, 빠진 조각을 짚음', () => {
  const kinds = [
    ['a.7z.001', 'a.7z.002', 'a.7z.003'], ['a.zip.001', 'a.zip.002', 'a.zip.003'], ['a.part1.rar', 'a.part2.rar', 'a.part3.rar'], ['a.part01.rar', 'a.part02.rar', 'a.part03.rar'],
    ['a.alz', 'a.a00', 'a.a01'], ['a.rar', 'a.r00', 'a.r01'], ['a.vol1.egg', 'a.vol2.egg', 'a.vol3.egg'], ['a.z01', 'a.z02', 'a.zip'],
  ];
  for (const list of kinds) {
    const whole = gather([list[2], list[0], list[1]].map((n) => file(n)));
    assert.equal(whole.length, 1, list.join());
    assert.deepEqual(names(whole[0]), list);
    assert.equal(whole[0].missing, null, list.join());
    for (const lost of list[0].endsWith('.z01') ? [0] : [0, 1]) assert.ok(gather(list.filter((_, i) => i !== lost).map((n) => file(n)))[0].missing, `${list.join()} 에서 ${list[lost]}`);
  }
  // .z02 가 빠졌거나 맨 끝 조각이 빠진 것은 이름만으로는 모름 → 열어 보고 앎 (unzip_walk splits)
  assert.equal(gather([file('a.zip'), file('b.zip')]).length, 2);
  assert.equal(gather([file('a.alz')])[0].missing, null);
  assert.equal(splitOf('2024.12.31 보고서.zip'), null);
});

test('이름: 어디에 풀어도 밖으로 못 나가고 윈도우에서도 열림', () => {
  for (const [from, to] of [['../../a.txt', 'a.txt'], ['/etc/passwd', 'etc/passwd'], ['C:\\윈도우\\a.txt', 'C_/윈도우/a.txt'], ['con', '_con'], ['aux.txt', '_aux.txt'], ['콘서트.txt', '콘서트.txt'], ['a?.txt', 'a_.txt'], ['폴더. /b.', '폴더/b'], ['..', '이름 없음']]) assert.equal(safePath(from), to);
  assert.deepEqual(unique(['a.txt', 'A.txt', 'b/a.txt', 'a.txt', 'a (2).txt']), ['a.txt', 'A (2).txt', 'b/a.txt', 'a (3).txt', 'a (2) (2).txt']);
  for (const [name, stem] of [['a.zip', 'a'], ['a.tar.gz', 'a'], ['a.part1.rar', 'a'], ['a.vol1.egg', 'a'], ['a.7z.001', 'a'], ['2024.12.31 보고서.alz', '2024.12.31 보고서']]) assert.equal(stemOf(name), stem);
});

test('문서인 척하는 실행 파일만 붉게', () => {
  for (const name of ['견적서.pdf.exe', '사진.jpg      .scr', '이력서.hwp.lnk', `계약서${' '.repeat(30)}.exe`]) assert.equal(riskOf(name), 'posing', name);
  assert.equal(riskOf('설치.exe'), 'run');
  for (const name of ['견적서.pdf', 'app.json', '보고서.v2.docx', 'com.txt']) assert.equal(riskOf(name), null, name);
});

test('나눠 담기: 빠짐·겹침 없이 정한 크기 안쪽', () => {
  for (const limit of [10e6, 25e6]) for (const sizes of [[6e6, 6e6, 3e6, 12e6], Array.from({ length: 300 }, (_, i) => (i * 7919) % 900000), [1], [30e6, 1]]) {
    const files = sizes.map((size, i) => file(`${i}`, size));
    const groups = pack(files, limit);
    assert.deepEqual(groups.flat().map((f) => f.name).sort(), files.map((f) => f.name).sort());
    for (const g of groups) assert.ok(g.length === 1 || g.reduce((n, f) => n + f.size, 0) < limit);
  }
  assert.equal(pack([file('a', 1e9)], 0).length, 1);
  assert.deepEqual(packNames('자료', 2, 'zip'), ['자료_1.zip', '자료_2.zip']);
  assert.deepEqual(packNames('자료', 1, '7z'), ['자료.7z']);
});

test('폴더별로 묶고 사람 눈의 차례로', () => {
  const list = folders(['10.jpg', '2.jpg', '나/1.txt', '가/1.txt'].map((path) => ({ path })));
  assert.deepEqual(list.map((g) => g.folder), ['', '가', '나']);
  assert.deepEqual(list[0].files.map((f) => f.path), ['2.jpg', '10.jpg']);
  assert.equal(soleFolder(['가/1', '가/나/2']), '가');
  assert.equal(soleFolder(['가/1', '2']), null);
});

test('폴더 없이 받는 이름: 겹치는 것만 폴더 이름을 붙임', () => {
  assert.deepEqual(flatNames(['가/a.jpg', '나/A.jpg', '나/b.jpg']), ['가_a.jpg', '나_A.jpg', 'b.jpg']);
  assert.deepEqual(flatNames(['가/a.jpg', '나/b.jpg'], true), ['가_a.jpg', '나_b.jpg']);
  assert.equal(new Set(flatNames(['가/a.jpg', '나/a.jpg', '가_a.jpg'])).size, 3);
});
