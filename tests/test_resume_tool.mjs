// 이력서 도구: 날짜·경력 기간·글자 수를 바르게 세고, 어떤 내용도 종이에서 빠지거나 밖으로 나가지 않는지. node --test tests/test_resume_tool.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const at = (name) => import(`../wordpress/themes/first-lab/tools/resume/js/${name}.js`);
const [model, { COLORS, layout }, { SAMPLE }, { wordBody }, { esc }] = await Promise.all([at('model'), at('layout'), at('sample'), at('word'), import('../wordpress/themes/first-lab/tools/pdf/js/office.js')]);
const { ageOf, blind, careerMonths, clean, doubts, isBackward, leaks, usualPart, letters, newDoc, period, sorted, spanText, tidyBirth, tidyMonth, tidyPhone, toPaper } = model;
const TODAY = new Date(2026, 11, 29);
/** 화면 없이 재는 자: 한글은 크기만큼, 나머지는 절반 */
const measure = (text, size) => [...text].reduce((n, c) => n + (c.codePointAt(0) < 128 ? 0.5 : 1), 0) * size;

test('날짜·전화를 적는 대로 다듬음', () => {
  for (const [raw, want] of [['201903', '2019.03'], ['2019-3', '2019.03'], ['2019. 3.', '2019.03'], ['19년 3월', '2019.03'], ['98.12', '1998.12'], ['2019.03.05', '2019.03.05'], ['20190305', '2019.03.05'], ['2019년 3월 5일', '2019.03.05'], ['2019.13', '2019.13'], ['2019', '2019'], ['재학 중', '재학 중'], ['', '']]) assert.equal(tidyMonth(raw), want, raw);
  for (const [raw, want] of [['900101', '1990.01.01'], ['19900101', '1990.01.01'], ['1990-1-1', '1990.01.01'], ['050607', '2005.06.07'], ['1990년 1월 1일', '1990.01.01'], ['901301', '901301']]) assert.equal(tidyBirth(raw), want, raw);
  for (const [raw, want] of [['01012345678', '010-1234-5678'], ['0212345678', '02-1234-5678'], ['010 1234 5678', '010-1234-5678'], ['+82 10', '+82 10']]) assert.equal(tidyPhone(raw), want, raw);
  assert.equal(ageOf('961229', TODAY), 30);
  assert.equal(ageOf('961230', TODAY), 29);
  assert.equal(ageOf('모름', TODAY), null);
});

test('경력 기간: 두 끝 달을 넣고, 겹친 달은 한 번만', () => {
  const job = (from, to, now = false) => ({ from, to, now });
  assert.equal(careerMonths([job('2021.03', '2021.05')], TODAY), 3);
  assert.equal(careerMonths([job('2021.01', '2021.12'), job('2021.06', '2022.03')], TODAY), 15);
  assert.equal(careerMonths([job('2020.01', '2022.12'), job('2021.01', '2021.02')], TODAY), 36);
  assert.equal(careerMonths([job('2026.11', '', true)], TODAY), 2);
  assert.equal(careerMonths([job('2021.05', '2021.03'), job('모름', '')], TODAY), 0);
  assert.deepEqual([spanText(3), spanText(12), spanText(27)], ['3개월', '1년', '2년 3개월']);
  assert.ok(isBackward({ from: '2021.05', to: '2021.03' }) && !isBackward({ from: '2021.05', to: '2021.03', now: true }));
  assert.equal(period({ from: '201903', to: '', now: true }), '2019.03 ~ 현재');
  assert.equal(period({ from: '', to: '2019.03' }), '2019.03');
});

test('글자 수', () => {
  assert.deepEqual(letters('가 a\n😀'), { all: 5, tight: 3, bytes: 7 });
  assert.equal(letters('가\r\n나').all, 3);
});

test('차례: 날짜 모르는 줄은 뒤에, 빈 줄은 뺌', () => {
  const rows = [{ from: '2010.03', to: '', name: 'a' }, { from: '', to: '', name: '' }, { from: '모름', to: '', name: 'b' }, { from: '2015.03', to: '', name: 'c' }];
  assert.deepEqual(sorted(rows, 'new').map((r) => r.name), ['c', 'a', 'b']);
  assert.deepEqual(sorted(rows, 'old').map((r) => r.name), ['a', 'c', 'b']);
});

test('밖에서 온 파일은 아는 칸만', () => {
  assert.deepEqual(clean(null), newDoc());
  const doc = clean({ name: 3, look: 'plain', photo: 'https://x/a.jpg', jobs: [{ name: '회사', 나쁨: 1 }, null], essays: 'x' });
  assert.deepEqual([doc.name, doc.look, doc.photo, doc.jobs.length, doc.jobs[0].name, doc.jobs[1].now, doc.essays], ['', 'plain', '', 2, '회사', false, []]);
});

const LONG = '가나다라 마바사 아자차카 타파하 '.repeat(160).trim();
const DOCS = {
  예시: SAMPLE,
  빈것: {},
  이름만: { name: '김하늘' },
  자소서만: { essays: [{ ask: '지원 동기', text: '안녕하세요', limit: '' }] },
  긴것: { ...SAMPLE, address: LONG.slice(0, 300), goal: LONG.slice(0, 200), name: '가'.repeat(60), jobs: [{ ...SAMPLE.jobs[0], work: LONG }, ...SAMPLE.jobs], essays: [{ ask: LONG.slice(0, 200), text: `${LONG}\n\n${LONG}`, limit: '' }] },
  많은것: { ...SAMPLE, jobs: Array.from({ length: 40 }, (_, i) => ({ from: `20${10 + (i % 15)}.03`, to: '', now: false, name: `회사${i}`, role: '사원', work: '' })), papers: Array.from({ length: 60 }, (_, i) => ({ date: '2020.01', name: `자격${i}`, by: '' })) },
  이상한것: { ...SAMPLE, name: '<b>&"\t홍😀', email: `${'a'.repeat(150)}@x.kr`, jobs: [{ from: '언젠가', to: '아직', now: false, name: '㈜\u0001회사', role: '', work: '한 줄\n\n\n두 줄' }] },
};
const flat = (s) => s.replace(/[\s\u0001]/g, '');

test('모든 내용 × 모양 × 색 × 차례 × 서명 × 사진 × 넣을 것 × 블라인드: 빠짐없이 종이 안에', () => {
  let tried = 0;
  for (const [name, raw] of Object.entries(DOCS)) for (const look of ['table', 'plain']) for (const color of Object.keys(COLORS)) for (const order of ['new', 'old']) for (const sign of [true, false]) for (const image of [null, {}]) for (const part of ['all', 'resume', 'essay']) for (const hide of [false, true]) {
    const d = toPaper(clean({ ...raw, look, color, order, sign }), { part, hide });
    const pages = layout(d, { measure, image, today: TODAY });
    const where = [name, look, color, order, sign, Boolean(image), part, hide].join(' ');
    assert.ok(pages.length >= 1, where);
    for (const o of pages.flat()) {
      const [top, bottom] = o.op === 'text' ? [o.y - o.size, o.y] : [o.y, o.y + o.h];
      assert.ok(o.x >= 40 && o.x + (o.width ?? o.w) <= 556 && top >= 40 && bottom <= 830, `${where}: 종이 밖 ${JSON.stringify(o)}`);
    }
    const said = flat(pages.flat().filter((o) => o.op === 'text').map((o) => o.text).join(''));
    const want = [...(d.resume ? [d.goal, ...d.jobs.flatMap((j) => [j.name, j.role, j.work]), ...d.papers.map((p) => p.name), ...d.others.map((o) => o.work), ...d.schools.map((s) => s.major), d.about] : []), ...d.essays.flatMap((e) => [e.ask, e.text])];
    if (name !== '긴것' && name !== '이상한것') for (const w of want) assert.ok(said.includes(flat(w)), `${where}: 빠짐 ${w.slice(0, 30)}`);
    else for (const w of want.filter((t) => t.length > 1000)) assert.equal(said.split('마바사').length >= flat(w).split('마바사').length, true, where);
    if (hide) assert.ok(!/한빛|1996|마포/.test(said), `${where}: 가려야 할 것이 보임`);
    const word = wordBody(d, esc, { hasPhoto: Boolean(image), today: TODAY });
    for (const w of want) assert.ok(flat(word.replace(/<[^>]+>/g, '')).includes(flat(esc(w))), `${where}: 워드에서 빠짐`);
    if (hide) assert.ok(!/한빛|1996|마포/.test(word));
    tried += 1;
  }
  assert.equal(tried, 7 * 2 * 4 * 2 * 2 * 2 * 3 * 2);
});

test('같은 자리에 글이 겹치지 않음', () => {
  for (const look of ['table', 'plain']) for (const raw of Object.values(DOCS)) {
    for (const page of layout(toPaper(clean({ ...raw, look })), { measure, image: {}, today: TODAY })) {
      const texts = page.filter((o) => o.op === 'text');
      texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.y - b.y) >= 8 || a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5, `${look}: ${a.text} / ${b.text}`)));
      const photo = page.find((o) => o.op === 'photo');
      if (photo) for (const t of texts) assert.ok(t.y - t.size >= photo.y + photo.h || t.y <= photo.y || t.x >= photo.x + photo.w || t.x + t.width <= photo.x, `사진 위에 글: ${t.text}`);
    }
  }
});

test('몇 줄만 넘칠 때는 줄 사이를 좁혀 한 쪽에', () => {
  assert.equal(layout(toPaper(clean(SAMPLE), { part: 'resume' }), { measure, today: TODAY }).length, 1);
});

test('블라인드: 글 속에 남은 학교 이름을 찾아 가리고, 원래 것은 그대로', () => {
  const doc = clean({ ...SAMPLE, essays: [{ ask: '성장 과정', text: '한빛대학교에서 배우고 한빛대 신문사에서 일했습니다. 나무고등학교 시절, 대학교 생활.', limit: '' }], jobs: [{ name: '구름대학교', work: '구름대학교 도서관 근무' }] });
  assert.deepEqual(leaks(doc).sort(), ['구름대학교', '나무고등학교', '한빛대학교'].sort());
  const hidden = blind(doc);
  assert.equal(hidden.essays[0].text, '○○대학교에서 배우고 ○○대 신문사에서 일했습니다. ○○고등학교 시절, 대학교 생활.');
  assert.deepEqual([hidden.jobs[0].name, hidden.jobs[0].work], ['구름대학교', '○○대학교 도서관 근무'], '일한 곳 이름은 둠');
  assert.equal(blind(doc, false).essays[0].text, doc.essays[0].text);
  assert.equal(doc.schools[0].name, '한빛대학교');
  assert.deepEqual(leaks(clean(SAMPLE)), []);
});

test('저장 전에 다시 볼 것', () => {
  assert.deepEqual(doubts(clean(SAMPLE), TODAY), []);
  assert.deepEqual(doubts(newDoc(), TODAY), ['이름이 비어 있음']);
  const bad = clean({ name: '가', birth: '2030.13.45', phone: '010-12-99999999', email: 'a@@b', schools: [{ from: '2021.03', to: '2019.02', name: '나무대' }], jobs: [{ from: '2024년13월', name: '회사' }], essays: [{ ask: '지원 동기', text: '가나다', limit: '2' }] });
  assert.deepEqual(doubts(bad, TODAY), ["생년월일 '2030.13.45'", "휴대폰 '010-12-99999999'", "이메일 'a@@b'", '학력 나무대: 끝난 달이 시작한 달보다 앞', "경력 회사의 날짜 '2024년13월'", '지원 동기: 1자 넘음']);
  for (const phone of ['01012345678', '02-123-4567', '070-1234-5678', '+82 10-1234-5678', '1588-1234']) assert.deepEqual(doubts(clean({ name: '가', phone }), TODAY), [], phone);
  assert.deepEqual(doubts(clean({ name: '가', schools: [{ from: '2019', to: '재학 중', name: 'x' }] }), TODAY), [], '해만 적거나 말로 적은 것은 됨');
});

test('자기소개서만 쓴 사람: 빈 이력서는 빼고, 이름과 지원할 곳은 넣음', () => {
  const doc = clean({ name: '김하늘', phone: '01000000000', goal: '가나상사', essays: [{ ask: '지원 동기', text: '안녕하세요' }] });
  assert.equal(usualPart(doc), 'essay');
  assert.equal(usualPart(clean(SAMPLE)), 'all');
  const said = layout(toPaper(doc), { measure, today: TODAY }).flat().map((o) => o.text ?? '').join('|');
  assert.ok(!said.includes('이 력 서') && /김하늘\s+010-0000-0000/.test(said) && said.includes('가나상사'), said);
  assert.ok(/김하늘[\s\S]*가나상사/.test(wordBody(toPaper(doc), esc, { today: TODAY })));
});

test("'한 일'이 길면 종이 너비로", () => {
  const long = '가나다라마 '.repeat(20);
  const pages = layout(toPaper(clean({ jobs: [{ from: '2020.01', name: '회사', work: long }] })), { measure, today: TODAY });
  assert.ok(pages[0].some((o) => o.op === 'text' && o.width > 400));
});
