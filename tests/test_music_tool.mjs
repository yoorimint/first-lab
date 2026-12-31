// 피아노 녹음 → 악보 도구: 소리에서 음 찾기, 박자, 양손, 조, 음표 자르기, 파일
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`music/js/${name}.js`, TOOLS));
const { RATE, hear, model } = await at('listen');
const { fillTune, toNotes } = await at('notes');
const { METERS, chords, findBeats } = await at('beat');
const { arrange, cut, toScore } = await at('score');
const { callOf, findKey, keyCode, keyName, moveKey, nameOf, spell } = await at('key');
const { toAbc } = await at('abc');
const { build, keyChoices, newNote, rewrite, splitNote } = await at('edit');
const { played, toMidi, toMusicXml } = await at('files');

/** 'C5:1 D5:.5' 같은 줄 여러 개 → 사람이 친 것처럼 조금 흔들린 음. 흔들림은 늘 같음 */
function perform(lines, bpm, shake = 0.012) {
  let seed = 7;
  const wobble = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * shake; };
  const second = (beat) => 0.5 + (beat * 60) / bpm + 0.12 * Math.sin(beat / 7); // 빠르기도 천천히 흔들림
  const out = [];
  for (const line of lines) {
    let beat = 0;
    for (const word of line.trim().split(/\s+/)) {
      const [names, len] = word.split(':');
      if (names !== 'r') for (const name of names.split('+')) out.push({ pitch: midi(name), start: second(beat) + wobble(), end: second(beat + Number(len)) - 0.03, power: 0.7, beat });
      beat += Number(len);
    }
  }
  return out.sort((a, b) => a.start - b.start).map((n, id) => ({ ...n, id }));
}
const midi = (name) => { const [, letter, sign, octave] = name.match(/^([A-G])([#b]?)(\d)$/); return { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] + ({ '#': 1, b: -1 }[sign] ?? 0) + 12 * (Number(octave) + 1); };

const STAR = perform(['C5:1 C5:1 G5:1 G5:1 A5:1 A5:1 G5:2 F5:1 F5:1 E5:1 E5:1 D5:1 D5:1 C5:2', 'C3+E3+G3:4 F3+A3+C4:2 C3+E3+G3:2 F3+A3+C4:2 C3+E3+G3:2 G2+B2+D3:2 C3+E3+G3:2'], 108);
const MINUET = perform(['D5:1 G4:.5 A4:.5 B4:.5 C5:.5 D5:1 G4:1 G4:1 E5:1 C5:.5 D5:.5 E5:.5 F#5:.5 G5:1 G4:1 G4:1 C5:1 D5:.5 C5:.5 B4:.5 A4:.5 B4:1 C5:.5 B4:.5 A4:.5 G4:.5 F#4:1 G4:.5 A4:.5 B4:.5 G4:.5 A4:3', 'G3+B3:3 B3:3 C4:3 B3:3 A3:3 G3:3 D4:1 B3:1 G3:1 D3:3'], 120);
const ELISE = perform(['r:4 E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:2 r:1 C4:1 E4:1 A4:1 B4:2 r:1 E4:1 G#4:1 B4:1 C5:2 r:1 E4:1 E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:3', 'r:12 A2:1 E3:1 A3:1 r:3 E2:1 E3:1 G#3:1 r:3 A2:1 E3:1 A3:1 r:3 r:6 A2:1 E3:1 A3:1'], 270);

test('소리에서 음을 찾음 (모델까지 실제로 돌림)', async () => {
  const ort = await import(new URL('photo/vendor/onnxruntime-1.31.1/ort.js', TOOLS));
  const file = (path) => zlib.gunzipSync(fs.readFileSync(new URL(path, TOOLS)));
  Object.assign(ort.env.wasm, { wasmBinary: file('photo/vendor/onnxruntime-1.31.1/ort.wasm.gz.bin'), numThreads: 1 });
  const run = await model(ort, file('music/vendor/basic-pitch-0.4.0/listen.onnx.gz.bin'));
  const tones = [[60, 0.4], [64, 1], [67, 1.6], [72, 2.2]]; // 줄이 울리다 잦아드는 소리
  const sound = new Float32Array(RATE * 3);
  for (const [pitch, start] of tones) {
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    for (let i = 0; i < RATE * 0.55; i += 1) for (let k = 1; k <= 6; k += 1) sound[Math.round(start * RATE) + i] += (0.02 / k ** 1.3) * Math.exp((-3 * k * i) / RATE) * Math.min(1, i / 60) * Math.sin((2 * Math.PI * hz * k * i) / RATE);
  }
  const notes = toNotes(await hear(sound, run));
  assert.deepEqual(notes.map((n) => n.pitch), [60, 64, 67, 72]);
  notes.forEach((n, i) => assert.ok(Math.abs(n.start - tones[i][1]) < 0.04, `${n.start}`));
  assert.equal(await hear(sound, run, { stopped: () => true }), null);
});

test('가락이 빈 자리에 들렸던 음은 되살리고, 가락이 있으면 그대로', () => {
  const n = (start, pitch, more = {}) => ({ start, pitch, end: start + 0.4, power: 0.8, chance: 0.9, onset: 0.9, ...more });
  const tune = [n(0, 76), n(0.5, 48), n(0.5, 64), n(1, 77)];
  const weak = n(0.5, 76, { chance: 0.25, onset: 0.6 });
  assert.equal(fillTune(tune, [weak]).filter((x) => x === weak).length, 1);
  assert.equal(fillTune([...tune, n(0.5, 79)], [weak]).length, 5, '이미 가락이 있음');
  assert.equal(fillTune(tune, [{ ...weak, chance: 0.1 }]).length, 4);
  assert.equal(fillTune(tune, [{ ...weak, pitch: 88 }]).length, 4, '앞뒤와 너무 멂');
});

test('첫 음을 일찍 치거나 앞뒤에 기척이 섞여도 가짜 마디가 안 생김', () => {
  const early = MINUET.map((n) => (n.beat === 0 ? { ...n, start: n.start - 0.09 } : n));
  assert.equal(toScore(arrange(early)).lead, 0);
  const noisy = [...MINUET, { id: 900, pitch: 86, start: MINUET.at(-1).start + 4, end: MINUET.at(-1).start + 4.2, power: 0.2 }];
  assert.ok(!arrange(noisy).events.some((e) => e.id === 900));
});

test('음표 길이를 바꿨다 돌아오면 처음 악보 그대로', () => {
  const plain = arrange(MINUET);
  const at = (speed) => rewrite(MINUET, { meter: null, speed });
  assert.deepEqual(at(1).events, plain.events);
  assert.deepEqual(at(2).events.map((e) => e.at), plain.events.map((e) => e.at * 2));
  assert.ok(at(0.5).tempo < plain.tempo * 0.6);
});

test('박자표와 첫 박을 찾음: 4/4, 3/4, 6/8 못갖춘마디', () => {
  const star = arrange(STAR);
  assert.equal(star.meter, '4/4');
  for (const e of star.events) assert.equal(e.at - star.events[0].at, STAR[e.id].beat * 4);
  assert.equal(star.events[0].at % 16, 0);
  const minuet = arrange(MINUET);
  assert.deepEqual([minuet.meter, minuet.events[0].at % 12], ['3/4', 0]);
  const elise = arrange(ELISE);
  assert.deepEqual([elise.meter, elise.events[0].at % 12], ['6/8', 8]);
  assert.equal(toScore(elise).lead, 4);
  assert.equal(findBeats([]), null);
  assert.equal(arrange([]), null);
});

test('사람이 고른 박자표·빠르기를 따름', () => {
  assert.equal(arrange(STAR, { meter: '3/4' }).meter, '3/4');
  const slow = arrange(STAR, { meter: '4/4', around: 54 });
  assert.ok(slow.tempo > 45 && slow.tempo < 63, `${slow.tempo}`);
});

test('느린 동요를 8분음표로, 빠른 곡을 긴 음표로만 적지 않음', () => {
  const joy = ['B4:1 B4:1 C5:1 D5:1 D5:1 C5:1 B4:1 A4:1 G4:1 G4:1 A4:1 B4:1 B4:1.5 A4:.5 A4:2 B4:1 B4:1 C5:1 D5:1 D5:1 C5:1 B4:1 A4:1 G4:1 G4:1 A4:1 B4:1 A4:1.5 G4:.5 G4:2', 'G3+B3+D4:4 G3+B3+D4:4 G3+B3+D4:4 G3+B3+D4:2 D3+F#3+A3:2 G3+B3+D4:4 G3+B3+D4:4 G3+B3+D4:4 D3+F#3+A3:2 G3+B3+D4:2'];
  for (const bpm of [88, 100, 112, 124]) {
    const { meter, tempo, key } = arrange(perform(joy, bpm));
    assert.equal(meter, '4/4');
    assert.ok(Math.abs(tempo / bpm - 1) < 0.15, `${bpm} → ${tempo}`);
    assert.equal(keyCode(key), 'G');
  }
});

test('양손과 조', () => {
  const minuet = arrange(MINUET);
  assert.ok(minuet.twoHands);
  for (const e of minuet.events) if (e.pitch !== 62) assert.equal(e.left, e.pitch < 62, `${e.pitch} ${e.at}`); // 가운데 레는 어느 손이든 됨
  assert.deepEqual([STAR, MINUET, ELISE].map((n) => keyCode(arrange(n).key)), ['C', 'G', 'Am']);
  assert.equal(arrange(STAR.filter((n) => n.pitch > 71)).twoHands, false, '가락만 치면 한 줄 악보');
});

test('검은 건반은 조에 맞는 이름으로', () => {
  const key = (code) => findKey([]) && moveKey({ tonic: 0, minor: code.endsWith('m'), line: 0, signs: 0 }, { C: 0, Eb: 3, A: 9, Am: 9, 'F#m': 6 }[code]);
  const name = (pitch, code) => nameOf(spell(pitch, key(code)));
  assert.deepEqual([name(63, 'Eb'), name(63, 'Am'), name(68, 'Am'), name(66, 'C'), name(70, 'C'), name(61, 'A')], ['미♭', '레♯', '솔♯', '파♯', '시♭', '도♯']);
  assert.deepEqual([keyName(key('Eb')), keyName(key('F#m')), keyCode(key('F#m')), key('F#m').signs, key('Eb').signs], ['내림마장조', '올림바단조', 'F#m', 3, -3]);
  assert.deepEqual(spell(71, moveKey(key('C'), 1)), { letter: 'C', sharp: -1, octave: 5 }, '내림라장조의 도♭');
  assert.equal(keyChoices(key('C'))[0][1], '다장조 (원래)');
});

test('마디마다 길이가 딱 맞고 이어진 음이 안 사라짐', () => {
  for (const notes of [STAR, MINUET, ELISE]) {
    const found = arrange(notes);
    const score = toScore(found);
    for (const staff of score.staves) staff.bars.forEach((bar, b) => assert.equal(bar.reduce((a, e) => a + e.len, 0), b || !score.lead ? score.size : score.lead));
    assert.equal(played(score).length, found.events.length);
  }
  for (const [name, { size, beat }] of Object.entries(METERS)) for (let a = 0; a < size; a += 1) for (let len = 1; a + len <= size; len += 1) for (const sounding of [true, false]) assert.equal(cut(a, len, size, beat, sounding).reduce((x, y) => x + y, 0), len, `${name} ${a} ${len}`);
  assert.deepEqual(cut(0, 5, 16, 4), [4, 1]);
  assert.deepEqual(cut(2, 4, 16, 4), [4]);
  assert.deepEqual(cut(3, 4, 16, 4), [1, 3]);
});

test('같이 친 음은 한 묶음, 겹쳐 잡힌 음은 하나로', () => {
  const n = (pitch, start) => ({ pitch, start, end: start + 0.4, power: 0.5 });
  assert.deepEqual(chords([n(60, 0), n(64, 0.03), n(67, 0.045), n(60, 0.5)]).map((c) => c.notes.length), [3, 1]);
});

test('고치기: 반음, 손 바꾸기, 지우기, 조옮김, 가락만. 박자를 바꿔도 고친 것이 남음', () => {
  const found = arrange(STAR);
  const plain = { shift: 0, move: 0, part: 'all' };
  const edits = new Map([[0, { gone: true }], [5, { pitch: 80 }], [6, { left: true }]]);
  const all = (choice, from = found) => build(from, { ...plain, ...choice }, edits).staves.flatMap((s, side) => s.bars.flat().filter((e) => !e.held).flatMap((e) => e.notes.map((x) => ({ ...x, side }))));
  assert.equal(all({}).length, STAR.length - 1);
  assert.equal(all({}).find((x) => x.id === 5).pitch, 80);
  assert.equal(all({}).find((x) => x.id === 6).side, 1);
  assert.equal(all({ move: 2 }).find((x) => x.id === 5).pitch, 82);
  assert.equal(all({}, arrange(STAR, { meter: '3/4' })).find((x) => x.id === 5).pitch, 80);
  const extra = newNote(found, { id: 900, pitch: 60, at: 14, left: true }); // 사람이 넣은 음
  assert.ok(Math.abs(extra.start - (0.5 + 3.5 * (60 / 108))) < 0.1, `${extra.start}`);
  assert.equal(arrange([...STAR, extra]).events.find((e) => e.id === 900).at, 14);
  const tune = build(found, { ...plain, part: 'tune' }, new Map());
  assert.equal(tune.staves.length, 1);
  assert.ok(tune.staves[0].bars.flat().every((e) => e.notes.length <= 1));
  assert.equal(build(found, plain, new Map(found.events.map((e) => [e.id, { gone: true }]))), null);
});

test('한 단 악보에 음을 넣어도 한 단 (12/31 방문자: 갑자기 피아노 두 단으로 바뀜)', () => {
  const found = arrange(perform(['C5:1 D5:1 E5:1 r:1 G5:1 E5:1 C5:2'], 100));
  assert.equal(found.twoHands, false);
  const choice = { shift: 0, move: 0, part: 'all' };
  assert.equal(build(found, choice, new Map([[0, { left: false }]])).staves.length, 1);
  assert.equal(build(found, choice, new Map([[0, { left: true }]])).staves.length, 2);
});

test('다음 음까지 이어진 긴 음은 마디를 넘어도 쉼표가 안 생김 (12/31 방문자: 6/8 로 바꾸니 쉼표)', () => {
  let at = 0;
  const events = [4, 4, 8, 4, 4, 8, 4, 4, 4, 4, 4, 4, 8].map((ring, id) => { at += ring; return { id, pitch: 64, at: at - ring, ring, left: false }; });
  for (const meter of ['4/4', '3/4', '6/8']) {
    const cells = toScore({ meter, events, twoHands: false, key: moveKey({ tonic: 0, minor: false }, 0), tempo: 105 }).staves[0].bars.flat();
    const last = cells.findLastIndex((e) => e.notes.length);
    assert.deepEqual(cells.slice(0, last).filter((e) => !e.notes.length), [], meter);
  }
});

test('음 나누기: 길이의 합이 그대로이고 다시 박자를 세도 둘', () => {
  const list = perform(['C5:1 D5:1 E5:2 G5:1 E5:1 C5:2'], 100).map((n, id) => ({ ...n, id }));
  const long = arrange(list).events.find((e) => e.id === 2);
  const { first, second } = splitNote(long, 99);
  assert.equal(first.ring + second.ring, long.ring);
  assert.deepEqual([second.at, second.pitch, second.end], [long.at + first.ring, long.pitch, long.end]);
  const again = arrange(list.flatMap((n) => (n.id === 2 ? [{ ...n, ...first }, { ...n, ...second }] : [n])));
  assert.equal(again.events.length, list.length + 1);
  assert.equal(splitNote({ ...long, ring: 1 }, 99), null);
});

test('계이름: 건반 자리 또는 으뜸음을 도로', () => {
  const names = (pitches, key, movable) => pitches.map((p) => callOf(p, key, movable)).join('');
  assert.equal(names([67, 71, 74, 66], { tonic: 7, ...moveKey({ tonic: 7, minor: false }, 0) }), '솔시레파♯');
  assert.equal(names([67, 71, 74, 66], moveKey({ tonic: 7, minor: false }, 0), true), '도미솔시');
  assert.equal(names([64, 67, 71], moveKey({ tonic: 4, minor: true }, 0), true), '라도미');
});

test('ABC, MIDI, MusicXML', () => {
  const score = toScore(arrange(MINUET));
  const abc = toAbc(score, { names: true });
  assert.match(abc, /M:3\/4[\s\S]*K:G\nV:1 clef=treble\nV:2 clef=bass\n\[V:1\] d4 G2A2 B2c2 \|/);
  assert.match(abc, /\nw: 레 솔 라 시 도 \|/);
  assert.doesNotMatch(abc.split('V:2 clef=bass')[1], /\^f/, '조표에 있는 올림표는 다시 안 적음');
  const bytes = toMidi(score);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'MThd');
  assert.equal(bytes[11], 3); // 빠르기 + 두 손
  let on = 0; // 켠 만큼 끔
  for (let i = 0; i < bytes.length; i += 1) if ((bytes[i] === 0x90 || bytes[i] === 0x91) && bytes[i + 2] === 80) on += 1;
  assert.equal(on, played(score).length);
  const xml = toMusicXml(score, '미뉴에트 <1>');
  assert.match(xml, /미뉴에트 &#60;1&#62;/);
  for (const bar of xml.match(/<measure[\s\S]*?<\/measure>/g)) {
    const [upper] = bar.split('<backup>');
    const sum = [...upper.matchAll(/<note>(?!<chord\/>)[\s\S]*?<duration>(\d+)<\/duration>/g)].reduce((a, m) => a + Number(m[1]), 0);
    assert.equal(sum, 12);
  }
});
