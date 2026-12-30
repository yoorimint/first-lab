// 사진 속 얼굴 찾기 (YuNet, OpenCV). 사진은 밖으로 나가지 않음
import { engine } from '../../photo/js/engine.js';

const MODEL = ['mark/vendor/yunet-2023.3.0/face.onnx.gz.bin', 0.2e6];
const SIDE = 640; // 모델이 받는 그림 크기
const STEPS = [8, 16, 32];
const SURE = 0.6;
let loading;

export function faceFinder(progress) {
  loading ??= engine([MODEL], progress).then(({ ort, sessions: [session] }) => ({ ort, session })).catch((e) => { loading = null; throw e; });
  return loading;
}

/** 모델이 낸 숫자 → 얼굴 자리 [{ x, y, w, h, sure }] (640 칸 기준) */
export function facesFrom(out) {
  const found = [];
  for (const step of STEPS) {
    const [cls, obj, box] = ['cls', 'obj', 'bbox'].map((k) => out[`${k}_${step}`].data);
    const across = SIDE / step;
    for (let i = 0; i < cls.length; i += 1) {
      const sure = Math.sqrt(Math.max(0, cls[i]) * Math.max(0, obj[i]));
      if (sure < SURE) continue;
      const [w, h] = [Math.exp(box[i * 4 + 2]) * step, Math.exp(box[i * 4 + 3]) * step];
      found.push({ x: ((i % across) + box[i * 4]) * step - w / 2, y: (Math.floor(i / across) + box[i * 4 + 1]) * step - h / 2, w, h, sure });
    }
  }
  return found;
}

/** 겹친 것은 가장 자신 있는 하나만 */
export function apart(found, most = 0.35) {
  const kept = [];
  for (const f of [...found].sort((a, b) => b.sure - a.sure)) {
    const over = kept.some((k) => {
      const w = Math.min(f.x + f.w, k.x + k.w) - Math.max(f.x, k.x);
      const h = Math.min(f.y + f.h, k.y + k.h) - Math.max(f.y, k.y);
      return w > 0 && h > 0 && (w * h) / Math.min(f.w * f.h, k.w * k.h) > most;
    });
    if (!over) kept.push(f);
  }
  return kept;
}

/** 나눠 볼 자리: 전체 한 번, 큰 사진은 조금씩 겹치게 나눠 한 번 더 (멀리 있는 작은 얼굴) */
export function tilesOf(width, height) {
  const long = Math.max(width, height);
  const tiles = [{ x: 0, y: 0, side: long }];
  if (long < 1000) return tiles;
  const side = long / 2.5;
  const spots = (total) => { const n = Math.max(1, Math.ceil((total - side * 0.2) / (side * 0.8))); return Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i * Math.max(0, total - side)) / (n - 1))); };
  for (const y of spots(height)) for (const x of spots(width)) tiles.push({ x, y, side });
  return tiles;
}

export async function findFaces(source, progress = () => {}) {
  const { ort, session } = await faceFinder();
  const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const found = [];
  const tiles = tilesOf(source.width, source.height);
  for (const [n, { x, y, side }] of tiles.entries()) {
    const scale = SIDE / side;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.drawImage(source, -x * scale, -y * scale, source.width * scale, source.height * scale);
    const { data } = ctx.getImageData(0, 0, SIDE, SIDE);
    const size = SIDE * SIDE;
    const input = new Float32Array(3 * size);
    for (let i = 0; i < size; i += 1) for (let c = 0; c < 3; c += 1) input[c * size + i] = data[i * 4 + 2 - c]; // 파랑·초록·빨강, 0~255 그대로
    const out = await session.run({ input: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]) });
    for (const f of facesFrom(out)) found.push({ x: f.x / scale + x, y: f.y / scale + y, w: f.w / scale, h: f.h / scale, sure: f.sure });
    progress((n + 1) / tiles.length);
  }
  return apart(found);
}
