// 문서 번역 도구: 낱말 다듬기, 문단 묶기, 자막 되돌려 넣기, 실제 모델
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const TOOL = new URL('../wordpress/themes/first-lab/tools/translate/', import.meta.url);
const at = (name) => import(new URL(`js/${name}.js`, TOOL));
const { calm, halves, isStray, languageOf, easy, formally, polish, polishTagged, rejoin, shortWord, unecho, worthSaying } = await at('words');
const { toBlocks, toStrips, chain, inOrder, isFormula, referencesIn, seat, TOKENS } = await at('blocks');
const { cut, translate, putAll } = await at('talk');
const { openSubtitles, openText } = await at('plain');
const { decode } = await import(new URL('../wordpress/themes/first-lab/tools/pdf/js/decode.js', import.meta.url));
const read = (path) => fs.readFileSync(new URL(path, TOOL), 'utf8');

test('어느 나라 말인지 알아냄', () => {
  assert.equal(languageOf('Please read this manual before use.'), 'en');
  assert.equal(languageOf('ご使用の前に、この説明書をよくお読みください。'), 'ja');
  assert.equal(languageOf('使用前请仔细阅读本说明书。'), 'zh');
  assert.equal(languageOf('이 제품은 USB 케이블을 씁니다.'), 'ko');
  assert.equal(languageOf('2027-01-05 / 120'), null);
  assert.equal(languageOf('Bitte lesen Sie diese Anleitung vor dem Gebrauch sorgfältig durch und bewahren Sie sie auf. '.repeat(5)), 'other');
});

test('번호·주소·이미 한글인 것은 옮기지 않음', () => {
  for (const keep of ['SKU 00812', 'sales@example.com', 'https://example.com/a', 'USB', '120', 'N/A', '이미 한글 USB']) assert.equal(worthSaying(keep, 'en'), false, keep);
  for (const say of ['Total amount', 'Do not open', 'READ BEFORE USE']) assert.equal(worthSaying(say, 'en'), true, say);
  assert.equal(shortWord('Qty:', 'en'), '수량:');
  assert.equal(shortWord('No.', 'en'), '번호');
  assert.equal(shortWord('見積書', 'ja'), '견적서');
  assert.equal(shortWord('Something', 'en'), undefined);
});

test('모두 큰 글자인 문장은 보통 글로', () => {
  assert.equal(calm('DO NOT OPEN THE COVER. USE ONLY THE USB CABLE.'), 'Do not open the cover. Use only the USB cable.');
  assert.equal(calm('Please use USB and HDMI cables'), 'Please use USB and HDMI cables');
});

test('옮긴 뒤 띄어쓰기와 부호, 메일 주소', () => {
  const fixed = [
    ['30 일 이내에 지불합니다.', 'Pay within 30 days.', '30일 이내에 지불합니다.'],
    ['사용할 수없는 제품', 'Unusable product', '사용할 수 없는 제품'],
    ['이 가이드를주의 깊게 읽으세요.', 'Read this guide carefully.', '이 가이드를 주의 깊게 읽으세요.'],
    ['2월 2027', 'February 2027', '2027년 2월'],
    ['2배경', '2 Background', '2 배경'],
    ['결론.', 'Conclusion', '결론'],
    ['루카즈@google.com으로 문의하세요.', 'Contact lukasz@google.com.', 'lukasz@google.com으로 문의하세요.'],
  ];
  for (const [ko, source, want] of fixed) assert.equal(polish(ko, source), want);
  assert.equal(polish('이용할 수 있습니다.', 'It is available.'), '이용할 수 있습니다.');
});

test('방문자가 찾은 것: 베낀 주소·이름, 되풀이, 화면과 다른 마침표, 업무 말', () => {
  assert.equal(polish('코드는 https://github.com/tenorflow/tensor2tsenor 에 있습니다.', 'Code: https://github.com/tensorflow/tensor2tensor .'), '코드는 https://github.com/tensorflow/tensor2tensor 에 있습니다.');
  assert.equal(polish('tensor2tsenor 를 구현하여', 'implementing tensor2tensor'), 'tensor2tensor 를 구현하여');
  assert.equal(polish('단어 당 당 당 당 당 비교', 'compare per word'), '단어 당 비교');
  assert.ok(isStray('단어 당 당 당 당 당 비교', 'compare per word', 'ja'));
  assert.equal(polishTagged('<b id="0">위험:</b><b id="1"> 계속될 수 있습니다.</b>', 'Risk: it may continue'), '<b id="0">위험:</b><b id="1"> 계속될 수 있습니다</b>');
  assert.equal(polishTagged('책임을지지 <b id="1">않습니다.</b>', 'Not liable.'), '책임을 지지 <b id="1">않습니다.</b>');
  assert.equal(polish('코드가 없는 교련', 'Cordless drill'), '무선 드릴');
  assert.equal(polish('경찰 훈련', 'police drill'), '경찰 훈련');
  assert.equal(polish('여기서 뭐하는거야?', 'What are you doing here?'), '여기서 뭐하는 거야?');
  for (const keep of ['[3] Denny Britz, Anna Goldie, and Quoc V. Le. Massive exploration. CoRR, 2017.', 'Dyer et al. (2016) [8]', 'Vinyals & Kaiser el al. (2014) [37]']) assert.equal(worthSaying(keep, 'en'), false, keep);
});

test('말투를 합니다체로 맞추고, 관용구는 풀어서 맡김', () => {
  for (const [from, to] of [['축구 팀에 뽑혔다!', '축구 팀에 뽑혔습니다!'], ['나는 간다. 그는 먹는다.', '나는 갑니다. 그는 먹습니다.'], ['길다.', '깁니다.'], ['이것은 책이다.', '이것은 책입니다.'], ['시간이 없어.', '시간이 없습니다.'], ['그렇습니다. 아니다.', '그렇습니다. 아닙니다.'], ['우리는 캐나다. 푸른 바다.', '우리는 캐나다. 푸른 바다.'], ['끝났다</b>', '끝났다</b>']]) assert.equal(formally(from), to);
  assert.equal(easy("School is out and I made the soccer team! I can't wait to see you."), 'School vacation has started and I was selected for the soccer team! I really want to see you.');
  assert.equal(easy("If we don't hear from you, we'll cancel it."), "if you do not reply, we'll cancel it.");
  assert.equal(easy('Your appointment is with Dr. Lee on Tue, Jan 5 at 9:30 a.m. Please come early.'), 'Your appointment is with Dr Lee on Tuesday, January 5 at 9:30 AM. Please come early.');
  assert.equal(easy('Pay by Jan. 15 and 3 Feb. 2027, e.g. by card. See Fig. 3, pp. 4 and Lee et al. (2016).'), 'Pay by January 15 and 3 February 2027, for example by card. See Fig 3, pp 4 and Lee et al (2016).');
  assert.equal(easy('Mr. Kim of Acme Inc. and the U.S. team agreed. He works at Acme Inc. The deal is done.'), 'Mr Kim of Acme Inc and the US team agreed. He works at Acme Inc. The deal is done.');
  assert.equal(easy('Reply C to confirm. Do not eat or drink after midnight.'), 'send a reply with C to confirm. Do not eat or drink from midnight.');
  for (const [from, to] of [['내 생일에 올 수 있니?', '내 생일에 올 수 있나요?'], ['할머니?', '할머니?'], ['있습니까?', '있습니까?'], ['친애하는 할머니,', '할머니께,'], ['안녕 엠마,', '안녕하세요 엠마,']]) assert.equal(formally(from), to);
  assert.equal(easy('We made the team budget. The book is out. Take care of the dog.'), 'We made the team budget. The book is out. Take care of the dog.');
});
test('붙어 나온 조사 띄우기, 가을·있을 때는 그대로', () => {
  for (const [from, to] of [['사용 전에이 설명서를 읽고', '사용 전에 이 설명서를 읽고'], ['이 사양을주의 깊게', '이 사양을 주의 깊게'], ['전액 환불을받을 수', '전액 환불을 받을 수'], ['1월 8일까지이 메일', '1월 8일까지 이 메일'], ['가을에는 마을에서', '가을에는 마을에서'], ['있을때는 받을수록', '있을때는 받을수록']]) assert.equal(polish(from, 'x.'), to);
  assert.equal(polish('사양을 주의 깊게', '请仔细阅读说明书。'), '설명서를 주의 깊게');
});

test('논문: 원문을 되풀이한 것 떼기, 용어, 참고 문헌은 그대로', () => {
  const source = 'Unlisted values are identical to those of the base model. All metrics are here.';
  assert.equal(unecho('Unlisted values are identical to those of the base model.(적지 않은 값은 같습니다. 모두 여기 있습니다.', source), '적지 않은 값은 같습니다. 모두 여기 있습니다.');
  assert.equal(unecho('같습니다. Unlisted values are identical to those of the base model.', source), '같습니다.');
  assert.equal(unecho('Northwind Tools Inc (서울)와 계약합니다.', source), 'Northwind Tools Inc (서울)와 계약합니다.');
  assert.equal(polish('자해 계층은 주의 깊게 봅니다.', 'Look at the self-attention layers with care.'), '셀프 어텐션 계층은 주의 깊게 봅니다.');
  assert.equal(polish('주의하십시오.', 'Pay attention.'), '주의하십시오.');
  const units = ['Intro text here.', 'References', '[1] Kim. Title. 2016.', 'and others, 2001.', 'Attention Visualizations', 'More text.'].map((text) => ({ text }));
  assert.deepEqual([...referencesIn(units)].map((u) => units.indexOf(u)), [2, 3]);
});

test('영어 문장이 그대로 남으면 알아채고 반으로 나눔', () => {
  assert.ok(isStray('그렇습니다. Recurrent models typically factor computation along the symbol positions.', 'Recurrent models…', 'en'));
  assert.ok(!isStray('Northwind Tools Inc. 와 Hanbit Trading Co., Ltd. 사이의 계약입니다.', 'This agreement…', 'en'));
  assert.deepEqual(halves('The first sentence is here. The second one follows it.'), ['The first sentence is here.', 'The second one follows it.']);
  const tagged = halves('We use <b id="1">very large models, indeed</b> and they work well for most of the tasks.');
  assert.ok(tagged.every((part) => (part.match(/<b /g) ?? []).length === (part.match(/<\/b>/g) ?? []).length), '꼬리표를 가르지 않음');
  assert.ok(cut('A sentence of words. '.repeat(200)).every((part) => part.length <= 1800 && part.endsWith('.')));
});

test('복사한 글의 줄바꿈을 이어 붙임', () => {
  const broken = 'This is a long line copied from an email message that\nwas wrapped by the mail program at about sixty chars\nand it ends here.\n\n- first item\n- second item';
  assert.equal(rejoin(broken).split('\n').length, 5 - 1);
});

/* ---------- PDF 문단 ---------- */
const run = (x, y, text, more = {}) => ({ x, y, w: text.length * 5, size: 10, text, font: 'Body', bold: false, shows: [0], ...more });
const page = { width: 600, height: 800, rules: [] };
const texts = (runs, more) => toBlocks(toStrips(runs), { ...page, ...more }).map((b) => b.text);

test('이어지는 줄은 한 문단, 줄 끝에서 나뉜 낱말은 붙임', () => {
  assert.deepEqual(texts([run(50, 100, 'The warranty does not cover damage from unautho-'), run(50, 113, 'rized repairs made by other people in the world')]), ['The warranty does not cover damage from unauthorized repairs made by other people in the world']);
});
test('글머리표 목록과 표의 칸은 따로', () => {
  assert.deepEqual(texts([run(50, 100, '•'), run(68, 100, 'Unplug the power cord before you clean the tank.'), run(50, 113, '•'), run(68, 113, 'Keep the product out of reach of children.')]).filter((t) => /[a-z]/.test(t)).length, 2);
  const table = [run(50, 100, 'Tank capacity'), run(250, 100, '2.5 liters'), run(50, 113, 'Running time'), run(250, 113, 'Up to 12 hours on low')];
  assert.equal(texts(table).length, 4);
  assert.equal(texts([run(50, 100, 'Blade guard for the smaller'), run(50, 113, 'Handle that folds in the middle')], { rules: [{ x0: 40, x1: 300, y: 104 }] }).length, 2, '사이에 가로줄');
});
test('칸이 셋 넘는 표는 다음 행과 섞지 않고, 칸에 안 들어가면 원문을 남김', () => {
  const row = (y, cells) => cells.map((text, i) => run(50 + i * 160, y, text));
  assert.equal(texts([...row(100, ['Dyer model', 'semi-supervised', '91.3']), ...row(113, ['Huang model', 'semi-supervised', '91.3'])]).length, 6);
  const [cell] = toBlocks(toStrips(row(100, ['Training', 'params', 'BLEU'])), page);
  assert.equal(seat('매개변수입니다', [cell], [{ w: 14, h: 12 }], () => 0.9), null);
  assert.equal(seat('학습', [cell], [{ w: 40, h: 12 }], () => 0.9).lines.length, 1);
});
test('루트와 첨자는 글과 같은 줄의 수식 하나로', () => {
  const math = (x, y, text, size, font) => run(x, y, text, { w: text.length * size * 0.5, size, font });
  const [strip] = toStrips([run(50, 100, 'divide each by '), math(126, 92, '√', 10, 'CMSY10'), math(134, 100, 'd', 10, 'CMMI10'), math(139, 102, 'k', 7, 'CMMI7'), run(146, 100, ' and apply a softmax')]);
  assert.equal(strip.text.match(TOKENS)?.length, 1);
  assert.equal(strip.runs.find((r) => r.token).text, '√dk');
});
test('수식만 있는 줄은 옮기지 않음, 두 단은 왼쪽부터', () => {
  assert.ok(isFormula('E = mc2 + 3'));
  assert.ok(!isFormula('안내문입니다.'));
  assert.ok(!isFormula('The price is 30 dollars for each box.'));
  const order = inOrder([{ x: 320, y: 100, w: 230 }, { x: 40, y: 110, w: 230 }, { x: 40, y: 300, w: 230 }], 600);
  assert.deepEqual(order.map((b) => b.x), [40, 40, 320]);
  assert.equal(typeof chain, 'function');
});

/* ---------- 자막·글 ---------- */
const team = (answer) => ({ size: 1, say: async (list) => list.map(({ text }) => answer(text)) });
test('자막: 두 줄로 나뉜 문장도 시각은 그대로', async () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nI never thought that\n\n2\n00:00:02,000 --> 00:00:04,000\nit would end like this.\n\n3\n00:00:05,000 --> 00:00:06,000\n<i>Run!</i>\n';
  const doc = openSubtitles(srt);
  await translate(doc.units, 'en', team((t) => (/Run/.test(t) ? '뛰어!' : '이렇게 끝날 줄은 정말 몰랐어.')), { talky: true });
  const out = await doc.save(() => putAll(doc.units), {});
  assert.deepEqual(out.match(/\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}/g), srt.match(/\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}/g));
  assert.match(out, /<i>뛰어!<\/i>/);
  assert.ok(!/never/.test(out));
  assert.match(await doc.save(() => putAll(doc.units), { both: true }), /never[\s\S]*몰랐어/);
});
test('글: 고친 것이 저장되고, 비우면 원문', async () => {
  const doc = openText('Hello there, friend.\n\nSee you tomorrow morning.');
  await translate(doc.units, 'en', team(() => '안녕하세요.'));
  doc.units[0].ko = '반가워요.';
  doc.units[1].ko = '';
  const out = await doc.save(() => putAll(doc.units), {});
  assert.match(out, /반가워요\./);
  assert.match(out, /See you tomorrow/);
});

test('옛 부호로 저장한 글도 읽음', () => {
  const hex = (text) => Uint8Array.from(text.match(/../g), (h) => parseInt(h, 16));
  assert.equal(decode(hex('96BE93FA82CD894A82AA8D7E82E982C582B582E582A4')), '明日は雨が降るでしょう');
  assert.equal(decode(hex('D5E2CAC7CED2C3C7B5C4B2FAC6B7')), '这是我们的产品');
  assert.equal(decode(Uint8Array.from('Caf\xe9 opens at nine o\x92clock.', (c) => c.charCodeAt(0))), 'Café opens at nine o’clock.');
  assert.equal(decode(hex('BEC8B3E7C7CFBCBCBFE4')), '안녕하세요');
  assert.equal(decode(new Uint8Array([0, 1, 2, 3])), null);
});

test('허가서와 출처가 남아 있음', () => {
  for (const file of ['bergamot-0.6.0/LICENSE', 'firefox-models-3.1.0/LICENSE', 'opencc-data-1.4.2/LICENSE', 'pretendard-1.3.9/LICENSE.txt']) assert.ok(read(`vendor/${file}`).length > 1000, file);
  assert.match(read('document-translator.html'), /mozilla\/translations[\s\S]*firefox-models-3\.1\.0\/LICENSE/);
});
