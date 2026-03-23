from __future__ import annotations

from pathlib import Path

import errpilot.config as config


def test_load_parses_config_without_toml_reader(tmp_path: Path, monkeypatch):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    data = config.DEFAULTS.copy()
    data.update(
        {
            "provider": "ollama",
            "provider_fallbacks": ["openai", "anthropic"],
            "provider_auto_fallback": False,
        }
    )
    config._save(data)
    monkeypatch.setattr(config, "_toml_reader", None)

    loaded = config.get_all_config()
    assert loaded["provider"] == "ollama"
    assert loaded["provider_fallbacks"] == ["openai", "anthropic"]
    assert loaded["provider_auto_fallback"] is False

