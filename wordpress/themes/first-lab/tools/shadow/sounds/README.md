# 준비된 대화의 소리
- 우리 목소리 도구(Supertonic 3, 모델은 OpenRAIL-M)로 만든 AI 음성. 사람 목소리가 아니고, 소개 글에도 그렇게 적음.
- 만드는 법: `node automation/make_shadow_sounds.cjs <사이트 주소>` — `js/lessons.js` 의 글이나 빠르기를 바꾼 대화만 새로 만듦.
- 문장마다 받아쓰기 도구로 다시 들어 보고, 글과 다르면 씨앗을 바꿔 여섯 번까지 다시 만들어 가장 잘 들리는 것을 씀.
- `times.json`: 대화마다 글의 지문(`of`)과 문장의 자리(`at`, 초). 글과 소리가 어긋나면 `tests/test_shadow_tool.mjs` 가 막음.
