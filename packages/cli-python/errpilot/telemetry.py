from __future__ import annotations

import json
import math
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import requests

from .config import get_config
from . import config as _config

MAX_HISTORY_ENTRIES = 1000
DEFAULT_TIMEOUT_MS = 2000
DEFAULT_SAMPLE_RATE = 1.0
DEFAULT_MAX_PAYLOAD_BYTES = 24000


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_TELEMETRY_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "telemetry-history.json"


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


def _normalize_bool(value: Any, fallback: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    key = str(value or "").strip().lower()
    if key in {"1", "true", "yes", "on"}:
        return True
    if key in {"0", "false", "no", "off"}:
        return False
    return fallback


def _status_group(status: str) -> str:
    key = str(status or "").strip().lower()
    if key == "sent":
        return "sent"
    if key == "failed":
        return "failed"
    if key.startswith("skipped_"):
        return "skipped"
    if key.startswith("dropped_"):
        return "dropped"
    return "other"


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


def _normalize_endpoint(value: Any) -> str:
    raw = str(value or "").strip()
    if not raw:
        return ""
    try:
        from urllib.parse import urlparse

        parsed = urlparse(raw)
        if parsed.scheme and parsed.netloc:
            return f"{parsed.scheme}://{parsed.netloc}{parsed.path or ''}"
    except Exception:
        pass
    return raw


def _normalize_event_name(event: Any) -> str:
    text = str(event or "").strip()
    return text or "unknown"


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


def _normalize_history_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    status = str(payload.get("status") or "unknown")
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "event": _normalize_event_name(payload.get("event")),
        "status": status,
        "group": _status_group(status),
        "environment": str(payload.get("environment") or "dev"),
        "endpoint": _normalize_endpoint(payload.get("endpoint")),
        "provider": str(payload.get("provider") or ""),
        "model": str(payload.get("model") or ""),
        "command": str(payload.get("command") or ""),
        "mode": str(payload.get("mode") or ""),
        "cached": payload.get("cached") if isinstance(payload.get("cached"), bool) else None,
        "durationMs": float(payload.get("durationMs")) if isinstance(payload.get("durationMs"), (int, float)) else None,
        "payloadBytes": int(payload.get("payloadBytes")) if isinstance(payload.get("payloadBytes"), (int, float)) else None,
        "httpStatus": int(payload.get("httpStatus")) if isinstance(payload.get("httpStatus"), (int, float)) else None,
        "error": str(payload.get("error") or ""),
        "source": str(payload.get("source") or ""),
    }


def _record_event(event: Dict[str, Any]) -> Dict[str, Any]:
    history = _load_history()
    events: List[Dict[str, Any]] = list(history.get("events") or [])
    normalized = _normalize_history_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def _resolve_enabled(override: Any) -> bool:
    if isinstance(override, bool):
        return override
    env_value = os.getenv("ERRPILOT_TELEMETRY")
    if isinstance(env_value, str) and env_value.strip():
        return _normalize_bool(env_value, False)
    return get_config("telemetry") is True


def _resolve_settings(overrides: Dict[str, Any] | None = None) -> Dict[str, Any]:
    source = dict(overrides or {})
    endpoint = str(
        source.get("endpoint")
        or os.getenv("ERRPILOT_TELEMETRY_URL")
        or os.getenv("ERRPILOT_TELEMETRY_ENDPOINT")
        or get_config("telemetry_endpoint")
        or ""
    ).strip()
    timeout_ms = max(
        250,
        int(
            _to_number(
                source.get("timeout_ms")
                or os.getenv("ERRPILOT_TELEMETRY_TIMEOUT_MS")
                or get_config("telemetry_timeout_ms")
                or (DEFAULT_TIMEOUT_MS * 1000.0),
                DEFAULT_TIMEOUT_MS * 1000.0,
            )
        ),
    )
    sample_rate = max(
        0.0,
        min(
            1.0,
            _to_number(
                source.get("sample_rate")
                or os.getenv("ERRPILOT_TELEMETRY_SAMPLE_RATE")
                or get_config("telemetry_sample_rate")
                or DEFAULT_SAMPLE_RATE,
                DEFAULT_SAMPLE_RATE,
            ),
        ),
    )
    max_payload_bytes = max(
        1024,
        int(
            _to_number(
                source.get("max_payload_bytes")
                or os.getenv("ERRPILOT_TELEMETRY_MAX_PAYLOAD_BYTES")
                or get_config("telemetry_max_payload_bytes")
                or DEFAULT_MAX_PAYLOAD_BYTES,
                DEFAULT_MAX_PAYLOAD_BYTES,
            )
        ),
    )
    requested_environment = str(
        source.get("environment")
        or os.getenv("ERRPILOT_TELEMETRY_ENV")
        or get_config("telemetry_environment")
        or "auto"
    ).strip().lower()
    return {
        "enabled": _resolve_enabled(source.get("enabled")),
        "endpoint": endpoint,
        "requested_environment": requested_environment,
        "timeout_ms": timeout_ms,
        "sample_rate": sample_rate,
        "max_payload_bytes": max_payload_bytes,
        "source": str(source.get("source") or "errpilot-python"),
    }


def infer_telemetry_environment(
    requested_environment: str = "auto",
    event: str = "",
    payload: Dict[str, Any] | None = None,
) -> Dict[str, str]:
    requested = str(requested_environment or "auto").strip().lower()
    if requested in {"dev", "prod"}:
        return {"environment": requested, "reason": "requested"}
    payload_data = dict(payload or {})
    event_name = str(event or "").strip().lower()
    mode = str(payload_data.get("mode") or payload_data.get("command") or "").strip().lower()
    ci = _normalize_bool(os.getenv("CI"), False) or payload_data.get("ci") is True
    provider = str(payload_data.get("provider") or "").strip().lower()
    if ci or "ci" in event_name or "ci" in mode:
        return {"environment": "prod", "reason": "ci-runtime"}
    if mode == "fix" or event_name == "fix":
        return {"environment": "prod", "reason": "fix-mode"}
    if provider in {"ollama", "lmstudio"}:
        return {"environment": "dev", "reason": "local-provider"}
    return {"environment": "dev", "reason": "default-dev"}


def _should_sample(sample_rate: float) -> bool:
    if sample_rate >= 1.0:
        return True
    if sample_rate <= 0.0:
        return False
    import random

    return random.random() <= sample_rate


def _safe_payload_bytes(value: Any) -> int:
    try:
        return len(json.dumps(value).encode("utf-8"))
    except Exception:
        return -1


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    event_filter = str(filters.get("event") or "").strip()
    status_filter = str(filters.get("status") or "").strip()
    environment_filter = str(filters.get("environment") or "").strip()
    if event_filter and str(event.get("event") or "") != event_filter:
        return False
    if status_filter and str(event.get("status") or "") != status_filter:
        return False
    if environment_filter and str(event.get("environment") or "") != environment_filter:
        return False
    return True


def _summarize(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    sent = len([event for event in events if event.get("group") == "sent"])
    failed = len([event for event in events if event.get("group") == "failed"])
    skipped = len([event for event in events if event.get("group") == "skipped"])
    dropped = len([event for event in events if event.get("group") == "dropped"])
    attempts = sent + failed
    durations = [
        _to_number(event.get("durationMs"), 0.0)
        for event in events
        if event.get("group") in {"sent", "failed"}
    ]
    avg_duration_ms = round(sum(durations) / len(durations), 2) if durations else 0.0
    return {
        "total": total,
        "sent": sent,
        "failed": failed,
        "skipped": skipped,
        "dropped": dropped,
        "attempts": attempts,
        "successRate": round((float(sent) / float(attempts)), 2) if attempts else 0.0,
        "deliveryRate": round((float(sent) / float(total)), 2) if total else 0.0,
        "avgDurationMs": avg_duration_ms,
    }


def _build_breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        grouped.setdefault(name, []).append(event)
    out: Dict[str, Dict[str, Any]] = {}
    for name, rows in grouped.items():
        summary = _summarize(rows)
        latest = sorted(rows, key=lambda item: _parse_ts(item.get("ts")), reverse=True)
        out[name] = {
            **summary,
            "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def list_telemetry_events(
    limit: int = 50,
    event: str = "",
    status: str = "",
    environment: str = "",
) -> List[Dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"event": event, "status": status, "environment": environment})
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_telemetry_observability(
    top: int = 5,
    recent: int = 25,
    event: str = "",
    status: str = "",
    environment: str = "",
) -> Dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"event": event, "status": status, "environment": environment})
    ]
    summary = _summarize(events)
    by_event = _build_breakdown(events, "event")
    by_status = _build_breakdown(events, "status")
    by_environment = _build_breakdown(events, "environment")
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "event": event or "",
            "status": status or "",
            "environment": environment or "",
        },
        "summary": {
            **summary,
            "events": len(by_event.keys()),
            "statuses": len(by_status.keys()),
            "environments": len(by_environment.keys()),
            "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
        },
        "byEvent": by_event,
        "byStatus": by_status,
        "byEnvironment": by_environment,
        "topEvents": _top_from_breakdown(by_event, top=top),
        "recent": list_telemetry_events(
            limit=max(1, int(recent or 25)),
            event=event,
            status=status,
            environment=environment,
        ),
    }


def clear_telemetry_history() -> None:
    _save_history(_empty_history())


def send_telemetry(
    event: str,
    payload: Dict[str, Any] | None = None,
    overrides: Dict[str, Any] | None = None,
) -> bool:
    payload_data = dict(payload or {})
    name = _normalize_event_name(event)
    settings = _resolve_settings(overrides)
    env_meta = infer_telemetry_environment(
        requested_environment=str(settings.get("requested_environment") or "auto"),
        event=name,
        payload=payload_data,
    )
    common = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "event": name,
        "environment": env_meta.get("environment") or "dev",
        "endpoint": settings.get("endpoint") or "",
        "provider": str(payload_data.get("provider") or ""),
        "model": str(payload_data.get("model") or ""),
        "command": str(payload_data.get("command") or ""),
        "mode": str(payload_data.get("mode") or ""),
        "cached": payload_data.get("cached") if isinstance(payload_data.get("cached"), bool) else None,
        "source": str(settings.get("source") or "errpilot-python"),
    }

    if settings.get("enabled") is not True:
        _record_event({**common, "status": "skipped_disabled"})
        return False
    endpoint = str(settings.get("endpoint") or "").strip()
    if not endpoint:
        _record_event({**common, "status": "skipped_missing_endpoint"})
        return False
    sample_rate = _to_number(settings.get("sample_rate"), DEFAULT_SAMPLE_RATE)
    if not _should_sample(sample_rate):
        _record_event({**common, "status": "dropped_sampled"})
        return False

    body = {
        "event": name,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "environment": env_meta.get("environment") or "dev",
        "environmentReason": env_meta.get("reason") or "",
        "payload": payload_data,
    }
    payload_bytes = _safe_payload_bytes(body)
    if payload_bytes < 0 or payload_bytes > int(settings.get("max_payload_bytes") or DEFAULT_MAX_PAYLOAD_BYTES):
        _record_event({
            **common,
            "status": "dropped_oversize",
            "payloadBytes": payload_bytes if payload_bytes >= 0 else None,
        })
        return False

    timeout_s = max(0.25, _to_number(settings.get("timeout_ms"), DEFAULT_TIMEOUT_MS) / 1000.0)
    # The HTTP POST is off the hot path: analyze/fix must never block up to the
    # telemetry timeout waiting for a network call.
    threading.Thread(
        target=_post_and_record,
        args=(settings, body, common, timeout_s, payload_bytes),
        daemon=True,
    ).start()
    return True


def _post_and_record(
    settings: Dict[str, Any],
    body: Dict[str, Any],
    common: Dict[str, Any],
    timeout_s: float,
    payload_bytes: int,
) -> None:
    endpoint = str(settings.get("endpoint") or "").strip()
    started = datetime.now(timezone.utc).timestamp() * 1000.0
    try:
        res = requests.post(endpoint, json=body, timeout=timeout_s)
        duration_ms = int((datetime.now(timezone.utc).timestamp() * 1000.0) - started)
        ok = bool(res.ok)
        _record_event({
            **common,
            "status": "sent" if ok else "failed",
            "durationMs": duration_ms,
            "payloadBytes": payload_bytes,
            "httpStatus": int(res.status_code),
            "error": "" if ok else f"HTTP {int(res.status_code)}",
        })
    except Exception as exc:
        duration_ms = int((datetime.now(timezone.utc).timestamp() * 1000.0) - started)
        _record_event({
            **common,
            "status": "failed",
            "durationMs": duration_ms,
            "payloadBytes": payload_bytes,
            "error": str(exc),
        })
