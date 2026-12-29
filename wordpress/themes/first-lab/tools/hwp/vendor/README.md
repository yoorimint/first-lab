# 남이 만든 부품 (고치지 말 것)
@rhwp/core 0.8.7 (MIT, 폴더의 LICENSE): 한글 문서(HWP·HWPX)를 읽고 그리고 고친다. `rhwp_bg.wasm` 은 gzip 으로 줄여 넣었고 (11.8MB → 4.4MB) `js/engine.js` 가 풀어 쓴다.
올릴 때는 새 버전 폴더로 넣고 `js/engine.js` 의 주소만 바꾼다. 0.9.x 는 크기가 2.6배라 PDF → 한글 변환이 필요할 때만.
