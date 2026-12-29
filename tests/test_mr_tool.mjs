// 노래 목소리 빼기 도구: 주파수 바꾸기, 목소리·반주 나누기, 모델, 파일
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`mr/js/${name}.js`, TOOLS));
const { SIZE, fft } = await at('fft');
const { PIECE, openNet } = await at('net');
const { RATE, takeVoice } = await at('split');
const { toWav } = await at('save');
const { loudness } = await at('look');

const tone = (hz, seconds, size = 0.3) => Float32Array.from({ length: RATE * seconds }, (_, i) => size * Math.sin((2 * Math.PI * hz * i) / RATE));
const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
const energy = (x) => x.reduce((a, v) => a + v * v, 0);
const says = (share) => async (...sides) => sides.slice(0, 2).map((side) => side.map((v) => v * share));

test('주파수로 바꿨다 되돌리면 그대로', () => {
  const [re, im] = [tone(440, 1).slice(0, SIZE), tone(1000, 1).slice(0, SIZE)];
  const [a, b] = [re.slice(), im.slice()];
  fft(a, b);
  assert.ok(Math.abs(Math.hypot(a[41], b[41])) > 100, '440Hz 자리가 큼');
  fft(a, b, true);
  assert.ok(far(a, re) < 1e-5 && far(b, im) < 1e-5);
});

test('조각을 이어 붙여도 원래 소리 그대로. 일꾼 수와 노래 길이에 상관없고 왼쪽·오른쪽이 안 섞임', async () => {
  for (const [seconds, crew] of [[1, 2], [11.2, 1], [30, 3]]) { // 한 조각보다 짧게, 조금 길게, 세 조각
    const [left, right] = [tone(440, seconds), tone(3000, seconds, 0.02)];
    let last = 0;
    const all = await takeVoice(left, right, Array(crew).fill(says(1)), { progress: (r) => { assert.ok(r >= last); last = r; } });
    assert.ok(far(all.left, left) < 1e-5 && far(all.right, right) < 1e-5, `${seconds}초: ${far(all.left, left)}`);
    assert.equal(last, 1);
  }
  const half = await takeVoice(tone(440, 12), tone(440, 12), [says(0.5)]);
  assert.ok(far(half.left, tone(440, 12, 0.15)) < 1e-5);
});

test('작게 녹음된 노래도 같은 크기로 보여 주고, 그만두면 멈춤', async () => {
  const seen = [];
  const look = async (left, right) => { seen.push(Math.sqrt(energy(left) / (RATE * 5))); return [left, right]; };
  for (const size of [0.01, 0.9]) await takeVoice(tone(440, 5, size), tone(440, 5, size), [look]);
  assert.ok(seen.every((v) => Math.abs(v - 0.3) < 0.01), `${seen}`);
  const quiet = new Float32Array(RATE);
  assert.ok((await takeVoice(quiet, quiet, [says(1)])).left.every((v) => v === 0), '소리가 없어도 됨');
  assert.equal(await takeVoice(tone(440, 2), tone(440, 2), [says(1)], { stopped: () => true }), null);
  const into = { left: new Float32Array(RATE), right: new Float32Array(RATE) };
  assert.equal((await takeVoice(tone(440, 1), tone(440, 1), [says(1)], { into })).left, into.left);
});

test('실제 모델: 북소리는 반주로, 사람 소리처럼 떨리는 소리는 목소리로. 빠른 계산기와 보통 계산기의 답이 같음', async () => {
  const file = (name) => fs.readFileSync(new URL(`mr/vendor/scnet-1.0.0/${name}`, TOOLS));
  const weights = new Uint8Array(zlib.gunzipSync(file('weights.gz.bin')));
  let seed = 1;
  const drum = Float32Array.from({ length: PIECE }, (_, i) => { seed = (seed * 16807) % 2147483647; const t = (i % (RATE / 2)) / RATE; return 0.5 * Math.exp(-t * 30) * (seed / 1073741824 - 1) + 0.5 * Math.exp(-t * 12) * Math.sin(2 * Math.PI * 60 * t); });
  const sung = singing(PIECE);
  const mix = drum.map((v, i) => v + sung[i]);
  const made = [];
  for (const kind of ['simd', 'relaxed']) {
    const engine = file(`scnet-${kind}.wasm`);
    if (!WebAssembly.validate(engine)) { assert.equal(kind, 'relaxed', '보통 계산기는 어디서나 돌아야 함'); continue; }
    const parts = [];
    const run = await openNet(engine, weights, (part) => parts.push(part));
    made.push(run(mix, mix));
    assert.ok(parts.length > 5 && parts.every((v, i) => v > (parts[i - 1] ?? 0) && v < 1), `${parts}`);
  }
  for (const [left, right] of made) {
    const wrong = left.map((v, i) => v - sung[i]);
    assert.ok(energy(wrong) < energy(sung) * 0.2, `남은 차이 ${energy(wrong) / energy(sung)}`);
    assert.ok(energy(left.map((v, i) => v - right[i])) < energy(sung) * 0.01, '양쪽이 거의 같음');
  }
  if (made[1]) assert.ok(energy(made[0][0].map((v, i) => v - made[1][0][i])) < energy(sung) * 1e-3);
});

/** 떨림이 있는 '아' 소리 흉내: 220Hz 언저리의 배음을 입 모양(포먼트)에 맞춰 섞음 */
function singing(length) {
  const out = new Float32Array(length);
  let turn = 0;
  for (let i = 0; i < length; i += 1) {
    const t = i / RATE;
    const hz = 220 * 2 ** ([0, 2, 4, 5, 7, 5][Math.floor(t * 1.5) % 6] / 12) * (1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * t));
    turn += hz / RATE;
    const swell = Math.min(1, ((t * 1.5) % 1) * 8, (1 - ((t * 1.5) % 1)) * 8);
    for (let h = 1; h <= 24; h += 1) {
      const f = h * hz;
      const mouth = [[800, 90, 1], [1200, 110, 0.6], [2900, 170, 0.25]].reduce((a, [at, wide, size]) => a + size / (1 + ((f - at) / wide) ** 2), 0.02);
      out[i] += 0.25 * swell * mouth * Math.sin(2 * Math.PI * h * turn);
    }
  }
  return out;
}

test('WAV 파일과 막대', async () => {
  const bytes = new DataView(await toWav([Float32Array.of(0, 1, -1, 2), Float32Array.of(0.5, 0, 0, 0)], RATE).arrayBuffer());
  assert.equal(bytes.byteLength, 44 + 16);
  assert.deepEqual([bytes.getUint16(22, true), bytes.getUint32(24, true), bytes.getInt16(48, true), bytes.getInt16(52, true), bytes.getInt16(56, true)], [2, RATE, 32767, -32767, 32767]);
  const song = tone(200, 2);
  const voice = song.map((v, i) => (i < RATE ? v : 0));
  const bars = loudness({ left: song }, { left: voice }, 10);
  assert.ok(bars[1][0] > 0.9 && bars[1][1] < 0.01 && bars[8][0] < 0.01 && bars[8][1] > 0.9);
});
