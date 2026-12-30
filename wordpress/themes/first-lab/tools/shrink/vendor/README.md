# 남이 만든 부품 (고치지 말 것)
- @jsquash/jpeg 1.6.0 (Apache-2.0, 속은 mozjpeg), @jsquash/webp 1.5.0 (Apache-2.0, 속은 libwebp), @jsquash/oxipng 2.3.0 (Apache-2.0): 구글 Squoosh 의 사진 압축 부품. npm 의 `codec/` 에서 만드는 쪽만 그대로 가져옴.
- upng-js 2.1.0 (MIT): PNG 색 수 줄이기(`quantize`)만 씀.
- libheif-js 1.23.7 (LGPL-3.0): 아이폰 사진(HEIC) 풀기. npm 의 `libheif-wasm/libheif.js`·`libheif.wasm`. **고친 점**: `libheif.js` 맨 끝에 `export default libheif;` 한 줄을 붙임 (모듈로 부르려고). 원본: https://github.com/catdad-experiments/libheif-js , https://github.com/strukturag/libheif
`js/worker.js` 가 불러 쓴다. 판을 올릴 때는 새 버전 폴더로 넣고 그 파일의 주소만 바꾼다.
