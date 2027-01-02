"""외부 검수가 필요한 글 찾기 (감시 세션용, automation/monitor.md).

서버의 공개 대기 글·보류 초안 전체를 글 번호로 automation/reviewed.txt 와 대조한다.
시각으로 '새 글'을 찾으면 경계에 걸린 글이 빠진다 (11/4 #163 토지 실거래가가 빠졌던 일).
출력: 글 번호, 제목, 검수자에게 줄 본문 파일 — 서버의 지금 본문(patches·보류 수정 반영)을 받아 OUT_DIR 에 저장.
계산기도 같이 본다: 글에 들어간 계산기 이름, 그리고 reviewed.txt 의 'calc:<이름>' 줄에 없는 계산기 전부
(11/5 공인중개사 점수 계산기가 글 검수 뒤에 따로 추가돼 검수에서 빠졌던 일).

사용: FIRSTLAB_API_TOKEN=... python3 automation/unreviewed.py [글번호 ...]
  글 번호를 주면 reviewed.txt 와 상관없이 그 글들의 본문만 받는다 (다시 검수할 때).
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))  # bot 모듈 (정부24 혜택 원문)
REVIEWED = ROOT / "automation" / "reviewed.txt"
BASE = "https://first-lab.kr/wp-json/firstlab/v1"
OUT_DIR = Path(tempfile.gettempdir()) / "firstlab-review"  # 검수자에게 줄 본문 (저장소 밖)
CALC_DIR = ROOT / "wordpress" / "themes" / "first-lab" / "calculators"
CALC_TAG = re.compile(r'\[firstlab_calc id=\\?"([a-z0-9-]+)\\?"')  # 본문 JSON 안에서는 따옴표가 \" 로 저장됨


def _heads() -> list[str]:
    """reviewed.txt 각 줄의 첫 낱말 (설명 줄 제외)."""
    lines = REVIEWED.read_text(encoding="utf-8").splitlines()
    return [line.split()[0] for line in lines if line.strip() and not line.startswith("#")]


def reviewed_ids() -> set[int]:
    """reviewed.txt 의 글 번호 (줄 맨 앞 숫자)."""
    return {int(h) for h in _heads() if h.isdigit()}


def reviewed_calcs() -> set[str]:
    """reviewed.txt 의 'calc:<이름>' 줄 = 검수 마친 계산기."""
    return {h[5:] for h in _heads() if h.startswith("calc:")}


def all_calcs() -> list[str]:
    """보통 계산기(defs/<id>.js) + 앱 계산기(apps/<id>/index.html — 다른 저장소에서 만든 큰 계산기, first-lab-calculators.php)."""
    apps = (p.parent.name for p in (CALC_DIR / "apps").glob("*/index.html"))
    return sorted({p.stem for p in (CALC_DIR / "defs").glob("*.js")} | set(apps))


def calc_files(calc_id: str) -> str:
    """검수자에게 줄 계산기 파일 (defs·data·tests 중 있는 것, 앱 계산기는 원본 저장소를 적은 apps/<id>/app.json)."""
    paths = [CALC_DIR / sub / f"{calc_id}{ext}" for sub, ext in (("defs", ".js"), ("data", ".json"), ("tests", ".json"))]
    paths.append(CALC_DIR / "apps" / calc_id / "app.json")
    return " ".join(str(p) for p in paths if p.exists())


def embedded_calcs(text: str) -> list[str]:
    return sorted(set(CALC_TAG.findall(text)))


def _get(path: str) -> dict:
    req = urllib.request.Request(BASE + path, headers={"X-Firstlab-Token": os.environ["FIRSTLAB_API_TOKEN"]})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def cited_urls(post: dict) -> list[str]:
    """글쓴이가 근거로 단 주소 (서버 근거 대조 기록에서). 검수자가 '확인불가'로 두기 전에 열어 볼 곳
    (11/5 #775: 검수자가 글의 근거인 고시를 안 열고 19건을 확인불가로 — 모두 그 고시에 있었음)."""
    check = post.get("source_check") or {}
    urls = [u for c in check.get("found", []) + check.get("claims", []) for u in c.get("urls", [])]
    return list(dict.fromkeys(str(u) for u in urls))


def benefit_details(post: dict, detail_text=None) -> dict[str, str]:
    """글이 근거로 단 정부24 혜택의 공식 원문 (공공서비스 API, bot/benefit_detail) — 검수자가 화면 대신 원본을 인용 (11/6)."""
    from bot.benefit_detail import detail_text as _detail, service_ids
    links = re.findall(r'href="([^"]+)"', post.get("content_html", ""))
    out = {}
    for sid in service_ids(cited_urls(post) + links):
        text = (detail_text or _detail)(sid)
        if text:
            out[sid] = text
    return out


RATE_WORDS = re.compile(r"한국은행|ECOS|금리|환율|물가")


def bok_rates(post: dict, rates: dict | None) -> dict | None:
    """금리·환율을 쓰는 글이면 서버가 한국은행 ECOS API 로 받은 공식 값 (bot/bok_api) — 검수자는 한국은행 사이트를
    못 열어 확인불가로 둠 (11/7 #1752 가계대출 4.96%, 서버 값과 같았음)."""
    text = f"{post.get('title', '')} {post.get('excerpt', '')} {post.get('content_html', '')}"
    return rates if rates and RATE_WORDS.search(text) else None


def save_body(post_id: int, rates: dict | None = None) -> Path:
    """서버의 지금 본문을 JSON 파일로 (title, excerpt, content_html, cited_urls)."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUT_DIR / f"post-{post_id}.json"
    post = _get(f"/post/{post_id}")
    post["cited_urls"] = cited_urls(post)
    post["benefit_detail"] = benefit_details(post)
    post["bok_rates"] = bok_rates(post, rates)
    path.write_text(json.dumps(post, ensure_ascii=False), encoding="utf-8")
    return path


QUALITY_LOG = ROOT / "automation" / "quality-log.csv"   # apply_review 가 검수마다 남김 (공개 직전 재검수 포함)
RECENT_DAYS = 3    # 최근 이 안에 공개된 글
FRESH_DAYS = 3     # 공개 전 이 안에 검수 기록이 있으면 재검수된 것 (bot/review_queue.PREPUBLISH_FRESH_DAYS)


def last_logged(log_rows: list[dict]) -> dict[int, str]:
    """글 번호 → 마지막 검수·수정 기록 날짜."""
    seen: dict[int, str] = {}
    for r in log_rows:
        try:
            pid, day = int(r.get("post") or 0), str(r.get("date", ""))[:10]
        except ValueError:
            continue
        seen[pid] = max(seen.get(pid, ""), day)
    return seen


def unrechecked(published: list[dict], log_rows: list[dict]) -> list[int]:
    """최근 공개 글 중 공개 무렵(공개일 - FRESH_DAYS 이후) 검수 기록이 없는 글 번호.
    12/16: 글쓰기 작업의 공개 직전 재검수는 사흘에 한 번(무거운 일 순번)이라 하루 2편 공개 중 대부분이 재검수 없이 나감
    → 매일 점검이 이 글들을 검수한다 (쓸 때 검수 뒤 바뀐 공지·법령을 공개 무렵에 다시 봄)."""
    import datetime as dt
    seen = last_logged(log_rows)
    out = []
    for post in published:
        day = dt.date.fromisoformat(str(post["date"])[:10])
        if seen.get(int(post["id"]), "") < (day - dt.timedelta(days=FRESH_DAYS)).isoformat():
            out.append(int(post["id"]))
    return out


def log_rows() -> list[dict]:
    import csv
    with QUALITY_LOG.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def all_published() -> list[dict]:
    """공개 글 전체 (번호·날짜·제목·요약·본문)."""
    posts: list[dict] = []
    for page in range(1, 50):
        url = ("https://first-lab.kr/wp-json/wp/v2/posts?per_page=50&_fields=id,date,title,excerpt,content"
               f"&page={page}")
        with urllib.request.urlopen(url, timeout=90) as resp:
            posts += json.loads(resp.read().decode("utf-8"))
            if page >= int(resp.headers.get("X-WP-TotalPages") or 1):
                break
    return posts


def overdue(published: list[dict], rows: list[dict], today=None) -> dict[int, list[str]]:
    """지난 마감을 앞일처럼 안내하는 공개 글 (bot/expiry.passed_deadlines). 마감 뒤에 확인·수정 기록이 남으면 다시 안 나온다."""
    import datetime as dt
    from bot.expiry import blocks, passed_deadlines
    today, seen, out = today or dt.date.today(), last_logged(rows), {}
    for p in published:
        written = dt.date.fromisoformat(max(str(p["date"])[:10], seen.get(int(p["id"]), "")))
        body = re.sub(r"<table\b.*?</table>", "", p["content"]["rendered"], flags=re.S | re.I)
        found = passed_deadlines([p["title"]["rendered"], *blocks(p["excerpt"]["rendered"]), *blocks(body)], written, today)
        if found:
            out[int(p["id"])] = found
    return out


def recent_published() -> list[dict]:
    import datetime as dt
    after = (dt.date.today() - dt.timedelta(days=RECENT_DAYS)).isoformat()
    url = f"https://first-lab.kr/wp-json/wp/v2/posts?after={after}T00:00:00&per_page=50&_fields=id,date,title"
    with urllib.request.urlopen(url, timeout=60) as resp:
        posts = json.loads(resp.read().decode("utf-8"))
    todo = set(unrechecked(posts, log_rows()))
    return [{"post_id": int(p["id"]), "title": p["title"]["rendered"]} for p in posts if int(p["id"]) in todo]


def yearly_due(today=None) -> list[str]:
    """값을 다시 볼 날이 된 계산기 (bot/calc_watch.due). 1/1: 글쓰기 작업이 멈춰 있어 /next 로만 넘기던 16개가 매일 점검에 안 보였음."""
    import datetime as dt
    from bot.calc_watch import due
    return [f"{d['id']}: {d['pending'] or str(d['for']) + '년 값 확인'}" for d in due(today or dt.date.today())]


WAITING_AHEAD = 20  # 곧 공개될 이만큼만 매일 봄 (하루 2편 공개 → 열흘 치. 대기 글 전체는 수백 편이라 공개 순서대로 나눠 처리)


def waiting_lines(waiting: list[dict], order: list) -> tuple[list[dict], str]:
    """근거가 바뀐 대기 글 중 곧 공개될 것을 바뀐 법별로 묶어 (1/2: 공개 직전에야 한 편씩 걸려, 같은 개정을 쓴 대기 글 13편을 놓침)."""
    total, ahead = len(waiting), {int(i) for i in order[:WAITING_AHEAD]}
    waiting = [p for p in waiting if int(p["post_id"]) in ahead]
    groups: dict[str, list[int]] = {}
    for p in waiting:
        for mark in str(p["reason"]).split(" / "):
            groups.setdefault(mark.strip()[:120], []).append(int(p["post_id"]))
    head = f"# 근거가 바뀐, 곧 공개될 대기 글 {len(waiting)}편 (대기 전체 {total}편) — 바뀐 조문과 견줘 고치고, 확인했으면 apply_review.py … --verified (안 하면 공개 직전에 보류됨)"
    return waiting, "\n".join([head] + [f"  {mark}: {' '.join(map(str, ids))}" for mark, ids in sorted(groups.items(), key=lambda g: -len(g[1]))])


def main() -> None:
    state = _get("/maintenance")
    if len(sys.argv) > 1:
        todo = [{"post_id": int(x), "title": ""} for x in sys.argv[1:]]
    else:
        done = reviewed_ids()
        posts = state.get("ready_posts", []) + state.get("held_drafts", [])
        todo = [p for p in posts if int(p["post_id"]) not in done]
        print(f"# 검수 필요 {len(todo)}편 / 대기·보류 {len(posts)}편")
        try:
            recent = [p for p in recent_published() if int(p["post_id"]) not in {int(t["post_id"]) for t in todo}]
        except Exception as e:  # noqa: BLE001 - 공개 글 목록을 못 받아도 대기 글 검수는 계속
            recent = []
            print(f"# 최근 공개 글 확인 실패: {type(e).__name__}")
        print(f"# 공개됐지만 공개 무렵 재검수 안 된 글 {len(recent)}편 (최근 {RECENT_DAYS}일) — 같이 검수")
        todo += recent
        changed = [p for p in state.get("law_pending", []) if int(p["post_id"]) not in {int(t["post_id"]) for t in todo}]
        print(f"# 근거 법령이 바뀐(곧 바뀌는) 공개 글 {len(changed)}편 — 바뀐 조문과 견주기. 고칠 것이 없어도 apply_review.py 로 확인 기록")
        for p in changed:
            print(f"  {p['post_id']}: {p['reason']}")
        todo += changed
        soon, text = waiting_lines(state.get("law_waiting", []), state.get("publish_order_all", []))
        print(text)
        todo += [p for p in soon if int(p["post_id"]) not in {int(t["post_id"]) for t in todo}]
        try:
            late_posts = overdue(all_published(), log_rows())
        except Exception as e:  # noqa: BLE001
            late_posts = {}
            print(f"# 지난 마감 확인 실패: {type(e).__name__}")
        print(f"# 지난 마감이 앞일처럼 남은 공개 글 {len(late_posts)}편 — 지난 일로 고치고 다음 일정을 적기. 고칠 것이 없어도 apply_review.py 로 확인 기록")
        for pid, why in late_posts.items():
            print(f"  {pid}: {' / '.join(why[:3])}")
        todo += [{"post_id": pid, "title": ""} for pid in late_posts if pid not in {int(t["post_id"]) for t in todo}]
    for p in todo:
        path = save_body(int(p["post_id"]), state.get("rates"))
        raw = path.read_text(encoding="utf-8")
        title = p.get("title") or json.loads(raw)["title"]
        print(f"{p['post_id']}\t{title}\t{path}")
        for calc_id in embedded_calcs(raw):
            print(f"  계산기 {calc_id}: {calc_files(calc_id)}")
        check = json.loads(raw).get("source_check") or {}
        if check.get("counts"):  # 서버 근거 대조(기록만, bot/source_check.py) — 외부 검수 결과와 비교해 정확도를 잰다
            missing = [c["claim"][:40] for c in check.get("claims", []) if c.get("status") == "페이지에 없음"]
            print(f"  근거 대조 {check['counts']}" + (f" 없음: {' / '.join(missing)}" if missing else ""))
    todo_calcs = [c for c in all_calcs() if c not in reviewed_calcs()]
    print(f"# 계산기 검수 필요 {len(todo_calcs)}개" + "".join(f"\n{c}\t{calc_files(c)}" for c in todo_calcs))
    late = yearly_due()
    print(f"# 값을 다시 볼 날이 된 계산기 {len(late)}개 — 원문 확인 뒤 data 의 yearly_checked·yearly_recheck 갱신" + "".join(f"\n  {c}" for c in late))


if __name__ == "__main__":
    main()
