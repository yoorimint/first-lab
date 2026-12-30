// 큰 부품은 쓸 때만 불러온다. 버전을 올리면 여기 주소만 바꾼다.
const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
const once = (load) => { let p; return () => (p ??= load().catch((e) => { p = null; throw e; })); };

export const media = once(() => import(at('mediabunny-1.66.8/mediabunny.js')));
export const gifLib = once(() => import(at('gifenc-1.0.3/gifenc.js')));

/** 이 브라우저가 못 만드는 소리는 부품을 더 받아서 만듦 (받은 뒤에는 media 가 저절로 씀) */
const addAac = once(async () => (await import(at('mediabunny-aac-encoder-1.66.8/aac.js'))).registerAacEncoder());
const addMp3 = once(async () => (await import(at('mediabunny-mp3-encoder-1.66.8/mp3.js'))).registerMp3Encoder());
export async function readySound(codec) {
  const { canEncodeAudio } = await media();
  if (!(await canEncodeAudio(codec))) await (codec === 'mp3' ? addMp3() : addAac());
}

/** 영화 파일에 흔한 돌비 소리(AC-3)는 부품을 더 받아야 풀림 */
const addDolby = once(async () => (await import(at('mediabunny-ac3-1.66.8/ac3.js'))).registerAc3Decoder());
export const readyToHear = async (track) => { if (/^e?ac3$/.test(await track.getCodec() ?? '')) await addDolby(); };
