"""일회성: eloan.kr 주소모음 페이지 제목용 네이버 연관 검색어·월 검색량 조회 (elaon 세션 요청, 운영자 승인 12/16).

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

# 서버에서 도는 조회 코드 (HINTS 는 아래에서 채움)
REMOTE_CODE = r'''
import json, re, sys, time
sys.path.insert(0, "/opt/first-lab")
from bot.naver_ads import ads_client, redact
HINTS = __HINTS__
norm = lambda s: re.sub(r"\s", "", s).lower()
client = ads_client()
out, fails_in_row = {}, 0
for hint in HINTS:
    tries = [hint.replace(" ", "")]
    plain = re.sub(r"[^0-9A-Za-z가-힣]", "", tries[0])
    if plain and plain != tries[0]:
        tries.append(plain)
    row = {"ok": False, "error": ""}
    for q in tries:
        try:
            stats = client.keyword_stats([q])
        except Exception as e:  # 오류 문구에 키가 들어 있을 수 있음 → redact
            row["error"] = redact(str(e))[:160]
            time.sleep(0.6)
            continue
        key = norm(q)
        exact = next((s for s in stats if norm(s.keyword) == key), None)
        related = sorted((s for s in stats if key in norm(s.keyword)), key=lambda s: -s.total)[:15]
        others = sorted((s for s in stats if key not in norm(s.keyword)), key=lambda s: -s.total)[:5]
        row = {"ok": True, "query": q, "exact": exact.total if exact else None,
               "related": [[s.keyword, s.total] for s in related],
               "others": [[s.keyword, s.total] for s in others]}
        break
    out[hint] = row
    fails_in_row = 0 if row["ok"] else fails_in_row + 1
    if fails_in_row >= 8:
        break
    time.sleep(0.4)
print(json.dumps(out, ensure_ascii=False))
'''


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--hints", default=str(ROOT / "automation" / "elaon_hints.txt"))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    hints = [h.strip() for h in Path(args.hints).read_text(encoding="utf-8").splitlines() if h.strip()]
    code = REMOTE_CODE.replace("__HINTS__", json.dumps(hints, ensure_ascii=False))

    remote = remote_from_env()
    stdin, stdout, stderr = remote.client.exec_command(SERVER_PY, timeout=1200)
    stdin.write(code)
    stdin.channel.shutdown_write()
    text = stdout.read().decode("utf-8", "replace")
    code_ = stdout.channel.recv_exit_status()
    if code_ != 0:
        # 서버 오류 끝부분만 (경로·파이썬 오류 이름 정도, 키는 redact 거친 문구만 나옴)
        tail = stderr.read().decode("utf-8", "replace").strip().splitlines()[-1:] or [""]
        print(f"서버 조회 실패 (종료 코드 {code_}): {tail[0][:200]}")
        return 1

    data = json.loads((text.strip().splitlines() or ["{}"])[-1])
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    ok = sum(1 for v in data.values() if v.get("ok"))
    print(f"조회 {len(data)}/{len(hints)}개, 성공 {ok}개, 실패 {len(data) - ok}개 (결과는 artifact keyword-volume)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
