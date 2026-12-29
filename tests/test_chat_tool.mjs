// 카톡 대화 정리 도구: 파일 읽기(기기별), 고르기, 가리기, 쪽 나누기, 글자층
import assert from 'node:assert/strict';
import { test } from 'node:test';

const at = (name) => import(`../wordpress/themes/first-lab/tools/chat/js/${name}.js`);
const { decode, guessMe, join, people, readChat } = await at('parse');
const { clock, dayText, hideNumbers, isoDay, masker, rangeOf, select, wordsOf } = await at('pick');
const { PAGE, found, layout, wrap } = await at('layout');
const { textLayer, toPalette, unicodeMap } = await at('paper');
const { SAMPLE } = await at('sample');

const brief = (chat) => chat.messages.map((m) => [new Date(m.at).toISOString().slice(0, 16), m.who, m.text, m.kind]);
const lines = (...list) => list.join('\n');
const TWO = [['2026-03-14T19:12', '지훈', '안녕\n둘째 줄', 'text'], ['2026-03-15T00:01', '민아', '사진', 'media']];

test('기기마다 다른 파일을 같은 대화로 읽음', () => {
  const files = {
    안드로이드: lines('민아 님과 카카오톡 대화', '저장한 날짜 : 2026년 3월 16일 오후 11:30', '', '', '2026년 3월 14일 오후 7:12', '2026년 3월 14일 오후 7:12, 지훈 : 안녕', '둘째 줄', '', '', '2026년 3월 15일 오전 12:01', '2026년 3월 15일 오전 12:01, 민아 : 사진'),
    아이폰: lines('민아님과 카카오톡 대화', '저장한 날짜 : 2026. 3. 16. 오후 11:30', '', '2026년 3월 14일 토요일', '2026. 3. 14. 오후 7:12, 지훈 : 안녕', '둘째 줄', '', '2026년 3월 15일 일요일', '2026. 3. 15. 오전 12:01, 민아 : 사진'),
    '24시간': lines('민아 님과 카카오톡 대화', '저장한 날짜 : 2026. 3. 16. 23:30', '', '2026. 3. 14. 19:12, 지훈 : 안녕', '둘째 줄', '2026. 3. 15. 0:01, 민아 : 사진'),
    '붙임표 날짜': lines('민아 님과 카카오톡 대화', '저장한 날짜 : 2026-03-16 오후 11:30', '', '2026-03-14 오후 7:12, 지훈 : 안녕', '둘째 줄', '2026-03-15 오전 12:01, 민아 : 사진'),
    PC: lines('민아 님과 카카오톡 대화', '저장한 날짜 : 2026-03-16 23:30:00', '', '--------------- 2026년 3월 14일 토요일 ---------------', '[지훈] [오후 7:12] 안녕', '둘째 줄', '--------------- 2026년 3월 15일 일요일 ---------------', '[민아] [오전 12:01] 사진'),
    '옛 휴대폰': lines('민아 님과 카카오톡 대화', '저장한 날짜 : 2026년 3월 16일 오후 11:30', '', '오후 7:12, 2026년 3월 14일, 지훈 : 안녕', '둘째 줄', '오전 12:01, 2026년 3월 15일, 민아 : 사진'),
    영어: lines('KakaoTalk Chats with 민아', 'Date Saved : Mar 16, 2026 at 10:00\u202fPM', '', 'Saturday, March 14, 2026', 'March 14, 2026 at 7:12\u202fPM, 지훈 : 안녕', '둘째 줄', 'Mar 15, 2026 at 12:01 AM, 민아 : 사진'),
  };
  for (const [name, text] of Object.entries(files)) {
    for (const raw of [text, `\ufeff${text.replaceAll('\n', '\r\n')}`]) {
      const chat = readChat(raw);
      assert.deepEqual(brief(chat), TWO, name);
      assert.equal(chat.title, '민아', name);
      assert.ok(chat.saved, name);
    }
  }
  assert.deepEqual(brief(readChat('Date,User,Message\r\n2026-03-14 19:12:00,"지훈","안녕\n둘째 줄"\r\n2026-03-15 00:01:30,"민아","사진"\r\n')), TWO);
  assert.equal(readChat('Date,User,Message\n2026-03-14 19:12:00,"가","그는 ""응"" 이라고, 했다"').messages[0].text, '그는 "응" 이라고, 했다');
});

test('들어옴·나감 알림, 삭제된 말, 이름 속 괄호와 쌍점', () => {
  const pc = readChat(lines('--------------- 2026년 3월 14일 토요일 ---------------', '[팀장 [본사]] [오후 7:12] [공지] 내일: 9시', '새사람님이 들어왔습니다.운영정책을 위반한 메시지로 신고 접수 시', '[나] [오후 7:13] 삭제된 메시지입니다.'));
  assert.deepEqual(brief(pc).map((m) => m.slice(1)), [['팀장 [본사]', '[공지] 내일: 9시', 'text'], [null, '새사람님이 들어왔습니다.', 'notice'], ['나', '삭제된 메시지입니다.', 'gone']]);
  const phone = readChat(lines('2026년 3월 14일 오후 7:12, 새사람님이 나갔습니다.', '2026년 3월 14일 오후 7:13, 가 : 시간 : 3시'));
  assert.deepEqual(brief(phone).map((m) => m.slice(1)), [[null, '새사람님이 나갔습니다.', 'notice'], ['가', '시간 : 3시', 'text']]);
});

test('여러 줄 말 속의 날짜는 버리지 않음', () => {
  const chat = readChat(lines('2026년 3월 14일 오후 7:12, 가 : 일정', '2026-03-20', '--- 끝 ---', '2026년 3월 14일 오후 7:13, 나 : 응'));
  assert.equal(chat.messages[0].text, '일정\n2026-03-20\n--- 끝 ---');
});

test('카톡 파일이 아니면 우리말로 알림', () => {
  for (const text of ['', '그냥 글입니다', '{"a":1}', 'Date,User,Message\n']) assert.throws(() => readChat(text), /카톡 대화 파일이 아닌/);
});

test('옛 PC 파일의 글자(CP949, UTF-16)', () => {
  assert.equal(decode(new Uint8Array([0xb4, 0xeb, 0xc8, 0xad])), '대화');
  assert.equal(decode(new Uint8Array([0xff, 0xfe, 0x00, 0xb3])), '대');
  assert.equal(decode(new TextEncoder().encode('대화')), '대화');
});

test('나뉜 파일은 이어 붙이고 겹친 부분은 한 번만, 다른 방은 섞지 않음', () => {
  const part = (...said) => readChat(lines('방 님과 카카오톡 대화', ...said.map(([d, t]) => `2026년 3월 ${d}일 오후 1:00, 가 : ${t}`)));
  const all = join([part([3, 'ㅋ'], [4, '끝']), part([1, '처음'], [3, 'ㅋ'], [3, 'ㅋ'])]);
  assert.deepEqual(all.messages.map((m) => m.text), ['처음', 'ㅋ', 'ㅋ', '끝']);
  assert.throws(() => join([part([1, 'a']), { ...part([1, 'b']), title: '다른 방' }]), /한 대화방씩/);
});

test('나는 누구: 둘만의 대화면 방 이름이 상대방', () => {
  assert.equal(guessMe(['민아', '지훈'], '민아'), '지훈');
  assert.equal(guessMe(['민아', '회원님'], '민아'), '회원님');
  assert.equal(guessMe(['가', '나', '다'], '모임'), '');
});

const chat = readChat(SAMPLE);
const textsOf = (want) => select(chat.messages, want);

test('찾는 말과 앞뒤 대화, 뺀 말, 기간', () => {
  assert.equal(textsOf({}).list.length, chat.messages.length);
  assert.deepEqual(wordsOf(' 월세, 계좌 ,, '), ['월세', '계좌']);
  const found2 = textsOf({ words: ['월세'] });
  assert.deepEqual(found2.list, [2]);
  assert.deepEqual(textsOf({ words: ['월세'], near: true }).list, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(textsOf({ words: ['월세'], near: true, first: 1, dropped: new Set([4]) }).list, [1, 2, 3, 5, 6, 7, 8]);
  assert.deepEqual(textsOf({ words: ['30만'], near: true, first: 14 }).list, [15, 16, 17, 18, 19, 20], '다른 날 잡담은 안 섞임');
  const money = textsOf({ topics: ['money'], near: true }).list;
  assert.deepEqual(money, [...new Set(money)].sort((a, b) => a - b), '겹치지 않고 차례대로');
  assert.ok(textsOf({ topics: ['link'] }).hits.size === 1 && textsOf({ topics: ['media'] }).hits.size === 2);
  assert.ok(!textsOf({ topics: ['money'] }).list.some((i) => /주말|칼국수/.test(chat.messages[i].text)));
  const r = rangeOf(chat.messages, '2026-09-20', '2026-09-20');
  assert.deepEqual([r.first, isoDay(chat.messages[r.last].at)], [9, '2026-09-20']);
  assert.equal(rangeOf(chat.messages, '2026-10-01', '2026-10-05'), null);
});

test('돈 이야기: 주겠다는 약속과 늦게 온 답장이 안 빠짐 (12/29 방문자: 사장 답이 빠진 문서)', () => {
  const pay = readChat(lines('2026년 6월 9일 오전 9:00, 나 : 출근했습니다', '2026년 6월 10일 오전 9:00, 나 : 월급 언제쯤 될까요', '2026년 6월 10일 오전 9:01, 나 : 사장님?', '2026년 6월 10일 오후 5:00, 사장 : 조금만 기다려라', '2026년 6월 10일 오후 7:00, 사장 : 퇴근해라', '2026년 6월 15일 오후 5:00, 사장 : 다음 주 금요일까지 줄게', '2026년 6월 18일 오후 5:00, 나 : 비 많이 오네요'));
  const { list, hits } = select(pay.messages, { topics: ['money'], near: true });
  assert.deepEqual(list, [1, 2, 3, 5]);
  assert.deepEqual([...hits], [1, 5]);
  assert.deepEqual(found('30만 원 줄게', [/\d+만 원/]), [[0, 5]]);
});

test('이름과 번호 가리기: 날짜와 금액은 그대로', () => {
  assert.equal(hideNumbers('010-1234-5678 로, 가나은행 123-456-789012'), '(번호 가림) 로, 가나은행 (번호 가림)');
  for (const t of ['2026-09-01', '20260901', '30000000원', '1,234,567,890원', '100000000 원']) assert.equal(hideNumbers(t), t);
  const two = masker(['김민수', '이지영'], '이지영', { hideName: true });
  assert.deepEqual([two.name('김민수'), two.name('이지영'), two.text('김민수 줌')], ['상대방', '나', '상대방 줌']);
  const many = masker(['가나', '다라'], '', { hideName: true });
  assert.deepEqual([many.name('가나'), many.name('다라')], ['사람 1', '사람 2']);
  assert.equal(masker(['a'], '', {}).text('010-1234-5678'), '010-1234-5678');
});

const measure = (t, size) => [...t].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.5), 0) * size;
const itemsOf = (messages) => messages.map((m, index) => ({ ...m, index, mine: m.who === '이지영', marked: index === 3 }));
const written = (pages) => pages.flat().filter((o) => o.op === 'text').map((o) => o.text);

test('줄 나누기: 글자를 잃지 않고 너비를 넘지 않음', () => {
  for (const text of ['가나다 라마바사 아자차카타파하 abc def', 'https://example.com/very/long/address/without/spaces/at/all', '  앞 띄어쓰기', '줄\n\n바꿈']) {
    const out = wrap(text, 60, (t) => measure(t, 10));
    assert.equal(out.join(''), text.replaceAll('\n', ''));
    for (const line of out) assert.ok(measure(line.trimEnd(), 10) <= 60, line);
  }
  assert.deepEqual(found('돈 이야기 돈', ['돈']), [[0, 1], [6, 7]]);
});

test('쪽 나누기: 모든 말이 들어가고 종이를 벗어나지 않음', () => {
  const long = { at: chat.messages.at(-1).at, who: '김민수', text: '아주 긴 말입니다 '.repeat(900), kind: 'text' };
  const many = [...Array.from({ length: 12 }, () => chat.messages).flat(), long, { ...long, text: '끝말', who: '이지영' }];
  for (const style of ['table', 'bubble']) {
    for (const size of [10.5, 13]) {
      const pages = layout(itemsOf(many), { head: { title: '제목', lines: ['설명'] }, style, size, words: ['월세'], measure });
      assert.ok(pages.length > 4);
      for (const [n, page] of pages.entries()) for (const o of page) {
        assert.ok(o.x >= 40 && o.x + (o.w ?? o.width) <= PAGE.width - 40, `${style} ${n + 1}쪽 옆으로 나감: ${o.text ?? o.op}`);
        assert.ok(o.y >= 40 && o.y + (o.h ?? 0) <= PAGE.height - 20, `${style} ${n + 1}쪽 아래로 나감: ${o.text ?? o.op}`);
      }
      const all = written(pages.map((page) => page.filter((o) => o.size === size))).join('').replace(/\s/g, ''); // 쪽번호·머리 글은 빼고
      assert.equal(all.split('아주긴말입니다').length - 1, 900);
      assert.ok(all.includes('끝말'));
      assert.equal(written(pages).filter((t) => t === '보냈어 확인해봐').length, 12);
    }
  }
});

test('사이를 뺐으면 뺐다고 적음', () => {
  const items = itemsOf(chat.messages).filter((m) => m.index < 2 || m.index > 6);
  for (const style of ['table', 'bubble']) assert.ok(written(layout(items, { head: { title: 't', lines: [] }, style, measure })).includes('(이 사이 대화 5개는 넣지 않음)'));
});

test('PDF 글자층: 글자와 너비가 그림과 같음', () => {
  const emoji = new Map();
  const layer = textLayer([{ op: 'text', text: '가a😀', x: 10, y: 42, size: 10, width: 25 }], emoji);
  assert.match(layer, /\/F1 10\.00 Tf 100\.00 Tz 1 0 0 1 10\.00 800\.00 Tm <ac000061e000> Tj/);
  assert.match(unicodeMap(emoji), /1 beginbfchar\n<e000> <d83dde00>\nendbfchar/);
});

test('색 줄이기: 흰색은 흰색, 가장 많은 색이 앞', () => {
  const rgba = new Uint8ClampedArray([255, 255, 255, 255, 255, 233, 92, 255, 255, 255, 255, 255]);
  const { pixels, colors } = toPalette(rgba);
  assert.deepEqual([...pixels], [0, 1, 0]);
  assert.deepEqual([...colors], [255, 255, 255, 255, 233, 92]);
});

test('날짜와 시각 글', () => {
  assert.equal(dayText(Date.UTC(2026, 11, 29)), '2026년 12월 29일 화요일');
  assert.deepEqual([0, 12, 13].map((h) => clock(Date.UTC(2026, 0, 1, h, 5))), ['오전 12:05', '오후 12:05', '오후 1:05']);
  assert.deepEqual(people(chat.messages), ['김민수', '이지영']);
});
