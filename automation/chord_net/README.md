# 코드 이름의 ♯·♭ 판별기 (tools/chord/js/sign-net.js)

사진 도구의 글자 인식기(PaddleOCR)는 ♯ 를 모르는 글자라 빼먹는다. 뿌리 글자 옆을 30×42 창으로 떠서 '없음·♯·♭'을 가리는 작은 모델(무게 51KB)을 따로 배웠다.

1. 빈 폴더에서 공개 글꼴을 받는다: `npm i @fontsource/{patrick-hand,caveat,kalam,comic-neue,roboto,open-sans,montserrat,lora,merriweather,oswald,roboto-condensed,eb-garamond,noto-music,poppins,pt-serif,arimo,tinos,crimson-text,...}`
2. `CHORD_FONTS=<폴더>/ python render.py 30000 1` (2, 3 도), 검사용 `render.py 400 99`
3. `python train.py 24` → net.json 을 sign-net.js 의 WEIGHTS 로 (step 은 여섯 자리로 줄임)

결과(뮤즈스코어로 찍은 시험 악보 12곡 499개): 붙이기 전 84%, 붙인 뒤 깨끗한 악보 100%, 폭 820점 그림 99.4%, 기울고 어두운 사진 99.4%. 채점은 automation/chord_walk.cjs 의 read.

# 조표 세는 판별기 (tools/chord/js/staff-net.js)

오선 앞머리(음자리표부터 칸의 15배 폭)를 72×48 창으로 떠서 ♭ 7개 ~ ♯ 7개를 가린다. 코드만 보고 키를 어림하면 E 로 시작하고 끝나는 A 키 악보를 E 키로 적었다 (방문자 eunchan).

1. `python key_pages.py <폴더>/p` : 뮤즈스코어로 음악 글꼴 4 × 조표 15 × 3장 (가락은 아무렇게나)
2. `python key_strips.py <폴더>/p 25 <폴더>/set.npz` : 오선마다 흐림·기울기·그늘·낮은 해상도를 섞어 25장씩
3. `python key_train.py <폴더> 14` → net.json 을 staff-net.js 의 WEIGHTS 로 (60KB). 셋째 인자로 글꼴 앞 세 글자(Gon)를 주면 그 글꼴을 빼고 배워 처음 보는 글꼴로 채점: 오선 한 줄에 98.8%

결과: 시험 악보 12곡 × 3가지 그림 36장 모두 맞음 (오선 여러 줄의 의견을 더함).
