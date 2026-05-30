from __future__ import annotations

import time as _time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import requests

__all__ = [
    "ProviderPreset",
    "MODEL_PRESETS",
    "PROVIDERS",
    "list_providers",
    "get_preset",
    "query_openai_compat",
    "query_anthropic",
    "query_google",
    "query_ollama",
    "query_lmstudio",
    "list_models_openai_compat",
    "list_models_ollama",
    "list_models_lmstudio",
    "probe_openai_compat_detail",
    "probe_openai_compat",
    "probe_anthropic_detail",
    "probe_anthropic",
    "probe_google_detail",
    "probe_google",
    "probe_ollama_detail",
    "probe_ollama",
    "probe_lmstudio_detail",
    "probe_lmstudio",
]


@dataclass
class ProviderPreset:
    id: str
    type: str
    label: str
    base_url: str = ""
    api_key_env: str = ""
    api_key_config: str = ""
    model_config: str = ""
    deprecated: bool = False


MODEL_PRESETS: Dict[str, Dict[str, Any]] = {
    "gpt-5.5": {
        "context_window": 1_000_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 5,
        "output_price_per_mtok": 30,
        "supports_reasoning_effort": True,
        "description": "OpenAI flagship model for coding and professional work",
    },
    "gpt-5.5-pro": {
        "context_window": 1_000_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 30,
        "output_price_per_mtok": 180,
        "supports_reasoning_effort": True,
        "description": "Higher accuracy variant of GPT-5.5",
    },
    "gpt-5.5-cyber": {
        "context_window": 1_000_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 5,
        "output_price_per_mtok": 30,
        "supports_reasoning_effort": True,
        "tac_required": True,
        "description": "Trusted Access for Cyber variant (preview)",
    },
    "gpt-5.4": {
        "context_window": 1_000_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 2.5,
        "output_price_per_mtok": 15,
        "supports_reasoning_effort": True,
        "description": "Affordable model for coding and professional work",
    },
    "gpt-5.4-mini": {
        "context_window": 400_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 0.75,
        "output_price_per_mtok": 4.5,
        "supports_reasoning_effort": True,
        "description": "Fast, cost-efficient mini model",
    },
    "gpt-4.1-mini": {
        "context_window": 1_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.4,
        "output_price_per_mtok": 1.6,
        "supports_reasoning_effort": False,
        "description": "Legacy mini model",
    },
}


PROVIDERS: Dict[str, ProviderPreset] = {
    "ollama": ProviderPreset("ollama", "ollama", "Ollama (local)", base_url="http://localhost:11434"),
    "lmstudio": ProviderPreset("lmstudio", "lmstudio", "LM Studio (local)", base_url="http://localhost:1234"),
    "openai": ProviderPreset("openai", "openai_compat", "OpenAI", base_url="https://api.openai.com/v1", api_key_env="OPENAI_API_KEY", api_key_config="openai_key", model_config="openai_model"),
    "anthropic": ProviderPreset("anthropic", "anthropic", "Anthropic", base_url="https://api.anthropic.com", api_key_env="ANTHROPIC_API_KEY", api_key_config="anthropic_key", model_config="anthropic_model"),
    "google": ProviderPreset("google", "google", "Google Gemini", base_url="https://generativelanguage.googleapis.com", api_key_env="GOOGLE_API_KEY", api_key_config="google_key", model_config="google_model"),
    "mistral": ProviderPreset("mistral", "openai_compat", "Mistral", base_url="https://api.mistral.ai/v1", api_key_env="MISTRAL_API_KEY", api_key_config="mistral_key", model_config="mistral_model"),
    "deepseek": ProviderPreset("deepseek", "openai_compat", "DeepSeek", base_url="https://api.deepseek.com/v1", api_key_env="DEEPSEEK_API_KEY", api_key_config="deepseek_key", model_config="deepseek_model"),
    "xai": ProviderPreset("xai", "openai_compat", "xAI (Grok)", base_url="https://api.x.ai/v1", api_key_env="XAI_API_KEY", api_key_config="xai_key", model_config="xai_model"),
    "alibaba": ProviderPreset("alibaba", "openai_compat", "Alibaba DashScope (Qwen)", base_url="https://dashscope.aliyuncs.com/compatible-mode/v1", api_key_env="DASHSCOPE_API_KEY", api_key_config="alibaba_key", model_config="alibaba_model"),
    "kimi": ProviderPreset("kimi", "openai_compat", "Kimi (Moonshot)", base_url="https://api.moonshot.cn/v1", api_key_env="MOONSHOT_API_KEY", api_key_config="kimi_key", model_config="kimi_model"),
    "minimax": ProviderPreset("minimax", "openai_compat", "MiniMax", base_url="https://api.minimax.chat/v1", api_key_env="MINIMAX_API_KEY", api_key_config="minimax_key", model_config="minimax_model"),
    "zai": ProviderPreset("zai", "openai_compat", "Z.ai (GLM)", base_url="https://api.z.ai/api/paas/v4", api_key_env="ZAI_API_KEY", api_key_config="zai_key", model_config="zai_model"),
    "nvidia": ProviderPreset("nvidia", "openai_compat", "NVIDIA NIM", base_url="https://integrate.api.nvidia.com/v1", api_key_env="NVIDIA_API_KEY", api_key_config="nvidia_key", model_config="nvidia_model"),
    "meta-llama": ProviderPreset("meta-llama", "openai_compat", "Meta Llama API (official)", base_url="https://api.llama.com/v1", api_key_env="LLAMA_API_KEY", api_key_config="llama_key", model_config="llama_model"),
    "meta": ProviderPreset("meta", "openai_compat", "Meta (via NIM)", base_url="https://integrate.api.nvidia.com/v1", api_key_env="NVIDIA_API_KEY", api_key_config="nvidia_key", model_config="meta_model"),
    "nemotron": ProviderPreset("nemotron", "openai_compat", "Nemotron (via NIM)", base_url="https://integrate.api.nvidia.com/v1", api_key_env="NVIDIA_API_KEY", api_key_config="nvidia_key", model_config="nemotron_model"),
    "openai-compatible": ProviderPreset("openai-compatible", "openai_compat", "OpenAI-Compatible", base_url="", api_key_env="ERRPILOT_API_KEY", api_key_config="openai_compatible_key", model_config="openai_compatible_model"),
    "compat": ProviderPreset("compat", "openai_compat", "Compat (deprecated)", base_url="", api_key_env="ERRPILOT_API_KEY", api_key_config="compat_key", model_config="compat_model", deprecated=True),
}


def list_providers(include_deprecated: bool = False) -> List[ProviderPreset]:
    providers = list(PROVIDERS.values())
    if not include_deprecated:
        providers = [p for p in providers if not p.deprecated]
    return providers


def get_preset(provider: str) -> Optional[ProviderPreset]:
    return PROVIDERS.get(provider)


def query_openai_compat(
    base_url: str,
    api_key: str,
    model: str,
    system: str,
    user: str,
    timeout: int = 30,
    max_tokens: int = 8192,
    reasoning_effort: Optional[str] = None,
    provider_type: str = "openai_compat",
) -> Dict:
    if not base_url:
        raise ValueError("base_url is required for OpenAI-compatible provider")
    if not model:
        raise ValueError("model is required for OpenAI-compatible provider")
    url = base_url.rstrip("/") + "/chat/completions"
    payload: Dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.3,
        "max_tokens": max_tokens,
    }
    if reasoning_effort and provider_type == "openai":
        payload["reasoning_effort"] = reasoning_effort
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    response = requests.post(url, headers=headers, json=payload, timeout=timeout)
    response.raise_for_status()
    return response.json()


def query_anthropic(base_url: str, api_key: str, model: str, system: str, user: str, timeout: int = 30, max_tokens: int = 8192) -> Dict:
    if not base_url:
        raise ValueError("base_url is required for Anthropic provider")
    if not api_key:
        raise ValueError("api_key is required for Anthropic provider")
    if not model:
        raise ValueError("model is required for Anthropic provider")
    url = base_url.rstrip("/") + "/v1/messages"
    response = requests.post(
        url,
        headers={
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        },
        json={
            "model": model,
            "max_tokens": max_tokens,
            "temperature": 0.3,
            "system": system,
            "messages": [{"role": "user", "content": user}],
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_google(base_url: str, api_key: str, model: str, system: str, user: str, timeout: int = 30, max_tokens: int = 8192) -> Dict:
    if not base_url:
        raise ValueError("base_url is required for Google provider")
    if not api_key:
        raise ValueError("api_key is required for Google provider")
    if not model:
        raise ValueError("model is required for Google provider")
    url = base_url.rstrip("/") + f"/v1beta/models/{model}:generateContent"
    response = requests.post(
        url,
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        json={
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": max_tokens},
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_ollama(host: str, model: str, system: str, user: str, timeout: int = 60, max_tokens: int = 8192) -> Dict:
    if not host:
        raise ValueError("host is required for Ollama provider")
    if not model:
        raise ValueError("model is required for Ollama provider")
    url = host.rstrip("/") + "/api/chat"
    response = requests.post(
        url,
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "stream": False,
            "options": {"temperature": 0.3, "num_predict": max_tokens},
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_lmstudio(host: str, model: str, system: str, user: str, timeout: int = 60, max_tokens: int = 8192) -> Dict:
    if not host:
        raise ValueError("host is required for LM Studio provider")
    if not model:
        raise ValueError("model is required for LM Studio provider")
    url = host.rstrip("/") + "/api/v1/chat"
    response = requests.post(
        url,
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "temperature": 0.3,
            "max_tokens": max_tokens,
            "stream": False,
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def list_models_openai_compat(base_url: str, api_key: str, timeout: int = 10) -> list[str]:
    if not base_url:
        raise ValueError("base_url is required to list models")
    url = base_url.rstrip("/") + "/models"
    headers: Dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    response = requests.get(url, headers=headers, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    items = data.get("data", [])
    return [str(m["id"]) for m in items if m.get("id")]


def list_models_ollama(host: str, timeout: int = 10) -> list[str]:
    if not host:
        raise ValueError("host is required to list Ollama models")
    url = host.rstrip("/") + "/api/tags"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    return [str(m["name"]) for m in data.get("models", []) if m.get("name")]


def list_models_lmstudio(host: str, timeout: int = 10) -> list[str]:
    if not host:
        raise ValueError("host is required to list LM Studio models")
    url = host.rstrip("/") + "/api/v1/models"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    return [str(m["id"]) for m in data.get("data", []) if m.get("id")]


def probe_openai_compat_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    start = _time.monotonic()
    try:
        query_openai_compat(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((_time.monotonic() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((_time.monotonic() - start) * 1000), "error": str(exc)}


def probe_openai_compat(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_openai_compat_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_anthropic_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    start = _time.monotonic()
    try:
        query_anthropic(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((_time.monotonic() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((_time.monotonic() - start) * 1000), "error": str(exc)}


def probe_anthropic(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_anthropic_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_google_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    start = _time.monotonic()
    try:
        query_google(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((_time.monotonic() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((_time.monotonic() - start) * 1000), "error": str(exc)}


def probe_google(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_google_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_ollama_detail(host: str, model: str, timeout: int = 10) -> dict:
    start = _time.monotonic()
    try:
        query_ollama(host, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((_time.monotonic() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((_time.monotonic() - start) * 1000), "error": str(exc)}


def probe_ollama(host: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_ollama_detail(host, model, timeout=timeout).get("ok"))


def probe_lmstudio_detail(host: str, model: str, timeout: int = 10) -> dict:
    start = _time.monotonic()
    try:
        query_lmstudio(host, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((_time.monotonic() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((_time.monotonic() - start) * 1000), "error": str(exc)}


def probe_lmstudio(host: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_lmstudio_detail(host, model, timeout=timeout).get("ok"))
