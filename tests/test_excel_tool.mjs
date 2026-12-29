// 엑셀 도구의 계산: 읽기 → 표로 → 합치기·나누기·찾아 넣기·견주기·정리 → 저장
import assert from 'node:assert/strict';
import { test } from 'node:test';

const at = (path) => import(`../wordpress/themes/first-lab/tools/excel/${path}`);
const XLSX = await at('vendor/sheetjs-0.20.3/xlsx.js');
const { unzipSync, strFromU8 } = await import('../wordpress/themes/first-lab/tools/pdf/js/libs.js').then((m) => m.zipLib());
const { cellOf, dateCell, keyOf, textOf } = await at('js/cells.js');
const { decode, openBook, parseCsv } = await at('js/open.js');
const { findHead, toTable } = await at('js/table.js');
const tasks = await at('js/tasks.js');
const { gather, unpack } = await at('js/book.js');
const { sheetNames, toCsv, toXlsx } = await at('js/write.js');
const { JOBS } = await at('js/jobs.js');
const { SAMPLES } = await at('js/sample.js');

const bytes = async (grid, merges = [], name = '표') => toXlsx([{ name, grid, merges }]);
const table = (grid, merges = []) => toTable({ grid, merges, head: findHead({ grid, merges }) });
const part = (name, grid, merges) => ({ name, ...table(grid, merges) });
const texts = (t) => t.rows.map((r) => t.cols.map((_, i) => textOf(r[i])));

test('EUC-KR 로 저장된 CSV 도 한글이 안 깨지고 앞의 0 과 긴 번호가 그대로', () => {
  const euc = Uint8Array.from([0xc0, 0xcc, 0xb8, 0xa7, 0x2c, 0x74, 0x65, 0x6c, 0x0a, 0xc8, 0xab, 0x2c, 0x30, 0x31, 0x30]);
  assert.equal(decode(euc), '이름,tel\n홍,010');
  assert.deepEqual(parseCsv('a,"b, ""c""\nd"\r\n1,2'), [['a', 'b, "c"\nd'], ['1', '2']]);
  assert.equal(cellOf('01012345678'), '01012345678');
  assert.equal(cellOf('202601050001234567'), '202601050001234567');
  assert.equal(cellOf('12,000').v, 12000);
});

test('제목·빈 줄 아래의 열 이름과 두 줄로 나뉜 열 이름을 찾고 합계 줄을 뺌', () => {
  const plain = table([['강남점 매출', null, null], [null, null, null], ['날짜', '품목', '금액'], ['1일', '커피', 100], ['합계', null, 100]], [[0, 0, 0, 2]]);
  assert.deepEqual([plain.cols, plain.rows.length, plain.totals], [['날짜', '품목', '금액'], 1, 1]);
  const two = table([['지점', '매출', null], [null, '수량', '금액'], ['서울', 1, 100], [null, 2, 200]], [[0, 0, 1, 0], [0, 1, 0, 2], [2, 0, 3, 0]]);
  assert.deepEqual(two.cols, ['지점', '매출 수량', '매출 금액']);
  assert.equal(two.rows[1][0], '서울'); // 병합된 칸은 아래 줄에도
});

test('합치기: 열 차례가 달라도 이름으로 맞추고 같은 뜻의 이름을 알려 줌', () => {
  const a = part('강남', [['날짜', '금액', '담당'], ['1일', 100, '김']]);
  const b = part('홍대', [['담당', '일자', ' 금액 '], ['박', '2일', 200]]);
  assert.deepEqual(tasks.alike([a, b]), [{ from: '일자', to: '날짜' }]);
  const { table: t } = JOBS.join.run([a, b], { source: true, rename: { 일자: '날짜' } });
  assert.deepEqual(t.cols, ['파일', '날짜', '금액', '담당']);
  assert.deepEqual(tasks.alike([part('a', [['날짜', '금액'], [1, 2]]), part('b', [['날짜', '판매금액'], [1, 2]])]), [{ from: '판매금액', to: '금액' }]); // 12/29 방문자 둘: 금액이 두 열로 갈라져 한 지점이 빠짐
  const one = tasks.join([part('c', [['금액', '할인'], [100, null], [null, 50]])], { rename: { 할인: '금액' } });
  assert.deepEqual(texts(one), [['100'], ['50']]);
  const both = tasks.join([part('c', [['금액', '할인'], [100, 10]])], { rename: { 할인: '금액' } });
  assert.deepEqual([both.cols, texts(both)], [['금액', '금액 (2)'], [['100', '10']]]); // 한 줄에 둘 다 있으면 지우지 않고 따로
  assert.deepEqual(texts(t), [['강남', '1일', '100', '김'], ['홍대', '2일', '200', '박']]);
});

test('나누기: 값마다, 줄 수마다, 빈 줄 없이 모두 들어감', () => {
  const t = table([['지점', 'n'], ['강남', 1], ['홍대', 2], ['강남', 3], [null, 4]]);
  const by = tasks.split(t, { by: 0 });
  assert.deepEqual(by.map((p) => p.rows.length).sort(), [1, 1, 2]);
  assert.deepEqual(tasks.split(t, { every: 3 }).map((p) => p.rows.length), [3, 1]);
  const many = { name: '표', cols: ['번호', '이름'], rows: Array.from({ length: 3000 }, (_, i) => [i, `이름${i % 900}`]) };
  assert.equal(tasks.splitColumn(many), 1); // 번호로 나누면 한 줄짜리 시트가 3천 장
  assert.ok(JOBS.split.run([many], { by: '번호', every: 0 }).broken);
});

test('겹친 줄: 하이픈이 달라도 같은 전화번호, 나중 것 남기기', () => {
  const t = table([['이름', '전화번호'], ['김', '010-1111-2222'], ['김', '01011112222'], ['이', '010 3333 4444']]);
  assert.equal(tasks.dedupe(t, { by: [1] }).rows.length, 2);
  assert.equal(tasks.dedupe(t, { by: [1] }).dropped.length, 1);
  assert.equal(textOf(tasks.dedupe(t, { by: [1], last: true }).rows[0][1]), '01011112222');
  assert.equal(keyOf(1), keyOf('1'));
  assert.deepEqual(tasks.dedupeColumns(t), [1]);
  assert.deepEqual(tasks.dedupe(table([['이름', '인원'], ['김', 3], ['김', 2]]), { by: [0] }).differ, ['인원']);
  const orders = table([['회원번호', '품목'], ...Array.from({ length: 9 }, (_, i) => ['A1', `품목${i}`])]);
  assert.deepEqual(tasks.dedupeColumns(orders), [0, 1]); // 한 사람이 여러 번 산 줄을 처음부터 지우지 않게
});

test('찾아 넣기: 못 찾은 줄 표시, 여러 번 나오면 첫 줄', () => {
  const a = table([['코드', 'n'], ['A', 1], ['B', 2], ['C', 3]]);
  const b = table([['품번', '값'], ['A', 10], ['A', 11], ['B', 20]]);
  const t = tasks.lookup(a, b, { on: [0, 0], take: [1] });
  assert.deepEqual(texts(t).map((r) => r[2]), ['10', '20', '']);
  assert.deepEqual([t.missed, t.doubled, [...t.absent]], [1, 1, [['C', 1]]]);
});

test('견주기: 바뀐 칸·새 줄·없어진 줄', () => {
  const a = table([['코드', '값'], ['A', 1], ['B', 2]]);
  const b = table([['코드', '값'], ['A', 5], ['C', 3]]);
  assert.deepEqual(tasks.compare(a, b, { on: [0, 0] }).count, { 새로생김: 1, 바뀜: 1, 없어짐: 1, 그대로: 0 });
  assert.deepEqual(texts(tasks.compare(a, b, { on: [0, 0] }).changes), [['A', '값', '1', '5', '4']]);
});

test('정리: 전화번호 앞의 0, 여러 모양의 날짜, 글자로 된 숫자', () => {
  const t = tasks.tidy(table([['이름', '전화번호', '가입일', '회비'], [' 김  수 ', 1011112222, '2026.1.5', '30,000원'], ['이', '01033334444', '26/02/11', 3]]), ['space', 'phone', 'date', 'number']);
  assert.deepEqual(texts(t)[0].slice(0, 3), ['김 수', '010-1111-2222', '2026-01-05']);
  assert.deepEqual(texts(t).map((r) => r[3]), ['30,000', '3']);
  assert.deepEqual(t.rows.map((r) => r[3].z), ['#,##0', '#,##0']); // 한 열에 30,000 과 30000 이 섞이지 않게
});

test('저장한 엑셀을 다시 열면 값·날짜·앞의 0 이 그대로, 시트 이름은 규칙에 맞게', async () => {
  const saved = await toXlsx([{ name: 'a/b', cols: ['번호', '날짜'], rows: [['0012', dateCell(2026, 12, 3)]] }]);
  const { sheets } = openBook(XLSX, saved, 'x.xlsx');
  assert.deepEqual(texts(table(sheets[0].grid)), [['0012', '2026-12-03']]);
  const names = sheetNames(['a/b', 'A?B', '가'.repeat(40), '']);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 4);
  assert.ok(names.every((n) => n && n.length <= 31 && !/[\\/?*[\]:]/.test(n)));
  assert.equal(toCsv([['a,b', 1]]), '\ufeff"a,b",1\r\n'); // 엑셀이 한글을 알아보게 BOM 을 붙임
});

test('시트 모으기: 수식의 시트 이름이 새 이름을 따라가고, 옮기지 않는 시트의 글은 파일에 안 남음', async () => {
  const { zipSync, strToU8 } = await import('../wordpress/themes/first-lab/tools/pdf/js/libs.js').then((m) => m.zipLib());
  const parts = unzipSync(await toXlsx([{ name: '매출', grid: [['값'], [10]], merges: [] }, { name: '요약', grid: [['합'], [10]], merges: [] }, { name: '비밀', grid: [['남으면 안 되는 글']], merges: [] }]));
  const second = Object.keys(parts).find((p) => /worksheets\/sheet2\.xml$/.test(p));
  parts[second] = strToU8(strFromU8(parts[second]).replace(/(<c r="A2"[^>]*>)/, '$1<f>매출!A2</f>'));
  const book = await unpack(zipSync(parts));
  const all = await gather([{ book, picks: [{ index: 0, name: '강남 매출' }, { index: 1, name: '강남 요약' }] }, { book, picks: [{ index: 0, name: '홍대 매출' }, { index: 1, name: '홍대 요약' }] }]);
  const out = Object.values(unzipSync(all.bytes)).map((b) => strFromU8(b)).join('\n');
  assert.match(out, /'강남 매출'!A2/);
  assert.match(out, /'홍대 매출'!A2/);
  assert.doesNotMatch(out, /남으면 안 되는/);
  assert.deepEqual(openBook(XLSX, all.bytes, 'x.xlsx').sheets.map((s) => s.name), ['강남 매출', '강남 요약', '홍대 매출', '홍대 요약']);
  assert.equal((await gather([{ book, picks: [{ index: 1, name: '요약' }] }])).lost, 1); // 옮기지 않는 시트를 보던 수식은 값으로
});

test('예시가 모두 돌아감', () => {
  for (const [name, { raw, start, run }] of Object.entries(JOBS)) {
    const files = SAMPLES[name]();
    if (raw) continue;
    const parts = files.map((f) => part(f.name, f.sheets[0].grid, f.sheets[0].merges));
    const got = run(parts, start(parts, files));
    assert.ok(got.table.rows.length && got.say, name);
  }
});

test('엑셀이 아닌 파일은 알아봄', async () => {
  assert.ok(openBook(XLSX, new TextEncoder().encode('%PDF-1.4 \u0000\u0001'), 'a.pdf').broken);
  assert.ok((await bytes([['a']])).length);
});

test('드문 파일: 열 이름이 연도·날짜이거나 두 번 나와도 알아보고, 이모지와 _x0041_ 같은 글이 그대로', async () => {
  assert.deepEqual(table([['지점', 2024, 2025, 2026], ['강남', 1, 2, 3], ['홍대', 4, 5, 6]]).cols, ['지점', '2024', '2025', '2026']);
  assert.deepEqual(table([['이름', dateCell(2026, 1, 1), dateCell(2026, 2, 1)], ['김', 1, 2]]).cols, ['이름', '2026-01-01', '2026-02-01']);
  assert.deepEqual(table([['이름', '금액', '금액'], ['김', 1, 2]]).cols, ['이름', '금액', '금액 (2)']);
  assert.equal(findHead({ grid: [['김', 1, '서울'], ['이', 2, '부산']], merges: [] }).row, -1);
  const { zipSync, strToU8 } = await import('../wordpress/themes/first-lab/tools/pdf/js/libs.js').then((m) => m.zipLib());
  const parts = unzipSync(await toXlsx([{ name: 'a', grid: [['글'], ['_x0041_'], ['이모지'], [1]], merges: [] }]));
  const sheet = 'xl/worksheets/sheet1.xml';
  parts[sheet] = strToU8(strFromU8(parts[sheet]).replace('이모지', '&#128578;').replace('<v>1</v>', '<f>1+1</f>'));
  const [read] = openBook(XLSX, zipSync(parts), 'a.xlsx').sheets;
  assert.deepEqual(read.grid.slice(1, 3), [['_x0041_'], ['🙂']]);
  assert.equal(read.empty, 1); // 계산값이 없는 수식은 빈칸이 된다고 알려야 함
  assert.ok(openBook(XLSX, zipSync(parts).slice(0, 400), 'a.xlsx').damaged);
});

test('시트 모으기: 색 묶음이 다른 파일도 보이던 색 그대로, 바깥 파일 수식과 피벗은 값으로', async () => {
  const { zipSync, strToU8 } = await import('../wordpress/themes/first-lab/tools/pdf/js/libs.js').then((m) => m.zipLib());
  const { fixColors, tinted } = await at('js/theme.js');
  assert.deepEqual([tinted('4472C4', 0.8), tinted('4472C4', -0.25), tinted('FFFFFF', -0.5), tinted('000000', 0.5)].map((c) => c.length), [6, 6, 6, 6]);
  assert.equal(tinted('FFFFFF', -0.5), '808080');
  assert.equal(fixColors('<fgColor theme="4" tint="0"/><a:schemeClr val="tx1"/>', { accent1: '156082', dk1: '111111' }), '<fgColor rgb="FF156082"/><a:srgbClr val="111111"></a:srgbClr>');
  const file = async (accent) => {
    const parts = unzipSync(await toXlsx([{ name: '표', grid: [['값'], [7], [8]], merges: [] }]));
    const edit = (path, f) => { parts[path] = strToU8(f(strFromU8(parts[path]))); };
    edit('xl/styles.xml', (x) => x.replace(/<fill>[\s\S]*?<\/fill>(?=<\/fills>)/, '<fill><patternFill patternType="solid"><fgColor theme="4"/></patternFill></fill>'));
    edit('xl/worksheets/sheet1.xml', (x) => x.replace('<v>7</v>', '<f>[1]다른시트!A1</f><v>7</v>'));
    edit('xl/_rels/workbook.xml.rels', (x) => x.replace('</Relationships>', '<Relationship Id="rId77" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>'));
    parts['xl/theme/theme1.xml'] = strToU8(`<a:theme><a:clrScheme name="x"><a:accent1><a:srgbClr val="${accent}"/></a:accent1></a:clrScheme></a:theme>`);
    parts['xl/worksheets/_rels/sheet1.xml.rels'] = strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotTable" Target="../pivotTables/p.xml"/></Relationships>');
    parts['xl/pivotTables/p.xml'] = strToU8('<pivotTableDefinition/>');
    return unpack(zipSync(parts));
  };
  const [old, fresh] = [await file('4472C4'), await file('156082')];
  const got = await gather([old, fresh].map((book, i) => ({ book, picks: [{ index: 0, name: `${i}` }] })));
  const out = unzipSync(got.bytes);
  const styles = strFromU8(out['xl/styles.xml']);
  assert.ok(styles.includes('theme="4"') && styles.includes('rgb="FF156082"'));
  assert.equal(got.lost, 2);
  assert.ok(!Object.keys(out).some((p) => p.includes('pivot')));
  assert.deepEqual(openBook(XLSX, got.bytes, 'a.xlsx').sheets.map((s) => s.grid[1][0]), [7, 7]);
});

test('아무렇게나 만든 표 300개: 줄이 사라지거나 늘지 않고 값이 그대로', () => {
  let seed = 7;
  const dice = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 12) % n; };
  const cells = [null, ' ', '김', '010-1234-5678', '01012345678', '0012', '😀', 5, 0, -3.5, true, dateCell(2026, 1, 5), '1,200원'];
  const make = (name) => { const cols = ['이름', '금액', '날짜', '비고', '코드'].filter(() => dice(3)); if (!cols.length) cols.push('이름'); return { name, cols, rows: Array.from({ length: 1 + dice(9) }, () => cols.map((_, i) => (i ? cells[dice(cells.length)] : '값' + dice(5)))) }; };
  const bag = (rows) => rows.flat().map(textOf).map((t) => t.trim()).filter(Boolean).sort().join('|');
  for (let i = 0; i < 300; i++) {
    const [a, b] = [make('가'), make('나')];
    assert.equal(bag(tasks.join([a, b], { rename: { [a.cols[0]]: '비고' } }).rows), bag([...a.rows, ...b.rows]));
    assert.equal(bag(tasks.split(a, { by: dice(a.cols.length) }).flatMap((p) => p.rows)), bag(a.rows));
    const cut = tasks.dedupe(a, { by: [dice(a.cols.length)], last: Boolean(dice(2)) });
    assert.equal(bag([...cut.rows, ...cut.dropped]), bag(a.rows));
    assert.equal(bag(tasks.arrange(a, { sort: { col: a.cols[0], down: true } }).rows), bag(a.rows));
    const { count } = tasks.compare(a, b, { on: [0, 0] });
    assert.deepEqual([count.바뀜 + count.그대로 + count.없어짐, count.바뀜 + count.그대로 + count.새로생김], [a.rows.length, b.rows.length]);
  }
});
