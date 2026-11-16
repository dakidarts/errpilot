from __future__ import annotations

from pathlib import Path

import errpilot.config as config
from errpilot.cli import app, _coerce_config_value, _normalize_config_key
from typer.testing import CliRunner


def _use_tmp_config(monkeypatch, tmp_path: Path) -> Path:
    monkeypatch.setattr(config, "CONFIG_DIR", tmp_path)
    monkeypatch.setattr(config, "CONFIG_FILE", tmp_path / "config.toml")
    config._invalidate_cache()
    return tmp_path / "config.toml"


def test_normalize_config_key_camel_case():
    assert _normalize_config_key("cacheTtlHours") == "cache_ttl_hours"
    assert _normalize_config_key("ollamaHost") == "ollama_host"
    assert _normalize_config_key("openaiCompatibleKey") == "openai_compatible_key"
    assert _normalize_config_key("cache_ttl_hours") == "cache_ttl_hours"
    assert _normalize_config_key("theme") == "theme"


def test_coerce_config_value_matches_defaults():
    assert _coerce_config_value("cache_ttl_hours", "48") == 48
    assert _coerce_config_value("request_timeout", "30") == 30
    assert _coerce_config_value("redact_emails", "false") is False
    assert _coerce_config_value("provider_auto_fallback", "true") is True
    assert _coerce_config_value("theme", "ocean") == "ocean"
    assert _coerce_config_value("provider_fallbacks", "openai,anthropic") == ["openai", "anthropic"]
    assert _coerce_config_value("ollama_model", "mistral") == "mistral"
    assert _coerce_config_value("cache_ttl_hours", "not-a-number") == "not-a-number"


def test_config_set_camel_case_key_is_normalized_and_coerced(monkeypatch, tmp_path: Path):
    config_file = _use_tmp_config(monkeypatch, tmp_path)
    runner = CliRunner()
    result = runner.invoke(app, ["config", "set", "cacheTtlHours", "6"])
    assert result.exit_code == 0
    assert "cache_ttl_hours" in result.stdout
    assert config.get_config("cache_ttl_hours") == 6
    assert config.get_config("cacheTtlHours") is None
    assert "6" in config_file.read_text()


def test_config_get_masks_secret_keys(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    runner = CliRunner()
    assert runner.invoke(app, ["config", "set", "openaiKey", "sk-secret-123"]).exit_code == 0
    masked = runner.invoke(app, ["config", "get", "openai_key"])
    assert masked.exit_code == 0
    assert "****" in masked.stdout
    assert "sk-secret-123" not in masked.stdout
    revealed = runner.invoke(app, ["config", "get", "openai_key", "--reveal"])
    assert revealed.exit_code == 0
    assert "sk-secret-123" in revealed.stdout


def test_quickstart_exits_when_provider_is_unreachable(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    import errpilot.cli as cli
    import errpilot.config as cfg

    data = cfg.DEFAULTS.copy()
    data.update({"provider": "ollama", "provider_auto_fallback": False})
    cfg._save(data)
    monkeypatch.setattr(cli, "probe_ollama", lambda *args, **kwargs: False)

    result = CliRunner().invoke(app, ["--quickstart"])
    assert result.exit_code == 1
    assert "Provider ready: ollama" in result.stdout
    assert "Provider is not ready" in result.stdout


def test_config_set_rejects_unknown_keys(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    result = CliRunner().invoke(app, ["config", "set", "no_such_key", "1"])
    assert result.exit_code == 1
    assert "Unknown config key" in result.stdout


def test_config_set_rejects_invalid_enums_and_numbers(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    runner = CliRunner()
    provider = runner.invoke(app, ["config", "set", "provider", "not-a-provider"])
    assert provider.exit_code == 1
    assert "Unknown provider" in provider.stdout

    theme = runner.invoke(app, ["config", "set", "theme", "not-a-theme"])
    assert theme.exit_code == 1
    assert "Unknown theme" in theme.stdout

    number = runner.invoke(app, ["config", "set", "cache_ttl_hours", "not-a-number"])
    assert number.exit_code == 1
    assert "expects a number" in number.stdout

    boolean = runner.invoke(app, ["config", "set", "cache", "maybe"])
    assert boolean.exit_code == 1
    assert "expects true or false" in boolean.stdout


def test_config_set_accepts_valid_values(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    runner = CliRunner()
    assert runner.invoke(app, ["config", "set", "provider", "openai"]).exit_code == 0
    assert runner.invoke(app, ["config", "set", "cache_ttl_hours", "12"]).exit_code == 0
    assert runner.invoke(app, ["config", "set", "cache", "false"]).exit_code == 0
    assert config.get_config("provider") == "openai"
    assert config.get_config("cache_ttl_hours") == 12
    assert config.get_config("cache") is False


def test_config_get_unknown_key_exits_nonzero(monkeypatch, tmp_path: Path):
    _use_tmp_config(monkeypatch, tmp_path)
    result = CliRunner().invoke(app, ["config", "get", "does_not_exist"])
    assert result.exit_code == 1


def test_load_prunes_stale_keys_not_in_defaults(monkeypatch, tmp_path: Path):
    config_file = _use_tmp_config(monkeypatch, tmp_path)
    config_file.write_text(
        "provider = \"ollama\"\nstale_removed_key = 1\ncache_ttl_hours = 12\n"
    )
    config._invalidate_cache()
    loaded = config.get_all_config()
    assert loaded["cache_ttl_hours"] == 12
    assert "stale_removed_key" not in loaded
    config.set_config("theme", "ocean")
    config._invalidate_cache()
    assert "stale_removed_key" not in config_file.read_text()
    assert "cache_ttl_hours = 12" in config_file.read_text()


def test_batch_exits_nonzero_when_all_inputs_fail_to_read(tmp_path: Path, monkeypatch):
    runner = CliRunner()
    missing = tmp_path / "does-not-exist.log"
    result = runner.invoke(app, ["batch", str(missing)])
    assert result.exit_code == 1


def test_batch_accepts_workers_flag(tmp_path: Path):
    log = tmp_path / "traceback.log"
    log.write_text("\n".join([
        "Traceback (most recent call last):",
        '  File "app.py", line 4, in <module>',
        "    result = \"Age: \" + 42",
        "TypeError: can only concatenate str (not \"int\") to str",
    ]))
    result = CliRunner().invoke(app, ["batch", str(log), "--workers", "1", "--dry-run"])
    assert result.exit_code == 0
