// 사진을 조각으로 나누고, 얼마나 키울지 정하는 계산 (화면 없음)
export const TIMES = 4; // 모델이 키우는 배수
export const TILE = 192; // 모델에 넣는 조각의 한 변
export const EDGE = 12; // 조각 둘레에 더 보는 폭. 이음매가 안 보이게
export const CORE = TILE - EDGE * 2;
export const MOST_OUT = 16e6; // 만들 사진의 픽셀. 휴대폰 브라우저가 그릴 수 있는 만큼 (MOST_IN 의 16배를 넘지 않아야 함)
/** 모델에 넣는 픽셀. 그래픽 칩을 못 쓰면 오래 걸려 더 작게 */
export const MOST_IN = { gpu: 1e6, cpu: 0.36e6 };

const fit = (width, height, most) => { const k = Math.min(1, Math.sqrt(most / (width * height))); return { width: Math.max(1, Math.floor(width * k)), height: Math.max(1, Math.floor(height * k)) }; };

/** 원래 크기와 배수 → 모델에 넣을 크기(from)와 만들 크기(to). care: 오래 걸려도 덜 줄여서 넣음
 * shrunk: 커서 줄여 넣음, slower: 꼼꼼히 하면 몇 배 걸리는지(1 이면 이미 꼼꼼함), capped: 고른 배수만큼 못 키움 */
export function planOf(width, height, times, engine, care = false, loose = 1) {
  const tight = loose > 1 ? { width: Math.max(1, Math.round(width / loose)), height: Math.max(1, Math.round(height / loose)) } : { width, height };
  const best = fit(tight.width, tight.height, MOST_IN.gpu);
  const from = care ? best : fit(tight.width, tight.height, MOST_IN[engine]);
  const want = { width: width * times, height: height * times };
  const to = fit(want.width, want.height, MOST_OUT);
  return { from, to, shrunk: from.width < tight.width, slower: (best.width * best.height) / (from.width * from.height), capped: to.width < want.width };
}
/** 처음에 고를 배수: 작은 사진일수록 많이 */
export const startTimes = (width, height) => { const long = Math.max(width, height); return long <= 900 ? 4 : long <= 1800 ? 2 : 1; };

/** 조각의 자리 [{ x, y, w, h }]. 가운데부터 하여 얼굴 같은 중요한 곳이 먼저 보이게 */
export function tilesOf(width, height) {
  const tiles = [];
  for (let y = 0; y < height; y += CORE) for (let x = 0; x < width; x += CORE) tiles.push({ x, y, w: Math.min(CORE, width - x), h: Math.min(CORE, height - y) });
  const far = (t) => Math.hypot(t.x + t.w / 2 - width / 2, t.y + t.h / 2 - height / 2);
  return tiles.sort((a, b) => far(a) - far(b));
}

/** 사진 밖의 자리는 거울처럼 접음. 가장자리 색을 늘이면 다듬은 뒤 줄무늬가 남음 */
export function fold(v, size) { const round = Math.max(1, (size - 1) * 2); const at = ((v % round) + round) % round; return at < size ? at : round - at; }
/** 사진(RGBA) → 모델에 넣을 숫자(빨강·초록·파랑, 0~1) */
export function cutTile({ data, width, height }, { x, y }) {
  const size = TILE * TILE;
  const out = new Float32Array(size * 3);
  for (let j = 0; j < TILE; j += 1) {
    const row = fold(y - EDGE + j, height) * width;
    for (let i = 0; i < TILE; i += 1) {
      const at = (row + fold(x - EDGE + i, width)) * 4;
      for (let c = 0; c < 3; c += 1) out[c * size + j * TILE + i] = data[at + c] / 255;
    }
  }
  return out;
}
/** 모델이 낸 숫자 → 조각 그림(RGBA). 더 본 둘레는 버림 */
export function tileImage(numbers, { w, h }) {
  const side = TILE * TIMES;
  const size = side * side;
  const [wide, tall] = [w * TIMES, h * TIMES];
  const data = new Uint8ClampedArray(wide * tall * 4);
  for (let j = 0; j < tall; j += 1) {
    for (let i = 0; i < wide; i += 1) {
      const from = (j + EDGE * TIMES) * side + i + EDGE * TIMES;
      const to = (j * wide + i) * 4;
      for (let c = 0; c < 3; c += 1) data[to + c] = numbers[c * size + from] * 255;
      data[to + 3] = 255;
    }
  }
  return { data, width: wide, height: tall };
}
/** 그래픽 칩이 엉뚱한 값을 내는 기기가 있어, 첫 조각의 평균 밝기가 넣은 것과 비슷한지 봄 */
export function looksRight(input, output) {
  const mean = (list) => { let sum = 0; for (const v of list) sum += v; return sum / list.length; };
  const gap = Math.abs(mean(input) - mean(output));
  return Number.isFinite(gap) && gap < 0.08;
}
/** 남은 시간 말 */
export function leftSay(seconds) {
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 5) return '곧 끝나요';
  return seconds < 90 ? `약 ${Math.ceil(seconds / 5) * 5}초 남음` : `약 ${Math.round(seconds / 60)}분 남음`;
}
