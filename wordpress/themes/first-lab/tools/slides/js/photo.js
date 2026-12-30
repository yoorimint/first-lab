// 사진 열기와 자르기
const LONGEST = 1600; // 발표 화면에는 이만큼이면 또렷함

/** 사진을 상자에 꽉 차게 자름. spot: 남길 가운데 (0~1) */
export function cropOf({ photo, w, h }) {
  const [box, own] = [w / h, photo.width / photo.height];
  const [sw, sh] = own > box ? [box / own, 1] : [1, own / box];
  const { x = 0.5, y = 0.5 } = photo.spot ?? {};
  const left = Math.min(1 - sw, Math.max(0, x - sw / 2));
  const top = Math.min(1 - sh, Math.max(0, y - sh / 2));
  return { left, top, right: 1 - left - sw, bottom: 1 - top - sh };
}
const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
export const toJpeg = (canvas) => new Promise((ok, no) => { canvas.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a))) : no(new Error('사진이 너무 커서 이 기기에서 못 만들었어요'))), 'image/jpeg', 0.88); });

/** 파일 → { image, bytes(JPG), width, height, name, spot } */
export async function openPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(/hei[cf]/i.test(file.type + file.name) ? '아이폰 전용 형식(HEIC) 사진이라 이 브라우저에서 못 열어요. 화면을 캡처해서 넣어 주세요' : '사진 파일(JPG, PNG)이 아니거나 깨졌어요'); });
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const image = canvasOf(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#fff'; // 비치는 그림은 흰 바탕
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(bitmap, 0, 0, image.width, image.height);
  bitmap.close();
  return { image, bytes: await toJpeg(image), width: image.width, height: image.height, name: file.name ?? '사진', spot: { x: 0.5, y: 0.5 } };
}
/** 그릴 사진 → 보이는 부분만 담은 JPG (PDF 용) */
export function cutOut({ image, part }) {
  const canvas = canvasOf(Math.max(1, Math.round(part[2])), Math.max(1, Math.round(part[3])));
  canvas.getContext('2d').drawImage(image, ...part, 0, 0, canvas.width, canvas.height);
  return toJpeg(canvas);
}
/** 선반에 넣어 둔 것(바이트) → 다시 쓸 사진 */
export async function wake(kept) {
  const bitmap = await createImageBitmap(new Blob([kept.bytes], { type: 'image/jpeg' }));
  const image = canvasOf(kept.width, kept.height);
  image.getContext('2d').drawImage(bitmap, 0, 0);
  bitmap.close();
  return { ...kept, image };
}
