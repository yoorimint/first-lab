// PDF 도구의 계산 부분 (화면·라이브러리 없이): 쪽 번호, 줄·표 되짚기, 글자 인식 층, 기능 목록
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const base = new URL('../wordpress/themes/first-lab/tools/pdf/', import.meta.url);
const load = (name) => import(new URL(`js/${name}.js`, base));
const { everyN, interleave, parseGroups } = await load('ranges');
const { asNumber, hiddenText, phrases, toGrid } = await load('text');

test('쪽 번호 적기', () => {
  assert.deepEqual(parseGroups('1-3, 5', 6), [[0, 1, 2], [4]]);
  assert.throws(() => parseGroups('9', 6));
  assert.throws(() => parseGroups('', 6));
  assert.deepEqual(everyN(5, 2), [[0, 1], [2, 3], [4]]);
});

test('앞뒤 번갈아 끼우기: 뒷면이 거꾸로 스캔된 경우, 쪽 수가 다른 경우', () => {
  assert.deepEqual(interleave([1, 2, 3], ['c', 'b', 'a'], true), [1, 'a', 2, 'b', 3, 'c']);
  assert.deepEqual(interleave([1, 2, 3], ['a'], false), [1, 'a', 2, 3]);
});

test('엑셀 숫자: 금액은 숫자로, 전화·날짜·0으로 시작하는 번호는 글자로', () => {
  assert.equal(asNumber('1,234,000원'), 1234000);
  assert.equal(asNumber('-5'), -5);
  for (const text of ['010-1234-5678', '2026.12.29', '007', '12-34', '']) assert.equal(asNumber(text), null);
});

test('표: 비어 있는 칸을 당겨 채우지 않음 (합계 줄)', () => {
  const cell = (x, text) => ({ x, w: 40, text });
  assert.deepEqual(toGrid([
    [cell(0, '품목'), cell(100, '수량'), cell(200, '금액')],
    [cell(0, '명함'), cell(100, '5'), cell(200, '90,000')],
    [cell(0, '합계'), cell(200, '90,000')],
  ])[2], ['합계', '', '90,000']);
});

const word = (text, x0, x1) => ({ text, bbox: { x0, x1 } });
const line = { text: '공급받는자: 한빛상사\n', words: [word('공', 0, 10), word('급', 10, 20), word('받는자:', 20, 60), word('한빛', 70, 90), word('상사', 90, 110)], bbox: { x0: 0, x1: 110, y0: 0, y1: 20 }, baseline: { x0: 0, y0: 16, x1: 110, y1: 16 } };

test('글자 인식: 쪼개진 한글을 띄어쓰기대로 붙임', () => {
  assert.deepEqual(phrases(line), [{ text: '공급받는자:', x0: 0, x1: 60 }, { text: '한빛상사', x0: 70, x1: 110 }]);
  const code = hiddenText([line], 1, 100);
  assert.match(code, /^BT\n3 Tr\n/); // 보이지 않는 글자
  assert.match(code, /1 0 0 1 0\.00 84\.00 Tm <acf5ae09bc1bb294c790003a0020> Tj/);
});

test('글에 적은 기능 수와 실제 기능 수, 페이지 대표 기능', () => {
  const source = readFileSync(new URL('js/tasks.js', base), 'utf8');
  const list = source.slice(source.indexOf('export const GROUPS'), source.indexOf('export const TASKS'));
  const ids = [...list.matchAll(/^ {4}(\w+): \{/gm)].map((m) => m[1]);
  const said = readFileSync(new URL('pdf.html', base), 'utf8') + readFileSync(new URL('pages.json', base), 'utf8');
  for (const [, n] of said.matchAll(/(\d+)가지/g)) assert.equal(Number(n), ids.length);
  for (const page of Object.values(JSON.parse(readFileSync(new URL('pages.json', base), 'utf8')))) assert.ok(page.type === 'all' || ids.includes(page.type), page.type);
});

test('저장한 뒤: 어디 있는지 알려 주고, 만든 파일로 이어서 하고, 닫을 수 있음 (12/29 방문자 시험)', async () => {
  const { savedPlace } = await import('../wordpress/themes/first-lab/tools/pdf/js/output.js');
  assert.match(savedPlace('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'), /파일 앱/);
  assert.match(savedPlace('Mozilla/5.0 (Windows NT 10.0)'), /폴더/);
  const app = readFileSync(new URL('ui.html', base), 'utf8');
  for (const id of ['donePlace', 'doneMore', 'doneClose', 'doneShare', 'doneCopy']) assert.match(app, new RegExp(`id="${id}"`));
  assert.match(readFileSync(new URL('tool.css', base), 'utf8'), /\.pt-place\{[^}]*min-height:1lh/, '안내 한 줄 자리를 비워 둬야 저장한 뒤 단추가 안 밀림');
});

test('첫 화면: 자주 하는 일 8개까지, 실제 있는 기능만, 단추에는 하는 일만', () => {
  const source = readFileSync(new URL('js/tasks.js', base), 'utf8');
  const quick = [...source.slice(source.indexOf('export const QUICK')).matchAll(/^ {2}\['(\w+)', '([^']+)'/gm)];
  assert.ok(quick.length > 0 && quick.length <= 8);
  for (const [, id, hint] of quick) { assert.match(source, new RegExp(`^ {4}${id}: \\{`, 'm')); assert.ok(hint.length <= 14, hint); }
  for (const [, label] of source.matchAll(/button: '([^']+)'/g)) assert.doesNotMatch(label, /저장/); // '저장하기'는 마지막 창에서 한 번만
});

test('방문자에게 영어 오류를 그대로 보이지 않음', async () => {
  globalThis.document ??= { querySelector: () => null, getElementById: () => null };
  globalThis.matchMedia ??= () => ({ matches: false });
  const { reason } = await load('ui');
  assert.match(reason({ name: 'NotReadableError', message: 'The requested file could not be read' }), /기기에 저장한 뒤/);
  assert.match(reason(new TypeError('Failed to fetch')), /인터넷/);
  assert.equal(reason(new Error('이 문서에는 글자가 없어요')), '이 문서에는 글자가 없어요');
  assert.match(reason(new RangeError('Invalid array length')), /^처리하지 못했어요/);
});

test('쪽 순서를 바꿔 저장: 한 파일을 거꾸로·하나만 옮겨도 멈추지 않고 그 순서대로 (12/29 전체 조합 시험)', async () => {
  const { buildPdf } = await load('build');
  const { PDFDocument } = await (await load('libs')).pdfLib();
  const doc = await PDFDocument.create();
  for (let i = 1; i <= 12; i++) doc.addPage([100 + i, 200]); // 너비로 쪽을 알아봄
  const sources = new Map([['a', { id: 'a', bytes: await doc.save(), count: 12 }]]);
  const all = Array.from({ length: 12 }, (_, i) => i);
  for (const order of [[...all].reverse(), [...all.slice(1), 0], [1, 0, ...all.slice(2)]]) {
    const out = await PDFDocument.load(await buildPdf(order.map((index) => ({ src: 'a', index, rotate: 0, marks: [] })), sources));
    assert.deepEqual(out.getPages().map((p) => p.getWidth() - 101), order);
  }
});

test('길게 한 장: 그리기 전에 크기를 재고, 너무 길면 바로 알림', async () => {
  const { tallSize } = await import(new URL('../wordpress/themes/first-lab/tools/pdf/js/pack.js', import.meta.url));
  const page = { width: 900, height: 1273 };
  assert.deepEqual(tallSize([page, page]), { width: 900, height: 2546, fit: 1 });
  const wide = tallSize([page, { width: 1273, height: 900 }]);
  assert.equal(wide.width, 1273, '옆으로 누운 쪽도 잘리지 않음');
  const many = tallSize(Array(30).fill(page));
  assert.ok(many.height <= 30000 && many.width * many.height <= 16.1e6);
  assert.throws(() => tallSize(Array(120).fill(page)), /쪽마다 따로/);
});

test('큰 도면(UserUnit): 화면 배율은 변환 행렬에서 구함', async () => {
  const { zoomOf } = await import(new URL('../wordpress/themes/first-lab/tools/pdf/js/text.js', import.meta.url));
  assert.equal(zoomOf({ scale: 1.5, transform: [3, 0, 0, -3, 0, 100] }), 3, 'viewport.scale 에는 배율 2가 빠져 있음');
  assert.equal(zoomOf({ scale: 2, transform: [0, 2, 2, 0, 0, 0] }), 2, '돌아간 쪽');
});

test('저장 이름: 점만 적어도 이름이 비지 않음', async () => {
  const { safeName } = await import(new URL('../wordpress/themes/first-lab/tools/pdf/js/output.js', import.meta.url));
  assert.deepEqual(['.', '..', ' _ ', '내 글씨/2026'].map(safeName), ['문서', '문서', '문서', '내_글씨_2026']);
});
