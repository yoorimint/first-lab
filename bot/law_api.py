"""법제처 국가법령정보 공동활용 API(DRF) 읽기 — 법령 사이트 화면 읽기 대신 쓰는 정식 통로.

어디서 부르든 같은 함수:
  - 서버: 비밀값 LAW_OPEN_API_OC 로 법제처에 직접 (신청할 때 이 서버 주소를 등록함)
  - 글쓰기·감시 세션(다른 컴퓨터): 사이트 통로 /wp-json/firstlab/v1/law (환경 변수 FIRSTLAB_API_TOKEN, first-lab-api.php)
  - 둘 다 없거나 실패: None → 부르는 쪽이 예전 화면 읽기로 (끊기지 않게)

확인용: python3 -m bot.law_api search law query=고용보험법
        python3 -m bot.law_api service law MST=<법령일련번호> JO=004000
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from .config import SECRETS_FILE, load_secrets

OC_SECRET = "LAW_OPEN_API_OC"
DRF = "https://www.law.go.kr/DRF/{page}.do"
PROXY = "https://first-lab.kr/wp-json/firstlab/v1/law"
PAGES = {"search": "lawSearch", "service": "lawService"}
TIMEOUT = 30


def _server_oc() -> str:
    try:
        return load_secrets(SECRETS_FILE).get(OC_SECRET, "") if SECRETS_FILE.exists() else ""
    except OSError:  # 권한 없음 등
        return ""


def _get(url: str, headers: dict | None = None) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "first-lab-bot", **(headers or {})})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as res:  # noqa: S310 — 고정된 법제처·우리 사이트 주소
        return res.read().decode("utf-8", "ignore")


def fetch(kind: str, target: str = "law", **params) -> str | None:
    """kind: search(목록) | service(본문). 결과 XML 글자, 못 받으면 None."""
    if kind not in PAGES:
        raise ValueError(f"kind 는 {'/'.join(PAGES)}")
    try:
        oc = _server_oc()
        if oc:
            query = urllib.parse.urlencode({"OC": oc, "target": target, "type": "XML", **params})
            body = _get(DRF.format(page=PAGES[kind]) + "?" + query)
            return None if not body or is_error(body) or is_maintenance(body) else body
        got = via_site(kind, target, **params)
        return got.get("body") if got and got.get("status") == 200 else None
    except (OSError, ValueError):  # 연결 끊김·시간 초과·JSON 아님 → 화면 읽기로
        return None


def is_maintenance(body: str) -> bool:
    """법제처 시스템 점검 중에는 XML 대신 '시스템 점검' HTML 화면을 200 으로 돌려준다 (11/14 새벽: XML 로 읽다 'mismatched tag' —
    새 법 감시·글 올리기 실패, 공개 직전 확인이 숫자를 '사라짐'으로 봐 08:56 공개 후보 3편을 모두 보류). 받은 것이 없는 것으로 본다."""
    head = (body or "")[:3000]
    return "<!doctype html" in head[:300].lower() or "시스템 점검" in head


def is_error(body: str) -> bool:
    """법제처는 오류도 200 으로 돌려준다: <Response><result>…실패…</result> (사용자 검증·필수 입력값)."""
    return "<Response>" in body[:200] and "실패" in body[:400]


def via_site(kind: str, target: str = "law", **params) -> dict | None:
    """사이트 통로 응답 그대로 ({status, body, request(OC 가림)}). 토큰 없으면 None."""
    token = os.environ.get("FIRSTLAB_API_TOKEN", "")
    if not token:
        return None
    query = urllib.parse.urlencode({"kind": kind, "target": target, **params})
    return json.loads(_get(PROXY + "?" + query, {"X-Firstlab-Token": token}))


def _date(text: str) -> dt.date | None:
    return dt.date(int(text[:4]), int(text[4:6]), int(text[6:8])) if re.fullmatch(r"\d{8}", text or "") else None


def versions(name: str) -> list[dict]:
    """법령 이름(정확히 같은 것만) → 시행일 기준 판 목록 [{mst, date, status(현행/시행예정/연혁), promulgated(공포일), kind(일부개정·타법개정…)}], 시행일 순.
    주의: 법령 ID 로 본문을 받으면 '마지막에 공포된 판'(아직 시행 전일 수 있음)이 온다 → 현행은 반드시 여기서 고른다."""
    xml = fetch("search", "eflaw", query=name, display="100")
    if not xml:
        return []
    out = []
    for law in ET.fromstring(xml).iter("law"):
        date = _date(law.findtext("시행일자") or "")
        if (law.findtext("법령명한글") or "").replace(" ", "") == name.replace(" ", "") and date:  # 띄어쓰기 무관
            out.append({"mst": law.findtext("법령일련번호"), "date": date, "status": (law.findtext("현행연혁코드") or "").strip(),
                        "promulgated": _date(law.findtext("공포일자") or ""), "kind": (law.findtext("제개정구분명") or "").strip()})
    # 같은 날 시행되는 판이 여럿이면(같은 날 시행되는 개정이 따로 공포됨) 가장 나중 판(법령일련번호 큰 것)만 — 그 판에 모두 반영돼 있음
    by_date: dict[dt.date, dict] = {}
    for v in out:
        if v["date"] not in by_date or int(v["mst"] or 0) > int(by_date[v["date"]]["mst"] or 0):
            by_date[v["date"]] = v
    return sorted(by_date.values(), key=lambda v: v["date"])


def full_name(short: str) -> str | None:
    """줄임 이름 → 정식 이름: 공식 약칭('국가유공자법 시행령') 또는 '…에 관한 법률'을 줄인 말('독립유공자예우법').
    줄임 이름 그대로는 검색이 0건이라 '법' 앞말로 찾음 (12/24 확인)."""
    m = re.fullmatch(r"(.{3,})법( 시행령| 시행규칙)?", short.strip())
    xml = fetch("search", "law", query=m.group(1), display="100") if m else None
    if not xml:
        return None
    long = f"{m.group(1)}에 관한 법률{m.group(2) or ''}".replace(" ", "")
    for law in ET.fromstring(xml).iter("law"):
        name = (law.findtext("법령명한글") or "").strip()
        if (law.findtext("법령약칭명") or "").replace(" ", "") == short.replace(" ", "") or name.replace(" ", "") == long:
            return name or None
    return None


def jo_code(article: str) -> str | None:
    """'제47조의4' → '004704' (법제처 조문 번호: 조 4자리 + 가지 2자리)."""
    m = re.fullmatch(r"제(\d+)조(?:의(\d+))?", article.replace(" ", ""))
    return f"{int(m.group(1)):04d}{int(m.group(2) or 0):02d}" if m else None


def unit_text(unit: ET.Element) -> str:
    """조문단위 → 조문 글자 (조문내용·항·호·목을 순서대로)."""
    parts = [unit.findtext("조문내용") or ""]
    for el in unit.iter():
        if el.tag in ("항내용", "호내용", "목내용"):
            parts.append(el.text or "")
    return re.sub(r"\s+", " ", " ".join(parts)).strip()


def article(name: str, art: str, version: dict) -> dict | None:
    """한 판(version)의 조문 하나 → {text, changed(그 판에서 바뀜), date}. 없으면 None."""
    jo = jo_code(art)
    xml = fetch("service", "eflaw", MST=version["mst"], efYd=f"{version['date']:%Y%m%d}", JO=jo) if jo else None
    if not xml:
        return None
    for unit in ET.fromstring(xml).iter("조문단위"):
        if unit.findtext("조문여부") == "조문":
            return {"text": unit_text(unit), "changed": unit.findtext("조문변경여부") == "Y", "date": version["date"]}
    return None


def all_articles(version: dict) -> dict[str, str]:
    """한 판의 모든 조문 {'제40조'|'제47조의4': 글자}. 못 받으면 {}."""
    xml = fetch("service", "eflaw", MST=version["mst"], efYd=f"{version['date']:%Y%m%d}")
    if not xml:
        return {}
    out = {}
    for unit in ET.fromstring(xml).iter("조문단위"):
        if unit.findtext("조문여부") != "조문":
            continue
        n, sub = unit.findtext("조문번호") or "", unit.findtext("조문가지번호") or ""
        out[f"제{n}조" + (f"의{sub}" if sub and sub != "0" else "")] = unit_text(unit)
    return out


# 별표·서식 머리글: '■ 고용보험법 시행규칙[별지 제75호의4서식] <개정 2025. 7. 1.>' (법제처 별표내용·서식 PDF 첫 줄 모두 같은 꼴)
FORM_HEAD = re.compile(r"■\s*([^\[\n■]+?)\s*\[(별표|별지)\s*([^\]]+?)\]\s*<([^>]*\d{4}[^>]*)>")
_YMD = re.compile(r"(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})")


def form_heads(text: str) -> dict[str, dt.date]:
    """글자 안의 별표·서식 머리글 → {'고용보험법시행규칙|별지75의4': 마지막 개정일}."""
    out = {}
    for law, kind, num, dates in FORM_HEAD.findall(text or ""):
        days = [dt.date(int(y), int(m), int(d)) for y, m, d in _YMD.findall(dates)]
        if days:
            key = re.sub(r"\s", "", law) + "|" + kind + re.sub(r"[제호서식\s]", "", num)
            out[key] = max(days + ([out[key]] if key in out else []))
    return out


def form_dates(version: dict) -> dict[str, dt.date]:
    """한 판의 별표·서식 마지막 개정일 — 근거로 쓴 서식 파일이 예전 판인지 대조 (11/6 #1180: 2020년 판 이직확인서를 근거로 써
    선택지·이직코드가 2025.7.1 개정 전 내용). 못 받으면 {}."""
    return form_heads(annex_text(version))


def annex_text(version: dict) -> str:
    """한 판의 별표·서식 글자 전체 (봉급표·과태료 기준처럼 숫자가 별표에만 있는 경우 — law.go.kr 조문 화면에는 별표가 없음). 못 받으면 ''."""
    xml = fetch("service", "eflaw", MST=version["mst"], efYd=f"{version['date']:%Y%m%d}")
    if not xml:
        return ""
    return " ".join(el.text or "" for el in ET.fromstring(xml).iter("별표내용"))


def changed_articles(before: dict, after: dict, limit: int = 15) -> list[str]:
    """두 판 사이에 바뀌거나 새로 생긴 조문 (삭제된 조문 포함), 조문 순."""
    keys = sorted(set(before) | set(after), key=lambda k: tuple(int(x) for x in re.findall(r"\d+", k)))
    return [k for k in keys if not same_text(before.get(k, ""), after.get(k, ""))][:limit]


def same_text(a: str, b: str) -> bool:
    """두 판의 조문이 같은지 (끝의 '<개정 …>' 표시는 빼고 비교 — 조문변경여부 값보다 확실)."""
    strip = lambda t: re.sub(r"\s+", "", re.sub(r"<(?:개정|신설|전문개정|본조신설|제목개정)[^>]*>", "", t))
    return strip(a) == strip(b)


def upcoming_changes(name: str, art: str, today: dt.date, vers: list[dict] | None = None) -> list[dict]:
    """이 조문이 앞으로 시행될 판에서 바뀌는지: [{date, text}] (바뀌는 판만). 현행을 못 읽으면 []."""
    vers = vers if vers is not None else versions(name)
    now = current(vers, today)
    base = article(name, art, now) if now else None
    if not base:
        return []
    out = []
    for v in (v for v in vers if v["date"] > today):
        later = article(name, art, v)
        if later is not None and not same_text(base["text"], later["text"]):
            out.append({"date": v["date"], "text": later["text"]})
            base = later  # 다음 판은 바로 앞 판과 비교
    return out


def current(vers: list[dict], today: dt.date) -> dict | None:
    """오늘 효력 있는 판 (시행일이 오늘 이전인 것 중 마지막)."""
    now = [v for v in vers if v["date"] <= today]
    return now[-1] if now else None


def available() -> bool:
    return bool(_server_oc() or os.environ.get("FIRSTLAB_API_TOKEN"))


def main(argv: list[str]) -> int:
    if len(argv) < 3:
        print(__doc__)
        return 2
    params = dict(a.split("=", 1) for a in argv[3:])
    body = fetch(argv[1], argv[2], **params)
    if body is None:
        print("받지 못함 (신청값·토큰이 없거나 연결 실패)")
        try:
            got = via_site(argv[1], argv[2], **params)
            if got:
                print(f"통로 응답: 상태 {got.get('status')}, 요청 {got.get('request', '')}\n{got.get('body', '')[:500]}")
        except (OSError, ValueError) as e:
            print(f"통로 응답 못 받음: {e}")
        return 1
    print(body)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
