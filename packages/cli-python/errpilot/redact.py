from __future__ import annotations

import json
import math
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from . import config as _config

MAX_HISTORY_ENTRIES = 1000

SECRET_PATTERNS: List[tuple[str, re.Pattern[str]]] = [
    ("openai_key", re.compile(r"sk-(?:proj-)?[A-Za-z0-9_-]{20,}", re.I)),
    ("github_token", re.compile(r"gh(?:p|o|u|s|r)_[A-Za-z0-9]{30,}", re.I)),
    ("slack_token", re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}", re.I)),
    ("google_api_key", re.compile(r"AIza[0-9A-Za-z-_]{35}")),
    ("stripe_key", re.compile(r"sk_(?:live|test)_[A-Za-z0-9]{16,}", re.I)),
    ("aws_access_key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("aws_secret_key", re.compile(r"(aws_secret_access_key)\s*[:=]\s*[A-Za-z0-9/+=]{40}", re.I)),
    (
        "private_key",
        re.compile(
            r"-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----"
        ),
    ),
    ("jwt", re.compile(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+")),
    ("bearer_token", re.compile(r"Bearer\s+[A-Za-z0-9._-]{20,}", re.I)),
    ("password_kv", re.compile(r"(password|passwd|pwd|secret)\s*[:=]\s*[^\s]+", re.I)),
    ("api_key_kv", re.compile(r"(api[_-]?key|token)\s*[:=]\s*[^\s]+", re.I)),
]

EMAIL_PATTERN = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_REDACT_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "redact-history.json"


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


def _safe_to_iso_string(value: Any) -> str:
    if not value:
        return datetime.now(timezone.utc).isoformat()
    text = str(value).strip()
    if not text:
        return datetime.now(timezone.utc).isoformat()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
        return parsed.isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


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


def _normalize_rule_hits(value: Any) -> Dict[str, int]:
    out: Dict[str, int] = {}
    if not isinstance(value, dict):
        return out
    for name, count in value.items():
        key = str(name or "").strip()
        if not key:
            continue
        num = max(0, int(_to_number(count, 0)))
        if num > 0:
            out[key] = num
    return out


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
        file_path.write_text(json.dumps(data, indent=2, ensure_ascii=False))
    except Exception:
        # Best effort only.
        pass


def _normalize_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    return {
        "ts": _safe_to_iso_string(payload.get("ts")),
        "command": str(payload.get("command") or "analyze"),
        "mode": str(payload.get("mode") or "analyze"),
        "source": str(payload.get("source") or "cli-python"),
        "redactEnabled": _normalize_bool(payload.get("redactEnabled"), True),
        "redactEmails": _normalize_bool(payload.get("redactEmails"), False),
        "changed": _normalize_bool(payload.get("changed"), False),
        "inputChars": max(0, int(_to_number(payload.get("inputChars"), 0))),
        "outputChars": max(0, int(_to_number(payload.get("outputChars"), 0))),
        "redactedCount": max(0, int(_to_number(payload.get("redactedCount"), 0))),
        "ruleHits": _normalize_rule_hits(payload.get("ruleHits")),
        "success": _normalize_bool(payload.get("success"), True),
        "durationMs": max(0, int(_to_number(payload.get("durationMs"), 0))),
        "error": str(payload.get("error") or ""),
    }


def record_redact_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def clear_redact_history() -> None:
    _save_history(_empty_history())


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("command", "mode", "source"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(event.get(key) or "") != expected:
            return False
    for key in ("redactEnabled", "redactEmails", "changed", "success"):
        expected = str(filters.get(key) or "").strip().lower()
        if not expected:
            continue
        if expected == "true" and event.get(key) is not True:
            return False
        if expected == "false" and event.get(key) is not False:
            return False
    rule = str(filters.get("rule") or "").strip()
    if rule and int(_to_number((event.get("ruleHits") or {}).get(rule), 0)) <= 0:
        return False
    return True


def list_redact_events(
    limit: int = 50,
    command: str = "",
    mode: str = "",
    source: str = "",
    redact_enabled: str = "",
    redact_emails: str = "",
    changed: str = "",
    success: str = "",
    rule: str = "",
) -> List[Dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "command": command,
                "mode": mode,
                "source": source,
                "redactEnabled": redact_enabled,
                "redactEmails": redact_emails,
                "changed": changed,
                "success": success,
                "rule": rule,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    try:
        limit_val = max(1, int(limit))
    except (TypeError, ValueError):
        limit_val = 50
    return events[:limit_val]


def _summarize_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    success = len([event for event in events if event.get("success") is True])
    failed = total - success
    enabled = len([event for event in events if event.get("redactEnabled") is True])
    disabled = total - enabled
    emails_enabled = len([event for event in events if event.get("redactEmails") is True])
    changed = len([event for event in events if event.get("changed") is True])
    unchanged = total - changed
    total_redactions = sum(int(_to_number(event.get("redactedCount"), 0)) for event in events)
    input_chars = sum(int(_to_number(event.get("inputChars"), 0)) for event in events)
    output_chars = sum(int(_to_number(event.get("outputChars"), 0)) for event in events)
    duration_ms = sum(int(_to_number(event.get("durationMs"), 0)) for event in events)
    rules = {
        str(name)
        for event in events
        for name in (event.get("ruleHits") or {}).keys()
        if str(name or "").strip()
    }
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "total": total,
        "success": success,
        "failed": failed,
        "successRate": round((float(success) / float(total)), 3) if total else 0.0,
        "enabled": enabled,
        "disabled": disabled,
        "enabledRate": round((float(enabled) / float(total)), 3) if total else 0.0,
        "emailsEnabled": emails_enabled,
        "emailRate": round((float(emails_enabled) / float(total)), 3) if total else 0.0,
        "changed": changed,
        "unchanged": unchanged,
        "changedRate": round((float(changed) / float(total)), 3) if total else 0.0,
        "totalRedactions": total_redactions,
        "avgRedactionsPerRun": round((float(total_redactions) / float(total)), 2) if total else 0.0,
        "avgInputChars": round((float(input_chars) / float(total)), 2) if total else 0.0,
        "avgOutputChars": round((float(output_chars) / float(total)), 2) if total else 0.0,
        "avgDurationMs": round((float(duration_ms) / float(total)), 2) if total else 0.0,
        "commands": len(set(str(event.get("command") or "analyze") for event in events)),
        "modes": len(set(str(event.get("mode") or "analyze") for event in events)),
        "sources": len(set(str(event.get("source") or "cli-python") for event in events)),
        "rules": len(rules),
        "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
    }


def _build_breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = grouped.get(name) or {
            "total": 0,
            "success": 0,
            "failed": 0,
            "enabled": 0,
            "disabled": 0,
            "changed": 0,
            "unchanged": 0,
            "redactedCount": 0,
            "inputChars": 0,
            "outputChars": 0,
            "durationMs": 0,
        }
        bucket["total"] += 1
        if event.get("success") is True:
            bucket["success"] += 1
        else:
            bucket["failed"] += 1
        if event.get("redactEnabled") is True:
            bucket["enabled"] += 1
        else:
            bucket["disabled"] += 1
        if event.get("changed") is True:
            bucket["changed"] += 1
        else:
            bucket["unchanged"] += 1
        bucket["redactedCount"] += int(_to_number(event.get("redactedCount"), 0))
        bucket["inputChars"] += int(_to_number(event.get("inputChars"), 0))
        bucket["outputChars"] += int(_to_number(event.get("outputChars"), 0))
        bucket["durationMs"] += int(_to_number(event.get("durationMs"), 0))
        grouped[name] = bucket

    out: Dict[str, Dict[str, Any]] = {}
    for name, bucket in grouped.items():
        total = int(bucket.get("total") or 0)
        out[name] = {
            "total": total,
            "success": int(bucket.get("success") or 0),
            "failed": int(bucket.get("failed") or 0),
            "successRate": round((float(bucket.get("success") or 0) / float(total)), 3) if total else 0.0,
            "enabled": int(bucket.get("enabled") or 0),
            "disabled": int(bucket.get("disabled") or 0),
            "enabledRate": round((float(bucket.get("enabled") or 0) / float(total)), 3) if total else 0.0,
            "changed": int(bucket.get("changed") or 0),
            "unchanged": int(bucket.get("unchanged") or 0),
            "changedRate": round((float(bucket.get("changed") or 0) / float(total)), 3) if total else 0.0,
            "totalRedactions": int(bucket.get("redactedCount") or 0),
            "avgRedactions": round((float(bucket.get("redactedCount") or 0) / float(total)), 2) if total else 0.0,
            "avgInputChars": round((float(bucket.get("inputChars") or 0) / float(total)), 2) if total else 0.0,
            "avgOutputChars": round((float(bucket.get("outputChars") or 0) / float(total)), 2) if total else 0.0,
            "avgDurationMs": round((float(bucket.get("durationMs") or 0) / float(total)), 2) if total else 0.0,
        }
    return out


def _rule_breakdown(events: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for event in events:
        for name, count_raw in (event.get("ruleHits") or {}).items():
            count = max(0, int(_to_number(count_raw, 0)))
            if count <= 0:
                continue
            key = str(name or "").strip()
            if not key:
                continue
            bucket = grouped.get(key) or {"total": 0, "runs": 0}
            bucket["total"] += count
            bucket["runs"] += 1
            grouped[key] = bucket
    out: Dict[str, Dict[str, Any]] = {}
    for name, item in grouped.items():
        runs = max(0, int(item.get("runs") or 0))
        total = max(0, int(item.get("total") or 0))
        out[name] = {
            "total": total,
            "runs": runs,
            "avgPerRun": round((float(total) / float(runs)), 2) if runs else 0.0,
        }
    return out


def _top_from_breakdown(
    data: Dict[str, Dict[str, Any]],
    top: int = 5,
    field: str = "total",
) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(
        key=lambda row: (-(int(_to_number(row.get(field), 0))), str(row.get("name") or ""))
    )
    return rows[: max(1, int(top or 5))]


def get_redact_observability(
    top: int = 5,
    recent: int = 25,
    command: str = "",
    mode: str = "",
    source: str = "",
    redact_enabled: str = "",
    redact_emails: str = "",
    changed: str = "",
    success: str = "",
    rule: str = "",
) -> Dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "command": command,
                "mode": mode,
                "source": source,
                "redactEnabled": redact_enabled,
                "redactEmails": redact_emails,
                "changed": changed,
                "success": success,
                "rule": rule,
            },
        )
    ]
    by_command = _build_breakdown(events, "command")
    by_mode = _build_breakdown(events, "mode")
    by_source = _build_breakdown(events, "source")
    by_rule = _rule_breakdown(events)
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
            "redactEnabled": redact_enabled or "",
            "redactEmails": redact_emails or "",
            "changed": changed or "",
            "success": success or "",
            "rule": rule or "",
        },
        "summary": _summarize_events(events),
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "byRule": by_rule,
        "topCommands": _top_from_breakdown(by_command, top=top, field="total"),
        "topSources": _top_from_breakdown(by_source, top=top, field="total"),
        "topRules": _top_from_breakdown(by_rule, top=top, field="total"),
        "recent": list_redact_events(
            limit=recent,
            command=command,
            mode=mode,
            source=source,
            redact_enabled=redact_enabled,
            redact_emails=redact_emails,
            changed=changed,
            success=success,
            rule=rule,
        ),
    }


def redact_text(
    text: str,
    redact_emails: bool = False,
    *,
    redact_enabled: bool = True,
    record: bool = False,
    command: str = "analyze",
    mode: str = "analyze",
    source: str = "cli-python",
) -> Dict[str, Any]:
    started = time.perf_counter()
    original = str(text or "")
    redacted = original
    redacted_count = 0
    rule_hits: Dict[str, int] = {}
    try:
        if redact_enabled:
            for label, pattern in SECRET_PATTERNS:
                matches = list(pattern.finditer(redacted))
                if matches:
                    hit_count = len(matches)
                    rule_hits[label] = int(rule_hits.get(label, 0)) + hit_count
                    redacted_count += hit_count
                redacted = pattern.sub(f"[REDACTED:{label}]", redacted)
            if redact_emails:
                matches = list(EMAIL_PATTERN.finditer(redacted))
                if matches:
                    hit_count = len(matches)
                    rule_hits["email"] = int(rule_hits.get("email", 0)) + hit_count
                    redacted_count += hit_count
                redacted = EMAIL_PATTERN.sub("[REDACTED:email]", redacted)

        changed = redacted != original
        if record:
            record_redact_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "redactEnabled": bool(redact_enabled),
                    "redactEmails": bool(redact_emails),
                    "changed": changed,
                    "inputChars": len(original),
                    "outputChars": len(redacted),
                    "redactedCount": redacted_count,
                    "ruleHits": rule_hits,
                    "success": True,
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                }
            )
        return {
            "redacted": redacted,
            "redacted_count": redacted_count,
            "rule_hits": rule_hits,
            "changed": changed,
        }
    except Exception as exc:
        if record:
            record_redact_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "redactEnabled": bool(redact_enabled),
                    "redactEmails": bool(redact_emails),
                    "changed": False,
                    "inputChars": len(original),
                    "outputChars": len(original),
                    "redactedCount": 0,
                    "ruleHits": {},
                    "success": False,
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                    "error": str(exc),
                }
            )
        raise
