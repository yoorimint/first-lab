# 코드 이름의 ♯·♭ 판별기 (tools/chord/js/sign-net.js)

사진 도구의 글자 인식기(PaddleOCR)는 ♯ 를 모르는 글자라 빼먹는다. 뿌리 글자 옆을 30×42 창으로 떠서 '없음·♯·♭'을 가리는 작은 모델(무게 51KB)을 따로 배웠다.

1. 빈 폴더에서 공개 글꼴을 받는다: `npm i @fontsource/{patrick-hand,caveat,kalam,comic-neue,roboto,open-sans,montserrat,lora,merriweather,oswald,roboto-condensed,eb-garamond,noto-music,poppins,pt-serif,arimo,tinos,crimson-text,...}`
2. `CHORD_FONTS=<폴더>/ python render.py 30000 1` (2, 3 도), 검사용 `render.py 400 99`
3. `python train.py 24` → net.json 을 sign-net.js 의 WEIGHTS 로 (step 은 여섯 자리로 줄임)

결과(뮤즈스코어로 찍은 시험 악보 12곡 499개): 붙이기 전 84%, 붙인 뒤 깨끗한 악보 100%, 폭 820점 그림 99.4%, 기울고 어두운 사진 98.2%. 채점은 automation/chord_walk.cjs 의 read.
