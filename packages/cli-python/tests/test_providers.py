import json
from pathlib import Path

from typer.testing import CliRunner

import errpilot.config as config
import errpilot.engine as engine
from errpilot.providers import PROVIDERS, get_model_discovery_message, list_providers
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


def test_provider_catalog_config_keys_and_new_presets_are_available():
    node_provider_ids = {
        "ollama", "lmstudio", "openai", "anthropic", "google", "mistral", "deepseek", "xai",
        "alibaba", "kimi", "zai", "nvidia", "meta-llama", "meta", "nemotron", "openai-compatible",
        "groq", "together", "fireworks", "deepinfra", "openrouter", "cerebras", "sambanova", "azure",
        "perplexity", "ai21", "cohere", "huggingface", "bedrock", "chutes",
    }
    assert node_provider_ids <= set(PROVIDERS)
    assert set(PROVIDERS) - node_provider_ids == {"minimax", "compat"}
    assert "vertex" not in PROVIDERS
    for preset in list_providers(include_deprecated=True):
        for key in (preset.api_key_config, preset.model_config):
            if key:
                assert key in config.DEFAULTS, f"{preset.id} references missing config key {key}"

    cohere = PROVIDERS["cohere"]
    assert cohere.base_url == "https://api.cohere.ai/compatibility/v1"
    assert cohere.api_key_env == "COHERE_API_KEY"
    assert cohere.api_key_config == "cohere_key"
    assert cohere.model_config == "cohere_model"


def test_bedrock_model_discovery_distinguishes_runtime_and_mantle_endpoints():
    assert "region-specific Bedrock base URL" in get_model_discovery_message("bedrock")
    assert "does not expose the OpenAI-compatible /models endpoint" in get_model_discovery_message(
        "bedrock", "https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1"
    )
    assert get_model_discovery_message(
        "bedrock", "https://bedrock-mantle.us-east-1.api.aws/v1"
    ) == ""
    assert get_model_discovery_message("cohere", "https://api.cohere.ai/compatibility/v1") == ""


def test_bedrock_runtime_doctor_reports_model_catalog_limitation(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    config._save(config.DEFAULTS.copy())
    result = CliRunner().invoke(
        app,
        [
            "providers", "doctor", "--provider", "bedrock", "--all-models", "10",
            "--base-url", "https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1", "--json",
        ],
    )
    assert result.exit_code == 0
    payload = json.loads(result.stdout)
    bedrock = next(item for item in payload["results"] if item["provider"] == "bedrock")
    assert bedrock["model_discovery_supported"] is False
    assert "does not expose the OpenAI-compatible /models endpoint" in bedrock["model_discovery_message"]
    assert bedrock["models"] == []


def test_new_provider_config_values_can_be_set_and_resolved(tmp_path: Path, monkeypatch):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    config._save(config.DEFAULTS.copy())
    monkeypatch.delenv("COHERE_API_KEY", raising=False)
    runner = CliRunner()
    key_result = runner.invoke(app, ["config", "set", "cohere_key", "cohere-test-key"])
    model_result = runner.invoke(app, ["config", "set", "cohere_model", "command-a-03-2025"])
    assert key_result.exit_code == 0
    assert model_result.exit_code == 0

    resolved = engine._resolve_single_provider_config("cohere", allow_missing=False)

    assert resolved["api_key"] == "cohere-test-key"
    assert resolved["model"] == "command-a-03-2025"
    assert resolved["base_url"] == "https://api.cohere.ai/compatibility/v1"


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
