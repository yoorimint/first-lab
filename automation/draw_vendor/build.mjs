// 순서도·약도 도구(tools/draw)가 쓰는 Excalidraw 부품을 다시 묶음. 판을 올릴 때만 돌림 (서버·배포에서는 안 돌림)
//   mkdir 새폴더 && cd 새폴더 && npm init -y && npm i --ignore-scripts @excalidraw/excalidraw@0.18.1 react@19 react-dom@19 esbuild@0.25 && node node_modules/esbuild/install.js
//   node <저장소>/automation/draw_vendor/build.mjs <새폴더> <저장소>/wordpress/themes/first-lab/tools/draw/vendor/excalidraw-0.18.1
// 고치는 곳은 모두 아래 PATCHES. 새 판에서 그 자리를 못 찾으면 멈춤
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const [from, out] = process.argv.slice(2).map((p) => path.resolve(p));
const { build } = createRequire(`${from}/`)('esbuild');
const pack = path.join(from, 'node_modules/@excalidraw/excalidraw/dist');

const PATCHES = [
  // 한글은 낱말 사이에서만 줄을 바꿈 ('있/나요' 방지)
  [/chunk-.*\.js$/, String.raw`\p{Script=Katakana}\p{Script=Hangul}`, String.raw`\p{Script=Katakana}`],
  // 글꼴을 바깥(esm.sh)에서 받지 않음: 우리 폴더에만 있음
  [/chunk-.*\.js$/, /"ASSETS_FALLBACK_URL", `https:\/\/esm\.sh\/[^\n]*\);/, '"ASSETS_FALLBACK_URL", window.EXCALIDRAW_ASSET_PATH);'],
];
// 글씨를 바꾼 뒤 칸과 폭을 다시 재는 함수를 밖에서도 쓰게 함 (안 재면 뒷글자가 잘림)
PATCHES.push([/dist\/dev\/index\.js$/, /$(?![\s\S])/, '\nexport { redrawTextBoundingBox };\n']);
// 길게 누르거나 오른쪽 단추를 눌러도 그쪽 차림표(일부 영어)를 안 띄움. 하는 일은 모두 우리 단추에 있음
PATCHES.push([/dist\/dev\/index\.js$/, '__publicField(this, "handleCanvasContextMenu", (event) => {', '__publicField(this, "handleCanvasContextMenu", (event) => { event.preventDefault(); return;']);
// 배포용 설정으로. 개발용으로 두면 1분에 한 번 하는 속 검사가 오류를 던져 그때 누른 단추(똑같이 하나 더 등)가 안 먹음. 안 쓰는 바깥 서버 주소도 함께 빠짐
PATCHES.push([/chunk-.*\.js$/, /var define_import_meta_env_default = \{[^\n]*\};/, 'var define_import_meta_env_default = { MODE: "production", DEV: false, PROD: true };']);
const done = new Set();
const patch = {
  name: 'patch',
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /mermaid-to-excalidraw/ }, () => ({ path: 'none', namespace: 'none' })); // 도표 글 변환기(수 MB)는 안 씀
    onResolve({ filter: /^\.\/locales\// }, ({ path: p }) => (/ko-KR|\/en|percentages/.test(p) ? null : { path: 'none', namespace: 'none' }));
    onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export default {}' }));
    onLoad({ filter: /excalidraw\/dist\/dev\/.*\.js$/ }, ({ path: file }) => {
      let contents = fs.readFileSync(file, 'utf8');
      PATCHES.forEach(([where, a, b], i) => { if (where.test(file) && (a instanceof RegExp ? a.test(contents) : contents.includes(a))) { contents = contents.replace(a, () => b); done.add(i); } });
      return { contents };
    });
  },
};

fs.rmSync(out, { recursive: true, force: true });
fs.writeFileSync(path.join(from, 'entry.js'), "export * from '@excalidraw/excalidraw';\nexport { createElement } from 'react';\nexport { createRoot } from 'react-dom/client';\n");
await build({
  entryPoints: { excalidraw: path.join(from, 'entry.js') }, outdir: out, bundle: true, splitting: true, format: 'esm', minify: true, legalComments: 'none',
  conditions: ['development'], define: { 'process.env.NODE_ENV': '"production"', 'process.env.IS_PREACT': '"false"' }, plugins: [patch], absWorkingDir: from, chunkNames: 'part-[hash]',
});
if (done.size !== PATCHES.length) throw new Error(`못 고친 곳: ${PATCHES.filter((_, i) => !done.has(i)).map(([, a]) => a)}`);
fs.copyFileSync(path.join(pack, 'prod/index.css'), path.join(out, 'excalidraw.css'));
fs.copyFileSync(new URL('LICENSE.md', import.meta.url), path.join(out, 'LICENSE.md'));

// 글꼴: 손글씨(라틴 Excalifont + 한글 Xiaolai)와 고딕 하나만. Xiaolai 는 한글이 든 조각과 문장부호 조각만
const js = fs.readdirSync(path.join(pack, 'dev')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(pack, 'dev', f), 'utf8')).join('\n');
const names = new Map([...js.matchAll(/var (Xiaolai_Regular_\w+) = "(\.\/fonts\/[^"]+)"/g)].map(([, name, file]) => [name, file]));
const inRange = (range) => range.split(',').some((r) => { const [a, b = a] = r.trim().replace(/U\+/gi, '').split('-').map((h) => parseInt(h, 16)); return (a <= 0xd7a3 && b >= 0xac00) || (a <= 0x318e && b >= 0x3131) || (a <= 0x303f && b >= 0x3000 && a >= 0x2000); });
const faces = [...js.matchAll(/uri: (Xiaolai_Regular_\w+),\s*descriptors: \{\s*unicodeRange: "([^"]+)"/g)];
const korean = faces.filter(([, , range]) => inRange(range)).map(([, name]) => names.get(name));
if (!korean.length) throw new Error('한글 글꼴 조각을 못 찾음');
const copy = (file) => { const to = path.join(out, file); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(pack, 'prod', file), to); };
for (const file of korean) copy(file.slice(2));
for (const dir of ['Excalifont', 'Nunito', 'Assistant']) for (const file of fs.readdirSync(path.join(pack, 'prod/fonts', dir))) copy(`fonts/${dir}/${file}`);
console.log(`한글 조각 ${korean.length}/${faces.length}개`);
