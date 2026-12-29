// 노래 목소리 빼기 도구: 주파수 바꾸기, 목소리·반주 나누기, 모델, 파일
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import zlib from 'node:zlib';

const TOOLS = new URL('../wordpress/themes/first-lab/tools/', import.meta.url);
const at = (name) => import(new URL(`mr/js/${name}.js`, TOOLS));
const { SIZE, fft } = await at('fft');
const { RATE, takeVoice } = await at('split');
const { toWav } = await at('save');
const { loudness } = await at('look');

const tone = (hz, seconds, size = 0.3) => Float32Array.from({ length: RATE * seconds }, (_, i) => size * Math.sin((2 * Math.PI * hz * i) / RATE));
const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
const says = (voice, music) => async (seen) => ({ voice: seen.map((v) => v * voice), music: seen.map((v) => v * music) });

test('주파수로 바꿨다 되돌리면 그대로', () => {
  const [re, im] = [tone(440, 1).slice(0, SIZE), tone(1000, 1).slice(0, SIZE)];
  const [a, b] = [re.slice(), im.slice()];
  fft(a, b);
  assert.ok(Math.abs(Math.hypot(a[41], b[41])) > 100, '440Hz 자리가 큼');
  fft(a, b, true);
  assert.ok(far(a, re) < 1e-5 && far(b, im) < 1e-5);
});

test('모두 목소리면 원래 소리 그대로, 모두 반주면 조용, 반반이면 절반. 왼쪽·오른쪽이 안 섞임', async () => {
  const [left, right] = [tone(440, 12), tone(3000, 12, 0.2)]; // 조각이 두 개 넘게 이어지는 길이
  const all = await takeVoice(left, right, says(1, 0));
  assert.ok(far(all.left, left) < 1e-3 && far(all.right, right) < 1e-3, `${far(all.left, left)}`);
  const none = await takeVoice(left, right, says(0, 1));
  assert.ok(far(none.left, left.map(() => 0)) < 1e-3);
  const half = await takeVoice(left, right, says(1, 1));
  assert.ok(far(half.left, left.map((v) => v / 2)) < 1e-3);
});

test('모델이 보는 높이(11kHz) 위의 소리도 잃지 않고, 그만두면 멈춤', async () => {
  const high = tone(14000, 2);
  const all = await takeVoice(high, high, says(1, 0));
  assert.ok(far(all.left, high) < 0.02, `${far(all.left, high)}`);
  assert.equal(await takeVoice(high, high, says(1, 0), { stopped: () => true }), null);
  const into = { left: new Float32Array(high.length), right: new Float32Array(high.length) };
  assert.equal((await takeVoice(high, high, says(1, 0), { into })).left, into.left);
});

test('실제 모델: 북소리는 반주로 감', async () => {
  const ort = await import(new URL('photo/vendor/onnxruntime-1.31.1/ort.js', TOOLS));
  const file = (path) => zlib.gunzipSync(fs.readFileSync(new URL(path, TOOLS)));
  Object.assign(ort.env.wasm, { wasmBinary: file('photo/vendor/onnxruntime-1.31.1/ort.wasm.gz.bin'), numThreads: 1 });
  const load = (name) => ort.InferenceSession.create(file(`mr/vendor/spleeter-2stems-1.4.0/${name}.onnx.gz.bin`), { executionProviders: ['wasm'] });
  const [voice, music] = [await load('voice'), await load('music')];
  const run = async (seen) => { const x = new ort.Tensor('float32', seen, [2, 1, 512, 1024]); return { voice: (await voice.run({ x })).y.data, music: (await music.run({ x })).y.data }; };
  let seed = 1;
  const drum = Float32Array.from({ length: RATE * 4 }, (_, i) => { seed = (seed * 16807) % 2147483647; const t = (i % (RATE / 2)) / RATE; return 0.5 * Math.exp(-t * 30) * (seed / 1073741824 - 1) + 0.5 * Math.exp(-t * 12) * Math.sin(2 * Math.PI * 60 * t); });
  const out = await takeVoice(drum, drum, run);
  const energy = (x) => x.reduce((a, v) => a + v * v, 0);
  assert.ok(energy(out.left) < energy(drum) * 0.1, `${energy(out.left) / energy(drum)}`);
});

test('WAV 파일과 막대', async () => {
  const bytes = new DataView(await toWav([Float32Array.of(0, 1, -1, 2), Float32Array.of(0.5, 0, 0, 0)], RATE).arrayBuffer());
  assert.equal(bytes.byteLength, 44 + 16);
  assert.deepEqual([bytes.getUint16(22, true), bytes.getUint32(24, true), bytes.getInt16(48, true), bytes.getInt16(52, true), bytes.getInt16(56, true)], [2, RATE, 32767, -32767, 32767]);
  const song = tone(200, 2);
  const voice = song.map((v, i) => (i < RATE ? v : 0));
  const bars = loudness({ left: song }, { left: voice }, 10);
  assert.ok(bars[1][0] > 0.9 && bars[1][1] < 0.01 && bars[8][0] < 0.01 && bars[8][1] > 0.9);
});
