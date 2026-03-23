from __future__ import annotations

import os
import time
from typing import Any, Dict

from .cache import build_cache_key, get_cached_response, set_cached_response
from .confidence import estimate_confidence, build_search_suggestion
from .confidence_calibration import calibrate_confidence
from .config import get_config
from .detector import detect_language
from .formatter import parse_structured_response
from .prompt import build_prompt, build_fix_prompt, PROMPT_VERSION, FIX_PROMPT_VERSION, build_prompt_runtime_context
from .plugins import run_plugin
from .metrics import record_provider_metric, record_command_metric
from .providers import (
    get_preset,
    query_openai_compat,
    query_anthropic,
    query_google,
    query_ollama,
    query_lmstudio,
)
from .redact import redact_text
from .telemetry import send_telemetry
from .provider_contract import validate_and_normalize_provider_response
from .skills import build_skills_context
from .rag import build_rag_context
from .memory import build_memory_context
from .mcp import build_mcp_context
from .triage import run_multi_agent_triage
from .syntax_checkers import collect_syntax_diagnostics, build_syntax_diagnostics_context


def resolve_provider_config(provider: str | None, model: str | None, base_url: str | None, api_key: str | None, allow_missing: bool = False):
    provider = provider or get_config("provider")
    preset = get_preset(provider)
    if not preset:
        raise ValueError(f"Unknown provider: {provider}")
    cfg = {
        "provider": provider,
        "type": preset.type,
        "base_url": base_url or preset.base_url,
        "api_key": api_key or (os.getenv(preset.api_key_env) if preset.api_key_env else None) or get_config(preset.api_key_config) if preset.api_key_config else None,
        "model": model or get_config(preset.model_config) or get_config("model"),
        "host": None,
        "api_key_env": preset.api_key_env,
    }
    if preset.type == "ollama":
        cfg["host"] = get_config("ollama_host")
        if not cfg["model"]:
            cfg["model"] = get_config("ollama_model")
    if preset.type == "lmstudio":
        cfg["host"] = get_config("lmstudio_host")
        if not cfg["model"]:
            cfg["model"] = get_config("lmstudio_model")
    if not allow_missing:
        if preset.type not in ("ollama", "lmstudio"):
            if not cfg.get("api_key"):
                raise ValueError(f"API key is required for provider '{provider}'.")
        if not cfg.get("model"):
            raise ValueError(f"Model is required for provider '{provider}'.")
    return cfg


def _normalize_response(text: str, stats: Dict[str, Any]) -> Dict[str, Any]:
    return {"text": text or "", "stats": stats or {}}

class ProviderError(Exception):
    def __init__(self, message: str, provider: str, base_url: str | None = None, retryable: bool = False):
        super().__init__(message)
        self.provider = provider
        self.base_url = base_url
        self.retryable = retryable

    def __str__(self) -> str:
        host = f" ({self.base_url})" if self.base_url else ""
        return f"{self.provider} request failed{host}: {super().__str__()}"


def query_provider(cfg: Dict[str, Any], prompt: Dict[str, str], timeout: float, retries: int, backoff: float) -> Dict[str, Any]:
    attempt = 0
    last_error: Exception | None = None
    while attempt <= retries:
        start = time.monotonic()
        try:
            if cfg["type"] == "ollama":
                data = query_ollama(cfg["host"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout)
                text = data.get("message", {}).get("content", "")
                stats = {
                    "usage": {
                        "promptTokens": data.get("prompt_eval_count"),
                        "completionTokens": data.get("eval_count"),
                        "totalTokens": (data.get("prompt_eval_count") or 0) + (data.get("eval_count") or 0),
                    },
                    "performance": {
                        "tokensPerSecond": None,
                    },
                }
                stats["request"] = {
                    "attempts": attempt + 1,
                    "timeout": timeout,
                    "durationMs": int((time.monotonic() - start) * 1000),
                }
                return _normalize_response(text, stats)

            if cfg["type"] == "lmstudio":
                data = query_lmstudio(cfg["host"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout)
                text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                usage = data.get("usage", {})
                stats = {
                    "usage": {
                        "promptTokens": usage.get("prompt_tokens") or usage.get("input_tokens"),
                        "completionTokens": usage.get("completion_tokens") or usage.get("output_tokens"),
                        "totalTokens": usage.get("total_tokens"),
                    }
                }
                stats["request"] = {
                    "attempts": attempt + 1,
                    "timeout": timeout,
                    "durationMs": int((time.monotonic() - start) * 1000),
                }
                return _normalize_response(text, stats)

            if cfg["type"] == "anthropic":
                data = query_anthropic(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout)
                text = data.get("content", [{}])[0].get("text", "")
                usage = data.get("usage", {})
                stats = {
                    "usage": {
                        "promptTokens": usage.get("input_tokens"),
                        "completionTokens": usage.get("output_tokens"),
                        "totalTokens": (usage.get("input_tokens") or 0) + (usage.get("output_tokens") or 0),
                    }
                }
                stats["request"] = {
                    "attempts": attempt + 1,
                    "timeout": timeout,
                    "durationMs": int((time.monotonic() - start) * 1000),
                }
                return _normalize_response(text, stats)

            if cfg["type"] == "google":
                data = query_google(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout)
                text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "")
                usage = data.get("usageMetadata", {})
                stats = {
                    "usage": {
                        "promptTokens": usage.get("promptTokenCount"),
                        "completionTokens": usage.get("candidatesTokenCount"),
                        "totalTokens": usage.get("totalTokenCount"),
                    }
                }
                stats["request"] = {
                    "attempts": attempt + 1,
                    "timeout": timeout,
                    "durationMs": int((time.monotonic() - start) * 1000),
                }
                return _normalize_response(text, stats)

            data = query_openai_compat(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout)
            text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
            usage = data.get("usage", {})
            stats = {
                "usage": {
                    "promptTokens": usage.get("prompt_tokens") or usage.get("input_tokens"),
                    "completionTokens": usage.get("completion_tokens") or usage.get("output_tokens"),
                    "totalTokens": usage.get("total_tokens"),
                }
            }
            stats["request"] = {
                "attempts": attempt + 1,
                "timeout": timeout,
                "durationMs": int((time.monotonic() - start) * 1000),
            }
            return _normalize_response(text, stats)
        except Exception as exc:
            last_error = exc
            if attempt < retries:
                time.sleep(backoff * (2 ** attempt))
                attempt += 1
                continue
            raise ProviderError(str(exc), cfg["provider"], cfg.get("base_url"), retryable=False)
    raise ProviderError(str(last_error) if last_error else "Unknown error", cfg["provider"], cfg.get("base_url"))
    raise ProviderError("Unknown provider type", cfg["provider"], cfg.get("base_url"))


def analyze_error_detailed(error_text: str, options: Dict[str, Any]) -> Dict[str, Any]:
    started_at = time.time()
    trimmed = error_text.strip()
    if not trimmed:
        raise ValueError("No error message provided.")

    redact_enabled = options.get("redact", get_config("redact"))
    redact_emails = options.get("redact_emails", options.get("redactEmails", get_config("redact_emails")))
    red = redact_text(
        trimmed,
        redact_emails=bool(redact_emails),
        redact_enabled=bool(redact_enabled),
        record=True,
        command="analyze",
        mode="analyze",
        source=str(options.get("redact_source") or "cli-python"),
    )
    redacted = red["redacted"]
    redacted_count = red["redacted_count"]
    redaction_changed = bool(red.get("changed"))
    redaction_rule_hits = dict(red.get("rule_hits") or {})

    detection = detect_language(redacted)
    hint = options.get("language_hint")
    if isinstance(hint, dict) and hint.get("language"):
        detection = hint
    syntax_diagnostics = collect_syntax_diagnostics(
        redacted,
        cwd=os.getcwd(),
        language_hint=str(detection.get("language") or ""),
    )
    if detection.get("language") == "unknown" and str(syntax_diagnostics.get("language") or "") not in {"", "unknown"}:
        detection["language"] = str(syntax_diagnostics.get("language") or "unknown")
        detection["confidence"] = max(float(detection.get("confidence") or 0.0), 0.72)
    syntax_context = build_syntax_diagnostics_context(syntax_diagnostics)
    plugin_context = run_plugin(
        detection["language"],
        redacted,
        command="analyze",
        mode="analyze",
        source=str(options.get("plugin_source") or "cli-python"),
        record=True,
    )
    prompt_context = build_prompt_runtime_context(
        redacted,
        workspace_root=os.getcwd(),
        extra_text=options.get("extra_context") or "",
        mode="analyze",
        prompt_name=options.get("prompt_name") or options.get("prompt"),
        top_k=options.get("prompt_top_k"),
        max_chars=options.get("prompt_max_chars"),
        environment=options.get("prompt_env"),
        custom_paths=options.get("prompt_custom_paths"),
    )
    skills_context = build_skills_context(
        workspace_root=os.getcwd(),
        enabled=options.get("skills"),
        custom_paths=options.get("skills_custom_paths"),
        mode="analyze",
        environment=options.get("skills_env"),
        error_text=redacted,
    )
    rag_enabled = options.get("rag", options.get("rag_enabled", get_config("rag_enabled")))
    rag_context = build_rag_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(rag_enabled),
        top_k=options.get("rag_top_k"),
        max_chars=options.get("rag_max_chars"),
        mode="analyze",
        environment=options.get("rag_env"),
        custom_paths=options.get("rag_custom_paths"),
        auto_build=options.get("rag_auto_build"),
    ) if bool(rag_enabled) else {"text": "", "citations": [], "sources": [], "reason": "disabled"}
    memory_enabled = options.get("memory", options.get("memory_enabled", options.get("team_memory_enabled", get_config("memory_enabled"))))
    memory_context = build_memory_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(memory_enabled) if isinstance(memory_enabled, bool) else None,
        top_k=options.get("memory_top_k"),
        max_chars=options.get("memory_max_chars"),
        mode="analyze",
        environment=options.get("memory_env"),
        custom_paths=options.get("memory_custom_paths"),
    )
    mcp_enabled = options.get("mcp", options.get("mcp_enabled", get_config("mcp_enabled")))
    mcp_context = build_mcp_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(mcp_enabled) if isinstance(mcp_enabled, bool) else None,
        mode="analyze",
        environment=options.get("mcp_env"),
        custom_paths=options.get("mcp_custom_paths"),
        timeout_ms=options.get("mcp_timeout_ms"),
        max_context_chars=options.get("mcp_max_context_chars"),
        max_calls=options.get("mcp_max_calls"),
        servers=options.get("mcp_servers"),
    )
    combined_context = "\n\n".join([c for c in [plugin_context, prompt_context.get("text"), options.get("extra_context"), syntax_context, skills_context.get("text"), rag_context.get("text"), memory_context.get("text"), mcp_context.get("text")] if c])
    prompt = build_prompt(redacted, detection, plugin_context, combined_context)

    cfg = resolve_provider_config(options.get("provider"), options.get("model"), options.get("base_url"), options.get("api_key"))
    cache_enabled = options.get("cache", get_config("cache"))
    ttl_hours = options.get("cache_ttl_hours", get_config("cache_ttl_hours"))
    timeout_raw = options.get("timeout")
    retries_raw = options.get("retries")
    backoff_raw = options.get("retry_backoff")
    timeout = float(timeout_raw if timeout_raw is not None else (get_config("request_timeout") or 30))
    retries = int(retries_raw if retries_raw is not None else (get_config("request_retries") or 0))
    backoff = float(backoff_raw if backoff_raw is not None else (get_config("retry_backoff") or 0.2))
    backoff_raw = options.get("retry_backoff")
    timeout = float(timeout_raw if timeout_raw is not None else (get_config("request_timeout") or 30))
    retries = int(retries_raw if retries_raw is not None else (get_config("request_retries") or 0))
    backoff = float(backoff_raw if backoff_raw is not None else (get_config("retry_backoff") or 0.2))
    ttl_seconds = int(ttl_hours * 3600) if ttl_hours else None

    cache_key = build_cache_key(cfg["provider"], cfg["model"], prompt["system"], prompt["user"], PROMPT_VERSION) if cache_enabled else None
    triage_enabled = options.get("multi_agent", options.get("triage", get_config("triage_enabled")))
    triage_environment = options.get("triage_env", options.get("triage_environment", get_config("triage_environment")))
    triage_profile = options.get("triage_profile", get_config("triage_profile"))
    cached = False
    response = None
    if cache_key and not triage_enabled:
        response = get_cached_response(cache_key, {
            "provider": cfg["provider"],
            "model": cfg["model"],
            "command": "analyze",
            "mode": "analyze",
            "source": "cli-python",
        })
        if response:
            cached = True

    if not response:
        if triage_enabled:
            triage = run_multi_agent_triage(
                error_text=redacted,
                detection=detection,
                context=combined_context or "",
                mode="analyze",
                query_provider=query_provider,
                provider_cfg=cfg,
                triage_environment=str(triage_environment or "auto"),
                triage_profile=str(triage_profile or "auto"),
                query_kwargs={
                    "timeout": timeout,
                    "retries": retries,
                    "backoff": backoff,
                },
            )
            response = {
                "text": triage.get("consensus", ""),
                "stats": {
                    "triage": triage.get("stats") or {},
                    "lanes": triage.get("lanes") or {},
                },
            }
        else:
            start = time.time()
            try:
                response = query_provider(cfg, prompt, timeout=timeout, retries=retries, backoff=backoff)
                record_provider_metric(cfg["provider"], cfg["model"], True, (time.time() - start) * 1000)
            except Exception:
                record_provider_metric(cfg["provider"], cfg["model"], False, (time.time() - start) * 1000)
                raise
            if cache_key:
                set_cached_response(cache_key, response, ttl_seconds, {
                    "provider": cfg["provider"],
                    "model": cfg["model"],
                    "command": "analyze",
                    "mode": "analyze",
                    "source": "cli-python",
                })

    normalized = validate_and_normalize_provider_response(response)
    text = normalized.get("text", "")
    stats = normalized.get("stats", {})
    stats["provider"] = cfg["provider"]
    stats["model"] = cfg["model"]
    stats.setdefault("request", {})
    stats["request"]["timeout"] = timeout
    stats["request"]["retries"] = retries
    if cached:
        stats.setdefault("cache", {})["hit"] = True
    stats["syntaxCheckerStatus"] = str(syntax_diagnostics.get("checker_status") or "Syntax checkers: none yet.")
    stats["syntaxIssueCount"] = len(syntax_diagnostics.get("issues") or [])
    if syntax_diagnostics.get("file_path"):
        stats["syntaxTargetFile"] = syntax_diagnostics.get("file_path")

    confidence = estimate_confidence(text)
    calibrate_enabled = options.get("calibrate_confidence")
    if calibrate_enabled is None:
        calibrate_enabled = bool(get_config("confidence_calibrate"))
    calibrated_confidence = confidence if not calibrate_enabled else calibrate_confidence(
        confidence,
        language=str(detection.get("language") or "unknown"),
        provider=str(cfg.get("provider") or "unknown"),
        model=str(cfg.get("model") or "unknown"),
        command="analyze",
    )
    search_suggestion = build_search_suggestion(trimmed, detection) if calibrated_confidence["level"] == "low" else None

    meta = {
        "provider": cfg["provider"],
        "model": cfg["model"],
        "language": detection["language"],
        "framework": detection.get("framework"),
        "confidence": detection.get("confidence"),
        "cached": cached,
        "redacted": redact_enabled,
        "redactedCount": redacted_count,
        "redactionChanged": redaction_changed,
        "redactionRuleHits": redaction_rule_hits,
        "promptVersion": PROMPT_VERSION,
        "stats": stats,
        "analysisConfidence": calibrated_confidence,
        "searchSuggestion": search_suggestion,
        "ragCitations": rag_context.get("citations") or [],
        "rag": {
            "enabled": bool(rag_enabled),
            "mode": rag_context.get("mode"),
            "environment": rag_context.get("environment"),
            "requestedEnvironment": rag_context.get("requested_environment"),
            "environmentReason": rag_context.get("environment_reason"),
            "reason": rag_context.get("reason"),
            "sources": rag_context.get("sources") or [],
        },
        "skills": {
            "enabled": skills_context.get("enabled"),
            "mode": skills_context.get("mode"),
            "environment": skills_context.get("environment"),
            "requestedEnvironment": skills_context.get("requested_environment"),
            "environmentReason": skills_context.get("environment_reason"),
            "selected": skills_context.get("selected_skills") or [],
            "sources": skills_context.get("sources") or [],
        },
        "prompts": {
            "enabled": prompt_context.get("enabled"),
            "mode": prompt_context.get("mode"),
            "environment": prompt_context.get("environment"),
            "requestedEnvironment": prompt_context.get("requested_environment"),
            "environmentReason": prompt_context.get("environment_reason"),
            "reason": prompt_context.get("reason"),
            "selected": prompt_context.get("matches") or [],
            "sources": prompt_context.get("sources") or [],
        },
        "triage": {
            **dict(stats.get("triage") or {}),
            "lanes": dict(stats.get("lanes") or {}),
        } if stats.get("triage") else None,
        "mcp": {
            "enabled": mcp_context.get("enabled"),
            "mode": mcp_context.get("mode"),
            "environment": mcp_context.get("environment"),
            "requestedEnvironment": mcp_context.get("requested_environment"),
            "environmentReason": mcp_context.get("environment_reason"),
            "reason": mcp_context.get("reason"),
            "selectedServers": mcp_context.get("selected_servers") or [],
            "sources": mcp_context.get("sources") or [],
            "calls": mcp_context.get("calls") or [],
            "errors": mcp_context.get("errors") or [],
        },
        "syntaxDiagnostics": {
            "handled": syntax_diagnostics.get("handled"),
            "reason": syntax_diagnostics.get("reason"),
            "language": syntax_diagnostics.get("language"),
            "filePath": syntax_diagnostics.get("file_path"),
            "checkerStatus": syntax_diagnostics.get("checker_status"),
            "issues": syntax_diagnostics.get("issues") or [],
            "runs": syntax_diagnostics.get("runs") or [],
        },
        "similarFixes": memory_context.get("matches") or [],
        "memory": {
            "enabled": memory_context.get("enabled"),
            "mode": memory_context.get("mode"),
            "environment": memory_context.get("environment"),
            "requestedEnvironment": memory_context.get("requested_environment"),
            "environmentReason": memory_context.get("environment_reason"),
            "reason": memory_context.get("reason"),
            "stats": memory_context.get("stats") or {"total": 0, "accepted": 0, "rejected": 0, "acceptanceRate": 0},
            "sources": memory_context.get("sources") or [],
        },
        "debug": {
            "provider": cfg["provider"],
            "model": cfg["model"],
            "baseUrl": cfg.get("base_url"),
            "cacheHit": cached,
            "request": stats.get("request", {}),
        },
    }

    sections = parse_structured_response(text)
    send_telemetry("analyze", {
        "command": "analyze",
        "mode": "analyze",
        "errorType": sections.get("error_detected"),
        "language": detection["language"],
        "provider": cfg["provider"],
        "model": cfg["model"],
        "confidence": calibrated_confidence["level"],
        "cached": cached,
        "ci": bool(options.get("ci")),
    }, {
        "enabled": options.get("telemetry"),
        "endpoint": options.get("telemetry_endpoint"),
        "environment": options.get("telemetry_env", options.get("telemetry_environment")),
        "timeout_ms": options.get("telemetry_timeout_ms"),
        "sample_rate": options.get("telemetry_sample_rate"),
        "max_payload_bytes": options.get("telemetry_max_payload_bytes"),
        "source": options.get("telemetry_source", "errpilot-python"),
    })
    record_command_metric("analyze", cfg["provider"], cfg["model"], bool(cached), (time.time() - started_at) * 1000)

    return {"raw": text, "meta": meta}


def analyze_fix_detailed(error_text: str, options: Dict[str, Any]) -> Dict[str, Any]:
    started_at = time.time()
    trimmed = error_text.strip()
    if not trimmed:
        raise ValueError("No error log provided.")

    redact_enabled = options.get("redact", get_config("redact"))
    redact_emails = options.get("redact_emails", options.get("redactEmails", get_config("redact_emails")))
    red = redact_text(
        trimmed,
        redact_emails=bool(redact_emails),
        redact_enabled=bool(redact_enabled),
        record=True,
        command="fix",
        mode="fix",
        source=str(options.get("redact_source") or "cli-python"),
    )
    redacted = red["redacted"]
    redacted_count = red["redacted_count"]
    redaction_changed = bool(red.get("changed"))
    redaction_rule_hits = dict(red.get("rule_hits") or {})

    detection = detect_language(redacted)
    hint = options.get("language_hint")
    if isinstance(hint, dict) and hint.get("language"):
        detection = hint
    syntax_diagnostics = collect_syntax_diagnostics(
        redacted,
        cwd=os.getcwd(),
        language_hint=str(detection.get("language") or ""),
    )
    if detection.get("language") == "unknown" and str(syntax_diagnostics.get("language") or "") not in {"", "unknown"}:
        detection["language"] = str(syntax_diagnostics.get("language") or "unknown")
        detection["confidence"] = max(float(detection.get("confidence") or 0.0), 0.72)
    syntax_context = build_syntax_diagnostics_context(syntax_diagnostics)
    plugin_context = run_plugin(
        detection["language"],
        redacted,
        command="fix",
        mode="fix",
        source=str(options.get("plugin_source") or "cli-python"),
        record=True,
    )
    prompt_context = build_prompt_runtime_context(
        redacted,
        workspace_root=os.getcwd(),
        extra_text=options.get("extra_context") or "",
        mode="fix",
        prompt_name=options.get("prompt_name") or options.get("prompt"),
        top_k=options.get("prompt_top_k"),
        max_chars=options.get("prompt_max_chars"),
        environment=options.get("prompt_env"),
        custom_paths=options.get("prompt_custom_paths"),
    )
    skills_context = build_skills_context(
        workspace_root=os.getcwd(),
        enabled=options.get("skills"),
        custom_paths=options.get("skills_custom_paths"),
        mode="fix",
        environment=options.get("skills_env"),
        error_text=redacted,
    )
    rag_enabled = options.get("rag", options.get("rag_enabled", get_config("rag_enabled")))
    rag_context = build_rag_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(rag_enabled),
        top_k=options.get("rag_top_k"),
        max_chars=options.get("rag_max_chars"),
        mode="fix",
        environment=options.get("rag_env"),
        custom_paths=options.get("rag_custom_paths"),
        auto_build=options.get("rag_auto_build"),
    ) if bool(rag_enabled) else {"text": "", "citations": [], "sources": [], "reason": "disabled"}
    memory_enabled = options.get("memory", options.get("memory_enabled", options.get("team_memory_enabled", get_config("memory_enabled"))))
    memory_context = build_memory_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(memory_enabled) if isinstance(memory_enabled, bool) else None,
        top_k=options.get("memory_top_k"),
        max_chars=options.get("memory_max_chars"),
        mode="fix",
        environment=options.get("memory_env"),
        custom_paths=options.get("memory_custom_paths"),
    )
    mcp_enabled = options.get("mcp", options.get("mcp_enabled", get_config("mcp_enabled")))
    mcp_context = build_mcp_context(
        redacted,
        workspace_root=os.getcwd(),
        enabled=bool(mcp_enabled) if isinstance(mcp_enabled, bool) else None,
        mode="fix",
        environment=options.get("mcp_env"),
        custom_paths=options.get("mcp_custom_paths"),
        timeout_ms=options.get("mcp_timeout_ms"),
        max_context_chars=options.get("mcp_max_context_chars"),
        max_calls=options.get("mcp_max_calls"),
        servers=options.get("mcp_servers"),
    )
    combined_context = "\n\n".join([c for c in [plugin_context, prompt_context.get("text"), options.get("extra_context"), syntax_context, skills_context.get("text"), rag_context.get("text"), memory_context.get("text"), mcp_context.get("text")] if c])
    prompt = build_fix_prompt(redacted, detection, plugin_context, combined_context)
    cfg = resolve_provider_config(options.get("provider"), options.get("model"), options.get("base_url"), options.get("api_key"))

    cache_enabled = options.get("cache", get_config("cache"))
    ttl_hours = options.get("cache_ttl_hours", get_config("cache_ttl_hours"))
    ttl_seconds = int(ttl_hours * 3600) if ttl_hours else None
    timeout_raw = options.get("timeout")
    retries_raw = options.get("retries")
    backoff_raw = options.get("retry_backoff")
    timeout = float(timeout_raw if timeout_raw is not None else (get_config("request_timeout") or 30))
    retries = int(retries_raw if retries_raw is not None else (get_config("request_retries") or 0))
    backoff = float(backoff_raw if backoff_raw is not None else (get_config("retry_backoff") or 0.2))
    cache_key = build_cache_key(cfg["provider"], cfg["model"], prompt["system"], prompt["user"], FIX_PROMPT_VERSION) if cache_enabled else None
    triage_enabled = options.get("multi_agent", options.get("triage", get_config("triage_enabled")))
    triage_environment = options.get("triage_env", options.get("triage_environment", get_config("triage_environment")))
    triage_profile = options.get("triage_profile", get_config("triage_profile"))

    cached = False
    response = None
    if cache_key and not triage_enabled:
        response = get_cached_response(cache_key, {
            "provider": cfg["provider"],
            "model": cfg["model"],
            "command": "fix",
            "mode": "fix",
            "source": "cli-python",
        })
        if response:
            cached = True

    if not response:
        if triage_enabled:
            triage = run_multi_agent_triage(
                error_text=redacted,
                detection=detection,
                context=combined_context or "",
                mode="fix",
                query_provider=query_provider,
                provider_cfg=cfg,
                triage_environment=str(triage_environment or "auto"),
                triage_profile=str(triage_profile or "auto"),
                query_kwargs={
                    "timeout": timeout,
                    "retries": retries,
                    "backoff": backoff,
                },
            )
            response = {
                "text": triage.get("consensus", ""),
                "stats": {
                    "triage": triage.get("stats") or {},
                    "lanes": triage.get("lanes") or {},
                },
            }
        else:
            start = time.time()
            try:
                response = query_provider(cfg, prompt, timeout=timeout, retries=retries, backoff=backoff)
                record_provider_metric(cfg["provider"], cfg["model"], True, (time.time() - start) * 1000)
            except Exception:
                record_provider_metric(cfg["provider"], cfg["model"], False, (time.time() - start) * 1000)
                raise
            if cache_key:
                set_cached_response(cache_key, response, ttl_seconds, {
                    "provider": cfg["provider"],
                    "model": cfg["model"],
                    "command": "fix",
                    "mode": "fix",
                    "source": "cli-python",
                })

    normalized = validate_and_normalize_provider_response(response)
    text = normalized.get("text", "")
    stats = normalized.get("stats", {})
    stats["provider"] = cfg["provider"]
    stats["model"] = cfg["model"]
    stats.setdefault("request", {})
    stats["request"]["timeout"] = timeout
    stats["request"]["retries"] = retries
    if cached:
        stats.setdefault("cache", {})["hit"] = True
    stats["syntaxCheckerStatus"] = str(syntax_diagnostics.get("checker_status") or "Syntax checkers: none yet.")
    stats["syntaxIssueCount"] = len(syntax_diagnostics.get("issues") or [])
    if syntax_diagnostics.get("file_path"):
        stats["syntaxTargetFile"] = syntax_diagnostics.get("file_path")

    confidence = estimate_confidence(text)
    calibrate_enabled = options.get("calibrate_confidence")
    if calibrate_enabled is None:
        calibrate_enabled = bool(get_config("confidence_calibrate"))
    calibrated_confidence = confidence if not calibrate_enabled else calibrate_confidence(
        confidence,
        language=str(detection.get("language") or "unknown"),
        provider=str(cfg.get("provider") or "unknown"),
        model=str(cfg.get("model") or "unknown"),
        command="fix",
    )
    search_suggestion = build_search_suggestion(trimmed, detection) if calibrated_confidence["level"] == "low" else None

    meta = {
        "provider": cfg["provider"],
        "model": cfg["model"],
        "language": detection["language"],
        "framework": detection.get("framework"),
        "confidence": detection.get("confidence"),
        "cached": cached,
        "redacted": redact_enabled,
        "redactedCount": redacted_count,
        "redactionChanged": redaction_changed,
        "redactionRuleHits": redaction_rule_hits,
        "promptVersion": FIX_PROMPT_VERSION,
        "stats": stats,
        "analysisConfidence": calibrated_confidence,
        "searchSuggestion": search_suggestion,
        "ragCitations": rag_context.get("citations") or [],
        "rag": {
            "enabled": bool(rag_enabled),
            "mode": rag_context.get("mode"),
            "environment": rag_context.get("environment"),
            "requestedEnvironment": rag_context.get("requested_environment"),
            "environmentReason": rag_context.get("environment_reason"),
            "reason": rag_context.get("reason"),
            "sources": rag_context.get("sources") or [],
        },
        "skills": {
            "enabled": skills_context.get("enabled"),
            "mode": skills_context.get("mode"),
            "environment": skills_context.get("environment"),
            "requestedEnvironment": skills_context.get("requested_environment"),
            "environmentReason": skills_context.get("environment_reason"),
            "selected": skills_context.get("selected_skills") or [],
            "sources": skills_context.get("sources") or [],
        },
        "prompts": {
            "enabled": prompt_context.get("enabled"),
            "mode": prompt_context.get("mode"),
            "environment": prompt_context.get("environment"),
            "requestedEnvironment": prompt_context.get("requested_environment"),
            "environmentReason": prompt_context.get("environment_reason"),
            "reason": prompt_context.get("reason"),
            "selected": prompt_context.get("matches") or [],
            "sources": prompt_context.get("sources") or [],
        },
        "triage": {
            **dict(stats.get("triage") or {}),
            "lanes": dict(stats.get("lanes") or {}),
        } if stats.get("triage") else None,
        "mcp": {
            "enabled": mcp_context.get("enabled"),
            "mode": mcp_context.get("mode"),
            "environment": mcp_context.get("environment"),
            "requestedEnvironment": mcp_context.get("requested_environment"),
            "environmentReason": mcp_context.get("environment_reason"),
            "reason": mcp_context.get("reason"),
            "selectedServers": mcp_context.get("selected_servers") or [],
            "sources": mcp_context.get("sources") or [],
            "calls": mcp_context.get("calls") or [],
            "errors": mcp_context.get("errors") or [],
        },
        "syntaxDiagnostics": {
            "handled": syntax_diagnostics.get("handled"),
            "reason": syntax_diagnostics.get("reason"),
            "language": syntax_diagnostics.get("language"),
            "filePath": syntax_diagnostics.get("file_path"),
            "checkerStatus": syntax_diagnostics.get("checker_status"),
            "issues": syntax_diagnostics.get("issues") or [],
            "runs": syntax_diagnostics.get("runs") or [],
        },
        "similarFixes": memory_context.get("matches") or [],
        "memory": {
            "enabled": memory_context.get("enabled"),
            "mode": memory_context.get("mode"),
            "environment": memory_context.get("environment"),
            "requestedEnvironment": memory_context.get("requested_environment"),
            "environmentReason": memory_context.get("environment_reason"),
            "reason": memory_context.get("reason"),
            "stats": memory_context.get("stats") or {"total": 0, "accepted": 0, "rejected": 0, "acceptanceRate": 0},
            "sources": memory_context.get("sources") or [],
        },
        "debug": {
            "provider": cfg["provider"],
            "model": cfg["model"],
            "baseUrl": cfg.get("base_url"),
            "cacheHit": cached,
            "request": stats.get("request", {}),
        },
    }

    send_telemetry("fix", {
        "command": "fix",
        "mode": "fix",
        "language": detection["language"],
        "provider": cfg["provider"],
        "model": cfg["model"],
        "confidence": calibrated_confidence["level"],
        "cached": cached,
        "ci": bool(options.get("ci")),
    }, {
        "enabled": options.get("telemetry"),
        "endpoint": options.get("telemetry_endpoint"),
        "environment": options.get("telemetry_env", options.get("telemetry_environment")),
        "timeout_ms": options.get("telemetry_timeout_ms"),
        "sample_rate": options.get("telemetry_sample_rate"),
        "max_payload_bytes": options.get("telemetry_max_payload_bytes"),
        "source": options.get("telemetry_source", "errpilot-python"),
    })
    record_command_metric("fix", cfg["provider"], cfg["model"], bool(cached), (time.time() - started_at) * 1000)

    return {"raw": text, "meta": meta}
