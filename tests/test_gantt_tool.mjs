// 추진일정표 도구의 셈: 적은 글·표 읽기, 날짜 셈, 이어 붙인 일정 밀기, 칸 나누기, 종이 자리, 엑셀·달력 파일
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const HOME = new URL('../wordpress/themes/first-lab/tools/gantt/js/', import.meta.url);
const [dates, read, plans, columns, layouts, writes, paint, { SAMPLES }] = await Promise.all(['dates', 'read', 'plan', 'columns', 'layout', 'write', 'paint', 'samples'].map((name) => import(new URL(`${name}.js`, HOME))));
const { countDays, endAfter, fromIso, iso, spanText, monthText } = dates;
const { blankPlan, fromOutline, fromPaste, fromText, isBehind, LOOKS, COLORS, rowsOf, settle, spanOf, toJobs, toText, UNITS } = plans;
const NOW = fromIso('2026-12-31');
const jobsOf = (text, more = {}) => fromText(text, { today: NOW, ...more });
const say = (job) => (job.kind === 'head' ? `[${job.name}]` : [job.name, iso(job.start), iso(job.end), job.who, job.done || ''].join('|'));
const planOf = (text, more = {}) => settle({ ...blankPlan(), jobs: jobsOf(text, more), ...more });
const measure = (text, size) => [...text].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.55), 0) * size;

test('날짜를 적는 여러 방법을 읽음', () => {
  const cases = {
    '시장조사 1/4~1/15 김민수 50%': '시장조사|2027-01-04|2027-01-15|김민수|50',
    '1월 4일~15일 요구사항 분석': '요구사항 분석|2027-01-04|2027-01-15||',
    '테스트 (1월 18일(월) ~ 2월 5일(금))': '테스트|2027-01-18|2027-02-05||',
    '설계 1~3월': '설계|2027-01-01|2027-03-31||',
    '연장 11월~2월': '연장|2026-11-01|2027-02-28||',
    '배포 2분기': '배포|2027-04-01|2027-06-30||',
    '실험 2027.3.2.~2027.4.30.': '실험|2027-03-02|2027-04-30||',
    '납품 20270302': '납품|2027-03-02|2027-03-02||',
    "정산 '27.3.2 ~ 3.5": '정산|2027-03-02|2027-03-05||',
    '서버 2월 2~4주 (담당: 박지훈)': '서버|2027-02-08|2027-02-26|박지훈|',
    '화면 2월 2주~3월 1주': '화면|2027-02-08|2027-03-05||',
    '교육 1월 초': '교육|2027-01-01|2027-01-10||',
    '홍보 3월 1일부터 3월 20일까지 최유진': '홍보|2027-03-01|2027-03-20|최유진|',
    '교정 1/4부터 2주': '교정|2027-01-04|2027-01-15||',
    'iOS 17.2 대응 1/4~1/6': 'iOS 17.2 대응|2027-01-04|2027-01-06||',
    '2차 회의 1/7': '2차 회의|2027-01-07|2027-01-07||',
    '101호 도배 1.4~1.6': '101호 도배|2027-01-04|2027-01-06||',
    '계획 1~2개월차': '계획|2027-01-01|2027-02-28||',
    '조사 2주차': '조사|2027-01-11|2027-01-15||',
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(say(jobsOf(text)[0]), want, text);
});

test('해를 안 적은 날짜는 앞에 읽은 일정보다 뒤로 감', () => {
  assert.deepEqual(jobsOf('시작 1/4\n최종보고 12월 말\n정산 내년 준비 11월').map(({ start }) => iso(start).slice(0, 7)), ['2027-01', '2027-12', '2027-11']);
  assert.deepEqual(jobsOf('준비 11월\n시행 1월').map(({ start }) => iso(start).slice(0, 7)), ['2026-11', '2027-01']);
});

test('길이만 적으면 앞 일정 뒤에 이어 붙고, 앞이 밀리면 같이 밀림', () => {
  const plan = planOf('철거 1/4~1/6\n목공 5일\n도배 3일\n청소 1주');
  assert.deepEqual(plan.jobs.map(say), ['철거|2027-01-04|2027-01-06||', '목공|2027-01-07|2027-01-13||', '도배|2027-01-14|2027-01-18||', '청소|2027-01-19|2027-01-25||']);
  const lengths = plan.jobs.map(({ start, end }) => countDays(start, end, true));
  plan.jobs[0].end += 2;
  settle(plan);
  assert.deepEqual(plan.jobs.map(({ start, end }) => countDays(start, end, true)).slice(1), lengths.slice(1), '일하는 날 수는 그대로');
  plan.jobs.slice(1).forEach((job, i) => { const front = plan.jobs[i]; assert.ok(job.start > front.end && !dates.isRest(job.start)); assert.equal(countDays(front.end + 1, job.start, true), 1, '바로 다음 일하는 날'); });
});

test('서로 물고 도는 이어 붙임은 끊고, 지운 일정에 붙은 것은 제자리에 둠', () => {
  const plan = planOf('가 1/4~1/6\n나 2일\n다 2일');
  const [a, b, c] = plan.jobs;
  assert.ok(isBehind(plan.jobs, c.id, a.id) && !isBehind(plan.jobs, a.id, c.id));
  a.after = c.id;
  settle(plan);
  assert.ok(!plan.jobs.every(({ after }) => after));
  plan.jobs = [a, c];
  const { start } = c;
  settle(plan);
  assert.equal(c.start, start);
  assert.equal(c.after, undefined);
  assert.ok(b);
});

test('쉬는 날을 빼고 셈: 설 연휴와 대체공휴일까지', () => {
  assert.equal(countDays(fromIso('2027-01-04'), fromIso('2027-01-17'), true), 10);
  assert.equal(iso(endAfter(fromIso('2027-02-05'), 2, true)), '2027-02-10', '설 연휴(6~8일)와 대체공휴일(9일)을 건너뜀');
  for (let start = NOW; start < NOW + 400; start += 7) for (const n of [1, 3, 10, 44]) for (const isWork of [true, false]) assert.equal(countDays(dates.openDay(start, isWork), endAfter(start, n, isWork), isWork), n);
});

test('표를 읽음: 제목 줄, 묶음 칸, 월마다 표시한 칸, 제목 없는 표', () => {
  const names = (text) => fromPaste(text, { today: NOW }).jobs.map(say);
  assert.deepEqual(names('| 단계 | 작업 | 시작일 | 종료일 | 담당 | 진행률 |\n|---|---|---|---|---|---|\n| 기획 | 요구사항 | 2027-01-04 | 2027-01-15 | 김민수 | 100% |\n| | 화면 | 2027-01-18 | 2027-01-29 | 이서연 | 30% |\n| 개발 | 서버 | 2027-02-01 | 2027-03-12 | 박지훈 | |'),
    ['[기획]', '요구사항|2027-01-04|2027-01-15|김민수|100', '화면|2027-01-18|2027-01-29|이서연|30', '[개발]', '서버|2027-02-01|2027-03-12|박지훈|']);
  assert.deepEqual(names('세부 추진내용\t1월\t2월\t3월\t4월\t비고\n문헌 조사\t■\t■\t\t\t\n실험\t\t■\t■\t■\t\n보고서\t\t\t\t●\t'), ['문헌 조사|2027-01-01|2027-02-28||', '실험|2027-02-01|2027-04-30||', '보고서|2027-04-01|2027-04-30||']);
  assert.deepEqual(names('시장조사\t2027. 1. 4\t2027. 1. 15\n개발\t2027. 1. 18\t2027. 2. 26'), ['시장조사|2027-01-04|2027-01-15||', '개발|2027-01-18|2027-02-26||']);
  assert.deepEqual(names('작업\t기간\t담당\n장판\t1/12~1/13\t김'), ['장판|2027-01-12|2027-01-13|김|']);
  assert.equal(read.readGrid([['이름', '전화'], ['김민수', '010-1234-5678']], { today: NOW })?.some(({ kind, start }) => kind === 'job' && start !== undefined) ?? false, false, '일정이 아닌 표');
});

test('통째로 붙인 글: 챗GPT 답, 딸린 목록, 주차·분기 칸 표, D-30, 머메이드', () => {
  const of = (text) => { const { title, isWork, jobs } = fromPaste(text, { today: NOW }); return { title, isWork, jobs: jobs.map(say), all: jobs }; };
  const answer = of('좋아요! 아래는 정리한 일정표입니다.\n\n## 📅 전체 일정\n\n**1단계: 기획 (1월 4일 ~ 1월 15일)**\n- 요구사항 분석: 1/4 ~ 1/8 (담당: 김민수)\n- 화면 설계: 1/11 ~ 1/15\n\n---\n필요하시면 엑셀 표로도 만들어 드릴게요!');
  assert.equal(answer.title, '전체 일정');
  assert.deepEqual(answer.jobs, ['[1단계: 기획]', '요구사항 분석|2027-01-04|2027-01-08|김민수|', '화면 설계|2027-01-11|2027-01-15||']);
  assert.deepEqual(of('1주차 (1/4~1/8)\n- 분석\n- 설계\n2주차 (1/11~1/15)\n- 개발').jobs, ['[1주차]', '분석|2027-01-04|2027-01-08||', '설계|2027-01-04|2027-01-08||', '[2주차]', '개발|2027-01-11|2027-01-15||']);
  assert.deepEqual(of('### 1단계: 기획\n- 기간: 1/4 ~ 1/15\n- 담당: 김민수\n- 주요 내용: 정리\n### 2단계: 개발\n- 기간: 1/18 ~ 2/26').jobs, ['1단계: 기획|2027-01-04|2027-01-15|김민수|', '2단계: 개발|2027-01-18|2027-02-26||']);
  assert.deepEqual(of('| 단계 | 세부 내용 | 1주 | 2주 | 3주 |\n|---|---|---|---|---|\n| 기획 | 조사 | ■ | ■ | |\n| | 설계 | | ■ | ■ |').jobs, ['[기획]', '조사|2027-01-04|2027-01-15||', '설계|2027-01-11|2027-01-22||']);
  assert.deepEqual(of('추진 내용\t1월\t\t\t\t2월\t\t\t\n\t1\t2\t3\t4\t1\t2\t3\t4\n설계\t\t\t■\t■\t■\t\t\t').jobs, ['설계|2027-01-18|2027-02-05||']);
  assert.deepEqual(of('| 항목 | 1Q | 2Q | 3Q | 4Q |\n|---|---|---|---|---|\n| 개발 | | ○ | ○ | |').jobs, ['개발|2027-04-01|2027-09-30||']);
  assert.deepEqual(of('D-day 3/20 행사\nD-14 초대장 발송\nD-30~D-20 장소 예약').jobs, ['행사|2027-03-20|2027-03-20||', '초대장 발송|2027-03-06|2027-03-06||', '장소 예약|2027-02-18|2027-02-28||']);
  assert.deepEqual(of('상반기 시범\n하반기 확대').jobs, ['시범|2027-01-01|2027-06-30||', '확대|2027-07-01|2027-12-31||']);
  const drawn = '```mermaid\ngantt\n    title 개발 일정\n    dateFormat YYYY-MM-DD\n    section 기획\n    분석 :done, a1, 2027-01-04, 5d\n    설계 :a2, after a1, 3d\n    section 개발\n    구현 :crit, 2027-01-18, 2027-01-29\n    발표 :milestone, m1, 2027-01-29, 0d\n```';
  assert.deepEqual({ ...of(drawn), all: null }, { title: '개발 일정', isWork: false, all: null, jobs: ['[기획]', '분석|2027-01-04|2027-01-08||100', '설계|2027-01-09|2027-01-11||', '[개발]', '구현|2027-01-18|2027-01-29||', '발표|2027-01-29|2027-01-29||'] });
  const { all } = of(drawn);
  assert.equal(all[2].after, all[1].id);
  assert.equal(of(drawn.replace('section 기획', 'excludes weekends\n    section 기획')).jobs[2], '설계|2027-01-11|2027-01-13||', '주말을 빼라고 적혀 있으면 뺌');
});

test('색으로만 칠한 칸도 읽음. 흰색과 줄무늬는 빼고', () => {
  const files = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="A&amp;B" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/styles.xml': '<styleSheet><fills count="4"><fill><patternFill/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6080D0"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor theme="0" tint="-0.1"/></patternFill></fill></fills><cellXfs><xf fillId="0"/><xf fillId="1"/><xf fillId="2"><alignment/></xf><xf fillId="3"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<sheetData><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"/><c r="C2" s="1"/><c r="D2" s="2"/></row><row r="3"><c r="A3" s="3"><v>2</v></c><c r="B3" s="3"/><c r="C3" s="3"/><c r="D3" s="1"/></row></sheetData>',
  };
  const painted = paint.paintedCells((name) => files[name] ?? '');
  const grid = paint.withMarks([['추진 내용', '1월', '2월', '3월'], ['조사'], ['설계']], painted.get('A&B'));
  assert.deepEqual(toJobs(read.readGrid(grid, { today: NOW }), { today: NOW, isWork: true }).map(say), ['조사|2027-01-01|2027-02-28||', '설계|2027-03-01|2027-03-31||']);
});

test('글로 보기는 그대로 돌아옴: 단계·담당·진행·이어 붙임·색', () => {
  for (const { text } of Object.values(SAMPLES)) {
    const plan = planOf(text);
    plan.jobs[1].color = 3;
    plan.jobs.at(-1).done = 40;
    const words = toText(plan);
    const again = fromOutline(words, plan, NOW);
    assert.equal(toText({ jobs: again }), words);
    assert.equal(again[1].color, 3);
    assert.deepEqual(again.map(({ id }) => id), plan.jobs.map(({ id }) => id));
  }
});

test('묶음의 기간과 진행률은 아래 일정들을 합친 것', () => {
  const [head] = rowsOf(planOf('[기획]\n가 1/4~1/8 100%\n나 1/11~1/15\n[개발]\n다 2/1~2/5'));
  assert.equal(spanText(head.start, head.end), '1/4~1/15');
  assert.equal(head.done, 50);
  assert.equal(monthText(fromIso('2027-01-01'), fromIso('2027-03-31')), '1월~3월');
  assert.equal(monthText(fromIso('2027-01-01'), fromIso('2027-03-30')), '');
});

test('칸은 빈틈없이 이어지고 모든 일정을 덮음: 모든 단위 × 여러 길이', () => {
  for (const unit of ['day', 'week', 'month', 'quarter']) for (const days of [1, 9, 40, 200, 900]) for (const start of [NOW, NOW + 31, NOW + 60]) {
    const span = { start, end: start + days - 1 };
    const list = columns.columnsOf(span, unit);
    list.forEach((one, i) => { assert.ok(one.to >= one.from); if (i) assert.equal(one.from, list[i - 1].to + 1); });
    assert.ok(list[0].from <= span.start && list.at(-1).to >= span.end);
    assert.deepEqual(columns.cellsOf(list, span), { from: 0, to: list.length - 1 });
    assert.equal(columns.groupsOf(list).reduce((n, { count }) => n + count, 0), list.length);
    assert.ok(columns.columnsOf(span, columns.unitFor(unit, span)).length <= 80, '너무 잘게 나누지 않음');
  }
});

const LONG = Array.from({ length: 70 }, (_, i) => (i % 9 ? `${'아주 길고 긴 추진 내용 '.repeat((i % 4) + 1)}${i} 1/${(i % 27) + 1}~${(i % 11) + 2}/20 담당부서${i}` : `[단계 ${i}]`)).join('\n');
test('종이에서 글자가 칸을 넘거나 막대가 표 밖으로 나가지 않음: 모든 예시 × 단위 × 모양 × 색 × 종이', () => {
  for (const text of [...Object.values(SAMPLES).map((one) => one.text), LONG]) for (const unit of Object.keys(UNITS)) for (const look of Object.keys(LOOKS)) for (const color of Object.keys(COLORS)) for (const [paper, isTrim] of [[{ width: 842, height: 595 }, false], [{ width: 595, height: 842 }, false], [{ width: 842, height: 595 }, true]]) {
    const plan = { ...planOf(text), title: '긴 제목 '.repeat(4), unit, look, color, shows: { who: true, span: true, done: true } };
    const { page, pages } = layouts.drawTable(plan, { paper, measure, isTrim });
    for (const ops of pages) for (const op of ops) {
      const [x, w, y, h] = op.op === 'rect' ? [op.x, op.w, op.y, op.h] : [op.x, op.width, op.y - op.size, op.size];
      assert.ok([x, y, w, h].every(Number.isFinite) && w >= 0 && h >= 0, JSON.stringify(op));
      assert.ok(x >= -0.5 && x + w <= page.width + 0.5 && y >= -0.5 && y + h <= page.height + 0.5, `${JSON.stringify(op)} ${JSON.stringify(page)}`);
      if (op.room) assert.ok(op.width <= op.room.w + 1, `글이 칸을 넘음 ${op.text} ${op.width} ${op.room.w}`);
    }
    const names = pages.flat().filter(({ op }) => op === 'text').map(({ text: words }) => words).join('').replace(/\s/g, '');
    for (const { name, kind } of plan.jobs) if (kind === 'head') assert.ok(names.includes(name.replace(/\s/g, '')), name);
    assert.ok(isTrim ? pages.length === 1 : pages.length < 12);
  }
});

test('엑셀: 식과 셈한 값이 맞고, 다시 읽으면 같은 일정', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gantt-'));
  try {
    for (const [key, { text, title }] of Object.entries(SAMPLES)) {
      const plan = { ...planOf(text), title };
      const file = path.join(dir, `${key}.xlsx`);
      writeFileSync(file, Buffer.from(await writes.toXlsx(plan)));
      const { load, rows } = JSON.parse(execFileSync('python3', ['-I', '-c', `
import json, sys, zipfile, re
import xml.dom.minidom as dom
z = zipfile.ZipFile(sys.argv[1])
for name in z.namelist():
    if name.endswith(('.xml', '.rels')): dom.parseString(z.read(name))
sheet = z.read('xl/worksheets/sheet1.xml').decode()
rows = re.findall(r'<row r="(\\d+)"[^>]*>(.*?)</row>', sheet)
print(json.dumps({'load': z.testzip() or '', 'rows': [re.findall(r'<c r="([A-F])\\d+"[^>/]*>(.*?)</c>', row) for n, row in rows if int(n) >= 6]}))`, file], { encoding: 'utf8' }));
      assert.equal(load, '');
      rowsOf(plan).forEach((row, i) => {
        const cells = Object.fromEntries(rows[i]);
        const value = (inner) => Number(/<v>(.*?)<\/v>/.exec(inner)[1]);
        assert.equal(value(cells.C) + dates.dayNo(1899, 12, 30), row.start);
        assert.equal(value(cells.D) + dates.dayNo(1899, 12, 30), row.end);
        assert.equal(/<f>/.test(cells.C), row.kind === 'head' || Boolean(row.after), '묶음과 이어 붙인 일정의 시작은 식');
      });
    }
  } finally { rmSync(dir, { recursive: true }); }
});

test('엑셀에서 고친 날짜는 따르고, 단계·이어 붙임·색은 쪽지에서 되살림', async () => {
  const { memoRows, withMemo } = await import(new URL('memo.js', HOME));
  const plan = { ...planOf('[준비]\n조사 1/4~1/8\n설계 3일\n[개발]\n제작 2주'), look: 'cell', unit: 'month' };
  plan.jobs[1].color = 2;
  const seen = rowsOf(plan).map(({ name, start, end }) => ({ kind: 'job', name, who: '', done: 0, start, end }));
  const back = withMemo(memoRows(plan), seen);
  assert.equal(back.look.look, 'cell');
  const jobs = toJobs(back.found, { today: NOW, isWork: true });
  assert.equal(toText({ jobs }), toText(plan));
  assert.equal(jobs[1].color, 2);
  seen[2].start += 7; seen[2].end += 7;
  assert.deepEqual(toJobs(withMemo(memoRows(plan), seen).found, { today: NOW, isWork: true }).map(({ after }) => Boolean(after)), [false, false, false, false, false], '엑셀에서 옮긴 것은 그 날짜에');
  assert.deepEqual(fromPaste('WBS\t업무\t시작\t완료\n1\t기획\t1/4\t1/15\n1.1\t조사\t1/4\t1/8\n1.2\t설계\t1/11\t1/15', { today: NOW }).jobs.map(say), ['[기획]', '조사|2027-01-04|2027-01-08||', '설계|2027-01-11|2027-01-15||'], '번호 표의 위쪽 줄은 단계');
});

test('예시와 이름이 같은 일정을 새로 적어도 이어 붙음이 남고, 밀거나 옮겨도 서로 안 겹침', async () => {
  const { fromOutline, pushLater, shiftAll } = await import(new URL('plan.js', HOME));
  const plan = planOf('철거 1/4~1/5\n목공 1/6~1/7\n도배 1/8');
  plan.jobs = fromOutline('철거 2일\n전기 1일\n목공 4일\n도배 2일\n장판 1일', plan, NOW);
  assert.deepEqual(plan.jobs.map(({ after }) => Boolean(after)), [false, true, true, true, true]);
  assert.equal(say(plan.jobs[0]).split('|')[1], '2027-01-04', '길이만 적으면 전에 시작하던 날부터');
  assert.equal(say(plan.jobs[4]).split('|')[1], '2027-01-15');
  plan.jobs[2].end = dates.fromIso('2027-01-13');
  settle(plan);
  assert.equal(say(plan.jobs[4]).split('|')[1], '2027-01-18', '목공이 하루 늘면 끝도 하루 뒤');

  const loose = planOf('철거 1/4~1/5\n전기 1/6\n목공 1/7~1/12\n장판 1/15\n잔치 1/16');
  shiftAll(loose, dates.fromIso('2027-01-06'));
  assert.deepEqual(loose.jobs.map(say).map((one) => one.split('|').slice(1, 3).join('~').slice(5)), ['01-06~2027-01-07', '01-08~2027-01-08', '01-11~2027-01-14', '01-19~2027-01-19', '01-18~2027-01-18'], '쉬는 날을 빼고 같은 간격으로');
  const late = planOf('철거 1/4~1/5\n전기 1/6\n목공 1/7~1/12');
  late.jobs[0].end += 1;
  pushLater(late, late.jobs[0], late.jobs[0].end - 1);
  assert.deepEqual(late.jobs.map(say).map((one) => one.split('|')[1]), ['2027-01-04', '2027-01-07', '2027-01-08']);
});

test('어떤 날짜를 어떤 차례로 적어도 멎지 않고, 해를 적은 뒤의 달은 그 해로', () => {
  const said = ['2027년 1월~4월', '2029년 7월~12월', '2029년 12월', '1/4~1/15', '3월 2주~4월 1주', '상반기', '2030년 4분기', '1~3개월차', '1주차', 'Day 5', 'D-30', '2/30', '13월 40일', '12월 말~1월 초', '99년 1월', '2주', '', '2050.1.1~2050.12.31', '1/4~'];
  for (const a of said) for (const b of said) for (const c of ['', '3년 2월', '5월~2월']) for (const isWork of [true, 'six', false]) for (const read of [(text) => fromPaste(text, { today: NOW }).jobs, (text) => fromText(text, { today: NOW, isWork })]) {
    for (const { kind, start, end } of read(`가 ${a}\n나 ${b}\n다 ${c}`)) if (kind === 'job') assert.ok(Number.isInteger(start) && end >= start, `${a} | ${b} | ${c}`);
  }
  assert.equal(fromPaste('본 실험 2028년 1월~12월\n자료 분석 2029년 1월~6월', { today: NOW }).jobs.map(say)[1], '자료 분석|2029-01-01|2029-06-30||');
  for (const [text, wrong] of [['답례품 13월 40일', '13월 40일'], ['회의 2/30', '2/30'], ['24/7 점검', ''], ['27/1/4~27/1/8', ''], ['2월 29일', ''], ['1/4~1/15', ''], ['12개월 30일', '']]) assert.equal(read.wrongDay(text), wrong, text);
});

test('토요일은 일하는 날로: 일요일과 공휴일만 빼고 셈, 몇 주를 옮기면 요일 그대로', async () => {
  const jobs = fromText('터파기 2/1 4일\n철근 3일\n거푸집 3일\n타설 1일\n양생 5일\n해체 2일', { today: NOW, isWork: 'six' });
  const plan = { ...blankPlan(), isWork: 'six', jobs };
  settle(plan);
  assert.deepEqual(plan.jobs.map(say).map((one) => one.split('|').slice(1, 3).map((day) => day.slice(5)).join('~')), ['02-01~02-04', '02-05~02-11', '02-12~02-15', '02-16~02-16', '02-17~02-22', '02-23~02-24'], '2월 6~9일은 설 연휴');
  const { recount } = await import(new URL('plan.js', HOME));
  const same = planOf('터파기 2/1 4일\n철근 3일\n거푸집 3일\n타설 1일\n양생 5일\n해체 2일');
  recount(same, 'six');
  assert.deepEqual(same.jobs.map(say), plan.jobs.map(say), '나중에 바꿔도 적은 일수는 그대로');
  const sheet = Buffer.from(await writes.toXlsx(plan));
  assert.ok(sheet.length > 1000);
  const { shiftAll } = await import(new URL('plan.js', HOME));
  const loose = planOf('장소 예약 3/1~3/12\n초대장 3/15~3/26\n꾸미기 4/5~4/16');
  shiftAll(loose, loose.jobs[0].start + 7);
  assert.deepEqual(loose.jobs.map(say).map((one) => one.split('|').slice(1, 3).map((day) => day.slice(5)).join('~')), ['03-08~03-19', '03-22~04-02', '04-12~04-23']);
});

test('달력 파일: 끝나는 날의 다음 날까지, 한 줄은 75바이트 안', () => {
  const ics = writes.toIcs({ ...planOf(`${'긴 이름, 쉼표; '.repeat(12)} 1/4~1/15 김민수\n보고 3/5`), title: '일정' });
  assert.match(ics, /DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270116/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270305\r\nDTEND;VALUE=DATE:20270306/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
});

test('파일에서 읽은 일정도 같은 길로: 길이만 있는 것은 이어 붙음', () => {
  const jobs = toJobs(read.readGrid([['작업', '일수'], ['철거', '2'], ['목공', '3일']], { today: NOW }), { today: NOW, isWork: true });
  assert.equal(jobs[1].after, jobs[0].id);
  assert.equal(countDays(jobs[1].start, jobs[1].end, true), 3);
  assert.ok(spanOf({ jobs }));
  assert.ok(readFileSync(new URL('app.js', HOME), 'utf8').includes("classList.add('is-ready')"));
});
test('쉬는 날은 막대마다 같은 규칙으로 옅게: 쉬는 날에 시작한 일정도 가운데 주말은 옅음', () => {
  const plan = planOf('다 1/2~1/15\n라 1/4~1/15\n마 1/9~1/10', { unit: 'day' });
  const cells = columns.columnsOf(spanOf(plan), 'day', { isWork: true });
  const off = (row) => cells.filter((column) => column.from >= row.start && column.from <= row.end && plans.isOff(column, row, true)).map(({ from }) => iso(from).slice(5));
  assert.deepEqual(plan.jobs.map(off), [['01-09', '01-10'], ['01-09', '01-10'], []]);
});

test('거꾸로 적은 날짜를 알아챔 (해를 넘기는 것은 아님)', () => {
  assert.deepEqual(['홍보 1/10~1/3', '홍보 1/3~1/10', '홍보 12/20~1/5', '홍보 2주'].map(read.isBackward), [true, false, false, false]);
});
