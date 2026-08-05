from __future__ import annotations

import hashlib
import json
import math
import os
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from platformdirs import user_cache_path

from . import config as _config

CACHE_DIR = user_cache_path("errpilot") / "cache"
MAX_HISTORY_ENTRIES = 1500

# Batch mode runs concurrent analyses in a thread pool; all workers share
# the cache-history state file, so read-modify-write cycles must be
# serialized or observability events are silently dropped.
_STATE_LOCK = threading.RLock()


def _state_file() -> Path:
    return Path(_config.CONFIG_DIR) / "cache-history.json"


def _empty_state() -> Dict[str, Any]:
    return {"events": [], "index": {}}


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


def _load_state() -> Dict[str, Any]:
    file_path = _state_file()
    if not file_path.exists():
        return _empty_state()
    try:
        data = json.loads(file_path.read_text())
        if isinstance(data, dict):
            events = data.get("events")
            index = data.get("index")
            return {
                "events": events if isinstance(events, list) else [],
                "index": index if isinstance(index, dict) else {},
            }
    except Exception:
        pass
    return _empty_state()


def _save_state(data: Dict[str, Any]) -> None:
    file_path = _state_file()
    try:
        file_path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_path = tempfile.mkstemp(prefix="cache-history-", suffix=".json", dir=str(file_path.parent))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(tmp_path, file_path)
        except BaseException:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
            raise
    except Exception:
        pass


def _normalize_context(context: Dict[str, Any] | None = None) -> Dict[str, str]:
    payload = dict(context or {})
    return {
        "provider": str(payload.get("provider") or "unknown"),
        "model": str(payload.get("model") or "unknown"),
        "command": str(payload.get("command") or "unknown"),
        "mode": str(payload.get("mode") or "analyze"),
        "source": str(payload.get("source") or "cli-python"),
    }


def _estimate_payload_bytes(value: Any) -> int:
    try:
        return len(json.dumps(value).encode("utf-8"))
    except Exception:
        return 0


def _normalize_event(event: Dict[str, Any] | None = None) -> Dict[str, Any]:
    payload = dict(event or {})
    context = _normalize_context(payload)
    op = str(payload.get("op") or "get")
    if op not in {"get", "set", "clear"}:
        op = "get"
    result = str(payload.get("result") or "")
    if result not in {"hit", "miss", "expired", "write", "clear", "error", ""}:
        result = ""
    return {
        "ts": str(payload.get("ts") or datetime.now(timezone.utc).isoformat()),
        "op": op,
        "result": result,
        "key": str(payload.get("key") or ""),
        "provider": context["provider"],
        "model": context["model"],
        "command": context["command"],
        "mode": context["mode"],
        "source": context["source"],
        "ttlMs": max(0, int(_to_number(payload.get("ttlMs"), 0))),
        "expiresAt": str(payload.get("expiresAt") or ""),
        "payloadBytes": max(0, int(_to_number(payload.get("payloadBytes"), 0))),
        "removedEntries": max(0, int(_to_number(payload.get("removedEntries"), 0))),
        "reason": str(payload.get("reason") or ""),
        "error": str(payload.get("error") or ""),
    }


def _record_event(event: Dict[str, Any] | None = None, _state: Dict[str, Any] | None = None) -> Dict[str, Any]:
    state = _state if _state is not None else _load_state()
    events = list(state.get("events") or [])
    normalized = _normalize_event(event)
    events.append(normalized)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    state["events"] = events
    _save_state(state)
    return normalized


def _matches_row(row: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("provider", "model", "command", "mode", "source"):
        expected = str(filters.get(key) or "").strip()
        if expected and str(row.get(key) or "") != expected:
            return False
    return True


def _matches_event(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    if not _matches_row(event, filters):
        return False
    op = str(filters.get("op") or "").strip()
    result = str(filters.get("result") or "").strip()
    if op and str(event.get("op") or "") != op:
        return False
    if result and str(event.get("result") or "") != result:
        return False
    return True


def _prune_expired_index(state: Dict[str, Any]) -> int:
    now_ms = time.time() * 1000.0
    index = dict(state.get("index") or {})
    removed = 0
    for key in list(index.keys()):
        row = dict(index.get(key) or {})
        expires_at_ms = _to_number(row.get("expiresAtMs"), 0.0)
        if expires_at_ms > 0 and now_ms > expires_at_ms:
            index.pop(key, None)
            removed += 1
    if removed:
        state["index"] = index
    return removed


def _update_index_on_set(state: Dict[str, Any], key: str, context: Dict[str, str], expires_at_ms: float, payload_bytes: int) -> None:
    now_iso = datetime.now(timezone.utc).isoformat()
    index = dict(state.get("index") or {})
    current = dict(index.get(key) or {})
    index[key] = {
        "provider": str(context.get("provider") or current.get("provider") or "unknown"),
        "model": str(context.get("model") or current.get("model") or "unknown"),
        "command": str(context.get("command") or current.get("command") or "unknown"),
        "mode": str(context.get("mode") or current.get("mode") or "analyze"),
        "source": str(context.get("source") or current.get("source") or "cli-python"),
        "createdAt": str(current.get("createdAt") or now_iso),
        "updatedAt": now_iso,
        "expiresAtMs": float(expires_at_ms) if expires_at_ms > 0 else 0.0,
        "setCount": max(1, int(_to_number(current.get("setCount"), 0)) + 1),
        "hitCount": max(0, int(_to_number(current.get("hitCount"), 0))),
        "lastHitAt": str(current.get("lastHitAt") or ""),
        "payloadBytes": max(0, int(_to_number(payload_bytes, current.get("payloadBytes") or 0))),
    }
    state["index"] = index


def _update_index_on_hit(state: Dict[str, Any], key: str) -> None:
    index = dict(state.get("index") or {})
    current = dict(index.get(key) or {})
    if not current:
        return
    current["hitCount"] = max(0, int(_to_number(current.get("hitCount"), 0)) + 1)
    current["lastHitAt"] = datetime.now(timezone.utc).isoformat()
    index[key] = current
    state["index"] = index


def _remove_from_index(state: Dict[str, Any], key: str) -> None:
    index = dict(state.get("index") or {})
    if key in index:
        index.pop(key, None)
        state["index"] = index


def _breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    buckets: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = buckets.get(name) or {
            "total": 0,
            "gets": 0,
            "sets": 0,
            "clears": 0,
            "hits": 0,
            "misses": 0,
            "expired": 0,
            "payloadBytes": 0,
        }
        bucket["total"] += 1
        if event.get("op") == "get":
            bucket["gets"] += 1
        if event.get("op") == "set":
            bucket["sets"] += 1
        if event.get("op") == "clear":
            bucket["clears"] += 1
        if event.get("result") == "hit":
            bucket["hits"] += 1
        if event.get("result") == "miss":
            bucket["misses"] += 1
        if event.get("result") == "expired":
            bucket["expired"] += 1
        bucket["payloadBytes"] += max(0, int(_to_number(event.get("payloadBytes"), 0)))
        buckets[name] = bucket
    out: Dict[str, Dict[str, Any]] = {}
    for name, bucket in buckets.items():
        gets = int(bucket.get("gets") or 0)
        sets = int(bucket.get("sets") or 0)
        out[name] = {
            "total": int(bucket.get("total") or 0),
            "gets": gets,
            "sets": sets,
            "clears": int(bucket.get("clears") or 0),
            "hits": int(bucket.get("hits") or 0),
            "misses": int(bucket.get("misses") or 0),
            "expired": int(bucket.get("expired") or 0),
            "hitRate": round((float(bucket.get("hits") or 0) / float(gets)), 3) if gets else 0.0,
            "avgPayloadBytes": int(round((float(bucket.get("payloadBytes") or 0) / float(sets)))) if sets else 0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def _build_inventory(filters: Dict[str, Any]) -> Dict[str, Any]:
    state = _load_state()
    removed = _prune_expired_index(state)
    if removed:
        _save_state(state)
    index_rows = [
        {"key": key, **dict(value or {})}
        for key, value in dict(state.get("index") or {}).items()
        if _matches_row(dict(value or {}), filters)
    ]
    payload_bytes = sum(max(0, int(_to_number(row.get("payloadBytes"), 0))) for row in index_rows)
    active_entries = len(index_rows)
    if active_entries:
        avg_payload = int(round(float(payload_bytes) / float(active_entries)))
    else:
        avg_payload = 0
    return {
        "activeEntries": active_entries,
        "payloadBytes": payload_bytes,
        "avgPayloadBytes": avg_payload,
    }


def build_cache_key(provider: str, model: str, system: str, user: str, prompt_version: str, base_url: str = "") -> str:
    h = hashlib.sha256()
    for part in (provider, model, prompt_version, base_url, system, user):
        h.update(str(part).encode())
        h.update(b"\n")
    return h.hexdigest()


def get_cached_response(key: str, context: Optional[Dict[str, Any]] = None) -> Optional[Any]:
    with _STATE_LOCK:
        meta = _normalize_context(context)
        path = CACHE_DIR / f"{key}.json"
        if not path.exists():
            _record_event({"op": "get", "result": "miss", "key": key, **meta})
            return None
        try:
            payload = json.loads(path.read_text())
        except Exception:
            _record_event({"op": "get", "result": "error", "key": key, "reason": "invalid-json", **meta})
            return None
        expires_at = payload.get("expires_at")
        if expires_at and time.time() > float(expires_at):
            try:
                path.unlink()
            except Exception:
                pass
            state = _load_state()
            _remove_from_index(state, key)
            _record_event({
                "op": "get",
                "result": "expired",
                "key": key,
                "expiresAt": datetime.fromtimestamp(float(expires_at), tz=timezone.utc).isoformat(),
                **meta,
            }, _state=state)
            return None
        state = _load_state()
        _update_index_on_hit(state, key)
        _record_event({"op": "get", "result": "hit", "key": key, **meta}, _state=state)
        return payload.get("value")


def set_cached_response(key: str, value: Any, ttl_seconds: int | None, context: Optional[Dict[str, Any]] = None) -> None:
    with _STATE_LOCK:
        meta = _normalize_context(context)
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        ttl = max(0, int(ttl_seconds or 0))
        expires_at = time.time() + ttl if ttl > 0 else None
        payload = {"value": value, "expires_at": expires_at}
        (CACHE_DIR / f"{key}.json").write_text(json.dumps(payload))
        payload_bytes = _estimate_payload_bytes(value)
        state = _load_state()
        _update_index_on_set(
            state,
            key,
            meta,
            (float(expires_at) * 1000.0) if expires_at else 0.0,
            payload_bytes,
        )
        _record_event({
            "op": "set",
            "result": "write",
            "key": key,
            "ttlMs": ttl * 1000,
            "expiresAt": datetime.fromtimestamp(float(expires_at), tz=timezone.utc).isoformat() if expires_at else "",
            "payloadBytes": payload_bytes,
            **meta,
        }, _state=state)


def clear_cache(context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    with _STATE_LOCK:
        meta = _normalize_context(context)
        state = _load_state()
        _prune_expired_index(state)
        removed_entries = len(state.get("index") or {})
        if CACHE_DIR.exists():
            for path in CACHE_DIR.glob("*.json"):
                try:
                    path.unlink()
                except Exception:
                    pass
        state["index"] = {}
        _record_event({
            "op": "clear",
            "result": "clear",
            "removedEntries": removed_entries,
            **meta,
        }, _state=state)
        return {"removedEntries": removed_entries}


def clear_cache_history() -> None:
    state = _load_state()
    state["events"] = []
    _save_state(state)


def list_cache_events(
    limit: int = 50,
    op: str = "",
    result: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
) -> List[Dict[str, Any]]:
    state = _load_state()
    events = [
        row
        for row in (state.get("events") or [])
        if _matches_event(
            row,
            {
                "op": op,
                "result": result,
                "provider": provider,
                "model": model,
                "command": command,
                "mode": mode,
                "source": source,
            },
        )
    ]
    events.sort(key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_cache_observability(
    top: int = 5,
    recent: int = 25,
    op: str = "",
    result: str = "",
    provider: str = "",
    model: str = "",
    command: str = "",
    mode: str = "",
    source: str = "",
) -> Dict[str, Any]:
    state = _load_state()
    removed = _prune_expired_index(state)
    if removed:
        _save_state(state)
    events = [
        row
        for row in (state.get("events") or [])
        if _matches_event(
            row,
            {
                "op": op,
                "result": result,
                "provider": provider,
                "model": model,
                "command": command,
                "mode": mode,
                "source": source,
            },
        )
    ]
    gets = len([row for row in events if row.get("op") == "get"])
    sets = len([row for row in events if row.get("op") == "set"])
    clears = len([row for row in events if row.get("op") == "clear"])
    hits = len([row for row in events if row.get("result") == "hit"])
    misses = len([row for row in events if row.get("result") == "miss"])
    expired = len([row for row in events if row.get("result") == "expired"])
    payload_bytes = sum(max(0, int(_to_number(row.get("payloadBytes"), 0))) for row in events)
    latest = sorted(events, key=lambda row: _parse_ts(row.get("ts")), reverse=True)
    inventory = _build_inventory(
        {
            "provider": provider,
            "model": model,
            "command": command,
            "mode": mode,
            "source": source,
        }
    )
    by_provider = _breakdown(events, "provider")
    by_model = _breakdown(events, "model")
    by_command = _breakdown(events, "command")
    by_mode = _breakdown(events, "mode")
    by_source = _breakdown(events, "source")
    by_op = _breakdown(events, "op")
    by_result = _breakdown(events, "result")
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "op": op or "",
            "result": result or "",
            "provider": provider or "",
            "model": model or "",
            "command": command or "",
            "mode": mode or "",
            "source": source or "",
        },
        "summary": {
            "totalEvents": len(events),
            "gets": gets,
            "sets": sets,
            "clears": clears,
            "hits": hits,
            "misses": misses,
            "expired": expired,
            "hitRate": round((float(hits) / float(gets)), 3) if gets else 0.0,
            "avgPayloadBytes": int(round((float(payload_bytes) / float(sets)))) if sets else 0,
            "providers": len(set(str(row.get("provider") or "unknown") for row in events)),
            "models": len(set(str(row.get("model") or "unknown") for row in events)),
            "commands": len(set(str(row.get("command") or "unknown") for row in events)),
            "modes": len(set(str(row.get("mode") or "analyze") for row in events)),
            "sources": len(set(str(row.get("source") or "cli-python") for row in events)),
            "lastSeen": str((latest[0] if latest else {}).get("ts") or ""),
            "activeEntries": inventory.get("activeEntries", 0),
            "inventoryPayloadBytes": inventory.get("payloadBytes", 0),
            "inventoryAvgPayloadBytes": inventory.get("avgPayloadBytes", 0),
        },
        "byProvider": by_provider,
        "byModel": by_model,
        "byCommand": by_command,
        "byMode": by_mode,
        "bySource": by_source,
        "byOp": by_op,
        "byResult": by_result,
        "topProviders": _top_from_breakdown(by_provider, top=top),
        "topCommands": _top_from_breakdown(by_command, top=top),
        "topSources": _top_from_breakdown(by_source, top=top),
        "topOperations": _top_from_breakdown(by_op, top=top),
        "recent": list_cache_events(
            limit=max(1, int(recent or 25)),
            op=op,
            result=result,
            provider=provider,
            model=model,
            command=command,
            mode=mode,
            source=source,
        ),
    }
