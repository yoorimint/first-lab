// 자막 싱크 도구: 형식 읽고 쓰기, 말소리에 맞추기, 옮기기·합치기·다듬기, MKV 에서 꺼내기
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`subs/js/${name}.js`, TOOLS));
const { bare, flatten, FORMATS, read, stamp, tidy, toEucKr, write } = await at('formats');
const { between, match, moveAll, STEP, together } = await at('match');
const { clock, explain, NOT_MINE, dropped, parseSeconds, polish, polished, slide, spell, SURE } = await at('cues');
const { subtitlesIn } = await at('mkv');
const { decode } = await import(new URL('pdf/js/decode.js', TOOLS));
const cuesOf = (text) => read(text).tracks[0].cues;
const near = (a, b, gap = 0.3) => assert.ok(Math.abs(a - b) <= gap, `${a} ≠ ${b}`);

const SMI = `<SAMI><HEAD><STYLE TYPE="text/css"><!--
P {font-size:20pt} .KRCC {Name:Korean; lang:ko-KR;} .ENCC {Name:English; lang:en-US;} --></STYLE></HEAD><BODY>
<SYNC Start=1000><P Class=ENCC>Hello &amp; welcome
<SYNC Start=1000><P Class=KRCC><font color=ffcc00>안녕하세요</font><br>반갑습니다
<SYNC Start=3000><P Class=KRCC>&nbsp;
<SYNC Start=3000><P Class=ENCC>&nbsp;
<SYNC Start=4000><P Class=KRCC>둘째 <i>줄</i>
</BODY></SAMI>`;

test('SMI: 말마다 따로, 한국어가 먼저, 색과 기울임은 남김', () => {
  const { kind, tracks } = read(SMI);
  assert.equal(kind, 'smi');
  assert.deepEqual(tracks.map(({ name }) => name), ['Korean', 'English']);
  assert.deepEqual(tracks[0].cues, [{ from: 1, to: 3, text: '<font color="#ffcc00">안녕하세요</font>\n반갑습니다' }, { from: 4, to: 7, text: '둘째 <i>줄</i>' }]);
  assert.equal(tracks[1].cues[0].text, 'Hello & welcome');
});
test('SMI: P 가 없거나 여러 줄이어도, 옛 부호여도', () => {
  assert.equal(cuesOf('<SAMI><BODY><SYNC Start=500>그냥 글<SYNC Start=900>&nbsp;</BODY></SAMI>')[0].text, '그냥 글');
  const { bytes } = toEucKr(write('smi', [{ from: 1, to: 2, text: '네.' }, { from: 5, to: 6, text: '아니요, 그건 아닙니다.' }]));
  assert.equal(cuesOf(decode(bytes))[1].text, '아니요, 그건 아닙니다.', '표시가 글보다 많아도 한국어로 읽음');
});
test('SRT: 번호 없는 것, 빈 줄 없는 것, 줄 안의 숫자, 시간 없는 분', () => {
  const cues = cuesOf('1\n00:00:01,000 --> 00:00:02,500\n첫 줄\n2\n\n2\n00:00:03,000 --> 00:00:04,000\n1984\n3\n00:05,5 --> 00:06.250\n끝');
  assert.deepEqual(cues.map(({ from, to, text }) => [from, to, text]), [[1, 2.5, '첫 줄\n2'], [3, 4, '1984\n3'], [5.5, 6.25, '끝']]);
  assert.deepEqual(cuesOf('1\n00:00:01,000 --> 00:00:02,000\n하나\n\n2\n00:00:03,000 --> 00:00:04,000\n둘\n').map(({ text }) => text), ['하나', '둘']);
});
test('VTT: 메모·모양·자리·낱말 시각은 빼고 읽음', () => {
  const cues = cuesOf('WEBVTT\n\nSTYLE\n::cue { color: red }\n\nNOTE 메모\n\nintro\n00:01.000 --> 00:02.000 line:0 align:start\n<v 철수>안녕 <00:01.500><c>친구</c>\n\nNOTE 끝\n둘째 줄\n\n00:03.000 --> 00:04.000\n&lt;끝&gt;');
  assert.deepEqual(cues.map(({ text }) => text), ['안녕 친구', '<끝>']);
});
test('ASS: 꾸밈은 빼고 기울임만, 그림은 버림', () => {
  const cues = cuesOf('[Script Info]\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\an8\\i1}기울임{\\i0}, 쉼표\\N둘째\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\p1}m 0 0 l 10 10');
  assert.deepEqual(cues, [{ from: 1.5, to: 3, text: '<i>기울임</i>, 쉼표\n둘째' }]);
});
test('장면 번호로 적힌 SUB: 빠르기가 적혀 있으면 그것으로', () => {
  assert.deepEqual(cuesOf('{1}{1}25\n{25}{50}하나|둘').map(({ from, to, text }) => [from, to, text]), [[1, 2, '하나\n둘']]);
  near(cuesOf('{240}{480}하나')[0].from, 10.01, 0.01);
});
test('자막이 아니면 까닭을 알림', () => { assert.throws(() => read('그냥 글입니다'), /자막 시각을 찾지 못했어요/); });

const MANY = [{ from: 0.5, to: 2, text: '첫째' }, { from: 2, to: 3.25, text: '<i>둘</i>\n세 & 넷 < 다섯' }, { from: 3661.001, to: 3662, text: '끝' }];
test('어느 형식으로 바꿔도 시각과 글이 그대로', () => {
  for (const kind of FORMATS.filter((one) => one !== 'txt')) {
    const back = read(write(kind, MANY));
    assert.equal(back.kind, kind);
    back.tracks[0].cues.forEach((cue, i) => { near(cue.from, MANY[i].from, 0.0011); near(cue.to, MANY[i].to, 0.0011); assert.equal(cue.text, MANY[i].text, kind); });
  }
  assert.equal(write('txt', MANY), '첫째\r\n둘\r\n세 & 넷 < 다섯\r\n끝\r\n');
  assert.equal(stamp(3661.0005), '01:01:01,001');
});
test('겹치는 자막은 한 때에 하나로', () => {
  assert.deepEqual(flatten([{ from: 1, to: 4, text: 'A' }, { from: 2, to: 3, text: 'B' }]), [{ from: 1, to: 2, text: 'A' }, { from: 2, to: 3, text: 'A\nB' }, { from: 3, to: 4, text: 'A' }]);
});
test('꾸밈 짝이 안 맞으면 고침', () => {
  assert.equal(tidy('<i>하나'), '<i>하나</i>');
  assert.equal(tidy('하나</i> <b></b>'), '하나');
  assert.equal(bare('<font color="#fff">하나</font>{\\an8}'), '하나');
});
test('EUC-KR: 없는 글자는 비슷한 것으로, 그래도 없으면 물음표', () => {
  const { bytes, lost } = toEucKr('가방 – ♪ 😀');
  assert.equal(new TextDecoder('euc-kr').decode(bytes), '가방 - ♪ ?');
  assert.equal(lost, 1);
});

/* ---------- 말소리에 맞추기 ---------- */
/** 말하는 때가 제멋대로인 영상과 그 자막 (늘 같은 것) */
function talk(count, seed = 7) {
  let n = seed;
  const random = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  let t = 5;
  const cues = Array.from({ length: count }, (_, i) => { t += 0.3 + random() ** 3 * 14; const from = t; t += 0.8 + random() * 3; return { from, to: t, text: `말 ${i}` }; });
  const voice = Float32Array.from({ length: Math.ceil((t + 20) / STEP) }, () => random() * 0.2);
  for (const { from, to } of cues) for (let i = Math.round(from / STEP); i < to / STEP; i += 1) voice[i] = 0.55 + random() * 0.45;
  return { cues, voice };
}
const { cues: RIGHT, voice: VOICE } = talk(120);
const shifted = (move) => RIGHT.map((cue, i) => ({ ...cue, from: move(cue.from, i), to: move(cue.to, i) }));
const isRight = (cues, result, gap = 0.12, count = RIGHT.length) => { const now = moveAll(cues, result); now.forEach((cue) => near(cue.from, RIGHT.find(({ text }) => text === cue.text).from, gap)); assert.ok(now.length >= count - 1); };

test('모두 밀린 자막', () => { for (const by of [-3.7, 0, 0.5, 14, 240]) { const bad = shifted((t) => t + by); const got = match(VOICE, bad); assert.equal(got.rate, 1); isRight(bad, got); assert.ok(got.sure > SURE); } });
test('빠르기가 다른 자막', () => { for (const rate of [25 / (24000 / 1001), 24 / 25, 25 / 24]) { const bad = shifted((t) => t / rate + 6); const got = match(VOICE, bad); near(got.rate, rate, 0.0012); isRight(bad, got, 0.7); } });
test('중간부터 또 밀린 자막', () => {
  const bad = shifted((t, i) => t + (i < 40 ? 2 : i < 80 ? 32 : 47));
  const got = match(VOICE, bad);
  assert.equal(got.parts.length, 3);
  isRight(bad, got);
});
test('다른 영상의 자막은 잘 맞는다고 하지 않음', () => { for (const seed of [11, 99, 97, 582, 1164]) assert.ok(match(VOICE, talk(120, seed).cues).sure < SURE, String(seed)); });
test('자막이 몇 개뿐이어도 됨', () => {
  const bad = shifted((t) => t + 3.4).slice(0, 10);
  isRight(bad, match(VOICE.slice(0, Math.round((RIGHT[9].to + 5) / STEP)), bad), 0.12, 10);
});

test('소리가 중간에 끝난 영상에서 몇 마디만 겹친 것은 맞았다고 하지 않음', () => {
  assert.ok(match(VOICE.slice(0, Math.round(RIGHT[3].to / STEP)), talk(40, 5).cues).sure < NOT_MINE);
});

test('끊긴 자리가 멀리(10분까지) 밀린 자막', () => {
  const bad = shifted((t, i) => t + (i < 60 ? 0 : 480));
  const got = match(VOICE, bad);
  isRight(bad, got);
  assert.ok(got.sure > SURE);
});
test('손으로 한 곳이나 두 곳을 맞춤', () => {
  assert.deepEqual(moveAll([{ from: 10, to: 11 }], between([{ was: 10, now: 12 }])), [{ from: 12, to: 13 }]);
  const two = between([{ was: 1010, now: 1062 }, { was: 10, now: 12 }]);
  near(two.rate, 1.05, 1e-9);
  near(moveAll([{ from: 510, to: 511 }], two)[0].from, 537, 1e-9);
});
test('두 자막 합치기: 같은 때의 말을 아래에, 짝이 없으면 따로', () => {
  const made = together([{ from: 1, to: 3, text: '안녕' }, { from: 10, to: 12, text: '잘 가' }], [{ from: 1.2, to: 3.1, text: 'Hi' }, { from: 5, to: 6, text: 'Hmm' }, { from: 10, to: 11, text: 'Bye' }]);
  assert.deepEqual(made.map(({ text }) => text), ['안녕\nHi', 'Hmm', '잘 가\nBye']);
});

/* ---------- 고치기 ---------- */
test('초 적는 법', () => {
  for (const [text, seconds] of [['3.5', 3.5], ['0,5초', 0.5], ['1분 20초', 80], ['1분', 60], ['1:20', 80], ['1:00:02.5', 3602.5], ['-2', 2], [' 2 초 ', 2]]) assert.equal(parseSeconds(text), seconds, text);
  for (const text of ['', '조금', '1초쯤', '1::2']) assert.ok(Number.isNaN(parseSeconds(text)), text);
  assert.deepEqual([0.5, -80, 120, 59.96].map(spell), ['0.5초', '1분 20초', '2분', '1분']);
  assert.deepEqual([5, 65, 3661].map(clock), ['0:05', '1:05', '1:01:01']);
});
test('옮기기: 0초보다 앞으로 가면 잘리고, 정한 줄부터만 옮길 수도 있음', () => {
  assert.deepEqual(slide([{ from: 1, to: 2 }, { from: 2.5, to: 5 }], -3), [{ from: 0, to: 2 }]);
  assert.deepEqual(slide([{ from: 1, to: 2 }, { from: 3, to: 4 }], 1, 1), [{ from: 1, to: 2 }, { from: 4, to: 5 }]);
});
test('다듬기: 고른 것만', () => {
  const cues = ['[문 닫는 소리]', '(웃음) 그래?', '♪ 사랑해 ♪', '철수: 안녕', '- 엄마: 밥 먹어\n- 네', '시간은 10:30 이야', '<i>안</i>녕'].map((text, i) => ({ from: i * 5, to: i * 5 + 0.3, text }));
  const texts = (what) => polish(cues, what).map(({ text }) => text);
  assert.deepEqual(texts({ notes: true }), ['그래?', '철수: 안녕', '- 엄마: 밥 먹어\n- 네', '시간은 10:30 이야', '<i>안</i>녕']);
  assert.deepEqual(texts({ names: true }).slice(3), ['안녕', '- 밥 먹어\n- 네', '시간은 10:30 이야', '<i>안</i>녕']);
  assert.equal(texts({ looks: true }).at(-1), '안녕');
  assert.deepEqual(polish(cues, {}), cues);
  near(polish(cues, { short: true })[0].to, 1, 0.01);
});
test('결과 안내', () => {
  const cues = Array.from({ length: 8 }, (_, i) => ({ from: 10 + i }));
  const say = (more) => explain({ rate: 1, parts: [{ shift: 0 }], sure: 3, ...more }, cues);
  assert.match(say({ parts: [{ shift: -3.42 }] }), /^자막을 모두 3\.4초 당겼어요\. 두세 군데/);
  assert.match(say({ parts: [{ shift: 80 }], sure: 1.6 }), /^자막을 모두 1분 20초 늦췄어요\. .*다른 영상의 자막일 수도/);
  assert.equal(say({ parts: [{ shift: 0.1 }] }), '이미 잘 맞는 자막이라 그대로 두었어요. 조금 어긋나 보이면 0.1초씩 옮겨 보세요.');
  assert.match(say({ parts: [{ since: -Infinity, shift: 0 }, { since: 12, shift: 25 }] }), /처음은 그대로, 0:37부터 25초 늦췄어요/);
  assert.match(explain({ rate: 1, parts: [{ shift: 3 }], sure: 3 }, cues.slice(0, 3)), /조금 틀릴 수 있어요/, '자막이 몇 개뿐이면');
  assert.equal(dropped(76, 65), ' 영상이 시작하기 전이 된 자막 11개는 뺐어요.');
  assert.equal(dropped(5, 5), '');
  assert.equal(polished({ fixed: 2, gone: 2, left: 3 }), '2줄을 고치고 2줄을 뺐어요. 이제 3줄이에요.');
  assert.equal(polished({ fixed: 0, gone: 1, left: 1200 }), '1줄을 뺐어요. 이제 1,200줄이에요.');
  assert.doesNotMatch(say({ rate: 1.04, parts: [{ shift: -5 }] }), /요\.\. /);
});

/* ---------- MKV ---------- */
const size = (n) => (n < 127 ? [0x80 | n] : [0x08, 0, 0, 0, 0].map((b, i) => (i ? Math.floor(n / 256 ** (4 - i)) & 255 : b))); // 1바이트나 5바이트
const el = (id, ...body) => { const data = body.flatMap((one) => (typeof one === 'number' ? [one] : [...one])); const head = []; for (let n = id; n; n = Math.floor(n / 256)) head.unshift(n % 256); return [...head, ...size(data.length), ...data]; };
const text = (one) => [...new TextEncoder().encode(one)];
const track = (n, codec, language, ...more) => el(0xae, el(0xd7, n), el(0x83, 17), el(0x86, text(codec)), ...(language ? [el(0x22b59c, text(language))] : []), ...more);
const line = (n, at100, data, lasts) => el(0xa0, el(0xa1, 0x80 | n, at100 >> 8, at100 & 255, 0, data), ...(lasts ? [el(0x9b, lasts >> 8, lasts & 255)] : []));
const mkv = (tracks, ...lines) => new Blob([Uint8Array.from([...el(0x1a45dfa3, 0), ...el(0x18538067, el(0x1549a966, el(0x2ad7b1, 0x0f, 0x42, 0x40)), el(0x1654ae6b, ...tracks), el(0x1f43b675, el(0xe7, 0x27, 0x10), ...lines))])]);
const unzip = async (bytes) => new Uint8Array(zlib.inflateSync(bytes));
test('MKV: 말마다 꺼내고, 묶인 것·ASS 도 풀고, 한국어를 앞에', async () => {
  const packed = el(0x6d80, el(0x6240, el(0x5034, el(0x4254, 0))));
  const front = el(0x6d80, el(0x6240, el(0x5034, el(0x4254, 3), el(0x4255, text('안')))));
  const got = await subtitlesIn(mkv([track(1, 'S_TEXT/UTF8'), track(2, 'S_TEXT/ASS', 'kor', packed), track(3, 'S_TEXT/UTF8', 'jpn', front)],
    line(1, 500, text('Hello'), 1500), line(2, 1000, [...zlib.deflateSync(Buffer.from('0,0,Default,,0,0,0,,{\\i1}안녕{\\i0}\\N쉼표, 있음'))], 2000), line(3, 0, text('녕'))), { unzip });
  assert.deepEqual(got.map(({ name, cues }) => [name, cues]), [
    ['한국어', [{ from: 11, to: 13, text: '<i>안녕</i>\n쉼표, 있음' }]],
    ['영어', [{ from: 10.5, to: 12, text: 'Hello' }]],
    ['일본어', [{ from: 10, to: 13, text: '안녕' }]],
  ]);
});
test('MKV: 자막이 없거나 그림이면 까닭을 알림', async () => {
  await assert.rejects(subtitlesIn(mkv([]), { unzip }), /따로 든 자막이 없어요/);
  await assert.rejects(subtitlesIn(mkv([track(1, 'S_HDMV/PGS', 'kor')], line(1, 0, [1, 2, 3])), { unzip }), /그림이라/);
  await assert.rejects(subtitlesIn(new Blob(['ftypisom0000']), { unzip }), /MKV 영상에서만/);
});

test('예시: 영상과 자막이 있고, 자막은 3.4초 늦게 어긋나 있음', () => {
  const rows = JSON.parse(fs.readFileSync(new URL('subs/images/sample.json', TOOLS), 'utf8'));
  assert.ok(rows.length >= 10 && Math.abs(rows[0][0] - 4.64) < 0.01);
  assert.ok(fs.statSync(new URL('subs/images/sample.mp4', TOOLS)).size < 1e6);
});
test('설명 글: 부품의 허가와 AI 목소리를 밝힘', () => {
  const page = fs.readFileSync(new URL('subs/subtitle-sync.html', TOOLS), 'utf8');
  assert.match(page, /Silero VAD/);
  assert.match(page, /AI 목소리/);
  assert.ok(fs.existsSync(new URL('subs/vendor/silero-vad-6.3.0/LICENSE', TOOLS)));
});
