from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any


def _to_float(value: Any, fallback: float) -> float:
    try:
        return float(value)
    except Exception:
        return fallback


def _round(value: Any, digits: int = 4) -> float:
    base = 10 ** digits
    return math.floor((float(value or 0) * base) + 0.5) / base


def _severity_weight(severity: str) -> float:
    key = str(severity or "warning").lower()
    if key == "critical":
        return 1.0
    if key == "error":
        return 0.7
    return 0.25


def _severity_multiplier(severity: str) -> float:
    key = str(severity or "warning").lower()
    if key == "critical":
        return 2.8
    if key == "error":
        return 1.8
    return 1.0


def _severity_rank(severity: str) -> int:
    key = str(severity or "warning").lower()
    if key == "critical":
        return 3
    if key == "error":
        return 2
    return 1


def _parse_ts(value: str) -> datetime | None:
    raw = str(value or "").strip()
    if not raw:
        return None
    if raw.endswith("Z"):
        raw = f"{raw[:-1]}+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except Exception:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def compute_runtime_slo_signal(
    events: list[dict[str, Any]] | None = None,
    *,
    target: float = 99.9,
    window_hours: int = 24,
    now: datetime | None = None,
) -> dict[str, Any]:
    normalized_target = min(99.999, max(50.0, _to_float(target, 99.9)))
    normalized_window = max(1, int(_to_float(window_hours, 24)))
    now_dt = now or datetime.now(timezone.utc)
    cutoff = now_dt - timedelta(hours=normalized_window)

    pool = list(events or [])
    scoped: list[dict[str, Any]] = []
    for event in pool:
        ts = _parse_ts(str((event or {}).get("ts") or ""))
        if ts is None or ts >= cutoff:
            scoped.append(event)

    sample_size = len(scoped)
    incident_score = _round(sum(_severity_weight(str((event or {}).get("severity") or "")) for event in scoped), 4)
    incident_rate = _round((incident_score / sample_size) if sample_size else 0, 6)
    error_budget = _round(max(0.00001, 1 - (normalized_target / 100)), 6)
    burn_rate = _round((incident_rate / error_budget) if error_budget else 0, 4)
    if sample_size == 0:
        status = "unknown"
    elif burn_rate >= 1.5:
        status = "critical"
    elif burn_rate >= 0.8:
        status = "warning"
    else:
        status = "healthy"

    return {
        "targetPct": _round(normalized_target, 3),
        "windowHours": normalized_window,
        "sampleSize": sample_size,
        "incidentScore": incident_score,
        "incidentRate": incident_rate,
        "errorBudgetPct": _round(100 - normalized_target, 3),
        "burnRate": burn_rate,
        "status": status,
        "lastTs": str((scoped[-1] if scoped else {}).get("ts") or ""),
    }


def compute_incident_impact_score(
    *,
    occurrences: int = 0,
    highest_severity: str = "warning",
    spikes: list[dict[str, Any]] | None = None,
    blast_radius: dict[str, Any] | None = None,
) -> dict[str, Any]:
    blast = blast_radius or {}
    base = max(0, int(occurrences or 0)) * _severity_multiplier(highest_severity)
    spike_load = sum(max(0, int((item or {}).get("count") or 0) - 1) for item in (spikes or [])) * 0.6
    source_count = int(blast.get("sources") or 0)
    file_count = int(blast.get("files") or 0)
    blast_load = (source_count * 0.9) + (file_count * 0.7)
    score = _round(base + spike_load + blast_load, 2)
    if score >= 18:
        level = "high"
    elif score >= 8:
        level = "medium"
    else:
        level = "low"
    return {"score": score, "level": level}


def summarize_runtime_spikes(events: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    buckets: dict[str, int] = {}
    for event in list(events or []):
        ts = str((event or {}).get("ts") or "")
        bucket = f"{ts[:13]}:00:00Z" if len(ts) >= 13 else "unknown"
        buckets[bucket] = buckets.get(bucket, 0) + 1
    windows = [{"hour": hour, "count": count} for hour, count in buckets.items()]
    windows.sort(key=lambda item: int(item.get("count") or 0), reverse=True)
    if not windows:
        return []
    avg = sum(int(item.get("count") or 0) for item in windows) / len(windows)
    return [item for item in windows if int(item.get("count") or 0) >= max(2, math.ceil(avg * 1.8))][:5]


def infer_highest_severity(events: list[dict[str, Any]] | None = None) -> str:
    highest = "warning"
    for event in list(events or []):
        severity = str((event or {}).get("severity") or "warning")
        if _severity_rank(severity) > _severity_rank(highest):
            highest = severity
    return highest


def build_runtime_blast_radius(events: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    source_set: set[str] = set()
    file_set: set[str] = set()
    rows = list(events or [])
    for event in rows:
        source_set.add(str((event or {}).get("source") or "unknown"))
        location = (event or {}).get("location") or {}
        file_path = str((location or {}).get("file") or "").strip()
        if file_path:
            file_set.add(file_path)
    return {
        "sources": len(source_set),
        "files": len(file_set),
        "highestSeverity": infer_highest_severity(rows),
        "uniqueSources": sorted(source_set)[:20],
        "touchedFiles": sorted(file_set)[:20],
    }


def compute_runtime_intel_snapshot(
    *,
    events: list[dict[str, Any]] | None = None,
    related_events: list[dict[str, Any]] | None = None,
    query: str = "",
    hits: list[dict[str, Any]] | None = None,
    stats: dict[str, Any] | None = None,
    slo_target: float = 99.9,
    slo_window_hours: int = 24,
    incident: dict[str, Any] | None = None,
) -> dict[str, Any]:
    all_events = list(events) if isinstance(events, list) else []
    scoped_raw = list(related_events) if isinstance(related_events, list) and related_events else all_events
    scoped = scoped_raw
    spikes = summarize_runtime_spikes(scoped)
    blast_radius = build_runtime_blast_radius(scoped)
    impact = compute_incident_impact_score(
        occurrences=len(scoped),
        highest_severity=str(blast_radius.get("highestSeverity") or "warning"),
        spikes=spikes,
        blast_radius=blast_radius,
    )
    slo = compute_runtime_slo_signal(
        all_events,
        target=float(slo_target or 99.9),
        window_hours=max(1, int(slo_window_hours or 24)),
    )
    incident_row = incident or {}
    effective_query = str(query or incident_row.get("message") or incident_row.get("rootCause") or "").strip()
    safe_hits = list(hits) if isinstance(hits, list) else []
    safe_stats = dict(stats) if isinstance(stats, dict) else {}
    recommendations = build_memory_recommendations(
        query=effective_query,
        hits=safe_hits,
        stats=safe_stats,
    )
    now = datetime.now(timezone.utc).isoformat()
    return {
        "generatedAt": now,
        "incidentId": str(incident_row.get("id") or ""),
        "query": effective_query,
        "scopeSize": len(scoped),
        "totalEvents": len(all_events),
        "blastRadius": blast_radius,
        "spikes": spikes,
        "impact": impact,
        "slo": slo,
        "recommendations": recommendations,
        "memory": {
            "stats": safe_stats,
            "hits": safe_hits[:5],
        },
    }


def build_memory_recommendations(
    *,
    query: str = "",
    hits: list[dict[str, Any]] | None = None,
    stats: dict[str, Any] | None = None,
) -> list[str]:
    out: list[str] = []
    stats_data = dict(stats) if isinstance(stats, dict) else {}
    hit_list = list(hits) if isinstance(hits, list) else []
    total = int(stats_data.get("total") or 0)
    accepted = int(stats_data.get("accepted") or 0)
    rejected = int(stats_data.get("rejected") or 0)
    acceptance_rate = (accepted / total) if total else 0.0
    top = hit_list[0] if hit_list else None

    if not top:
        out.append("No close memory matches yet. Record accepted/rejected outcomes to bootstrap team memory quality.")
    if total < 5:
        out.append("Memory corpus is sparse. Capture at least 5 outcome-tagged fixes to improve recommendation confidence.")
    if total >= 5 and acceptance_rate < 0.6:
        out.append("Acceptance rate is below 60%. Tighten patch scope and validations before recording fixes as accepted.")
    if total >= 6 and rejected > accepted:
        out.append("Rejected fixes are dominating. Prioritize runbook-backed fixes and add incident reproduction tests first.")
    if top and _to_float(top.get("score"), 0.0) >= 0.55 and str(top.get("outcome") or "") == "accepted":
        out.append(f"Top accepted pattern is a strong match (score={_to_float(top.get('score'), 0.0):.2f}). Reuse it with minimal adaptation.")
    if top and _to_float(top.get("score"), 0.0) >= 0.55 and str(top.get("outcome") or "") == "rejected":
        out.append(f"Top match was rejected previously (score={_to_float(top.get('score'), 0.0):.2f}). Avoid direct reuse and re-triage root cause.")
    if query and not out:
        out.append("Memory is healthy, but this query is ambiguous. Narrow the error signature for sharper matches.")
    return out[:4]
