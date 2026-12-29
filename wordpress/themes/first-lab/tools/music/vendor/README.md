# 남이 만든 부품 (고치지 말 것)
- basic-pitch 0.4.0 (스포티파이, Apache-2.0): 소리에서 음을 찾는 모델. `listen.onnx.gz.bin` 은 파이썬 꾸러미의 `nmp.onnx` 를 gzip 만 한 것.
- abcjs 6.7.3 (MIT): 악보를 그림. `abcjs.js` 는 npm 의 `dist/abcjs-basic-min.js`.
- 모델은 사진 도구의 onnxruntime 으로 돌린다 (`js/libs.js`). 판을 올릴 때는 새 버전 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다.
- 예시 녹음(`images/sample.m4a`): 저작권이 끝난 '엘리제를 위하여'를 FluidR3 음색(MIT)으로 만든 소리.
