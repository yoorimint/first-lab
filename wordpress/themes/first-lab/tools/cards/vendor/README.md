# 남이 만든 부품 (고치지 말 것)
| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| MODNet (1.0.0) | 사진에서 사람만 오리기 | Apache-2.0 (`modnet-1.0.0/LICENSE`, 모델도 같은 허가라고 README 에 적혀 있음) | github.com/ZHKKKe/MODNet, ONNX 는 huggingface.co/Xenova/modnet |

- **고친 점**: 가중치만 채널마다 따로 8비트로 바꿔 25.9MB → 6.7MB (받는 크기 6MB). 만드는 법 `modnet-1.0.0/shrink.py`.
  원본과 오린 그림의 차이는 0~255 가운데 평균 0.2. 함께 배포된 8비트 판(6.6MB)은 몸 가운데가 뚫려서 쓰지 않음.
- 모델을 돌리는 onnxruntime 은 사진 도구 것을 같이 씀. 글씨는 구글 폰트(OFL)를 브라우저가 직접 받음.
