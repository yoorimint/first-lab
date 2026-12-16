# 매일 글쓰기 (예약 세션용 작업 지시서)

Claude 예약 작업으로 시작되는 세션이 이 문서대로 **새 글 1편**을 써서 올리고, 갱신할 글이 있으면 (하루 1개까지) 고친다.
실행은 사이트 서버가 시킨다: 설정의 "글 작성 시각"마다 1번, "지금 글 1개 만들기" 버튼, 연속 작성 중에는 한 편 끝날 때마다 1번 (`bot/routine.py`, API 봇 방식이면 서버 안에서 `bot/api_writer.py`).
그래서 실행 1번 = 새 글 1편이다 (하루에 여러 번 실행될 수 있음).
이 문서를 고치면 다음 실행부터 바로 반영된다 (예약 작업은 "이 문서를 따르라"고만 한다).

새 글이 실패하면 아무것도 올리지 말고 넘어간다 (월정액 방식에는 API 예비 봇이 없다).
갱신은 예비가 없다 (실패하면 다음 날 서버가 다시 고름).

## 실행 순서 (한 번 실행에 **무거운 일 1개만** — 사용량을 넘기지 않게, 남은 일은 다음 실행이 함)
1. 준비(0단계)와 `/next` 받기(1단계 첫 줄). 실행 메시지가 `maintenance-check` 면 `automation/maintenance.md` 대로 하고 끝.
   실행 메시지가 `slot-N`(동시 실행 칸 번호)이면 `/next` 주소에 `?slot=N` 을 붙여 받고(후보를 칸마다 나눠 줌, 2번 칸은 곁일 없이 새 글만), 끝 표시 done 파일에 `"slot": N` 을 넣는다.
2. 급한 일: `deploy_alert` → `patch_problems` (1단계 설명). 있으면 그것을 하고 3번으로.
3. 무거운 일 — 위에서부터 **처음 해당하는 1개만** (서버가 날마다 돌아가며 하나만 내놓음, first-lab-api.php `firstlab_api_heavy_turn`):
   ① `held_drafts` 첫 글 고치기(5-1) ② `plus_target` 색인 안 된 공개 글 +@(6-1) ③ `review_target` 대기 글 검수(1단계) ④ `calc_yearly` 3건까지(4-2) ⑤ 새 글 1편(1~5단계)
4. 가벼운 일(사용량이 남으면): `image_checks`(5-2), `refresh_target`(6).
5. 건너뛴 후보 skip 파일은 새 글을 안 써도 올린다.
6. 끝에 `wordpress/queue/done-<날짜시각>.json` = `{"type": "run_done", "summary": "<이번에 한 일 한 줄>"}` 을 **항상** 만들고 (`slot-N` 실행이면 이름 끝에 `-s<N>` 을 붙이고 JSON 에 `"slot": N` — 동시 실행끼리 파일 이름이 겹치지 않게, skip 파일도 같은 규칙) (서버가 이걸 보고 다음 실행을 시작 — 없으면 60분을 기다림), **검사 1번 → 커밋 1개 → push 1번** (5단계 명령). 단계마다 따로 push 하지 않는다 (다음 실행과 겹침).
- 사용량: 새 글 1편에 웹 검색·열람 합계 40번 안쪽 (상위 글 3~5개, 사실 조사 10번, 하위 검수 15번, 보강 10번).

## API 봇 실행 (환경 변수 `FIRSTLAB_LOCAL` 이 있을 때만 — 설정 '글 작성 방식: API 봇', `bot/api_writer.py`)
서버 안에서 같은 지시서로 돈다. 0단계 git 명령은 하지 않고(서버가 최신 main 위에 아직 main 에 안 들어간 앞 실행 결과까지 쌓아 둠) `/next` 의 `write_mode` 는 `"bot"` 이어야 한다. 그 밖의 다른 점은 아래뿐:

`FIRSTLAB_LOCAL=push` (보통): 저장소를 고치는 일까지 이 문서 그대로 **다 한다** (`deploy_alert`·대기 글 검수·`calc_yearly`·새 계산기·검사 코드).
- 5단계 검사는 돌리되 **커밋·push 는 하지 않는다** — 바뀐 파일을 작업 폴더에 그대로 두면 세션이 끝난 뒤 서버가 최신 main 위에 합쳐 같은 검사를 돌리고, 통과하면 새 queue 파일은 바로 같은 관문으로 올리고 저장소 수정은 GitHub Actions 가 같은 검사를 한 번 더 한 뒤 main 에 올린다 (안 되면 저장소 수정은 안 올라가고 다음 실행이 다시).
- `deploy_alert` 검사는 `useradd·runuser` 없이 `python3 -B -m unittest discover -s tests && node tests/test_calculators.mjs` (이미 root 가 아님).
- 올라가는 파일: `wordpress/queue`·`patches.json`·계산기·`wordpress/pages`, `automation` 검수 기록(reviewed.txt·common-errors.md·review-only-log.md·quality-log.csv·error_types.json·`*_check.py`), `bot/`·`tests/`. 그 밖(지시서·server/ 등)은 바꿔도 빠진다.

`FIRSTLAB_LOCAL=1` (GitHub 반영이 연속으로 실패해 서버가 하루 쉬는 중이거나, 앞 실행 결과가 최신 main 과 충돌 — 봇 기록에 이유):
- 5단계 검사·커밋·push 는 하지 않는다.
- 결과는 `wordpress/queue/` 의 **새 파일**로만 낸다 (끝 표시 done 파일 포함) — 세션이 끝나면 서버가 새 파일만 가져가 같은 관문으로 올린다.
- 저장소 파일을 바꿔야 하는 일은 건너뛰고 다음 일로: `deploy_alert`, `review_target`(patches.json), `calc_yearly`, 새 계산기·`calc:` 줄, 검사 코드 수정, 이유가 '계산기 독립 검수 전'인 보류 글. 새 계산기가 있어야 하는 후보는 skip 파일에 넣지 말고 다음 후보로.

## 0. 준비
- 저장소 루트에서 작업한다. 최신 main 을 받는다: `git fetch origin main && git checkout -B daily-writer origin/main`
- 환경 변수 `FIRSTLAB_API_TOKEN` 이 없으면 글을 쓰지 말고 "토큰 없음"으로 끝낸다.
- 스크래치 폴더(작업 파일)는 저장소 밖에 둔다.

## 1. 글감 고르기
- **바뀌는 제도 먼저**: 1단계 응답의 `law_changes`(우리 글의 근거 법령 중 곧 시행될 개정)가 있으면 첫 항목을 글감으로 한다 — "○○년 ○월부터 바뀌는 ○○" 처럼 시행일과 바뀌는 내용을 `python3 -m bot.lawtext <법령명> <제N조>` 로 원문 확인해 쓰고, 큐 JSON 에 `"law_change": "<항목의 key>"` 를 넣는다. 항목의 `articles`(바뀌는 조문)를 먼저 보고, 다룰 만한 내용이 없는 개정(용어 정리·내부 절차 등)이면 건너뛰고 skip 파일의 `"law_changes": ["<key>"]` 에 넣는다 (다시 안 나옴).
- **새로 생긴 혜택 다음**: `law_changes` 가 없으면 `new_benefits`(정부24에 새로 등록된 전국·광역 혜택, 아직 검색량이 없어도 먼저 씀)의 첫 항목을 글감으로 한다 — `url`(정부24 상세)과 소관 기관 원문으로 대상·금액·신청 기간을 확인해 쓰고, `scope` 가 지역 한정이면 제목·첫 문단에 그 지역을 밝힌다. 큐 JSON 에 `"new_benefit": "<key>"` 를 넣는다. 글로 쓸 만하지 않으면 skip 파일의 `"new_benefits": ["<key>"]` 에 넣는다.
- **새 사업·정책 그다음**: 둘 다 없으면 `new_policies`(정책브리핑 보도자료 중 개인 지원·제도 후보)의 첫 항목 — `url` 보도자료 원문과 소관 부처 공고로 대상·금액·신청 기간을 확인해 쓰고(보도자료에 없는 숫자는 쓰지 않음), 지역 한정이면 제목·첫 문단에 지역을 밝힌다. 큐 JSON 에 `"new_policy": "<key>"`. 개인에게 해당 없거나 쓸 내용이 없으면 skip 파일의 `"new_policies": ["<key>"]`.
- **새 법 그다음**: 셋 다 없으면 `new_laws`(아직 우리 글이 안 다룬 분야의 2~8주 뒤 시행 법령, `reason` 은 법제처 개정 이유)의 첫 항목 — `python3 -m bot.lawtext <법령명> <제N조>` 로 바뀌는 조문 원문을 확인해 "○월 ○일부터 ○○" 로 쓴다. 금액·대상을 정하는 시행령이 아직 없으면 정해진 것과 안 정해진 것을 나눠 쓴다. 큐 JSON 에 `"new_law": "<key>"`. 기관 운영·명칭 정비처럼 개인에게 닿지 않으면 skip 파일의 `"new_laws": ["<key>"]`.
- **혜택 글은 정부24 원문부터**: 정부24에 있는 혜택이면 `python3 -m bot.benefit_detail <서비스ID 또는 정부24 주소>` 로 공식 원문(지원대상·선정기준·지원내용·신청방법·구비서류·문의처·법령·대상 나이)을 읽고 쓴다. 문의처 번호·금액·나이는 이 원문 그대로, 원문에 없는 번호는 쓰지 않는다. 근거(review urls)에 `https://www.gov.kr/portal/rcvfvrSvc/dtlEx/<서비스ID>` 를 달면 서버 근거 대조가 이 원문으로 숫자를 맞춰 본다 (11/6 #872 문의처 번호가 원문과 달랐음).
- **들어가야 하는 공식 사이트**는 이름과 주소를 같이 쓴다 (예: `위택스(wetax.go.kr)`). 본문에 `<a>` 를 넣지 않는다 — 서버가 주소를 열어 보고 열리는 공식 주소만 화면에서 링크로 바꾼다 (bot/official_links.py).
- **금리·환율·물가 예시**: 대출·이자·예금·적금·환율·물가 글의 예시 값은 1단계 응답의 `rates`(한국은행 최신 기준금리·은행 평균 대출금리·정기예금·정기적금 금리·원/달러 환율·소비자물가지수와 전년 대비 상승률 `yoy`, 날짜 포함)를 쓰고 그 기준 날짜를 글에 적는다.
```
curl -s -H "X-Firstlab-Token: $FIRSTLAB_API_TOKEN" https://first-lab.kr/wp-json/firstlab/v1/next
```
- 응답의 `write_mode` 가 `"direct"` 가 아니면(설정 페이지에서 "API 봇" 선택 — 서버가 같은 지시서로 씀) 글을 쓰지 말고 "봇 방식이라 쉼"으로 끝낸다 (API 봇 실행은 반대로 `"bot"` 이어야 함).
- **배포가 막혔으면 그것부터**: 응답의 `deploy_alert` 가 있으면 GitHub 검사와 같게 root 가 아닌 사용자로 `useradd -M ci 2>/dev/null; runuser -u ci -- env HOME=/tmp python3 -B -m unittest discover -s tests && node tests/test_calculators.mjs` 를 돌려 (root 로는 권한 문제가 안 보임) 실패한 검사를 고쳐(대개 지난 실행이 올린 파일) 커밋·main 에 올리고, 그 뒤에 아래를 한다. 못 고치면 보고 첫 줄에 "배포 막힘: <실패한 검사>". 검사가 모두 통과하면 GitHub 쪽 문제(결제·한도 등)라 고칠 것이 없다 — 보고 첫 줄 "배포 막힘: GitHub 쪽(검사 통과)" 만 쓰고 바로 다음 일.
- **고친 내용이 안 들어간 글**: 응답의 `patch_problems` 가 있으면 첫 항목의 글(글 번호)을 `python3 automation/unreviewed.py <번호>` 로 받아, 그 문구를 고친 본문으로 6단계 갱신 파일(`refresh`, `base_modified` 는 응답 대신 받은 글의 값)을 올린다.
- **대기 글 검수** (`review_target` 이 있고 실행 순서상 차례일 때 — 새 글은 안 씀):
  0. 그 글 번호가 저장소 `automation/reviewed.txt` 에 이미 있으면 앞 실행이 끝낸 것 — 검수하지 말고 다음 무거운 일로.
     **단 `review_target.kind` 가 `"prepublish"`(공개 직전 재검수)면 reviewed.txt 에 있어도 검수한다** — 곧 공개될 글을 오늘 공식 자료로 다시 본다 (쓴 뒤 바뀐 금액·요율·신청 방법, 해가 바뀐 값). 같은 글의 `reviewdone-<post_id>-<오늘 날짜>…` 파일이 이미 저장소에 있으면 앞 실행이 끝낸 것
  1. `python3 automation/unreviewed.py <post_id>` 로 본문 받기 (`/tmp/firstlab-review/post-<id>.json`)
  2. `automation/review-prompt.md` 의 `---` 아래 지시문에 그 파일 경로와 오늘 날짜를 넣어 하위 에이전트 1개에게 검수 (모델 지정 안 함)
  3. 검수자가 '틀림'이라 한 곳은 근거 원문을 **내가 직접 열어** 확인한 뒤에만 고친다. 못 열면 '○○에서 확인하세요'로 완화. 공식 페이지에서 확인된 숫자는 지우지 않는다 (도구가 막음)
  4. 패치 목록 JSON: `[{"type": <automation/error_types.json 의 유형 하나>, "why": "근거 한 줄", "find": "본문에 딱 한 번 있는 문구", "replace_paragraph": "그 문단(p·li·tr) 안쪽 전체", "tag": "p|li|tr", "prevention": "check:<검사 이름> 또는 review_only:<코드로 못 막는 이유>"}]` (제목은 `{"type", "why", "set_title", "prevention"}`)
     - prevention 필수 (재발 방지 없이 고치지 않는다): 이 오류를 다음부터 잡는 검사 이름(`bot/condition_gate.py`·`review_gate.py` 의 함수) — 기존 검사가 못 잡았으면 검사를 고치고 이 글을 테스트 사례로 넣은 뒤 그 이름. 사실 자체가 틀린 것(wrong_fact·outdated·missing_condition)만 review_only 가능 — apply_review 가 검사함
  5. `python3 automation/apply_review.py <post_id> "<제목>" <패치.json>` (고칠 곳이 없으면 패치 파일 없이) — 오류가 나오면 그 문구대로 패치를 고쳐 다시
  6. `wordpress/queue/reviewdone-<post_id>-<YYYYMMDD-HHMM>.json` = `{"type": "review_done", "post_id": <id>, "title": "<제목>", "patches": <고친 곳 수>}` (공개 직전 재검수면 `"prepublish": true` 도 — 서버가 그 글을 먼저 공개)
  7. 커밋에 `wordpress/queue wordpress/patches.json automation/reviewed.txt automation/common-errors.md automation/review-only-log.md` (검사를 고쳤으면 `bot/ tests/` 도) 를 **모두** 넣는다 (빠지면 같은 글을 매번 다시 검수함)
- `candidates` 는 점수순 후보다. 위에서부터 보고 아래에 해당하면 건너뛴다:
  - 날마다 값이 바뀌는 시세·가격(예: 오늘의 금 시세, 농산물 가격) — 글이 금방 틀린 정보가 됨
  - 특정 회사·브랜드 상품 비교, 추천·순위·이벤트, 의료·건강 진단, 정치·종교
  - `recent_posts` 에 이미 같은 주제(앞뒤 수식어만 다른 것)가 있는 키워드
- 처음으로 통과한 후보 1개를 고른다. 후보 키워드(`keyword`)는 띄어쓰기 없는 원문 그대로 쓴다.
- 이 쪽 후보를 **다 건너뛰었고** `candidates_more` 가 true 면 같은 주소에 `?page=2`(그다음 `?page=3`, `slot` 이 있으면 함께)를 붙여 다음 40개를 받아 같은 기준으로 고른다 (40개가 모두 업체·상품이라 새 글 없이 끝나는 일 막기, 11/6). 3쪽까지 없으면 skip 파일만 올리고 끝낸다.
- 바뀌는 제도·새 혜택 글의 `keyword` 는 독자가 검색할 말을 띄어쓰기 없이 (예: `2027최저임금`, `청년미래적금신청`). 같은 주제 글이 이미 있어 서버가 건너뛰어도 그 제도·혜택은 다시 안 나온다.
- 위 기준으로 **건너뛴 후보**는 다시 안 뜨게 기록한다 (`recent_posts` 와 겹쳐서 건너뛴 것은 제외. 서버가 이미 막음):
  `wordpress/queue/skip-<날짜>-<시각>.json` = `{"type": "skip", "keywords": [{"keyword": "<원문>", "why": "<이유 한 줄>", "brand": "<특정 브랜드·회사 상품이면 그 이름, 예: SBI저축은행>"}], "law_changes": [], "new_benefits": []}` (brand 를 적으면 그 브랜드가 든 다른 후보도 서버가 한 번에 뺀다)
  새 글을 안 써도(검수·보류 수정만 한 실행이라도) 올린다. 건너뛴 게 없으면 만들지 않는다.

## 2. 쓰기 규칙 불러오기
봇과 같은 작가·검수 규칙을 쓴다 (저장소의 코드가 기준):
```
python3 - <<'EOF'
from bot.writer import SYSTEM_PROMPT, build_prompt
from bot.factcheck import SYSTEM as REVIEW
# keyword, persona, target_length, extra_prompt 는 1단계 응답 값으로 채운다
print(SYSTEM_PROMPT); print(build_prompt(KEYWORD, TARGET_LENGTH, EXTRA_PROMPT, persona=PERSONA)); print(REVIEW)
EOF
```
작가 규칙(`SYSTEM_PROMPT` + `build_prompt`)대로 쓰고, 검수 규칙(`REVIEW`)으로 스스로 점검한다.

## 3. 조사
- **상위 글 분석 (먼저)**: `python3 automation/naver_top.py "<키워드>" > 상위글.txt` 로 **네이버** 블로그 탭·통합검색 상위 글을 열어(운영자 11/11 승인, 글마다 웹 검색 1번으로 셈) **다루는 질문·목차만** 메모한다. 안 열리면 WebSearch 로 상위 글 5~10개.
  사실·숫자는 여기서 가져오지 않는다 (틀리거나 낡은 경우가 많음). 문장도 옮기지 않는다 — 서버가 serp 의 상위 글을 다시 열어 같은 문장이 한 글과 3개 이상이면 초안 보류 (serp_gate.copied).
  우리 글은 이 질문들을 모두 다루고, 상위 글에 없는 것(계산 예시·계산기·상황별 판단·최신 개정 반영)을 하나 이상 더한다.
  5단계 JSON 에 `"serp": {"urls": [열어 본 상위 글 주소, 서로 다른 사이트 3곳 이상], "questions": [그 글들이 다루는 질문 3개 이상], "added": [{"type": "@계산예시|@상황판단|@최신개정|@조회방법|@계산기", "text": "상위 글에 없는데 더한 것 한 줄"}]}` — 서버가 질문을 본문이 다 다뤘는지, 더한 것이 본문에 정말 있는지 확인하고, 없으면 초안 보류 (bot/serp_gate.py). 검색이 안 되면 `{"unavailable": "이유"}`.
- 사실 조사: WebSearch·WebFetch 합쳐 10번 안팎. 공식 출처(정부·공공기관·해당 기관 공식 사이트) 먼저.
- 공식 값과 블로그 값이 다르면 공식 값을 쓴다. 확인 못 한 것은 단정하지 않거나 뺀다.
- **근거 장부**를 만든다: 글에 쓸 수치·기준·조건·절차 하나하나를 스크래치 폴더 `claims.json` 에 적는다.
  `[{"claim": "글에 쓸 문장(요지)", "url": "확인한 페이지 주소", "quote": "그 페이지의 해당 원문 그대로"}]`
  원문을 못 찾은 주장은 장부에 넣지 말고 글에서도 단정하지 않는다.

## 4. 작성
- 쓰기 전에 `automation/common-errors.md` 를 읽는다 — 지금까지 외부 검수에서 실제로 틀린 유형과 예. 같은 유형을 내지 않게 쓴다.
- 출력 형식은 작가 규칙의 JSON 그대로 (title, excerpt, content_html, tags, category, images 1개 = 대표 사진 장면).
- 계산 예시는 Python 으로 계산해서 그 결과를 그대로 쓴다. 표의 합계는 항목 합과 같아야 한다.
- **우리 컨셉 (운영자 11/10 '최소 90점, 이 수준 기억해라')**: 어려운 법·제도를 쉬운 말로, 정확하게. 모양은 기준 글 `automation/plain-example-1419.html` 그대로 —
  첫 문단 = '한눈에 보기' 상자(첫 줄 답·검색어 포함 → 둘째 줄 짧은 도입 → ✔ 줄 2~4개, 줄마다 18자 안팎, `<br>`로 나눔), 문단마다 문장 2개까지, 어려운 규칙은 예시 먼저,
  용어는 처음 한 번 쉬운 말로 풀고 그 뒤엔 용어 그대로(검색어), 법 이름·조항은 본문 대신 각 절 끝 `<p class="fl-basis">근거: …</p>`,
  자주 묻는 질문 앞에 `<p><strong>이런 건 꼭 확인하세요</strong></p>`+목록과 `<p><strong>한 줄 정리:</strong> …</p>`. 상자 내용을 바로 아래에서 되풀이하지 않는다.
  자세한 기준: `automation/plain-prompt.md` 의 Standard·Rules. 쓴 뒤 스스로 휴대폰으로 읽는 편집자처럼 점수를 매겨 90 미만이면 고친다.
  새 글·갱신·보류 수정 본문은 올리기 전에 `python3 automation/plain_check.py --style 본문.html` 이 "통과"여야 한다 (서버 관문·갱신·공개 직전이 같은 잣대로 막음).
- 읽기 쉽게: 목록 항목 200자·문단 300자·문장 100자 이하, 법 조문 괄호는 한 곳에 1개까지 (넘으면 관문이 막음). 예외·조건은 문장 뒤에 잇지 말고 '다만 …' 짧은 문장이나 하위 항목으로 따로.
- 내부 링크: 1단계 응답 `recent_posts` 중 `url` 이 있는(발행된) 글이 본문과 실제로 관련 있으면, 관련 문장 안에
  `<a href="<url>">자연스러운 문구</a>` 로 1~3개 건다. 관련 없으면 걸지 않는다. 목록에 없는 주소·외부 사이트 주소는 서버가 링크를 지운다.
- 다 쓰면 숫자 일치를 확인한다:
```
python3 -c "import json;from bot.writer import parse_article,align_with_body;a=parse_article(open('ARTICLE.json').read());print(align_with_body(a))"
```
  출력이 `[]` 이어야 한다.

## 4-1. 독립 검수 (쓴 사람이 아닌 새 눈으로)
글을 쓴 세션은 자기가 믿게 된 틀린 내용을 못 본다. 그래서 **글 내용을 모르는 하위 에이전트**(Agent/Task 도구)에게 검수를 맡긴다.
- 하위 에이전트에게는 **글 JSON 파일 경로, `automation/review-checklist.md`(검수 확인표 — 그대로 따름), `automation/common-errors.md`(실제로 자주 틀린 유형·원인·예), 아래 지시만** 준다. 내 근거 장부(`claims.json`)·판단·요약은 주지 않는다
  (내가 본 자료만 다시 확인하면 그 자료가 틀렸거나 낡았을 때 못 잡는다 — 실제로 개정 전 안내 페이지를 따른 오류가 있었음).
- 지시 내용: **`automation/review-prompt.md` 의 `---` 아래 지시문 그대로** (외부 검수와 같은 지시 — 11/6 운영자 '품질 1개 미만': 외부 검수가 이 단계 뒤에도 글당 1.6곳을 더 찾았음, 그중 74%가 빠진 조건·예외). `{FILES}` 자리에 글 JSON 경로, 오늘 날짜를 넣고 끝에 한 줄을 더한다:
  "Also list EVERY claim you checked as 맞음 with the official URL you opened (one line each) — the writer builds the review record from it."
  계산기를 새로 만들거나 고쳤으면 `automation/review-prompt.md` 의 계산기 항목대로 `defs·data·tests/<id>` 도 검수시킨다. 틀림이 없으면 `automation/reviewed.txt` 에 `calc:<id>` 줄을 더한다 — 이 줄이 없으면 서버가 계산기 페이지를 비공개로 두고 그 계산기를 넣은 글을 보류한다.
- **조문 단서 확인표**: 검수 기록을 넣은 뒤 `python3 -m bot.provisos ARTICLE.json` — 글이 근거로 단 조문마다 단서·예외 문장(다만·제외·에도 불구하고)을 번호로 보여 준다. 하나씩 글과 맞춰, 글에 있어야 할 예외면 본문에 넣고 검수 기록에 `"<조문> 단서N 반영 — 본문 어디"`, 이 글과 관계없으면 `"<조문> 단서N 해당 없음 — 이유"` 항목을 넣는다 (서버 관문이 같은 번호로 확인 — 없으면 보류).
- 검수 기록(`review`)은 이 결과로 만든다 (주소도 검수자가 연 공식 주소). 법령(law.go.kr)이 근거인 주장은 `claim` 끝에 `(고용보험법 제46조)` 처럼 조문을 적는다 — 서버가 그 조문의 예외·개정을 찾아 준다 (없으면 관문 보류). 뽑은 주장을 **전부** 넣는다 — 서버 관문이 본문(공백 제외) 70자당 1개 이상을 요구한다 (보통 30개 이상).
- 받은 결과로 내가 고친다: 틀림 → 원문 값으로 고친다.
- **근거가 약한 주장은 그대로 쓰지 않는다.** 약한 주장 = `확인 불가`, 장부에 없음, 출처가 1곳뿐이거나 공식 출처가 아님, 자료끼리 값이 다름.
  1. 먼저 **보강**한다: 법령(law.go.kr)·중앙부처·공단·지자체 등 공식 출처를 추가로 찾아(주장마다 검색 2~3번) 2곳 이상에서 같은 값이 확인되면 장부에 추가하고 쓴다.
     오래된 자료와 최신 자료가 다르면 개정 이력(개정 이유·시행일)을 확인해 최신 값을 쓴다.
  2. 보강이 안 되면 **빼거나**, 꼭 필요한 내용이면 독자가 손해 보지 않는 쪽으로 **완화**한다 (예: '안 돼요' → '안 될 수 있으니 계약 전에 ○○에 확인').
  3. **해마다 바뀌는 내용**(지원사업·한시 감면·신청 기간·올해 금액)은 올해 공식 공고 원문에서 시작일·종료일·금액까지 확인해야 쓴다.
     확인 못 하면 기간·수량은 빼고 "올해 공고를 확인"으로 안내한다 (작년 기사·블로그 값으로 쓰지 않는다).
  4. 글의 핵심(제목·첫 문단의 답)이 보강도 완화도 안 되면 그 글은 `"status": "draft"` 로 올린다 (서버가 보류 목록에 넣어 다음 실행이 다시 고침).
- 고치거나 보강한 항목은 **하위 에이전트에게 다시 확인시켜** `맞음`이 나온 것만 `맞음`으로 기록하고 그 항목에 `"rechecked": true` 를 넣는다 (재확인 결과를 받은 **뒤에** 올린다 — 없으면 관문이 보류) (내가 찾은 근거로 내가 `맞음`을 매기지 않는다 — 11/5 외부 검수에서 고친 곳이 이 경로로 많이 나옴).
- **2차 독립 검수**: 다 고친 글 JSON 을 **새** 하위 에이전트(앞 검수 결과를 주지 않음)에게 같은 지시문으로 처음부터 다시 검수시킨다. 틀림은 위와 같이 고치고 재확인, 이 검수자가 맞음으로 본 주장은 검수 기록에 `"round": 2` 를 넣는다 (없으면 서버가 보류 — 1차 뒤에도 외부 검수가 글당 2.6곳을 더 찾았음).
- 4단계의 숫자 일치 확인(`align_with_body`)을 다시 돌린다.
- 올리기 전에 `review` 를 ARTICLE.json 에 넣고 `python3 -m bot.source_check ARTICLE.json` 을 돌려 (종료코드 1 이면 서버가 보류할 글 — 고친 뒤 다시), '근거 못 읽음·페이지에 없음·최근 개정 조문' 으로 나온 주장은 하위 에이전트에게 다시 확인시키거나 완화하고, '예외 확인'(근거 조문의 단서·예외 문장)·'단정 문장' 목록은 글에 빠진 예외가 없는지 하나씩 맞춰 본다. '위임 확인'(조문이 시행령·시행규칙·고시에 맡긴 기간·금액·범위)은 그 하위 규정을 `python3 -m bot.lawtext` 로 읽고 주소도 근거에 단다. 서민금융 상품(햇살론 등)은 기관 누리집이 막혀 있으니 공식 개방 데이터 `python3 -m bot.opendata loan_basic likeFinPrdNm=<상품명>`·`loan_search` 를 근거로 쓴다. `[관문]` 줄은 서버가 공개를 막는 항목이라 반드시 고친다 (제목에 조건 넣기, 특례·예외 조문은 글에 반영하거나 검수 기록에 '제N조 해당 없음 — 이유' 항목).

## 4-2. 계산기 (주제에 정해진 계산 공식이 있을 때만)
수수료표·세율·요율·법령 계산식이나 대출 상환 같은 **정해진 공식**이 있고, 독자가 자기 값을 넣어볼 이유가 있는 주제면 계산기를 본문에 넣는다.
**키워드에 '계산기'가 들어 있으면 반드시 넣는다** (검색한 사람이 원하는 게 계산기다).
공식이 없는 주제(신청 방법, 서류, 절차 안내)는 넣지 않는다.
- 계산기 폴더: `wordpress/themes/first-lab/calculators/` (구조 설명은 `calc.js` 머리말).
  있는 계산기: `car-inspection`(자동차검사 기간·수수료·과태료), `loan-repayment`(할부·대출 상환).
- 이미 있는 계산기(`defs/*.js`)로 되면 새로 만들지 말고 그걸 넣는다.
- 없으면 새로 만든다 (id 는 영문 소문자-하이픈):
  - `defs/<id>.js`: `car-inspection.js` 와 같은 형식 (입력 항목 + compute). 화면 문구는 본문과 같은 말투.
  - `data/<id>.json`: 요율·금액은 전부 여기에. `basis_date`(오늘), `sources`(조사한 공식 출처 이름·주소), `yearly_checked`(올해 — 해마다 바뀌는 값이 없으면 대신 `"yearly": false`)
  - `tests/<id>.json`: 검증 사례 3개 이상. 계산기로 낸 값을 그대로 기대값으로 쓰지 않는다. 기대값 만드는 법은 두 종류:
    - **기관이 정한 값**(요금표·세율·공제·과태료 기준): 공식 기관 계산 예시나 법령 문구로 직접 확인한 값
    - **표준 수학 공식**(대출 상환, 비율·단위 환산 등): 공식을 Python 으로 따로 계산한 값 + 극단값(금리 0%, 1개월 등) + 본문 표의 숫자와 같은지
  - `wordpress/pages/<id>-calculator.html`: 단독 페이지 (첫 줄 `<!-- title: ○○ 계산기 -->`, 짧은 안내 + 계산기 + 결과 읽는 법). 그 계산기를 넣은 글이 공개되면 서버가 이 주소를 그 글로 넘긴다 — 계산기는 반드시 글에도 넣는다
  - 조건에 따라 나오는 안내 문장(신청 방법·예외 안내)은 그 경계 사례에 `"notes_include"`/`"notes_exclude": ["문구"]` 로 확인 (11/5 졸업년도 계산기: 값은 맞고 안내가 틀림).
  - 기준선 사례 2개 이상에 `"boundary": true` (공제액·합격 점수·면세점·구간 경계·상한/하한에 딱 맞는 값과 바로 아래/위 값).
  - 검사: `node tests/test_calculators.mjs` 가 통과해야 한다
- 기관이 정한 요율·기준 중 하나라도 공식 출처로 확인 못 하면 계산기를 만들지 않는다 (글만 올린다).
  표준 수학 공식은 공식 기관의 계산 예시가 없어도 위 방법으로 검증해 만든다.
- 본문에 넣는 법: `content_html` 의 계산 예시 근처에 **독립된 줄**로 `<p>[firstlab_calc id="<id>"]</p>`
- **연초 값·근거 법령 개정**: 1단계 응답의 `calc_yearly` 에 계산기가 있으면 (한 번에 3건까지, 실행 순서 ③). 먼저 저장소의 `data/<id>.json` 을 본다 — 이미 `yearly_checked` 가 그 해이거나 `yearly_recheck` 가 오늘보다 뒤이거나 `law_checked` 에 그 key 가 있으면 앞 실행이 처리한 것이라 건너뛴다 (서버 목록은 새벽에만 갱신). `id` 가 `-` 인 항목은 무시. `source_changed` 가 있는 항목은 그 기관 페이지에서 `missing` 숫자가 무엇으로 바뀌었는지 보고 data 를 고친다 (basis_date 를 오늘로). `law_change` 가 있는 항목은 그 개정의 `articles`(바뀌는 조문)를 `python3 -m bot.lawtext <법령명> <제N조>` 로 보고, 계산기 값·식·안내가 바뀌면 그 시행일(`date`)로 `scheduled` 를 넣고, 상관없으면 data 의 `"law_checked"` 목록에 그 `law_change` 값을 더한다. 그 밖의 항목은 그 계산기의 다음 해 요율·금액을 공식 출처(법령·고시·부처 발표)로 확인한다 — 확정된 것은 `data/<id>.json` 의 `scheduled`(`{"from": 시행일, "values": {키: 새 값}, "source": {...}}`)에 넣고 그 날짜 사례(`"today"`)를 tests 에 더한 뒤 `yearly_checked` 를 그 해로 올린다. 값이 그대로인 것이 확인되면 `yearly_checked` 만 올린다. 해 중간에 바뀌는 값(7월 국민연금 상·하한 등)이 남으면 `yearly_recheck` 를 그 확정 예상일로, 다 끝나면 `yearly_recheck`·`yearly_pending` 을 지운다. `basis_date` 를 올릴 때 그 날짜보다 앞선 `scheduled` 는 값(values)을 본값에 합치고 지운다 (안 그러면 검사가 막음). 아직 확정 전이면 값은 고치지 않고 `"yearly_recheck": "<확정 예상일>"` 와 `"yearly_pending"`(무엇을 기다리는지) 만 적는다 (그날까지 다시 안 나옴). 항목의 `pending` 에 지난번에 기다리던 것이 있다.
- 계산기 파일도 실행 끝의 커밋 1개에 같이 넣는다 (5단계 명령).

## 5. 올리기
- `wordpress/queue/<영문-슬러그>.json` 으로 저장한다. 4단계 JSON 에 `"keyword": "<후보 원문>"`, `"status": "auto"` 를 더한다
  (auto = 설정 페이지의 발행 방식을 따름).
- `"review"`: 독립 검수 기록 (서버가 초안 저장 때 확인 → 통과 못 하면 공개 대기열에 안 넣고 초안 보류).
  주장마다 `{"claim": "요지", "urls": ["확인한 주소"], "verdict": "맞음|틀림|확인불가", "action": "유지|수정|완화|삭제"}`.
  본문에 단정형으로 남긴 주장(유지·수정)은 `맞음` + 공식 기관 주소(.go.kr .or.kr 등)가 있어야 통과. 사실대로 적는다.
  주장은 본문(공백 제외) 70자당 1개 이상, **제목·요약문의 숫자는 본문과 같은 표기로 `맞음` 주장 안에 들어 있어야** 통과한다 (예: 제목이 '74만 8,000원'이면 주장에도 '74만 8,000원').
- `"sources"`: 독립 검수에서 `맞음` 이 나온 장부 주소 중 **정부·공공기관 페이지**(.go.kr .or.kr .re.kr .ac.kr) 2~3개를
  `[{"name": "기관명 + 페이지 내용 (예: 한국교통안전공단 검사 수수료 안내)", "url": "https://..."}]` 로 넣는다.
  서버가 실제로 열리는지 확인한 뒤 글 끝에 '공식 안내 바로가기'로 붙인다 (본문 안 외부 링크는 지워짐).
- 검사: `python3 -m unittest discover -s tests && node tests/test_calculators.mjs`
- 실행 끝에 한 번만 커밋하고 main 에 올린다 (운영자 승인된 자동 작업). 이번 실행에서 바뀐 것 전부:
  `git config merge.jsonlist.driver "python3 automation/merge_json_list.py %O %A %B" && git config merge.ours.driver true && python3 automation/common_errors.py && git add wordpress/queue wordpress/patches.json wordpress/themes/first-lab/calculators wordpress/pages automation/reviewed.txt automation/common-errors.md && git commit -m "<한 일 요약>" && git push origin HEAD:main`
- push 가 다른 실행과 겹쳐 거절되면(non-fast-forward) `git pull --rebase origin main` 후 한 번 더 push 한다.
  `patches.json`·`reviewed.txt` 가 충돌하면 양쪽 내용을 모두 남기고(둘 다 끝에 덧붙인 줄) `python3 automation/common_errors.py` 를 다시 돌린 뒤 이어서 rebase.
- 배포 결과는 기다리지 않는다 (서버가 배포 밀림을 감지해 다음 실행의 `deploy_alert` 로 알려 줌).
- push 가 GitHub 쪽 오류(`fatal error`, `remote rejected`, 5xx·연결 끊김)로 실패하면 30초·1분·2분·4분 쉬고 다시 (11/6 08:25 'commit_refs_rules' 거부가 5분쯤 이어져 다 쓴 글이 사라짐). 그래도 안 되거나 권한 문제(403·permission)면 다른 방법을 찾지 말고 "push 실패"로 보고하고 끝낸다.

## 5-1. 검수 보류 초안 고치기 (있을 때만, 실행 1번에 1개)
1단계 응답의 `held_drafts` 가 비어 있지 않으면 첫 번째 글을 고친다. `reason` 이 서버 관문에서 막힌 이유다.
- 이유가 된 주장을 3단계처럼 공식 출처로 다시 조사해 보강하거나, 안 되면 빼거나 완화한다. 나머지 본문·이미지(figure)는 그대로.
- 4-1단계 독립 검수를 고친 본문 전체에 다시 하고, 검수 기록을 새로 만든다.
- `wordpress/queue/fixhold-<post_id>-<날짜시각>.json` 으로 저장:
  `{"type": "fix_hold", "post_id": <id>, "base_modified": "<응답 값 그대로>", "content_html": "<고친 본문 전체>", "review": [...], "changes": "<한 줄>"}`
  제목·요약문을 바꿨으면 `"title"`, `"excerpt"` 도 넣는다. 서버가 다시 관문 검사 → 통과하면 공개 대기열.
- 공식 근거를 끝내 못 찾는 등 고칠 수 없으면 `{"type": "fix_hold", "post_id": <id>, "give_up": true, "why": "<한 줄>"}` 만 올린다 (30일 동안 목록에서 빠지고 다음 보류 글로 넘어감).
- 이유가 '같은 주제 글: #N …' 이면 고치지 말고 `give_up` (why: '같은 주제 #N 먼저 있음') — 먼저 쓴 글 하나만 공개한다.
- 이유가 '같은 틀 글: #N …' 이면 #N 과 겹치는 공통 내용(요금·기간·과태료 등)은 빼고 그 글로 가는 링크 한 줄로 바꾸고, 이 글만의 정보(위치·찾아가는 길·연락처·설비 등)만 남겨 다시 쓴다 (제목·요약도 그에 맞게).
- 이유가 '본문 계산기 … 독립 검수 전' 이면 4-1단계 5번대로 그 계산기만 독립 검수하고 `calc:<id>` 줄을 더한 뒤, 본문은 그대로 `fix_hold` 로 다시 올린다.
- 이유가 기록 문제(조문 번호 없음·rechecked 없음·주장 수 부족)뿐이면 저장소 `wordpress/queue/` 의 그 글 파일에서 원래 `review` 를 불러와 그 항목만 고친다 (검수를 처음부터 다시 하지 않음). 내용 문제일 때만 그 주장을 다시 검수한다.
- 실행 끝 커밋에 같이 넣는다.

## 5-2. 대표 사진 검사 (있을 때만, 실행 1번에 응답의 글 전부)
글마다 AI 사진 1장이 대표 사진(홈 목록·공유 미리보기)이다. 본문에는 사진을 넣지 않는다.
1단계 응답의 `image_checks` 각 글의 `images`(대표 사진, 0~1장)를 받아(`curl -s -o /tmp/<name>.jpg <url>`) 직접 열어 본다.
- 나쁜 사진: 글자·숫자·로고처럼 보이는 것이 있음(엉터리 글자 포함), 손·얼굴이 일그러짐, 글 주제와 상관없는 장면.
- 나쁜 사진은 `replace` 에 새 장면을 적는다: 영어 한 문장, 서류·영수증·간판·달력·책·화면·공항·역·키오스크가 없는 장면.
  `round` 가 2 이상이면 `replace` 대신 `remove` 에 이름만 넣는다 (서버가 사진을 빼고 제목 카드로).
- `images` 가 빈 목록이면(사진 생성 실패) 글 주제에 맞는 장면 1개를 `add` 에 `{"prompt", "alt"}` 로 적는다.
- `wordpress/queue/imgcheck-<post_id>-<날짜시각>.json` 으로 저장 (이상 없으면 replace·remove·add 를 빈 목록으로 → 검사 끝 표시):
  `{"type": "image_check", "post_id": <id>, "replace": [{"old": "<name>", "prompt": "...", "alt": "한국어 대체 텍스트", "why": "한 줄"}], "remove": [], "add": []}`
- 실행 끝 커밋에 같이 넣는다.

## 6-1. 색인 안 된 공개 글 +@ (`plus_target` 이 있을 때 — 새 글보다 먼저, 11/15 운영자 '글 계속 올리는 것보다 색인이 더 중요')
구글이 읽고도 검색에 안 넣은 공개 글이다. 이 글을 찾는 사람에게 상위 글보다 나은 답이 되게 보강한다.
1. `python3 automation/plus_queue.py --id=<post_id>` — 아무것도 안 뽑히면(이미 보강함·패치 대기) 다음 무거운 일로.
2. `automation/plus-prompt.md` 순서 그대로: ① 하위 에이전트 1개가 보강 ② 다른 하위 에이전트 1개가 새로 더한 사실만 공식 출처로 검수
   ③ 내가 `python3 automation/plain_diff.py …` 로 더한 곳을 끝까지 읽고 숫자를 다시 계산한 뒤 `python3 automation/plus_check.py … --write`.
3. 만들어진 `wordpress/queue/refresh-plus-<id>-….json` 을 실행 끝 커밋에 넣는다. 보고에 "+@ <글 번호>: 더한 것 한 줄".

## 6. 글 갱신 (있는 날만)
1단계 응답의 `refresh_target` 이 `null` 이면 건너뛴다. 있으면 그 글 1개를 고친다 (새 글이 실패했어도 따로 진행).
- `mode` 가 `"enhance"`(보강): `bot.refresh.ENHANCE_SYSTEM` 규칙대로. `siblings` 는 이 글에서 함께 답할 검색어다.
  `why` 가 순위 정체·하락이면 상위 글들이 다루는데 이 글에 빠진 하위 질문을 채우는 게 핵심이다.
- `mode` 가 `"recheck"`(재검증): `bot.factcheck.SYSTEM` 규칙대로 수치·기준만 공식 출처로 다시 확인하고 바뀐 것만 고친다.
  `why` 가 '확인 기한'이면(bot/expiry.py) 그 이유(예정 문장·해 바뀜·서버가 못 여는 근거)를 먼저 보고, 숫자뿐 아니라 대상·방법·제도 이름까지 공식 자료로 다시 본다. 예정이던 일이 시행됐으면 '예정'을 지금 기준으로 고친다.
- `mode` 가 `"retitle"`(제목): 순위는 괜찮은데 검색 결과에서 안 눌리는 글이다. 본문은 건드리지 않고 **제목·요약문만** 다시 쓴다.
  `queries`(이 글로 실제 들어온 검색어)를 보고, 검색한 사람이 찾는 답이 이 글에 있다는 게 제목에서 바로 보이게.
  규칙은 `bot.refresh.RETITLE_SYSTEM` (본문에 있는 숫자만, 과장·낚시 금지, 제목 60자·요약문 120자 이내).
  파일에는 `content_html` 대신 `"title"`, `"excerpt"` 를 넣는다. 숫자가 본문에 없으면 서버가 거부한다.
- 보강·재검증 공통: `content_html` 의 구조·말투, 이미지(figure)·링크(a) 태그는 그대로 둔다. 본문을 줄이지 않는다 (기존의 80% 미만이면 서버가 거부).
  제목은 바꾸지 않는다 — 단 `gold_keyword` 가 있으면 그 검색어(예: 주휴수당뜻)의 답을 맨 앞 단락에 넣고, 제목에도 그 말을 넣어 `"title"`·`"excerpt"` 를 같이 올린다 (없으면 서버가 거부). 조사는 3단계와 같은 원칙.
- `wordpress/queue/refresh-<id>-<오늘 날짜>.json` 으로 저장:
  `{"type": "refresh", "post_id": <id>, "base_modified": "<응답 값 그대로>", "content_html": "<고친 본문 전체>", "changes": "<무엇을 바꿨는지 한 줄>"}`
  (제목 모드는 `content_html` 대신 `"title": "...", "excerpt": "..."`)
  (`base_modified` 는 그 사이 운영자가 글을 고쳤으면 덮어쓰지 않게 하는 값이다. 바꾸지 말 것)
- 확인해 보니 고칠 게 없으면 `{"type": "refresh", "post_id": <id>, "base_modified": "<응답 값>", "checked": true, "changes": "확인 결과 그대로: <확인한 것 한 줄>"}` 만 올린다 (안 올리면 같은 글이 매일 다시 나옴).
- 실행 끝 커밋에 같이 넣는다.

## 7. 마무리 보고 (세션 마지막 메시지)
- 이번 실행에 한 무거운 일(보류 수정·대기 글 검수·계산기·새 글 중 무엇), 새 글이면 키워드·건너뛴 후보(이유)·제목·근거 약한 주장 처리 결과.
  본문에 근거 약한 채로 **단정형**으로 남은 주장이 있으면 안 된다.
- 갱신: 대상 글, 바꾼 내용, 배포 결과 (없으면 "갱신 대상 없음").
