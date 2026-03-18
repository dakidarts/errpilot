from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from typing import Any, Optional

from platformdirs import user_cache_path

CACHE_DIR = user_cache_path("errpilot") / "cache"


def build_cache_key(provider: str, model: str, system: str, user: str, prompt_version: str) -> str:
    h = hashlib.sha256()
    for part in (provider, model, prompt_version, system, user):
        h.update(str(part).encode())
        h.update(b"\n")
    return h.hexdigest()


def get_cached_response(key: str) -> Optional[Any]:
    path = CACHE_DIR / f"{key}.json"
    if not path.exists():
        return None
    try:
        payload = json.loads(path.read_text())
    except Exception:
        return None
    expires_at = payload.get("expires_at")
    if expires_at and time.time() > expires_at:
        try:
            path.unlink()
        except Exception:
            pass
        return None
    return payload.get("value")


def set_cached_response(key: str, value: Any, ttl_seconds: int | None) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    expires_at = time.time() + ttl_seconds if ttl_seconds else None
    payload = {"value": value, "expires_at": expires_at}
    (CACHE_DIR / f"{key}.json").write_text(json.dumps(payload))


def clear_cache() -> None:
    if not CACHE_DIR.exists():
        return
    for path in CACHE_DIR.glob("*.json"):
        try:
            path.unlink()
        except Exception:
            pass
