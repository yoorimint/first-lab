// 소리 조각 → 32ms 마다 사람 말일 가능성(0~1). 일꾼 안에서 돎 (모델은 Silero VAD)
export const FRAME = 512; // 32ms
const BEFORE = 64; // 앞 칸에서 이어 듣는 만큼
const AT_ONCE = 512; // 한 번에 듣는 칸 수

export async function openEar(ort, model) {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const empty = () => new ort.Tensor('float32', new Float32Array(128), [1, 1, 128]);
  let [h, c, rest, tail] = [];
  const reset = () => { [h, c, rest, tail] = [empty(), empty(), new Float32Array(0), new Float32Array(BEFORE)]; };
  reset();

  /** 다음 소리 조각. last 면 남은 것까지 듣고 처음으로 돌아감 */
  return async (wave, last) => {
    const sound = new Float32Array(BEFORE + rest.length + wave.length + (last ? FRAME : 0));
    sound.set(tail); sound.set(rest, BEFORE); sound.set(wave, BEFORE + rest.length);
    const count = Math.floor((sound.length - BEFORE) / FRAME);
    const out = new Float32Array(count);
    for (let from = 0; from < count; from += AT_ONCE) {
      const size = Math.min(AT_ONCE, count - from);
      const frames = new Float32Array(size * (BEFORE + FRAME));
      for (let i = 0; i < size; i += 1) frames.set(sound.subarray((from + i) * FRAME, (from + i + 1) * FRAME + BEFORE), i * (BEFORE + FRAME));
      const got = await session.run({ input: new ort.Tensor('float32', frames, [size, BEFORE + FRAME]), h, c });
      out.set(got.speech_probs.data, from);
      [h, c] = [got.hn, got.cn];
    }
    if (last) reset(); else { tail = sound.slice(count * FRAME, count * FRAME + BEFORE); rest = sound.slice(count * FRAME + BEFORE); }
    return out;
  };
}
