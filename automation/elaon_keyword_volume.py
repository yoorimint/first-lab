"""일회성: eloan.kr 주소모음 네이버 검색량 조회 (2차: 이름+검색 의도 조합별, 3차: 새로 넣을 후보 112개) (elaon 세션 요청, 운영자 승인 12/16).

GitHub 작업 → SSH(배포와 같은 계정) → 서버의 기존 코드(bot.naver_ads.ads_client)와 secrets.env 키로 조회만 한다.
- 서버 파일·설정은 바꾸지 않는다 (조회 코드는 표준입력으로만 보냄).
- 키·오류 원문은 공개 로그에 찍지 않는다 (개수만). 결과는 artifact 로만.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from automation.api_sync import remote_from_env  # noqa: E402 - 배포와 같은 SSH 접속

SERVER_PY = "cd /opt/first-lab && /opt/first-lab-venv/bin/python -"

# 서버에서 도는 조회 코드 (PAGES 는 아래에서 채움)
REMOTE_CODE = r'''
import json, re, sys, time
sys.path.insert(0, "/opt/first-lab")
from bot.naver_ads import ads_client, redact
PAGES = __PAGES__  # [[page, base, type, [query...]], ...]
norm = lambda s: re.sub(r"[^0-9a-z가-힣]", "", s.lower())
client = ads_client()
seen, errors, fails_in_row = {}, 0, 0   # seen: 정규화 검색어 → 월 합계

def ask(batch):
    global errors, fails_in_row
    try:
        stats = client.keyword_stats(batch)
    except Exception as e:  # 오류 문구에 키가 들어 있을 수 있음 → redact, 개수만 셈
        errors += 1
        fails_in_row += 1
        time.sleep(0.8)
        return False
    fails_in_row = 0
    for st in stats:
        seen[norm(st.keyword)] = st.total
    time.sleep(0.4)
    return True

queries = []
for _, _, _, qs in PAGES:
    queries += [q for q in qs if q not in queries]
for i in range(0, len(queries), 5):
    if fails_in_row >= 10:
        break
    batch = [re.sub(r"[^0-9A-Za-z가-힣]", "", q) for q in queries[i:i + 5]]
    if not ask(batch):
        for q in batch:  # 묶음이 실패하면 하나씩
            ask([q])

out = {}
for page, base, typ, qs in PAGES:
    b = norm(base)
    related = sorted(((k, v) for k, v in seen.items() if b and b in k), key=lambda kv: -kv[1])[:20]
    out[page] = {"base": base, "type": typ,
                 "combos": {q: seen.get(norm(q)) for q in qs},
                 "related": [list(kv) for kv in related]}
print(json.dumps({"pages": out, "errors": errors, "stopped": fails_in_row >= 10}, ensure_ascii=False))
'''


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--hints", default=str(ROOT / "automation" / "elaon_hints.txt"))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    pages = []
    for line in Path(args.hints).read_text(encoding="utf-8").splitlines():
        if line.strip():
            page, base, typ, qs = line.split("\t")
            pages.append([page, base, typ, qs.split(",")])
    code = REMOTE_CODE.replace("__PAGES__", json.dumps(pages, ensure_ascii=False))

    remote = remote_from_env()
    stdin, stdout, stderr = remote.client.exec_command(SERVER_PY, timeout=2700)
    stdin.write(code)
    stdin.channel.shutdown_write()
    text = stdout.read().decode("utf-8", "replace")
    code_ = stdout.channel.recv_exit_status()
    if code_ != 0:
        # 서버 오류 끝부분만 (경로·파이썬 오류 이름 정도, 키는 redact 거친 문구만 나옴)
        tail = stderr.read().decode("utf-8", "replace").strip().splitlines()[-1:] or [""]
        print(f"서버 조회 실패 (종료 코드 {code_}): {tail[0][:200]}")
        return 1

    result = json.loads((text.strip().splitlines() or ["{}"])[-1])
    data = result.get("pages", {})
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    found = sum(1 for v in data.values() for t in v["combos"].values() if t is not None)
    total = sum(len(v["combos"]) for v in data.values())
    print(f"페이지 {len(data)}개, 조합 {total}개 중 검색량 있음 {found}개, 요청 오류 {result.get('errors')}번,"
          f" 중간 멈춤 {result.get('stopped')} (결과는 artifact keyword-volume)")
    return 0 if found and not result.get("stopped") else 1


if __name__ == "__main__":
    sys.exit(main())
