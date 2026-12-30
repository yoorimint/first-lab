// 마인드맵 도구: 글 ↔ 가지, 옮기기, 자리 잡기, XMind·FreeMind 파일 (화면은 automation/mind_walk.cjs)
import assert from 'node:assert/strict';
import test from 'node:test';

const at = (name) => import(new URL(`../wordpress/themes/first-lab/tools/mind/js/${name}.js`, import.meta.url));
const { count, find, fromOutline, fromText, leaf, move, settle, toList, toText, walk } = await at('tree');
const { bestSheets, cuts, EMPTY, layout, onPaper, opsOf, SHAPES, svgOf, toSheets, wrap } = await at('layout');
const { picInfo, readMap, xmindFiles } = await at('files');
const { SAMPLES } = await at('samples');
const { THEMES } = await at('look');
const measure = (text, size) => [...text].reduce((n, c) => n + (/[\u1100-\uffff]/.test(c) ? 1 : 0.55), 0) * size;
const shape = (root) => { const out = []; walk(root, ({ text }, depth) => out.push(`${depth}${text}`)); return out; };

test('붙여넣은 글을 단계로 읽음', () => {
  const cases = {
    들여쓰기: ['여행\n  숙소\n    바다\n  먹을 것', ['0여행', '1숙소', '2바다', '1먹을 것']],
    탭: ['여행\n\t숙소\n\t\t바다\n\t먹을 것', ['0여행', '1숙소', '2바다', '1먹을 것']],
    제목과점: ['# 광합성\n\n## 뜻\n- **빛**으로 양분을 만듦\n  - 엽록체\n\n## 필요한 것\n1. 물\n2. 빛', ['0광합성', '1뜻', '2빛으로 양분을 만듦', '3엽록체', '1필요한 것', '2물', '2빛']],
    제목아래글: ['# 보고서\n## 배경\n설명하는 글입니다.\n- 하나\n- 둘\n## 결론\n끝', ['0보고서', '1배경', '2설명하는 글입니다.', '3하나', '3둘', '1결론', '2끝']],
    번호와점: ['1. 서론\n- 배경\n- 목적\n2. 본론\n- 방법', ['0가운데', '1서론', '2배경', '2목적', '1본론', '2방법']],
    공문: ['1. 행사 개요\n가. 일시: 10월\n나. 장소\n1) 본관\n2) 별관\n2. 예산', ['0가운데', '1행사 개요', '2일시: 10월', '2장소', '3본관', '3별관', '1예산']],
    네모와동그라미: ['□ 추진 배경\n ○ 이용자 증가\n  - 전년 대비 20%\n ○ 민원\n□ 계획', ['0가운데', '1추진 배경', '2이용자 증가', '3전년 대비 20%', '2민원', '1계획']],
    점없는제목: ['준비물\n- 우산\n- 충전기\n일정\n- 첫날', ['0가운데', '1준비물', '2우산', '2충전기', '1일정', '2첫날']],
    엑셀: ['부서\t이름\n영업\t김민수\n\t이지은\n관리\t박서준', ['0가운데', '1부서', '2이름', '1영업', '2김민수', '2이지은', '1관리', '2박서준']],
    표: ['## 요금\n| 이름 | 값 |\n|---|---|\n| 어른 | 5,000 |', ['0요금', '1이름 · 값', '1어른 · 5,000']],
    나열만: ['사과\n배\n감', ['0가운데', '1사과', '1배', '1감']],
    소수점: ['3.5% 올랐다\n- 이유', ['03.5% 올랐다', '1이유']],
  };
  for (const [name, [text, want]] of Object.entries(cases)) assert.deepEqual(shape(fromText(text, '가운데')), want, name);
  assert.equal(count(fromText(Array.from({ length: 9000 }, (_, i) => `- ${i}`).join('\n'))), 3000);
});
test('글로 고쳐도 메모·표시·색·접은 것이 남음', () => {
  const root = fromOutline('여행\n  숙소\n    바다\n  먹을 것\n    국수', leaf());
  Object.assign(root.kids[0], { note: '예약함', mark: 'star', color: 3 });
  Object.assign(root.kids[1].kids[0], { note: '두 그릇' });
  root.kids[1].text = '먹을\n것';
  assert.equal(toText(root), '여행\n  숙소\n    바다\n  먹을 ↵ 것\n    국수');
  assert.deepEqual(shape(fromOutline(toText(root), root)), shape(root));
  const next = fromOutline('여행\n  먹을 ↵ 것\n    칼국수\n  숙소\n    바다', root);
  assert.deepEqual([next.kids[1].note, next.kids[1].mark, next.kids[1].color, next.kids[1].id], ['예약함', 'star', 3, root.kids[0].id]);
  assert.equal(next.kids[0].kids[0].note, '두 그릇', '글만 바꾼 가지는 같은 자리의 것');
  assert.equal(new Set((() => { const ids = []; walk(next, ({ id }) => ids.push(id)); return ids; })()).size, count(next), 'id 가 겹치지 않음');
  assert.deepEqual(shape(fromOutline('하나\n둘\n셋', root)), ['0하나', '1둘', '1셋']);
});
test('가지 옮기기: 자기 속으로는 못 가고, 같은 곳에서는 순서만', () => {
  const root = fromOutline('가\n  나\n    다\n  라\n  마', leaf());
  const id = (text) => { let out; walk(root, (node) => { if (node.text === text) out = node.id; }); return out; };
  assert.equal(move(root, id('나'), id('다')), false);
  assert.equal(move(root, id('가'), id('라')), false);
  assert.ok(move(root, id('나'), root.id, 3));
  assert.deepEqual(shape(root), ['0가', '1라', '1마', '1나', '2다']);
  assert.ok(move(root, id('나'), root.id, 0) && move(root, id('마'), id('다')));
  assert.deepEqual(shape(root), ['0가', '1나', '2다', '3마', '1라']);
  assert.equal(find(root, id('마')).depth, 3);
});
test('가지가 서로 겹치지 않음: 모든 모양 × 색 × 예시와 긴 글', () => {
  const long = fromOutline(`${'긴 주제 '.repeat(20)}\n${Array.from({ length: 9 }, (_, i) => `  ${'가나다라 '.repeat(i * 3 + 1)}\n${'    곁가지 하나\n'.repeat(i)}      ${'끝'.repeat(60)}`).join('\n')}`, leaf());
  long.kids[2].note = '메모 '.repeat(40);
  long.kids[3].pic = { id: 'x', w: 900, h: 300 };
  const maps = [...Object.values(SAMPLES).map((text) => fromOutline(text, leaf())), long, leaf('혼자'), fromOutline('가\n  나', leaf())];
  const leafIds = (root) => { const ids = new Set(); walk(root, ({ id }, depth) => { if (depth > 1) ids.add(id); }); return ids; };
  for (const root of maps) for (const kind of Object.keys(SHAPES)) for (const more of [{}, { isSlim: true }, { isSheet: true, hidden: leafIds(root) }]) {
    const plan = layout(settle(root), { shape: kind, measure, ...more });
    const boxes = plan.boxes;
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${kind}: '${a.node.text.slice(0, 9)}'와 '${b.node.text.slice(0, 9)}'`);
    for (const theme of Object.keys(THEMES)) {
      const { page, ops } = onPaper(plan, opsOf(plan, { theme, measure }));
      for (const op of ops) { const xs = op.points ? op.points.map(([x]) => x) : [op.x, op.x + (op.w ?? op.width)]; assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= page.width, `${kind} ${theme} 종이 밖`); }
      for (const most of [1, 4, 9]) {
        const way = bestSheets(page, [595, 842], most);
        const sheets = toSheets({ page, ops }, way);
        assert.ok(sheets.length >= 1 && sheets.length <= most, `${kind} ${sheets.length}장`);
        const isGapless = sheets.length === way.cols * way.rows; // 빈 종이를 뺐으면 넓이로는 못 잼
        const area = sheets.reduce((n, { frame }) => n + frame.w * frame.h, 0);
        if (sheets.length > 1 && isGapless) assert.ok(Math.abs(area / (page.width * page.height * way.k ** 2) - 1) < 0.001, '나눈 조각을 붙이면 빠진 곳이 없음');
        for (const { frame } of sheets) assert.ok(frame.w <= way.paper.width && frame.h <= way.paper.height && (sheets.length === 1 || (frame.w <= way.paper.width - 40 + 0.01 && frame.h <= way.paper.height - 40 + 0.01)));
      }
      assert.ok(!/NaN|undefined/.test(ops.map((op) => svgOf(op, () => 'x')).join('')));
    }
  }
});
test('양쪽 모양은 높이가 비슷하고, 접은 가지 속은 자리를 안 차지함', () => {
  const root = settle(fromOutline(SAMPLES.trip, leaf()));
  const plan = layout(root, { shape: 'both', measure });
  assert.deepEqual(new Set(plan.boxes.filter(({ depth }) => depth === 1).map(({ side }) => side)), new Set([1, -1]));
  root.kids[0].folded = true;
  assert.equal(layout(root, { shape: 'both', measure }).boxes.length, plan.boxes.length - root.kids[0].kids.length);
});
test('첫 가지의 색과 쪽은 더하거나 접거나 옮겨도 그대로', () => {
  const root = settle(fromOutline('가\n  나\n  다\n  라\n  마', leaf()));
  const now = () => Object.fromEntries(root.kids.map(({ text, hue, side }) => [text, [hue, side]]));
  const was = now();
  assert.deepEqual(root.kids.map(({ side }) => side), [1, 1, -1, -1]);
  root.kids.splice(1, 0, leaf('새것'));
  root.kids[0].folded = true;
  settle(root);
  const { 새것, ...rest } = now();
  assert.deepEqual(rest, was);
  const long = settle(leaf('가'));
  for (let i = 0; i < 12; i += 1) { long.kids.push(leaf(`${i}`)); settle(long); const sides = long.kids.map(({ side }) => side); assert.deepEqual(sides, [...sides].sort((a, b) => b - a), '앞의 것이 오른쪽'); }
  const right = long.kids.filter(({ side }) => side === 1).length;
  assert.ok(right >= 4 && right <= 8, `한쪽에 몰리지 않음 ${right}`);
  assert.ok(!Object.values(was).some(([hue]) => hue === 새것[0]), '새 가지는 안 쓴 색');
});
test('저장하는 그림에는 빈 가지의 안내 글이 없고, 손으로 적을 칸은 크기가 모두 같음', () => {
  const root = fromOutline('가\n  나\n    짧은\n    아주아주 긴 정답 글입니다', leaf());
  root.kids.push(leaf(''));
  const words = (more, by = {}) => opsOf(layout(root, { measure, ...by }), { measure, ...more }).filter(({ op }) => op === 'text').map(({ text }) => text);
  assert.ok(words({}).includes(EMPTY) && !words({ isPaper: true }).includes(EMPTY));
  const hidden = new Set(root.kids[0].kids.map(({ id }) => id));
  const { boxes } = layout(root, { measure, hidden, isSheet: true });
  assert.equal(new Set(boxes.filter(({ isHidden }) => isHidden).map(({ w, h }) => `${w}x${h}`)).size, 1);
  assert.ok(!words({}, { hidden, isSheet: true }).some((text) => /짧은|정답/.test(text)));
});
test('이어 붙일 종이는 글을 안 자르는 곳에서 나눔', () => {
  assert.deepEqual(cuts(180, 100, 2, [[90, 110]]), [0, 90, 180]);
  assert.deepEqual(cuts(200, 100, 2, [[90, 110]]), [0, 100, 200], '여유가 없으면 그대로');
  assert.deepEqual(cuts(80, 100, 3, []), [0, 80]);
});
test('줄 나누기: 낱말 사이에서, 긴 낱말은 글자 사이에서', () => {
  const by = (text) => measure(text, 10);
  assert.deepEqual(wrap('가나다 라마바 사', 66, by), ['가나다 라마바', '사']);
  assert.deepEqual(wrap('가나다라마바사', 30, by), ['가나다', '라마바', '사']);
  assert.deepEqual(wrap('가\n\n나', 30, by), ['가', '', '나']);
});

test('여러 장으로 나눌 때: 모양에 맞는 쪽으로 늘어놓고 빈 종이를 안 냄', () => {
  const A4 = [595, 842];
  const by = (width, height, most) => { const { paper, cols, rows } = bestSheets({ width, height }, A4, most); return [paper.width > paper.height ? '가로' : '세로', cols, rows]; };
  assert.deepEqual(by(1600, 700, 1), ['가로', 1, 1]);
  assert.deepEqual(by(400, 1400, 1), ['세로', 1, 1]);
  assert.deepEqual(by(400, 2400, 4), ['세로', 1, 4]);
  assert.deepEqual(by(6000, 500, 9)[2], 1);
  const { cols, rows } = bestSheets({ width: 1000, height: 1000 }, A4, 9);
  assert.ok(cols > 1 && rows > 1 && cols * rows <= 9);
});

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR4nGNk+M/AwMDAAAAGCAEBpUVGBQAAAABJRU5ErkJggg==', 'base64'));
const bytesOf = (text) => new TextEncoder().encode(text);
const asFiles = (files) => Object.fromEntries(Object.entries(files).map(([name, data]) => [name, typeof data === 'string' ? bytesOf(data) : data]));
test('XMind 로 저장했다 다시 열면 그대로 (메모·표시·색·접기·주소·사진·모양까지)', async () => {
  const root = fromOutline('시험 <1>\n  가 & 나\n    다\n  라', leaf());
  Object.assign(root.kids[0], { note: '메모\n두 줄', mark: 'ask', color: 4, folded: true, link: 'https:' + '//example.com/a' });
  root.kids[1].pic = { id: 'p1', w: 3, h: 2 };
  assert.deepEqual(picInfo(PNG), { type: 'image/png', w: 3, h: 2 });
  const files = asFiles(xmindFiles({ root, shape: 'down', theme: 'box' }, { p1: { bytes: PNG, type: 'image/png' } }));
  const [back] = await readMap('시험.xmind', new Uint8Array([0x50, 0x4b]), { unzip: async () => files });
  const bare = (node) => { const { id, pic, kids, ...more } = node; return { ...more, pic: pic && [pic.w, pic.h], kids: kids.map(bare) }; };
  assert.deepEqual(bare(back.root), bare(root));
  assert.deepEqual([back.shape, back.theme, back.lost, Object.values(back.pics)[0].bytes.length], ['down', 'box', [], PNG.length]);
});
test('열 수 없는 파일은 왜 안 되는지 알려 줌', async () => {
  const open = (name, bytes, unzip) => readMap(name, bytes, { unzip });
  await assert.rejects(open('a.emm', bytesOf('x')), /내보낸 뒤/);
  await assert.rejects(open('a.xmind', new Uint8Array([0x50, 0x4b]), async () => { throw new Error('bad'); }), /깨져서/);
  await assert.rejects(open('a.xmind', new Uint8Array([0x50, 0x4b]), async () => ({ 'x.xml': PNG })), /찾지 못했어요/);
  await assert.rejects(open('a.txt', new Uint8Array([0, 1, 2, 0, 0xff, 0xfe, 9])), /열지 못했어요/);
  await assert.rejects(open('a.txt', bytesOf('  \n ')), /적힌 글이 없어요/);
});
test('옛 한글(EUC-KR) 글 파일도 읽음', async () => {
  const [one] = await readMap('정리.txt', Uint8Array.from([0xb0, 0xa1, 0x0a, 0x20, 0x20, 0xb3, 0xaa]), {});
  assert.deepEqual(shape(one.root), ['0가', '1나']);
});
test('글로 저장: 제목과 점', () => {
  const root = fromOutline('가\n  나\n    다\n      라', leaf());
  assert.equal(toList(root), '가\n\n- 나\n  - 다\n    - 라\n');
  assert.deepEqual(shape(fromText(toList(root), '')), shape(root), '저장한 글을 다시 붙여넣어도 같음');
  Object.assign(root.kids[0], { text: '' });
  assert.equal(toList(root), '가\n\n- 다\n  - 라\n', '글이 없는 가지는 건너뜀');
});
