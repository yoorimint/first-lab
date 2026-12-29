# 남이 만든 부품 (고치지 말 것)
버전은 폴더 이름에. 올릴 때는 새 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다.

| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| Spleeter 2stems 1.4.0 (Deezer) | 목소리·반주를 가르는 모델 둘 | MIT (모델까지 MIT 라고 원본 paper.md 에 적혀 있음) | github.com/deezer/spleeter |
| signalsmith-stretch 1.3.2 | 빠르기를 두고 키만 바꾸기 | MIT | github.com/Signalsmith-Audio/signalsmith-stretch |

고친 곳: 모델은 ONNX 로 바뀐 것(huggingface csukuangfj/sherpa-onnx-spleeter-2stems)을 `small.py` 로 가중치만 8비트로 줄여 gzip 함 (39MB → 8MB, 품질 차이 0.02dB). stretch 는 `.mjs` → `.js`.
모델을 돌리는 onnxruntime 은 사진 도구, MP3·M4A 만드는 부품은 동영상 도구 것을 같이 쓴다.

`images/sample.mp3`: "Slow Motion Dream" (Steven M Bryant, ft. CSoul, Alex Beroza & Robert Siekawitch), CC BY 3.0, 11초 발췌.
