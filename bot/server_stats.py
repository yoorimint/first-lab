"""서버 상태 기록 (봇 1분 실행마다) — 서버를 한 단계 올릴지 숫자로 정하려고 (11/6 운영자 '기록 만들어라').

왜: first-lab 과 사주데이가 같은 서버(2코어)를 쓰는데, 11/6 10:06 배포 때 부하 5.14·사주데이 /healthz 응답 없음 1분.
배포 CPU 몫을 낮춘 뒤(CPUWeight 20)에도 평소 부하가 높거나 메모리가 모자라면 서버를 올리고, 배포 때만 잠깐이면 그대로 둔다.

기록 (state["server_stats"][날짜], 최근 KEEP_DAYS 일):
  부하(1분 평균) 평균·최고·최고 시각, 높은 부하(코어당 1.5 넘음) 분 수와 시각들, 메모리 여유 최저·전체, 스왑 사용 최대,
  사주데이 응답(5분마다 /healthz) 최대 시간·실패 수.
  서비스별 CPU 사용 초(cpu_by_unit)·높은 부하 때 가장 많이 쓴 서비스(high_units), 시간대별 부하(load_by_hour) —
  11/16 운영자 '왜 부하 생기냐': 높은 부하가 322분인데 무엇 때문인지 기록이 없어 답을 못 함.
하루가 바뀌면 어제 요약 한 줄을 봇 기록(/maintenance)에 남긴다.
"""
from __future__ import annotations

import os
import time
import urllib.request
from datetime import datetime
from pathlib import Path

KEEP_DAYS = 14
HIGH_PER_CORE = 1.5          # 코어당 이 값을 넘으면 '높은 부하' 분으로 셈
SAJU_URL = "https://sajuday.kr/healthz"
SAJU_TIMEOUT = 10
MAX_HIGH_TIMES = 30          # 하루에 남길 높은 부하 시각 수 (배포 시각과 맞춰 보려고)
CGROUP = "/sys/fs/cgroup"
CPU_PREV = "server_cpu_prev"  # state: 앞 실행 때 서비스별 누적 CPU 초 (차이 = 그 사이 쓴 CPU)


def read_load(path: str = "/proc/loadavg") -> float:
    with open(path, encoding="utf-8") as f:
        return float(f.read().split()[0])


def read_mem(path: str = "/proc/meminfo") -> dict[str, int]:
    """MB 단위: total, available, swap_used."""
    vals = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            key, _, rest = line.partition(":")
            vals[key] = int(rest.split()[0]) // 1024  # kB → MB
    return {"total": vals.get("MemTotal", 0), "available": vals.get("MemAvailable", 0),
            "swap_used": max(0, vals.get("SwapTotal", 0) - vals.get("SwapFree", 0))}


def saju_ms(url: str = SAJU_URL) -> int | None:
    """사주데이 /healthz 응답 시간(ms). 응답 없음·오류면 None."""
    start = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=SAJU_TIMEOUT) as res:  # noqa: S310 — 고정 주소
            res.read(200)
            if res.status >= 400:
                return None
    except (OSError, ValueError):
        return None
    return int((time.monotonic() - start) * 1000)


def unit_name(name: str) -> str:
    """cgroup 이름 → 보기 쉬운 이름. 이름이 매번 바뀌는 임시 실행은 한 줄로 묶음."""
    if name.startswith("run-") and name.endswith(".scope"):
        return "임시 실행(배포 등 systemd-run)"
    if name.startswith("session-") or name.startswith("user-"):
        return "접속 세션(배포 ssh)"
    return name


def read_cpu(root: str = CGROUP) -> dict[str, float]:
    """cgroup 마다 누적 CPU 초 (cgroup v2 cpu.stat usage_usec) — 끝난 짧은 프로세스(wp-cli 등)도 그 서비스에 남음. 못 읽으면 {}.
    키는 cgroup 경로 이름 그대로 (이름별로 차이를 낸 뒤 unit_name 으로 묶음 — 묶은 합으로 차이를 내면 임시 실행 하나가
    끝날 때 합이 줄어 '다시 시작'으로 보고 전체를 더했음, 11/16 첫 기록 2시간에 9만 초)."""
    out: dict[str, float] = {}
    for parent in ("system.slice", "user.slice"):
        base = Path(root) / parent
        try:
            dirs = [d for d in base.iterdir() if d.is_dir()]
        except OSError:
            continue
        for d in dirs:
            try:
                usec = next(int(line.split()[1]) for line in (d / "cpu.stat").read_text().splitlines()
                            if line.startswith("usage_usec"))
            except (OSError, StopIteration, ValueError, IndexError):
                continue
            out[d.name] = round(usec / 1e6, 1)
    return out


def cpu_delta(prev: dict, now: dict) -> dict[str, float]:
    """앞 실행 뒤 쓴 CPU 초를 보기 쉬운 이름별로. 새로 생긴 cgroup 은 지금 값 전부, 줄어든 것(다시 시작)은 지금 값."""
    out: dict[str, float] = {}
    for k, v in now.items():
        before = float(prev.get(k, 0))
        d = v - before if v >= before else v
        name = unit_name(k)
        out[name] = round(out.get(name, 0.0) + d, 1)
    return {k: v for k, v in out.items() if v >= 1}


def add_sample(day: dict, stamp: str, load: float, cores: int, mem: dict, saju: int | None | str = "skip",
               cpu: dict | None = None) -> dict:
    """하루 집계에 한 번 잰 값을 더함 (saju='skip' 이면 이번엔 안 잼). cpu: 앞 실행 뒤 서비스별로 쓴 CPU 초."""
    day = dict(day)
    hour = stamp[11:13]
    by_hour = dict(day.get("load_by_hour") or {})
    s, n = (by_hour.get(hour) or [0, 0])
    by_hour[hour] = [round(s + load, 2), n + 1]
    day["load_by_hour"] = by_hour
    if cpu:
        units = dict(day.get("cpu_by_unit") or {})
        for k, v in cpu.items():
            units[k] = round(float(units.get(k, 0)) + v, 1)
        day["cpu_by_unit"] = units
        if load > cores * HIGH_PER_CORE:
            top = max(cpu, key=cpu.get)
            high = dict(day.get("high_units") or {})
            high[top] = int(high.get(top, 0)) + 1
            day["high_units"] = high
    day["samples"] = day.get("samples", 0) + 1
    day["load_sum"] = round(day.get("load_sum", 0.0) + load, 2)
    if load > day.get("load_max", -1):
        day["load_max"], day["load_max_at"] = load, stamp
    day["cores"] = cores
    if load > cores * HIGH_PER_CORE:
        day["high_minutes"] = day.get("high_minutes", 0) + 1
        day["high_at"] = (day.get("high_at", []) + [stamp[11:16]])[:MAX_HIGH_TIMES]
    day["mem_total"] = mem["total"]
    if mem["available"] < day.get("mem_avail_min", mem["available"] + 1):   # 12/2: 언제 모자랐는지 몰라 API 봇 탓인지 못 가림
        day["mem_avail_min"], day["mem_avail_min_at"] = mem["available"], stamp[11:16]
    day["swap_max"] = max(day.get("swap_max", 0), mem["swap_used"])
    if saju != "skip":
        day["saju_checks"] = day.get("saju_checks", 0) + 1
        if saju is None:
            day["saju_fail"] = day.get("saju_fail", 0) + 1
            day["saju_fail_at"] = (day.get("saju_fail_at", []) + [stamp[11:16]])[:MAX_HIGH_TIMES]
        else:
            if saju > day.get("saju_ms_max", 0):   # 12/2 사주데이 10초 — 시각이 없어 원인(배포·API 봇·스왑)을 못 맞춰 봄
                day["saju_ms_max"], day["saju_ms_max_at"] = saju, stamp[11:16]
    return day


def summary(date: str, day: dict) -> str:
    n = max(day.get("samples", 0), 1)
    parts = [f"서버 상태({date}): 부하 평균 {day.get('load_sum', 0) / n:.2f}·최고 {day.get('load_max', 0):.2f}"
             f"({day.get('load_max_at', '')[11:16]}, 코어 {day.get('cores', '?')})",
             f"높은 부하 {day.get('high_minutes', 0)}분" + (f"({', '.join(day['high_at'][:8])})" if day.get("high_at") else ""),
             f"메모리 여유 최저 {day.get('mem_avail_min', 0)}MB/{day.get('mem_total', 0)}MB" + (f"({day['mem_avail_min_at']})" if day.get("mem_avail_min_at") else ""),
             f"스왑 최대 {day.get('swap_max', 0)}MB",
             f"사주데이 응답 최대 {day.get('saju_ms_max', 0)}ms" + (f"({day['saju_ms_max_at']})" if day.get("saju_ms_max_at") else "") + f"·실패 {day.get('saju_fail', 0)}/{day.get('saju_checks', 0)}"
             + (f"({', '.join(day['saju_fail_at'][:8])})" if day.get("saju_fail_at") else "")]
    if day.get("high_units"):
        parts.append("높은 부하 때 CPU 가장 많이 쓴 곳 " + ", ".join(
            f"{k} {v}분" for k, v in sorted(day["high_units"].items(), key=lambda kv: -kv[1])[:4]))
    if day.get("cpu_by_unit"):
        parts.append("CPU 많이 쓴 곳 " + ", ".join(
            f"{k} {round(v / 60)}분" for k, v in sorted(day["cpu_by_unit"].items(), key=lambda kv: -kv[1])[:5]))
    hours = {h: s / n for h, (s, n) in (day.get("load_by_hour") or {}).items() if n}
    if hours:
        busy = sorted(hours.items(), key=lambda kv: -kv[1])[:3]
        parts.append("부하 높은 시간대 " + ", ".join(f"{h}시 평균 {v:.1f}" for h, v in sorted(busy)))
    return " / ".join(parts)


def record(state: dict, now: datetime, check_saju: bool, reader=None) -> str | None:
    """한 번 재서 state 에 더함. 날짜가 바뀌었으면 어제 요약 문장을 돌려줌 (부르는 쪽이 봇 기록에 남김)."""
    reader = reader or {"load": read_load, "mem": read_mem, "saju": saju_ms, "cores": os.cpu_count, "cpu": read_cpu}
    stats = dict(state.get("server_stats") or {})
    today, stamp = now.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d %H:%M")
    saju = reader["saju"]() if check_saju else "skip"
    cpu_now = (reader.get("cpu") or (lambda: {}))()
    prev = state.get(CPU_PREV) or {}
    cpu = cpu_delta(prev.get("units") or {}, cpu_now) if prev.get("v") == 2 else {}  # v1(묶은 합)은 버림
    if cpu_now:
        state[CPU_PREV] = {"units": cpu_now, "v": 2}
    stats[today] = add_sample(stats.get(today, {}), stamp, reader["load"](), reader["cores"]() or 1, reader["mem"](), saju, cpu)
    done = sorted(d for d in stats if d < today)
    report = None
    last = state.get("server_stats_reported", "")
    if done and done[-1] > last:
        report = summary(done[-1], stats[done[-1]])
        state["server_stats_reported"] = done[-1]
    for old in done[:-KEEP_DAYS]:
        stats.pop(old, None)
    state["server_stats"] = stats
    return report
