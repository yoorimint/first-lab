// PPT 만들기: 글 → 장, 자리, 파워포인트 파일
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const at = (f) => new URL(`../wordpress/themes/first-lab/tools/${f}`, import.meta.url);
const { addPage, dropPage, kindsFor, movePage, readSlides, runsOf } = await import(at('slides/js/read.js'));
const { layoutOf, tall, wrap } = await import(at('slides/js/layout.js'));
const { flatten, scaleOf } = await import(at('slides/js/flat.js'));
const { handout, SHEET } = await import(at('slides/js/print.js'));
const { cropOf } = await import(at('slides/js/photo.js'));
const { SAMPLES, promptOf } = await import(at('slides/js/sample.js'));
const { TALL, THEMES, WIDE } = await import(at('slides/js/theme.js'));

const measure = (t, size) => [...t].reduce((n, c) => n + (/[ -~]/.test(c) ? 0.55 : 0.92), 0) * size; // 한글은 넓게
const kinds = (text) => readSlides(text).map((s) => s.kind);

test('글을 장으로 나눔', () => {
  assert.deepEqual(readSlides('제목\n이름\n\n둘째\n- 가\n- 나').map((s) => [s.title, s.items.length]), [['제목', 1], ['둘째', 2]]);
  assert.deepEqual(readSlides('# 큰 제목\n\n## 하나\n\n- 가\n\n- 나\n\n## 둘\n- 다').map((s) => s.title), ['큰 제목', '하나', '둘']); // 제목 표시가 있으면 빈 줄은 상관없음
  const ai = '물론입니다! 발표 자료를 만들어 드릴게요.\n\n---\n\n**슬라이드 1: 표지**\n- 제목: 환경 보호\n- 부제: 우리가 할 일\n\n**슬라이드 2: 문제**\n- 쓰레기\n- 플라스틱\n발표 메모: 천천히\n말하기\n\n**슬라이드 3: 감사합니다**\n\n---\n필요하시면 더 자세히 써 드릴게요!';
  assert.deepEqual(readSlides(ai).map((s) => [s.kind, s.title, s.items.length, s.note]), [['cover', '환경 보호', 1, ''], ['list', '문제', 2, '천천히\n말하기'], ['end', '감사합니다', 0, '']]);
  assert.deepEqual(readSlides('### 슬라이드 1: 표지\n**제목:** 바다 쓰레기\n**부제:** 줄일 수 있을까\n\n### 슬라이드 2: 나\n- 다').map((s) => [s.title, s.items.map((x) => x.text)]), [['바다 쓰레기', ['줄일 수 있을까']], ['나', ['다']]]);
  assert.deepEqual(readSlides('```markdown\n# 가\n\n## 나\n- 다\n```').map((s) => s.items.map((x) => x.text)), [[], ['다']]);
  assert.deepEqual(readSlides(' \n\n'), []);
});
test('내용을 보고 모양을 고름', () => {
  assert.deepEqual(kinds('# 표지\n\n## 숫자\n- 35% 줄어든 시간\n- 150명 하루 손님\n\n## 차례\n1. 묻기: 직접\n2. 재기: 시간\n3. 하기: 바로\n\n## 상자\n- 하나: 설명\n- 둘: 설명\n\n## 견주기\n- 전\n  - 가\n- 뒤\n  - 나\n\n## 말\n> 좋아요\n\n## 표\n| 이름 | 할 일 |\n|---|---|\n| 가 | 나 |\n\n## 그래프\n달\t값\n1월\t10\n2월\t20\n\n## 큰 제목만\n\n## 감사합니다'),
    ['cover', 'number', 'steps', 'cards', 'compare', 'quote', 'table', 'chart', 'section', 'end']);
  assert.equal(kinds('# 표지\n\n## 연락\n이름\t전화\n가\t010-1234-5678\n나\t02-123-4567')[1], 'table'); // 전화번호는 그래프가 아님
  assert.equal(kinds('# 표지\n\n## 할 일\n- 3시에 모이기\n- 5월 안에 끝내기')[1], 'list');
});
test('숫자가 뒤에 와도 큰 숫자·그래프로', () => {
  const page = readSlides('우리 동네\n\n설문 결과\n밥을 줘도 된다 34명\n주면 안 된다 15명\n모르겠다 11명')[1];
  assert.equal(page.kind, 'number');
  assert.ok(kindsFor(page).includes('chart'));
  assert.equal(kinds('가\n\n날짜\n- 꽃 준비 5월 6일\n- 모이기 9시 30분')[1], 'list');
  assert.equal(kinds('가\n\n시도별\n- 서울 9명\n- 부산 8명\n- 대구 7명\n- 광주 6명\n- 울산 5명')[1], 'chart');
  assert.ok(!kindsFor(readSlides('가\n\n값\n- 무게 9kg\n- 사람 8명')[1]).includes('chart')); // 단위가 다르면 한 그래프에 못 그림
});
test('글씨: 큰 숫자는 한 줄, 숫자와 단위는 붙어 있고, 옆 칸끼리 같은 크기', () => {
  const draw = (text, big) => { const p = readSlides(`표지\n\n${text}`)[1]; return layoutOf({ ...p, no: 1 }, THEMES.blue, measure, 2, big).filter((o) => o.op === 'text'); };
  for (const big of [1, 1.6]) {
    const numbers = draw('돈\n- 1,234,567,890원 올해 매출\n- 92% 다시 온 손님\n- 1,284건 받은 전화', big).filter((o) => o.single);
    assert.equal(new Set(numbers.map((o) => o.size)).size, 1);
    for (const o of numbers) assert.equal(wrap(o.paras[0].runs, o.w * 0.95, o.size, measure).length, 1);
    const cards = draw('할 일\n- 배송 늦어짐: 눈이 많이 와서 이틀 늦었다\n- 몰림: 점심에 전화가 몰렸다\n- 반품: 색이 다르다', big);
    assert.equal(new Set(cards.filter((o) => o.paras[0].runs[0].bold && o.y > 100).map((o) => o.size)).size, 1);
  }
  const kept = draw('값\n- 견적은 12만 원 정도다\n- 둘째 줄').flatMap((o) => o.paras.flatMap((p) => p.runs.map((r) => r.text))).join('');
  assert.ok(kept.includes('12만\u00a0원'));
});
test('번호 붙은 줄은 여섯 개가 넘어도 번호가 남음', () => {
  const p = readSlides(`가\n\n순서\n${Array.from({ length: 6 }, (_, i) => `${i + 1}. 일 ${i + 1}: 설명`).join('\n')}`)[1];
  assert.ok(layoutOf({ ...p, no: 1 }, THEMES.blue, measure, 2).some((o) => o.paras?.[0].runs[0].text.startsWith('6. ')));
});
test('그래프: 머리글의 단위와 소수 자리', () => {
  const p = readSlides('가\n\n잔반\n요일\t남긴 양(kg)\n월\t4.2\n화\t3')[1];
  const texts = flatten(layoutOf({ ...p, no: 1 }, THEMES.blue, measure, 2), measure).map((o) => o.text);
  for (const word of ['(kg)', '4.2', '3.0']) assert.ok(texts.includes(word), word);
});
test('인쇄물: 할 말이 종이를 벗어나지 않음', () => {
  for (const note of ['', '짧은 말', '긴 할 말입니다 '.repeat(120)]) { const slides = readSlides(SAMPLES.school.text).map((s, i) => ({ ops: flatten(layoutOf(s, THEMES.green, measure, i + 1), measure), note })); const pages = handout(slides, measure); assert.equal(pages.length, note.length > 100 ? 7 : 4); for (const o of pages.flat()) assert.ok((o.y ?? 0) <= SHEET.height && (o.x ?? 0) >= 0 && !(o.x + (o.w ?? o.width ?? 0) > SHEET.width + 1), JSON.stringify(o)); }
});
test('긴 글과 긴 표는 다음 장으로. 빠지는 줄이 없음', () => {
  const many = Array.from({ length: 23 }, (_, i) => `- 줄 ${i} 이만큼 적은 글입니다`).join('\n');
  const got = readSlides(`# 가\n\n## 많음\n${many}`).slice(1);
  assert.ok(got.length > 2 && got.every((s) => s.title === '많음' && s.items.length <= 9));
  assert.equal(got.flatMap((s) => s.items).length, 23);
  const table = readSlides(`# 가\n\n## 표\n이름\t값\n${Array.from({ length: 25 }, (_, i) => `사람${i}\t글${i}`).join('\n')}`).slice(1);
  assert.deepEqual(table.map((s) => s.table.length), [11, 11, 6]);
});
test('장 옮기기·지우기·넣기', () => {
  const text = '# 가\n나\n\n## 다\n- 라\n\n## 마\n- 바';
  const [, second] = readSlides(text);
  assert.deepEqual(readSlides(movePage(text, second.at, 1)).map((s) => s.title), ['가', '마', '다']);
  assert.deepEqual(readSlides(dropPage(text, second.at)).map((s) => s.title), ['가', '마']);
  assert.deepEqual(readSlides(addPage(text, second.at)).map((s) => s.title), ['가', '다', '새 장', '마']);
  assert.deepEqual(readSlides(addPage('가\n나\n\n다\n라', 0)).map((s) => s.title), ['가', '새 장', '다']);
  assert.deepEqual(readSlides(addPage('슬라이드 1: 가\n슬라이드 2: 나\n- 다', 0)).map((s) => s.title), ['가', '새 장', '나']);
});
test('굵게, 줄 바꿈', () => {
  assert.deepEqual(runsOf('가 **나** 다'), [{ text: '가 ', bold: false }, { text: '나', bold: true }, { text: ' 다', bold: false }]);
  const lines = wrap(runsOf('하나 둘 셋 넷 다섯'), 60, 20, measure);
  assert.ok(lines.length > 2 && lines.every((l) => l.reduce((n, r) => n + r.width, 0) <= 60 + 12));
  assert.equal(wrap(runsOf('가'.repeat(50)), 100, 20, measure).flat().map((r) => r.text).join(''), '가'.repeat(50));
});
/** 어떤 내용이든, 어떤 모양이든 화면 밖으로 나가거나 상자를 넘치지 않음 */
const RARE = { 보통: SAMPLES.school.text, 보고: SAMPLES.report.text, 수업: SAMPLES.lesson.text, 가게: SAMPLES.shop.text,
  긴줄: `# ${'아주 긴 제목 '.repeat(12)}\n${'부제 '.repeat(20)}\n\n## ${'긴 장 제목입니다 '.repeat(8)}\n- ${'띄어쓰기가 있는 긴 줄입니다 '.repeat(9)}\n- ${'붙여쓴긴줄'.repeat(20)}\n\n## 이름\n- ${'긴이름'.repeat(6)}: ${'설명 '.repeat(30)}\n- 짧음: 설명`,
  한줄: '가', 이모지: '# 😀 봄 소풍 🌸\n\n## 준비물 👜\n- 물 💧\n- 도시락 🍙', 빈제목: '## \n- 가\n- 나',
  음수: '# 가\n\n## 이익\n달\t이익\n1월\t-300\n2월\t150\n3월\t0', 큰표: `# 가\n\n## 표\n${Array.from({ length: 11 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r ? `칸 ${r}-${c} 내용` : `이름${c}`)).join('\t')).join('\n')}` };
const PHOTO = { width: 800, height: 1200, image: {}, bytes: new Uint8Array(2), spot: { x: 0.1, y: 0.9 } };
test('모든 글 × 모든 모양 × 모든 디자인: 넘치지 않음', () => {
  for (const [name, text] of Object.entries(RARE)) for (const photo of [undefined, PHOTO]) for (const page of readSlides(text)) for (const kind of new Set([page.kind, ...kindsFor({ ...page, photo })])) for (const theme of Object.values(THEMES)) for (const big of [1, 1.6]) {
    const where = `${name} ${page.title.slice(0, 10)} ${kind} ${theme.name}`;
    const ops = layoutOf({ ...page, photo, kind, no: 1 }, theme, measure, 3, big);
    for (const o of ops) {
      assert.ok(o.x >= 0 && o.y >= 0 && o.w > 0 && o.h > 0 && o.x + o.w <= WIDE + 0.1 && o.y + o.h <= TALL + 0.1, `${where} ${o.op} 밖으로 ${[o.x, o.y, o.w, o.h]}`);
      if (o.op === 'text' && o.size > 11) assert.ok(tall(o.paras, o.w, o.size, o.gap, measure) <= o.h + 0.5, `${where} 상자를 넘침`);
      if (o.op === 'chart') assert.ok(o.series.every((s) => s.values.length === o.labels.length && s.values.every(Number.isFinite)));
    }
    for (const o of flatten(ops, measure)) if (o.op === 'text') assert.ok(o.x >= -1 && o.x + o.width <= WIDE + 1 && o.y <= TALL + 1 && Number.isFinite(o.y), `${where} '${o.text}' ${o.x} ${o.y}`);
  }
});
test('색: 글자가 바탕에서 읽힘', () => {
  const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const gap = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const t of Object.values(THEMES)) for (const [a, b, least] of [[t.ink, t.bg, 7], [t.ink, t.tint, 6], [t.soft, t.bg, 4.5], [t.soft, t.tint, 4.2], [t.on, t.main, 4], [t.coverInk, t.cover, 4], [t.main, t.bg, 3], ['#17191e', t.second, 3]]) assert.ok(gap(a, b) >= least, `${t.name} ${a} ${b} ${gap(a, b).toFixed(2)}`);
});
test('사진 자르기와 눈금', () => {
  const c = cropOf({ photo: PHOTO, w: 300, h: 300 });
  assert.deepEqual([c.left, c.right].map((n) => +n.toFixed(3)), [0, 0]);
  assert.ok(Math.abs(c.top - 1 / 3) < 1e-9 && Math.abs(c.bottom) < 1e-9); // 아래쪽을 남김
  assert.deepEqual(scaleOf([0, 1750]), { low: 0, high: 2000, step: 500 });
  assert.ok(scaleOf([-300, 150]).low <= -300);
  assert.ok(scaleOf([0, 0]).high > 0);
});
test('보기 글과 AI 부탁 글은 우리가 읽는 모양', () => {
  for (const { text, theme } of Object.values(SAMPLES)) { assert.ok(THEMES[theme]); assert.equal(readSlides(text)[0].kind, 'cover'); assert.equal(readSlides(text).every((s) => s.items.every((x) => !/^(메모|- )/.test(x.text))), true); }
  assert.match(promptOf({ topic: '바다', who: '', pages: 8 }), /주제: 바다[\s\S]*8장/);
  const html = readFileSync(at('slides/app.html'), 'utf8');
  for (const key of Object.keys(SAMPLES)) assert.ok(html.includes(`data-sample="${key}"`));
});
