"""공개 글의 '공식 안내 바로가기' 링크 감시 (코드만, 하루 한 번) — 12/28 #8898: 시험 홈페이지가 새로 열려 공식 링크 3개가 모두 없는 페이지가 됨.
링크는 글을 쓸 때만 열어 봤음(bot/sources.section).

공개 글을 일주일에 한 번씩 돌아가며(글 번호를 요일로 나눔) 링크를 열어 보고, '없는 페이지'가 확실한 것만 '바뀐 근거' 표시(bot/changed.py)
→ 갱신 작업이 새 주소로 고침. 접속 실패·차단(403)·시간 초과는 우리 서버 탓일 수 있어 표시하지 않음.
한계: 화면을 자바스크립트로만 그리면서 200 을 주는 누리집의 '없는 페이지'는 못 찾음 (공개 무렵 검수에서 직접 열어 봄).
"""
from __future__ import annotations

import datetime as dt
import html
import http.client
import re
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from . import changed, sources

DAYS = 7          # 모든 공개 글을 이 날수에 한 번씩
MAX_LINKS = 80    # 하루에 여는 링크 수
WORKERS = 4
READ_BYTES = 200_000
GONE_STATUS = (404, 410)
GONE_TEXT = re.compile(r"(?:요청하신|찾으시는)\s*페이지(?:를|가)\s*(?:찾을 수 없|존재하지 않)")
_LINK = re.compile(r'<li>\s*<a[^>]+href="(https?://[^"]+)"[^>]*>(.*?)</a>', re.I | re.S)


def links_in(content: str) -> list[str]:
    """목록 안의 공식 기관 링크 (나온 순서, 한 번씩). 독자 화면과 같은 주소로 본다: 법제처 옛 조문 팝업은 화면에서
    조문 주소로 바꿔 보여 줌(mu-plugin firstlab_fix_law_links) — 저장된 옛 주소를 열어 멀쩡한 글을 표시했음 (12/31 #389)."""
    urls = (sources.law_article_url(html.unescape(u), html.unescape(name)) for u, name in _LINK.findall(content or ""))
    return [u for u in dict.fromkeys(urls) if sources.is_official(u)]


def gone(url: str, opener=urllib.request.urlopen) -> bool:
    """'없는 페이지'가 확실하면 True (응답 404·410 또는 화면 글). 그 밖의 실패는 모르는 것으로 봄."""
    req = urllib.request.Request(urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%"),
                                 headers={"User-Agent": "Mozilla/5.0 (first-lab link check)"})
    try:
        with opener(req, timeout=sources.TIMEOUT) as resp:
            return bool(GONE_TEXT.search(resp.read(READ_BYTES).decode("utf-8", "ignore")))
    except urllib.error.HTTPError as e:
        return e.code in GONE_STATUS
    except (OSError, ValueError, http.client.HTTPException):  # 응답이 중간에 끊김(IncompleteRead) 포함
        return False


def run(today: dt.date | None = None, posts: dict | None = None, check=gone, flag=changed.flag) -> str:
    today = today or dt.date.today()
    if posts is None:
        from . import wpbulk
        posts = wpbulk.posts()
    todo = [(int(pid), url) for pid, p in posts.items()
            if p.get("status") == "publish" and int(pid) % DAYS == today.toordinal() % DAYS
            for url in links_in(p.get("content", ""))][:MAX_LINKS]
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        dead = [item for item, bad in zip(todo, pool.map(lambda item: check(item[1]), todo)) if bad]
    marked = []
    for pid, url in dead:
        marked += flag([pid], f"{today:%Y-%m-%d} 공식 링크가 없는 페이지: {url[:120]}")
    return f"공식 링크 열어 보기: {len(todo)}개 중 없는 페이지 {len(dead)}개, 재확인 표시 {len(marked)}건" + (
        f" ({', '.join(dict.fromkeys(str(pid) for pid, _ in dead))})" if dead else "")
