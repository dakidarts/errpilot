from __future__ import annotations

import json
from typing import Any, Dict
from pathlib import Path

from .config import CONFIG_DIR

METRICS_FILE = Path(CONFIG_DIR) / "metrics.json"
MAX_SAMPLES = 20


def _load() -> Dict[str, Any]:
    if not METRICS_FILE.exists():
        return {}
    try:
        return json.loads(METRICS_FILE.read_text())
    except Exception:
        return {}


def _save(data: Dict[str, Any]) -> None:
    METRICS_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = METRICS_FILE.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, indent=2))
    tmp_path.replace(METRICS_FILE)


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


def get_provider_metrics() -> Dict[str, Any]:
    data = _load()
    for entry in data.values():
        total = entry.get("total") or 0
        entry["successRate"] = int(round((entry.get("success", 0) / total) * 100)) if total else 0
        for model in (entry.get("models") or {}).values():
            m_total = model.get("total") or 0
            model["successRate"] = int(round((model.get("success", 0) / m_total) * 100)) if m_total else 0
    return data
