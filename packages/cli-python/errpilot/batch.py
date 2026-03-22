from __future__ import annotations

import json
import math
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from . import config as _config

START_PATTERNS = [
    re.compile(r"Traceback \(most recent call last\)"),
    re.compile(r"^\w*Error:", re.M),
    re.compile(r"^\w*Warning:", re.M),
    re.compile(r"error\[E\d{4}\]", re.I),
    re.compile(r"Exception in thread", re.I),
    re.compile(r"^panic:", re.I),
    re.compile(r"runtime error:", re.I),
    re.compile(r"UnhandledPromiseRejection", re.I),
    re.compile(r"ERR_MODULE_NOT_FOUND", re.I),
    re.compile(r"Cannot find module", re.I),
    re.compile(r"error TS\d+", re.I),
    re.compile(r"TypeError:", re.I),
    re.compile(r"ReferenceError:", re.I),
    re.compile(r"SyntaxError:", re.I),
]
TRACEBACK_START_PATTERN = re.compile(r"Traceback \(most recent call last\)")
TRACEBACK_END_PATTERN = re.compile(r"^(INFO|DEBUG|WARN|WARNING|ERROR|TRACE)\b", re.I)
MAX_HISTORY_ENTRIES = 1000


def _history_file() -> Path:
    return Path(_config.CONFIG_DIR) / "batch-history.json"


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
        "source": str(payload.get("source") or "cli-python"),
        "totalInputs": max(0, int(_to_number(payload.get("totalInputs"), 0))),
        "totalLines": max(0, int(_to_number(payload.get("totalLines"), 0))),
        "totalBlocks": max(0, int(_to_number(payload.get("totalBlocks"), 0))),
        "startMatches": max(0, int(_to_number(payload.get("startMatches"), 0))),
        "tracebackStarts": max(0, int(_to_number(payload.get("tracebackStarts"), 0))),
        "truncatedBlocks": max(0, int(_to_number(payload.get("truncatedBlocks"), 0))),
        "fallbackInputs": max(0, int(_to_number(payload.get("fallbackInputs"), 0))),
        "avgLinesPerBlock": round(_to_number(payload.get("avgLinesPerBlock"), 0.0), 2),
        "maxBlocks": max(0, int(_to_number(payload.get("maxBlocks"), 0))),
        "maxLinesPerBlock": max(0, int(_to_number(payload.get("maxLinesPerBlock"), 0))),
        "topErrorType": str(payload.get("topErrorType") or ""),
    }


def record_batch_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def clear_batch_history() -> None:
    _save_history(_empty_history())


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("command", "mode", "source"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(event.get(key) or "") != expected:
            return False
    return True


def list_batch_events(
    limit: int = 50,
    command: str = "",
    mode: str = "",
    source: str = "",
) -> List[Dict[str, Any]]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"command": command, "mode": mode, "source": source})
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def _summarize_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total_runs = len(events)
    total_inputs = sum(int(_to_number(item.get("totalInputs"), 0)) for item in events)
    total_lines = sum(int(_to_number(item.get("totalLines"), 0)) for item in events)
    total_blocks = sum(int(_to_number(item.get("totalBlocks"), 0)) for item in events)
    start_matches = sum(int(_to_number(item.get("startMatches"), 0)) for item in events)
    traceback_starts = sum(int(_to_number(item.get("tracebackStarts"), 0)) for item in events)
    truncated_blocks = sum(int(_to_number(item.get("truncatedBlocks"), 0)) for item in events)
    fallback_inputs = sum(int(_to_number(item.get("fallbackInputs"), 0)) for item in events)
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "totalRuns": total_runs,
        "totalInputs": total_inputs,
        "totalLines": total_lines,
        "totalBlocks": total_blocks,
        "startMatches": start_matches,
        "tracebackStarts": traceback_starts,
        "truncatedBlocks": truncated_blocks,
        "fallbackInputs": fallback_inputs,
        "avgInputsPerRun": round((float(total_inputs) / float(total_runs)), 2) if total_runs else 0.0,
        "avgBlocksPerRun": round((float(total_blocks) / float(total_runs)), 2) if total_runs else 0.0,
        "avgLinesPerBlock": round((float(total_lines) / float(total_blocks)), 2) if total_blocks else 0.0,
        "truncationRate": round((float(truncated_blocks) / float(total_blocks)), 3) if total_blocks else 0.0,
        "commands": len(set(str(item.get("command") or "batch") for item in events)),
        "modes": len(set(str(item.get("mode") or "analyze") for item in events)),
        "sources": len(set(str(item.get("source") or "cli-python") for item in events)),
        "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
    }


def _build_breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = grouped.get(name) or {
            "totalRuns": 0,
            "totalInputs": 0,
            "totalBlocks": 0,
            "totalLines": 0,
            "truncatedBlocks": 0,
        }
        bucket["totalRuns"] += 1
        bucket["totalInputs"] += int(_to_number(event.get("totalInputs"), 0))
        bucket["totalBlocks"] += int(_to_number(event.get("totalBlocks"), 0))
        bucket["totalLines"] += int(_to_number(event.get("totalLines"), 0))
        bucket["truncatedBlocks"] += int(_to_number(event.get("truncatedBlocks"), 0))
        grouped[name] = bucket
    out: Dict[str, Dict[str, Any]] = {}
    for name, bucket in grouped.items():
        total_runs = int(bucket.get("totalRuns") or 0)
        total_blocks = int(bucket.get("totalBlocks") or 0)
        out[name] = {
            "totalRuns": total_runs,
            "totalInputs": int(bucket.get("totalInputs") or 0),
            "totalBlocks": total_blocks,
            "avgBlocksPerRun": round((float(total_blocks) / float(total_runs)), 2) if total_runs else 0.0,
            "avgLinesPerBlock": round((float(bucket.get("totalLines") or 0) / float(total_blocks)), 2) if total_blocks else 0.0,
            "truncationRate": round((float(bucket.get("truncatedBlocks") or 0) / float(total_blocks)), 3) if total_blocks else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("totalRuns") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def get_batch_observability(
    top: int = 5,
    recent: int = 25,
    command: str = "",
    mode: str = "",
    source: str = "",
) -> Dict[str, Any]:
    events = [
        row
        for row in (_load_history().get("events") or [])
        if _matches(row, {"command": command, "mode": mode, "source": source})
    ]
    by_command = _build_breakdown(events, "command")
    by_mode = _build_breakdown(events, "mode")
    by_source = _build_breakdown(events, "source")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
        },
        "summary": _summarize_events(events),
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "recent": list_batch_events(
            limit=max(1, int(recent or 25)),
            command=command,
            mode=mode,
            source=source,
        ),
    }


def _infer_error_type(block: str) -> str:
    first = str(block or "").split("\n")[0].strip()
    if not first:
        return ""
    match = re.search(r"\b([A-Za-z_]\w*(?:Error|Exception|Warning))\b", first)
    if match:
        return str(match.group(1))
    if re.search(r"^panic:", first, re.I):
        return "panic"
    if re.search(r"error\s*TS\d+", first, re.I):
        return "TypeScriptError"
    if re.search(r"error\[E\d{4}\]", first, re.I):
        return "RustError"
    if re.search(r"runtime error:", first, re.I):
        return "RuntimeError"
    if re.search(r"Cannot find module|ERR_MODULE_NOT_FOUND", first, re.I):
        return "ModuleResolutionError"
    return first[:80]


def extract_error_blocks_detailed(
    text: str,
    max_blocks: int = 20,
    max_lines_per_block: int = 120,
) -> Dict[str, Any]:
    safe_max_blocks = max(1, int(max_blocks or 20))
    safe_max_lines_per_block = max(1, int(max_lines_per_block or 120))
    lines = str(text or "").split("\n")
    starts: List[int] = []
    in_traceback = False
    start_matches = 0
    traceback_starts = 0
    for i, line in enumerate(lines):
        if TRACEBACK_START_PATTERN.search(line):
            in_traceback = True
            starts.append(i)
            start_matches += 1
            traceback_starts += 1
            continue
        if in_traceback:
            traceback_ended = line.strip() == "" or bool(TRACEBACK_END_PATTERN.search(line))
            if not traceback_ended:
                continue
            in_traceback = False
        if any(p.search(line) for p in START_PATTERNS):
            starts.append(i)
            start_matches += 1

    if not starts:
        trimmed = str(text or "").strip()
        block = [trimmed] if trimmed else []
        line_count = len(trimmed.split("\n")) if trimmed else 0
        return {
            "blocks": block,
            "stats": {
                "totalLines": len(lines),
                "startMatches": start_matches,
                "tracebackStarts": traceback_starts,
                "truncatedBlocks": 0,
                "fallbackUsed": bool(block),
                "maxBlocks": safe_max_blocks,
                "maxLinesPerBlock": safe_max_lines_per_block,
                "avgBlockLines": float(line_count) if block else 0.0,
                "maxBlockLines": line_count,
            },
        }

    blocks: List[str] = []
    truncated_blocks = 0
    line_sum = 0
    max_block_lines = 0
    for i, start in enumerate(starts):
        if len(blocks) >= safe_max_blocks:
            break
        end = starts[i + 1] if i + 1 < len(starts) else len(lines)
        raw_len = max(0, end - start)
        bounded_end = min(end, start + safe_max_lines_per_block)
        if raw_len > safe_max_lines_per_block:
            truncated_blocks += 1
        slice_lines = lines[start:bounded_end]
        block = "\n".join(slice_lines).strip()
        if not block:
            continue
        block_lines = len(block.split("\n"))
        line_sum += block_lines
        max_block_lines = max(max_block_lines, block_lines)
        blocks.append(block)
    return {
        "blocks": blocks,
        "stats": {
            "totalLines": len(lines),
            "startMatches": start_matches,
            "tracebackStarts": traceback_starts,
            "truncatedBlocks": truncated_blocks,
            "fallbackUsed": False,
            "maxBlocks": safe_max_blocks,
            "maxLinesPerBlock": safe_max_lines_per_block,
            "avgBlockLines": round((float(line_sum) / float(len(blocks))), 2) if blocks else 0.0,
            "maxBlockLines": max_block_lines,
        },
    }


def extract_error_blocks(text: str, max_blocks: int = 20, max_lines_per_block: int = 120) -> List[str]:
    return list(extract_error_blocks_detailed(text, max_blocks=max_blocks, max_lines_per_block=max_lines_per_block).get("blocks") or [])


def extract_batch_from_inputs(
    inputs: List[Dict[str, Any] | str] | None = None,
    *,
    max_blocks: int = 20,
    max_lines_per_block: int = 120,
    record: bool = True,
    command: str = "batch",
    mode: str = "analyze",
    source: str = "cli-python",
) -> Dict[str, Any]:
    rows = list(inputs or [])
    safe_max_blocks = max(1, int(max_blocks or 20))
    safe_max_lines_per_block = max(1, int(max_lines_per_block or 120))
    blocks: List[str] = []
    details: List[Dict[str, Any]] = []
    total_lines = 0
    start_matches = 0
    traceback_starts = 0
    truncated_blocks = 0
    fallback_inputs = 0
    by_error_type: Dict[str, int] = {}

    for idx, item in enumerate(rows):
        if len(blocks) >= safe_max_blocks:
            break
        if isinstance(item, str):
            text = item
            item_source = f"input-{idx + 1}"
        else:
            text = str((item or {}).get("text") or "")
            item_source = str((item or {}).get("source") or f"input-{idx + 1}")
        parsed = extract_error_blocks_detailed(
            text,
            max_blocks=max(1, safe_max_blocks - len(blocks)),
            max_lines_per_block=safe_max_lines_per_block,
        )
        parsed_blocks = list(parsed.get("blocks") or [])
        stats = dict(parsed.get("stats") or {})
        blocks.extend(parsed_blocks)
        total_lines += int(_to_number(stats.get("totalLines"), 0))
        start_matches += int(_to_number(stats.get("startMatches"), 0))
        traceback_starts += int(_to_number(stats.get("tracebackStarts"), 0))
        truncated_blocks += int(_to_number(stats.get("truncatedBlocks"), 0))
        if bool(stats.get("fallbackUsed")):
            fallback_inputs += 1
        for block in parsed_blocks:
            _bump(by_error_type, _infer_error_type(block))
        details.append({
            "source": item_source,
            "blockCount": len(parsed_blocks),
            "lineCount": int(_to_number(stats.get("totalLines"), 0)),
            "startMatches": int(_to_number(stats.get("startMatches"), 0)),
            "tracebackStarts": int(_to_number(stats.get("tracebackStarts"), 0)),
            "truncatedBlocks": int(_to_number(stats.get("truncatedBlocks"), 0)),
            "fallbackUsed": bool(stats.get("fallbackUsed")),
        })

    summary = {
        "totalInputs": len(details),
        "totalBlocks": len(blocks),
        "totalLines": total_lines,
        "startMatches": start_matches,
        "tracebackStarts": traceback_starts,
        "truncatedBlocks": truncated_blocks,
        "fallbackInputs": fallback_inputs,
        "avgLinesPerBlock": round((float(total_lines) / float(len(blocks))), 2) if blocks else 0.0,
        "maxBlocks": safe_max_blocks,
        "maxLinesPerBlock": safe_max_lines_per_block,
        "topErrorTypes": _top(by_error_type),
    }

    if record:
        record_batch_event({
            "command": command,
            "mode": mode,
            "source": source,
            "totalInputs": summary.get("totalInputs", 0),
            "totalLines": summary.get("totalLines", 0),
            "totalBlocks": summary.get("totalBlocks", 0),
            "startMatches": summary.get("startMatches", 0),
            "tracebackStarts": summary.get("tracebackStarts", 0),
            "truncatedBlocks": summary.get("truncatedBlocks", 0),
            "fallbackInputs": summary.get("fallbackInputs", 0),
            "avgLinesPerBlock": summary.get("avgLinesPerBlock", 0.0),
            "maxBlocks": summary.get("maxBlocks", safe_max_blocks),
            "maxLinesPerBlock": summary.get("maxLinesPerBlock", safe_max_lines_per_block),
            "topErrorType": str((summary.get("topErrorTypes") or [{}])[0].get("key") or ""),
        })

    return {
        "blocks": blocks,
        "details": details,
        "summary": summary,
    }
    lines = text.split("\n")
    starts: List[int] = []
    for i, line in enumerate(lines):
        if any(p.search(line) for p in START_PATTERNS):
            starts.append(i)

    if not starts:
        trimmed = text.strip()
        return [trimmed] if trimmed else []

    blocks: List[str] = []
    for i, start in enumerate(starts):
        if len(blocks) >= max_blocks:
            break
        end = starts[i + 1] if i + 1 < len(starts) else len(lines)
        slice_lines = lines[start:min(end, start + max_lines_per_block)]
        block = "\n".join(slice_lines).strip()
        if block:
            blocks.append(block)
    return blocks
