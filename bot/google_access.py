"""구글이 우리 사이트에 들어올 수 있는지 구글에 직접 묻기 (하루 한 번, bot/run) — 서치콘솔 API, 읽기 전용.

12/22 운영자 '진짜 문제 없는 거 맞나': 글마다 '색인 안 함'만 보고 '기술 문제 없음'이라 했는데, 구글이 사이트맵을 마지막으로 받아 간 때와
robots.txt·첫 화면을 여는 데 성공했는지는 기록이 없었음 → 매일 남겨 '못 들어옴'과 '안 들어옴'을 구분한다.
기록: state["google_access"] = {date, sitemaps: [...], home: {...}, blocked: [막힌 이유]}.
"""
from __future__ import annotations

import urllib.parse
from datetime import date, datetime

from .index_check import API, crawl_kst
from .search_console import KEY_FILE, SCOPES, SITE_URL, available

KEY = "google_access"
SITEMAPS_API = "https://www.googleapis.com/webmasters/v3/sites/{site}/sitemaps"
OK_FETCH = ("", "SUCCESSFUL", "PAGE_FETCH_STATE_UNSPECIFIED")


def _session():
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account
    return AuthorizedSession(service_account.Credentials.from_service_account_file(str(KEY_FILE), scopes=SCOPES))


def fetch(session) -> tuple[list[dict], dict]:
    """(사이트맵 목록, 첫 화면 검사 결과) 구글 응답 그대로."""
    maps = session.get(SITEMAPS_API.format(site=urllib.parse.quote(SITE_URL, safe="")), timeout=60)
    maps.raise_for_status()
    home = session.post(API, json={"inspectionUrl": SITE_URL, "siteUrl": SITE_URL}, timeout=60)
    home.raise_for_status()
    return (maps.json().get("sitemap") or [],
            (home.json().get("inspectionResult") or {}).get("indexStatusResult") or {})


def summarize(maps: list[dict], home: dict, today: str) -> dict:
    sitemaps = [{"path": m.get("path", ""), "submitted": crawl_kst(m.get("lastSubmitted", "")),
                 "read": crawl_kst(m.get("lastDownloaded", "")), "pending": bool(m.get("isPending")),
                 "errors": int(m.get("errors") or 0), "warnings": int(m.get("warnings") or 0),
                 "urls": sum(int(c.get("submitted") or 0) for c in m.get("contents") or [])} for m in maps]
    out = {"date": today, "sitemaps": sitemaps,
           "home": {"coverage": home.get("coverageState", ""), "last_crawl": crawl_kst(home.get("lastCrawlTime", "")),
                    "robots": home.get("robotsTxtState", ""), "fetch": home.get("pageFetchState", ""),
                    "indexing": home.get("indexingState", "")}}
    blocked = []
    if not sitemaps:
        blocked.append("서치콘솔에 제출된 사이트맵 없음")
    blocked += [f"사이트맵 오류 {s['errors']}건 {s['path']}" for s in sitemaps if s["errors"]]
    blocked += [f"제출했지만 한 번도 안 읽음 {s['path']}" for s in sitemaps if not s["read"]]
    if out["home"]["robots"] == "DISALLOWED":
        blocked.append("robots.txt 가 구글을 막음")
    if out["home"]["fetch"] not in OK_FETCH:
        blocked.append(f"첫 화면 열기 실패 {out['home']['fetch']}")
    return out | {"blocked": blocked}


def line(s: dict) -> str:
    maps = " · ".join(f"{urllib.parse.urlparse(m['path']).path} 주소 {m['urls']}개, 구글이 읽음 {m['read'] or '없음'}"
                      f"(제출 {m['submitted'] or '-'}, 오류 {m['errors']})" for m in s["sitemaps"]) or "없음"
    h = s["home"]
    return (f"구글 접근 점검: 사이트맵 {maps} / 첫 화면 {h['coverage'] or '-'}, 읽음 {h['last_crawl'] or '없음'}, "
            f"robots {h['robots'] or '-'}, 열기 {h['fetch'] or '-'} / 막힘: {', '.join(s['blocked']) or '없음'}")


def record(state: dict, today: date | None = None, fetcher=None) -> tuple[bool, str] | None:
    """(정상인가, 요약 한 줄). 오늘 이미 물었거나 서치콘솔 키가 없으면 None. 실패해도 하루 한 번만 (다음 날 다시)."""
    day = f"{today or datetime.now().date()}"
    if (state.get(KEY) or {}).get("date") == day or (fetcher is None and not available()):
        return None
    try:
        maps, home = fetcher() if fetcher else fetch(_session())
    except Exception as e:  # noqa: BLE001 - 앞 기록은 두고 날짜만 바꿔 매분 되풀이하지 않게
        state[KEY] = (state.get(KEY) or {}) | {"date": day}
        return False, f"구글 접근 점검 실패: {type(e).__name__} {str(e)[:150]}"
    state[KEY] = summarize(maps, home, day)
    return not state[KEY]["blocked"], line(state[KEY])
