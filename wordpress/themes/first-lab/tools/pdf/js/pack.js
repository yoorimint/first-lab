// 여러 파일을 하나로 묶기 (도구들이 함께 씀)
import { zip } from './office.js';

/** 여러 파일이면 zip 하나로. 낱개(pieces)도 같이 돌려줘서 휴대폰에서는 사진첩·카톡으로 바로 보냄 */
export async function pack(name, files) {
  if (files.length === 1) return [{ name: `${name}_${files[0].name}`, blob: files[0].blob }];
  const entries = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  return [{ name: `${name}.zip`, blob: new Blob([await zip(entries)], { type: 'application/zip' }), note: `파일 ${files.length}개를 한 묶음(zip)으로 담았어요`, pieces: files }];
}

/** 그림 여러 장을 세로로 길게 한 장으로 (카톡으로 보내기 쉽게) */
export async function tall(sheets, type) {
  const height = sheets.reduce((sum, s) => sum + s.height, 0);
  const fit = Math.min(1, 30000 / height, Math.sqrt(16e6 / (sheets[0].width * height)));
  if (fit < 0.4) throw new Error('쪽이 많아 한 장으로 이으면 글자가 안 보여요. 쪽마다 따로 저장해 주세요');
  const all = document.createElement('canvas');
  [all.width, all.height] = [Math.round(sheets[0].width * fit), Math.round(height * fit)];
  const ctx = all.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, all.width, all.height);
  let y = 0;
  for (const s of sheets) { ctx.drawImage(s, 0, y, s.width * fit, s.height * fit); y += s.height * fit; }
  return new Promise((ok, no) => { all.toBlob((blob) => (blob ? ok(blob) : no(new Error('그림을 만들지 못했어요'))), type, 0.9); });
}
