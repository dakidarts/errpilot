from __future__ import annotations

import json
import math
import os
import tempfile
import threading
import time as _time
from typing import Any, Dict
from pathlib import Path
from datetime import datetime, timezone

from . import config as _config

MAX_SAMPLES = 20
_LOCK = threading.RLock()


def _metrics_file() -> Path:
    return Path(_config.CONFIG_DIR) / "metrics.json"


def _load() -> Dict[str, Any]:
    metrics_file = _metrics_file()
    if not metrics_file.exists():
        return {}
    try:
        return json.loads(metrics_file.read_text())
    except Exception:
        return {}


def _save(data: Dict[str, Any]) -> None:
    metrics_file = _metrics_file()
    metrics_file.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix="metrics-", suffix=".tmp", dir=str(metrics_file.parent))
    tmp_path = Path(tmp_name)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(data, indent=2))
        tmp_path.replace(metrics_file)
    except BaseException:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def _update_entry(entry: Dict[str, Any] | None, ok: bool, latency_ms: float) -> Dict[str, Any]:
    entry = entry or {
        "total": 0,
        "success": 0,
        "failure": 0,
        "avgLatencyMs": 0.0,
        "lastLatencyMs": 0.0,
        "latencies": [],
        "lastTs": 0,
        "lastModel": "",
        "models": {},
    }
    entry["total"] += 1
    if ok:
        entry["success"] += 1
    else:
        entry["failure"] += 1
    entry["avgLatencyMs"] = ((entry["avgLatencyMs"] * (entry["total"] - 1)) + latency_ms) / entry["total"]
    entry["lastLatencyMs"] = latency_ms
    entry["lastTs"] = int(_time.time() * 1000)
    entry["latencies"] = (entry.get("latencies") or []) + [latency_ms]
    entry["latencies"] = entry["latencies"][-MAX_SAMPLES:]
    return entry


def _to_number(value: Any, fallback: float = 0.0) -> float:
    try:
        num = float(value)
    except Exception:
        return float(fallback)
    if not math.isfinite(num):
        return float(fallback)
    return num


def _round(value: Any, digits: int = 2) -> float:
    return round(_to_number(value, 0.0), digits)


def _percentile(samples: list[Any] | None, pct: float = 95.0) -> float:
    values: list[float] = []
    for item in (samples or []):
        num = _to_number(item, float("nan"))
        if math.isfinite(num):
            values.append(num)
    values.sort()
    if not values:
        return 0.0
    clamped = max(0.0, min(100.0, _to_number(pct, 95.0)))
    idx = max(0, min(len(values) - 1, int(math.ceil((clamped / 100.0) * len(values)) - 1)))
    return _round(values[idx], 2)


def _iso_ts(ms: Any) -> str:
    ts = int(_to_number(ms, 0.0))
    if ts <= 0:
        return ""
    return datetime.fromtimestamp(ts / 1000.0, tz=timezone.utc).isoformat()


def _normalize_provider_entry(entry: Dict[str, Any] | None) -> Dict[str, Any]:
    row = dict(entry or {})
    total = int(_to_number(row.get("total"), 0))
    success = int(_to_number(row.get("success"), 0))
    row["total"] = total
    row["success"] = success
    row["failure"] = int(_to_number(row.get("failure"), 0))
    row["avgLatencyMs"] = _round(row.get("avgLatencyMs"), 2)
    row["lastLatencyMs"] = _round(row.get("lastLatencyMs"), 2)
    row["successRate"] = int(round((success / total) * 100)) if total else 0
    row["latencyP50Ms"] = _percentile(row.get("latencies") or [], 50.0)
    row["latencyP95Ms"] = _percentile(row.get("latencies") or [], 95.0)
    row["lastSeen"] = _iso_ts(row.get("lastTs"))
    return row


def _normalize_command_entry(entry: Dict[str, Any] | None) -> Dict[str, Any]:
    row = dict(entry or {})
    total = int(_to_number(row.get("total"), 0))
    cached = int(_to_number(row.get("cached"), 0))
    row["total"] = total
    row["cached"] = cached
    row["avgDurationMs"] = _round(row.get("avgDurationMs"), 2)
    row["lastDurationMs"] = _round(row.get("lastDurationMs"), 2)
    row["cacheHitRate"] = int(round((cached / total) * 100)) if total else 0
    row["durationP50Ms"] = _percentile(row.get("durations") or [], 50.0)
    row["durationP95Ms"] = _percentile(row.get("durations") or [], 95.0)
    row["lastSeen"] = _iso_ts(row.get("lastTs"))
    row["providerCount"] = len(row.get("provider") or {})
    row["modelCount"] = len(row.get("model") or {})
    return row


def record_provider_metric(provider: str, model: str, ok: bool, latency_ms: float) -> None:
    if not provider:
        return
    with _LOCK:
        data = _load()
        entry = _update_entry(data.get(provider), ok, latency_ms)
        entry["lastModel"] = model or entry.get("lastModel", "")
        model_key = model or "default"
        entry.setdefault("models", {})
        entry["models"][model_key] = _update_entry(entry["models"].get(model_key), ok, latency_ms)
        data[provider] = entry
        _save(data)


def record_command_metric(command: str, provider: str, model: str, cached: bool, duration_ms: float) -> None:
    if not command:
        return
    with _LOCK:
        _record_command_metric_locked(command, provider, model, cached, duration_ms)


def _record_command_metric_locked(command: str, provider: str, model: str, cached: bool, duration_ms: float) -> None:
    data = _load()
    commands = data.get("__commands__", {})
    entry = commands.get(command) or {
        "total": 0,
        "cached": 0,
        "avgDurationMs": 0.0,
        "lastDurationMs": 0.0,
        "lastTs": 0,
        "provider": {},
        "model": {},
        "durations": [],
    }
    entry["total"] += 1
    if cached:
        entry["cached"] += 1
    entry["avgDurationMs"] = ((entry["avgDurationMs"] * (entry["total"] - 1)) + duration_ms) / entry["total"]
    entry["lastDurationMs"] = duration_ms
    entry["lastTs"] = int(__import__("time").time() * 1000)
    entry["durations"] = (entry.get("durations") or []) + [duration_ms]
    entry["durations"] = entry["durations"][-MAX_SAMPLES:]
    if provider:
        entry["provider"][provider] = int(entry["provider"].get(provider, 0)) + 1
    if model:
        entry["model"][model] = int(entry["model"].get(model, 0)) + 1
    commands[command] = entry
    data["__commands__"] = commands
    _save(data)


def get_observability_metrics() -> Dict[str, Any]:
    data = _load()
    provider_data = {k: _normalize_provider_entry(v) for k, v in data.items() if not str(k).startswith("__")}
    for entry in provider_data.values():
        models = {}
        for model_name, model_entry in (entry.get("models") or {}).items():
            models[model_name] = _normalize_provider_entry(model_entry)
        entry["models"] = models
        entry["modelCount"] = len(models)

    commands = {k: _normalize_command_entry(v) for k, v in (data.get("__commands__", {}) or {}).items()}

    provider_rows = [{"name": name, **entry} for name, entry in provider_data.items()]
    command_rows = [{"name": name, **entry} for name, entry in commands.items()]
    provider_calls = sum(int(_to_number(item.get("total"), 0)) for item in provider_rows)
    provider_success = sum(int(_to_number(item.get("success"), 0)) for item in provider_rows)
    command_runs = sum(int(_to_number(item.get("total"), 0)) for item in command_rows)
    command_cached = sum(int(_to_number(item.get("cached"), 0)) for item in command_rows)
    avg_provider_latency = (
        _round(
            sum(_to_number(item.get("avgLatencyMs"), 0) * _to_number(item.get("total"), 0) for item in provider_rows)
            / max(1, provider_calls),
            2,
        )
        if provider_calls
        else 0.0
    )
    avg_command_duration = (
        _round(
            sum(_to_number(item.get("avgDurationMs"), 0) * _to_number(item.get("total"), 0) for item in command_rows)
            / max(1, command_runs),
            2,
        )
        if command_runs
        else 0.0
    )
    busiest_provider = sorted(provider_rows, key=lambda item: int(_to_number(item.get("total"), 0)), reverse=True)[0] if provider_rows else None
    busiest_command = sorted(command_rows, key=lambda item: int(_to_number(item.get("total"), 0)), reverse=True)[0] if command_rows else None
    latest_provider_ts = max([int(_to_number(item.get("lastTs"), 0)) for item in provider_rows], default=0)
    latest_command_ts = max([int(_to_number(item.get("lastTs"), 0)) for item in command_rows], default=0)

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "providers": len(provider_rows),
            "commands": len(command_rows),
            "totalProviderCalls": provider_calls,
            "totalCommandRuns": command_runs,
            "overallProviderSuccessRate": int(round((provider_success / provider_calls) * 100)) if provider_calls else 0,
            "overallCacheHitRate": int(round((command_cached / command_runs) * 100)) if command_runs else 0,
            "avgProviderLatencyMs": avg_provider_latency,
            "avgCommandDurationMs": avg_command_duration,
            "busiestProvider": {"name": busiest_provider.get("name"), "total": busiest_provider.get("total")} if busiest_provider else None,
            "busiestCommand": {"name": busiest_command.get("name"), "total": busiest_command.get("total")} if busiest_command else None,
            "lastProviderSeen": _iso_ts(latest_provider_ts),
            "lastCommandSeen": _iso_ts(latest_command_ts),
        },
        "topProviders": [
            {
                "name": item.get("name"),
                "total": item.get("total", 0),
                "successRate": item.get("successRate", 0),
                "latencyP95Ms": item.get("latencyP95Ms", 0),
            }
            for item in sorted(provider_rows, key=lambda row: int(_to_number(row.get("total"), 0)), reverse=True)[:5]
        ],
        "topCommands": [
            {
                "name": item.get("name"),
                "total": item.get("total", 0),
                "cacheHitRate": item.get("cacheHitRate", 0),
                "durationP95Ms": item.get("durationP95Ms", 0),
            }
            for item in sorted(command_rows, key=lambda row: int(_to_number(row.get("total"), 0)), reverse=True)[:5]
        ],
        "providers": provider_data,
        "commands": commands,
    }


def clear_metrics() -> None:
    _save({})


def get_provider_metrics() -> Dict[str, Any]:
    data = {k: _normalize_provider_entry(v) for k, v in _load().items() if not str(k).startswith("__")}
    for entry in data.values():
        models = {}
        for model_name, model_entry in (entry.get("models") or {}).items():
            models[model_name] = _normalize_provider_entry(model_entry)
        entry["models"] = models
        entry["modelCount"] = len(models)
    return data
