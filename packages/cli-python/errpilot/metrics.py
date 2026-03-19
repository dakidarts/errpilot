from __future__ import annotations

import json
from typing import Any, Dict
from pathlib import Path

from . import config as _config

MAX_SAMPLES = 20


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
    tmp_path = metrics_file.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, indent=2))
    tmp_path.replace(metrics_file)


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
    entry["lastTs"] = int(__import__("time").time() * 1000)
    entry["latencies"] = (entry.get("latencies") or []) + [latency_ms]
    entry["latencies"] = entry["latencies"][-MAX_SAMPLES:]
    return entry


def record_provider_metric(provider: str, model: str, ok: bool, latency_ms: float) -> None:
    if not provider:
        return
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
    }
    entry["total"] += 1
    if cached:
        entry["cached"] += 1
    entry["avgDurationMs"] = ((entry["avgDurationMs"] * (entry["total"] - 1)) + duration_ms) / entry["total"]
    entry["lastDurationMs"] = duration_ms
    entry["lastTs"] = int(__import__("time").time() * 1000)
    if provider:
        entry["provider"][provider] = int(entry["provider"].get(provider, 0)) + 1
    if model:
        entry["model"][model] = int(entry["model"].get(model, 0)) + 1
    commands[command] = entry
    data["__commands__"] = commands
    _save(data)


def get_observability_metrics() -> Dict[str, Any]:
    data = _load()
    provider_data = {k: v for k, v in data.items() if not str(k).startswith("__")}
    for entry in provider_data.values():
        total = entry.get("total") or 0
        entry["successRate"] = int(round((entry.get("success", 0) / total) * 100)) if total else 0
        for model in (entry.get("models") or {}).values():
            m_total = model.get("total") or 0
            model["successRate"] = int(round((model.get("success", 0) / m_total) * 100)) if m_total else 0
    commands = data.get("__commands__", {})
    for entry in commands.values():
        total = entry.get("total") or 0
        cached = entry.get("cached") or 0
        entry["cacheHitRate"] = int(round((cached / total) * 100)) if total else 0
    return {"providers": provider_data, "commands": commands}


def clear_metrics() -> None:
    _save({})


def get_provider_metrics() -> Dict[str, Any]:
    data = {k: v for k, v in _load().items() if not str(k).startswith("__")}
    for entry in data.values():
        total = entry.get("total") or 0
        entry["successRate"] = int(round((entry.get("success", 0) / total) * 100)) if total else 0
        for model in (entry.get("models") or {}).values():
            m_total = model.get("total") or 0
            model["successRate"] = int(round((model.get("success", 0) / m_total) * 100)) if m_total else 0
    return data
