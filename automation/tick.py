"""10분 감시 한 번에 보기 (감시 세션용, automation/monitor.md). 문제 있으면 종료코드 1.

배포(서버 버전 ↔ main, GitHub Actions 최근 실패), /health, 봇 기록의 오류(최근 1시간), 패치 미반영, 보류 글,
글쓰기 작업의 최근 대기 글 검수(표본 재검수 후보)를 한 화면에.
사용: FIRSTLAB_API_TOKEN=... python3 automation/tick.py
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # bot 모듈 (서버 상태 요약)

SITE = "https://first-lab.kr"


def get(url: str, token: bool = False) -> dict:
    req = urllib.request.Request(url, headers={"X-Firstlab-Token": os.environ.get("FIRSTLAB_API_TOKEN", "")} if token else {})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def deploy_problem(runs: list[dict]) -> str | None:
    """가장 최근에 끝난 배포가 실패일 때만 문제 (뒤 배포가 성공했으면 이미 풀린 것 — 11/5 지난 실패를 계속 문제로 보임)."""
    done = [r for r in runs if r.get("name", "").startswith("Deploy") and r.get("status") == "completed"]
    if done and done[0].get("conclusion") == "failure":
        return f"최근 배포 실패 {done[0]['head_sha'][:7]} (run {done[0]['id']})"
    return None


BILLING_WORDS = ("spending limit", "payments have failed")


def billing_blocked(annotations: list[dict]) -> bool:
    """배포 작업이 러너 없이 바로 실패한 이유가 GitHub 결제·사용 한도인지 (11/5: 비공개 저장소 무료 분 소진 → 모든 배포가 2초 만에 실패, 로그 없음)."""
    return any(w in (a.get("message") or "") for a in annotations for w in BILLING_WORDS)


def failure_reason(run: dict) -> str:
    """실패한 배포의 첫 실패 작업 표시(annotation)로 원인 한 줄 — 로그가 없는 실패(러너 시작 안 됨)도 보이게."""
    jobs = get(f"https://api.github.com/repos/yoorimint/first-lab/actions/runs/{run['id']}/jobs")["jobs"]
    bad = next((j for j in jobs if j.get("conclusion") == "failure"), None)
    if not bad:
        return ""
    notes = get(f"https://api.github.com/repos/yoorimint/first-lab/check-runs/{bad['id']}/annotations")
    if billing_blocked(notes):
        return " — GitHub 결제·사용 한도 문제로 작업이 시작되지 않음 (운영자: GitHub Billing 확인 또는 저장소 공개 전환)"
    return f" — {bad['name']} 작업 실패"


def plan_line(plan: dict, done: dict) -> str:
    """오늘 공개 계획 {날짜: [시각]}·완료 {날짜: [시각]} → '08:31 ✅ · 18:12 ⏳' (예약 발행이 아니면 '없음')."""
    if not plan:
        return "없음 (예약 발행 아님)"
    day = max(plan)
    fired = set((done or {}).get(day) or [])
    return " · ".join(f"{t} {'✅' if t in fired else '⏳'}" for t in plan[day])


def keyword_line(collect: dict, ads: dict, now: datetime, max_days: int = 2) -> tuple[str, str | None]:
    """키워드 수집 한 줄 + 문제 (11/9: 검색광고 API 403 이 11/7 부터 '새 키워드 0개 성공'으로 찍혀 아무도 몰랐음).
    마지막 성공이 max_days 일보다 오래됐거나 검색광고 API 점검이 실패면 문제."""
    ok_date = collect.get("ok_date") or ""
    if collect.get("paused"):  # 글쓰기를 꺼서 일부러 쉬는 중 (bot/discover.pause_reason)
        return f"{collect.get('last_msg') or '키워드 수집 쉼'} · 마지막 성공 {ok_date or '-'}", None
    api = "-" if not ads else ("정상" if ads.get("ok") else f"실패 HTTP {ads.get('status')} {str(ads.get('message', ''))[:80]}")
    line = f"키워드 수집: 마지막 성공 {ok_date or '-'} · 검색광고 API {api} ({ads.get('checked', '-')})"
    bad = None
    if ads and not ads.get("ok"):
        bad = f"검색광고 API 실패 (HTTP {ads.get('status')})"
    elif collect and (not ok_date or (now.date() - datetime.strptime(ok_date, "%Y-%m-%d").date()).days > max_days):
        bad = f"키워드 수집 {max_days}일 넘게 성공 없음 (마지막 {ok_date or '-'})"
    return line, bad


def _mask(ip: str) -> str:
    """IP 앞 두 마디만 (감시 기록에 그대로 남기지 않음)."""
    parts = re.split(r"[.:]", ip or "")
    return ".".join(parts[:2]) + ".*" if len(parts) > 2 else (ip or "?")


def login_line(logins: dict, now: datetime) -> str:
    """관리자 로그인 한 줄 (first-lab-security.php): 최근 성공 3건, 오늘 실패·잠금 수."""
    day = now.strftime("%Y-%m-%d")
    ok = logins.get("ok") or []
    recent = ", ".join(f"{x['time'][5:]} {x['user']} {_mask(x['ip'])}" for x in ok[:3]) or "기록 없음"
    by = (logins.get("fail_by") or {}).get(day) or {}
    top = ", ".join(f"{net} {n}회" for net, n in sorted(by.items(), key=lambda x: -x[1])[:3])
    known = (logins.get("known_user") or {}).get(day, 0)
    return (f"로그인: 최근 {recent} · 오늘 실패 {(logins.get('fails') or {}).get(day, 0)}회"
            f" · 잠금 {(logins.get('locks') or {}).get(day, 0)}회"
            + (f" · 실패 많은 곳 {top}" if top else "")
            + (f" · ⚠ 있는 아이디로 시도 {known}회" if known else ""))


def main() -> int:
    problems = []
    now = datetime.now(ZoneInfo("Asia/Seoul")).replace(tzinfo=None)
    deployed = urllib.request.urlopen(f"{SITE}/deployed-version.txt", timeout=20).read().decode().strip()
    main_sha = subprocess.run(["git", "rev-parse", "origin/main"], capture_output=True, text=True).stdout.strip()
    print(f"배포: 서버 {deployed[:7]} / main {main_sha[:7]}" + ("" if deployed == main_sha else " (다름)"))
    try:  # 11/12 애드센스 'Ads.txt 찾을 수 없음' — 크롤러가 읽는 그대로 확인 (nginx 고정 응답, server/nginx/first-lab.conf)
        ads = urllib.request.urlopen(f"{SITE}/ads.txt", timeout=20).read().decode().strip()
        if not ads.startswith("google.com, pub-"):
            problems.append(f"ads.txt 내용 이상: {ads[:60]}")
    except Exception as e:  # noqa: BLE001
        problems.append(f"ads.txt 못 읽음: {str(e)[:80]}")
    try:
        runs = get("https://api.github.com/repos/yoorimint/first-lab/actions/runs?per_page=6")["workflow_runs"]
        for r in runs[:4]:
            print(f"  {r['name'][:16]} {r['status']} {r['conclusion']} {r['head_sha'][:7]} {r['created_at'][11:16]}Z")
        bad = deploy_problem(runs)
        if bad:
            try:
                bad += failure_reason(next(r for r in runs if r["head_sha"][:7] in bad))
            except Exception as e:  # noqa: BLE001
                bad += f" (원인 확인 실패: {e})"
            problems.append(bad)
    except Exception as e:  # noqa: BLE001
        print(f"  GitHub 확인 실패: {e}")
    h = get(f"{SITE}/wp-json/firstlab/v1/health")
    print(f"건강: 마지막 결과 {h['last_done_at']} · 실행 성공 {h['last_fire_ok_at']} · 실행 실패 {h['last_fire_error_at'] or '-'} · 배포 막힘 {h['deploy_stuck']} · 대기 {h['ready_count']}")
    if h["deploy_stuck"]:
        problems.append("배포 막힘")
    m = get(f"{SITE}/wp-json/firstlab/v1/maintenance", token=True)
    since = (now - timedelta(hours=1)).strftime("%Y-%m-%d %H:%M")
    errs = [l for l in m["log"] if not l.get("ok") and str(l.get("time", "")) >= since]
    for l in errs:
        print(f"  ❌ {l['time']} {str(l['msg'])[:160]}")
    if errs:
        problems.append(f"최근 1시간 오류 {len(errs)}건")
    if m.get("patch_problems"):
        problems.append(f"패치 미반영 {len(m['patch_problems'])}건: {m['patch_problems'][0][:80]}")
    line, bad = keyword_line(m.get("keyword_collect") or {}, m.get("naver_ads_check") or {}, now)
    print(line)
    if bad:
        problems.append(bad)
    held = m.get("held_drafts") or []
    gave_up = m.get("gave_up") or []
    print(f"보류 {len(held)}편" + (f": {[(x['post_id'], x['reason'][:40]) for x in held]}" if held else "") + f" · 쉬는 글 {len(gave_up)}편")
    for g in gave_up:
        print(f"  쉬는 글 #{g.get('post_id')} {str(g.get('title', ''))[:30]} — {str(g.get('reason', ''))[:90]}")
        if "OFFICIAL_HOSTS" in str(g.get("reason", "")) or "코드" in str(g.get("reason", "")):
            # 11/13 #3211: 글쓰기 작업이 '코드에 주소 추가 필요'로 포기했는데 감시 보고엔 개수만 보여 아무도 안 고침
            problems.append(f"쉬는 글 #{g.get('post_id')} 은 코드로 풀 일 (bot/sources.py OFFICIAL_HOSTS 등) — 고치면 배포 때 다시 검사해 풀림")
    print(login_line(m.get("logins") or {}, now))
    pp = m.get("publish_plan") or {}
    print("공개 계획: " + plan_line(pp.get("plan") or {}, pp.get("done") or {}))
    stats = m.get("server_stats") or {}
    if stats:  # 서버 상태 오늘 (bot/server_stats.py — 서버를 올릴지 판단용)
        from bot.server_stats import summary  # noqa: E402
        day = max(stats)
        print("  " + summary(day, stats[day]))
    timing = m.get("run_timing") or {}
    if timing:  # 매분 봇 실행 단계별 시간 (bot/run_timing.py — 1분 넘으면 매분 실행이 건너뛰어져 예약 공개가 늦음)
        from bot.run_timing import summary as timing_summary  # noqa: E402
        print("  " + timing_summary(timing[max(timing)]))
    reviews = [l for l in m["log"] if "대기 글 검수(직접)" in str(l.get("msg", ""))][:3]
    for l in reviews:
        print(f"  검수(글쓰기 작업): {l['time']} {str(l['msg'])[:100]}")
    if m.get("search"):  # 구글 검색 성과 (bot/search_console.record)
        from bot.search_console import summary_line  # noqa: E402
        print(summary_line(m["search"]))
        for t in m["search"].get("top") or []:
            print(f"  {t['page'][:50]} 노출 {t['impressions']}·클릭 {t['clicks']}·{t['position']}위")
        for q in m["search"].get("queries") or []:
            print(f"  검색어 '{q['query'][:30]}' → {q['page'][:30]} 노출 {q['impressions']}·클릭 {q['clicks']}·{q['position']}위")
    else:
        print("검색: 아직 기록 없음 (배포 점검·새벽 수집이 채움)")
    g = m.get("ga4") or {}
    if g.get("error"):
        print(f"방문(GA4): 읽기 실패 — {g['error'][:120]}")
    elif g:
        from bot.ga4 import summary_line as ga4_line  # noqa: E402
        print(ga4_line(g))
        for t in g.get("top_moves") or []:
            print(f"  이동 {t['from'][:25]} → {t['to'][:25]} {t['views']}회")
    ix = m.get("index") or {}
    if ix:  # 공개 글 색인 (bot/index_check.record)
        from bot.index_check import summary_line as index_line  # noqa: E402
        print(index_line(ix))
        for w in (ix.get("waiting") or [])[:5]:
            extra = "".join(f" · {label} {w[key]}" for key, label in (("last_crawl", "마지막 읽음"), ("was_indexed", "전에 색인"),
                                                                    ("other_canonical", "구글 대표 주소")) if w.get(key))
            print(f"  미색인 #{w['post_id']} {w['published']} 공개 · {w['coverage']}{extra}")
    try:  # 품질 한 줄 (automation/quality_report.py — 매일 점검 보고와 같은 숫자)
        import csv
        from quality_report import LOG, summary
        with LOG.open(encoding="utf-8") as f:
            print(summary(list(csv.DictReader(f)), now.date())[2])
    except Exception as e:  # noqa: BLE001
        print(f"품질: 못 읽음 ({e})")
    print("문제: " + ("; ".join(problems) if problems else "없음"))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
