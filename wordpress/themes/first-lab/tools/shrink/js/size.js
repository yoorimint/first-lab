// 크기·용량 셈. 화면 없이 계산만
export const TYPES = { jpg: { mime: 'image/jpeg', name: 'JPG' }, png: { mime: 'image/png', name: 'PNG' }, webp: { mime: 'image/webp', name: 'WebP' } };
export const KB = 1000; // 200KB 를 200,000 으로 볼 때와 204,800 으로 볼 때가 있어 작은 쪽에 맞춤

/** 증명사진 규격. 픽셀은 인화용 300dpi 로 셈한 것 (여권 온라인 신청 413×531 과 같음) */
export const ID_SIZES = {
  p35: { name: '3.5×4.5cm (여권·주민등록증·시험 원서)', width: 413, height: 531 },
  p34: { name: '3×4cm (이력서·자격증)', width: 354, height: 472 },
  p57: { name: '5×7cm', width: 591, height: 827 },
  own: { name: '직접 적기 (픽셀)' },
};
export const DPI = 300;

/** 긴 쪽·가로·비율로 새 크기. 원래보다 키우지는 않음 */
export function resized(width, height, { by = 'keep', to = 0 } = {}) {
  const want = { keep: 1, half: 0.5, width: to / width, height: to / height, long: to / Math.max(width, height) }[by];
  const scale = Math.min(1, want > 0 ? want : 1);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** 저장할 형식. keep: 원래대로 (못 만드는 형식은 JPG, 비치는 그림은 PNG) */
export function typeFor(want, kind, seeThrough) {
  if (want !== 'keep') return want;
  if (TYPES[kind]) return kind;
  return seeThrough ? 'png' : 'jpg';
}

const [LOWEST, FAIR, BEST] = [25, 62, 92];
const FAIR_SHARE = 0.28; // 화질 FAIR 의 용량은 BEST 의 이쯤. 처음 크기를 어림할 때만 씀
const CLOSE = 0.9; // 정한 용량의 이만큼을 채우면 그만 찾음
const TRIES = 4;
/** limit 바이트 안에서 가장 좋은 것 찾기. 큰 사진은 한 번 만드는 데 몇 초가 걸려, 용량을 어림해 적게 만들어 봄
 * encode(width, height, quality) → { size, ... }. fixed: 크기를 줄이면 안 될 때(증명사진)
 * 화질이 FAIR 아래로 내려가기 전에 먼저 크기를 줄임 (작고 또렷한 쪽이 크고 뭉개진 쪽보다 나음) */
export async function fitUnder({ width, height, limit, fixed = false }, encode) {
  let [w, h] = [width, height];
  const top = await encode(w, h, BEST);
  if (top.size <= limit) return { ...top, width: w, height: h, quality: BEST, over: false };
  const shrink = (size) => { const by = Math.min(0.94, Math.max(0.1, Math.sqrt(limit / size) * 0.98)); [w, h] = [Math.max(1, Math.round(w * by)), Math.max(1, Math.round(h * by))]; };
  if (!fixed && top.size * FAIR_SHARE > limit) shrink(top.size * FAIR_SHARE);
  let best = await encode(w, h, FAIR);
  for (let turn = 0; !fixed && best.size > limit && turn < 12 && Math.max(w, h) > 16; turn += 1) { shrink(best.size); best = await encode(w, h, FAIR); }
  // 용량은 화질에 따라 곱으로 늘어나므로 로그로 어림해 사이를 찾음
  const fits = best.size <= limit;
  let [low, high] = fits ? [{ q: FAIR, size: best.size }, { q: BEST, size: best.size / FAIR_SHARE }] : [{ q: LOWEST - 1, size: best.size * FAIR_SHARE }, { q: FAIR, size: best.size }];
  let quality = FAIR;
  let kept = fits ? best : null;
  for (let i = 0; i < TRIES && high.q - low.q > 2 && !(kept?.size > limit * CLOSE); i += 1) {
    const share = Math.log((limit * 0.96) / low.size) / Math.log(high.size / low.size);
    const q = Math.round(Math.min(high.q - 1, Math.max(low.q + 1, low.q + (high.q - low.q) * (Number.isFinite(share) ? share : 0.5))));
    const got = await encode(w, h, q);
    if (got.size <= limit) { [low, kept, quality] = [{ q, size: got.size }, got, q]; } else high = { q, size: got.size };
  }
  if (!kept) { quality = LOWEST; kept = await encode(w, h, LOWEST); }
  return { ...kept, width: w, height: h, quality, over: kept.size > limit };
}

/** '500', '1.5MB', '300 kb' → 바이트. 알 수 없으면 0 */
export function bytesOf(text) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(k|m)?(?:b|b이하)?\s*$/i.exec(String(text).replace(/이하|미만/g, ''));
  if (!m) return 0;
  return Math.round(Number(m[1].replace(',', '.')) * KB * (m[2]?.toLowerCase() === 'm' ? 1000 : 1));
}

/** 증명사진: 원본에서 잘라 낼 네모. x, y 는 0~1 (왼쪽·위쪽부터), zoom 1 이면 꽉 차게 */
export function frame(width, height, ratio, { x = 0.5, y = 0.35, zoom = 1 } = {}) {
  const wide = Math.min(width, height * ratio) / zoom;
  const tall = wide / ratio;
  return { x: (width - wide) * x, y: (height - tall) * y, w: wide, h: tall };
}

/** 받을 이름: 원래 이름에 새 확장자. 겹치면 _2 */
export function names(items) {
  const used = new Set();
  return items.map(({ name, type }) => {
    const stem = name.replace(/\.[^.]{2,5}$/, '') || '사진';
    let out = `${stem}.${type}`;
    for (let n = 2; used.has(out.toLowerCase()); n += 1) out = `${stem}_${n}.${type}`;
    used.add(out.toLowerCase());
    return out;
  });
}
