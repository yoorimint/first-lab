# 남이 만든 부품 (고치지 말 것)
버전은 폴더 이름에. 올릴 때는 새 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다 (방문자 브라우저가 30일 기억하므로 같은 폴더 덮어쓰기 금지).

| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| SheetJS 0.20.3 | 엑셀(xlsx·xls·xlsb·ods)과 HTML 표 읽기 | Apache-2.0 | cdn.sheetjs.com (git.sheetjs.com/sheetjs/sheetjs) |

만든 법: 읽는 데 쓰는 `read, utils, SSF` 만 남김.
`echo "export { read, utils, SSF } from './xlsx.mjs'" > in.mjs && esbuild in.mjs --bundle --format=esm --minify --target=es2020 --external:fs --external:stream --outfile=xlsx.js`
