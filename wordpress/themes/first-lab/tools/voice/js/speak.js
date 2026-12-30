// 글자 → 목소리 (Supertonic 3). 넷을 차례로 돌림: 길이 정하기 → 글자 이해 → 소리 다듬기(여러 번) → 파형
export const RATE = 44100;
export const STEPS = 5; // 소리를 다듬는 횟수. 4 아래로는 치찰음이 거칠어지고, 8 과는 받아쓰기로 견줘 차이가 없었음
const FRAME = 3072; // 소리 한 칸 = 512 × 6
const WIDE = 144;
const STYLE = { style_ttl: [1, 50, 256], style_dp: [1, 8, 16] };
export const STYLE_SIZE = 50 * 256 + 8 * 16;

/** ort: onnxruntime, models: { length, letters, voice, wave }, alphabet: 아는 글자들 → say(글, 목소리, { speed, seed, lang: 어느 나라 말로 읽을지, steps }) */
export async function openVoice(ort, models, alphabet) {
  const place = new Map([...alphabet].map((c, i) => [c, i]));
  const net = {};
  for (const name of Object.keys(models)) {
    net[name] = await ort.InferenceSession.create(models[name], { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    models[name] = null; // 연 뒤에는 원본을 놓아 메모리를 아낌
  }
  const numbers = (data, shape) => new ort.Tensor('float32', data, shape);
  const run = async (name, inputs) => Object.values(await net[name].run(inputs))[0];

  return async (text, style, { speed = 1, seed = 1, lang = 'ko', steps = STEPS } = {}) => {
    const ids = [...`<${lang}>${text}${/[.!?,]$/.test(text) ? '' : '.'}</${lang}>`.normalize('NFKD')].map((c) => place.get(c)).filter((n) => n !== undefined);
    const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
    const text_mask = numbers(new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
    const style_ttl = numbers(style.subarray(0, 50 * 256), STYLE.style_ttl);
    const style_dp = numbers(style.subarray(50 * 256), STYLE.style_dp);
    const seconds = (await run('length', { text_ids, style_dp, text_mask })).data[0] / speed;
    const text_emb = await run('letters', { text_ids, style_ttl, text_mask });
    const frames = Math.ceil((seconds * RATE) / FRAME);
    const latent_mask = numbers(new Float32Array(frames).fill(1), [1, 1, frames]);
    let sound = numbers(noise(WIDE * frames, seed), [1, WIDE, frames]);
    for (let step = 0; step < steps; step += 1) {
      sound = await run('voice', { noisy_latent: sound, text_emb, style_ttl, latent_mask, text_mask, current_step: numbers(new Float32Array([step]), [1]), total_step: numbers(new Float32Array([steps]), [1]) });
    }
    return (await run('wave', { latent: sound })).data.slice(0, Math.floor(seconds * RATE));
  };
}

/** 씨앗이 같으면 늘 같은 잡음 (다시 읽기를 누르면 씨앗을 바꿈) */
export function noise(size, seed) {
  let state = (seed * 2654435761) >>> 0;
  const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Float32Array.from({ length: size }, () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()));
}

/** 목소리 모음(반 정밀도 수) → 목소리 하나 */
export function styleAt(bytes, index) {
  const half = new DataView(bytes.buffer, bytes.byteOffset + index * STYLE_SIZE * 2, STYLE_SIZE * 2);
  return Float32Array.from({ length: STYLE_SIZE }, (_, i) => {
    const v = half.getUint16(i * 2, true);
    const power = (v >> 10) & 31;
    const part = v & 1023;
    return (v & 0x8000 ? -1 : 1) * (power ? (1 + part / 1024) * 2 ** (power - 15) : part * 2 ** -24);
  });
}
