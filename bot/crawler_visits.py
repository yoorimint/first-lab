"""검색 로봇 방문 기록 (하루 한 번, bot/discover 끝) — nginx 접속 기록에서 어제 네이버·구글·빙·다음 로봇이 몇 번, 어떤 글을 읽어 갔나.

12/18 운영자 '네이버 수기 등록한 것 말고는 왜 안 나오냐': 사이트맵·RSS·IndexNow·로봇 차단 예외는 다 돼 있는데
네이버 로봇(Yeti)이 실제로 오는지·몇 편을 읽어 가는지 기록이 없어 답을 못 함 → 매일 숫자로 남긴다.
로봇 이름(User-Agent)만 보고 세므로 흉내 낸 요청도 섞일 수 있다 (추세 확인용).
기록: state["crawlers"][날짜] = {로봇: {hits, posts(읽어 간 글 주소 수), errors(4xx·5xx), last}} (최근 KEEP_DAYS 일).
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from pathlib import Path

LOGS = (Path("/var/log/nginx/access.log.1"), Path("/var/log/nginx/access.log"))
KEEP_DAYS = 14
BOTS = (("네이버", "Yeti"), ("구글", "Googlebot"), ("빙", "bingbot"), ("다음", "Daum"))
LINE = re.compile(r'\[(\d{2}/\w{3}/\d{4}):(\d{2}:\d{2}):\d{2} [^\]]*\] "(?:GET|HEAD) (\S+)[^"]*" (\d{3}) \S+ "[^"]*" "([^"]*)"')
NOT_POST = re.compile(r"^/(wp-|feed|tag/|category/|page/|author/|\?|$)|\.(xml|txt|xsl|css|js|png|jpe?g|webp|gif|svg|ico|woff2?)(\?|$)")


def count(lines, day: date) -> dict[str, dict]:
    """접속 기록 줄들 → 그날 로봇별 방문 수·읽어 간 글 주소 수·오류 수·마지막 시각."""
    want = day.strftime("%d/%b/%Y")
    out: dict[str, dict] = {}
    seen: dict[str, set] = {}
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
        if int(m.group(4)) >= 400:
            rec["errors"] += 1
        path = m.group(3).split("#")[0]
        if not NOT_POST.search(path):
            seen.setdefault(name, set()).add(path.split("?")[0])
    for name, paths in seen.items():
        out[name]["posts"] = len(paths)
    return out


def summary(day: date, counts: dict[str, dict]) -> str:
    parts = []
    for name, _ in BOTS:
        c = counts.get(name)
        parts.append(f"{name} {c['hits']}회(글 {c['posts']}개" + (f", 오류 {c['errors']}" if c["errors"] else "")
                     + f", 마지막 {c['last']})" if c else f"{name} 0회")
    return f"검색 로봇 방문({day:%m/%d}): " + " · ".join(parts)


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
