// 한글 파일 도구의 계산 부분 (화면·부품 없이): 표 되짚기, 워드 표, PDF 글자 층, 기능 목록
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const base = new URL('../wordpress/themes/first-lab/tools/hwp/', import.meta.url);
const { asLine, findWord, isCut, textOf, toBlocks, toRows, toWordBody, writeSpot } = await import(new URL('js/model.js', base));
const read = (name) => readFileSync(new URL(name, base), 'utf8');

const cell = (row, col, x, y, more = {}) => ({ row, col, x, y, w: 100, h: 20, rowSpan: 1, colSpan: 1, cellIdx: 0, ...more });
const run = (text, x, y, cellIndex) => ({ text, x, y, w: 30, h: 10, charX: [0, 10, 20], charStart: 0, fontSize: 13, textColor: '#000000', secIdx: 0, ...(cellIndex === undefined ? { paraIdx: 0 } : { parentParaIdx: 3, paraIdx: 0, cellPath: [{ controlIndex: 2, cellIndex, cellParaIndex: 0 }] }) });
const table = (y, cells) => ({ type: 'table', secIdx: 0, paraIdx: 3, controlIdx: 2, x: 0, y, w: 200, h: 40, rowCount: 3, colCount: 2, cells });
// 실제 서식처럼 표가 두 쪽에 걸치고, 둘째 쪽의 칸 번호는 0부터 새로 매겨짐. 제목 줄은 쪽마다 되풀이
const pages = [
  { controls: [table(50, [cell(0, 0, 0, 50, { colSpan: 2, w: 200 }), cell(1, 0, 0, 70), cell(1, 1, 100, 70)])], runs: [run('제목', 0, 10), run('질환표', 5, 55, 0), run('고혈압', 5, 75, 1), run('I10', 105, 75, 2)] },
  { controls: [table(50, [cell(0, 0, 0, 50, { colSpan: 2, w: 200 }), cell(2, 0, 0, 70), cell(2, 1, 100, 70)])], runs: [run('질환표', 5, 55, 0), run('심장막염', 5, 75, 3), run('I30', 105, 75, 4)] },
];

test('두 쪽에 걸친 표는 하나로 이어지고, 되풀이되는 제목 줄은 한 번만', () => {
  const [title, t, ...rest] = toBlocks(pages, () => 'center');
  assert.equal(rest.length, 0);
  assert.equal(textOf(title), '제목');
  assert.deepEqual(toRows(t), [['질환표', ''], ['고혈압', 'I10'], ['심장막염', 'I30']]);
  assert.deepEqual(t.widths, [100, 100]);
});

test('워드 표: 합친 칸·가운데 정렬, 특수 글자는 풀어 씀', () => {
  const xml = toWordBody(toBlocks([{ controls: pages[0].controls, runs: [run('A&B', 5, 55, 0)] }], () => 'center'), (s) => s.replace('&', '&amp;'));
  assert.match(xml, /<w:gridSpan w:val="2"\/>/);
  assert.match(xml, /<w:jc w:val="center"\/>.*A&amp;B/);
  for (const tag of ['w:tbl', 'w:tr', 'w:tc', 'w:p']) assert.equal(xml.split(`<${tag}>`).length, xml.split(`</${tag}>`).length, tag);
});

test('칸 이름을 눌러도 글자 중간에 끼어들지 않고 뒤에 한 칸 띄고 씀', () => {
  assert.deepEqual(writeSpot('생년월일', 2, true), { offset: 4, lead: ' ' });
  assert.deepEqual(writeSpot('(전화번호 :      )', 10, true), { offset: 10, lead: '' });
  assert.deepEqual(writeSpot('', 0, true), { offset: 0, lead: '' });
  assert.deepEqual(writeSpot('본문 글', 1, false), { offset: 2, lead: '' });
});

test('글이 종이 밖으로 넘치면 알아챔', () => {
  assert.equal(isCut({ height: 1123 }, { controls: [{ y: 80, h: 900 }] }, { runs: [{ y: 1050, h: 15 }] }), false);
  assert.equal(isCut({ height: 1123 }, { controls: [{ y: 80, h: 900 }] }, { runs: [{ y: 1500, h: 15 }] }), true);
});

test('한 칸에 든 큰 제목과 소제목은 엑셀에서 줄을 나눔', () => {
  const para = (text) => ({ runs: [{ text }] });
  assert.deepEqual(toRows({ rows: 2, cols: 2, cells: [{ row: 0, col: 0, paras: [para('질환표'), para('1. 임신')] }, { row: 1, col: 0, paras: [para('가'), para('나')] }, { row: 1, col: 1, paras: [para('O10')] }] }), [['질환표', ''], ['1. 임신', ''], ['가\n나', 'O10']]);
});

test('단어 찾기: 띄어쓰기를 안 따지고, 조각이 나뉘어도 찾음', () => {
  const runs = [{ ...run('성 명', 100, 0), charX: [0, 10, 20, 30] }, { ...run('가나', 130, 0), charX: [0, 10, 20], charStart: 3 }];
  assert.deepEqual(findWord(runs, '성명'), [[{ x: 100, y: 0, w: 30, h: 10 }]]);
  assert.deepEqual(findWord(runs, '명 가'), [[{ x: 120, y: 0, w: 20, h: 10 }]]);
  assert.deepEqual(findWord(runs, '없음'), []);
});

test('PDF 에 까는 글자: 띄어쓰기는 자리만 띄움', () => {
  assert.deepEqual(asLine(run('가 나', 100, 0)).words.map((w) => [w.text, w.bbox.x0]), [['가', 100], ['나', 120]]);
});

test('화면 코드가 찾는 자리가 app.html 에 다 있음', () => {
  const page = read('app.html') + readFileSync(new URL('../pdf/ui.html', base), 'utf8');
  for (const file of ['app', 'writer', 'find']) for (const [, id] of read(`js/${file}.js`).matchAll(/\$\('([A-Za-z]+)'\)/g)) assert.ok(page.includes(`id="${id}"`), `${file}.js → #${id}`);
});

test('첫 화면 단추는 8개까지, 모두 있는 기능이고 한 줄 설명이 있음', () => {
  const tasks = read('js/tasks.js');
  const quick = tasks.match(/QUICK = \[([^\]]*)\]/)[1].match(/\w+/g);
  assert.ok(quick.length <= 8);
  for (const id of quick) assert.match(tasks, new RegExp(`^  ${id}: \\{\\s*name: '[^']+', hint: '[^']+'`, 'm'));
});
