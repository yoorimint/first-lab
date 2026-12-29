// 녹음을 글로 도구: 토막 내기, 빠뜨린 말 찾기, 낱말·숫자·줄·자막 다듬기, 실제 모델
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`dictation/js/${name}.js`, TOOLS));
const { RATE, openEar, toWords } = await at('hear');
const { toPieces } = await at('pieces');
const { hearWell, holes, speech } = await at('well');
const { toDigits } = await at('numbers');
const { replaceAll, toCaptions, toLines, toSrt, toText } = await at('lines');
const MODEL = new URL('dictation/vendor/sensevoice-small-1.0.0/', TOOLS);
const info = JSON.parse(fs.readFileSync(new URL('model.json', MODEL)));
const read = (path) => fs.readFileSync(new URL(path, TOOLS), 'utf8');

/** 말 대신 쓰는 소리: [초, 소리가 나는지] */
const sound = (...parts) => Float32Array.from(parts.flatMap(([sec, on]) => Array.from({ length: Math.round(sec * RATE) }, (_, i) => (on ? 0.3 * Math.sin(i / 9) : 0))));
/** '가 나 다' → 0.4초씩 떨어진 낱말 */
const words = (text, from = 0) => text.split(' ').map((one, i) => ({ text: one, from: from + i * 0.4, to: from + i * 0.4 + 0.35, sure: 0.9, gap: 0 }));
const lined = (text) => toLines(words(text)).map((l) => l.text).join(' / ');

test('말로 한 숫자를 숫자로', () => {
  const said = {
    '백오십만 원에서 이백만 원': '150만 원에서 200만 원',
    '일월 오일 오후 세 시 삼십 분': '1월 5일 오후 3시 30분',
    '공일공 일이삼사 오육칠팔': '010-1234-5678',
    '십이월 이십구일부터 유월 십일까지': '12월 29일부터 6월 10일까지',
    '사과 세 개': '사과 세 개',
    '이 일은 만만하지 않다': '이 일은 만만하지 않다',
    '일이 많아서 못 갔어요': '일이 많아서 못 갔어요',
  };
  for (const [from, to] of Object.entries(said)) assert.equal(toDigits(from), to);
});

test('긴 소리는 조용한 곳에서 나누고, 이어 붙이면 그대로', async () => {
  const wave = sound([9, true], [0.6, false], [30, true], [1, false], [4, true]);
  const chunks = [];
  for (let i = 0; i < wave.length; i += 7000) chunks.push(wave.slice(i, i + 7000));
  const pieces = [];
  for await (const piece of toPieces(chunks)) pieces.push(piece);
  assert.equal(pieces.reduce((n, p) => n + p.wave.length, 0), wave.length);
  assert.ok(pieces.every((p) => p.wave.length <= 24.1 * RATE));
  assert.ok(Math.abs(pieces[1].from - 9.3) < 0.35, `첫 쉬는 곳에서 나눔: ${pieces[1].from}`);
});

test('못 미더운 토막만 다시 들음', async () => {
  const wave = sound([3, true], [0.4, false], [3, true], [0.4, false], [3, true]); // 숨 쉬는 곳에서 세 토막
  const first = words('앞에 한 말', 0);
  const last = words('뒤에 한 말 다 채운 글', 7);
  const found = holes([...first, ...last], speech(wave));
  assert.equal(found.length, 1);
  assert.ok(Math.abs(found[0].from - 1.15) < 0.1 && Math.abs(found[0].to - 7) < 0.1);
  assert.deepEqual(holes(words('조용한 뒤'), speech(sound([1, true], [6, false]))), [], '조용한 곳은 안 봄');
  /** heard 를 들은 뒤, 다시 들으면 again 이 나올 때의 글과 다시 들은 횟수 */
  const hearing = async (heard, again) => {
    let calls = -1;
    const all = await hearWell(async (part) => { calls += 1; return part === wave ? heard : again; }, wave);
    return [all.map((w) => w.text).join(' '), calls];
  };
  const middle = (text, sure) => words(text, 3.6).map((w) => ({ ...w, to: w.from + 0.39, sure }));
  const whole = (text, sure = 0.9) => [...words('앞에 한 말 다 채운 글', 0.4), ...middle(text, sure), ...words('뒤에 한 말 다 채운 글', 6.9)];
  assert.deepEqual(await hearing(whole('월세는 사십오만 원 입니다 그리고 관리비'), []), ['앞에 한 말 다 채운 글 월세는 사십오만 원 입니다 그리고 관리비 뒤에 한 말 다 채운 글', 0], '다 확실하면 한 번만');
  assert.match((await hearing(whole('월세는 45원입니다 그리고 관리비 따로 나옵니다'), words('월세는 45만원입니다 그리고 관리비 따로 나옵니다').map((w) => ({ ...w, sure: 0.95 }))))[0], /45만원/, "'만'을 놓친 금액");
  assert.match((await hearing(whole('썸네일이 클릭하고 싶어야 하고 초반', 0.5), words('썸 네 일이 클릭 하고 싶 어야 하고 초반').map((w) => ({ ...w, sure: 0.95 }))))[0], /썸네일이/, '띄어쓰기가 깨지면 안 바꿈');
  assert.equal(await hearWell(async () => null, wave), null, '그만두면 null');
  assert.match((await hearing([...first, ...last], words('가운데 빠진 말 다시 채움', 0.1)))[0], /가운데 빠진 말/);
});

test('노래·잡음에서 지어낸 말은 버림', async () => {
  const wave = sound([12, true]);
  assert.deepEqual(await hearWell(async (part) => [{ text: 'The.', from: 0, to: 0.2, sure: part === wave ? 0.4 : 0.6, gap: 0 }], wave), []);
});

test('맞물린 글자는 한 번만', () => {
  const letters = ['<blank>', '▁범위', '위', '에서', '▁대', '주', '▁비용', '▁비용이'];
  const say = (ids, sure = 0.6) => toWords(ids, ids.map(() => sure), letters).map((w) => w.text).join(' ');
  assert.equal(say([1, 0, 2, 3]), '범위에서');
  assert.equal(say([1, 0, 2, 3], 0.99), '범위위에서', '확실하면 들은 대로');
  assert.equal(say([4, 5, 0, 5]), '대주주');
  assert.equal(say([1, 1, 1, 3]), '범위에서');
  assert.equal(say([6, 0, 7]), '비용이');
});

test('줄 다듬기', () => {
  assert.equal(lined('이백만 원 에서'), '200만 원에서');
  assert.equal(lined('사이트 를 먼저 치 면 검색 엔진 은 이 렇게 나 와요'), '사이트를 먼저 치면 검색 엔진은 이 렇게 나 와요');
  assert.equal(lined('나 도 갈게'), '나 도 갈게', '짧은 줄은 안 건드림');
  assert.match(lined('볼 수 있잖아요이번 영상에서는'), /^볼 수 있잖아요\. .*이번 영상에서는$/);
  assert.equal(lined('좋아요라고 했어요'), '좋아요라고 했어요.');
  assert.equal(lined('방문하겠습니다?'), '방문하겠습니다.');
  assert.equal(lined('비용이 얼마나 들까요'), '비용이 얼마나 들까요?');
});

test('자막: 차례대로, 겹치지 않게, 짧게', () => {
  const lines = [...toLines(words('오늘은 벤치프레스에서 제가 도움을 받았던 방법을 네 가지 정도 설명드려 보려고 합니다')), ...toLines(words('끝까지 봐 주세요', 9))];
  for (const size of [14, 24]) {
    const captions = toCaptions(lines, size);
    captions.forEach((c, i) => {
      assert.ok(c.to > c.from && (!i || c.from >= captions[i - 1].to - 0.001));
      assert.ok(c.text.length <= size + 8, c.text);
    });
    assert.equal(captions.map((c) => c.text).join(' ').replace(/\s+/g, ''), lines.map((l) => l.text).join('').replace(/\s+/g, ''));
  }
  assert.match(toSrt(toCaptions(lines, 14)), /^1\r?\n00:00:00,000 --> 00:00:0\d,\d{3}\r?\n/);
});

test('한꺼번에 바꾸기와 글 저장', () => {
  const lines = [{ from: 1, to: 2, text: '퍼스트랩 (주) 퍼스트랩' }, { from: 65, to: 66, text: '다른 말' }];
  assert.equal(replaceAll(lines, '퍼스트랩', '첫$1실험실'), 2);
  assert.equal(lines[0].text, '첫$1실험실 (주) 첫$1실험실');
  assert.equal(replaceAll(lines, '(', '['), 1);
  assert.match(toText(lines, { times: true }), /0:01.*\n[\s\S]*1:05/);
});

test('실제 모델로 예시 소리를 들음', { timeout: 120000 }, async (t) => {
  const parts = fs.readdirSync(MODEL).filter((f) => /^ear-/.test(f)).sort();
  const libs = read('dictation/js/libs.js');
  assert.ok(libs.includes(`PIECES = ${parts.length};`), '토막 수');
  assert.ok(parts.every((f) => fs.statSync(new URL(f, MODEL)).size <= 10 * 1024 * 1024), '토막마다 10MB 까지');
  const runtime = new URL('photo/vendor/onnxruntime-1.31.1/', TOOLS);
  const ort = await import(new URL('ort.js', runtime));
  Object.assign(ort.env.wasm, { wasmBinary: zlib.gunzipSync(fs.readFileSync(new URL('ort.wasm.gz.bin', runtime))), numThreads: 1 });
  ort.env.logLevel = 'error';
  const hear = await openEar(ort, new Uint8Array(zlib.gunzipSync(Buffer.concat(parts.map((f) => fs.readFileSync(new URL(f, MODEL)))))), info);
  const quiet = await hear(new Float32Array(RATE * 3), 'ko');
  assert.ok(quiet.length <= 1, '조용하면 거의 안 적음');
  let raw;
  try { raw = execFileSync('ffmpeg', ['-v', 'error', '-i', fileURLToPath(new URL('dictation/images/sample.m4a', TOOLS)), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1e8 }); } catch { t.diagnostic('ffmpeg 가 없어 소리를 듣는 것은 건너뜀'); return; }
  const wave = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const text = toText(toLines(await hearWell((part) => hear(part, 'ko'), wave)));
  for (const said of ['퍼스트 인테리어입니다.', '150만 원에서 200만 원', '1월 5일 오후 3시', '010-1234-5678']) assert.ok(text.includes(said), text);
});

test('저장한 글은 줄마다 나뉘고, 숫자와 단위·전화번호가 갈라지지 않음', () => {
  const say = (text, from, to, sure = 0.9) => ({ text, from, to, sure });
  const lines = toLines([say('회의는', 0, 0.4), say('3', 0.5, 0.6), say('가지입니다.', 0.7, 1.2), say('번호는', 1.8, 2.2), say('010.', 2.4, 2.8), say('2345.', 3.6, 4), say('6789입니다.', 4.8, 5.4)]);
  assert.deepEqual(toText(lines).split('\n'), ['회의는 3가지입니다.', '번호는 010-2345-6789입니다.']);
});

test('찢어진 낱말만 붙이고 한 글자 말은 그대로', () => {
  const say = (words) => toLines(words.split(' ').map((text, i) => ({ text, from: i * 0.3, to: i * 0.3 + 0.25, sure: 0.9 }))).map((l) => l.text).join(' ');
  assert.equal(say('그때 전에 하 셔야 하고 알겠 겠습니다'), '그때 전에 하셔야 하고 알겠습니다.');
  assert.equal(say('이 말 다 써 보고 꼭 더 해 봐 주세요'), '이 말 다 써 보고 꼭 더 해 봐 주세요.');
});

test('마침표를 빼먹어도 문장마다 줄을 나눔', () => {
  const say = (words) => words.split(' ').map((text, i) => ({ text, from: i * 0.4, to: i * 0.4 + 0.35, sure: 0.9 }));
  assert.deepEqual(toLines(say('영수증이 꼭 있어야 합니다 다음 시간에는 신고서를 써 보겠습니다')).map((l) => l.text), ['영수증이 꼭 있어야 합니다.', '다음 시간에는 신고서를 써 보겠습니다.']);
  assert.equal(toLines(say('간다고 합니다 라고 말했다')).length, 1);
});

test('다시 들은 소리가 금액의 자릿수를 줄이면 처음 것을 씀', async () => {
  const wave = new Float32Array(16000 * 8).map((_, i) => (i > 16000 * 3.6 && i < 16000 * 4.2 ? 0 : Math.sin(i / 8) * 0.3));
  const word = (text, from, to, sure) => ({ text, from, to, sure, gap: 0 });
  const heard = await hearWell(async (part) => (part.length === wave.length
    ? [word('케이크를 찾으러 갑니다', 0.1, 3.4, 0.9), word('케이크는', 4.3, 5, 0.9), word('38000원이고', 5, 6.4, 0.55), word('돈을 냈습니다', 6.4, 7.9, 0.7)]
    : [word('케이크는', 0.1, 0.8, 1), word('3', 0.8, 1, 1), word('800원이고', 1, 2.2, 0.9), word('돈을 냈습니다', 2.2, 3.7, 1)]), wave);
  assert.match(toText(toLines(heard)), /3만 8,000원/);
});

test('사용 조건: 만든 곳·모델 이름·허가서', () => {
  const page = read('dictation/speech-to-text.html');
  assert.match(page, /FunASR[\s\S]*SenseVoiceSmall[\s\S]*LICENSE\.txt/);
  assert.match(page, /AI 음성입니다/);
  assert.match(fs.readFileSync(new URL('LICENSE.txt', MODEL), 'utf8'), /FunASR Model Open Source License/);
});
