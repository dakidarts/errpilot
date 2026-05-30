from __future__ import annotations

import json
import math
import os
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from . import config as _config
from .fix import format_numbered_lines, read_snippet_from_stream

SKIP_DIRS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    "out",
    "coverage",
    ".next",
    ".venv",
    ".tox",
    "__pycache__",
}

CODE_EXTS = {
    ".js",
    ".jsx",
    ".ts",
    ".tsx",
    ".py",
    ".rb",
    ".php",
    ".go",
    ".rs",
    ".java",
    ".kt",
    ".swift",
    ".dart",
    ".c",
    ".h",
    ".cpp",
    ".hpp",
    ".cs",
    ".json",
    ".yml",
    ".yaml",
}

KEY_FILES = {
    "package.json",
    "tsconfig.json",
    "Cargo.toml",
    "go.mod",
    "go.sum",
    "pyproject.toml",
    "requirements.txt",
    "Pipfile",
    "Gemfile",
    "composer.json",
    "Makefile",
    "CMakeLists.txt",
    "build.gradle",
    "settings.gradle",
    "gradle.properties",
    "pom.xml",
    "Podfile",
    "pubspec.yaml",
}

MAX_HISTORY_ENTRIES = 1000
DEFAULT_MAX_FILES = 4
DEFAULT_CONTEXT_LINES = 80
DEFAULT_MAX_BYTES = 200000


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_CONTEXT_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "context-history.json"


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


def _normalize_mode(value: Any) -> str:
    mode = str(value or "analyze").strip().lower()
    if mode in {"analyze", "fix", "maintenance"}:
        return mode
    return "analyze"


def _normalize_strategy(value: Any) -> str:
    strategy = str(value or "none").strip().lower()
    if strategy in {"none", "files", "directories", "mixed"}:
        return strategy
    return "none"


def _normalize_success(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    key = str(value or "").strip().lower()
    if key in {"1", "true", "yes", "on"}:
        return True
    if key in {"0", "false", "no", "off"}:
        return False
    return True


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


def _normalize_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "command": str(payload.get("command") or "analyze"),
        "mode": _normalize_mode(payload.get("mode")),
        "source": str(payload.get("source") or "cli-python"),
        "strategy": _normalize_strategy(payload.get("strategy")),
        "pathCount": max(0, int(_to_number(payload.get("pathCount"), 0))),
        "roots": max(0, int(_to_number(payload.get("roots"), 0))),
        "filesIncluded": max(0, int(_to_number(payload.get("filesIncluded"), 0))),
        "missing": max(0, int(_to_number(payload.get("missing"), 0))),
        "totalBytes": max(0, int(_to_number(payload.get("totalBytes"), 0))),
        "avgBytesPerFile": round(_to_number(payload.get("avgBytesPerFile"), 0), 2),
        "fullFiles": max(0, int(_to_number(payload.get("fullFiles"), 0))),
        "snippetFiles": max(0, int(_to_number(payload.get("snippetFiles"), 0))),
        "truncatedFiles": max(0, int(_to_number(payload.get("truncatedFiles"), 0))),
        "contextChars": max(0, int(_to_number(payload.get("contextChars"), 0))),
        "detectionChars": max(0, int(_to_number(payload.get("detectionChars"), 0))),
        "maxFiles": max(0, int(_to_number(payload.get("maxFiles"), 0))),
        "contextLines": max(0, int(_to_number(payload.get("contextLines"), 0))),
        "maxBytes": max(0, int(_to_number(payload.get("maxBytes"), 0))),
        "success": _normalize_success(payload.get("success")),
        "durationMs": max(0, int(_to_number(payload.get("durationMs"), 0))),
        "error": str(payload.get("error") or ""),
    }


def record_context_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def clear_context_history() -> None:
    _save_history(_empty_history())


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("command", "mode", "source", "strategy"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(event.get(key) or "") != expected:
            return False
    success_filter = str(filters.get("success") or "").strip().lower()
    if success_filter == "true" and bool(event.get("success")) is not True:
        return False
    if success_filter == "false" and bool(event.get("success")) is not False:
        return False
    return True


def list_context_events(
    limit: int = 50,
    command: str = "",
    mode: str = "",
    source: str = "",
    strategy: str = "",
    success: str = "",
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
                "strategy": strategy,
                "success": success,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def _summarize_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    success = len([event for event in events if event.get("success") is True])
    failed = total - success
    total_files_included = sum(int(_to_number(event.get("filesIncluded"), 0)) for event in events)
    total_missing = sum(int(_to_number(event.get("missing"), 0)) for event in events)
    total_bytes = sum(int(_to_number(event.get("totalBytes"), 0)) for event in events)
    total_duration = sum(int(_to_number(event.get("durationMs"), 0)) for event in events)
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "total": total,
        "success": success,
        "failed": failed,
        "successRate": round((float(success) / float(total)), 3) if total else 0.0,
        "totalFilesIncluded": total_files_included,
        "totalMissing": total_missing,
        "totalBytes": total_bytes,
        "avgFilesPerRun": round((float(total_files_included) / float(total)), 2) if total else 0.0,
        "avgMissingPerRun": round((float(total_missing) / float(total)), 2) if total else 0.0,
        "avgBytesPerRun": round((float(total_bytes) / float(total)), 2) if total else 0.0,
        "avgDurationMs": round((float(total_duration) / float(total)), 2) if total else 0.0,
        "commands": len(set(str(event.get("command") or "analyze") for event in events)),
        "modes": len(set(str(event.get("mode") or "analyze") for event in events)),
        "sources": len(set(str(event.get("source") or "cli-python") for event in events)),
        "strategies": len(set(str(event.get("strategy") or "none") for event in events)),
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
            "filesIncluded": 0,
            "missing": 0,
            "totalBytes": 0,
            "durationMs": 0,
        }
        bucket["total"] += 1
        if event.get("success") is True:
            bucket["success"] += 1
        else:
            bucket["failed"] += 1
        bucket["filesIncluded"] += int(_to_number(event.get("filesIncluded"), 0))
        bucket["missing"] += int(_to_number(event.get("missing"), 0))
        bucket["totalBytes"] += int(_to_number(event.get("totalBytes"), 0))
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
            "avgFilesIncluded": round((float(bucket.get("filesIncluded") or 0) / float(total)), 2) if total else 0.0,
            "avgMissing": round((float(bucket.get("missing") or 0) / float(total)), 2) if total else 0.0,
            "avgBytesPerRun": round((float(bucket.get("totalBytes") or 0) / float(total)), 2) if total else 0.0,
            "avgDurationMs": round((float(bucket.get("durationMs") or 0) / float(total)), 2) if total else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def get_context_observability(
    top: int = 5,
    recent: int = 25,
    command: str = "",
    mode: str = "",
    source: str = "",
    strategy: str = "",
    success: str = "",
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
                "strategy": strategy,
                "success": success,
            },
        )
    ]
    by_command = _build_breakdown(events, "command")
    by_mode = _build_breakdown(events, "mode")
    by_source = _build_breakdown(events, "source")
    by_strategy = _build_breakdown(events, "strategy")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
            "strategy": strategy or "",
            "success": success or "",
        },
        "summary": _summarize_events(events),
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "byStrategy": by_strategy,
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topModes": _top_from_breakdown(by_mode, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "topStrategies": _top_from_breakdown(by_strategy, top=top),
        "recent": list_context_events(
            limit=max(1, int(recent or 25)),
            command=command,
            mode=mode,
            source=source,
            strategy=strategy,
            success=success,
        ),
    }


def collect_files(root: Path, max_files: int) -> List[Path]:
    files: List[Path] = []
    queue: deque[Path] = deque([root])
    while queue and len(files) < max_files:
        current = queue.popleft()
        try:
            entries = list(current.iterdir())
        except Exception:
            continue
        for entry in entries:
            if len(files) >= max_files:
                break
            if entry.is_dir():
                if entry.name in SKIP_DIRS:
                    continue
                queue.append(entry)
            elif entry.is_file() and entry.suffix.lower() in CODE_EXTS:
                files.append(entry)
    return files


def discover_project_files(base_dir: Path, max_files: int) -> List[Path]:
    selected: List[Path] = []
    for name in KEY_FILES:
        candidate = base_dir / name
        if candidate.exists() and candidate.is_file():
            selected.append(candidate)
            if len(selected) >= max_files:
                return selected

    for root, dirs, files in os.walk(base_dir):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for file in files:
            if len(selected) >= max_files:
                return selected
            path = Path(root) / file
            if path.suffix.lower() in CODE_EXTS:
                selected.append(path)
    return selected


def _normalize_path(input_path: str) -> str:
    cleaned = str(input_path or "").replace("\\", "/").strip()
    if cleaned.startswith("~/") or cleaned == "~":
        home = Path.home()
        return str(home / cleaned[2:])
    return cleaned


def _infer_strategy(unique_paths: List[str], roots: List[Path]) -> str:
    if not unique_paths:
        return "none"
    if not roots:
        return "files"
    if len(roots) == len(unique_paths):
        return "directories"
    return "mixed"


def _build_file_context(
    file_path: Path,
    context_lines: int,
    max_bytes: int,
    *,
    force_full: bool = False,
    force_snippet: bool = False,
) -> Dict[str, Any]:
    size = 0
    try:
        size = int(file_path.stat().st_size)
    except Exception:
        size = 0

    include_full = force_full or (not force_snippet and size <= max_bytes)
    if include_full:
        content = file_path.read_text(encoding="utf-8", errors="ignore").split("\n")
        return {
            "mode": "full",
            "lines": content,
            "start_line": 1,
            "end_line": len(content),
            "total_lines": len(content),
            "truncated": False,
            "size_bytes": size,
        }

    snippet = read_snippet_from_stream(file_path, None, max(5, context_lines), max_bytes)
    return {
        "mode": "snippet",
        "lines": list(snippet.get("lines") or []),
        "start_line": int(snippet.get("start_line") or 1),
        "end_line": int(snippet.get("end_line") or 1),
        "total_lines": int(snippet.get("total_lines") or 0),
        "truncated": bool(snippet.get("truncated")),
        "size_bytes": size,
    }


def build_context(
    paths: List[str],
    base_dir: Path,
    max_files: int,
    context_lines: int,
    max_bytes: int,
    *,
    command: str = "analyze",
    mode: str = "analyze",
    source: str = "cli-python",
    record: bool = True,
) -> Dict[str, Any]:
    started_at_ms = int(time.time() * 1000.0)
    safe_max_files = max(1, int(max_files or DEFAULT_MAX_FILES))
    safe_context_lines = max(5, int(context_lines or DEFAULT_CONTEXT_LINES))
    safe_max_bytes = max(1, int(max_bytes or DEFAULT_MAX_BYTES))

    unique_paths: List[str] = []
    seen = set()
    for raw in paths:
        normalized = _normalize_path(raw)
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        unique_paths.append(normalized)

    entries: List[Dict[str, Any]] = []
    roots: List[Path] = []

    try:
        for raw in unique_paths:
            resolved = Path(raw)
            if not resolved.is_absolute():
                resolved = base_dir / resolved
            resolved = resolved.expanduser().resolve()

            if not resolved.exists():
                entries.append({"file": raw, "missing": True})
                continue

            if resolved.is_dir():
                roots.append(resolved)
                for file in collect_files(resolved, max(1, safe_max_files - len(entries))):
                    try:
                        ctx = _build_file_context(file, safe_context_lines, safe_max_bytes)
                    except Exception:
                        continue
                    entries.append({"file": str(file), "context": ctx, "size_bytes": int(ctx.get("size_bytes") or 0), "missing": False})
                    if len(entries) >= safe_max_files:
                        break
            else:
                ctx = _build_file_context(resolved, safe_context_lines, safe_max_bytes)
                entries.append({"file": str(resolved), "context": ctx, "size_bytes": int(ctx.get("size_bytes") or 0), "missing": False})

            if len(entries) >= safe_max_files:
                break

        context_lines_out = [f"Context roots: {', '.join(str(r) for r in roots) if roots else '(none)'}"]
        context_lines_out.append(f"Files included: {len(entries)}")
        if not entries:
            context_lines_out.append("No readable files found for context.")

        for entry in entries:
            if entry.get("missing"):
                context_lines_out.append(f"\nFILE: {entry['file']}")
                context_lines_out.append("STATUS: missing (file not found)")
                continue
            ctx = entry.get("context") or {}
            if str(ctx.get("mode") or "") == "full":
                range_line = f"lines 1-{ctx.get('total_lines', 0)}"
            else:
                range_line = f"lines {ctx.get('start_line', 1)}-{ctx.get('end_line', 1)} of {ctx.get('total_lines', 0)}"
            context_lines_out.append(f"\nFILE: {entry['file']}")
            context_lines_out.append(f"RANGE: {range_line}")
            context_lines_out.append("CONTENT:")
            context_lines_out.append(
                format_numbered_lines(
                    list(ctx.get("lines") or []),
                    int(ctx.get("start_line") or 1),
                )
            )

        detection_text = "\n".join(
            [
                "\n".join(list((entry.get("context") or {}).get("lines") or []))
                for entry in entries
                if not entry.get("missing")
            ]
        )

        output = {
            "context_text": "\n".join(context_lines_out),
            "files": entries,
            "total_bytes": sum(int(entry.get("size_bytes") or 0) for entry in entries if not entry.get("missing")),
            "detection_text": detection_text,
        }

        if record:
            non_missing = [entry for entry in entries if not entry.get("missing")]
            total_bytes = sum(int(entry.get("size_bytes") or 0) for entry in non_missing)
            full_files = len([entry for entry in non_missing if str((entry.get("context") or {}).get("mode") or "") == "full"])
            snippet_files = len([entry for entry in non_missing if str((entry.get("context") or {}).get("mode") or "") == "snippet"])
            truncated_files = len([entry for entry in non_missing if bool((entry.get("context") or {}).get("truncated"))])
            record_context_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "strategy": _infer_strategy(unique_paths, roots),
                    "pathCount": len(unique_paths),
                    "roots": len(roots),
                    "filesIncluded": len(non_missing),
                    "missing": len(entries) - len(non_missing),
                    "totalBytes": total_bytes,
                    "avgBytesPerFile": (float(total_bytes) / float(len(non_missing))) if non_missing else 0.0,
                    "fullFiles": full_files,
                    "snippetFiles": snippet_files,
                    "truncatedFiles": truncated_files,
                    "contextChars": len(output["context_text"]),
                    "detectionChars": len(output["detection_text"]),
                    "maxFiles": safe_max_files,
                    "contextLines": safe_context_lines,
                    "maxBytes": safe_max_bytes,
                    "success": True,
                    "durationMs": int(time.time() * 1000.0) - started_at_ms,
                }
            )
        return output
    except Exception as err:
        if record:
            record_context_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "strategy": _infer_strategy(unique_paths, roots),
                    "pathCount": len(unique_paths),
                    "roots": len(roots),
                    "maxFiles": safe_max_files,
                    "contextLines": safe_context_lines,
                    "maxBytes": safe_max_bytes,
                    "success": False,
                    "durationMs": int(time.time() * 1000.0) - started_at_ms,
                    "error": str(err),
                }
            )
        raise
