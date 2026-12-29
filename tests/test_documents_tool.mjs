import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../wordpress/themes/first-lab/tools/documents/js/calc.js';
import { makePdf } from '../wordpress/themes/first-lab/tools/documents/js/pdf.js';

const item = (qty, price, extra = {}) => ({ name: '품목', qty, price, ...extra });

test('부가세 별도·포함·없음', () => {
  assert.deepEqual(c.lineAmount(item('3', '12,345'), 'add'), { supply: 37035, tax: 3703, total: 40738 });
  assert.deepEqual(c.lineAmount(item(1, 110000), 'incl'), { supply: 100000, tax: 10000, total: 110000 });
  assert.deepEqual(c.lineAmount(item(1, 10000), 'incl'), { supply: 9091, tax: 909, total: 10000 });
  assert.deepEqual(c.lineAmount(item(2, 5000), 'none'), { supply: 10000, tax: 0, total: 10000 });
});
test('소수 수량에서 1원 오차 없음', () => {
  assert.equal(c.lineAmount(item(0.1, 3), 'none').supply, 0);
  assert.equal(c.lineAmount(item(1.1, 1000), 'none').supply, 1100);
  assert.equal(c.lineAmount(item(0.29, 100), 'none').supply, 29);
});
test('포함 단가는 어떤 금액이든 공급가액+세액=받을 금액', () => {
  for (let p = 1; p < 5000; p += 1) assert.equal(c.lineAmount(item(1, p), 'incl').total, p);
});
test('할인 줄은 빼고, 빈 줄은 무시, 합계는 줄 합과 같음', () => {
  const doc = { vat: 'add', items: [item(1, 100000), item(1, 10000, { discount: true }), { name: '', qty: 1, price: '' }], prevDue: '50,000', paid: 9000 };
  assert.deepEqual(c.totals(doc), { supply: 90000, tax: 9000, total: 99000, due: 140000 });
});
test('외상 칸을 둘 다 비우면 미수잔액도 비움 (다 받은 거래에 외상이 찍히지 않게)', () => {
  const doc = { vat: 'none', items: [item(1, 1000)], prevDue: '', paid: '' };
  assert.equal(c.totals(doc).due, null);
  assert.equal(c.totals({ ...doc, paid: '1,000' }).due, 0);
});
test('빈 문서는 0 (-0 아님)', () => {
  assert.ok(Object.is(c.lineAmount(item(0, 0, { discount: true }), 'add').total, 0));
  assert.equal(c.totals({ vat: 'add', items: [] }).total, 0);
});
test('한글 금액', () => {
  const cases = { 0: '영', 10: '일십', 1234500: '일백이십삼만사천오백', 10000: '일만', 100000000: '일억', 100010001: '일억일만일', 3000000000000: '삼조' };
  for (const [n, text] of Object.entries(cases)) assert.equal(c.hangulAmount(Number(n)), text);
});
test('사업자등록번호 끝자리', () => {
  assert.ok(c.validBizNo('124-81-00998')); // 삼성전자 (공개된 번호)
  assert.ok(!c.validBizNo('124-81-00997'));
  assert.ok(!c.validBizNo('12481'));
  assert.equal(c.formatBizNo('1248100998'), '124-81-00998');
});
test('날짜·번호', () => {
  assert.equal(c.addDays('2026-12-29', 14), '2027-01-12');
  assert.equal(c.addDays('', 3), '');
  assert.equal(c.nextNumber('2026-12-29', [{ no: '20261229-01' }, { no: '20261229-09' }, { no: '20261228-30' }]), '20261229-10');
});
test('PDF 구조', () => {
  const text = new TextDecoder('latin1').decode(makePdf([{ bytes: new Uint8Array([255, 216, 255, 217]), width: 1, height: 1 }, { bytes: new Uint8Array([1]), width: 1, height: 1 }]));
  assert.match(text, /\/Count 2/);
  const at = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(at, at + 4), 'xref');
});
test('설명 글의 예시 금액 = 도구가 계산한 값', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (name) => readFile(new URL(`../wordpress/themes/first-lab/tools/documents/${name}`, import.meta.url), 'utf8');
  const [quote, statement] = await Promise.all([read('estimate.html'), read('transaction-statement.html')]);
  const sample = { vat: 'add', prevDue: '500,000', paid: '400,000', items: [item(5, '18,000'), item(2, '45,000'), item(1, '10,000', { discount: true })] };
  const sum = c.totals(sample);
  for (const n of [sum.supply, sum.tax, sum.total]) assert.ok(quote.includes(`${c.won(n)}원`), c.won(n));
  assert.ok(statement.includes(`${c.won(sum.due)}원`));
  for (const [vat, text] of [['add', '110,000원'], ['incl', '90,909원'], ['incl', '9,091원']]) {
    const line = c.lineAmount(item(1, 100000), vat);
    assert.ok([line.supply, line.tax, line.total].map((n) => `${c.won(n)}원`).includes(text) && quote.includes(text), text);
  }
  assert.equal(3 * c.lineAmount(item(1, 1005), 'add').tax, 300);
  const amounts = [...quote.matchAll(/<li>([\d,]+)원 → 일금 (\S+)원정<\/li>/g)];
  assert.equal(amounts.length, 3);
  for (const [, n, text] of amounts) assert.equal(c.hangulAmount(c.toNumber(n)), text);
});
test('앱 안 화면 구분', async () => {
  const { isInApp } = await import('../wordpress/themes/first-lab/tools/documents/js/output.js');
  assert.ok(isInApp('Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile Safari/537.36;KAKAOTALK 2510'));
  assert.ok(isInApp('Mozilla/5.0 (iPhone) AppleWebKit/605 NAVER(inapp; search; 2000; 12.8)'));
  assert.ok(!isInApp('Mozilla/5.0 (Linux; Android 15) Chrome/130 Mobile Safari/537.36'));
});
