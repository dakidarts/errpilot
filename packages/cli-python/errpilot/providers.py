from __future__ import annotations

import re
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
    "get_model_discovery_message",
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
    # OpenAI Models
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
    "gpt-5.4": {
        "context_window": 1_000_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 2.50,
        "output_price_per_mtok": 10,
        "supports_reasoning_effort": True,
        "description": "Affordable model for coding and professional work",
    },
    "gpt-5.4-mini": {
        "context_window": 400_000,
        "max_output_tokens": 128_000,
        "input_price_per_mtok": 0.15,
        "output_price_per_mtok": 0.60,
        "supports_reasoning_effort": True,
        "description": "Fast, cost-efficient mini model",
    },
    "gpt-4.1": {
        "context_window": 1_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 2,
        "output_price_per_mtok": 8,
        "supports_reasoning_effort": False,
        "description": "Flagship GPT-4.1 model",
    },
    "gpt-4.1-mini": {
        "context_window": 1_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.40,
        "output_price_per_mtok": 1.60,
        "supports_reasoning_effort": False,
        "description": "Fast, affordable GPT-4.1 variant",
    },
    "gpt-4.1-nano": {
        "context_window": 1_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.10,
        "output_price_per_mtok": 0.40,
        "supports_reasoning_effort": False,
        "description": "Smallest, fastest GPT-4.1 model",
    },
    "o3": {
        "context_window": 200_000,
        "max_output_tokens": 100_000,
        "input_price_per_mtok": 10,
        "output_price_per_mtok": 40,
        "supports_reasoning_effort": True,
        "description": "Reasoning model with extended thinking",
    },
    "o3-mini": {
        "context_window": 200_000,
        "max_output_tokens": 100_000,
        "input_price_per_mtok": 1.10,
        "output_price_per_mtok": 4.40,
        "supports_reasoning_effort": True,
        "description": "Fast reasoning model",
    },
    "o4-mini": {
        "context_window": 200_000,
        "max_output_tokens": 100_000,
        "input_price_per_mtok": 1.10,
        "output_price_per_mtok": 4.40,
        "supports_reasoning_effort": True,
        "description": "Latest fast reasoning model",
    },
    # Anthropic Models
    "claude-opus-4-20250514": {
        "context_window": 200_000,
        "max_output_tokens": 32_000,
        "input_price_per_mtok": 15,
        "output_price_per_mtok": 75,
        "supports_reasoning_effort": False,
        "description": "Most capable Claude model for complex tasks",
    },
    "claude-sonnet-4-20250514": {
        "context_window": 200_000,
        "max_output_tokens": 64_000,
        "input_price_per_mtok": 3,
        "output_price_per_mtok": 15,
        "supports_reasoning_effort": False,
        "description": "Balanced performance and cost",
    },
    "claude-3-5-sonnet-20241022": {
        "context_window": 200_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 3,
        "output_price_per_mtok": 15,
        "supports_reasoning_effort": False,
        "description": "Previous generation balanced model",
    },
    "claude-3-5-haiku-20241022": {
        "context_window": 200_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 0.80,
        "output_price_per_mtok": 4,
        "supports_reasoning_effort": False,
        "description": "Fast, cost-efficient Claude model",
    },
    # Google Models
    "gemini-2.5-pro": {
        "context_window": 1_000_000,
        "max_output_tokens": 65_536,
        "input_price_per_mtok": 1.25,
        "output_price_per_mtok": 10,
        "supports_reasoning_effort": True,
        "description": "Most capable Gemini model with thinking",
    },
    "gemini-2.5-flash": {
        "context_window": 1_000_000,
        "max_output_tokens": 65_536,
        "input_price_per_mtok": 0.15,
        "output_price_per_mtok": 0.60,
        "supports_reasoning_effort": True,
        "description": "Fast, cost-efficient Gemini model",
    },
    "gemini-2.0-flash": {
        "context_window": 1_000_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 0.10,
        "output_price_per_mtok": 0.40,
        "supports_reasoning_effort": False,
        "description": "Previous generation fast model",
    },
    # DeepSeek Models
    "deepseek-chat": {
        "context_window": 64_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 0.14,
        "output_price_per_mtok": 0.28,
        "supports_reasoning_effort": False,
        "description": "DeepSeek V3 chat model",
    },
    "deepseek-reasoner": {
        "context_window": 64_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 0.55,
        "output_price_per_mtok": 2.19,
        "supports_reasoning_effort": False,
        "description": "DeepSeek R1 reasoning model",
    },
    # Groq Models (fast inference)
    "llama-3.3-70b-versatile": {
        "context_window": 128_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.59,
        "output_price_per_mtok": 0.79,
        "supports_reasoning_effort": False,
        "description": "Llama 3.3 70B on Groq LPU - fastest inference",
    },
    "llama-3.1-8b-instant": {
        "context_window": 128_000,
        "max_output_tokens": 8_192,
        "input_price_per_mtok": 0.05,
        "output_price_per_mtok": 0.08,
        "supports_reasoning_effort": False,
        "description": "Llama 3.1 8B on Groq - ultra fast",
    },
    # Mistral Models
    "mistral-large-latest": {
        "context_window": 128_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 2,
        "output_price_per_mtok": 6,
        "supports_reasoning_effort": False,
        "description": "Mistral flagship model",
    },
    "codestral-latest": {
        "context_window": 256_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.30,
        "output_price_per_mtok": 0.90,
        "supports_reasoning_effort": False,
        "description": "Mistral code-specialized model",
    },
    # xAI Models
    "grok-3": {
        "context_window": 131_072,
        "max_output_tokens": 131_072,
        "input_price_per_mtok": 3,
        "output_price_per_mtok": 15,
        "supports_reasoning_effort": False,
        "description": "xAI Grok 3 - latest model",
    },
    "grok-3-mini": {
        "context_window": 131_072,
        "max_output_tokens": 131_072,
        "input_price_per_mtok": 0.30,
        "output_price_per_mtok": 0.50,
        "supports_reasoning_effort": True,
        "description": "xAI Grok 3 Mini - fast reasoning",
    },
    # Meta Llama Models
    "llama-4-maverick": {
        "context_window": 1_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.30,
        "output_price_per_mtok": 0.90,
        "supports_reasoning_effort": False,
        "description": "Meta Llama 4 Maverick - 17B active parameters",
    },
    "llama-4-scout": {
        "context_window": 10_000_000,
        "max_output_tokens": 32_768,
        "input_price_per_mtok": 0.18,
        "output_price_per_mtok": 0.35,
        "supports_reasoning_effort": False,
        "description": "Meta Llama 4 Scout - 10M context window",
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
    "groq": ProviderPreset("groq", "openai_compat", "Groq (LPU inference)", base_url="https://api.groq.com/openai/v1", api_key_env="GROQ_API_KEY", api_key_config="groq_key", model_config="groq_model"),
    "together": ProviderPreset("together", "openai_compat", "Together AI", base_url="https://api.together.xyz/v1", api_key_env="TOGETHER_API_KEY", api_key_config="together_key", model_config="together_model"),
    "fireworks": ProviderPreset("fireworks", "openai_compat", "Fireworks AI", base_url="https://api.fireworks.ai/inference/v1", api_key_env="FIREWORKS_API_KEY", api_key_config="fireworks_key", model_config="fireworks_model"),
    "deepinfra": ProviderPreset("deepinfra", "openai_compat", "DeepInfra", base_url="https://api.deepinfra.com/v1/openai", api_key_env="DEEPINFRA_API_KEY", api_key_config="deepinfra_key", model_config="deepinfra_model"),
    "openrouter": ProviderPreset("openrouter", "openai_compat", "OpenRouter", base_url="https://openrouter.ai/api/v1", api_key_env="OPENROUTER_API_KEY", api_key_config="openrouter_key", model_config="openrouter_model"),
    "cerebras": ProviderPreset("cerebras", "openai_compat", "Cerebras", base_url="https://api.cerebras.ai/v1", api_key_env="CEREBRAS_API_KEY", api_key_config="cerebras_key", model_config="cerebras_model"),
    "sambanova": ProviderPreset("sambanova", "openai_compat", "SambaNova", base_url="https://api.sambanova.ai/v1", api_key_env="SAMBANOVA_API_KEY", api_key_config="sambanova_key", model_config="sambanova_model"),
    "azure": ProviderPreset("azure", "openai_compat", "Azure OpenAI", base_url="", api_key_env="AZURE_OPENAI_API_KEY", api_key_config="azure_key", model_config="azure_model"),
    "perplexity": ProviderPreset("perplexity", "openai_compat", "Perplexity (Sonar)", base_url="https://api.perplexity.ai", api_key_env="PERPLEXITY_API_KEY", api_key_config="perplexity_key", model_config="perplexity_model"),
    "ai21": ProviderPreset("ai21", "openai_compat", "AI21 Labs (Jamba)", base_url="https://api.ai21.com/studio/v1", api_key_env="AI21_API_KEY", api_key_config="ai21_key", model_config="ai21_model"),
    "cohere": ProviderPreset("cohere", "openai_compat", "Cohere", base_url="https://api.cohere.ai/compatibility/v1", api_key_env="COHERE_API_KEY", api_key_config="cohere_key", model_config="cohere_model"),
    "huggingface": ProviderPreset("huggingface", "openai_compat", "Hugging Face Inference", base_url="https://router.huggingface.co/v1", api_key_env="HF_TOKEN", api_key_config="huggingface_key", model_config="huggingface_model"),
    "bedrock": ProviderPreset("bedrock", "openai_compat", "AWS Bedrock (OpenAI-compatible)", api_key_env="AWS_BEARER_TOKEN_BEDROCK", api_key_config="bedrock_key", model_config="bedrock_model"),
    "chutes": ProviderPreset("chutes", "openai_compat", "Chutes.ai", base_url="https://llm.chutes.ai/v1", api_key_env="CHUTES_API_KEY", api_key_config="chutes_key", model_config="chutes_model"),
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


def get_model_discovery_message(provider: str, base_url: str = "") -> str:
    if provider != "bedrock":
        return ""
    if not base_url:
        return "Set a region-specific Bedrock base URL before discovering models."
    if "bedrock-runtime." in base_url.lower():
        return "Bedrock Runtime does not expose the OpenAI-compatible /models endpoint. Set a model manually or use a Bedrock Mantle endpoint."
    return ""


def _safe_json(response: Any) -> Dict:
    """Parse a provider response body as JSON, preserving HTTP status on failure.

    Gateways frequently answer 5xx with an HTML/plain error page. `.json()`
    then raises JSONDecodeError that carries no status, which the fallback
    classifier can't recognize as retryable — turning transient gateway errors
    into hard failures. This surfaces them as HTTPError with a status.
    """
    try:
        return response.json()
    except ValueError as exc:
        raise requests.HTTPError(
            f"{response.status_code} Server Error: non-JSON response body from provider"
            f" ({type(exc).__name__}: {exc})",
            response=response,
        ) from exc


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
    reasoning_model = provider_type == "openai" and bool(re.match(r"^(o\d|gpt-5|reasoning)", str(model or ""), re.I))
    payload: Dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }
    if reasoning_model:
        payload["max_completion_tokens"] = max_tokens
    else:
        payload["temperature"] = 0.3
        payload["max_tokens"] = max_tokens
    if reasoning_effort and provider_type == "openai":
        payload["reasoning_effort"] = reasoning_effort
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    response = requests.post(url, headers=headers, json=payload, timeout=timeout)
    response.raise_for_status()
    return _safe_json(response)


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
    return _safe_json(response)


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
    return _safe_json(response)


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
    return _safe_json(response)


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
    return _safe_json(response)


def list_models_openai_compat(base_url: str, api_key: str, timeout: int = 10) -> list[str]:
    if not base_url:
        raise ValueError("base_url is required to list models")
    url = base_url.rstrip("/") + "/models"
    headers: Dict[str, str] = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    response = requests.get(url, headers=headers, timeout=timeout)
    response.raise_for_status()
    data = _safe_json(response)
    items = data.get("data", [])
    return [str(m["id"]) for m in items if m.get("id")]


def list_models_ollama(host: str, timeout: int = 10) -> list[str]:
    if not host:
        raise ValueError("host is required to list Ollama models")
    url = host.rstrip("/") + "/api/tags"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = _safe_json(response)
    return [str(m["name"]) for m in data.get("models", []) if m.get("name")]


def list_models_lmstudio(host: str, timeout: int = 10) -> list[str]:
    if not host:
        raise ValueError("host is required to list LM Studio models")
    url = host.rstrip("/") + "/api/v1/models"
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    data = _safe_json(response)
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
