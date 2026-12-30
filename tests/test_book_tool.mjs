// 전자책 만들기의 계산 부분 검사: node --test tests/test_book_tool.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/book/', import.meta.url);
const T = await import(new URL('js/text.js', TOOL));
const { bookFiles, LOOK, tree } = await import(new URL('js/epub.js', TOOL));
const C = await import(new URL('js/cover.js', TOOL));
const P = await import(new URL('js/plan.js', TOOL));

const body = (n, tail = '') => Array.from({ length: n }, (_, i) => `그는 ${i}번째로 창밖을 보았다. 바람이 불었다.${tail}`).join('\n');
const titles = (raw, how) => T.findHeads(T.toParas(raw), how).map(({ title, level }) => `${level} ${title}`);

test('장 제목인 줄과 아닌 줄을 가림', () => {
  for (const [line, want] of [['제12화', 2], ['12화 - 그 밤', 2], ['<제3장> 귀향', 2], ['EP.03 비', 2], ['Chapter 4: Rain', 2], ['프롤로그', 2], ['에필로그 1', 2], ['■ 1부 ■', 1], ['제2권', 1], ['제 십이 장 겨울', 2], ['외전 2. 그 후', 2], ['달빛 산책 12화', 2], ['제1절 총칙', 3], ['작가의 말', 2], ['들어가며', 2], ['삼 장 겨울', 2], ['제이부', 1]]) assert.equal(T.headOf(line)?.level, want, line);
  for (const line of ['3회 이상 갔다.', '3회 이상', '1장의 사진이 있었다', '2장 째 넘기다', '서문을 열었다.', '장마', '본론으로 들어가자', '그는 1화를 보았다.', '', '   ', '2026년 12월 8일', '이사장', '사회', '사과', '일부', '이장', '1. 서론은 이렇게 시작한다.']) assert.equal(T.headOf(line), null, line);
  assert.equal(T.headOf('<제3장> 귀향').title, '제3장 귀향');
});
test('부와 장의 깊이, 앞의 차례 쪽은 장으로 안 봄', () => {
  assert.deepEqual(titles(`책\n\n차례\n제1부 봄\n제1화 만남\n제2화 비\n\n제1부 봄\n제1화 만남\n${body(9)}\n제2화 비\n${body(9)}\n3회 이상 갔다.`), ['2 차례', '1 제1부 봄', '2 제1화 만남', '2 제2화 비']);
  assert.deepEqual(titles(`제1화\n${body(5)}\n제2화\n${body(5)}`), ['1 제1화', '1 제2화']);
});
test('부 바로 뒤에 붙은 장은 차례 쪽이 아님', () => assert.deepEqual(titles(`1부\n이야기 1화\n${body(9)}\n이야기 2화\n${body(9)}\n2부\n이야기 1화\n${body(9)}`), ['1 1부', '2 이야기 1화', '2 이야기 2화', '1 2부', '2 이야기 1화']));
test('숫자만 있는 제목은 차례로 늘고 사이에 글이 있을 때만', () => {
  assert.deepEqual(titles(`1\n${body(9)}\n2\n${body(9)}\n3\n${body(9)}`), ['1 1', '1 2', '1 3']);
  assert.deepEqual(titles(`1. 만남\n${body(9)}\n2. 비\n${body(9)}\n3. 끝\n${body(9)}`), ['1 1. 만남', '1 2. 비', '1 3. 끝']);
  assert.deepEqual(titles(`준비물\n1. 물\n2. 소금\n3. 감자\n${body(9)}`), []);
});
test('나누는 방법을 고르면 그대로', () => {
  const raw = `가\n${body(3)}\n\n\n\n나\n${body(3)}\n\n\n\n이야기 셋\n${body(3)}`;
  assert.equal(titles(raw, { way: 'gap' }).length, 3);
  assert.deepEqual(titles(raw, { way: 'word', word: '이야기' }), ['2 이야기 셋']);
  assert.deepEqual(titles(raw, { way: 'none' }), []);
  assert.deepEqual(titles(raw, { way: 'word', word: ' ' }), []);
});
test('글씨만 큰 줄은 뒤에 글이 있을 때만 제목', () => {
  const big = (text) => ({ text, gap: 0, big: 1 });
  const small = { text: '본문 글이 길게 이어집니다. '.repeat(8), gap: 0 };
  assert.deepEqual(T.findHeads([small, big('첫째 이야기'), small, big('둘째 이야기'), small]).map(({ at }) => at), [1, 3]);
  assert.deepEqual(T.findHeads([small, big('공고 알림'), big('2026년 12월 8일'), big('이사장'), small]), []);
});
test('폭에 맞춰 끊긴 줄만 잇고, 원래 짧은 줄은 그대로', () => {
  const long = '오래된 창고 앞에서 그는 한참을 서 있었다. 문을 열면 무엇이 나올지 알 수 없었기 때문이다. '.repeat(12);
  const words = []; let line = '';
  for (const word of long.split(' ')) { if (T.widthOf(`${line} ${word}`) > 70) { words.push(line); line = word; } else line = line ? `${line} ${word}` : word; }
  words.push(line);
  const raw = [...words, '', ...words, '', ...words].join('\n');
  assert.equal(T.toParas(raw).length, 3);
  assert.equal(T.toParas(raw)[0].text, long.trim());
  const cut = Array.from({ length: Math.ceil(long.length / 35) }, (_, i) => long.slice(i * 35, i * 35 + 35)); // 글자 수로 자른 글
  assert.ok(T.toParas([...cut, '', ...cut].join('\n')).length <= 2);
  assert.equal(T.toParas(body(60)).length, 60);
  assert.equal(T.toParas(raw, { join: false }).length, words.length * 3);
});
test('파일 이름에서 책 제목과 지은이', () => {
  for (const [name, title, author] of [['[김하늘] 달빛 산책 1-58 (완).txt', '달빛 산책', '김하늘'], ['달빛 산책 1~120화 완결 @누구.txt', '달빛 산책', ''], ['[텍본] 가을 (1권).txt', '가을', ''], ['회사규정.hwp', '회사규정', ''], ['1984.txt', '1984', '']]) assert.deepEqual(T.nameToBook(name), { title, author }, name);
});

test('시집처럼 빈 줄로만 떨어진 짧은 제목', () => {
  const poem = (name) => `${name}\n\n비를 지고\n집을 지고\n느릿느릿`;
  assert.deepEqual(titles(['달팽이', '빵집 앞', '그림자놀이'].map(poem).join('\n\n\n\n')), ['1 달팽이', '1 빵집 앞', '1 그림자놀이']);
  assert.deepEqual(titles(Array(4).fill('그는 창밖을 보았다.\n바람이 불었다.').join('\n\n\n\n')), []);
});
test('앞머리에 적힌 지은이', () => {
  for (const [text, want] of [['정유진 지음', '정유진'], ['지은이: 김하늘', '김하늘'], ['저자 J. Smith', 'J. Smith'], ['글 쓰는 법을 배웠다', ''], ['그는 편지를 씀', ''], ['바람이 불었다.', '']]) assert.equal(P.authorIn([{ text: '제목' }, { text }]), want, text);
});

const cover = { ext: 'jpg', bytes: new Uint8Array([255, 216, 255]) };
const make = (more = {}) => new Map(bookFiles({ title: '책 <1> & 2', author: '김 & 이', id: '0', date: new Date('2026-12-30T00:00:00Z'), look: LOOK, cover, chapters: [{ title: '제1부', level: 1, html: [] }, { title: '제1화 <비>', level: 2, html: ['<p>가 <a href="#n1">1</a></p>'] }, { title: '주석', level: 1, html: ['<p id="n1">주</p>', '<p><a href="#없음">나</a></p>'] }], ...more }));
test('EPUB: 첫 파일이 mimetype, 목록에 적은 파일이 모두 있고 차례의 연결이 맞음', () => {
  const files = make({ images: new Map([['p1.png', new Uint8Array(3)]]) });
  assert.equal([...files.keys()][0], 'mimetype');
  const opf = files.get('OEBPS/content.opf');
  const listed = [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)];
  assert.equal(new Set(listed.map((m) => m[1])).size, listed.length);
  assert.deepEqual(listed.map((m) => `OEBPS/${m[2]}`).sort(), [...files.keys()].filter((path) => path.startsWith('OEBPS/') && !path.endsWith('.opf')).sort());
  for (const path of ['OEBPS/nav.xhtml', 'OEBPS/toc.ncx']) for (const [, href] of files.get(path).matchAll(/(?:href|src)="([^"#]+)"/g)) assert.ok(files.has(`OEBPS/${href}`), `${path} → ${href}`);
  assert.match(opf, /책 &lt;1&gt; &amp; 2/);
  assert.match(files.get('OEBPS/c0002.xhtml'), /href="c0003\.xhtml#n1"/);
  assert.doesNotMatch(files.get('OEBPS/c0003.xhtml'), /없음/);
});
test('EPUB: 표지·판권이 없으면 안 넣고, 큰 장은 나누고, 목차가 없어도 됨', () => {
  assert.ok(!make({ cover: null }).has('OEBPS/cover.xhtml'));
  assert.ok(make({ colophon: true, publisher: '봄' }).get('OEBPS/colophon.xhtml').includes('펴낸곳 봄'));
  const huge = make({ chapters: [{ title: '', level: 1, html: Array(9).fill(`<p>${'가'.repeat(60000)}</p>`) }] });
  assert.ok([...huge.keys()].filter((path) => /c0001/.test(path)).length > 2);
  assert.match(huge.get('OEBPS/nav.xhtml'), /c0001\.xhtml/);
});
test('표지: 어느 모양이든 지은이와 펴낸곳이 겹치지 않음', () => {
  for (const { kind, name } of C.LOOKS) assert.ok(C.nameY(kind) + C.NAME * 1.3 < C.HOUSE.y, name);
});
test('차례 나무', () => assert.deepEqual(tree([{ level: 1 }, { level: 2 }, { level: 2 }, { level: 1 }]).map(({ kids }) => kids.length), [2, 0]));

const block = (text) => ({ text, html: `<p>${text}</p>` });
test('장 목록: 제목 줄은 본문에서 빠지고, 뺀 줄은 안 나오고, 붙이면 제목 줄이 본문으로 돌아옴', () => {
  const blocks = ['머리', '1장', '가', '나', '2장', '다'].map(block);
  const cuts = [{ at: 1, title: '1장', level: 1, own: true }, { at: 4, title: '2장', level: 1, own: true }];
  assert.deepEqual(P.chaptersOf(blocks, cuts).map(({ blocks: b }) => b), [[0], [2, 3], [5]]);
  blocks[2].off = true;
  assert.deepEqual(P.chaptersOf(blocks, cuts.slice(0, 1)).map(({ blocks: b }) => b), [[0], [3, 4, 5]]);
});
test('장 하나를 빼면 제목 줄까지 빠지고 앞 장에 섞이지 않음', () => {
  const blocks = ['1장', '가', '2장', '나', '3장', '다'].map(block);
  const cuts = [0, 2, 4].map((at, i) => ({ at, title: `${i + 1}장`, level: 1, own: true }));
  const left = P.dropChapter(blocks, cuts, P.chaptersOf(blocks, cuts)[1]);
  assert.deepEqual(P.chaptersOf(blocks, left).map(({ title, blocks: b }) => [title, b]), [['1장', [1]], ['3장', [5]]]);
});
test('책 머리의 제목·지은이 줄만 뺌', () => {
  const blocks = ['달빛 산책', '지은이 김하늘', '달빛 산책은 이렇게 시작한다', '달빛 산책'].map(block);
  P.dropTitle(blocks, { title: '달빛 산책', author: '김하늘' });
  assert.deepEqual(blocks.map(({ off = false }) => off), [true, true, false, false]);
});
test('부품의 저작권 글이 함께 있음', () => assert.ok(fs.existsSync(new URL('vendor/mammoth-1.13.1/LICENSE', TOOL))));

/* 방문자 시험에서 나온 것 */
test('짧은 줄뿐인 글은 시로 봄', () => {
  const lines = (list) => list.map((text) => ({ text }));
  assert.equal(P.isVerse(lines(['달팽이', '비가 온 뒤', '느릿느릿 길을 가네', '', '집을 지고', '어디로 가니', '나도 따라갈까'])), true);
  assert.equal(P.isVerse(lines(Array.from({ length: 9 }, (_, i) => `그는 ${i}번째로 창밖을 보았다. 바람이 불고 있었다.`))), false);
  assert.equal(P.isVerse(lines(['짧은 글'])), false);
});
test('여러 권을 이으면 권마다 큰 제목이 생기고, 장이 없는 글이 섞이면 그대로', () => {
  const cuts = [{ at: 0, title: '1화', level: 1 }, { at: 5, title: '2화', level: 2 }];
  const names = (parts, shared) => P.withVolumes(parts, shared).map(({ title, level }) => `${level} ${title}`);
  assert.deepEqual(names([{ from: 0, title: '붉은 매화 1권', cuts }, { from: 9, title: '붉은 매화 10권', cuts }], '붉은 매화'), ['1 1권', '2 1화', '3 2화', '1 10권', '2 1화', '3 2화']);
  assert.deepEqual(names([{ from: 0, title: '가', cuts }, { from: 9, title: '나', cuts: cuts.slice(1) }], '가'), ['1 1화', '2 2화', '2 2화']);
});

const F = await import(new URL('js/paper.js', TOOL));
const box = (text, y, { x = 70, w = 400, size = 10, lines = 1, beside = 1, bold = false } = {}) => ({ text, x, y, w, h: lines * 12, size, bold, tokens: [], lines: Array.from({ length: lines }, () => ({ beside })) });
const prose = (y, more) => box('We found that small errors in the first step grow quickly when the sample is large. '.repeat(4), y, { lines: 4, ...more });
const sheet = (blocks) => ({ width: 612, height: 792, blocks });
test('외국어 논문: 본문·각주·쪽 번호를 가르고 표는 그림 자리로', () => {
  const cells = ['Group', 'Mean', 'SD'].map((t, i) => box(t, 300, { x: 80 + i * 90, w: 30, beside: 3 }));
  const page = sheet([box('1 Introduction', 100, { bold: true, size: 12, w: 90 }), prose(120), prose(200), box('Table 1: Mean response by group.', 270), ...cells, prose(400), box('4To illustrate why the dot products get large, assume that', 700, { size: 8 }), box('4', 760, { w: 5 })]);
  const { usual, pages: [got] } = F.sortOut([page]);
  assert.equal(usual, 10);
  assert.equal(got.body.length, 5);
  assert.equal(F.headOf(got.body[0], usual), 1);
  assert.deepEqual([got.notes.length, got.running.length], [1, 1]);
  const hole = F.holesIn(got).find(({ y, h }) => y < 300 && y + h > 312);
  assert.ok(hole && hole.x <= 80 && hole.x + hole.w >= 290 && hole.before === got.body[4]);
});
test('각주 번호는 제목이 아니고, 참고 문헌은 나뉘지 않음', () => {
  assert.equal(F.headOf(box('4', 600, { w: 5, bold: true }), 10), 0);
  assert.equal(F.headOf(box('3.2.1 Scaled Dot-Product Attention', 100, { bold: true }), 10), 3);
  const { pages: [got] } = F.sortOut([sheet([prose(80), box('[10] Alex Graves.', 300), box('arXiv:1308.0850, 2013.', 313, { x: 90 }), box('[11] Kaiming He. Deep residual learning.', 330)])]);
  assert.deepEqual(got.body.slice(1).map(({ text }) => text), ['[10] Alex Graves. arXiv:1308.0850, 2013.', '[11] Kaiming He. Deep residual learning.']);
});
test('한글 글은 논문 읽기로 보내지 않음', () => {
  assert.equal(F.isForeign(['We found that small errors grow. '.repeat(30)]), true);
  assert.equal(F.isForeign(['우리는 작은 차이가 커지는 것을 보았다. '.repeat(30), 'abstract '.repeat(20)]), false);
});
test('줄 끝에서 갈린 낱말은 붙이고, 원래 붙임표가 있던 말은 살림', () => {
  const lines = (...list) => [{ lines: list.map((text) => ({ text })) }];
  const got = F.hyphensOf(lines('the English source and the target text use a posi-', 'tion that is wise. The source-', 'target pair is multi and (multi-', 'plicative) works in English-to-', 'German tasks, an English-to-German set'));
  assert.deepEqual([...got], [['sourcetarget', 'source-target']]);
});
test('쌓인 수식만 그림으로', () => {
  const part = (text, x, y, w, size = 10) => ({ text, x, y, w, size });
  assert.equal(F.isStacked({ text: '√dk', parts: [] }), true);
  assert.equal(F.isStacked({ text: '1dk', parts: [part('1', 100, 90, 6), part('dk', 98, 102, 10)] }), true);
  assert.equal(F.isStacked({ text: 'x2', parts: [part('x', 100, 100, 6), part('2', 106, 95, 4, 6)] }), false);
});
test('제목 없는 앞 글이 있으면 책은 거기서부터 열림, 부가기호는 책 번호에서 빠짐', () => {
  const files = make({ isbn: '979-11-00000-00-7 03810', chapters: [{ title: '', level: 1, html: ['<p>일시</p>'] }, { title: '3. 안건', level: 1, html: ['<p>가</p>'] }] });
  assert.match(files.get('OEBPS/nav.xhtml'), /bodymatter" href="c0001\.xhtml"/);
  assert.match(files.get('OEBPS/content.opf'), /urn:isbn:9791100000007</);
});
