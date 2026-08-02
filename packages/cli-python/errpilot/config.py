from __future__ import annotations

import ast
import os
import re
import tempfile
from typing import Any, Dict, Optional

from platformdirs import user_config_path

try:  # Python 3.11+
    import tomllib as _toml_reader  # type: ignore[attr-defined]
except ModuleNotFoundError:  # Python 3.10 and older
    try:
        import tomli as _toml_reader  # type: ignore[no-redef]
    except ModuleNotFoundError:
        _toml_reader = None  # type: ignore[assignment]

DEFAULTS: Dict[str, Any] = {
    "provider": "ollama",
    "provider_fallbacks": [],
    "provider_auto_fallback": True,
    "model": "",
    "ollama_host": "http://localhost:11434",
    "lmstudio_host": "http://localhost:1234",
    "ollama_model": "mistral",
    "lmstudio_model": "",
    "openai_key": "",
    "openai_model": "gpt-5.5",
    "reasoning_effort": "medium",
    "max_output_tokens": 8192,
    "anthropic_key": "",
    "anthropic_model": "",
    "google_key": "",
    "google_model": "",
    "mistral_key": "",
    "mistral_model": "",
    "alibaba_key": "",
    "alibaba_model": "",
    "kimi_key": "",
    "kimi_model": "",
    "minimax_key": "",
    "minimax_model": "",
    "deepseek_key": "",
    "deepseek_model": "",
    "xai_key": "",
    "xai_model": "",
    "zai_key": "",
    "zai_model": "",
    "nvidia_key": "",
    "nvidia_model": "",
    "llama_key": "",
    "llama_model": "",
    "meta_model": "",
    "nemotron_model": "",
    "compat_key": "",
    "compat_model": "",
    "openai_compatible_key": "",
    "openai_compatible_model": "",
    "cache": True,
    "cache_ttl_hours": 48,
    "confidence_calibrate": True,
    "redact": True,
    "redact_emails": False,
    "theme": "neon",
    "telemetry": False,
    "telemetry_endpoint": "",
    "telemetry_environment": "auto",
    "telemetry_timeout_ms": 2000,
    "telemetry_sample_rate": 1.0,
    "telemetry_max_payload_bytes": 24000,
    "custom_themes": {},
    "custom_themes_only": False,
    "mcp_enabled": False,
    "mcp_server_configs": [],
    "mcp_servers": [],
    "mcp_timeout_ms": 3500,
    "mcp_max_context_chars": 5000,
    "mcp_environment": "auto",
    "mcp_max_calls": 3,
    "mcp_custom_paths": [],
    "rag_enabled": False,
    "rag_top_k": 4,
    "rag_max_chars": 3500,
    "rag_environment": "auto",
    "rag_auto_build": True,
    "rag_paths": ["docs", "README.md", "runbooks"],
    "rag_custom_paths": [],
    "triage_enabled": False,
    "triage_environment": "auto",
    "triage_profile": "auto",
    "request_timeout": 30,
    "request_retries": 1,
    "retry_backoff": 0.4,
    "skills_enabled": True,
    "skills_environment": "auto",
    "skills_custom_paths": [],
    "skills_max_selected": 4,
    "skills_context_max_chars": 5200,
    "memory_enabled": True,
    "memory_top_k": 5,
    "memory_max_chars": 2400,
    "memory_environment": "auto",
    "memory_custom_paths": [],
    "memory_max_entries": 1200,
    "prompt_top_k": 4,
    "prompt_max_chars": 2800,
    "prompt_environment": "auto",
    "prompt_custom_paths": [],
    "team_memory_enabled": True,
    "runtime_slo_target": 99.9,
    "runtime_slo_window_hours": 24,
    "patch_preview_verify_command": "",
    "patch_preview_verify_timeout": 300,
    "policy_enabled": True,
    "policy_max_line_length": 140,
    "self_heal_max_attempts": 3,
    "self_heal_validate_command": "",
    "self_heal_enabled": False,
    "stream_diff_intelligence": False,
    "fix_safety_high_threshold": 75,
    "fix_safety_medium_threshold": 50,
    "signature_cache_max": 128,
    "signature_history_max": 256,
    "signature_cache_persist": False,
    "debug": False,
    "security": False,
    "compact": False,
    "highlight": True,
    "status_animation_enabled": True,
    "status_animation_ms": 600,
    "update_dot_fade_ms": 4000,
    "update_dot_pulse_enabled": True,
    "update_dot_colors": {},
    "terminal_capture": False,
    "terminal_capture_max_chars": 12000,
    "terminal_auto_summary": False,
    "terminal_auto_cooldown_ms": 3000,
    "terminal_auto_notify": False,
    "pilot_ai_group_enabled": True,
    "pilot_semantic_merge_threshold": 0.74,
    "pilot_semantic_lexical_threshold": 0.62,
    "pilot_semantic_embedding_threshold": 0.84,
    "pilot_provider_embeddings": False,
    "pilot_embedding_model": "",
    "pilot_embedding_cache_ttl_hours": 24,
    "pilot_embedding_cache_max": 400,
    "autopatch_policy": "balanced",
    "autopatch_max_lines": 0,
    "autopatch_max_attempts": 0,
    "autopatch_min_confidence": -1,
}

CONFIG_DIR = user_config_path("errpilot")
CONFIG_FILE = CONFIG_DIR / "config.toml"

_cache: Optional[Dict[str, Any]] = None

AUTO_FALLBACK_ORDER = [
    "ollama",
    "lmstudio",
    "openai",
    "anthropic",
    "google",
    "mistral",
    "deepseek",
    "xai",
    "zai",
    "alibaba",
    "kimi",
    "minimax",
    "nvidia",
    "meta-llama",
    "meta",
    "nemotron",
    "openai-compatible",
    "compat",
]

PROVIDER_MODEL_KEYS: Dict[str, str] = {
    "ollama": "ollama_model",
    "lmstudio": "lmstudio_model",
    "openai": "openai_model",
    "anthropic": "anthropic_model",
    "google": "google_model",
    "mistral": "mistral_model",
    "alibaba": "alibaba_model",
    "kimi": "kimi_model",
    "minimax": "minimax_model",
    "deepseek": "deepseek_model",
    "xai": "xai_model",
    "zai": "zai_model",
    "nvidia": "nvidia_model",
    "meta-llama": "llama_model",
    "meta": "meta_model",
    "nemotron": "nemotron_model",
    "openai-compatible": "openai_compatible_model",
    "compat": "compat_model",
}


def _parse_basic_toml(text: str) -> Dict[str, Any]:
    parsed: Dict[str, Any] = {}
    lines = text.splitlines()
    idx = 0
    while idx < len(lines):
        line = lines[idx].strip()
        if not line or line.startswith("#") or line.startswith("["):
            idx += 1
            continue
        if "=" not in line:
            idx += 1
            continue
        key, raw_value = line.split("=", 1)
        key = key.strip()
        value = raw_value.strip()
        if not key:
            idx += 1
            continue
        if (value.startswith("[") and not value.endswith("]")) or (value.startswith("{") and not value.endswith("}")):
            balance = (
                value.count("[") - value.count("]") + value.count("{") - value.count("}")
            )
            while balance > 0 and idx + 1 < len(lines):
                idx += 1
                cont = lines[idx].strip()
                value = f"{value} {cont}"
                balance += cont.count("[") - cont.count("]") + cont.count("{") - cont.count("}")
        if value.lower() == "true":
            parsed[key] = True
            idx += 1
            continue
        if value.lower() == "false":
            parsed[key] = False
            idx += 1
            continue
        normalized = re.sub(r"\btrue\b", "True", value, flags=re.IGNORECASE)
        normalized = re.sub(r"\bfalse\b", "False", normalized, flags=re.IGNORECASE)
        normalized = re.sub(r"\bnull\b", "None", normalized, flags=re.IGNORECASE)
        try:
            parsed[key] = ast.literal_eval(normalized)
        except Exception:
            parsed[key] = value.strip("\"'")
        idx += 1
    return parsed


def _toml_escape_string(s: str) -> str:
    s = s.replace("\\", "\\\\")
    s = s.replace('"', '\\"')
    s = s.replace("\n", "\\n")
    s = s.replace("\t", "\\t")
    return s


def _toml_serialize_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return '""'
    if isinstance(value, str):
        return f'"{_toml_escape_string(value)}"'
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return str(value)
    if isinstance(value, list):
        items = [_toml_serialize_value(item) for item in value]
        return "[" + ", ".join(items) + "]"
    if isinstance(value, dict):
        if not value:
            return "{}"
        items = []
        for k, v in value.items():
            items.append(f"{k} = {_toml_serialize_value(v)}")
        return "{ " + ", ".join(items) + " }"
    return _toml_escape_string(str(value))


def _load() -> Dict[str, Any]:
    global _cache
    if _cache is not None:
        return _cache
    if not CONFIG_FILE.exists():
        _cache = DEFAULTS.copy()
        return _cache
    data: Dict[str, Any] = {}
    try:
        raw = CONFIG_FILE.read_text()
        if _toml_reader is not None:
            data = _toml_reader.loads(raw)
        else:
            data = _parse_basic_toml(raw)
    except Exception:
        data = {}
    merged = DEFAULTS.copy()
    merged.update(data)
    _cache = merged
    return _cache


def _invalidate_cache() -> None:
    global _cache
    _cache = None


def _atomic_write_config(text: str) -> None:
    """Atomically persist config with owner-only permissions.

    API keys live in this file; a non-atomic truncate-then-write leaves the
    config corruptable on crash and world-readable under a loose umask.
    """
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix="config-", suffix=".toml", dir=str(CONFIG_DIR))
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, CONFIG_FILE)
        try:
            os.chmod(CONFIG_FILE, 0o600)
        except OSError:
            pass
    except BaseException:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise
    finally:
        if os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


def _save(data: Dict[str, Any]) -> None:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        import tomli_w

        _atomic_write_config(tomli_w.dumps(data))
        _invalidate_cache()
        return
    except Exception:
        pass
    lines = []
    for key, value in data.items():
        lines.append(f"{key} = {_toml_serialize_value(value)}")
    _atomic_write_config("\n".join(lines) + "\n")
    _invalidate_cache()


def get_config(key: str, default: Any = None) -> Any:
    return _load().get(key, default)


def set_config(key: str, value: Any) -> None:
    data = _load()
    data[key] = value
    _save(data)


def delete_config(key: str) -> None:
    data = _load()
    data.pop(key, None)
    _save(data)


def get_all_config() -> Dict[str, Any]:
    return _load()


def reset_config() -> None:
    _save(DEFAULTS.copy())


def get_effective_model(provider: Optional[str] = None) -> str:
    active_provider = provider or get_config("provider", "ollama")
    model_override = get_config("model", "")
    if model_override:
        return model_override
    model_key = PROVIDER_MODEL_KEYS.get(active_provider, "")
    if model_key:
        return get_config(model_key, "")
    return ""


def parse_boolean_like(value: Any, fallback: bool = False) -> bool:
    if value is None:
        return fallback
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value != 0
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in ("1", "true", "yes", "on"):
            return True
        if normalized in ("0", "false", "no", "off"):
            return False
    return fallback


def parse_provider_fallback_input(input_val: Any) -> list:
    if isinstance(input_val, list):
        result = []
        for item in input_val:
            result.extend(str(item or "").split(","))
        return [s.strip() for s in result if s.strip()]
    if isinstance(input_val, str):
        normalized = input_val.strip()
        if not normalized:
            return []
        return [s.strip() for s in normalized.split(",") if s.strip()]
    return []
