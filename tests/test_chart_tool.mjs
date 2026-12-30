// 그래프 만들기의 계산 검사 (그림·영상·파워포인트를 실제로 만드는 것은 automation/chart_walk.cjs 로)
import assert from 'node:assert/strict';
import test from 'node:test';

const at = (f) => new URL(`../wordpress/themes/first-lab/tools/${f}`, import.meta.url);
const { choose, columnsOf, flatOnes, flip, guessPick, needsPick, pickTitle, raceGrid, readCell, readText, settle, suit, timeLike, toData } = await import(at('chart/js/data.js'));
const { KINDS, layout, raceOf, scaleOf, secondsOf, slicesOf, wrap } = await import(at('chart/js/shape.js'));
const { SAMPLES } = await import(at('chart/js/sample.js'));
const { SHAPES, SIZES } = await import(at('chart/js/theme.js'));
const { chartXml } = await import(at('slides/js/graph.js'));
const measure = (text, size) => [...String(text)].reduce((n, c) => n + (c.charCodeAt(0) > 0x2000 ? 0.92 : 0.55), 0) * size; // 글꼴 없이 셈하는 폭
const data = (text) => toData(settle(readText(text)).grid);

test('칸 하나 읽기: 돈·단위·음수', () => {
  for (const [text, value] of [['1,200', 1200], ['3,500원', 3500], ['₩4,000', 4000], ['12.5%', 12.5], ['△12', -12], ['(5)', -5], ['−3', -3], ['▲7', 7], ['2만', 20000], ['1.2억', 1.2e8], ['0', 0]]) assert.equal(readCell(text)?.value, value, text);
  for (const text of ['', '-', '없음']) assert.equal(readCell(text)?.value, null, text);
  for (const text of ['사과', '1월 매출', '2026년 지점별 매출', '010-1234-5678']) assert.equal(readCell(text), null, text);
});

test('붙여 넣은 글: 제목·단위·합계 줄을 가려냄', () => {
  const got = settle(readText('2026년 지점별 매출\n(단위: 만원)\n지점\t매출\n서울\t1,200\n부산\t900\n합계\t2,100'));
  assert.deepEqual(got, { grid: [['지점', '매출'], ['서울', '1,200'], ['부산', '900']], title: '2026년 지점별 매출', unit: '만원', dropped: 1 });
  assert.deepEqual(data('사과 120\n배 80').series[0].values, [120, 80]);
  assert.deepEqual(data('사과,1,200\n배,800').series[0].values, [1200, 800]);
});

test('어울리는 종류를 먼저 고름', () => {
  const kind = (text) => suit(settle(readText(text)).grid);
  assert.equal(kind('월\t값\n1월\t1\n2월\t2\n3월\t3\n4월\t4\n5월\t5').kind, 'line');
  assert.equal(kind('항목\t비율\n가\t40\n나\t35\n다\t25').kind, 'pie');
  assert.equal(kind('지점\t값\n서울\t4\n부산\t3').kind, 'bar');
  assert.ok(kind('구분\t1월\t2월\t3월\t4월\t5월\n서울\t1\t2\t3\t4\t5').turned);
  assert.ok(timeLike(['2023', '2024', '2025']) && timeLike(['1분기', '2분기']) && !timeLike(['서울', '부산']));
});

test('긴 장부: 쓸 칸을 묻고, 같은 이름끼리 모음', () => {
  const grid = [['날짜', '지점', '금액'], ['2026-01-01', '서울', '10'], ['2026-01-02', '부산', '20'], ['2026-01-03', '서울', '30'], ['2026-01-04', '부산', '']];
  assert.ok(needsPick(grid) && !needsPick([['지점', '값'], ['서울', '1'], ['부산', '2']]));
  assert.deepEqual(guessPick(grid).values, [2]);
  assert.deepEqual(choose(grid, { label: 1, values: [2] }).grid, [['지점', '금액'], ['서울', '40'], ['부산', '20']]);
  assert.deepEqual(choose(grid, { label: 1, values: [2], how: 'mean' }).grid[1], ['서울', '20']);
  assert.deepEqual(choose(grid, { label: 1, values: [], how: 'count' }), { grid: [['지점', '개수'], ['서울', '2'], ['부산', '2']], merged: 2 });
});

test('고른 칸으로 제목을 짓고, 납작해질 줄을 알려 줌', () => {
  const grid = [['날짜', '지점', '금액'], ['1일', '서울', '10'], ['2일', '부산', '20'], ['3일', '서울', '30']];
  assert.equal(pickTitle(grid, { label: 1, values: [2] }), '지점별 금액 합계');
  assert.equal(pickTitle(grid, { label: 1, values: [2], how: 'mean' }), '지점별 금액 평균');
  assert.equal(pickTitle(grid, { label: 1, values: [], how: 'count' }), '지점별 개수');
  assert.equal(pickTitle(grid, { label: 0, values: [2] }), '날짜별 금액'); // 한 줄씩이면 합계가 아님
  assert.deepEqual(flatOnes([{ name: '매출', values: [5000, 6000] }, { name: '손님', values: [30, null] }, { name: '빈 줄', values: [0, 0] }]), ['손님']);
});

test('숫자 칸에 글자가 많이 섞여도 고를 칸이 남음', () => {
  const mixed = [['이름', '점수'], ['가', '결석'], ['나', '80'], ['다', '미정'], ['라', '보류']];
  assert.deepEqual(columnsOf(mixed).map((c) => c.numeric), [false, true]);
});

test('눈금은 자료를 모두 담고 0 을 지남', () => {
  for (const list of [[1, 2], [0, 0], [-5, -80], [-3, 17], [1.2e15, 3], [0.00012, 0.0003], [98000, 3]]) {
    const { low, high, step } = scaleOf(list);
    assert.ok(low <= Math.min(0, ...list) && high >= Math.max(0, ...list) && high > low && step > 0 && (high - low) / step <= 12, JSON.stringify([list, low, high, step]));
  }
});

test('원: 작은 조각은 기타로, 몫의 합은 그대로', () => {
  const d = data(Array.from({ length: 15 }, (_, i) => `항목${i}호\t${i + 1}`).join('\n'));
  const list = slicesOf(d, 'big');
  assert.equal(list.length, 8);
  assert.equal(list.reduce((n, x) => n + x.value, 0), 120);
});

test('순위 경주: 빈칸을 앞뒤로 이어 채우고, 옆으로 놓인 연도를 돌림', () => {
  const grid = [['', '2020', '2021', '2022'], ['가', '10', '', '30'], ['나', '5', '6', '7']];
  assert.deepEqual(raceGrid(grid), flip(grid));
  assert.deepEqual(raceOf(toData(raceGrid(grid))).filled, [[10, 20, 30], [5, 6, 7]]);
});

test('모든 예시 × 종류 × 모양 × 글씨 크기: 글이 그림 밖으로 안 나감', () => {
  for (const { grid } of Object.values(SAMPLES)) for (const kind of Object.keys(KINDS)) for (const shape of Object.keys(SHAPES)) for (const big of Object.keys(SIZES)) {
    const d = toData(kind === 'race' ? raceGrid(grid) : grid);
    const chart = { kind, shape, big: Number(big), title: '꽤 긴 제목이 붙은 그래프 하나', unit: '만 원', source: '통계청', values: 'auto', ordered: timeLike(d.labels) };
    for (const t of [0, 0.5, 1]) {
      const pic = layout(chart, d, measure, t);
      assert.ok(!/null|NaN/.test(JSON.stringify(pic.ops)), `${kind} ${shape}`);
      for (const o of pic.ops.filter((x) => x.op === 'text' && !x.turn)) { const wide = measure(o.text, o.size); const x = o.align === 'center' ? o.x - wide / 2 : o.align === 'right' ? o.x - wide : o.x; assert.ok(x > -3 && x + wide < pic.W + 3 && o.y < pic.H && o.y > 0, `${kind} ${shape} ${big} '${o.text}'`); }
    }
    assert.ok(secondsOf(chart, d) >= 4 && secondsOf(chart, d) <= 90);
  }
});

test('긴 낱말도 폭 안에서 나뉨', () => {
  for (const row of wrap('아주아주아주아주아주아주긴한낱말로된이름 그리고 보통 말', 100, 20, measure)) assert.ok(measure(row, 20) <= 100.5, row);
});

test('파워포인트 차트: 종류마다 숫자가 들어가고 빈칸은 비움', () => {
  for (const kind of ['bar', 'side', 'stack', 'share', 'line', 'pie']) {
    const xml = chartXml({ kind, labels: ['가', '나 & 다'], series: [{ name: '값', values: [1.5, null] }], colors: ['#257de0', '#f47230'], unit: '', theme: { ink: '#000000', soft: '#555555', faint: '#eeeeee', bg: '#ffffff' }, big: 1 });
    assert.match(xml, /<c:v>1\.5<\/c:v>/, kind);
    assert.ok(xml.includes('나 &amp; 다') && !/undefined|NaN|<c:v>null/.test(xml), kind);
    assert.equal(xml.includes('outEnd') && /stacked|Stacked/.test(xml), false, `${kind}: 쌓은 막대에 outEnd 를 쓰면 파워포인트가 못 엶`);
  }
});
