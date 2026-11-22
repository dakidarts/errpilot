from __future__ import annotations

import pytest
import requests

import errpilot.providers as providers


class FakeResponse:
    def __init__(self, payload=None, status_code=200, json_error=None):
        self.payload = payload
        self.status_code = status_code
        self.json_error = json_error
        self.text = "body"

    def json(self):
        if self.json_error is not None:
            raise self.json_error
        return self.payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code} error", response=self)


def test_query_openai_compat_builds_request(monkeypatch):
    captured = {}

    def fake_post(url, **kwargs):
        captured.update({"url": url, **kwargs})
        return FakeResponse({"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(providers.requests, "post", fake_post)
    result = providers.query_openai_compat(
        "https://api.example.test/v1/",
        "sk-test",
        "gpt-test",
        "system",
        "user",
        max_tokens=123,
        provider_type="openai",
        reasoning_effort="high",
    )
    assert captured["url"] == "https://api.example.test/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer sk-test"
    assert captured["json"]["max_tokens"] == 123
    assert captured["json"]["reasoning_effort"] == "high"
    assert captured["json"]["messages"][0] == {"role": "system", "content": "system"}
    assert result["choices"][0]["message"]["content"] == "ok"


def test_cohere_compatibility_endpoint_builds_chat_completion_request(monkeypatch):
    captured = {}

    def fake_post(url, **kwargs):
        captured.update({"url": url, **kwargs})
        return FakeResponse({"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(providers.requests, "post", fake_post)
    result = providers.query_openai_compat(
        "https://api.cohere.ai/compatibility/v1",
        "cohere-test-key",
        "command-a-03-2025",
        "system",
        "user",
    )

    assert captured["url"] == "https://api.cohere.ai/compatibility/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer cohere-test-key"
    assert result["choices"][0]["message"]["content"] == "ok"


def test_query_openai_reasoning_models_use_completion_tokens(monkeypatch):
    captured = {}

    def fake_post(url, **kwargs):
        captured.update(kwargs)
        return FakeResponse({"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(providers.requests, "post", fake_post)
    providers.query_openai_compat(
        "https://api.openai.com/v1",
        "sk-test",
        "gpt-5",
        "system",
        "user",
        max_tokens=321,
        reasoning_effort="high",
        provider_type="openai",
    )
    body = captured["json"]
    assert body["max_completion_tokens"] == 321
    assert "max_tokens" not in body
    assert body["reasoning_effort"] == "high"
    assert "temperature" not in body


def test_query_anthropic_google_ollama_and_lmstudio_requests(monkeypatch):
    calls = []

    def fake_post(url, **kwargs):
        calls.append((url, kwargs))
        if "anthropic" in url:
            return FakeResponse({"content": [{"text": "ok"}]})
        if "google" in url:
            return FakeResponse({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]})
        if "11434" in url:
            return FakeResponse({"message": {"content": "ok"}})
        if "1234" in url:
            return FakeResponse({"choices": [{"message": {"content": "ok"}}]})
        return FakeResponse({"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(providers.requests, "post", fake_post)
    providers.query_anthropic("https://api.anthropic.com", "key", "claude-test", "sys", "user")
    providers.query_google("https://generativelanguage.googleapis.com", "key", "gemini-test", "sys", "user")
    providers.query_ollama("http://localhost:11434", "mistral", "sys", "user")
    providers.query_lmstudio("http://localhost:1234", "local", "sys", "user")

    anthropic = next(call for call in calls if "anthropic" in call[0])
    assert anthropic[0] == "https://api.anthropic.com/v1/messages"
    assert anthropic[1]["headers"]["x-api-key"] == "key"
    assert anthropic[1]["json"]["system"] == "sys"

    google = next(call for call in calls if "google" in call[0])
    assert google[0].endswith("/v1beta/models/gemini-test:generateContent")
    assert google[1]["headers"]["x-goog-api-key"] == "key"
    assert google[1]["json"]["system_instruction"]["parts"][0]["text"] == "sys"

    ollama = next(call for call in calls if "11434" in call[0])
    assert ollama[0].endswith("/api/chat")
    assert ollama[1]["json"]["stream"] is False
    assert ollama[1]["json"]["options"]["num_predict"] == 8192

    lmstudio = next(call for call in calls if "1234" in call[0])
    assert lmstudio[0].endswith("/api/v1/chat")
    assert lmstudio[1]["json"]["stream"] is False


def test_non_json_provider_error_preserves_http_status(monkeypatch):
    def fake_post(url, **kwargs):
        return FakeResponse(status_code=200, json_error=ValueError("not json"))

    monkeypatch.setattr(providers.requests, "post", fake_post)
    with pytest.raises(requests.HTTPError) as excinfo:
        providers.query_openai_compat("https://api.example.test/v1", "key", "model", "sys", "user")
    assert "200" in str(excinfo.value)
    assert "non-JSON" in str(excinfo.value)


def test_list_models_parses_provider_shapes(monkeypatch):
    def fake_get(url, **kwargs):
        if "tags" in url:
            return FakeResponse({"models": [{"name": "mistral"}, {"name": "qwen"}]})
        if "/api/v1/models" in url:
            return FakeResponse({"data": [{"id": "local-a"}, {"id": "local-b"}]})
        return FakeResponse({"data": [{"id": "gpt-a"}, {"id": "gpt-b"}]})

    monkeypatch.setattr(providers.requests, "get", fake_get)
    assert providers.list_models_openai_compat("https://api.example.test/v1", "key") == ["gpt-a", "gpt-b"]
    assert providers.list_models_ollama("http://localhost:11434") == ["mistral", "qwen"]
    assert providers.list_models_lmstudio("http://localhost:1234") == ["local-a", "local-b"]


def test_query_validation_errors():
    with pytest.raises(ValueError):
        providers.query_openai_compat("", "key", "model", "sys", "user")
    with pytest.raises(ValueError):
        providers.query_anthropic("https://api.anthropic.com", "", "model", "sys", "user")
    with pytest.raises(ValueError):
        providers.query_google("https://generativelanguage.googleapis.com", "key", "", "sys", "user")
    with pytest.raises(ValueError):
        providers.query_ollama("", "model", "sys", "user")
    with pytest.raises(ValueError):
        providers.query_lmstudio("http://localhost:1234", "", "sys", "user")
