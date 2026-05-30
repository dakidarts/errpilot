from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

MAX_ENTRIES = 800
DEFAULT_HISTORY_FILE = Path.home() / ".errpilot" / "confidence-history.json"


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_CONFIDENCE_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return DEFAULT_HISTORY_FILE


def _empty_history() -> Dict[str, Any]:
    return {"events": []}


def _load_history() -> Dict[str, Any]:
    history_file = _history_file()
    if not history_file.exists():
        return _empty_history()
    try:
        data = json.loads(history_file.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("events"), list):
            return _empty_history()
        return data
    except Exception:
        return _empty_history()


def _save_history(data: Dict[str, Any]) -> None:
    history_file = _history_file()
    try:
        history_file.parent.mkdir(parents=True, exist_ok=True)
        history_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
    except Exception:
        # Best effort only.
        pass


def _to_rate(success: int, total: int) -> float:
    return round((float(success) / float(total)), 2) if total > 0 else 0.0


def _parse_ts(value: Any) -> float:
    text = str(value or "").strip()
    if not text:
        return 0.0
    try:
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        return datetime.fromisoformat(text).timestamp() * 1000.0
    except Exception:
        return 0.0


def _normalize_event(event: Dict[str, Any] | bool | None) -> Dict[str, Any]:
    if isinstance(event, bool):
        payload: Dict[str, Any] = {"success": bool(event)}
    else:
        payload = dict(event or {})

    raw_ts = str(payload.get("ts") or "").strip()
    if raw_ts:
        try:
            ts_text = raw_ts
            if ts_text.endswith("Z"):
                ts_text = ts_text[:-1] + "+00:00"
            ts = datetime.fromisoformat(ts_text).isoformat()
        except Exception:
            ts = datetime.now(timezone.utc).isoformat()
    else:
        ts = datetime.now(timezone.utc).isoformat()

    raw_score = payload.get("score")
    score: float | None = None
    if isinstance(raw_score, (int, float)):
        f = float(raw_score)
        if f == f and f != float("inf") and f != float("-inf"):
            score = f

    return {
        "ts": ts,
        "language": str(payload.get("language") or "unknown"),
        "provider": str(payload.get("provider") or "unknown"),
        "model": str(payload.get("model") or "unknown"),
        "command": str(payload.get("command") or "fix"),
        "success": bool(payload.get("success")),
        "score": score,
        "level": str(payload.get("level") or ""),
        "source": str(payload.get("source") or ""),
    }


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("language", "provider", "model", "command"):
        value = str(filters.get(key) or "").strip()
        if value and str(event.get(key) or "") != value:
            return False
    return True


def _summarize(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    success = len([event for event in events if bool(event.get("success"))])
    return {
        "total": total,
        "success": success,
        "failure": total - success,
        "successRate": _to_rate(success, total),
    }


def _build_breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = out.get(name) or {"total": 0, "success": 0}
        bucket["total"] += 1
        if event.get("success"):
            bucket["success"] += 1
        out[name] = bucket
    for name, bucket in out.items():
        total = int(bucket.get("total") or 0)
        success = int(bucket.get("success") or 0)
        out[name] = {
            "total": total,
            "success": success,
            "failure": total - success,
            "successRate": _to_rate(success, total),
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def record_fix_outcome(event: Dict[str, Any] | bool | None = None) -> Dict[str, Any]:
    history = _load_history()
    next_event = _normalize_event(event)
    events = list(history.get("events") or [])
    events.append(next_event)
    if len(events) > MAX_ENTRIES:
        events = events[-MAX_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return next_event


def list_confidence_events(limit: int = 50, **filters: Any) -> List[Dict[str, Any]]:
    events = [event for event in (_load_history().get("events") or []) if _matches(event, filters)]
    events.sort(key=lambda event: _parse_ts(event.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_calibration(
    language: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
    window_days: int = 30,
) -> Dict[str, Any]:
    events = [event for event in (_load_history().get("events") or []) if _matches(event, {
        "language": language,
        "provider": provider,
        "model": model,
        "command": command,
    })]
    now_ms = datetime.now(timezone.utc).timestamp() * 1000.0
    days = max(1, min(365, int(window_days or 30)))
    window_ms = float(days) * 24.0 * 60.0 * 60.0 * 1000.0

    current = [event for event in events if _parse_ts(event.get("ts")) >= (now_ms - window_ms)]
    previous = [event for event in events if (now_ms - (2.0 * window_ms)) <= _parse_ts(event.get("ts")) < (now_ms - window_ms)]
    total_stats = _summarize(events)
    current_stats = _summarize(current)
    previous_stats = _summarize(previous)
    sample_stats = current_stats if int(current_stats.get("total") or 0) >= 3 else total_stats

    adjustment = 0.0
    if int(sample_stats.get("total") or 0) >= 3:
        adjustment = (float(sample_stats.get("successRate") or 0.0) - 0.5) * 0.28

    return {
        "sampleSize": int(sample_stats.get("total") or 0),
        "successRate": round(float(sample_stats.get("successRate") or 0.0), 2),
        "adjustment": round(adjustment, 3),
        "currentWindowDays": days,
        "currentSampleSize": int(current_stats.get("total") or 0),
        "currentSuccessRate": round(float(current_stats.get("successRate") or 0.0), 2),
        "lastSampleSize": int(previous_stats.get("total") or 0),
        "lastSuccessRate": round(float(previous_stats.get("successRate") or 0.0), 2),
        "deltaSuccessRate": round(float(current_stats.get("successRate") or 0.0) - float(previous_stats.get("successRate") or 0.0), 2),
    }


def calibrate_confidence(base_confidence: Dict[str, Any], **meta: Any) -> Dict[str, Any]:
    base_score = float(base_confidence.get("score") if isinstance(base_confidence, dict) else 0.5)
    calibration = get_calibration(
        language=str(meta.get("language") or ""),
        provider=str(meta.get("provider") or ""),
        model=str(meta.get("model") or ""),
        command=str(meta.get("command") or ""),
        window_days=int(meta.get("window_days") or 30),
    )
    adjusted = max(0.05, min(0.95, base_score + float(calibration.get("adjustment") or 0.0)))
    level = "high" if adjusted >= 0.7 else "medium" if adjusted >= 0.45 else "low"

    reason = "Insufficient history; using model-only confidence."
    if int(calibration.get("currentSampleSize") or 0) >= 3:
        reason = (
            f"Recent fix success {int(round(float(calibration.get('currentSuccessRate') or 0.0) * 100))}% "
            f"over {int(calibration.get('currentSampleSize') or 0)} runs ({int(calibration.get('currentWindowDays') or 30)}d)."
        )
    elif int(calibration.get("sampleSize") or 0) >= 3:
        reason = (
            f"Historical fix success {int(round(float(calibration.get('successRate') or 0.0) * 100))}% "
            f"over {int(calibration.get('sampleSize') or 0)} runs."
        )
    if int(calibration.get("lastSampleSize") or 0) >= 3:
        prev = int(round(float(calibration.get("lastSuccessRate") or 0.0) * 100))
        curr = int(round(float(calibration.get("currentSuccessRate") or 0.0) * 100))
        delta_pts = int(round(float(calibration.get("deltaSuccessRate") or 0.0) * 100))
        reason += f" Prior window {prev}% -> current {curr}% ({delta_pts:+d} pts)."

    out = dict(base_confidence or {})
    out["score"] = round(adjusted, 2)
    out["level"] = level
    out["calibration"] = {**calibration, "reason": reason}
    return out


def get_confidence_history_summary(**filters: Any) -> Dict[str, Any]:
    events = [event for event in (_load_history().get("events") or []) if _matches(event, filters)]
    return _summarize(events)


def get_confidence_observability(
    top: int = 5,
    recent: int = 25,
    language: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
) -> Dict[str, Any]:
    events = [event for event in (_load_history().get("events") or []) if _matches(event, {
        "language": language,
        "provider": provider,
        "model": model,
        "command": command,
    })]
    summary = _summarize(events)
    by_provider = _build_breakdown(events, "provider")
    by_model = _build_breakdown(events, "model")
    by_language = _build_breakdown(events, "language")
    by_command = _build_breakdown(events, "command")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "language": language or "",
            "provider": provider or "",
            "model": model or "",
            "command": command or "",
        },
        "summary": {
            **summary,
            "providers": len(by_provider.keys()),
            "models": len(by_model.keys()),
            "languages": len(by_language.keys()),
            "commands": len(by_command.keys()),
        },
        "byProvider": by_provider,
        "byModel": by_model,
        "byLanguage": by_language,
        "byCommand": by_command,
        "topProviders": _top_from_breakdown(by_provider, top=top),
        "topModels": _top_from_breakdown(by_model, top=top),
        "topCommands": _top_from_breakdown(by_command, top=top),
        "recent": list_confidence_events(limit=recent, language=language, provider=provider, model=model, command=command),
    }


def clear_confidence_history() -> None:
    _save_history(_empty_history())
