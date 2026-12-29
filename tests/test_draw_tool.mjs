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
  assert.deepEqual(plan.loose, ['환불하기'], '갈라져 끝나는 곳을 앎');
  assert.deepEqual(P.flow('가?\n아니요: 나 > 다\n라\n다').loose, [], '뒤 단계로 이어지면 끊긴 것이 아님');
  assert.deepEqual(plan.boxes.filter((b) => b.shape === 'diamond').map((b) => b.text), ['재고가 있나요?', '주소가 맞나요?']);
  assert.deepEqual(crossing(plan.boxes), []);
});

test('순서도: 갈림길 옆 줄이 길어도 다음 갈림길과 안 겹침', () => {
  const plan = P.flow('시작\n하나?\n아니요: ㄱ > ㄴ > ㄷ > ㄹ\n둘?\n아니요: ㅁ > ㅂ\n셋?\n아니요: ㅅ\n끝');
  assert.deepEqual(crossing(plan.boxes), []);
});

/** 화살표가 남의 칸을 뚫고 지나가거나 제 칸 속을 지나는 곳 */
const pierced = ({ boxes, links }) => links.flatMap((l) => l.points.slice(1).flatMap(([x2, y2], i) => { const [x1, y1] = l.points[i]; return boxes.filter((b) => Math.min(x1, x2) < b.x + b.w - 2 && Math.max(x1, x2) > b.x + 2 && Math.min(y1, y2) < b.y + b.h - 2 && Math.max(y1, y2) > b.y + 2).map((b) => `${l.from}→${l.to} 가 ${b.text}`); }));
test('순서도: 되돌아가고 건너뛰는 선이 다른 칸을 뚫지 않음', () => {
  assert.deepEqual(pierced(P.flow('신청서 쓰기\n100만 원이 넘나요?\n아니요: 팀장 결재 > 결재가 났나요?\n견적서 두 곳 받기\n부장 결재\n결재가 났나요?\n아니요: 신청서 고쳐 다시 내기 > 100만 원이 넘나요?\n주문\n끝')), []);
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let round = 0; round < 3000; round += 1) {
    const count = 3 + random(20);
    const name = (i) => (i % 3 === 1 ? `단계 ${i} 맞나요?` : `단계 ${i}${random(4) ? '' : ' 아주 긴 이름을 가진 일이라 여러 줄로 바뀌는 칸입니다'}`);
    const names = Array.from({ length: count }, (_, i) => name(i));
    const text = names.map((n, i) => { const side = Array.from({ length: random(4) }, (_, k) => `옆 ${i}-${k}`); if (random(3)) side.push(names[random(count)]); return /[?]$/.test(n) && side.length ? `${n}\n아니요: ${side.join(' > ')}` : n; }).join('\n');
    const plan = P.flow(text);
    assert.deepEqual([...pierced(plan), ...crossing(plan.boxes)], [], text);
  }
});

test('긴 순서도는 여러 단으로 접어 글씨가 읽히게', () => {
  for (const text of [Array.from({ length: 40 }, (_, i) => `단계 ${i + 1}`).join('\n'), Array.from({ length: 24 }, (_, i) => (i % 5 === 3 ? `맞나요 ${i}?\n아니요: 고치기 ${i} > 알리기 ${i}` : `단계 ${i}`)).join('\n')]) {
    const plan = P.flow(text);
    assert.deepEqual(crossing(plan.boxes), []);
    const [w, h] = [Math.max(...plan.boxes.map((b) => b.x + b.w)) - Math.min(...plan.boxes.map((b) => b.x)), Math.max(...plan.boxes.map((b) => b.y + b.h))];
    assert.ok(h < 1700 && w < 1700, `${w}×${h}`);
    for (const l of plan.links) { const to = plan.boxes.find((b) => b.id === l.to); const [x, y] = l.points.at(-1); assert.ok(x >= to.x - 1 && x <= to.x + to.w + 1 && y >= to.y - 1 && y <= to.y + to.h + 1, `${to.text} 에 안 닿음`); }
  }
});

test('들여 쓴 글: 빈칸·탭·붙임표 어느 것이든 같은 나무', () => {
  const shape = (nodes) => nodes.map((n) => [n.text, shape(n.kids)]);
  const want = [['사장', [['영업', [['김', []], ['이', []]]], ['관리', []]]]];
  for (const text of ['사장\n  영업\n    김\n    이\n  관리', '사장\n\t영업\n\t\t김\n\t\t이\n\t관리', '사장\n- 영업\n-- 김\n-- 이\n- 관리', '사장\n - 영업\n   - 김\n   - 이\n - 관리', '사장\n　영업\n　　김\n　　이\n　관리']) assert.deepEqual(shape(P.readTree(text)), want, text);
});

test('엑셀에서 복사한 명단: 부서로 묶고, 첫 줄은 맨 위, 합친 칸은 윗줄 부서', () => {
  const shape = (nodes) => nodes.map((n) => [n.text, shape(n.kids)]);
  const want = [['대표이사 한상우', [['영업부\n부장 김태훈', [['대리 이수진', []]]], ['관리부', [['부장 오은영', []]]]]]];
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

test('자리: 빈 자리는 그대로, 별표는 앞줄, 나머지는 모두 한 번씩, 고르게', () => {
  const { rows, middle } = P.readSeats('1. 가\n2. 나\n-\n3) 다\n라\n마*', 3);
  assert.deepEqual([rows, middle], [[['가', '나', '-'], ['다', '라', '마*']], false]);
  const seen = new Map();
  for (let i = 0; i < 4000; i += 1) {
    const out = P.draw(rows);
    assert.equal(out[0][2], '-');
    assert.ok(out[0].includes('마*'), '별표는 앞줄');
    assert.deepEqual(out.flat().sort(), rows.flat().sort());
    const mate = out[0].find((n) => !['마*', '-'].includes(n)); seen.set(mate, (seen.get(mate) ?? 0) + 1);
  }
  for (const n of ['가', '나', '다', '라']) assert.ok(seen.get(n) > 850 && seen.get(n) < 1150, `고르지 않음 ${n} ${seen.get(n)}`);
  assert.deepEqual(P.draw([['가*', '나*'], ['다*', '라']]).flat().sort(), ['가*', '나*', '다*', '라'], '별표가 앞줄보다 많아도 빠지지 않음');
});

test('자리: 줄마다 사람 수가 다르면 가운데로, 엑셀 번호 열은 뺌', () => {
  const { rows, middle } = P.readSeats('가, 나\n다, 라, 마', 6);
  assert.deepEqual([rows, middle], [[['가', '나'], ['다', '라', '마']], true]);
  const box = Object.fromEntries(P.seats(rows, { middle }).boxes.map((b) => [b.text, b.x + b.w / 2]));
  assert.ok(Math.abs((box.가 + box.나) / 2 - box.라) < 1 && Math.abs(box.교탁 - box.라) < 1);
  assert.deepEqual(P.readSeats('1\t김하나\n2\t이두리', 6).rows, [['김하나', '이두리']]);
});

test('넣는 그림과 약도: 빈 것 없음', () => {
  for (const [name, plan] of [...Object.entries(PIECES), ['약도', MAP]]) { assert.ok(plan.boxes.length, name); assert.equal(new Set(plan.boxes.map((b) => b.id)).size, plan.boxes.length, name); }
});

test('그림판 부품: 바깥에서 글꼴을 받지 않고, 한글이 낱말 사이에서 줄바꿈', () => {
  const dir = new URL('vendor/excalidraw-0.18.1/', TOOL);
  const code = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n');
  assert.doesNotMatch(code, /esm\.sh/);
  assert.doesNotMatch(code, /DEV:\s*(!0|true)|MODE:"development"|firebaseapp|localhost/, '개발용으로 묶이면 1분에 한 번 누른 단추가 안 먹음'); // 12/30 조합 시험에서 찾음
  assert.doesNotMatch(code, /Script=Katakana\}\\p\{Script=Hangul/);
  for (const [, file] of code.matchAll(/"\.\/fonts\/((?:Excalifont|Assistant)\/[^"]+)"/g)) assert.ok(fs.existsSync(new URL(`fonts/${file}`, dir)), file);
});
