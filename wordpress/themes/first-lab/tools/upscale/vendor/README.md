# 남이 만든 부품 (고치지 말 것)
- Real-ESRGAN 0.2.5 의 작은 모델 (BSD-3-Clause, github.com/xinntao/Real-ESRGAN): `photo` 는 realesr-general-x4v3 과 -wdn- 을 반씩 섞은 것(원저자의 가운데 세기), `drawing` 은 realesr-animevideov3. **고친 점**: ONNX 로 바꾸고 가중치를 fp16 으로 담아 gzip 했다 (`convert.py`).
돌리는 부품(onnxruntime-web)은 `photo/vendor` 의 것을 함께 쓴다.
