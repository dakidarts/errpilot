from __future__ import annotations

import json
import math
import os
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import config as _config


MAX_HISTORY_ENTRIES = 1200


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_ROLLBACK_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "rollback-history.json"


def _empty_history() -> dict[str, Any]:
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


def _load_history() -> dict[str, Any]:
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


def _save_history(data: dict[str, Any]) -> None:
    file_path = _history_file()
    try:
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_text(json.dumps(data, indent=2))
    except Exception:
        # Best effort only.
        pass


def _normalize_event(event: dict[str, Any] | None = None) -> dict[str, Any]:
    payload = dict(event or {})
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "op": str(payload.get("op") or "capture"),
        "command": str(payload.get("command") or "fix"),
        "mode": str(payload.get("mode") or "fix"),
        "source": str(payload.get("source") or "cli-python"),
        "success": _normalize_bool(payload.get("success"), True),
        "touched": max(0, int(_to_number(payload.get("touched"), 0))),
        "existed": max(0, int(_to_number(payload.get("existed"), 0))),
        "restored": max(0, int(_to_number(payload.get("restored"), 0))),
        "removed": max(0, int(_to_number(payload.get("removed"), 0))),
        "bytesCaptured": max(0, int(_to_number(payload.get("bytesCaptured"), 0))),
        "bytesRestored": max(0, int(_to_number(payload.get("bytesRestored"), 0))),
        "unstage": _normalize_bool(payload.get("unstage"), False),
        "durationMs": max(0, int(_to_number(payload.get("durationMs"), 0))),
        "error": str(payload.get("error") or ""),
    }


def record_rollback_event(event: dict[str, Any] | None = None) -> dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def clear_rollback_history() -> None:
    _save_history(_empty_history())


def _matches(event: dict[str, Any], filters: dict[str, Any]) -> bool:
    for key in ("op", "command", "mode", "source"):
        expected = str(filters.get(key) or "").strip()
        if not expected:
            continue
        if str(event.get(key) or "") != expected:
            return False
    for key in ("success", "unstage"):
        expected = str(filters.get(key) or "").strip().lower()
        if not expected:
            continue
        if expected == "true" and event.get(key) is not True:
            return False
        if expected == "false" and event.get(key) is not False:
            return False
    return True


def list_rollback_events(
    limit: int = 50,
    op: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
    success: str = "",
    unstage: str = "",
) -> list[dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "op": op,
                "command": command,
                "mode": mode,
                "source": source,
                "success": success,
                "unstage": unstage,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def _summarize(events: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(events)
    success = len([event for event in events if event.get("success") is True])
    failed = total - success
    total_touched = sum(int(_to_number(event.get("touched"), 0)) for event in events)
    total_bytes_captured = sum(int(_to_number(event.get("bytesCaptured"), 0)) for event in events)
    total_bytes_restored = sum(int(_to_number(event.get("bytesRestored"), 0)) for event in events)
    total_removed = sum(int(_to_number(event.get("removed"), 0)) for event in events)
    total_restored = sum(int(_to_number(event.get("restored"), 0)) for event in events)
    avg_touched = round(float(total_touched) / float(total), 2) if total else 0.0
    avg_duration = (
        round(sum(_to_number(event.get("durationMs"), 0.0) for event in events) / total, 2)
        if total
        else 0.0
    )
    last_seen = ""
    if events:
        last_seen = max((str(e.get("ts") or "") for e in events), key=_parse_ts)
    return {
        "total": total,
        "success": success,
        "failed": failed,
        "successRate": round((float(success) / float(total)), 3) if total else 0.0,
        "totalTouched": total_touched,
        "totalBytesCaptured": total_bytes_captured,
        "totalBytesRestored": total_bytes_restored,
        "totalRemoved": total_removed,
        "totalRestored": total_restored,
        "avgTouched": avg_touched,
        "avgDurationMs": avg_duration,
        "operations": len(set(str(event.get("op") or "capture") for event in events)),
        "commands": len(set(str(event.get("command") or "fix") for event in events)),
        "modes": len(set(str(event.get("mode") or "fix") for event in events)),
        "sources": len(set(str(event.get("source") or "cli-python") for event in events)),
        "lastSeen": last_seen,
    }


def _breakdown(events: list[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    grouped: dict[str, dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = grouped.get(name) or {
            "total": 0,
            "success": 0,
            "failed": 0,
            "touched": 0,
            "existed": 0,
            "restored": 0,
            "removed": 0,
            "bytesCaptured": 0,
            "bytesRestored": 0,
            "durationMs": 0,
        }
        bucket["total"] += 1
        if event.get("success") is True:
            bucket["success"] += 1
        else:
            bucket["failed"] += 1
        bucket["touched"] += int(_to_number(event.get("touched"), 0))
        bucket["existed"] += int(_to_number(event.get("existed"), 0))
        bucket["restored"] += int(_to_number(event.get("restored"), 0))
        bucket["removed"] += int(_to_number(event.get("removed"), 0))
        bucket["bytesCaptured"] += int(_to_number(event.get("bytesCaptured"), 0))
        bucket["bytesRestored"] += int(_to_number(event.get("bytesRestored"), 0))
        bucket["durationMs"] += int(_to_number(event.get("durationMs"), 0))
        grouped[name] = bucket

    out: dict[str, dict[str, Any]] = {}
    for name, bucket in grouped.items():
        total = int(bucket.get("total") or 0)
        out[name] = {
            "total": total,
            "success": int(bucket.get("success") or 0),
            "failed": int(bucket.get("failed") or 0),
            "successRate": round((float(bucket.get("success") or 0) / float(total)), 3) if total else 0.0,
            "avgTouched": round((float(bucket.get("touched") or 0) / float(total)), 2) if total else 0.0,
            "avgDurationMs": round((float(bucket.get("durationMs") or 0) / float(total)), 2) if total else 0.0,
            "totalTouched": int(bucket.get("touched") or 0),
            "totalExisted": int(bucket.get("existed") or 0),
            "totalRestored": int(bucket.get("restored") or 0),
            "totalRemoved": int(bucket.get("removed") or 0),
            "totalBytesCaptured": int(bucket.get("bytesCaptured") or 0),
            "totalBytesRestored": int(bucket.get("bytesRestored") or 0),
        }
    return out


def _top_from_breakdown(data: dict[str, dict[str, Any]], top: int = 5) -> list[dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def get_rollback_observability(
    top: int = 5,
    recent: int = 25,
    op: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
    success: str = "",
    unstage: str = "",
) -> dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(
            row,
            {
                "op": op,
                "command": command,
                "mode": mode,
                "source": source,
                "success": success,
                "unstage": unstage,
            },
        )
    ]
    by_op = _breakdown(events, "op")
    by_command = _breakdown(events, "command")
    by_mode = _breakdown(events, "mode")
    by_source = _breakdown(events, "source")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "op": op or "",
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
            "success": success or "",
            "unstage": unstage or "",
        },
        "summary": _summarize(events),
        "byOp": by_op,
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "topOperations": _top_from_breakdown(by_op, top=top),
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "recent": list_rollback_events(
            limit=recent,
            op=op,
            command=command,
            mode=mode,
            source=source,
            success=success,
            unstage=unstage,
        ),
    }


def extract_diff_paths(
    diff_body: str,
    *,
    command: str = "fix",
    mode: str = "fix",
    source: str = "cli-python",
    record: bool = True,
) -> list[Path]:
    started = time.perf_counter()
    paths: list[Path] = []
    seen = set()
    try:
        for line in str(diff_body).splitlines():
            if not line.startswith("+++ "):
                continue
            raw = line[4:].strip()
            if not raw or raw == "/dev/null":
                continue
            normalized = re.sub(r"^b/", "", raw)
            if normalized in seen:
                continue
            seen.add(normalized)
            paths.append(Path(normalized))
        if record:
            record_rollback_event(
                {
                    "op": "extract",
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "success": True,
                    "touched": len(paths),
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                }
            )
        return paths
    except Exception as exc:
        if record:
            record_rollback_event(
                {
                    "op": "extract",
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "success": False,
                    "touched": len(paths),
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                    "error": str(exc),
                }
            )
        raise


def _resolve_snapshot_path(base_dir: Path, rel: Path) -> Path:
    """Resolve a diff path and refuse anything outside the workspace.

    LLM-generated diffs are untrusted: `../../x`, absolute paths, and symlinks
    that point outside the project must never be snapshotted or restored.
    """
    base = base_dir.resolve()
    candidate = rel if rel.is_absolute() else (base / rel)
    if candidate.exists() and candidate.is_symlink():
        raise ValueError(f"Refusing to snapshot symlink: {rel}")

    probe = candidate
    while not probe.exists():
        if probe.parent == probe:
            break
        probe = probe.parent
    real_probe = probe.resolve()
    if not real_probe.is_relative_to(base):
        raise ValueError(f"Refusing to snapshot path outside workspace: {rel}")

    resolved = candidate.resolve()
    if not resolved.is_relative_to(base):
        raise ValueError(f"Refusing to snapshot path outside workspace: {rel}")
    return resolved


def capture_snapshot(
    paths: list[Path],
    base_dir: Path,
    *,
    command: str = "fix",
    mode: str = "fix",
    source: str = "cli-python",
    record: bool = True,
) -> dict[str, dict]:
    started = time.perf_counter()
    touched = 0
    existed = 0
    bytes_captured = 0
    snapshot: dict[str, dict] = {}
    try:
        for rel in paths:
            touched += 1
            abs_path = _resolve_snapshot_path(base_dir, rel)
            key = str(rel)
            if abs_path.exists():
                content = abs_path.read_bytes()
                existed += 1
                bytes_captured += len(content)
                snapshot[key] = {"path": abs_path, "existed": True, "content": content}
            else:
                snapshot[key] = {"path": abs_path, "existed": False, "content": None}
        if record:
            record_rollback_event(
                {
                    "op": "capture",
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "success": True,
                    "touched": touched,
                    "existed": existed,
                    "bytesCaptured": bytes_captured,
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                }
            )
        return snapshot
    except Exception as exc:
        if record:
            record_rollback_event(
                {
                    "op": "capture",
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "success": False,
                    "touched": touched,
                    "existed": existed,
                    "bytesCaptured": bytes_captured,
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                    "error": str(exc),
                }
            )
        raise


def restore_snapshot(
    snapshot: dict[str, dict],
    unstage: bool = False,
    *,
    command: str = "fix",
    mode: str = "fix",
    source: str = "cli-python",
    record: bool = True,
) -> None:
    started = time.perf_counter()
    touched = len(snapshot or {})
    restored_count = 0
    removed_count = 0
    bytes_restored = 0
    restored: list[str] = []
    success = True
    error = ""
    for entry in snapshot.values():
        path = Path(entry["path"])
        if entry.get("existed"):
            path.parent.mkdir(parents=True, exist_ok=True)
            content = entry.get("content") or b""
            path.write_bytes(content)
            restored_count += 1
            bytes_restored += len(content)
            restored.append(str(path))
            continue
        if path.exists():
            try:
                path.unlink()
                removed_count += 1
            except Exception:
                pass
        restored.append(str(path))
    if unstage and restored:
        result = subprocess.run(["git", "reset", "--", *restored], check=False, capture_output=True, text=True)
        if result.returncode != 0:
            success = False
            error = (result.stderr or "").strip() or f"git reset exited with status {result.returncode}"
    if record:
        record_rollback_event(
            {
                "op": "restore",
                "command": command,
                "mode": mode,
                "source": source,
                "success": success,
                "touched": touched,
                "restored": restored_count,
                "removed": removed_count,
                "bytesRestored": bytes_restored,
                "unstage": bool(unstage),
                "durationMs": int(round((time.perf_counter() - started) * 1000)),
                "error": error,
            }
        )
