# 남이 만든 부품 (고치지 말 것)
버전은 폴더 이름에. 올릴 때는 새 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다 (방문자 브라우저가 30일 기억하므로 같은 폴더 덮어쓰기 금지).

| 부품 | 하는 일 | 허가 |
|---|---|---|
| @cantoo/pdf-lib | PDF 만들기·고치기 | MIT |
| pdfjs-dist (legacy) | 화면에 그리기, 글자·사진 읽기 | Apache-2.0 (글꼴·wasm 은 폴더의 LICENSE_*) |
| @neslinesli93/qpdf-wasm | 암호 걸기·풀기, 깨진 파일 고치기 | ISC, qpdf 는 Apache-2.0 |
| fflate | zip·docx·xlsx·pptx 묶기 | MIT |
| tesseract.js + kor·eng best_int | 사진 속 글자 읽기 | Apache-2.0 |

고친 곳: `sourceMappingURL` 줄 뺌, `.mjs` → `.js` (서버가 .mjs 를 스크립트로 안 줌), qpdf.js 끝에 `export default Module;`.
