"""검색 로봇 방문 기록 (하루 한 번, bot/discover 끝) — nginx 접속 기록에서 어제 네이버·구글·빙·다음 로봇이 몇 번, 어떤 글을 읽어 갔나.

12/18 운영자 '네이버 수기 등록한 것 말고는 왜 안 나오냐': 사이트맵·RSS·IndexNow·로봇 차단 예외는 다 돼 있는데
네이버 로봇(Yeti)이 실제로 오는지·몇 편을 읽어 가는지 기록이 없어 답을 못 함 → 매일 숫자로 남긴다.
로봇 이름(User-Agent)만 보고 세므로 흉내 낸 요청도 섞일 수 있다 (추세 확인용).
기록: state["crawlers"][날짜] = {로봇: {hits, posts(읽어 간 주소 수 — 글·계산기 등, 사이트맵·이미지 빼고), errors(4xx·5xx),
top_errors(많은 오류 상위 ERR_TOP 개 '상태 주소 ×횟수'), last}} (최근 KEEP_DAYS 일).
12/19: 첫 기록에서 빙 오류 223/487 — 어느 주소가 왜 오류인지 몰라 판단을 못 함 → 오류 상위 주소도 남긴다.
주소는 %인코딩을 풀어 센다 (같은 한글 주소를 인코딩만 달리 두 번 세지 않게).
"""
from __future__ import annotations

import re
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import unquote

LOGS = (Path("/var/log/nginx/access.log.1"), Path("/var/log/nginx/access.log"))
KEEP_DAYS = 14
ERR_TOP = 3
BOTS = (("네이버", "Yeti"), ("구글", "Googlebot"), ("빙", "bingbot"), ("다음", "Daum"))
LINE = re.compile(r'\[(\d{2}/\w{3}/\d{4}):(\d{2}:\d{2}):\d{2} [^\]]*\] "(?:GET|HEAD) (\S+)[^"]*" (\d{3}) \S+ "[^"]*" "([^"]*)"')
NOT_POST = re.compile(r"^/(wp-|feed|tag/|category/|page/|author/|\?|$)|\.(xml|txt|xsl|css|js|png|jpe?g|webp|gif|svg|ico|woff2?)(\?|$)")


def count(lines, day: date) -> dict[str, dict]:
    """접속 기록 줄들 → 그날 로봇별 방문 수·읽어 간 글 주소 수·오류 수·마지막 시각."""
    want = day.strftime("%d/%b/%Y")
    out: dict[str, dict] = {}
    seen: dict[str, set] = {}
    errs: dict[str, Counter] = {}
    for line in lines:
        m = LINE.search(line)
        if not m or m.group(1) != want:
            continue
        ua = m.group(5)
        name = next((n for n, key in BOTS if key.lower() in ua.lower()), None)
        if not name:
            continue
        rec = out.setdefault(name, {"hits": 0, "posts": 0, "errors": 0, "last": ""})
        rec["hits"] += 1
        rec["last"] = max(rec["last"], m.group(2))
        path = unquote(m.group(3).split("#")[0])
        if int(m.group(4)) >= 400:
            rec["errors"] += 1
            errs.setdefault(name, Counter())[f"{m.group(4)} {path[:60]}"] += 1
        if not NOT_POST.search(path):
            seen.setdefault(name, set()).add(path.split("?")[0])
    for name, paths in seen.items():
        out[name]["posts"] = len(paths)
    for name, c in errs.items():
        out[name]["top_errors"] = [f"{k} ×{n}" for k, n in c.most_common(ERR_TOP)]
    return out


def summary(day: date, counts: dict[str, dict]) -> str:
    parts = []
    for name, _ in BOTS:
        c = counts.get(name)
        parts.append(f"{name} {c['hits']}회(주소 {c['posts']}개" + (f", 오류 {c['errors']}" if c["errors"] else "")
                     + f", 마지막 {c['last']})" if c else f"{name} 0회")
    tops = [f"{name} " + ", ".join(counts[name]["top_errors"]) for name, _ in BOTS if counts.get(name, {}).get("top_errors")]
    return f"검색 로봇 방문({day:%m/%d}): " + " · ".join(parts) + (" / 오류 많은 주소: " + " · ".join(tops) if tops else "")


def record(state: dict, today: date | None = None, logs=LOGS) -> str | None:
    """어제 기록을 state 에 넣고 요약 한 줄 (이미 넣었으면 None)."""
    day = (today or datetime.now().date()) - timedelta(days=1)
    book = state.setdefault("crawlers", {})
    if f"{day}" in book:
        return None
    lines = []
    for path in logs:
        try:
            lines += path.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
    if not lines:
        return "검색 로봇 방문 기록 실패: nginx 접속 기록을 못 읽음"
    counts = count(lines, day)
    book[f"{day}"] = counts
    for old in sorted(book)[:-KEEP_DAYS]:
        del book[old]
    return summary(day, counts)
