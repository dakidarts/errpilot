from __future__ import annotations

import json
import math
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import config as _config


@dataclass
class PluginRule:
    pattern: str
    message: Optional[str] = None
    template: Optional[str] = None
    flags: str = ""

    def compile(self) -> re.Pattern:
        flag_value = 0
        if "i" in self.flags:
            flag_value |= re.I
        if "m" in self.flags:
            flag_value |= re.M
        if "s" in self.flags:
            flag_value |= re.S
        return re.compile(self.pattern, flag_value)


@dataclass
class Plugin:
    id: str
    label: str
    language: List[str]
    description: str = ""
    rules: List[PluginRule] = field(default_factory=list)
    links: List[str] = field(default_factory=list)


MAX_HISTORY_ENTRIES = 1000
_PLUGIN_CACHE: Dict[str, Plugin] | None = None


def _resolve_language(value: str) -> str:
    text = str(value or "").strip().lower()
    if text == "typescript":
        return "javascript"
    return text or "unknown"


def _plugins_dir() -> Path:
    env_raw = os.getenv("ERRPILOT_PLUGINS_DIR") or ""
    if env_raw:
        return Path(env_raw)
    bundled = Path(__file__).resolve().parent / "data" / "plugins"
    if bundled.is_dir():
        return bundled
    return Path(__file__).resolve().parents[3] / "plugins"


def _load_plugin(path: Path) -> Optional[Plugin]:
    try:
        data = json.loads(path.read_text())
    except Exception:
        return None
    if not isinstance(data, dict):
        return None
    pid = data.get("id")
    label = data.get("label") or pid
    language = data.get("language") or pid
    if not pid or not label:
        return None
    if isinstance(language, str):
        language_list = [language]
    else:
        language_list = [str(item) for item in (language or [])]
    rules = []
    for raw in data.get("rules", []) or []:
        if not isinstance(raw, dict):
            continue
        pattern = raw.get("pattern")
        if not pattern:
            continue
        rules.append(
            PluginRule(
                pattern=pattern,
                message=raw.get("message"),
                template=raw.get("template"),
                flags=raw.get("flags") or "",
            )
        )
    links = [str(x) for x in (data.get("links") or [])]
    return Plugin(
        id=str(pid),
        label=str(label),
        language=language_list,
        description=str(data.get("description") or ""),
        rules=rules,
        links=links,
    )


def load_plugins(force: bool = False) -> Dict[str, Plugin]:
    global _PLUGIN_CACHE
    if _PLUGIN_CACHE is not None and not force:
        return _PLUGIN_CACHE
    plugins: Dict[str, Plugin] = {}
    root = _plugins_dir()
    if root.exists():
        for path in sorted(root.glob("*.json")):
            plugin = _load_plugin(path)
            if plugin:
                plugins[plugin.id] = plugin
    _PLUGIN_CACHE = plugins
    return plugins


def list_plugins() -> List[Plugin]:
    return list(load_plugins().values())


def _apply_template(template: str, match: re.Match) -> str:
    out = template
    out = out.replace("{0}", match.group(0))
    for idx, val in enumerate(match.groups(), start=1):
        out = out.replace(f"{{{idx}}}", val or "")
    return out


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_PLUGINS_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return Path(_config.CONFIG_DIR) / "plugins-history.json"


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
        "mode": str(payload.get("mode") or "analyze"),
        "source": str(payload.get("source") or "cli-python"),
        "language": str(payload.get("language") or "unknown"),
        "resolvedLanguage": str(payload.get("resolvedLanguage") or "unknown"),
        "pluginId": str(payload.get("pluginId") or ""),
        "pluginName": str(payload.get("pluginName") or ""),
        "matched": _normalize_bool(payload.get("matched"), False),
        "returned": _normalize_bool(payload.get("returned"), False),
        "success": _normalize_bool(payload.get("success"), True),
        "inputChars": max(0, int(_to_number(payload.get("inputChars"), 0))),
        "outputChars": max(0, int(_to_number(payload.get("outputChars"), 0))),
        "durationMs": max(0, int(_to_number(payload.get("durationMs"), 0))),
        "error": str(payload.get("error") or ""),
    }


def record_plugin_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    history = _load_history()
    events = list(history.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return normalized


def clear_plugin_history() -> None:
    _save_history(_empty_history())


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("command", "mode", "source", "pluginId"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(event.get(key) or "") != expected:
            return False
    language_expected = str(filters.get("language") or "").strip().lower()
    if language_expected:
        resolved_language = str(event.get("resolvedLanguage") or event.get("language") or "").strip().lower()
        if resolved_language != language_expected:
            return False
    for key in ("matched", "returned", "success"):
        expected = str(filters.get(key) or "").strip().lower()
        if expected == "true" and bool(event.get(key)) is not True:
            return False
        if expected == "false" and bool(event.get(key)) is not False:
            return False
    return True


def list_plugin_events(
    limit: int = 50,
    command: str = "",
    mode: str = "",
    source: str = "",
    language: str = "",
    plugin_id: str = "",
    matched: str = "",
    returned: str = "",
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
                "language": language,
                "pluginId": plugin_id,
                "matched": matched,
                "returned": returned,
                "success": success,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def _summarize(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    matched = len([event for event in events if event.get("matched") is True])
    unmatched = total - matched
    returned = len([event for event in events if event.get("returned") is True])
    empty = total - returned
    success = len([event for event in events if event.get("success") is True])
    failed = total - success
    avg_duration = (
        round(sum(_to_number(event.get("durationMs"), 0.0) for event in events) / total, 2)
        if total
        else 0.0
    )
    avg_input = (
        round(sum(_to_number(event.get("inputChars"), 0.0) for event in events) / total, 2)
        if total
        else 0.0
    )
    avg_output = (
        round(sum(_to_number(event.get("outputChars"), 0.0) for event in events) / total, 2)
        if total
        else 0.0
    )
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return {
        "total": total,
        "matched": matched,
        "unmatched": unmatched,
        "matchRate": round((float(matched) / float(total)), 3) if total else 0.0,
        "returned": returned,
        "empty": empty,
        "returnRate": round((float(returned) / float(total)), 3) if total else 0.0,
        "success": success,
        "failed": failed,
        "successRate": round((float(success) / float(total)), 3) if total else 0.0,
        "avgDurationMs": avg_duration,
        "avgInputChars": avg_input,
        "avgOutputChars": avg_output,
        "commands": len(set(str(event.get("command") or "analyze") for event in events)),
        "modes": len(set(str(event.get("mode") or "analyze") for event in events)),
        "sources": len(set(str(event.get("source") or "cli-python") for event in events)),
        "languages": len(set(str(event.get("resolvedLanguage") or "unknown") for event in events)),
        "plugins": len(set(str(event.get("pluginId") or "") for event in events if str(event.get("pluginId") or "").strip())),
        "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
    }


def _breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    grouped: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = grouped.get(name) or {
            "total": 0,
            "matched": 0,
            "returned": 0,
            "success": 0,
            "failed": 0,
            "inputChars": 0,
            "outputChars": 0,
            "durationMs": 0,
        }
        bucket["total"] += 1
        if event.get("matched") is True:
            bucket["matched"] += 1
        if event.get("returned") is True:
            bucket["returned"] += 1
        if event.get("success") is True:
            bucket["success"] += 1
        else:
            bucket["failed"] += 1
        bucket["inputChars"] += int(_to_number(event.get("inputChars"), 0))
        bucket["outputChars"] += int(_to_number(event.get("outputChars"), 0))
        bucket["durationMs"] += int(_to_number(event.get("durationMs"), 0))
        grouped[name] = bucket

    out: Dict[str, Dict[str, Any]] = {}
    for name, bucket in grouped.items():
        total = int(bucket.get("total") or 0)
        out[name] = {
            "total": total,
            "matched": int(bucket.get("matched") or 0),
            "returned": int(bucket.get("returned") or 0),
            "success": int(bucket.get("success") or 0),
            "failed": int(bucket.get("failed") or 0),
            "matchRate": round((float(bucket.get("matched") or 0) / float(total)), 3) if total else 0.0,
            "returnRate": round((float(bucket.get("returned") or 0) / float(total)), 3) if total else 0.0,
            "successRate": round((float(bucket.get("success") or 0) / float(total)), 3) if total else 0.0,
            "avgInputChars": round((float(bucket.get("inputChars") or 0) / float(total)), 2) if total else 0.0,
            "avgOutputChars": round((float(bucket.get("outputChars") or 0) / float(total)), 2) if total else 0.0,
            "avgDurationMs": round((float(bucket.get("durationMs") or 0) / float(total)), 2) if total else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def get_plugin_observability(
    top: int = 5,
    recent: int = 25,
    command: str = "",
    mode: str = "",
    source: str = "",
    language: str = "",
    plugin_id: str = "",
    matched: str = "",
    returned: str = "",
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
                "language": language,
                "pluginId": plugin_id,
                "matched": matched,
                "returned": returned,
                "success": success,
            },
        )
    ]
    by_command = _breakdown(events, "command")
    by_mode = _breakdown(events, "mode")
    by_source = _breakdown(events, "source")
    by_language = _breakdown(events, "resolvedLanguage")
    by_plugin = _breakdown(events, "pluginId")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
            "language": language or "",
            "pluginId": plugin_id or "",
            "matched": matched or "",
            "returned": returned or "",
            "success": success or "",
        },
        "summary": _summarize(events),
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "byLanguage": by_language,
        "byPlugin": by_plugin,
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topLanguages": _top_from_breakdown(by_language, top=top),
        "topPlugins": _top_from_breakdown(by_plugin, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "recent": list_plugin_events(
            limit=recent,
            command=command,
            mode=mode,
            source=source,
            language=language,
            plugin_id=plugin_id,
            matched=matched,
            returned=returned,
            success=success,
        ),
    }


def run_plugin(
    language: str,
    text: str,
    *,
    command: str = "analyze",
    mode: str = "analyze",
    source: str = "cli-python",
    record: bool = False,
) -> str | None:
    started = time.perf_counter()
    raw_language = str(language or "unknown")
    resolved_language = _resolve_language(raw_language)
    payload = str(text or "")
    plugins = load_plugins()
    matching = [
        plugin
        for plugin in plugins.values()
        if resolved_language in [str(lang).lower() for lang in plugin.language]
        or str(plugin.id).lower() == resolved_language
    ]
    primary = matching[0] if matching else None
    messages: List[str] = []
    try:
        for plugin in matching:
            for rule in plugin.rules:
                pattern = rule.compile()
                match = pattern.search(payload)
                if not match:
                    continue
                if rule.template:
                    messages.append(_apply_template(rule.template, match))
                elif rule.message:
                    messages.append(rule.message)
            if plugin.links:
                messages.extend(plugin.links)
        result = "\n".join(messages) if messages else None
        if record:
            record_plugin_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "language": raw_language,
                    "resolvedLanguage": resolved_language,
                    "pluginId": primary.id if primary else "",
                    "pluginName": primary.label if primary else "",
                    "matched": bool(primary),
                    "returned": bool(result),
                    "success": True,
                    "inputChars": len(payload),
                    "outputChars": len(result or ""),
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                }
            )
        return result
    except Exception as exc:
        if record:
            record_plugin_event(
                {
                    "command": command,
                    "mode": mode,
                    "source": source,
                    "language": raw_language,
                    "resolvedLanguage": resolved_language,
                    "pluginId": primary.id if primary else "",
                    "pluginName": primary.label if primary else "",
                    "matched": bool(primary),
                    "returned": False,
                    "success": False,
                    "inputChars": len(payload),
                    "outputChars": 0,
                    "durationMs": int(round((time.perf_counter() - started) * 1000)),
                    "error": str(exc),
                }
            )
        return None
