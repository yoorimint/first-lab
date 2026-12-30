# 남이 만든 부품 (고치지 말 것)
| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| @jitsi/rnnoise-wasm 0.2.1 | 말소리에서 잡음을 덜어 냄 (RNNoise) | 껍데기 Apache-2.0 (`LICENSE`), 속의 RNNoise BSD-3-Clause (`LICENSE-rnnoise`) | github.com/jitsi/rnnoise-wasm, github.com/xiph/rnnoise |

npm 의 `dist/rnnoise.js`·`dist/rnnoise.wasm` 을 그대로 가져옴. 판을 올릴 때는 새 버전 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다.
