// 악보 코드 도구의 셈: 코드 이름, 키 옮기기, 잘못 읽힌 글자 되돌리기, 운지, 가사 글
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

const HOME = new URL('../wordpress/themes/first-lab/tools/chord/js/', import.meta.url);
const [theory, letters, words, shapes, song, sign, { SAMPLE }] = await Promise.all(['theory', 'letters', 'words', 'shapes', 'song', 'sign', 'sample'].map((name) => import(new URL(`${name}.js`, HOME))));
const { guessKey, keyName, keyOf, move, moveKey, parse, pitchOf, textOf } = theory;
const moved = (text, from, to) => { const [a, b] = [parse(from), parse(to)]; const by = pitchOf(b.root) - pitchOf(a.root); return text.split(' ').map((c) => textOf(move(parse(c), by, moveKey(keyOf(pitchOf(a.root), from.endsWith('m')), by)))).join(' '); };

test('키 옮기기: 키에 맞는 이름으로 적음', () => {
  assert.equal(moved('G D/F# Em7 C G/B Am7 D7sus4', 'G', 'A'), 'A E/G# F#m7 D A/C# Bm7 E7sus4');
  assert.equal(moved('G D/F# Em7 C G/B Am7 D7', 'G', 'Bb'), 'Bb F/A Gm7 Eb Bb/D Cm7 F7');
  assert.equal(moved('C F G Am B7 E7', 'C', 'Eb'), 'Eb Ab Bb Cm D7 G7');
  assert.equal(moved('C E7 Am F Fm Bb', 'C', 'E'), 'E G#7 C#m A Am D');
  assert.equal(moved('Am Dm E7 F', 'Am', 'C#m'), 'C#m F#m G#7 A');
});
test('어느 키로 옮겨도 음이 맞고 Cb·Fb·E#·B# 은 안 나옴', () => {
  for (const minor of [false, true]) for (let from = 0; from < 12; from += 1) for (let by = -6; by <= 6; by += 1) for (const isOther of [false, true]) {
    const to = moveKey(keyOf(from, minor), by, isOther);
    for (let p = 0; p < 12; p += 1) {
      const was = parse(['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][p]);
      const now = move(was, by, to);
      assert.equal(pitchOf(now.root), (p + by + 12) % 12);
      assert.doesNotMatch(textOf(now), /^(?:Cb|Fb|E#|B#)/);
    }
  }
});
test('코드로 읽을 것과 아닌 것', () => {
  for (const text of ['C', 'F#m7/C#', 'B♭maj7', 'Gsus', 'A7(b9)', 'D△7', 'E°', 'C2', 'Am7(b5)', 'G−7', 'Dadd9/F♯', 'E7sus4']) assert.ok(parse(text), text);
  for (const text of ['', 'H', 'Hello', 'God', 'Add', '가', 'F##', 'A/H', 'Coda', 'Fine', 'Bridge']) assert.equal(parse(text), null, text);
});
test('키 짐작', () => {
  assert.equal(keyName(guessKey(SAMPLE.chords.map(({ text }) => parse(text)))), 'G');
  assert.equal(keyName(guessKey('Am F C G Am F G Am'.split(' ').map(parse))), 'Am');
  assert.equal(keyName(guessKey('Bb Eb/G F7sus4 F Bb Gm7 Cm7 F Bb'.split(' ').map(parse))), 'Bb');
});
test('붙어 읽히거나 비슷한 글자로 잘못 읽힌 코드를 되돌림', () => {
  const read = (text) => letters.readChords({ text, sure: 0.95, xs: [...text].map((_, i) => i * 10), x: 0, w: text.length * 10 }).map((c) => c.root + c.tail + (c.bass ? `/${c.bass}` : ''));
  assert.deepEqual(read('Gsus4'), ['Gsus4']);
  assert.deepEqual(read('GC'), ['G', 'C']);
  assert.deepEqual(read('Am7D7'), ['Am7', 'D7']);
  assert.deepEqual(read('G5us4'), ['Gsus4']);
  assert.deepEqual(read('C|E'), ['C/E']);
  assert.deepEqual(read('주님'), []);
  assert.deepEqual(read('Verse one two three'), []);
});
test('♯·♭ 판별기: 처음 보는 글자 창을 가려냄', () => {
  const { signs, data } = JSON.parse(readFileSync(new URL('fixtures/chord_signs.json', import.meta.url)));
  const raw = gunzipSync(Buffer.from(data, 'base64'));
  const size = raw.length / signs.length;
  const right = signs.filter((want, i) => { const got = sign.judge(Float32Array.from(raw.subarray(i * size, (i + 1) * size), (v) => v / 255)).signs; return got.indexOf(Math.max(...got)) === want; });
  assert.ok(right.length >= signs.length * 0.95, `${right.length}/${signs.length}`);
});
test('운지: 모든 뿌리의 흔한 코드가 있고, 누르는 줄의 소리가 그 코드의 음', () => {
  const OPEN = { guitar: [4, 9, 2, 7, 11, 4], ukulele: [7, 0, 4, 9] };
  for (const player of ['guitar', 'ukulele']) for (const root of ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const tail of ['', 'm', '7', 'm7', 'maj7', 'sus4', 'dim', 'aug', '6']) {
    const chord = parse(root + tail);
    const { base, frets } = shapes.shapeOf(chord, player);
    const notes = new Set(shapes.pianoOf(chord).map((n) => n % 12)); // 공개 자료에 틀린 운지(Db aug)가 섞여 있었음
    frets.forEach((f, i) => { if (f >= 0) assert.ok(notes.has((OPEN[player][i] + (f ? f + base - 1 : 0)) % 12), `${player} ${root}${tail} ${frets} 줄 ${i}`); });
  }
  assert.equal(shapes.pianoOf(parse('G/B'))[0], 11);
});
test('카포: 소리는 그대로, 어려운 코드가 적은 자리가 먼저', () => {
  const chords = 'Bb F/A Gm7 Eb Cm7 F7'.split(' ').map(parse);
  const plans = shapes.capoPlans(chords, keyOf(10), 0, 'guitar');
  assert.ok(['G', 'A', 'C', 'D', 'E'].includes(plans[0].key), plans[0].key);
  assert.ok(plans[0].hard.length < plans.find((p) => p.capo === 0).hard.length);
  for (const { capo, key } of plans) assert.equal((pitchOf(parse(key).root) + capo) % 12, 10);
});
test('곡: 카포를 끼우면 잡는 모양만 바뀌고, 이름이 둘인 키를 고를 수 있음', () => {
  const one = song.newSong('sheet', { chords: SAMPLE.chords.map((c) => ({ ...c })) });
  assert.equal(song.isMoved(one), false);
  song.stepTo(one, 2);
  one.capo = 2;
  assert.equal(keyName(song.heardKey(one)), 'A');
  assert.equal(song.nowOf(one, one.chords[1]), 'D/F#');
  Object.assign(one, { by: 6, capo: 0 });
  const names = song.keyList(false).map(([, name]) => name);
  assert.ok(names.includes('F#') && names.includes('Gb') && names.includes('Db') && names.includes('C#'));
  one.isOther = true;
  assert.equal(keyName(song.heardKey(one)), 'C#');
  assert.equal(song.stepTo(one, 11) ?? one.by, -1);
});
test('자신 없는 코드만 물어보고, 확인하면 안 물어봄', () => {
  const one = song.newSong('sheet', { chords: SAMPLE.chords.map((c) => ({ ...c })) });
  assert.equal(song.doubtsOf(one).length, 0);
  one.chords[3].sure = 0.4;
  assert.equal(song.doubtsOf(one).length, 1);
  one.chords[3].isSeen = true;
  assert.equal(song.doubtsOf(one).length, 0);
});
test('가사 글: 윗줄 코드·대괄호·코드프로를 읽고, 다시 적어도 같음', () => {
  const over = '새벽 들길\n\n[1절]\nG         D/F#\n새벽 이슬이 내려앉은\nEm7         C\n들길을 따라 가면';
  const inline = '{title: 새벽 들길}\n[G]새벽 이슬이 [D/F#]내려앉은\n[Em7]들길을 따라 [C]가면';
  for (const source of [over, inline]) {
    const read = words.readWords(source);
    const chords = song.chordsIn(read.lines).map((c) => c.text);
    assert.deepEqual(chords, ['G', 'D/F#', 'Em7', 'C']);
    for (const style of ['over', 'inline']) assert.deepEqual(song.chordsIn(words.readWords(words.writeWords(read, (i) => chords[i], style)).lines).map((c) => c.text), chords);
  }
  assert.equal(song.chordsIn(words.readWords('Am I wrong\nA man can dream').lines).length, 0);
});
test('가사 앉히기: 코드끼리 겹치지 않고 종이 안에 들어감', () => {
  const measure = (text, size) => [...text].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.55), 0) * size;
  const read = words.readWords('[Gmaj7]새[D/F#m7]벽[Em7]이[C#m7b5]슬 [G]내려앉은 들길을 따라 가면 어제의 걱정은 바람에 멀리 날려 가네 [C]천천히 걸어도 괜찮아');
  const chords = song.chordsIn(read.lines).map((c) => c.text);
  const [{ items }] = words.placeWords(read, (i) => chords[i], measure, { width: 780, height: 2200, margin: 34, size: 38 });
  const placed = items.filter((i) => i.kind === 'chord');
  assert.equal(placed.length, chords.length);
  for (const a of items) assert.ok(a.x >= 34 && a.x + measure(a.text, a.size) <= 780 - 20, a.text);
  placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => { if (a.y === b.y) assert.ok(Math.max(a.x, b.x) >= Math.min(a.x, b.x) + measure((a.x < b.x ? a : b).text, a.size), `${a.text} ${b.text}`); }));
});
