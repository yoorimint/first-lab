# 남이 만든 부품 (고치지 말 것)
| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| Supertonic 3 (3.0.0) | 글자를 목소리로 | OpenRAIL-M (`LICENSE.txt`, 금지된 쓰임은 Attachment A) | huggingface.co/supertone-oss-archive/supertonic-3 (2026년에 개발이 끝나 보관만 됨), 계산 순서는 github.com/supertone-oss-archive/supertonic (MIT) |

- **고친 점**: 크기를 398MB → 69MB 로 줄이고 한국어·영어 글자만 남김. 만드는 법과 까닭은 `supertonic-3.0.0/export.py`.
- 사용 조건 때문에 꼭 둘 것: 허가서 파일, 설명 글의 '#notice'(AI 음성이라고 밝히기·금지된 쓰임), 저장 창의 안내. 검사 `tests/test_voice_tool.mjs`.
- `samples/` 는 이 모델로 만든 목소리 예시. 모델을 돌리는 onnxruntime 은 사진 도구 것, MP3 는 동영상 도구 것을 같이 씀.

줄이면서 잰 것 (한국어 5문장 × 목소리 2, 받아쓰기 AI 로 확인, 12/29):
| 판 | 크기 | 틀린 글자 (332자) | 바탕 잡음 |
|---|---|---|---|
| 원본 | 398MB | 0 | -81dB |
| 4비트 + 7비트 (지금) | 69MB | 0 | -81dB |
| 4비트 + 6비트 | 66MB | 재지 않음 | -64dB |
| 3비트 + 4비트 | 46MB | 절반 넘게 | -27dB |
소리를 다듬는 횟수는 8번 → 5번 (4번부터 치찰음이 거칠어짐).
