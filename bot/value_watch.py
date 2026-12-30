"""글에 적은 값이 새 값으로 바뀌었는지 매일 봄 (law_watch.run 이 부름) → 바뀐 글에 재확인 표시 (bot/changed.flag).

  최저임금: 새해 값이 정해졌는데 옛 값만 있는 글 (12/30 #885·#821: 이틀 뒤면 옛 시급만 남음)
  고시: '행정예고'라고 쓴 고시가 발령된 글 (12/30 #808: 11/27 에 확정된 금액을 한 달 뒤에도 '예고안'이라고 함)
표시는 같은 일로 한 번만 한다 (확인하고 그대로 두기로 한 글을 날마다 다시 표시하지 않게).
"""
from __future__ import annotations

import datetime as dt
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from . import changed, law_api

WAGE_DATA = Path(__file__).resolve().parent.parent / "wordpress/themes/first-lab/calculators/data/part-time-pay.json"
OLD_WAGES = {2025: 10030, 2026: 10320}  # 계산기 값은 새해에 바뀌며 옛 값이 사라짐
NEXT_YEAR_FROM = (12, 15)               # 이때부터 새해 값이 글에 있어야 함
NOTICE_NAME = re.compile(r"「([^」]{4,60}?고시)」")
NOTICE_RECENT_DAYS = 90


def _plain(html_: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html_ or ""))


def min_wages(path: Path = WAGE_DATA) -> dict[int, int]:
    data = json.loads(path.read_text(encoding="utf-8"))
    found = [data, *(one.get("values") or {} for one in data.get("scheduled") or [])]
    return {**OLD_WAGES, **{int(v["min_wage_year"]): int(v["min_wage"]) for v in found if v.get("min_wage") and v.get("min_wage_year")}}


def stale_min_wage(text: str, today: dt.date, wages: dict[int, int] | None = None) -> str:
    """옛 최저임금만 있고 지금(12월 중순부터는 새해) 값이 없으면 그 까닭."""
    wages = wages or min_wages()
    year = today.year + ((today.month, today.day) >= NEXT_YEAR_FROM)
    if year not in wages:
        return ""
    has = lambda won: re.search(rf"(?<![\d,]){won:,}\s*원", text)  # noqa: E731
    if has(wages[year]) or not any(has(won) for y, won in wages.items() if y < year):
        return ""
    return f"최저임금 {year}년 값({wages[year]:,}원) 없음"


def issued_notices(text: str, today: dt.date, fetch=law_api.fetch) -> list[str]:
    """'행정예고'라고 쓴 고시 중 그 뒤 발령된 것: '○○ 고시 제2026-78호(2026-11-27)'."""
    from .expiry import sentence_dates
    if "행정예고" not in text:
        return []
    said = [d for s in re.split(r"(?<=[.。])\s", text) if "행정예고" in s for d in sentence_dates(s)]
    since = min(said) if said else today - dt.timedelta(days=NOTICE_RECENT_DAYS)
    out = []
    for name in dict.fromkeys(NOTICE_NAME.findall(text)):
        if re.search(re.escape(name) + r"[^.]{0,20}(?:제\d{4}-\d+호|발령|확정)", text):
            continue  # 이미 확정 고시로 고친 글
        for row in ET.fromstring(fetch("search", "admrul", query=name, display="5", sort="ddes")).iter("admrul"):
            date, title = re.sub(r"\D", "", row.findtext("발령일자") or ""), (row.findtext("행정규칙명") or "").strip()
            if title.replace(" ", "") == name.replace(" ", "") and len(date) == 8 and since < (day := dt.datetime.strptime(date, "%Y%m%d").date()) <= today:
                out.append(f"{name} 제{(row.findtext('발령번호') or '').strip()}호({day})")
                break
    return out


def run(today: dt.date, posts: dict[str, dict], wp=None, fetch=law_api.fetch) -> str:
    wages, marked = min_wages(), {"최저임금": [], "고시": []}
    for pid, post in posts.items():
        if post.get("status") not in changed.LIVE:
            continue
        text, seen = _plain(f"{post.get('title', '')}\n{post.get('content', '')}"), (post.get("meta") or {}).get(changed.META, "")
        reasons = [("최저임금", stale_min_wage(text, today, wages))]
        try:
            reasons += [("고시", f"행정예고한 고시 발령: {x}") for x in issued_notices(text, today, fetch)]
        except Exception:  # noqa: BLE001 - 못 열면 다음 날
            pass
        for kind, why in reasons:
            if why and why not in seen:
                marked[kind] += changed.flag([pid], f"{today:%Y-%m-%d} {why}", wp)
    return "글 속 값: " + ", ".join(f"{k} {len(v)}편" + (f"({', '.join(v[:8])})" if v else "") for k, v in marked.items()) + " 재확인 표시"
