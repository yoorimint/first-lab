# 남이 만든 부품 (고치지 말 것)
버전은 폴더 이름에. 올릴 때는 새 폴더로 넣고 `js/libs.js` 의 주소만 바꾼다 (방문자 브라우저가 30일 기억하므로 같은 폴더 덮어쓰기 금지).

| 부품 | 하는 일 | 허가 | 원본 |
|---|---|---|---|
| mediabunny | 영상 읽기·쓰기 (바꾸는 일은 브라우저 안의 WebCodecs) | MPL-2.0 | github.com/Vanilagy/mediabunny |
| @mediabunny/aac-encoder | AAC 를 못 만드는 브라우저에서 소리 만들기 | MPL-2.0, FFmpeg 은 LGPL-2.1 | 〃 packages/aac-encoder |
| @mediabunny/mp3-encoder | MP3 만들기 | MPL-2.0, LAME 은 LGPL | 〃 packages/mp3-encoder |
| @mediabunny/ac3 | 돌비(AC-3·E-AC-3) 소리 풀기 | MPL-2.0, FFmpeg 은 LGPL-2.1 | 〃 packages/ac3 |
| opencore-amr | 옛 휴대폰 녹음(AMR·AWB) 풀기. `build.sh` 로 직접 만든 wasm (푸는 부분만) | Apache-2.0 | sourceforge.net/projects/opencore-amr 0.1.6 |
| gifenc | GIF 만들기 | MIT | github.com/mattdesl/gifenc |

고친 곳: `.mjs` → `.js` (서버가 .mjs 를 스크립트로 안 줌), encoder·ac3 의 `from"mediabunny"` 를 옆 폴더 주소로, gifenc 의 `sourceMappingURL` 줄 뺌.
