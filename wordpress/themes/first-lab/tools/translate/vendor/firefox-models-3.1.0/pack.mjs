// 파이어폭스 번역 모델(.zst 네 개)을 한 덩어리로 이어 gzip 하고 10MB 씩 나눔.
// 쓰는 법: node pack.mjs <받은 폴더> → 폴더 안에 en-ko/ ja-en/ zh-en/ 이 있고, 각 폴더에 model.zst lex.zst (srcvocab.zst trgvocab.zst | vocab.zst)
import fs from 'node:fs';
import zlib from 'node:zlib';

const [from] = process.argv.slice(2);
const PIECE = 10_000_000;
const here = new URL('./', import.meta.url);
const info = {};
for (const pair of ['en-ko', 'ja-en', 'zh-en']) {
  const names = ['model', 'lex', 'vocab', 'srcvocab', 'trgvocab'].filter((n) => fs.existsSync(`${from}/${pair}/${n}.zst`));
  const files = names.map((n) => zlib.zstdDecompressSync(fs.readFileSync(`${from}/${pair}/${n}.zst`)));
  const packed = zlib.gzipSync(Buffer.concat(files), { level: 9 });
  const pieces = Math.ceil(packed.length / PIECE);
  for (let i = 0; i < pieces; i++) fs.writeFileSync(new URL(`${pair}-${i}.gz.bin`, here), packed.subarray(i * PIECE, (i + 1) * PIECE));
  info[pair] = { pieces, weight: packed.length, files: Object.fromEntries(names.map((n, i) => [n, files[i].length])) };
}
fs.writeFileSync(new URL('models.json', here), `${JSON.stringify(info, null, 2)}\n`);
console.log(info);
