from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

import requests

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


def list_providers() -> List[ProviderPreset]:
    return list(PROVIDERS.values())


def get_preset(provider: str) -> Optional[ProviderPreset]:
    return PROVIDERS.get(provider)


def query_openai_compat(base_url: str, api_key: str, model: str, system: str, user: str, timeout: int = 30) -> Dict:
    url = base_url.rstrip("/") + "/chat/completions"
    response = requests.post(
        url,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json={
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "temperature": 0.3,
            "max_tokens": 1024,
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_anthropic(base_url: str, api_key: str, model: str, system: str, user: str, timeout: int = 30) -> Dict:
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
            "max_tokens": 1024,
            "temperature": 0.3,
            "system": system,
            "messages": [{"role": "user", "content": user}],
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_google(base_url: str, api_key: str, model: str, system: str, user: str, timeout: int = 30) -> Dict:
    url = base_url.rstrip("/") + f"/v1beta/models/{model}:generateContent"
    response = requests.post(
        url,
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        json={
            "system_instruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {"temperature": 0.3, "maxOutputTokens": 1024},
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_ollama(host: str, model: str, system: str, user: str, timeout: int = 60) -> Dict:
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
            "options": {"temperature": 0.3, "num_predict": 1024},
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def query_lmstudio(host: str, model: str, system: str, user: str, timeout: int = 60) -> Dict:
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
            "max_tokens": 1024,
            "stream": False,
        },
        timeout=timeout,
    )
    response.raise_for_status()
    return response.json()


def list_models_openai_compat(base_url: str, api_key: str, timeout: int = 10) -> list[str]:
    url = base_url.rstrip("/") + "/models"
    response = requests.get(url, headers={"Authorization": f"Bearer {api_key}"}, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    items = data.get("data", [])
    return [m.get("id") for m in items if m.get("id")]


def list_models_ollama(host: str, timeout: int = 10) -> list[str]:
    url = host.rstrip("/") + "/api/tags"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    return [m.get("name") for m in data.get("models", []) if m.get("name")]


def list_models_lmstudio(host: str, timeout: int = 10) -> list[str]:
    url = host.rstrip("/") + "/api/v1/models"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    return [m.get("id") for m in data.get("data", []) if m.get("id")]


def probe_openai_compat_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    import time
    start = time.time()
    try:
        query_openai_compat(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((time.time() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((time.time() - start) * 1000), "error": str(exc)}


def probe_openai_compat(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_openai_compat_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_anthropic_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    import time
    start = time.time()
    try:
        query_anthropic(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((time.time() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((time.time() - start) * 1000), "error": str(exc)}


def probe_anthropic(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_anthropic_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_google_detail(base_url: str, api_key: str, model: str, timeout: int = 10) -> dict:
    import time
    start = time.time()
    try:
        query_google(base_url, api_key, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((time.time() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((time.time() - start) * 1000), "error": str(exc)}


def probe_google(base_url: str, api_key: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_google_detail(base_url, api_key, model, timeout=timeout).get("ok"))


def probe_ollama_detail(host: str, model: str, timeout: int = 10) -> dict:
    import time
    start = time.time()
    try:
        query_ollama(host, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((time.time() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((time.time() - start) * 1000), "error": str(exc)}


def probe_ollama(host: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_ollama_detail(host, model, timeout=timeout).get("ok"))


def probe_lmstudio_detail(host: str, model: str, timeout: int = 10) -> dict:
    import time
    start = time.time()
    try:
        query_lmstudio(host, model, "You are a health check.", "Reply with OK.", timeout=timeout)
        return {"ok": True, "latency_ms": int((time.time() - start) * 1000)}
    except Exception as exc:
        return {"ok": False, "latency_ms": int((time.time() - start) * 1000), "error": str(exc)}


def probe_lmstudio(host: str, model: str, timeout: int = 10) -> bool:
    return bool(probe_lmstudio_detail(host, model, timeout=timeout).get("ok"))
