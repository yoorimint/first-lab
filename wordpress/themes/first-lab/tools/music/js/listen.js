// 소리 → 건반마다 '울림'과 '누른 순간'의 가능성. 스포티파이 basic-pitch 모델을 브라우저 안에서 돌림
export const RATE = 22050; // 모델이 듣는 소리 (초당 점, 한 줄)
export const STEP = 256; // 결과 한 칸 = 소리 256점 (약 0.012초)
export const KEYS = 88;
export const LOWEST = 21; // 맨 왼쪽 건반의 음 번호
export const FINE = 3; // contour: 반음을 셋으로 나눠 본 결 (노래처럼 음이 미끄러질 때 씀)
const WINDOW = 43844; // 모델이 한 번에 듣는 길이
const [EDGE, KEEP] = [16, 140]; // 창 양 끝은 부정확해서 가운데 140칸만 씀

/** 소리를 조금씩 들려주고 결과를 이어 붙임. run(input) → { note, onset, contour } 는 모델 한 번 */
export async function hear(sound, run, { progress = () => {}, stopped = () => false } = {}) {
  const frames = Math.ceil(sound.length / STEP);
  const note = new Float32Array(frames * KEYS);
  const onset = new Float32Array(frames * KEYS);
  const contour = new Float32Array(frames * KEYS * FINE);
  const loud = loudness(sound);
  for (let from = 0; from < frames; from += KEEP) {
    if (stopped()) return null;
    const input = new Float32Array(WINDOW);
    const start = (from - EDGE) * STEP;
    const part = sound.subarray(Math.max(0, start), Math.max(0, start + WINDOW));
    for (let i = 0; i < part.length; i += 1) input[i + Math.max(0, -start)] = part[i] * loud;
    const out = await run(input);
    const size = Math.min(KEEP, frames - from) * KEYS;
    note.set(out.note.subarray(EDGE * KEYS, EDGE * KEYS + size), from * KEYS);
    onset.set(out.onset.subarray(EDGE * KEYS, EDGE * KEYS + size), from * KEYS);
    contour.set(out.contour.subarray(EDGE * KEYS * FINE, (EDGE * KEYS + size) * FINE), from * KEYS * FINE);
    progress(Math.min(1, (from + KEEP) / frames));
  }
  return { note, onset, contour, frames };
}

/** 작게 녹음된 소리를 키우는 배율 */
function loudness(sound) {
  let top = 0;
  for (let i = 0; i < sound.length; i += 1) top = Math.max(top, Math.abs(sound[i]));
  return top > 0.001 ? Math.min(50, 0.9 / top) : 1;
}

/** 모델 파일로 run 을 만듦 */
export async function model(ort, bytes) {
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const [input] = session.inputNames;
  return async (sound) => {
    const out = await session.run({ [input]: new ort.Tensor('float32', sound, [1, WINDOW, 1]) });
    return { note: out['StatefulPartitionedCall:1'].data, onset: out['StatefulPartitionedCall:2'].data, contour: out['StatefulPartitionedCall:0'].data };
  };
}
