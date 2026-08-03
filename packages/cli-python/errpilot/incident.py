from __future__ import annotations

import json
import math
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from . import config as _config

MAX_HISTORY_ENTRIES = 1000
MAX_INCIDENT_BYTES = 10 * 1024 * 1024


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_INCIDENT_HISTORY_FILE") or "").strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "incident-history.json"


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
        payload = json.loads(file_path.read_text())
        if isinstance(payload, dict) and isinstance(payload.get("events"), list):
            return payload
    except Exception:
        pass
    return _empty_history()


def _save_history(data: Dict[str, Any]) -> None:
    file_path = _history_file()
    try:
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_text(json.dumps(data, indent=2))
    except Exception:
        pass


def _safe_json_parse(text: str) -> Any:
    try:
        return json.loads(text)
    except Exception:
        return None


def _extract_error_text(payload: Any) -> str:
    if payload is None:
        return ""
    if isinstance(payload, str):
        return payload
    if isinstance(payload, dict):
        exception = payload.get("exception")
        if isinstance(exception, dict):
            values = exception.get("values")
            if isinstance(values, list) and values:
                first = values[0] if isinstance(values[0], dict) else {}
                err_type = str(first.get("type") or "Error")
                err_value = str(first.get("value") or "")
                frames = ((first.get("stacktrace") or {}).get("frames") if isinstance(first.get("stacktrace"), dict) else []) or []
                lines: List[str] = []
                if isinstance(frames, list):
                    for frame in frames[-20:]:
                        if not isinstance(frame, dict):
                            continue
                        filename = str(frame.get("filename") or "unknown")
                        lineno = str(frame.get("lineno") or "?")
                        func = str(frame.get("function") or "unknown")
                        lines.append(f"{filename}:{lineno} in {func}")
                stack = "\n".join(lines).strip()
                base = f"{err_type}: {err_value}".strip()
                return f"{base}\n{stack}".strip()
        err = payload.get("error")
        if isinstance(err, dict):
            return json.dumps(err, indent=2)
    try:
        return json.dumps(payload, indent=2)
    except Exception:
        return str(payload)


def _infer_incident_id(payload: Any) -> str:
    if not isinstance(payload, dict):
        return ""
    candidate = (
        payload.get("id")
        or payload.get("event_id")
        or payload.get("eventId")
        or ((payload.get("issue") or {}).get("id") if isinstance(payload.get("issue"), dict) else None)
        or ((payload.get("incident") or {}).get("id") if isinstance(payload.get("incident"), dict) else None)
        or payload.get("fingerprint")
    )
    return str(candidate) if candidate else ""


def _infer_severity(text: str) -> str:
    value = str(text or "").lower()
    if not value:
        return "unknown"
    if any(token in value for token in ("sev0", "sev1", "critical", "fatal", "panic", "outage", "customer impact", "p0")):
        return "critical"
    if any(token in value for token in ("sev2", "error", "exception", "failed", "5xx", "degraded", "rollback")):
        return "error"
    if any(token in value for token in ("sev3", "warn", "warning", "latency", "timeout")):
        return "warning"
    return "info"


def _path_exists(value: str) -> bool:
    try:
        return Path(value).exists()
    except Exception:
        return False


def _infer_source_type(input_value: str, stdin_text: str | None = None) -> str:
    if stdin_text is not None or input_value == "-":
        return "stdin"
    if str(input_value or "").lower().startswith(("http://", "https://")):
        return "url"
    if _path_exists(str(input_value or "")):
        return "file"
    return "raw"


def _normalize_stage(value: Any) -> str:
    stage = str(value or "ingest")
    return stage if stage in {"ingest", "fix", "timeline", "share", "preview"} else "ingest"


def _normalize_mode(value: Any) -> str:
    mode = str(value or "fix")
    return mode if mode in {"analyze", "fix", "maintenance"} else "fix"


def _normalize_success(value: Any) -> bool:
    if value is True or value is False:
        return bool(value)
    return True


def _normalize_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    confidence_value = _to_number(payload.get("confidenceScore"), float("nan"))
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "stage": _normalize_stage(payload.get("stage")),
        "command": str(payload.get("command") or "incident"),
        "mode": _normalize_mode(payload.get("mode")),
        "source": str(payload.get("source") or "cli-python"),
        "sourceType": str(payload.get("sourceType") or "unknown"),
        "provider": str(payload.get("provider") or "unknown"),
        "model": str(payload.get("model") or "unknown"),
        "severity": str(payload.get("severity") or "unknown"),
        "payloadFormat": str(payload.get("payloadFormat") or "unknown"),
        "rawChars": max(0, int(_to_number(payload.get("rawChars"), 0))),
        "errorChars": max(0, int(_to_number(payload.get("errorChars"), 0))),
        "errorLines": max(0, int(_to_number(payload.get("errorLines"), 0))),
        "incidentId": str(payload.get("incidentId") or ""),
        "urlHost": str(payload.get("urlHost") or ""),
        "hasPayload": bool(payload.get("hasPayload")),
        "hasErrorText": bool(payload.get("hasErrorText")),
        "diffDetected": bool(payload.get("diffDetected")),
        "success": _normalize_success(payload.get("success")),
        "confidenceScore": round(float(confidence_value), 2) if math.isfinite(confidence_value) else None,
        "latencyMs": max(0, int(_to_number(payload.get("latencyMs"), 0))),
        "error": str(payload.get("error") or ""),
    }


def record_incident_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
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
    for key in ("stage", "sourceType", "provider", "model", "command", "mode", "source"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(event.get(key) or "") != expected:
            return False
    success = str(filters.get("success") or "").strip().lower()
    if success == "true" and event.get("success") is not True:
        return False
    if success == "false" and event.get("success") is not False:
        return False
    return True


def _summarize_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    success = len([item for item in events if item.get("success") is True])
    failed = total - success
    avg_raw_chars = round(sum(_to_number(item.get("rawChars"), 0) for item in events) / float(total), 2) if total else 0.0
    avg_error_chars = round(sum(_to_number(item.get("errorChars"), 0) for item in events) / float(total), 2) if total else 0.0
    confidence_rows = [
        _to_number(item.get("confidenceScore"), float("nan"))
        for item in events
        if item.get("confidenceScore") is not None
    ]
    confidence_rows = [row for row in confidence_rows if math.isfinite(row)]
    avg_confidence = round(sum(confidence_rows) / float(len(confidence_rows)), 2) if confidence_rows else 0.0
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "total": total,
        "success": success,
        "failed": failed,
        "successRate": round((float(success) / float(total)), 3) if total else 0.0,
        "ingests": len([item for item in events if item.get("stage") == "ingest"]),
        "fixes": len([item for item in events if item.get("stage") == "fix"]),
        "timelines": len([item for item in events if item.get("stage") == "timeline"]),
        "shares": len([item for item in events if item.get("stage") == "share"]),
        "previews": len([item for item in events if item.get("stage") == "preview"]),
        "avgRawChars": avg_raw_chars,
        "avgErrorChars": avg_error_chars,
        "avgConfidenceScore": avg_confidence,
        "stages": len(set(str(item.get("stage") or "ingest") for item in events)),
        "sourceTypes": len(set(str(item.get("sourceType") or "unknown") for item in events)),
        "providers": len(set(str(item.get("provider") or "unknown") for item in events)),
        "models": len(set(str(item.get("model") or "unknown") for item in events)),
        "commands": len(set(str(item.get("command") or "incident") for item in events)),
        "sources": len(set(str(item.get("source") or "cli-python") for item in events)),
        "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
    }


def _breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    buckets: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = buckets.get(name) or {
            "total": 0,
            "success": 0,
            "failed": 0,
            "avgRawChars": 0.0,
            "avgErrorChars": 0.0,
            "avgConfidenceScore": 0.0,
            "confidenceSamples": 0,
        }
        bucket["total"] += 1
        if event.get("success") is True:
            bucket["success"] += 1
        else:
            bucket["failed"] += 1
        bucket["avgRawChars"] += _to_number(event.get("rawChars"), 0)
        bucket["avgErrorChars"] += _to_number(event.get("errorChars"), 0)
        score = _to_number(event.get("confidenceScore"), float("nan"))
        if math.isfinite(score):
            bucket["avgConfidenceScore"] += score
            bucket["confidenceSamples"] += 1
        buckets[name] = bucket
    out: Dict[str, Dict[str, Any]] = {}
    for name, item in buckets.items():
        total = int(item.get("total") or 0)
        confidence_samples = int(item.get("confidenceSamples") or 0)
        out[name] = {
            "total": total,
            "success": int(item.get("success") or 0),
            "failed": int(item.get("failed") or 0),
            "successRate": round((float(item.get("success") or 0) / float(total)), 3) if total else 0.0,
            "avgRawChars": round((float(item.get("avgRawChars") or 0.0) / float(total)), 2) if total else 0.0,
            "avgErrorChars": round((float(item.get("avgErrorChars") or 0.0) / float(total)), 2) if total else 0.0,
            "avgConfidenceScore": round((float(item.get("avgConfidenceScore") or 0.0) / float(confidence_samples)), 2)
            if confidence_samples
            else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def clear_incident_history() -> None:
    _save_history(_empty_history())


def list_incident_events(
    limit: int = 50,
    stage: str = "",
    source_type: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
    success: str = "",
) -> List[Dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "stage": stage,
                "sourceType": source_type,
                "provider": provider,
                "model": model,
                "command": command,
                "mode": mode,
                "source": source,
                "success": success,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_incident_observability(
    top: int = 5,
    recent: int = 25,
    stage: str = "",
    source_type: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
    success: str = "",
) -> Dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "stage": stage,
                "sourceType": source_type,
                "provider": provider,
                "model": model,
                "command": command,
                "mode": mode,
                "source": source,
                "success": success,
            },
        )
    ]
    by_stage = _breakdown(events, "stage")
    by_source_type = _breakdown(events, "sourceType")
    by_provider = _breakdown(events, "provider")
    by_model = _breakdown(events, "model")
    by_command = _breakdown(events, "command")
    by_source = _breakdown(events, "source")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "stage": stage or "",
            "sourceType": source_type or "",
            "provider": provider or "",
            "model": model or "",
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
            "success": success or "",
        },
        "summary": _summarize_events(events),
        "byStage": by_stage,
        "bySourceType": by_source_type,
        "byProvider": by_provider,
        "byModel": by_model,
        "byCommand": by_command,
        "bySource": by_source,
        "topStages": _top_from_breakdown(by_stage, top=top),
        "topSourceTypes": _top_from_breakdown(by_source_type, top=top),
        "topProviders": _top_from_breakdown(by_provider, top=top),
        "topModels": _top_from_breakdown(by_model, top=top),
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "recent": list_incident_events(
            limit=max(1, int(recent or 25)),
            stage=stage,
            source_type=source_type,
            provider=provider,
            model=model,
            command=command,
            mode=mode,
            source=source,
            success=success,
        ),
    }


def load_incident_input(
    input_value: str,
    *,
    command: str = "incident",
    mode: str = "fix",
    source: str = "cli-python",
    stage: str = "ingest",
    record: bool = True,
    stdin_text: str | None = None,
    source_label: str = "raw-input",
    timeout_sec: float = 20.0,
) -> Dict[str, Any]:
    if not input_value:
        raise ValueError("Incident input is required.")

    started = time.time()
    source_type = _infer_source_type(str(input_value), stdin_text=stdin_text)

    try:
        incident_source = str(input_value)
        raw = ""
        url_host = ""
        if source_type == "url":
            req = Request(str(input_value), headers={"User-Agent": "errpilot-python-cli"})
            with urlopen(req, timeout=max(1.0, float(timeout_sec or 20.0))) as response:
                # Cap remote payloads: a multi-GB "incident" URL must not OOM the CLI.
                raw_bytes = response.read(MAX_INCIDENT_BYTES + 1)
                if len(raw_bytes) > MAX_INCIDENT_BYTES:
                    raise ValueError(f"Incident payload exceeds {MAX_INCIDENT_BYTES} bytes; refusing to ingest.")
                raw = raw_bytes.decode("utf-8", errors="replace")
            url_host = str(urlparse(str(input_value)).netloc or "")
        elif source_type == "stdin":
            incident_source = "stdin"
            raw = str(stdin_text or "")
        elif source_type == "file":
            raw = Path(str(input_value)).read_text(encoding="utf-8", errors="replace")
        else:
            incident_source = str(source_label or "raw-input")
            raw = str(input_value)

        payload = _safe_json_parse(raw)
        error_text = _extract_error_text(payload if payload is not None else raw)
        incident = {
            "source": incident_source,
            "raw": raw,
            "payload": payload,
            "errorText": error_text,
            "incidentId": _infer_incident_id(payload),
            "sourceType": source_type,
            "payloadFormat": "json" if payload is not None else "text",
            "severity": _infer_severity(error_text or raw),
            "urlHost": url_host,
        }
        if record:
            record_incident_event(
                {
                    "stage": stage,
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "sourceType": source_type,
                    "payloadFormat": incident["payloadFormat"],
                    "severity": incident["severity"],
                    "rawChars": len(raw),
                    "errorChars": len(str(error_text or "")),
                    "errorLines": len([line for line in str(error_text or "").splitlines() if line.strip()]),
                    "incidentId": incident["incidentId"],
                    "urlHost": incident["urlHost"],
                    "hasPayload": payload is not None,
                    "hasErrorText": bool(error_text),
                    "success": True,
                    "latencyMs": int(round((time.time() - started) * 1000)),
                }
            )
        return incident
    except Exception as error:
        if record:
            record_incident_event(
                {
                    "stage": stage,
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "sourceType": source_type,
                    "success": False,
                    "error": str(error),
                    "latencyMs": int(round((time.time() - started) * 1000)),
                }
            )
        raise


def build_failing_test_first_prompt(incident: Dict[str, Any] | None = None) -> str:
    text = str((incident or {}).get("errorText") or (incident or {}).get("raw") or "")
    snippet = text[:6000]
    return "\n".join(
        [
            "Incident-to-fix mode enabled.",
            "Step 1: produce a reproducible failing test first.",
            "Step 2: propose minimal code patch that makes test pass.",
            "Step 3: include rollback and validation notes.",
            "",
            "Incident payload excerpt:",
            snippet,
        ]
    )
