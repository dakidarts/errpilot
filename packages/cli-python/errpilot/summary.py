from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from . import config as _config

MAX_HISTORY_ENTRIES = 800


def _history_file() -> Path:
    return Path(_config.CONFIG_DIR) / "summary-history.json"


def _empty_history() -> Dict[str, Any]:
    return {"events": []}


def _to_number(value: Any, fallback: float = 0.0) -> float:
    try:
        num = float(value)
    except Exception:
        return float(fallback)
    if not math.isfinite(num):
        return float(fallback)
    return num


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


def _load_history() -> Dict[str, Any]:
    file_path = _history_file()
    if not file_path.exists():
        return _empty_history()
    try:
        data = json.loads(file_path.read_text())
        if isinstance(data, dict) and isinstance(data.get("events"), list):
            return data
    except Exception:
        pass
    return _empty_history()


def _save_history(data: Dict[str, Any]) -> None:
    file_path = _history_file()
    try:
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_text(json.dumps(data, indent=2))
    except Exception:
        # Best effort only.
        pass


def _bump(map_data: Dict[str, int], key: str) -> None:
    if not key:
        return
    map_data[key] = int(map_data.get(key, 0)) + 1


def _top(map_data: Dict[str, int], limit: int = 5) -> List[Dict[str, Any]]:
    rows = [{"key": name, "count": int(count)} for name, count in map_data.items()]
    rows.sort(key=lambda row: (-(int(row.get("count") or 0)), str(row.get("key") or "")))
    return rows[: max(1, int(limit or 5))]


def _normalize_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "command": str(payload.get("command") or "batch"),
        "mode": str(payload.get("mode") or "analyze"),
        "provider": str(payload.get("provider") or "mixed"),
        "model": str(payload.get("model") or "mixed"),
        "total": max(0, int(_to_number(payload.get("total"), 0))),
        "languages": max(0, int(_to_number(payload.get("languages"), 0))),
        "errorTypes": max(0, int(_to_number(payload.get("errorTypes"), 0))),
        "files": max(0, int(_to_number(payload.get("files"), 0))),
        "avgConfidenceScore": round(_to_number(payload.get("avgConfidenceScore"), 0.0), 2),
        "ci": bool(payload.get("ci")),
        "topErrorType": str(payload.get("topErrorType") or ""),
        "topLanguage": str(payload.get("topLanguage") or ""),
        "topFile": str(payload.get("topFile") or ""),
        "source": str(payload.get("source") or "cli-python"),
    }


def _record_event(event: Dict[str, Any]) -> Dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    command = str(filters.get("command") or "").strip()
    mode = str(filters.get("mode") or "").strip()
    provider = str(filters.get("provider") or "").strip()
    model = str(filters.get("model") or "").strip()
    if command and str(event.get("command") or "") != command:
        return False
    if mode and str(event.get("mode") or "") != mode:
        return False
    if provider and str(event.get("provider") or "") != provider:
        return False
    if model and str(event.get("model") or "") != model:
        return False
    return True


def _summarize_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total_runs = len(events)
    total_items = sum(int(_to_number(event.get("total"), 0)) for event in events)
    avg_items_per_run = round((float(total_items) / float(total_runs)), 2) if total_runs else 0.0
    avg_confidence_score = (
        round(sum(_to_number(event.get("avgConfidenceScore"), 0.0) for event in events) / float(total_runs), 2)
        if total_runs
        else 0.0
    )
    ci_runs = len([event for event in events if bool(event.get("ci"))])
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "totalRuns": total_runs,
        "totalItems": total_items,
        "avgItemsPerRun": avg_items_per_run,
        "avgConfidenceScore": avg_confidence_score,
        "ciRuns": ci_runs,
        "ciRate": round((float(ci_runs) / float(total_runs)), 2) if total_runs else 0.0,
        "commands": len(set(str(event.get("command") or "batch") for event in events)),
        "modes": len(set(str(event.get("mode") or "analyze") for event in events)),
        "providers": len(set(str(event.get("provider") or "mixed") for event in events)),
        "models": len(set(str(event.get("model") or "mixed") for event in events)),
        "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
    }


def _breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = grouped.get(name) or {"totalRuns": 0, "totalItems": 0, "avgConfidenceScore": 0.0}
        bucket["totalRuns"] += 1
        bucket["totalItems"] += int(_to_number(event.get("total"), 0))
        bucket["avgConfidenceScore"] += _to_number(event.get("avgConfidenceScore"), 0.0)
        grouped[name] = bucket
    out: Dict[str, Dict[str, Any]] = {}
    for name, item in grouped.items():
        runs = int(item.get("totalRuns") or 0)
        out[name] = {
            "totalRuns": runs,
            "totalItems": int(item.get("totalItems") or 0),
            "avgItemsPerRun": round((float(item.get("totalItems") or 0) / float(runs)), 2) if runs else 0.0,
            "avgConfidenceScore": round((float(item.get("avgConfidenceScore") or 0.0) / float(runs)), 2) if runs else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("totalRuns") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def clear_summary_history() -> None:
    _save_history(_empty_history())


def list_summary_events(
    limit: int = 50,
    command: str = "",
    mode: str = "",
    provider: str = "",
    model: str = "",
) -> List[Dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"command": command, "mode": mode, "provider": provider, "model": model})
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_summary_observability(
    top: int = 5,
    recent: int = 25,
    command: str = "",
    mode: str = "",
    provider: str = "",
    model: str = "",
) -> Dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"command": command, "mode": mode, "provider": provider, "model": model})
    ]
    summary = _summarize_events(events)
    by_command = _breakdown(events, "command")
    by_mode = _breakdown(events, "mode")
    by_provider = _breakdown(events, "provider")
    by_model = _breakdown(events, "model")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "command": command or "",
            "mode": mode or "",
            "provider": provider or "",
            "model": model or "",
        },
        "summary": summary,
        "byCommand": by_command,
        "byMode": by_mode,
        "byProvider": by_provider,
        "byModel": by_model,
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topProviders": _top_from_breakdown(by_provider, top=top),
        "recent": list_summary_events(
            limit=max(1, int(recent or 25)),
            command=command,
            mode=mode,
            provider=provider,
            model=model,
        ),
    }


def summarize_analyses(
    items: List[Dict[str, Any]] | None = None,
    *,
    record: bool = True,
    command: str = "batch",
    mode: str = "analyze",
    provider: str = "",
    model: str = "",
    ci: bool = False,
    source: str = "cli-python",
) -> Dict[str, Any]:
    rows = list(items or [])
    by_language: Dict[str, int] = {}
    by_error_type: Dict[str, int] = {}
    by_file: Dict[str, int] = {}
    by_provider: Dict[str, int] = {}
    by_model: Dict[str, int] = {}
    confidence_sum = 0.0
    confidence_samples = 0

    for item in rows:
        meta = dict(item.get("meta") or {})
        sections = dict(item.get("sections") or {})
        location = dict(item.get("location") or {})
        lang = str(meta.get("language") or "").strip()
        if lang:
            _bump(by_language, lang)
        provider_name = str(meta.get("provider") or "").strip()
        if provider_name:
            _bump(by_provider, provider_name)
        model_name = str(meta.get("model") or "").strip()
        if model_name:
            _bump(by_model, model_name)
        score = meta.get("analysisConfidence", {}).get("score") if isinstance(meta.get("analysisConfidence"), dict) else None
        parsed_score = _to_number(score, float("nan"))
        if math.isfinite(parsed_score):
            confidence_sum += parsed_score
            confidence_samples += 1
        error_detected = str(sections.get("error_detected") or "").split("\n")[0].strip()
        if error_detected:
            _bump(by_error_type, error_detected)
        file_path = str(location.get("file") or "").strip()
        if file_path:
            _bump(by_file, file_path)

    summary = {
        "total": len(rows),
        "byLanguage": by_language,
        "byErrorType": by_error_type,
        "byFile": by_file,
        "byProvider": by_provider,
        "byModel": by_model,
        "topLanguages": _top(by_language),
        "topErrorTypes": _top(by_error_type),
        "topFiles": _top(by_file),
        "topProviders": _top(by_provider),
        "topModels": _top(by_model),
        "avgConfidenceScore": round((confidence_sum / float(confidence_samples)), 2) if confidence_samples else 0.0,
        "confidenceSamples": confidence_samples,
    }

    if record:
        _record_event({
            "command": command,
            "mode": mode,
            "provider": provider or str((summary["topProviders"][0] if summary["topProviders"] else {}).get("key") or "mixed"),
            "model": model or str((summary["topModels"][0] if summary["topModels"] else {}).get("key") or "mixed"),
            "total": summary["total"],
            "languages": len(by_language.keys()),
            "errorTypes": len(by_error_type.keys()),
            "files": len(by_file.keys()),
            "avgConfidenceScore": summary["avgConfidenceScore"],
            "ci": ci,
            "topErrorType": str((summary["topErrorTypes"][0] if summary["topErrorTypes"] else {}).get("key") or ""),
            "topLanguage": str((summary["topLanguages"][0] if summary["topLanguages"] else {}).get("key") or ""),
            "topFile": str((summary["topFiles"][0] if summary["topFiles"] else {}).get("key") or ""),
            "source": source,
        })

    return summary
