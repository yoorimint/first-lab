# 남이 만든 부품 (고치지 말 것)
- onnxruntime-web 1.31.1 (MIT): 글자 인식 모델을 브라우저에서 돌린다. `ort.js` 는 npm 의 `ort.wasm.bundle.min.mjs`, `ort.wasm.gz.bin` 은 그 짝 wasm 을 gzip 한 것. `ort.webgpu.js`(`ort.webgpu.bundle.min.mjs`)와 `ort.webgpu.wasm.gz.bin`(asyncify)은 그래픽 칩으로 돌릴 때 쓴다.
- PaddleOCR 5.0.0 모델 (Apache-2.0): `find` 는 PP-OCRv6 tiny 글자 자리 찾기, `read-korean` 은 korean PP-OCRv5 mobile 글자 읽기, `korean.txt` 는 글자 목록. **고친 점**: 가중치를 fp16 으로 줄여 담고 gzip 했다 (`shrink.py`).
`js/engine.js` 가 풀어 쓴다. 판을 올릴 때는 새 버전 폴더로 넣고 `js/ocr.js` 의 주소만 바꾼다.
