// 파일 이름·사진 정리 도구의 계산 검사: node --test tests/test_files_tool.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync as run } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const at = (f) => new URL(`../wordpress/themes/first-lab/tools/files/js/${f}`, import.meta.url);
const N = await import(at('names.js')); const W = await import(at('when.js')); const Z = await import(at('zip.js')); const H = await import(at('hangul.js'));
/** 검사에 쓰는 작은 진짜 파일: 찍은 날이 적힌 사진 셋, 없는 사진, 영상, 이름이 깨진 압축 파일 */
const FILES = {
  'a.jpg': '/9j/4AAQSkZJRgABAQAAAQABAAD/4QBoRXhpZgAATU0AKgAAAAgAAgEyAAIAAAAUAAAAJodpAAQAAAABAAAAOgAAAAAyMDIwOjAyOjAyIDAyOjAyOjAyAAABkAMAAgAAABQAAABMAAAAADIwMTk6MDU6MDYgMDc6MDg6MDkA/9sAQwAoHB4jHhkoIyEjLSsoMDxkQTw3Nzx7WF1JZJGAmZaPgIyKoLTmw6Cq2q2KjMj/y9ru9f///5vB////+v/m/f/4/9sAQwErLS08NTx2QUF2+KWMpfj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4/8AAEQgACAAIAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8Aq0UUVznsH//Z',
  'a.webp': 'UklGRq4AAABXRUJQVlA4WAoAAAAIAAAABwAABwAAVlA4ICgAAACQAQCdASoIAAgABUB8JaACdLoAA5gA/ujXHXlPibb/5mj9JvpN5gAARVhJRmAAAABNTQAqAAAACAACATIAAgAAABQAAAAmh2kABAAAAAEAAAA6AAAAADIwMjA6MDI6MDIgMDI6MDI6MDIAAAGQAwACAAAAFAAAAEwAAAAAMjAxOTowNTowNiAwNzowODowOQA=',
  'a.png': 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAYGVYSWZNTQAqAAAACAACATIAAgAAABQAAAAmh2kABAAAAAEAAAA6AAAAADIwMjA6MDI6MDIgMDI6MDI6MDIAAAGQAwACAAAAFAAAAEwAAAAAMjAxOTowNTowNiAwNzowODowOQDo/3/YAAAAEklEQVR4nGP8z4AdMOEQH6QSAM1BAQ/oQeJvAAAAAElFTkSuQmCC',
  'no.jpg': '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDACgcHiMeGSgjISMtKygwPGRBPDc3PHtYXUlkkYCZlo+AjIqgtObDoKrarYqMyP/L2u71////m8H////6/+b9//j/2wBDASstLTw1PHZBQXb4pYyl+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCrRRRXOewf/9k=',
  'm.mp4': 'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMVbW9vdgAAAGxtdmhkAAAAANxmGz/cZhs/AAAD6AAAACgAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAj90cmFrAAAAXHRraGQAAAAD3GYbP9xmGz8AAAABAAAAAAAAACgAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAAoAAAAAAABAAAAAAG3bWRpYQAAACBtZGhkAAAAANxmGz/cZhs/AAAyAAAAAgBVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAMg8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAinoAAIp6AAAABhzdHRzAAAAAAAAAAEAAAABAAACAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALFAAAAAQAAABRzdGNvAAAAAAAAAAEAAANFAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAAs1tZGF0AAACrgYF//+q3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTEgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDExMyBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0zIGJfcHlyYW1pZD0yIGJfYWRhcHQ9MSBiX2JpYXM9MCBkaXJlY3Q9MSB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTI1IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAD2WIhAAr//72c3wKa22xgQ==',
  'b.zip': 'UEsDBBQAAAgIAAAAIQCOPu7IEAAAANwFAAAVAAAAua68rS/H0bHbILDfwPu8rS54bHN4e7Wh4dUoGkWjaBSNouGFAFBLAwQUAAAICAAAACEA7AeXrQUAAAADAAAAIwAAAOGEhuGFouGGqOGEi+GFpuGEieGFpSDhhIvhhanhhqsudHh0e900AwBQSwMEFAAACAgAAAAhAG/fuQYDAAAAAQAAAAkAAABwbGFpbi50eHRLBgBQSwECFAMUAAAICAAAACEAjj7uyBAAAADcBQAAFQAAAAAAAAAAAAAAgAEAAAAAua68rS/H0bHbILDfwPu8rS54bHN4UEsBAhQDFAAACAgAAAAhAOwHl60FAAAAAwAAACMAAAAAAAAAAAAAAIABQwAAAOGEhuGFouGGqOGEi+GFpuGEieGFpSDhhIvhhanhhqsudHh0UEsBAhQDFAAACAgAAAAhAG/fuQYDAAAAAQAAAAkAAAAAAAAAAAAAAIABiQAAAHBsYWluLnR4dFBLBQYAAAAAAwADAMsAAACzAAAAAAA=',
};
const file = (name) => new File([Buffer.from(FILES[name], 'base64')], name);
const it = (name, more = {}) => ({ name, folder: '', size: 1, time: 0, ...more });
const go = (names, ...rules) => N.settle(N.rename(names.map((n) => (typeof n === 'string' ? it(n) : n)), rules)).map((x) => x.name);

test('규칙마다', () => {
  assert.deepEqual(go(['b.jpg', 'a.jpg'], { kind: 'number', word: '제주' }), ['제주_01.jpg', '제주_02.jpg']);
  assert.deepEqual(go(['a.jpg', 'b.jpg'], { kind: 'number', word: '제주(###) 사진', from: '8' }), ['제주(008) 사진.jpg', '제주(009) 사진.jpg']);
  assert.deepEqual(go(['a.jpg', 'b.jpg'], { kind: 'number', word: '제주여행', look: ' 01', from: '1' }), ['제주여행 01.jpg', '제주여행 02.jpg']);
  assert.deepEqual(go(['a.jpg'], { kind: 'number', word: '가', from: '001' }), ['가_001.jpg'], '시작 번호의 자릿수를 따름');
  assert.deepEqual(go(['a.jpg'], { kind: 'number', word: ' ' }), ['a.jpg'], '이름을 안 적으면 그대로');
  const taken = (name, day) => it(name, { date: { y: 2025, m: 12, d: day, at: Date.UTC(2025, 11, day) } });
  assert.deepEqual(go([taken('b.jpg', 24), taken('a.jpg', 24), taken('a.mov', 24), taken('c.jpg', 25), '메모.txt'], { kind: 'taken' }), ['2025-12-24_002.jpg', '2025-12-24_001.jpg', '2025-12-24_001.mov', '2025-12-25_001.jpg', '메모.txt'], '날마다 1번부터, 날짜를 모르면 그대로');
  assert.deepEqual(go(['2025-12-24_1.jpg', '2025-12-24_12.jpg', '20260101_010101.jpg', '7.jpg'], { kind: 'pad', digits: '3' }), ['2025-12-24_001.jpg', '2025-12-24_012.jpg', '20260101_010101.jpg', '007.jpg'], '날짜는 자릿수를 안 맞춤');
  assert.deepEqual(go(['IMG_1.HEIC', 'IMG_1.MOV', 'IMG_2.HEIC'], { kind: 'number', word: 'x' }), ['x_01.HEIC', 'x_01.MOV', 'x_02.HEIC'], '라이브 포토 짝은 같은 번호');
  assert.deepEqual(go(['견적서(최종).xlsx', 'a$1.txt'], { kind: 'swap', find: '(최종)', put: '$&' }), ['견적서$&.xlsx', 'a$1.txt']);
  assert.deepEqual(go(['보고서.docx'], { kind: 'add', front: '[제출] ', back: ' v2' }), ['[제출] 보고서 v2.docx']);
  assert.deepEqual(go(['회의 1.mp4', '회의 10.mp4', '강의2-3.mp4', '강의10-12.mp4'], { kind: 'pad' }), ['회의 01.mp4', '회의 10.mp4', '강의02-03.mp4', '강의10-12.mp4']);
  assert.deepEqual(go(['계약서 (1).pdf', '계약서 - 복사본.pdf', '2026 (3월) 표.pdf'], { kind: 'trim', what: 'copy' }), ['계약서.pdf', '계약서 (2).pdf', '2026 (3월) 표.pdf']);
  assert.deepEqual(go(['a.jpg'], { kind: 'add', front: '가' }, { kind: 'swap', find: '가a', put: '끝' }), ['끝.jpg'], '차례로');
});
test('이름 순서', () => {
  const sorted = ['사진 (1).jpg', '회의 10.hwp', '사진.jpg', '회의 2.hwp'].map((n) => it(n)).sort(N.ORDERS.name[1]).map((x) => x.name);
  assert.deepEqual(sorted, ['사진.jpg', '사진 (1).jpg', '회의 2.hwp', '회의 10.hwp']);
});
test('쓸 수 없는 이름과 겹치는 이름', () => {
  assert.deepEqual(go(['5강 최종 (1).pdf', '5강 최종.pdf'], { kind: 'swap', find: ' 최종', put: '' }, { kind: 'trim', what: 'copy' }), ['5강 (2).pdf', '5강.pdf'], '원래 파일이 깔끔한 이름을 가짐');
  assert.deepEqual(go(['a.txt', 'b.txt'], { kind: 'swap', find: 'b', put: 'A' }), ['a.txt', 'A (2).txt'], '대소문자만 달라도 겹침');
  assert.equal(N.clean('a/b:c?  .'), 'a_b_c_'); assert.equal(N.clean('CON'), 'CON_');
  assert.ok(new TextEncoder().encode(N.clean('가'.repeat(300), '.jpg')).length <= 240);
  assert.deepEqual(go(['a.txt'], { kind: 'swap', find: 'a', put: '' }), ['a.txt'], '이름이 비면 그대로');
  assert.deepEqual(N.parts('1.2차 견적'), ['1.2차 견적', '']); assert.deepEqual(N.parts('.env'), ['.env', '']);
  assert.equal(N.settle([{ item: it('a.jpg'), stem: 'b', ext: '.jpg', folder: '' }], new Set(['/B.jpg']))[0].name, 'b (2).jpg');
});
test('엑셀 목록대로', () => {
  const files = ['1.jpg', '2.jpg', '3.png'].map((n) => it(n));
  const pair = N.byList(files, '지금 이름\t새 이름\n1.jpg\t김철수\r\n3\t박영희.png\n9.jpg\t없음\n');
  assert.deepEqual(N.settle(pair.list).map((x) => x.name), ['김철수.jpg', '2.jpg', '박영희.png']); assert.deepEqual(pair.missed, ['9.jpg']);
  assert.deepEqual(N.settle(N.byList(files, '가\n나.jpg\n다\n라').list).map((x) => x.name), ['가.jpg', '나.jpg', '다.png']);
});
test('날짜 읽기', () => {
  const s = (d) => d && [d.y, d.m, d.d, d.h, d.mi, d.s].filter((x) => x !== undefined).join(' ');
  for (const [name, want] of [['20260103_143005.jpg', '2026 1 3 14 30 5'], ['IMG_20251231_235959_1.jpg', '2025 12 31 23 59 59'], ['KakaoTalk_20240103_123456789.jpg', '2024 1 3 12 34 56'], ['KakaoTalk_Photo_2024-01-03-12-34-56 001.jpeg', '2024 1 3 12 34 56'], ['Screenshot_20240103-091500_Chrome.png', '2024 1 3 9 15 0'], ['스크린샷 2024-01-03 오후 3.12.45.png', '2024 1 3 15 12 45'], ['Screenshot 2024-01-03 at 12.05.10 AM.png', '2024 1 3 0 5 10'], ['IMG-20240103-WA0001.jpg', '2024 1 3'], ['2024년 1월 3일 회의.mp4', '2024 1 3'], ['견적 010-2024-0103.pdf', ''], ['20261399.jpg', ''], ['상품 12345678901.jpg', ''], ['보고서.pdf', ''], ['2024.01.03 회의록.hwp', '2024 1 3']]) assert.equal(s(W.fromName(name)) ?? '', want, name);
  assert.equal(W.fromName('1704246123456.jpg').y, 2024);
});
test('파일 속 날짜', async () => {
  for (const n of ['a.jpg', 'a.webp', 'a.png']) { const d = await W.whenTaken(file(n)); assert.deepEqual([d?.y, d?.m, d?.d, d?.h, d?.from], [2019, 5, 6, 7, 'inside'], n); }
  assert.equal(await W.whenTaken(file('no.jpg')), null);
  assert.equal((await W.whenTaken(file('m.mp4'))).at, Date.UTC(2021, 2, 4, 5, 6, 7));
  assert.equal((await W.whenTaken(new File(['x'], '20240103.mp4'))).y, 2024);
});
test('묶음과 이름 고친 묶음', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'z-'));
  const [blob] = await Z.bundles([{ path: '2026년/한글 이름.txt', file: new File(['안녕'], 'a') }, { path: 'b.bin', file: new File([new Uint8Array(70000).fill(7)], 'b') }, { path: 'empty', file: new File([], 'c') }]);
  writeFileSync(`${dir}/a.zip`, Buffer.from(await blob.arrayBuffer()));
  const py = (code) => run('python3', ['-c', `import zipfile,sys,unicodedata\n${code}`], { cwd: dir }).toString().trim();
  assert.equal(py("z=zipfile.ZipFile('a.zip');print(z.testzip(),[ (i.filename,i.file_size) for i in z.infolist()],z.read('2026년/한글 이름.txt').decode())"), "None [('2026년/한글 이름.txt', 6), ('b.bin', 70000), ('empty', 0)] 안녕");
  const b = file('b.zip');
  const list = (await Z.listZip(b)).map((e) => ({ ...e, name: H.zipName(e.bytes, e.flags) }));
  writeFileSync(`${dir}/c.zip`, Buffer.from(await (await Z.rezip(b, list)).arrayBuffer()));
  assert.equal(py("z=zipfile.ZipFile('c.zip');print(z.testzip(),z.namelist(),len(z.read('문서/한글 견적서.xlsx')))"), "None ['문서/한글 견적서.xlsx', '맥에서 온.txt', 'plain.txt'] 1500");
});
test('깨진 이름 되살리기', () => {
  assert.equal(H.mend('한글 문서.hwp'.normalize('NFD')), '한글 문서.hwp');
  assert.equal(H.spell('견적 값.txt'.normalize('NFD')), 'ㄱㅕㄴㅈㅓㄱ ㄱㅏㅄ.txt');
  const garble = (text, to, from) => new TextDecoder(from).decode(Buffer.from(run('python3', ['-c', `import sys;sys.stdout.buffer.write(${JSON.stringify(text)}.encode('${to}'))`])));
  assert.equal(H.mend(garble('견적서 최종', 'cp949', 'windows-1252')), '견적서 최종');
  assert.equal(H.mend(garble('견적서 최종', 'utf-8', 'windows-1252')), '견적서 최종');
  for (const fine of ['한글 문서.hwp', 'café menu.txt', 'Ärger.pdf', '日本語.txt', 'résumé.docx', 'plain.txt', '★중요★.txt', '견적서①.xlsx', '東京旅行.jpg']) assert.equal(H.mend(fine), fine.normalize('NFC'), fine);
});

test('어떤 이름에 어떤 방법을 이어 붙여도 겹치거나 못 쓰는 이름이 안 나옴', () => {
  const names = ['a.jpg', 'A.JPG', 'a (1).jpg', 'a - 복사본.jpg', '회의 1.hwp', '회의 10.hwp', '한글.txt'.normalize('NFD'), '한글.txt', '[공지] (1).pdf', '...txt', '.env', '확장자 없음', '1.2차 견적', '사진.tar.gz', '가'.repeat(80), `${'나'.repeat(76)}.jpeg`, '  앞 빈칸.txt', '👨‍👩‍👧 가족.png', 'CON.txt', '20260101_010101.jpg', 'IMG_1.HEIC', 'IMG_1.MOV', '1.jpg', '2.jpg', '10.jpg', '%20.txt', '$&.txt', '___.txt', '(1).txt', '2026.txt'];
  const items = names.map((name, i) => it(name, { folder: i % 7 ? '' : '안/쪽', time: 1.7e12 + i * 1e9, date: i % 3 ? W.fromName('20260203_040506.jpg') : null }));
  const rules = [...['', '여행', '###번', 'a/b:c', ' '].flatMap((word) => Object.keys(N.LOOKS).map((look) => ({ kind: 'number', word, look, from: '0' }))), ...Object.keys(N.LOOKS).map((look) => ({ kind: 'taken', look })), ...[['a', ''], ['.', '-'], ['한글', '가나'], ['(', '['], ['1', '1\u0000/']].map(([find, put]) => ({ kind: 'swap', find, put })), { kind: 'add', front: '..', back: ' . ' }, { kind: 'add', front: '아주 긴 말 '.repeat(20), back: '' },
    ...Object.keys(N.DAYS).flatMap((shape) => ['front', 'back', 'only'].flatMap((where) => ['taken', 'edit'].map((what) => ({ kind: 'day', shape, where, what })))), ...[0, 2, 4].map((digits) => ({ kind: 'pad', digits })), ...Object.keys(N.TRIMS).map((what) => ({ kind: 'trim', what }))];
  const look = (plan, label) => {
    assert.equal(plan.length, items.length, label);
    assert.equal(new Set(plan.map((p) => `${p.folder}/${p.name}`.normalize('NFC').toLowerCase())).size, items.length, `${label}: 이름이 겹침`);
    for (const { name, item, changed } of plan) {
      assert.ok(name.endsWith(N.parts(item.name)[1]), `${label}: 확장자가 바뀜 ${item.name} → ${name}`);
      if (changed && name !== item.name) assert.ok(name && !/[\\/:*?"<>|\u0000-\u001f]|[. ]$|^ /.test(name) && Buffer.byteLength(name) <= 255, `${label}: 못 쓰는 이름 ${JSON.stringify(name)}`);
    }
  };
  for (const a of rules) { look(N.settle(N.rename(items, [a])), JSON.stringify(a)); for (const b of rules) look(N.settle(N.rename(items, [a, b])), JSON.stringify([a, b])); }
  for (const folder of Object.keys(N.FOLDERS)) for (const shape of ['', ...Object.keys(N.DAYS)]) for (const loose of [false, true]) look(N.settle(N.byDate(items, { folder, shape, loose })), `${folder} ${shape} ${loose}`);
  for (const text of ['', 'a\nb\nc', 'a.jpg\t가\nA.JPG\t가', '1.jpg\t2\n2.jpg\t1', 'x\ty\tz\n\t\n"따옴표"\t"셀"']) look(N.settle(N.byList(items, text).list), text);
});

/* ---------- 폴더에서 바로 바꾸기: 가짜 폴더. 진짜처럼 있는 파일 위로 옮기면 말없이 덮어씀 ---------- */
function fakeFolder(name, trouble) {
  const kids = new Map();
  const at = (title) => title.normalize('NFC').toLowerCase(); // 윈도우처럼 대소문자를 안 가림
  const missing = () => { throw new DOMException('없음', 'NotFoundError'); };
  return {
    kind: 'directory', name, kids,
    async getFileHandle(title) { const kid = kids.get(at(title)); return kid?.kind === 'file' ? kid : missing(); },
    async getDirectoryHandle(title, { create = false } = {}) { const kid = kids.get(at(title)); if (kid) return kid; if (!create) missing(); const dir = fakeFolder(title, trouble); kids.set(at(title), dir); return dir; },
    async removeEntry(title) { if (kids.get(at(title))?.kids?.size) throw new Error('비어 있지 않음'); kids.delete(at(title)); },
    async* values() { yield* [...kids.values()]; },
    put(title, text) {
      const file = { kind: 'file', name: title, home: this, getFile: async () => ({ size: text.length, lastModified: text.length }), text };
      file.move = async (...to) => {
        if (trouble()) throw new DOMException('잠김', 'NoModificationAllowedError');
        const next = to.at(-1);
        const dir = to.length > 1 ? to[0] : file.home;
        file.home.kids.delete(at(file.name));
        dir.kids.set(at(next), file);
        [file.name, file.home] = [next, dir];
      };
      kids.set(at(title), file);
    },
  };
}
const inside = (dir, up = '') => [...dir.kids.values()].flatMap((k) => (k.kind === 'file' ? [`${up}${k.name}=${k.text}`] : inside(k, `${up}${k.name}/`))).sort();

test('아무렇게나 맞바꾸고 옮겨도 파일이 하나도 안 없어지고, 되돌리면 처음과 같음', async () => {
  const { apply, restore, scan } = await import(at('disk.js'));
  let seed = 7;
  const dice = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let round = 0; round < 1500; round += 1) {
    let bad = 0;
    const rough = round % 3 === 2; // 셋에 한 번은 옮기기가 가끔 실패
    const root = fakeFolder('사진', () => rough && bad && dice(6) === 0);
    const names = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'b (2).jpg', '한글.txt', 'e'].slice(0, 3 + dice(5));
    names.forEach((n, i) => root.put(n, 'x'.repeat(i + 1)));
    (await root.getDirectoryHandle('안', { create: true })).put('a.jpg', 'y'.repeat(20));
    const items = await scan(root);
    for (const item of items) { const f = await item.handle.getFile(); [item.size, item.time] = [f.size, f.lastModified]; }
    const before = inside(root);
    const pick = ['a', 'b', 'c', 'd', 'A', 'b (2)', '한글', 'z'];
    const plan = N.settle(items.map((item) => ({ item, stem: pick[dice(pick.length)], ext: N.parts(item.name)[1], folder: ['', '', '안', '새 폴더'][dice(4)] })));
    const texts = (list) => list.map((x) => x.split('=')[1]).sort();
    bad = 1;
    const { log, failed } = await apply(root, plan);
    bad = 0;
    const label = `${round}: ${JSON.stringify(plan.map((p) => [`${p.item.folder}/${p.item.name}`, `${p.folder}/${p.name}`]))}`;
    assert.deepEqual(texts(inside(root)), texts(before), `잃은 파일 ${label}`);
    if (rough) continue;
    assert.equal(failed.length, 0, label);
    assert.deepEqual(inside(root), plan.map((p) => `${p.folder ? `${p.folder}/` : ''}${p.name}=${'x'}`.slice(0, -1) + (p.item.handle.text)).sort(), label);
    const back = await restore(log);
    assert.equal(back.failed.length, 0, label);
    assert.deepEqual(inside(root), before, label);
  }
});
