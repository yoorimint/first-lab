"""검색 로봇이 우리 글을 읽어 간 기록 (하루 한 번, bot/run) — nginx 접속 기록에서 네이버·구글·빙·다음 로봇이 날마다 몇 번, 몇 편.

12/18 운영자 '네이버 수기 등록한 것 말고는 왜 안 나오냐' → 로봇이 실제로 오는지 숫자로 남기려고 만듦.
12/22: 접속 기록(/var/log/nginx/access.log)은 같은 서버의 사주데이와 함께 쓰는 파일인데 전부 우리 방문으로 셌음
(하루 네이버 1,500회·구글 100회로 잘못 보고, 사주데이 주소 /stock/·/r/ 를 '도메인 옛 흔적'으로 오해)
→ 기록 줄에 사이트 이름이 없으므로 **공개한 우리 글 주소와 일치하는 요청만** 센다. 홈·robots·사이트맵은 두 사이트에 다 있어 세지 않는다.
로봇 이름(User-Agent)은 흉내 낼 수 있어, 구글은 구글 로봇 주소대역(66.249.)에서 온 것을 verified 로 따로 센다.
기록: state["post_crawls"] = {날짜: {로봇: {hits, posts, errors, verified, last}}} (최근 KEEP_DAYS 일).
처음에는 남아 있는 지난 기록(.gz)까지 읽어 채운다.
"""
from __future__ import annotations

import gzip
import re
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import unquote, urlparse

LOG_DIR = Path("/var/log/nginx")
KEEP_DAYS = 21
KEY = "post_crawls"
TRIED = "post_crawls_tried"  # 오늘 이미 해 봤나 — 실패해도 매분 되풀이하지 않고 다음 날 다시
BOTS = (("네이버", "Yeti"), ("구글", "Googlebot"), ("빙", "bingbot"), ("다음", "Daum"))
GOOGLE_NET = "66.249."
LINE = re.compile(r'^(\S+) .*?\[(\d{2}/\w{3}/\d{4}):(\d{2}:\d{2}):\d{2} [^\]]*\] "(?:GET|HEAD) (\S+)[^"]*" (\d{3}) \S+ "[^"]*" "([^"]*)"')


def path_key(url: str) -> str:
    """주소 → 견줄 경로 (%인코딩을 풀고 끝 / 를 뗌)."""
    return unquote(urlparse(url).path).rstrip("/")


def count(lines, own: set[str]) -> dict[str, dict[str, dict]]:
    """접속 기록 줄들 → {날짜: {로봇: 방문}}. own = 공개한 우리 글 경로(path_key)."""
    out: dict[str, dict[str, dict]] = {}
    seen: dict[tuple[str, str], set] = {}
    for line in lines:
        m = LINE.search(line)
        if not m:
            continue
        ip, day, at, target, status, ua = m.groups()
        name = next((n for n, key in BOTS if key.lower() in ua.lower()), None)
        path = path_key(target) if name else ""
        if not name or path not in own:
            continue
        when = f"{datetime.strptime(day, '%d/%b/%Y').date()}"
        rec = out.setdefault(when, {}).setdefault(name, {"hits": 0, "posts": 0, "errors": 0, "verified": 0, "last": ""})
        rec["hits"] += 1
        rec["last"] = max(rec["last"], at)
        rec["errors"] += int(status) >= 400
        rec["verified"] += name == "구글" and ip.startswith(GOOGLE_NET)
        seen.setdefault((when, name), set()).add(path)
    for (when, name), paths in seen.items():
        out[when][name]["posts"] = len(paths)
    return out


def read_logs(log_dir: Path = LOG_DIR, history: bool = False) -> tuple[list[str], int]:
    """(기록 줄들, 읽은 파일 수). history=True 면 압축된 지난 기록까지."""
    files = [log_dir / "access.log.1", log_dir / "access.log"]
    if history:
        files = sorted(log_dir.glob("access.log.*.gz")) + files
    lines, opened = [], 0
    for path in files:
        try:
            with (gzip.open if path.suffix == ".gz" else open)(path, "rt", encoding="utf-8", errors="ignore") as f:
                lines += [ln for ln in f if any(key in ln for _, key in BOTS)]
            opened += 1
        except OSError:
            continue
    return lines, opened


def log_days(lines) -> set[str]:
    """기록이 있는 날짜들 — 로봇이 안 온 날(0회)과 기록이 없는 날을 구분하려고."""
    days = {m.group(2) for m in map(LINE.search, lines) if m}
    return {f"{datetime.strptime(d, '%d/%b/%Y').date()}" for d in days}


def own_paths() -> set[str]:
    from .settings import wp_cli
    urls = wp_cli("post", "list", "--post_type=post", "--post_status=publish", "--field=url").split()
    return {p for p in map(path_key, urls) if p}


def summary(day: str, book: dict[str, dict]) -> str:
    counts = book.get(day) or {}
    parts = []
    for name, _ in BOTS:
        c = counts.get(name)
        parts.append(f"{name} {c['hits']}회(글 {c['posts']}편" + (f", 오류 {c['errors']}" if c["errors"] else "")
                     + (f", 진짜 구글 주소 {c['verified']}" if name == "구글" else "") + ")" if c else f"{name} 0회")
    trend = " ".join(f"{d[5:]}={(book[d].get('구글') or {}).get('verified', 0)}" for d in sorted(book))
    return f"우리 글을 읽어 간 검색 로봇({day}): " + " · ".join(parts) + f" / 구글 날짜별: {trend}"


def record(state: dict, today: date | None = None, log_dir: Path = LOG_DIR, own: set[str] | None = None) -> str | None:
    """어제까지 기록을 state 에 넣고 요약 한 줄 (오늘 이미 했으면 None)."""
    today = today or datetime.now().date()
    if state.get(TRIED) == f"{today}":
        return None
    state[TRIED] = f"{today}"
    day = f"{today - timedelta(days=1)}"
    state.pop("crawlers", None)  # 사주데이와 섞여 틀린 옛 기록 (12/22)
    book = state.setdefault(KEY, {})
    lines, opened = read_logs(log_dir, history=not book)
    if not opened:
        return "검색 로봇 방문 기록 실패: nginx 접속 기록을 못 읽음"
    own = own_paths() if own is None else own
    if not own:
        return "검색 로봇 방문 기록 실패: 공개 글 주소를 못 읽음"
    counts = count(lines, own)
    for d in (log_days(lines) | {day}) - {f"{today}"}:
        book.setdefault(d, counts.get(d, {}))
    for old in sorted(book)[:-KEEP_DAYS]:
        del book[old]
    return summary(day, book)
