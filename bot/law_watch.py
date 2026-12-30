"""법령 변경 감시 (하루 1번, 키워드 수집 끝에 실행 — Claude 사용량 없음, 11/5 운영자 승인).

우리 글들이 근거로 쓴 법령(검수 기록의 law.go.kr 주소) 전체를 매일 열어 부칙의 시행일을 읽는다.
  - 앞으로 시행될 개정(오늘 ~ LOOKAHEAD_DAYS 안) → state["law_changes"] 에 저장
    → 읽기 API(/next) 의 law_changes 로 글쓰기 세션에 '바뀌는 제도' 글감으로 전달 (시행 몇 주 전에 선점)
  - 막 시행된 개정(최근 JUST_DAYS 안) → 그 법을 근거로 한 공개 글에 표시(LAW_META)
    → 글 갱신(bot/refresh.py)이 가장 먼저 '수치 재검증' 대상으로 고른다
공개 전 초안은 공개 직전 확인(bot/freshness.py)이 따로 막는다.
"""
from __future__ import annotations

import datetime as dt
from concurrent.futures import ThreadPoolExecutor
import json
import re
import urllib.parse
from pathlib import Path

from . import law_api, source_check
from .publisher import existing_post_id
from .review_gate import _ok
from .settings import wp_cli
from .state import add_log, load_state, save_state

QUEUE_DIR = Path(__file__).resolve().parent.parent / "wordpress" / "queue"
LOOKAHEAD_DAYS = 120   # 이 안에 시행되는 개정을 글감으로
JUST_DAYS = 30         # 최근 이 안에 시행된 개정은 기존 글 재검증
MAX_LAWS = 400         # 하루에 여는 법령 수 (11/5 검토: 150 이면 몇 주 안에 넘어 가나다순 뒤쪽 법령을 영영 안 봄 — 넘으면 기록에 남김)
EARLY_DAYS = 14        # 시행 이만큼 앞서 근거 글에 표시 (12/30: 시행된 뒤에야 표시해서, 1월 1일 바뀌는 세법 글이 그날부터 틀릴 뻔함)
EARLY_SINCE = "2026-12-30"  # 이날부터 확인 때 곧 시행될 개정도 봄 (그 전에 확인한 글은 못 봤을 수 있음)
UPCOMING_POSTS = 10    # 시행 예정 항목마다 저장하는 글 수 (목록 크기만 줄임 — 재검증 표시는 전부, 12/28)
UPCOMING_MAX = 150     # 저장하는 시행 예정 항목 수 (계산기 감시 bot/calc_watch 도 이 목록을 봄)
WORKERS = 6            # 동시에 여는 수 (law.go.kr 이 끊지 않을 정도)
from .changed import META as LAW_META, flag  # noqa: E402  '시행일 법령명' — 갱신 대상 표시 (bot/changed.py)
_EFFECTIVE = re.compile(r"(.{0,160}?)(?:개정규정은|이 법은|이 영은|이 규칙은|이 고시는)\s*(20\d\d)년\s*(\d{1,2})월\s*(\d{1,2})일부터\s*시행")


def law_name(base: str) -> str:
    plain = urllib.parse.unquote(base)
    return plain.rsplit("/", 1)[-1] if "/법령/" in plain else plain[-40:]


def watched_laws() -> dict[str, set[str]]:
    """근거 법령 주소 → 그 법을 근거로 쓴 글 키워드들 (큐 파일의 검수 기록에서)."""
    laws: dict[str, set[str]] = {}
    for path in QUEUE_DIR.glob("*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        keyword = str(data.get("keyword", "")).strip()
        for item in data.get("review") or []:
            if not _ok(item):
                continue
            for url in item.get("urls", []):
                key = law_key(str(url))
                if key:
                    laws.setdefault(key, set()).add(keyword)
    return laws


def cited_articles() -> dict[str, dict[str, set[str]]]:
    """근거 법령 주소 → {조문('제40조', 모르면 '') → 그 조문을 근거로 쓴 글 키워드들}."""
    out: dict[str, dict[str, set[str]]] = {}
    for path in QUEUE_DIR.glob("*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        keyword = str(data.get("keyword", "")).strip()
        for item in data.get("review") or []:
            if not _ok(item):
                continue
            for url in item.get("urls", []):
                key = law_key(str(url))
                if key:
                    art = source_check.claim_article(item, str(url)) or ""
                    out.setdefault(key, {}).setdefault(art, set()).add(keyword)
    return out


def law_key(url: str) -> str | None:
    """같은 법령을 하나로: '/법령/이름(/제N조)' → '/법령/이름', 조문 본문 주소는 lsiSeq 로.
    별표 PDF(flDownload)·조문 연결(lsLawLinkInfo) 등 본문 시행일을 못 읽는 주소는 뺀다."""
    if "law.go.kr" not in url:
        return None
    plain = urllib.parse.unquote(url)
    if "/법령/" in plain:
        return source_check.law_page(url)
    m = re.search(r"lsiSeq=(\d+)", url)
    if m and "lsInfo" in url:
        efyd = re.search(r"efYd=(\d+)", url)
        return f"https://www.law.go.kr/LSW/lsInfoR.do?lsiSeq={m.group(1)}" + (f"&efYd={efyd.group(1)}" if efyd else "")
    return None


def title_of(text: str) -> str:
    """법령 본문 머리의 이름 ('… 고용보험법 [시행 2026. 9. 18.]' → '고용보험법')."""
    m = re.search(r"([가-힣·ㆍ ]{2,40}?)\s*\[시행", text[:600])
    words = m.group(1).split() if m else []
    if not words:
        return ""
    if words[-1] in ("시행령", "시행규칙") and len(words) >= 2:  # '법인세법 시행령'
        return f"{words[-2]} {words[-1]}"
    return words[-1]


def effective_dates(text: str) -> list[tuple[dt.date, list[str]]]:
    """(시행일, 그 시행일에 바뀌는 조문들 — 모르면 빈 목록)."""
    out = []
    for ctx, y, m, d in _EFFECTIVE.findall(text):
        try:
            when = dt.date(int(y), int(m), int(d))
        except ValueError:
            continue
        ctx = re.sub(r"제1조\s*\(\s*시행일\s*\)", "", ctx)  # 부칙 '제1조(시행일)' 은 바뀌는 조문이 아님
        out.append((when, sorted(set(re.findall(r"제\d+조(?:의\d+)?", ctx)))))
    return out


def _safe(fn, default):
    """법령 하나를 읽다 생긴 오류(깨진 응답·XML 오류 등)는 그 법령만 건너뜀."""
    def run(name):
        try:
            return fn(name)
        except Exception:  # noqa: BLE001
            return default
    return run


def scan(laws: dict[str, set[str]], today: dt.date, fetcher=source_check.fetch, names: set | None = None,
         name_of: dict | None = None) -> tuple[list[dict], list[dict]]:
    """(앞으로 시행될 개정, 막 시행된 개정). names 를 주면 읽은 법령 이름을, name_of 를 주면 주소 → 이름을 모은다."""
    upcoming, just, seen = [], [], set()
    bases = sorted(laws)[:MAX_LAWS]
    if len(laws) > MAX_LAWS and names is not None:
        names.add(f"(법령 {len(laws) - MAX_LAWS}개는 한도를 넘어 못 봄 — MAX_LAWS 올리기)")
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        texts = dict(zip(bases, pool.map(fetcher, bases)))
    for base in bases:
        text = texts.get(base)
        if not text:
            continue
        name = title_of(text) or law_name(base)
        if names is not None:
            names.add(name)
        if name_of is not None:
            name_of[base] = name
        for when, articles in effective_dates(text):
            key = (name, when, tuple(articles))
            if key in seen:  # 같은 법을 다른 주소로 적은 경우 한 번만
                for item in upcoming + just:
                    if (item["law"], item["date"], tuple(item["articles"])) == (name, f"{when:%Y-%m-%d}", tuple(articles)):
                        item["posts"] = sorted(set(item["posts"]) | laws[base])
                continue
            seen.add(key)
            item = {"law": name, "url": base, "date": f"{when:%Y-%m-%d}", "articles": articles,
                    "posts": sorted(p for p in laws[base] if p), "key": f"{name}|{when:%Y-%m-%d}"}
            if today < when <= today + dt.timedelta(days=LOOKAHEAD_DAYS):
                upcoming.append(item)
            elif today - dt.timedelta(days=JUST_DAYS) <= when <= today:
                just.append(item)
    upcoming.sort(key=lambda x: x["date"])
    return upcoming, just


PROPOSAL_LIST = "https://opinion.lawmaking.go.kr/gcom/ogLmPp?pageIndex={page}"  # 국민참여입법센터 (부처)입법예고
PROPOSAL_PAGES = 5
_PROPOSAL_ROW = re.compile(r'href="/gcom/ogLmPp/(\d+)(?:\?[^"]*)?"[^>]*>([^<]+)</a>.*?소관부처[^>]*>\s*<p>([^<]*)</p>.*?접수기간">\s*<p>([^<]*)</p><p>~?([^<]*)</p>', re.S)


def _raw_text(url: str) -> str:
    got = source_check._raw(url)
    return got[0].decode("utf-8", "ignore") if got else ""


def matches(title: str, names: set[str]) -> str:
    """입법예고 제목이 우리 근거 법령의 개정인지 ('지방세법 시행령 일부개정령안' ↔ '지방세법 시행령'). 맞으면 그 이름."""
    compact = title.replace(" ", "")
    for name in sorted(names, key=len, reverse=True):  # 긴 이름 먼저 ('지방세법 시행령' 이 '지방세법' 보다 먼저)
        n = name.replace(" ", "")
        if n and compact.startswith(n) and re.match(r"(일부|전부)?개정|제정|폐지|시행", compact[len(n):] or "개정"):
            return name
    return ""


def proposals(names: set[str], fetch_page=_raw_text) -> tuple[list[dict], str]:
    """(입법예고 중 우리 근거 법령의 것 — 확정 아님·지켜볼 목록, 목록을 읽은 결과 한마디).
    0줄이면 '새 입법예고 없음'이 아니라 고장 — 접속이 안 된 것과 화면 형식이 바뀐 것을 나눠 적음 (12/25: 링크 뒤 '?pageIndex=1' 때문에 늘 0건)."""
    out, seen, rows, chars = [], set(), 0, 0
    for page in range(1, PROPOSAL_PAGES + 1):
        html = fetch_page(PROPOSAL_LIST.format(page=page))
        chars += len(html)
        for pid, title, ministry, start, end in _PROPOSAL_ROW.findall(html):
            rows += 1
            law = matches(title.strip(), names)
            if law and pid not in seen:
                seen.add(pid)
                out.append({"law": law, "title": title.strip(), "ministry": ministry.strip(),
                            "period": f"{start.strip()} ~ {end.strip()}", "url": f"https://opinion.lawmaking.go.kr/gcom/ogLmPp/{pid}"})
    note = f"목록 {rows}건 중" if rows else f"목록 화면 형식이 바뀜({chars}자)" if chars else "목록 접속 실패"
    return out, note


def api_changes(cited: dict[str, dict[str, set[str]]], name_of: dict[str, str], today: dt.date,
                api=law_api) -> tuple[list[dict], list[dict]]:
    """법제처 공개 API(시행일 기준 판)로 (앞으로 시행될 판, 막 시행된 판). 판마다 우리 글의 근거 조문이 실제로 바뀌는지 비교.
    부칙 읽기(scan)가 못 보는 '법 전체가 나중에 시행되는 개정'까지 잡고, 근거 조문이 안 바뀌는 판은 글 재검증 표시를 안 한다."""
    by_name: dict[str, dict[str, set[str]]] = {}
    for base, arts in cited.items():
        name = name_of.get(base)
        if name:
            for art, posts in arts.items():
                by_name.setdefault(name, {}).setdefault(art, set()).update(posts)

    def one(name: str) -> tuple[list[dict], list[dict]]:
        vers = api.versions(name)
        now = api.current(vers, today)
        if not now:
            return [], []
        arts = by_name[name]
        whole = sorted(p for p in arts.get("", set()) if p)  # 조문 번호 없이 법만 근거로 쓴 글
        def item(v: dict, changed: list[str]) -> dict:
            posts = set(whole) | {p for a in changed for p in arts[a] if p}
            return {"law": name, "url": "", "date": f"{v['date']:%Y-%m-%d}", "promulgated": str(v.get("promulgated") or ""), "articles": changed,
                    "posts": sorted(posts), "key": f"{name}|{v['date']:%Y-%m-%d}", "source": "법제처 API"}
        upcoming = []
        for v in (v for v in vers if today < v["date"] <= today + dt.timedelta(days=LOOKAHEAD_DAYS)):
            upcoming.append(item(v, []))
        for art in (a for a in arts if a):
            for ch in api.upcoming_changes(name, art, today, vers):
                for u in upcoming:
                    if u["date"] == f"{ch['date']:%Y-%m-%d}":
                        u["articles"].append(art)
                        u["posts"] = sorted(set(u["posts"]) | {p for p in arts[art] if p})
        just = []
        before = [v for v in vers if v["date"] < now["date"]]
        if before and today - now["date"] <= dt.timedelta(days=JUST_DAYS):
            changed = []
            for art in (a for a in arts if a):
                new, old = api.article(name, art, now), api.article(name, art, before[-1])
                if new and old and not api.same_text(new["text"], old["text"]):
                    changed.append(art)
            if changed or whole:
                just.append(item(now, changed))
        return upcoming, just

    upcoming, just = [], []
    names = sorted(by_name)[:MAX_LAWS]
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for up, js in pool.map(_safe(one, ([], [])), names):  # 법령 하나의 오류가 전체를 멈추지 않게 (11/5 검토)
            upcoming += up
            just += js
    return upcoming, just


def merge(old: list[dict], new: list[dict]) -> list[dict]:
    """같은 법·같은 시행일이면 API 결과(근거 조문까지 비교)를 쓴다."""
    by_key = {x["key"]: x for x in old}
    by_key.update({x["key"]: x for x in new})
    return sorted(by_key.values(), key=lambda x: x["date"])


def merge_core(upcoming: list[dict], core: list[dict]) -> list[dict]:
    """생활 핵심 법령 결과를 더함 — 바뀌는 조문 목록은 핵심 법령 것, 근거로 쓴 글 목록은 앞 결과 것을 지킴
    (12/28: 빈 글 목록이 덮어써서 소득세법 등 2027.1.1 개정에 걸린 글이 0편으로 보였음)."""
    posts = {x["key"]: x["posts"] for x in upcoming}
    return merge(upcoming, [{**c, "posts": c["posts"] or posts.get(c["key"], [])} for c in core])


def early(upcoming: list[dict], today: dt.date) -> list[dict]:
    """곧(EARLY_DAYS 안) 시행될 개정 가운데 근거로 쓴 글이 있는 것."""
    until = f"{today + dt.timedelta(days=EARLY_DAYS):%Y-%m-%d}"
    return [u for u in upcoming if u["posts"] and u["date"] <= until]


def seen_already(item: dict, verified: str) -> bool:
    """이 개정이 공포되고 시행이 EARLY_DAYS 안으로 다가온 뒤에 확인한 글이면 이미 보고 확인한 것."""
    window = f"{dt.date.fromisoformat(item['date']) - dt.timedelta(days=EARLY_DAYS):%Y-%m-%d}"
    return bool(item.get("promulgated")) and (verified or "")[:10] >= max(window, item["promulgated"], EARLY_SINCE)


def mark_posts(just: list[dict], post_id_of=None, wp=None, today: dt.date | None = None) -> list[str]:
    """막 시행된 개정의 근거 글에 재검증 표시 — 공개 글은 갱신(bot/refresh)이, 공개 대기 초안은 공개 직전 확인(bot/freshness)이 처리.
    12/17 #823: 공개 글에만 표시해서, 12/4 고시 개정(당류·식용유지류 시행일 1년 앞당김) 때 초안이던 GMO 글이 표시 없이
    12/16 옛 날짜 그대로 공개됨 ('막 시행' 항목은 한 번만 나오므로 그 뒤 공개돼도 다시 안 걸림).
    today 를 주면 아직 시행 전인 개정: 표시 날짜는 오늘, 시행일은 괄호에. 미리 표시한 개정은 시행된 날 다시 표시하지 않음."""
    from .changed import LIVE, META
    from .freshness import VERIFIED_META
    from .settings import wp_meta
    post_id_of, wp = post_id_of or existing_post_id, wp or wp_cli
    marked = []
    for item in just:
        for keyword in item["posts"]:
            post_id = post_id_of(keyword) if keyword else ""
            if not post_id or wp("post", "get", post_id, "--field=post_status").strip() not in LIVE:
                continue
            ahead = f"{item['law']} ({item['date']} 시행)"
            if ahead in (wp_meta(post_id, META, wp) or "") or seen_already(item, wp_meta(post_id, VERIFIED_META, wp)):
                continue
            marked += flag([post_id], f"{today:%Y-%m-%d} {ahead}" if today else f"{item['date']} {item['law']}", wp)
    return marked


# 우리 글이 아직 근거로 쓰지 않았어도 사람들이 많이 찾는 생활 법령 — 공포된 개정(시행 예정)을 '바뀌는 제도' 글감으로 (11/5 운영자
# '신규 정책처럼 한발 빠르게 쓸 수 있는 게 또 없나'). 시행령은 금액·요율이 자주 바뀌는 곳이라 같이 본다.
CORE_LAWS = (
    # 일·노동 (11/7 운영자 '주제 좁히기' — 일·세금·4대보험·지원금, '빠지는 거 없게 쓸모 있는 거 전부')
    "근로기준법", "근로기준법 시행령", "최저임금법", "최저임금법 시행령", "근로자퇴직급여 보장법", "근로자퇴직급여 보장법 시행령",
    "남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률", "남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률 시행령",
    "기간제 및 단시간근로자 보호 등에 관한 법률", "파견근로자 보호 등에 관한 법률", "임금채권보장법", "임금채권보장법 시행령",
    "구직자 취업촉진 및 생활안정지원에 관한 법률", "국민 평생 직업능력 개발법", "건설근로자의 고용개선 등에 관한 법률",
    "가사근로자의 고용개선 등에 관한 법률", "공휴일에 관한 법률", "관공서의 공휴일에 관한 규정",
    # 4대보험
    "고용보험법", "고용보험법 시행령", "고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률",
    "고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률 시행령", "산업재해보상보험법", "산업재해보상보험법 시행령",
    "국민연금법", "국민연금법 시행령", "국민건강보험법", "국민건강보험법 시행령", "국민건강보험법 시행규칙",
    "노인장기요양보험법", "노인장기요양보험법 시행령",
    # 세금
    "소득세법", "소득세법 시행령", "소득세법 시행규칙", "조세특례제한법", "조세특례제한법 시행령", "국세기본법", "국세기본법 시행령",
    "부가가치세법", "부가가치세법 시행령", "상속세 및 증여세법", "상속세 및 증여세법 시행령", "종합부동산세법", "종합부동산세법 시행령",
    "지방세법", "지방세법 시행령", "지방세특례제한법", "지방세특례제한법 시행령", "고향사랑 기부금에 관한 법률",
    # 복지·지원금
    "기초연금법", "기초연금법 시행령", "아동수당법", "아동수당법 시행령", "국민기초생활 보장법", "국민기초생활 보장법 시행령",
    "주거급여법", "주거급여법 시행령", "의료급여법", "긴급복지지원법", "긴급복지지원법 시행령", "한부모가족지원법", "장애인연금법",
    "장애인복지법", "노인복지법", "영유아보육법", "모자보건법", "에너지법",
    "사회보장급여의 이용ㆍ제공 및 수급권자 발굴에 관한 법률", "국가유공자 등 예우 및 지원에 관한 법률",
    # 주거
    "주택임대차보호법", "주택임대차보호법 시행령",
)
# 해마다 고시로 나오는 기준값 — 고시가 나오면 그날 글감 ('2027년 최저임금 확정'처럼 발표 직후 검색이 몰림)
NOTICE_QUERIES = (("최저임금", "고용노동부"), ("기준 중위소득", "보건복지부"), ("기초연금 선정기준액", "보건복지부"),
                  ("기준소득월액", "보건복지부"), ("장기요양위원회", "보건복지부"), ("구직급여", "고용노동부"))
NOTICE_DAYS = 120             # 최근 이만큼 안에 고시됐거나 아직 시행 전인 고시


def core_changes(today: dt.date, api=law_api, names=None) -> list[dict]:
    """생활 핵심 법령의 시행 예정 판 (LOOKAHEAD_DAYS 안) + 바로 앞 판과 비교해 실제로 바뀌는 조문 (글쓴이가 무엇을 쓸지 알게).
    바뀌는 조문이 없으면(부칙·별표만 등) 글감에서 뺌."""
    def one(name: str) -> list[dict]:
        vers = api.versions(name)
        now = api.current(vers, today)
        prev = api.all_articles(now) if now else {}
        items = []
        for v in (v for v in vers if today < v["date"] <= today + dt.timedelta(days=LOOKAHEAD_DAYS)):
            after = api.all_articles(v)
            changed = api.changed_articles(prev, after) if prev and after else []
            prev = after or prev
            if changed:
                items.append({"law": name, "url": f"https://www.law.go.kr/법령/{name.replace(' ', '')}", "date": f"{v['date']:%Y-%m-%d}",
                              "promulgated": str(v.get("promulgated") or ""), "articles": changed, "posts": [], "key": f"{name}|{v['date']:%Y-%m-%d}", "source": "생활 핵심 법령"})
        return items

    out = []
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for items in pool.map(_safe(one, []), names or CORE_LAWS):
            out += items
    return out


def _date8(text: str) -> dt.date | None:
    return dt.date(int(text[:4]), int(text[4:6]), int(text[6:8])) if re.fullmatch(r"\d{8}", text or "") else None


def notice_changes(today: dt.date, fetch=law_api.fetch) -> list[dict]:
    """해마다 나오는 기준값 고시(행정규칙) 중 최근 고시됐거나 아직 시행 전인 것 → 글감."""
    import xml.etree.ElementTree as ET
    out, seen = [], set()
    for query, ministry in NOTICE_QUERIES:
        xml = fetch("search", "admrul", query=query, display="10", sort="ddes")
        if not xml:
            continue
        for r in ET.fromstring(xml).iter("admrul"):
            name, key = (r.findtext("행정규칙명") or "").strip(), r.findtext("행정규칙일련번호") or ""
            issued, starts = _date8(r.findtext("발령일자") or ""), _date8(r.findtext("시행일자") or "")
            if (not name or key in seen or (r.findtext("소관부처명") or "") != ministry or not issued
                    or "변경승인" in name or re.search(r"안\s*고시$", name)):  # 통계 승인 절차·확정 전 '○○안 고시'는 뺌
                continue
            if today - issued <= dt.timedelta(days=NOTICE_DAYS) or (starts and starts > today):
                seen.add(key)
                out.append({"law": name, "url": f"https://www.law.go.kr/행정규칙/{name.replace(' ', '')}",
                            "date": f"{(starts or issued):%Y-%m-%d}", "articles": [], "posts": [],
                            "key": f"고시|{key}", "source": f"{ministry} 고시 ({issued:%Y-%m-%d} 발령)"})
    return out


def watched_rules() -> dict[tuple[str, str], set[str]]:
    """근거로 쓴 행정규칙·자치법규 (종류, 이름) → 그것을 근거로 쓴 글 키워드들 (bot/law_rules, 11/6)."""
    from .law_rules import rule_of
    rules: dict[tuple[str, str], set[str]] = {}
    for path in QUEUE_DIR.glob("*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        keyword = str(data.get("keyword", "")).strip()
        for item in data.get("review") or []:
            for url in item.get("urls", []) if _ok(item) else []:
                rule = rule_of(str(url))
                if rule:
                    rules.setdefault(rule, set()).add(keyword)
    return rules


def rule_changes(rules: dict[tuple[str, str], set[str]], seen: dict[str, str], today: dt.date,
                 versions=None) -> tuple[list[dict], list[dict], dict[str, str]]:
    """행정규칙·자치법규: 시행 예정 판(LOOKAHEAD_DAYS 안) → 글감, 지난번과 다른 판이 시행 중이면 → 근거 글 재검증.
    seen: {'종류|이름': 지난번 본 시행 중 판 일련번호}. 처음 보는 것은 기록만 (지금 판으로 이미 썼으니 재검증 안 함)."""
    from .law_rules import current
    from .law_rules import versions as _versions
    versions = versions or _versions
    upcoming, just, now_seen = [], [], dict(seen)

    def one(rule):
        return rule, _safe(lambda r: versions(*r), [])(rule)
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        results = list(pool.map(one, rules))
    for (kind, name), vers in results:
        if not vers:
            continue
        key, posts = f"{kind}|{name}", sorted(k for k in rules[(kind, name)] if k)
        url = f"https://www.law.go.kr/{kind}/{name}"
        cur = current(vers, today)
        if cur and seen.get(key) and seen[key] != cur["seq"]:
            just.append({"law": name, "url": url, "date": f"{(cur['start'] or today):%Y-%m-%d}", "articles": [], "posts": posts,
                         "key": f"{key}|{cur['seq']}", "source": f"{kind} 개정"})
        if cur:
            now_seen[key] = cur["seq"]
        for v in vers:
            if v["start"] and today < v["start"] <= today + dt.timedelta(days=LOOKAHEAD_DAYS):
                upcoming.append({"law": name, "url": url, "date": f"{v['start']:%Y-%m-%d}", "articles": [], "posts": posts,
                                 "key": f"{key}|{v['seq']}", "source": f"{kind} 시행 예정"})
    return upcoming, just, now_seen


def keep_upcoming(upcoming: list[dict], done: list[str]) -> list[dict]:
    """아직 안 쓴 항목을 앞에, 쓴 항목을 뒤에 두고 UPCOMING_MAX 개까지 (같은 무리 안에서는 원래 순서)."""
    gone = set(done)
    return sorted(upcoming, key=lambda u: u.get("key") in gone)[:UPCOMING_MAX]


# ── 입법예고안으로 쓴 글 (12/16 #928: 시행령 '입법예고안 기준·확정 전'으로 썼는데 12/8 공포됨 — 근거 기록에 law.go.kr 주소가
# 없어 위 감시가 못 봄) — 글 본문에서 입법예고·개정안 문장의 법령 이름을 뽑아, 그 법령에 새 판(공포)이 생기면 재확인 표시.
# '시행령이나 지침이 나와야 알 수 있어요'·'시행령이 나온 뒤 따로 봐야 해요' — 입법예고라고 안 써도 아직 없는 시행령을 기다리는 문장
# (12/25 #7706: 새 법의 시행령이 12/15 공포됐는데 '나와야 안다'로 공개 직전까지 남음 — 입법예고·개정안 문장만 봐서 못 찾음)
PENDING_RULE = r"(?:시행령|시행규칙)[^.。]{0,12}?(?:나와야|나온 뒤|나온 후|나오면|정해지면|마련되면)"
PROPOSAL_ONLY = re.compile(r"입법예고|(?:제정|개정)(?:령|규칙|법률)?안")
PROPOSAL_TEXT = re.compile(PROPOSAL_ONLY.pattern + "|" + PENDING_RULE)
PROPOSAL_MAX_NAMES = 300   # 하루에 여는 이름 수 (공개 글 먼저)
PROPOSAL_RECENT_DAYS = 90  # 입법예고 날짜가 글에 없으면 최근 이 안에 공포된 판을 '그 안이 확정된 것'으로 봄
OTHER_LAW = "타법개정"      # 다른 법이 바뀌며 이름·조문 번호만 고친 판 — 입법예고한 그 개정이 아님


DONE_TEXT = re.compile(r"(?:공포|시행)(?:됐|돼|되어|되었)")   # '개정안을 발표했고 12월 10일부터 시행됐어요' — 이미 확정 내용으로 고친 문단 (#1397)
STILL_TEXT = re.compile(r"확정 전|확정되|아직")
_SUB_RULE = re.compile(r"(시행령|시행규칙)")


def _base_law(name: str) -> str:
    return re.sub(r" ?(?:시행령|시행규칙)$", "", name)


def proposal_dates(text: str) -> dict[str, dt.date | None]:
    """본문 중 입법예고·개정안을 말하는 문단(p·li·tr·a)의 법령 이름 후보 (bot/calc_watch.laws_in) → 이 날 뒤에 공포된 판만 새것(모르면 None).
    날짜는 '…기준 아직' 문장, 없으면 입법예고를 말하는 문장에서만 읽는다 ('2026년 10월 1일 입법예고했고').
    이름 없이 '같은 법 시행령 개정령안'·'시행령 개정안'이라고만 쓰면 그 문단들의 법(없으면 글에 나온 법)에 붙인다 (12/24 #2875)."""
    from .calc_watch import laws_in
    from .expiry import sentence_dates
    segs = [re.sub(r"<[^>]+>", " ", seg) for seg in re.split(r"</(?:p|li|tr|a|h\d)>", text) if PROPOSAL_TEXT.search(seg)]
    segs = [seg for seg in segs if STILL_TEXT.search(seg) or not DONE_TEXT.search(seg)]
    if not segs:
        return {}
    said = " ".join(segs)
    # 기다리는 문장('시행령이 나와야')에는 법 이름이 거의 없음 ('법 원문은 …에서 법 이름으로' 같은 말만) → 그 문단은 이름을 안 뽑고 글 전체의 법에 붙임
    names = {n for seg in segs if PROPOSAL_ONLY.search(seg) for n in laws_in(seg)}
    basis = " ".join(re.findall(r'class="fl-basis"[^>]*>(.*?)</p>', text, re.S))  # 절 끝 '근거:' 줄의 법이 먼저 (글 전체는 잘린 이름이 많음)
    bases = ({_base_law(n) for n in names} or {_base_law(n) for n in laws_in(re.sub(r"<[^>]+>", " ", basis))}
             or {_base_law(n) for n in laws_in(re.sub(r"<[^>]+>", " ", text))})
    kinds = set(_SUB_RULE.findall(said))
    if kinds:
        # '의료법 제34조, 의료법 시행규칙 개정안' → 안인 것은 시행규칙. 법 자체를 '안'이라고 쓴 때만 법도 봄
        names = {f"{base} {kind}" for base in bases for kind in kinds}
        names |= {b for b in bases if re.search(re.escape(b) + r"\s*(?:일부|전부)?\s*개정(?:법률)?안", said)}
    # 'O월 O일 기준으로 아직 공포되지 않았어요' — 그날까지 나온 판은 글쓴이가 이미 본 것 (12/26 #2842: 9/30 개정을 새것으로 표시)
    plain = re.sub(r"<[^>]+>", " ", text)
    seen = [d for m in re.finditer(r"([^.。]{0,40})기준[^.。]{0,60}아직", plain) for d in sentence_dates(m.group(1))]
    days = [d for seg in segs for m in re.finditer(r"([^.。]{0,40})입법예고", seg) for d in sentence_dates(m.group(1))]
    # '12월 9일까지 의견을 받은 뒤 확정' — 의견 받는 동안에는 공포될 수 없음 (12/30 #1878: 예고일이 없어 9/29 의 다른 개정을 '확정'으로 표시, 계속 보류)
    closes = [d for m in re.finditer(r"([^.。]{0,40})까지[^.。]{0,60}의견", plain) for d in sentence_dates(m.group(1))]
    start = max(seen) if seen else max(closes) if closes else min(days) if days else None
    return dict.fromkeys(names, start)


def proposal_laws(text: str) -> set[str]:
    return set(proposal_dates(text))


def _confirmed(versions_: list[dict], seen: int | None, proposed: dt.date | None, today: dt.date) -> bool:
    """글이 '안'이라고 말한 개정이 공포됐나. 본 적 있으면 그 뒤 새 판, 처음 보면 입법예고일(없으면 최근 90일) 뒤에 공포된 판."""
    own = [v for v in versions_ if v.get("kind") != OTHER_LAW]
    if seen:  # 0 = 그때는 이름을 못 찾음 → 본 적 없는 것 (12/27 #1403: 줄임 이름을 찾게 되자 옛 판까지 '새로 공포'로 표시)
        return any(int(v["mst"] or 0) > seen for v in own)
    since = proposed or today - dt.timedelta(days=PROPOSAL_RECENT_DAYS)
    return any(v.get("promulgated") and v["promulgated"] > since for v in own)


def promulgated_proposals(posts: dict[str, dict], seen: dict[str, int], today: dt.date,
                          versions=law_api.versions, full_name=law_api.full_name) -> tuple[dict[str, list[str]], dict[str, int]]:
    """입법예고안 문장의 법령이 공포된 글 → {글 번호: [법령]}, 새 기록('글 번호|이름' → 가장 큰 법령일련번호).
    기록은 글마다 따로: 이름만 기록하면 감시 시작 전에 공포됐거나(12/23 #2857 — 12/15 공포, 감시는 12/16 부터) 이미 기록된 법을
    나중 글이 인용할 때 놓침. 한 번 표시한 판은 다시 표시하지 않음."""
    from .changed import LIVE
    order = sorted(posts.items(), key=lambda kv: kv[1].get("status") != "publish")  # 공개 글 먼저
    dates_of = {pid: proposal_dates(f"{post.get('title', '')}\n{post.get('content', '')}")
                for pid, post in order if post.get("status") in LIVE}
    names = list(dict.fromkeys(name for dates in dates_of.values() for name in sorted(dates)))
    found = {}
    for name in names[:PROPOSAL_MAX_NAMES]:
        try:
            found[name] = versions(name)
            if not found[name]:
                full = full_name(name)
                found[name] = versions(full) if full else []
        except Exception:  # noqa: BLE001 - 못 열면 다음 날
            continue
    hits: dict[str, list[str]] = {}
    record: dict[str, int] = {}
    for pid, dates in dates_of.items():
        for name in sorted(dates):
            key = f"{pid}|{name}"
            old = seen.get(key)
            if name not in found:
                if old is not None:
                    record[key] = old
                continue
            if _confirmed(found[name], old, dates[name], today):
                hits.setdefault(pid, []).append(name)
            record[key] = max((int(v["mst"] or 0) for v in found[name]), default=0)
    return hits, record


def mark_promulgated(today: dt.date, bulk=None, wp=None) -> str:
    from . import wpbulk
    state = load_state()
    posts = bulk if bulk is not None else wpbulk.posts()
    hits, record = promulgated_proposals(posts, state.get("proposal_versions") or {}, today)
    marked = []
    for pid, names in hits.items():
        marked += flag([pid], f"{today:%Y-%m-%d} 입법예고안 법령 공포: {', '.join(names)[:120]}", wp)
    state = load_state()
    state["proposal_versions"] = record
    save_state(state)
    laws = {key.split("|", 1)[1] for key in record}
    return f"입법예고안 법령 {len(laws)}개 · 새로 공포 → 재확인 표시 {len(marked)}편" + (f"({', '.join(marked[:10])})" if marked else "")


def run(today: dt.date | None = None) -> str:
    today = today or dt.date.today()
    laws = watched_laws()
    names: set[str] = set()
    name_of: dict[str, str] = {}
    upcoming, just = scan(laws, today, names=names, name_of=name_of)
    api_note = "법제처 API 없음 → 부칙 읽기만"
    if law_api.available():
        try:
            api_up, api_just = api_changes(cited_articles(), name_of, today)
            upcoming, just = merge(upcoming, api_up), merge(just, api_just)
            hit = sum(1 for x in api_up if x["articles"])
            api_note = f"법제처 API 시행 예정 판 {len(api_up)}건 중 근거 조문 바뀜 {hit}건"
        except Exception as e:  # noqa: BLE001 - API 이상(XML 깨짐 포함)이어도 부칙 읽기 결과는 저장
            api_note = f"법제처 API 실패({type(e).__name__}) → 부칙 읽기만"
        try:  # 우리 글과 상관없는 생활 핵심 법령·해마다 나오는 기준값 고시 (먼저 쓸 글감)
            from .calc_watch import calc_laws  # 계산기 근거 법령도 같이 (개정되면 계산기 값 고치기 — bot/calc_watch.py)
            watch = sorted(set(CORE_LAWS) | {law for laws_ in calc_laws().values() for law in laws_})
            core, notices = core_changes(today, names=watch), notice_changes(today)
            upcoming = merge_core(upcoming, core + notices)
            api_note += f", 생활 핵심 법령 시행 예정 {len(core)}건, 기준값 고시 {len(notices)}건"
        except Exception as e:  # noqa: BLE001
            api_note += f", 핵심 법령·고시 실패({type(e).__name__})"
        try:  # 근거로 쓴 행정규칙(고시)·자치법규(조례) — 화면이 껍데기라 부칙 읽기로는 못 봤음 (bot/law_rules, 11/6)
            rules = watched_rules()
            r_up, r_just, rule_seen = rule_changes(rules, load_state().get("rule_versions") or {}, today)
            upcoming, just = merge(upcoming, r_up), merge(just, r_just)
            api_note += f", 행정규칙·자치법규 {len(rules)}개(시행 예정 {len(r_up)}·개정 {len(r_just)})"
        except Exception as e:  # noqa: BLE001
            rule_seen = None
            api_note += f", 행정규칙·자치법규 실패({type(e).__name__})"
    else:
        rule_seen = None
    pre, pre_note = proposals(names)
    marked = mark_posts([j for j in just if j["posts"]])
    ahead = mark_posts(early(upcoming, today), today=today)
    if law_api.available():
        try:
            api_note += ", " + mark_promulgated(today)
        except Exception as e:  # noqa: BLE001
            api_note += f", 입법예고안 법령 확인 실패({type(e).__name__})"
        try:
            from . import value_watch, wpbulk
            api_note += ", " + value_watch.run(today, wpbulk.posts())
        except Exception as e:  # noqa: BLE001
            api_note += f", 글 속 값 확인 실패({type(e).__name__})"

    state = load_state()  # 저장 때 다른 실행 기록과 합쳐짐 (bot/state.save_state)
    # 이미 글을 쓴(또는 건너뛴) 항목은 뒤로 — 60칸이 쓴 항목으로 차서 새 글감이 잘리던 일 (11/7: 60건 모두 쓴 것, 새 글감 0)
    upcoming = keep_upcoming(upcoming, state.get("law_changes_done") or [])
    upcoming = [{**u, "posts": (u.get("posts") or [])[:UPCOMING_POSTS]} for u in upcoming]
    state["law_changes"] = {"checked": f"{today:%Y-%m-%d}", "upcoming": upcoming, "proposals": pre[:30]}
    if rule_seen is not None:
        state["rule_versions"] = rule_seen
    msg = (f"법령 감시: 근거 법령 {len(laws)}개 확인, 앞으로 시행 {len(upcoming)}건({api_note}), "
           f"입법예고 {len(pre)}건({pre_note}, 확정 아님), 막 시행 {len(just)}건(재검증 표시 {len(marked)}편), {EARLY_DAYS}일 안 시행(미리 표시 {len(ahead)}편)")
    add_log(state, True, msg)
    save_state(state)
    return msg


if __name__ == "__main__":
    print(run(), flush=True)
