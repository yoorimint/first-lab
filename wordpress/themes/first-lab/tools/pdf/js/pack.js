// 여러 파일을 하나로 묶기 (도구들이 함께 씀)
import { zip } from './office.js';

/** 여러 파일이면 zip 하나로. 낱개(pieces)도 같이 돌려줘서 휴대폰에서는 사진첩·카톡으로 바로 보냄 */
export async function pack(name, files) {
  if (files.length === 1) return [{ name: `${name}_${files[0].name}`, blob: files[0].blob }];
  const entries = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  return [{ name: `${name}.zip`, blob: new Blob([await zip(entries)], { type: 'application/zip' }), note: `파일 ${files.length}개를 압축 파일(zip) 하나로 담았어요`, pieces: files }];
}

const LONGEST = 30000; // 브라우저가 그릴 수 있는 그림 높이
const MOST_PIXELS = 16e6;

/** 쪽 크기들 → 한 장으로 이은 그림의 크기. 그리기 전에 불러서, 안 될 일이면 바로 알림 */
export function tallSize(sizes) {
  const width = Math.max(...sizes.map((s) => s.width));
  const height = sizes.reduce((sum, s) => sum + s.height, 0);
  const fit = Math.min(1, LONGEST / height, Math.sqrt(MOST_PIXELS / (width * height)));
  if (fit < 0.4) throw new Error('쪽이 많아 한 장으로 이으면 글자가 안 보여요. 쪽마다 따로 저장해 주세요');
  return { width: Math.round(width * fit), height: Math.round(height * fit), fit };
}

/** 여러 쪽을 세로로 길게 한 장으로 (카톡으로 보내기 쉽게). draw(i, canvas): 그 쪽을 canvas 에 그림. 한 쪽씩 이어 붙여 메모리를 적게 씀 */
export async function tall(sizes, draw, type, progress) {
  const { width, height, fit } = tallSize(sizes);
  const all = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = all.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  const page = document.createElement('canvas');
  let y = 0;
  for (const [i, size] of sizes.entries()) {
    await draw(i, page);
    ctx.drawImage(page, (width - size.width * fit) / 2, y, size.width * fit, size.height * fit);
    y += size.height * fit;
    progress((i + 1) / sizes.length);
  }
  return new Promise((ok, no) => { all.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림을 만들지 못했어요'))), type, 0.9); });
}
