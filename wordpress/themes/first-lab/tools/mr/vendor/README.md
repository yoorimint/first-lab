# 남이 만든 부품 (고치지 말 것)
버전은 폴더 이름에. 올릴 때는 새 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다.

| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| SCNet small 1.0.0 | 목소리를 골라내는 모델 | MIT (배운 자료는 연구용 노래 모음 MUSDB18) | 설계 github.com/starrytong/SCNet, 가중치 github.com/ZFTurbo/Music-Source-Separation-Training |
| signalsmith-stretch 1.3.2 | 빠르기를 두고 키만 바꾸기 | MIT | github.com/Signalsmith-Audio/signalsmith-stretch |

고친 곳: SCNet 은 가중치만 가져와 8비트로 줄이고(42MB → 10MB, `export.py`), 계산은 우리가 짠 `scnet.c` 로 함(`build.sh`).
`scnet-relaxed.wasm` 은 새 브라우저용(1.6배쯤 빠름), `scnet-simd.wasm` 은 나머지용. 고를 일은 `js/libs.js` 가 함. stretch 는 `.mjs` → `.js`.
MP3·M4A 만드는 부품은 동영상 도구 것을 같이 쓴다.

한국 노래 15곡(가요를 부른 목소리 + 반주, 25초씩)으로 잰 품질, 가운데 값 dB (12/29):
| 모델 | 목소리 | 반주 | 반주에 남은 목소리 (클수록 깨끗) |
|---|---|---|---|
| Spleeter 2stems (전에 쓰던 것) | 11.9 | 12.9 | 19.7 |
| tsurumeso vocal-remover 6.0.0b4 (11곡만) | 11.2 | 12.2 | 15.5 |
| SCNet small (지금) | 16.0 | 17.0 | 26.4 |
UVR 의 MDX-Net 모델들은 가중치 허가가 적혀 있지 않아 쓰지 않는다.

`images/sample.mp3`: "Slow Motion Dream" (Steven M Bryant, ft. CSoul, Alex Beroza & Robert Siekawitch), CC BY 3.0, 11초 발췌.
