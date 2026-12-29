// 큰 부품은 쓸 때만 불러온다 (처음 화면은 가볍게). 버전을 올리면 여기 주소만 바꾼다.
const at = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
const once = (load) => { let p; return () => (p ??= load().catch((e) => { p = null; throw e; })); };

const PDFJS = 'pdfjs-6.5.438';
const TESS = 'tesseract-7.0.0';

export const pdfLib = once(() => import(at('pdf-lib-2.11.1/pdf-lib.js')));
export const zipLib = once(() => import(at('fflate-0.8.4/fflate.js')));

export const pdfJs = once(async () => {
  const lib = await import(at(`${PDFJS}/pdf.js`));
  lib.GlobalWorkerOptions.workerSrc = at(`${PDFJS}/pdf.worker.js`);
  return lib;
});

/** 화면용으로 엶. 글꼴이 안 든 한글 PDF·팩스 스캔(JBIG2)·JPEG2000 도 보이게 딸린 파일 주소를 같이 준다 */
export async function openForView(bytes, password) {
  const lib = await pdfJs();
  return lib.getDocument({
    data: bytes.slice(), // pdf.js 가 가져가 버리므로 사본
    password,
    cMapUrl: at(`${PDFJS}/cmaps/`),
    cMapPacked: true,
    standardFontDataUrl: at(`${PDFJS}/fonts/`),
    wasmUrl: at(`${PDFJS}/wasm/`),
    iccUrl: at(`${PDFJS}/iccs/`),
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
}

const qpdfModule = once(() => import(at('qpdf-0.3.1/qpdf.js')));

/** qpdf 명령 한 번. args 안의 IN·OUT 이 파일 자리. 3 = 경고는 있지만 결과는 나옴 */
export async function qpdf(bytes, args) {
  const { default: create } = await qpdfModule();
  const mod = await create({
    locateFile: () => at('qpdf-0.3.1/qpdf.wasm'), noInitialRun: true,
  });
  mod.FS.writeFile('/in.pdf', bytes);
  let code;
  try { code = mod.callMain(args.map((a) => ({ IN: '/in.pdf', OUT: '/out.pdf' }[a] ?? a))); } catch (e) { code = e?.status ?? 2; }
  if (code !== 0 && code !== 3) throw new Error('파일을 처리하지 못했어요');
  return new Uint8Array(mod.FS.readFile('/out.pdf'));
}

export async function ocrWorker(onProgress) {
  const lib = await import(at(`${TESS}/tesseract.js`));
  const create = lib.createWorker ?? lib.default.createWorker;
  return create(['kor', 'eng'], 1, {
    workerPath: at(`${TESS}/worker.js`), corePath: at(`${TESS}/core/tesseract-core-simd-lstm.wasm.js`),
    langPath: at(`${TESS}/lang`), workerBlobURL: false, gzip: true, cacheMethod: 'none', logger: onProgress,
  });
}
