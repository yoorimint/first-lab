# 남이 만든 부품
| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| 파이어폭스 번역 모델 3.1 (모질라, base-memory) | 영어→한국어, 일본어→영어, 중국어→영어 | MPL-2.0 (`firefox-models-3.1.0/LICENSE`) | github.com/mozilla/translations |
| bergamot-translator 0.6.0 (모질라가 빌드한 것) | 그 모델을 브라우저에서 돌림 | MPL-2.0 (`bergamot-0.6.0/LICENSE`) | github.com/browsermt/bergamot-translator |
| 프리텐다드 1.3.9 Regular | 옮긴 PDF 에 넣는 한글 글꼴 | OFL-1.1 (`pretendard-1.3.9/LICENSE.txt`) | github.com/orioncactus/pretendard |
| OpenCC 글자표 1.4.2 | 중국어 번체 → 간체 | Apache-2.0 (`opencc-data-1.4.2/LICENSE`) | github.com/BYVoid/OpenCC |

- **고친 점**: `bergamot.js` 두 곳 (맨 끝 `export default`, `globalThis`. 파일 안에 적어 둠). 모델·글꼴은 내용은 그대로, gzip 으로 눌러 10MB 씩 나눔 (`firefox-models-3.1.0/pack.mjs`).
- `../images/sample.pdf` 는 우리가 지어낸 가습기 설명서.

고르면서 본 것 (12/30):
- 일본어·중국어는 영어를 거쳐 한국어로 (바로 옮기는 모델이 없음). 설명서는 읽을 만하고 일본어 계약서(甲·乙)는 약함.
- 한국어 → 영어는 뜻이 거꾸로 되는 문장이 나와서 넣지 않음 ("미성년자는 살 수 없습니다" → "Minors cannot be purchased").
- 모두 큰 글자인 문장은 틀리게 옮김 → `js/words.js` 의 calm. 띄어쓰기 버릇 → tidy. 표 머리의 짧은 말 → 낱말표.
- 가끔 영어 문장을 그대로 두고 지나감 → `js/talk.js` 가 문장을 반으로 나눠 다시 옮김.
