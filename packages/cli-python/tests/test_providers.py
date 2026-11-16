import json
from pathlib import Path

from typer.testing import CliRunner

import errpilot.config as config
import errpilot.engine as engine
from errpilot.cli import app

def test_providers_doctor_json(tmp_path: Path, monkeypatch):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    config._save(config.DEFAULTS.copy())

    runner = CliRunner()
    result = runner.invoke(app, ["providers", "doctor", "--json", "--provider", "ollama"])
    assert result.exit_code == 0
    data = json.loads(result.stdout)
    assert isinstance(data, dict)
    results = data.get("results", [])
    assert isinstance(results, list)
    assert results[0]["provider"] == "ollama"


def test_resolve_provider_config_includes_fallback_chain(tmp_path: Path):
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

    resolved = engine.resolve_provider_config(None, None, None, None, allow_missing=True)
    assert resolved["provider"] == "ollama"
    assert resolved["provider_auto_fallback"] is False
    assert resolved["provider_fallbacks"] == ["openai", "anthropic"]
    assert isinstance(resolved.get("fallbacks"), list)
    assert resolved["fallbacks"][0]["provider"] == "openai"
    assert resolved["fallbacks"][1]["provider"] == "anthropic"


def test_query_provider_fallbacks_to_secondary(monkeypatch):
    def fake_openai(*args, **kwargs):
        raise RuntimeError("API key is required for this provider.")

    def fake_ollama(*args, **kwargs):
        return {
            "message": {"content": "fallback ok"},
            "prompt_eval_count": 1,
            "eval_count": 2,
        }

    monkeypatch.setattr(engine, "query_openai_compat", fake_openai)
    monkeypatch.setattr(engine, "query_ollama", fake_ollama)

    cfg = {
        "provider": "openai",
        "type": "openai_compat",
        "base_url": "https://api.openai.com/v1",
        "api_key": "",
        "model": "gpt-4.1-mini",
        "fallbacks": [
            {
                "provider": "ollama",
                "type": "ollama",
                "host": "http://localhost:11434",
                "model": "mistral",
            }
        ],
    }
    prompt = {"system": "sys", "user": "user"}
    response = engine.query_provider(cfg, prompt, timeout=1, retries=0, backoff=0)
    assert response["text"] == "fallback ok"
    execution = (response.get("stats") or {}).get("providerExecution") or {}
    assert execution.get("usedFallback") is True
    assert execution.get("selectedProvider") == "ollama"
    attempts = execution.get("attempts") or []
    assert len(attempts) == 2
    assert attempts[0]["provider"] == "openai"
    assert attempts[0]["ok"] is False
    assert attempts[1]["provider"] == "ollama"
    assert attempts[1]["ok"] is True


def test_resolve_provider_config_accepts_explicit_fallback_options(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    data = config.DEFAULTS.copy()
    data.update(
        {
            "provider": "ollama",
            "provider_fallbacks": [],
            "provider_auto_fallback": True,
        }
    )
    config._save(data)

    resolved = engine.resolve_provider_config(
        None,
        None,
        None,
        None,
        allow_missing=True,
        provider_fallbacks="openai,anthropic",
        provider_auto_fallback=False,
    )
    assert resolved["provider_fallbacks"] == ["openai", "anthropic"]
    assert resolved["provider_auto_fallback"] is False


def test_auto_fallback_only_includes_configured_providers(monkeypatch, tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    for key in (
        "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_API_KEY",
        "MISTRAL_API_KEY", "DEEPSEEK_API_KEY", "XAI_API_KEY",
    ):
        monkeypatch.delenv(key, raising=False)
    data = config.DEFAULTS.copy()
    data.update({"provider": "ollama", "provider_fallbacks": [], "provider_auto_fallback": True})
    config._save(data)

    unconfigured = engine.resolve_provider_config(None, None, None, None, allow_missing=True)
    assert unconfigured["provider_fallbacks"] == []

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setenv("GOOGLE_API_KEY", "test-key")
    monkeypatch.setenv("MISTRAL_API_KEY", "test-key")
    data.update(
        {
            "anthropic_model": "claude-test",
            "google_model": "gemini-test",
            "mistral_model": "mistral-test",
        }
    )
    config._save(data)

    configured = engine.resolve_provider_config(None, None, None, None, allow_missing=True)
    assert configured["provider_fallbacks"] == ["openai", "anthropic", "google"]
    assert len(configured["provider_fallbacks"]) <= engine.MAX_AUTO_FALLBACKS
    assert "ollama" not in configured["provider_fallbacks"]
    assert "lmstudio" not in configured["provider_fallbacks"]


def test_resolve_provider_config_ignores_empty_fallback_env(monkeypatch, tmp_path: Path):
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
    monkeypatch.setenv("ERRPILOT_PROVIDER_FALLBACKS", "")
    monkeypatch.setenv("ERRPILOT_PROVIDER_AUTO_FALLBACK", "")

    resolved = engine.resolve_provider_config(None, None, None, None, allow_missing=True)
    assert resolved["provider_fallbacks"] == ["openai", "anthropic"]
    assert resolved["provider_auto_fallback"] is False
