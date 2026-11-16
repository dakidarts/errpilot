from __future__ import annotations

import os
import stat
from pathlib import Path

import pytest

import errpilot.cache as cache
import errpilot.confidence_calibration as confidence
import errpilot.config as config
import errpilot.triage as triage


pytestmark = pytest.mark.skipif(os.name == "nt", reason="POSIX directory modes")


def _private_dir(path: Path) -> bool:
    return stat.S_IMODE(path.stat().st_mode) == 0o700


def test_config_directory_and_file_are_owner_only(tmp_path: Path, monkeypatch):
    config_dir = tmp_path / "config"
    monkeypatch.setattr(config, "CONFIG_DIR", config_dir)
    monkeypatch.setattr(config, "CONFIG_FILE", config_dir / "config.toml")
    config._save(config.DEFAULTS.copy())

    assert _private_dir(config_dir)
    assert stat.S_IMODE((config_dir / "config.toml").stat().st_mode) == 0o600


def test_cache_directory_is_owner_only(tmp_path: Path, monkeypatch):
    cache_dir = tmp_path / "cache"
    monkeypatch.setattr(cache, "CACHE_DIR", cache_dir)
    cache.set_cached_response("key", {"answer": "ok"}, 60, {})

    assert _private_dir(cache_dir)
    assert (cache_dir / "key.json").exists()


def test_legacy_history_directories_are_owner_only(tmp_path: Path, monkeypatch):
    confidence_dir = tmp_path / "confidence"
    triage_dir = tmp_path / "triage"
    monkeypatch.setattr(confidence, "DEFAULT_HISTORY_FILE", confidence_dir / "history.json")
    monkeypatch.setattr(triage, "DEFAULT_HISTORY_FILE", triage_dir / "history.json")
    monkeypatch.delenv("ERRPILOT_CONFIDENCE_HISTORY_FILE", raising=False)
    monkeypatch.delenv("ERRPILOT_TRIAGE_HISTORY_FILE", raising=False)

    confidence._save_history({"events": []})
    triage._save_history({"events": []})

    assert _private_dir(confidence_dir)
    assert _private_dir(triage_dir)
