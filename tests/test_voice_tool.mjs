// 글을 목소리로 도구: 숫자 읽기, 문장 나누기, 소리 잇기, 자막, 실제 모델
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`voice/js/${name}.js`, TOOLS));
const { foreign, reading } = await at('read');
const { guess } = await at('names');
const { captions, toLines, toSrt } = await at('lines');
const { joinAll, repeat, squeeze, tidy } = await at('sound');
const { RATE, STYLE_SIZE, openVoice, noise, styleAt } = await at('speak');
const MODEL = new URL('voice/vendor/supertonic-3.0.0/', TOOLS);
const file = (path) => fs.readFileSync(new URL(path, MODEL));

const SAID = {
  // 전화번호·계좌
  '문의는 010-1234-5678번으로': '문의는 공일공, 일이삼사, 오육칠팔번으로',
  '02-345-6789, 1588-1234': '공이, 삼사오, 육칠팔구, 일오팔팔, 일이삼사',
  '110-234-567890': '일일공, 이삼사, 오육칠팔구공',
  '119에 신고, 112로 전화, 국번 없이 1345번으로 문의': '일일구에 신고, 일일이로 전화, 국번 없이 일삼사오번으로 문의',
  '119 구급대가 119명, 1200명에게 문자': '일일구 구급대가 백십구 명, 천이백 명에게 문자',
  '네가 살래? 네 가지, 동네가 좋다': '니가 살래? 네 가지, 동네가 좋다',
  // 돈
  '1,000만 원에 월세 55만 원': '천만 원에 월세 오십오만 원',
  '1억 2,500만원, 3억5천만원, 1만 원': '일억 이천오백만원, 삼억오천만원, 만 원',
  '5~6만 원': '오만 원에서 육만 원',
  '10만~20만 원': '십만에서 이십만 원',
  '12,500원입니다.': '만이천오백원입니다.',
  // 날짜·시각
  '2026-12-29': '이천이십육년 십이월 이십구일',
  '6월 10일, 10월 1일': '유월 십일, 시월 일일',
  '오전 9시~오후 6시': '오전 아홉 시부터 오후 여섯 시',
  '09:00~18:00': '오전 아홉 시부터 오후 여섯 시까지',
  '상담 13:00~21:00, 13:00~21:30까지': '상담 오후 한 시부터 아홉 시까지, 오후 한 시부터 아홉 시 삼십 분까지',
  '10:00~22:00에 엽니다': '오전 열 시부터 오후 열 시까지 엽니다',
  '오후 2:30, 15:05, 9:00, 24:00': '오후 두 시 삼십 분, 오후 세 시 오 분, 아홉 시, 밤 열두 시',
  // 단위
  '350g, 1.5L, 100㎡': '삼백오십 그램, 일 점 오 리터, 백 제곱미터',
  '-7도, 36.5℃, 5%': '영하 칠도, 삼십육 점 오 도, 오 퍼센트',
  // 세는 말
  '사과 3개, 6개월, 20명, 24시간': '사과 세 개, 육개월, 스무 명, 이십사 시간',
  '1번 출구, 하루 3번, 2번 더, 3번째': '일번 출구, 하루 세 번, 두 번 더, 세 번째',
  '30대 여성, 자동차 2대, 3주, 5분': '삼십 대 여성, 자동차 두 대, 삼주, 오분',
  '1~2명, 3~4일': '한 명에서 두 명, 삼일에서 사일',
  // 로마자·기호
  'AI로 PDF와 MP3 만들기': '에이아이로 피디에프와 엠피쓰리 만들기',
  'A4 용지, B1층, 3:2': '에이포 용지, 지하 일층, 삼 대 이',
  '안녕~ ㅋㅋㅋ 반가워요!!! 😀': '안녕 반가워요!',
  '등본(말소사항 포함)을 봅니다.': '등본, 말소사항 포함을 봅니다.',
  '숫자가 없는 글은 그대로 둡니다.': '숫자가 없는 글은 그대로 둡니다.',
};

test('숫자·단위·기호를 사람이 읽는 말로', () => {
  for (const [text, said] of Object.entries(SAID)) assert.equal(reading(text), said, text);
  for (const said of Object.values(SAID)) assert.equal(reading(said), said, `한 번 푼 말은 다시 풀어도 그대로: ${said}`);
  assert.doesNotMatch(reading('3×4=12, 0.5%p ₩5,000 $30 60km/h 12-3번지 007 1/3 99,999,999,999원'), /[\d%₩$=×/]/);
});

test('영어 이름은 읽는 법을 한 번 적으면 모든 문장에', () => {
  const text = 'Cafe Lune입니다. AI와 PDF, iPhone 15도 됩니다. Cafe Lune에서 만나요.';
  assert.deepEqual(foreign(text), ['Cafe Lune', 'iPhone']);
  assert.deepEqual(foreign('AI로 MP3 만들기 350g, 5kg'), []);
  assert.equal(reading(text, { 'Cafe Lune': '카페 룬', iPhone: ' ' }), '카페 룬입니다. 에이아이와 피디에프, iPhone 십오도 됩니다. 카페 룬에서 만나요.');
  assert.deepEqual(['Mega Coffee', 'iPhone', 'Cafe Lune'].map(guess), ['메가 커피', '아이폰', '']);
  assert.equal(reading('C++ (x) Lunes', { 'C++': '씨플플', Lune: '룬' }), '씨플플, x, Lunes');
});

test('문장 나누기: 빠지는 글자가 없고, 너무 길거나 짧지 않음', () => {
  const texts = ['네. 알겠습니다. 오늘 안에 보내 드릴게요.\n감사합니다!', `${'가나다라 마바사, '.repeat(40)}끝입니다.`, '가'.repeat(300), '2026.12.29. 오전에 봅니다. 값은 3.5배입니다.', '...\n\n!!'];
  const bare = (t) => t.replace(/\s/g, '');
  for (const text of texts) {
    const lines = toLines(text);
    assert.ok(lines.every((l) => l.text.length <= 110), text.slice(0, 20));
    if (/[가-힣]/.test(text)) assert.equal(bare(lines.map((l) => l.text).join('')), bare(text));
  }
  assert.deepEqual(toLines(texts[0]), [{ text: '네. 알겠습니다.', end: false }, { text: '오늘 안에 보내 드릴게요.', end: true }, { text: '감사합니다!', end: true }]);
  assert.equal(toLines(texts[3])[0].text, '2026.12.29. 오전에 봅니다.');
  assert.deepEqual(toLines(texts[4]), []);
});

test('소리 잇기: 빈 곳을 자르고 크기를 맞추고, 문단 사이는 더 오래 쉼', () => {
  const tone = (size, lead) => Float32Array.from({ length: RATE * (1 + lead) }, (_, i) => (i < RATE * lead ? 0 : size * Math.sin(i / 20)));
  const [quiet, loud] = [tidy(tone(0.03, 1)), tidy(tone(0.9, 0))];
  const size = (w) => Math.sqrt(w.reduce((a, v) => a + v * v, 0) / w.length);
  assert.ok(Math.abs(size(quiet) - size(loud)) < 0.01 && quiet.length < RATE * 1.1);
  assert.ok(tidy(new Float32Array(100)).every((v) => v === 0));
  const { wave, spoken } = joinAll([{ wave: quiet, text: '하나', end: false }, { wave: loud, text: '둘', end: true }, { wave: loud, text: '셋', end: true }], 0.5);
  assert.ok(Math.abs(spoken[1].from - spoken[0].to - 0.5) < 0.001 && Math.abs(spoken[2].from - spoken[1].to - 1) < 0.001);
  assert.equal(spoken[2].to, wave.length / RATE, '끝에는 쉬지 않음');
  const twice = repeat({ wave, spoken }, 2);
  assert.ok(Math.abs(twice.spoken[3].from - wave.length / RATE - 2) < 0.001 && Math.abs(twice.spoken[5].to - twice.wave.length / RATE) < 0.001);
  assert.deepEqual(repeat({ wave, spoken }, 1).wave, wave);
});

test('빠르게 당겨도 높이와 크기는 그대로', () => {
  const hz = (w) => { let n = 0; for (let i = 1; i < w.length; i++) if (w[i - 1] < 0 && w[i] >= 0) n += 1; return n / (w.length / RATE); };
  const tone = Float32Array.from({ length: RATE * 2 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 180 * i) / RATE));
  const fast = squeeze(tone, 1.2);
  assert.ok(Math.abs(fast.length - tone.length / 1.2) < 2 && Math.abs(hz(fast) - 180) < 4, `${hz(fast)}`);
  assert.ok(Math.abs(fast.reduce((a, v) => a + v * v, 0) / fast.length - 0.045) < 0.004);
  assert.equal(squeeze(tone, 1), tone);
});

test('자막: 시간이 이어지고 글자가 빠지지 않음', () => {
  const text = '둘째, 보증금 1,000만 원은 집주인 이름으로 된 계좌에 넣습니다.';
  assert.equal(captions(text).join(' '), text);
  assert.ok(captions(text).every((row) => row.length <= 32));
  const srt = toSrt([{ text: '안녕하세요.', from: 0, to: 1.25 }, { text, from: 3661.5, to: 3666 }]);
  assert.match(srt, /^1\r\n00:00:00,000 --> 00:00:01,250\r\n안녕하세요\.\r\n\r\n2\r\n01:01:01,500 --> /);
  assert.match(srt, /--> 01:01:06,000\r\n[^\r]*넣습니다\.\r\n$/);
});

test('사용 조건: 허가서, AI 음성이라고 밝히는 안내', () => {
  assert.match(file('LICENSE.txt').toString(), /Attachment A[\s\S]*machine generated/);
  const read = (path) => fs.readFileSync(new URL(`voice/${path}`, TOOLS), 'utf8');
  assert.match(read('text-to-speech.html'), /id="notice"[\s\S]*LICENSE\.txt/);
  assert.match(read('js/app.js'), /AI 음성이라고 적어/);
});

test('부품: 조각 이름과 크기가 받는 쪽과 맞음, 목소리 열 개', () => {
  const { parts, voices, letters } = JSON.parse(file('model.json'));
  const libs = fs.readFileSync(new URL('voice/js/libs.js', TOOLS), 'utf8');
  for (const [name, sizes] of Object.entries(parts)) {
    assert.ok(libs.includes(`${name}: [${sizes.map((_, i) => i).join(', ')}]`), name);
    sizes.forEach((size, i) => assert.equal(file(`${name}-${i}.gz.bin`).length, size));
  }
  const wasm = fs.statSync(new URL('photo/vendor/onnxruntime-1.31.1/ort.wasm.gz.bin', TOOLS)).size;
  const all = Object.values(parts).flat().reduce((a, b) => a + b, wasm);
  assert.ok(Math.abs(all / 1e6 - 73) < 0.6, `안내한 크기와 다름: ${all}`);
  assert.equal(file('voices.bin').length, voices.length * STYLE_SIZE * 2);
  for (const v of voices) assert.ok(fs.existsSync(new URL(`voice/samples/${v}.mp3`, TOOLS)), v);
  for (const c of new Set('가힣뷁'.normalize('NFKD'))) assert.ok(letters.includes(c));
});

test('실제 모델이 읽음: 알맞은 길이, 말소리만 한 크기, 씨앗이 같으면 같은 소리', async () => {
  const runtime = new URL('photo/vendor/onnxruntime-1.31.1/', TOOLS);
  const ort = await import(new URL('ort.js', runtime));
  Object.assign(ort.env.wasm, { wasmBinary: zlib.gunzipSync(fs.readFileSync(new URL('ort.wasm.gz.bin', runtime))), numThreads: 1 });
  ort.env.logLevel = 'error';
  const { parts, letters } = JSON.parse(file('model.json'));
  const models = Object.fromEntries(Object.entries(parts).map(([name, sizes]) => [name, new Uint8Array(zlib.gunzipSync(Buffer.concat(sizes.map((_, i) => file(`${name}-${i}.gz.bin`)))))]));
  const say = await openVoice(ort, models, letters);
  const style = styleAt(new Uint8Array(file('voices.bin')), 0);
  const [short, same, other] = [await say('안녕하세요.', style), await say('안녕하세요.', style), await say('안녕하세요.', style, { seed: 2, speed: 0.8 })];
  assert.ok(short.length > RATE * 0.5 && short.length < RATE * 2.5, `${short.length / RATE}초`);
  assert.deepEqual(short, same);
  assert.ok(other.length > short.length * 1.15, '느리게 하면 길어짐');
  const peak = short.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  assert.ok(peak > 0.05 && peak < 1.5, `${peak}`);
  assert.ok(Math.abs(noise(9999, 3).reduce((a, v) => a + v * v, 0) / 9999 - 1) < 0.05);
});

test('주소의 https:// 와 숨은 글자는 읽지 않음', () => {
  assert.equal(reading('https://www.first-lab.kr 에서 만나요'), 'first-lab.kr 에서 만나요');
  assert.equal(reading('가\u200b나\ufeff다'), '가나다');
});
