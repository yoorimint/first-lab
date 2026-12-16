"""일회성: eloan.kr 주소모음 '틈새' 후보 찾기 (운영자 12/16 "니치쪽으로 찾아바라").

1) 분류별 주제 씨앗 → 네이버 키워드도구 연관 검색어·월 검색량 (bot.naver_ads)
2) 월 검색 VMIN~VMAX 이고 사이트 찾아가기 검색(로그인·홈페이지 등)이 아닌 것만, 분류별 상위 PER_CAT 개
3) 네이버 블로그 문서 수 (bot.naver_hub._one_total) → 황금지수 = 검색량 ÷ 문서 수, 점수 = log10(검색량) × min(지수 ÷ 0.3, 1)
   (first-lab 황금 키워드와 같은 계산. first-lab 하루 상한 카운터는 쓰지 않고 이 조회는 BLOG_CAP 회로 따로 묶음 — first-lab 자체 조회 몫을 줄이지 않게)
서버 파일·설정은 바꾸지 않는다. 공개 로그엔 개수만, 결과는 artifact.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from automation.api_sync import remote_from_env  # noqa: E402

SERVER_PY = "cd /opt/first-lab && /opt/first-lab-venv/bin/python -"

REMOTE_CODE = r'''
import datetime as dt, json, math, re, sys, time
sys.path.insert(0, "/opt/first-lab")
from bot.naver_ads import ads_client
from bot.naver_hub import _keys, _one_total, is_navigational, Throttled
SEEDS = __SEEDS__
VMIN, VMAX, PER_CAT, BLOG_CAP = 300, 30000, 32, 420
norm = lambda s: re.sub(r"\s", "", s).lower()
client = ads_client()
kw, ad_errors = {}, 0
for cat, seed in SEEDS:
    try:
        stats = client.keyword_stats([norm(seed)])
    except Exception:
        ad_errors += 1
        time.sleep(0.8)
        continue
    for s in stats:
        e = kw.setdefault(norm(s.keyword), {"kw": s.keyword, "vol": s.total, "cats": [], "seeds": []})
        if cat not in e["cats"]:
            e["cats"].append(cat)
        if seed not in e["seeds"] and len(e["seeds"]) < 3:
            e["seeds"].append(seed)
    time.sleep(0.4)

pool = [e for e in kw.values() if VMIN <= e["vol"] <= VMAX and not is_navigational(e["kw"])]
picked, seen = [], set()
for cat in dict.fromkeys(c for c, _ in SEEDS):
    mine = sorted((e for e in pool if e["cats"][0] == cat), key=lambda e: -e["vol"])[:PER_CAT]
    for e in mine:
        if norm(e["kw"]) not in seen:
            seen.add(norm(e["kw"])); picked.append(e)
picked = picked[:BLOG_CAP]

keys, today, blog_errors, throttled = _keys(), dt.date.today(), 0, False
for e in picked:
    if not keys or throttled:
        break
    try:
        r = _one_total(e["kw"], keys, today)
    except Throttled:
        throttled = True
        break
    if not r:
        blog_errors += 1
        continue
    e["docs"], e["hits"] = r["docs"], r["hits"]
    idx = e["vol"] / max(r["docs"], 1)
    e["idx"] = round(idx, 4)
    e["score"] = round(math.log10(e["vol"]) * min(idx / 0.3, 1), 3)
    time.sleep(0.15)

print(json.dumps({"keywords_seen": len(kw), "pool": len(pool), "picked": picked, "ad_errors": ad_errors,
                  "blog_errors": blog_errors, "throttled": throttled, "has_blog_keys": bool(keys)}, ensure_ascii=False))
'''


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", default=str(ROOT / "automation" / "elaon_seeds.txt"))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    seeds = [line.split("\t") for line in Path(args.seeds).read_text(encoding="utf-8").splitlines() if "\t" in line]
    code = REMOTE_CODE.replace("__SEEDS__", json.dumps(seeds, ensure_ascii=False))
    remote = remote_from_env()
    stdin, stdout, stderr = remote.client.exec_command(SERVER_PY, timeout=2400)
    stdin.write(code)
    stdin.channel.shutdown_write()
    text = stdout.read().decode("utf-8", "replace")
    rc = stdout.channel.recv_exit_status()
    if rc != 0:
        tail = stderr.read().decode("utf-8", "replace").strip().splitlines()[-1:] or [""]
        print(f"서버 조회 실패 (종료 코드 {rc}): {tail[0][:200]}")
        return 1
    data = json.loads((text.strip().splitlines() or ["{}"])[-1])
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    scored = sum(1 for e in data["picked"] if "score" in e)
    print(f"씨앗 {len(seeds)}개 → 연관 검색어 {data['keywords_seen']}개, 범위 안 {data['pool']}개, 경쟁도 본 것 {scored}/{len(data['picked'])}개"
          f" (광고 오류 {data['ad_errors']}, 블로그 오류 {data['blog_errors']}, 한도 {data['throttled']}, 블로그 키 {data['has_blog_keys']})")
    return 0 if scored else 1


if __name__ == "__main__":
    sys.exit(main())
