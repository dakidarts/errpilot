from __future__ import annotations

from pathlib import Path

import pytest

import errpilot.cache as cache
import errpilot.engine as engine


@pytest.fixture(autouse=True)
def _isolate_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    cache.CACHE_DIR = tmp_path / "cache"
    monkeypatch.chdir(tmp_path)


def _fake_provider_response(text: str = "TypeError: boom"):
    return {
        "text": text,
        "stats": {
            "providerExecution": {
                "selectedProvider": "openai",
                "selectedModel": "gpt-4.1-mini",
                "attempts": [{"provider": "openai", "model": "gpt-4.1-mini", "ok": True, "latencyMs": 5}],
            }
        },
    }


def test_analyze_error_detailed_basic_flow(monkeypatch: pytest.MonkeyPatch):
    calls: list = []
    monkeypatch.setattr(engine, "query_provider", lambda cfg, prompt, **kw: (calls.append((cfg, prompt)) or _fake_provider_response()))
    result = engine.analyze_error_detailed("TypeError: boom", {"provider": "openai", "model": "gpt-4.1-mini", "api_key": "x"})
    assert calls
    assert result.get("raw") == "TypeError: boom"
    assert result["meta"]["provider"] == "openai"
    assert result["meta"]["model"] == "gpt-4.1-mini"
    assert result["meta"]["cached"] is False
    assert result["meta"]["language"] != "unknown"


def test_malformed_provider_response_raises_contract_error(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(engine, "query_openai_compat", lambda *args, **kwargs: {"choices": []})
    with pytest.raises(Exception, match="response text is empty|Provider contract"):
        engine.analyze_error_detailed(
            "TypeError: boom",
            {
                "provider": "openai",
                "model": "gpt-4.1-mini",
                "api_key": "x",
                "cache": False,
                "provider_auto_fallback": False,
                "provider_fallbacks": [],
            },
        )


def test_provider_response_shapes_are_extracted(monkeypatch: pytest.MonkeyPatch):
    cases = [
        ("anthropic", lambda *a, **k: {"content": [{"text": "anthropic ok"}], "usage": {"input_tokens": 1, "output_tokens": 2}}, "anthropic ok"),
        ("google", lambda *a, **k: {"candidates": [{"content": {"parts": [{"text": "google ok"}]}}], "usageMetadata": {"totalTokenCount": 3}}, "google ok"),
        ("lmstudio", lambda *a, **k: {"choices": [{"message": {"content": "lmstudio ok"}}], "usage": {"total_tokens": 4}}, "lmstudio ok"),
    ]
    for provider_type, fake, expected in cases:
        monkeypatch.setattr(engine, f"query_{provider_type}", fake)
        result = engine.analyze_error_detailed(
            f"TypeError: {provider_type}",
            {
                "provider": provider_type,
                "model": "test-model",
                "api_key": "x",
                "cache": False,
                "provider_auto_fallback": False,
                "provider_fallbacks": [],
            },
        )
        assert result["raw"] == expected


def test_analyze_error_detailed_redacts_secrets_from_context(monkeypatch: pytest.MonkeyPatch):
    calls: list = []

    def fake(cfg, prompt, **kw):
        calls.append((cfg, prompt))
        return _fake_provider_response()

    monkeypatch.setattr(engine, "query_provider", fake)
    engine.analyze_error_detailed(
        "TypeError: boom",
        {
            "provider": "openai",
            "model": "gpt-4.1-mini",
            "api_key": "x",
            "cache": False,
            "extra_context": "OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz123456",
        },
    )
    assert calls
    prompt = calls[0][1]
    rendered = f"{prompt.get('system', '')}\n{prompt.get('user', '')}"
    assert "sk-proj-abcdefghijklmnopqrstuvwxyz123456" not in rendered
    assert "[REDACTED:" in rendered


def test_analyze_error_detailed_second_call_hits_cache(monkeypatch: pytest.MonkeyPatch):
    calls: list = []
    monkeypatch.setattr(engine, "query_provider", lambda cfg, prompt, **kw: (calls.append(cfg) or _fake_provider_response()))
    options = {"provider": "openai", "model": "gpt-4.1-mini", "api_key": "x", "cache": True}
    first = engine.analyze_error_detailed("TypeError: boom", options)
    second = engine.analyze_error_detailed("TypeError: boom", options)
    assert len(calls) == 1
    assert second["meta"]["cached"] is True
    assert first["raw"] == second["raw"]


def test_analyze_error_detailed_respects_no_cache(monkeypatch: pytest.MonkeyPatch):
    calls: list = []
    monkeypatch.setattr(engine, "query_provider", lambda cfg, prompt, **kw: (calls.append(cfg) or _fake_provider_response()))
    options = {"provider": "openai", "model": "gpt-4.1-mini", "api_key": "x", "cache": False}
    engine.analyze_error_detailed("TypeError: boom", options)
    engine.analyze_error_detailed("TypeError: boom", options)
    assert len(calls) == 2


def test_analyze_error_detailed_provider_failure_propagates(monkeypatch: pytest.MonkeyPatch):
    def _boom(cfg, prompt, **kw):
        raise RuntimeError("provider down")

    monkeypatch.setattr(engine, "query_provider", _boom)
    with pytest.raises(RuntimeError, match="provider down"):
        engine.analyze_error_detailed("TypeError: boom", {"provider": "openai", "model": "gpt-4.1-mini", "api_key": "x", "cache": False})


def test_analyze_error_detailed_empty_input_rejected():
    with pytest.raises(ValueError, match="No error message"):
        engine.analyze_error_detailed("   ", {})


def test_analyze_fix_detailed_basic_flow(monkeypatch: pytest.MonkeyPatch):
    calls: list = []
    monkeypatch.setattr(engine, "query_provider", lambda cfg, prompt, **kw: (calls.append(cfg) or _fake_provider_response("--- a/app.py\n+++ b/app.py\n@@ -1 +1,2 @@\n print('x')")))
    result = engine.analyze_fix_detailed("Traceback\nFile app.py line 1", {"provider": "openai", "model": "gpt-4.1-mini", "api_key": "x", "cache": False})
    assert calls
    assert result.get("raw")
    assert result["meta"]["provider"] == "openai"
    assert result["meta"]["cached"] is False


def test_analyze_fix_detailed_empty_input_rejected():
    with pytest.raises(ValueError, match="No error log"):
        engine.analyze_fix_detailed("", {})
