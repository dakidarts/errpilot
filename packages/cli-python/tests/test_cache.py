import json
import time
from pathlib import Path

import errpilot.cache as cache


def _setup_paths(tmp_path: Path) -> None:
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    cache.CACHE_DIR = tmp_path / "cache"


def test_cache_observability_tracks_set_hit_miss(tmp_path: Path):
    _setup_paths(tmp_path)
    cache.clear_cache_history()
    cache.clear_cache({"command": "cache-test", "mode": "maintenance", "source": "test"})
    cache.clear_cache_history()

    cache.set_cached_response(
        "k1",
        {"ok": True},
        60,
        {"provider": "openai", "model": "gpt-4.1-mini", "command": "analyze", "mode": "analyze", "source": "test"},
    )
    hit = cache.get_cached_response(
        "k1",
        {"provider": "openai", "model": "gpt-4.1-mini", "command": "analyze", "mode": "analyze", "source": "test"},
    )
    assert hit == {"ok": True}
    miss = cache.get_cached_response(
        "missing",
        {"provider": "openai", "model": "gpt-4.1-mini", "command": "analyze", "mode": "analyze", "source": "test"},
    )
    assert miss is None

    snapshot = cache.get_cache_observability(top=3, recent=10)
    assert snapshot["summary"]["totalEvents"] >= 3
    assert snapshot["summary"]["sets"] >= 1
    assert snapshot["summary"]["gets"] >= 2
    assert snapshot["summary"]["hits"] >= 1
    assert snapshot["summary"]["misses"] >= 1
    assert snapshot["summary"]["activeEntries"] >= 1


def test_cache_observability_tracks_expired_and_clear(tmp_path: Path):
    _setup_paths(tmp_path)
    cache.clear_cache_history()
    cache.clear_cache({"command": "cache-test", "mode": "maintenance", "source": "test"})
    cache.clear_cache_history()

    cache.set_cached_response(
        "short",
        {"value": 1},
        60,
        {"provider": "openai", "model": "gpt-4.1-mini", "command": "fix", "mode": "fix", "source": "test"},
    )
    payload_path = cache.CACHE_DIR / "short.json"
    payload = json.loads(payload_path.read_text())
    payload["expires_at"] = time.time() - 10
    payload_path.write_text(json.dumps(payload))

    expired = cache.get_cached_response(
        "short",
        {"provider": "openai", "model": "gpt-4.1-mini", "command": "fix", "mode": "fix", "source": "test"},
    )
    assert expired is None

    cleared = cache.clear_cache({"command": "cache-test", "mode": "maintenance", "source": "test"})
    assert int(cleared.get("removedEntries") or 0) >= 0

    snapshot = cache.get_cache_observability(top=3, recent=10)
    assert snapshot["summary"]["expired"] >= 1
    assert snapshot["summary"]["clears"] >= 1

    cache.clear_cache_history()
    empty = cache.get_cache_observability()
    assert empty["summary"]["totalEvents"] == 0


def test_cache_key_includes_base_url(tmp_path: Path):
    _setup_paths(tmp_path)
    k_staging = cache.build_cache_key("openai-compatible", "mistral", "s", "u", "v1", "http://staging/v1")
    k_prod = cache.build_cache_key("openai-compatible", "mistral", "s", "u", "v1", "http://prod/v1")
    k_same = cache.build_cache_key("openai-compatible", "mistral", "s", "u", "v1", "http://prod/v1")
    assert k_staging != k_prod
    assert k_prod == k_same
