// 뒤에서 도는 일꾼: 사진 파일 만들기(JPG·PNG·WebP)와 아이폰 사진(HEIC) 풀기. 부품은 처음 쓸 때만 불러옴
const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
globalThis.window ??= globalThis; // UPNG 가 window 에 자기를 붙임

const once = (load) => { let ready; return () => { ready ??= load().catch((e) => { ready = null; throw e; }); return ready; }; };
const wasm = (path) => ({ noInitialRun: true, locateFile: () => at(path) });
const jpeg = once(async () => (await import('../vendor/jsquash-jpeg-1.6.0/mozjpeg_enc.js')).default(wasm('jsquash-jpeg-1.6.0/mozjpeg_enc.wasm')));
const webp = once(async () => (await import('../vendor/jsquash-webp-1.5.0/webp_enc.js')).default(wasm('jsquash-webp-1.5.0/webp_enc.wasm')));
const oxipng = once(async () => { const m = await import('../vendor/jsquash-oxipng-2.3.0/squoosh_oxipng.js'); await m.default(at('jsquash-oxipng-2.3.0/squoosh_oxipng_bg.wasm')); return m; });
const upng = once(async () => { await import('../vendor/upng-js-2.1.0/UPNG.js'); return globalThis.UPNG; });
const heif = once(async () => (await import('../vendor/libheif-1.23.7/libheif.js')).default(wasm('libheif-1.23.7/libheif.wasm')));

const JPEG = { baseline: false, arithmetic: false, progressive: true, optimize_coding: true, smoothing: 0, color_space: 3, quant_table: 3, trellis_multipass: false, trellis_opt_zero: false, trellis_opt_table: false, trellis_loops: 1, auto_subsample: true, chroma_subsample: 2, separate_chroma_quality: false, chroma_quality: 75 };
const WEBP = { target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 };
/** PNG 는 화질 대신 색 수를 줄임. 90 이상이면 그대로 */
const colors = (quality) => (quality >= 90 ? 0 : quality >= 75 ? 256 : quality >= 60 ? 128 : quality >= 45 ? 64 : 32);

let picture = null; // 지금 만드는 사진 { data, width, height }
const make = {
  jpg: async (quality) => (await jpeg()).encode(picture.data, picture.width, picture.height, { ...JPEG, quality }),
  webp: async (quality) => (await webp()).encode(picture.data, picture.width, picture.height, { ...WEBP, quality }),
  png: async (quality) => {
    const few = colors(quality);
    const data = few ? new Uint8ClampedArray((await upng()).quantize([picture.data.slice().buffer], few).bufs[0]) : picture.data;
    return (await oxipng()).optimise_raw(data, picture.width, picture.height, 1, false, true);
  },
};
const work = {
  hold: ({ data, width, height }) => { picture = { data: new Uint8ClampedArray(data), width, height }; return {}; },
  encode: async ({ type, quality }) => { const bytes = new Uint8Array(await make[type](quality)); return { bytes }; }, // 부품의 기억 공간에서 떼어 냄
  heic: async ({ bytes }) => {
    const { HeifDecoder } = await heif();
    const images = new HeifDecoder().decode(bytes);
    const image = images.find((i) => i.is_primary?.()) ?? images[0];
    if (!image) throw new Error('사진이 없음');
    const [width, height] = [image.get_width(), image.get_height()];
    const data = new Uint8ClampedArray(width * height * 4);
    await new Promise((ok, no) => { image.display({ data, width, height }, (done) => (done ? ok() : no(new Error('풀지 못함')))); });
    for (const i of images) i.free?.();
    return { data, width, height };
  },
};
onmessage = async ({ data: { id, act, ...args } }) => {
  try {
    const got = await work[act](args);
    postMessage({ id, ...got }, Object.values(got).filter((v) => v?.buffer).map((v) => v.buffer));
  } catch (e) { postMessage({ id, failed: String(e?.message ?? e) }); }
};
