// 순서도·약도 도구: 적은 글이 빠짐없이 그림이 되고, 칸이 겹치지 않고, 자리 뽑기가 고른지. node --test tests/test_draw_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/draw/', import.meta.url);
const P = await import(new URL('js/plan.js', TOOL));
const { MAP, PIECES } = await import(new URL('js/parts.js', TOOL));

const crossing = (boxes) => boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.text}×${b.text}`));
const arrows = ({ boxes, links }) => { const name = Object.fromEntries(boxes.map((b) => [b.id, b.text])); return links.map((l) => `${name[l.from]}${l.text ? `(${l.text})` : ''}→${name[l.to]}`).sort(); };

test('순서도: 갈림길은 옆으로, 앞 단계 이름이면 되돌아감', () => {
  const plan = P.flow('1. 주문 받기\n2. 재고가 있나요?\n아니요: 연락하기 > 환불하기\n3. 주소가 맞나요?\n예: 포장하기\n아니오: 주문 받기\n보내기');
  assert.deepEqual(arrows(plan), ['연락하기→환불하기', '재고가 있나요?(아니요)→연락하기', '재고가 있나요?(예)→주소가 맞나요?', '주문 받기→재고가 있나요?', '주소가 맞나요?(아니오)→주문 받기', '주소가 맞나요?(예)→포장하기', '포장하기→보내기'].sort());
  assert.deepEqual(plan.boxes.filter((b) => b.shape === 'diamond').map((b) => b.text), ['재고가 있나요?', '주소가 맞나요?']);
  assert.deepEqual(crossing(plan.boxes), []);
});

test('순서도: 갈림길 옆 줄이 길어도 다음 갈림길과 안 겹침', () => {
  const plan = P.flow('시작\n하나?\n아니요: ㄱ > ㄴ > ㄷ > ㄹ\n둘?\n아니요: ㅁ > ㅂ\n셋?\n아니요: ㅅ\n끝');
  assert.deepEqual(crossing(plan.boxes), []);
});

test('들여 쓴 글: 빈칸·탭·붙임표 어느 것이든 같은 나무', () => {
  const shape = (nodes) => nodes.map((n) => [n.text, shape(n.kids)]);
  const want = [['사장', [['영업', [['김', []], ['이', []]]], ['관리', []]]]];
  for (const text of ['사장\n  영업\n    김\n    이\n  관리', '사장\n\t영업\n\t\t김\n\t\t이\n\t관리', '사장\n- 영업\n-- 김\n-- 이\n- 관리', '사장\n - 영업\n   - 김\n   - 이\n - 관리', '사장\n　영업\n　　김\n　　이\n　관리']) assert.deepEqual(shape(P.readTree(text)), want, text);
});

test('엑셀에서 복사한 명단: 부서로 묶고, 첫 줄은 맨 위, 합친 칸은 윗줄 부서', () => {
  const shape = (nodes) => nodes.map((n) => [n.text, shape(n.kids)]);
  const want = [['대표이사 한상우', [['영업부', [['부장 김태훈', []], ['대리 이수진', []]]], ['관리부', [['부장 오은영', []]]]]]];
  assert.deepEqual(shape(P.readTree('부서\t직급\t이름\n대표이사\t한상우\n영업부\t부장\t김태훈\n영업부\t대리\t이수진\n관리부\t부장\t오은영')), want);
  assert.deepEqual(shape(P.readTree('대표이사\t한상우\n영업부\t부장\t김태훈\n\t대리\t이수진\n관리부\t부장\t오은영')), want, '합친 칸');
  assert.equal(P.readTree('영업부\t부장\t김태훈\n관리부\t부장\t오은영').length, 2, '대표가 없으면 부서들만');
  assert.deepEqual(shape(P.readTree('1팀\t가\n1팀\t나\n2팀\t다')), [['1팀', [['가', []], ['나', []]]], ['2팀', [['다', []]]]]);
});

test('조직도·마인드맵: 모두 들어가고 겹치지 않음', () => {
  const big = `회사\n${Array.from({ length: 6 }, (_, i) => `  팀${i}\n${Array.from({ length: i + 1 }, (_, k) => `    사람${i}-${k}`).join('\n')}`).join('\n')}`;
  for (const draw of [P.org, P.mind]) {
    const plan = draw(big);
    assert.equal(plan.boxes.length, 1 + 6 + 21);
    assert.equal(plan.links.length, 6 + 21);
    assert.deepEqual(crossing(plan.boxes), []);
  }
  const heads = P.org('대표\n  영업\n  관리\n  생산\n  연구\n  홍보').boxes.slice(1);
  assert.equal(new Set(heads.map((b) => b.y)).size, 1, '대표 바로 아래는 옆으로 나란히');
});

test('자리: 정해 둔 자리와 빈 자리는 그대로, 나머지는 모두 한 번씩, 고르게', () => {
  const names = P.readNames('1. 가*\n2. 나\n-\n3) 다, 라\t마');
  assert.deepEqual(names, ['가*', '나', '-', '다', '라', '마']);
  const seen = new Map();
  for (let i = 0; i < 4000; i += 1) {
    const out = P.draw(names);
    assert.equal(out[0], '가*'); assert.equal(out[2], '-');
    assert.deepEqual([...out].sort(), [...names].sort());
    seen.set(out[1], (seen.get(out[1]) ?? 0) + 1);
  }
  for (const n of seen.values()) assert.ok(n > 850 && n < 1150, `고르지 않음 ${n}`);
  const [here, there] = [false, true].map((turn) => P.seats(names, { cols: 3, turn }).boxes);
  const spot = (boxes, text) => boxes.find((b) => b.text === text);
  assert.ok(spot(here, '가').x < spot(here, '나').x && spot(there, '가').x > spot(there, '나').x, '좌우가 바뀜');
  assert.ok(spot(here, '교탁').y < spot(here, '가').y && spot(there, '교탁').y > spot(there, '가').y, '앞뒤가 바뀜');
});

test('넣는 그림과 약도: 빈 것 없음', () => {
  for (const [name, plan] of [...Object.entries(PIECES), ['약도', MAP]]) { assert.ok(plan.boxes.length, name); assert.equal(new Set(plan.boxes.map((b) => b.id)).size, plan.boxes.length, name); }
});

test('그림판 부품: 바깥에서 글꼴을 받지 않고, 한글이 낱말 사이에서 줄바꿈', () => {
  const dir = new URL('vendor/excalidraw-0.18.1/', TOOL);
  const code = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n');
  assert.doesNotMatch(code, /esm\.sh/);
  assert.doesNotMatch(code, /Script=Katakana\}\\p\{Script=Hangul/);
  for (const [, file] of code.matchAll(/"\.\/fonts\/((?:Excalifont|Assistant)\/[^"]+)"/g)) assert.ok(fs.existsSync(new URL(`fonts/${file}`, dir)), file);
});
