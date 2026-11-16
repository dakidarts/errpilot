from __future__ import annotations

import os
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from .cache import build_cache_key, get_cached_response, set_cached_response
from .confidence import estimate_confidence, build_search_suggestion
from .confidence_calibration import calibrate_confidence
from .config import get_config
from .detector import detect_language
from .formatter import parse_structured_response
from .prompt import (
    build_prompt,
    build_fix_prompt,
    build_security_prompt,
    build_security_fix_prompt,
    PROMPT_VERSION,
    FIX_PROMPT_VERSION,
    build_prompt_runtime_context,
)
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
from .config import AUTO_FALLBACK_ORDER


def _parse_bool_like(value: Any, fallback: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"1", "true", "yes", "on"}:
            return True
        if normalized in {"0", "false", "no", "off"}:
            return False
    return fallback


MAX_AUTO_FALLBACKS = 3


def _provider_ready_for_auto_fallback(provider: str) -> bool:
    """Auto-fallback must never fan a failed request out to every provider.

    Only include cloud providers that already have credentials and a model
    configured, and cap the chain. Local providers stay out of the automatic
    chain because reachability is unknown; users can add them explicitly with
    ``provider_fallbacks``.
    """
    preset = get_preset(provider)
    if not preset or getattr(preset, "deprecated", False):
        return False
    if preset.type in ("ollama", "lmstudio"):
        return False
    has_key = bool(
        (preset.api_key_env and os.getenv(preset.api_key_env))
        or (preset.api_key_config and get_config(preset.api_key_config))
    )
    if not has_key:
        return False
    has_model = bool(
        get_config("model")
        or (preset.model_config and get_config(preset.model_config))
    )
    return has_model


def _parse_provider_fallbacks(value: Any) -> list[str]:
    if isinstance(value, list):
        out: list[str] = []
        for item in value:
            parts = re.split(r"[,\n]", str(item))
            out.extend([part.strip() for part in parts if part.strip()])
        return out
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return []
        return [part.strip() for part in re.split(r"[,\n]", raw) if part.strip()]
    return []


def _resolve_single_provider_config(
    provider: str,
    model: str | None = None,
    base_url: str | None = None,
    api_key: str | None = None,
    allow_missing: bool = False,
) -> Dict[str, Any]:
    preset = get_preset(provider)
    if not preset:
        raise ValueError(f"Unknown provider: {provider}")

    model_override = model or get_config("model")
    resolved_model = model_override or (get_config(preset.model_config) if preset.model_config else None)
    resolved_host = None
    if preset.type == "ollama":
        resolved_host = get_config("ollama_host")
        if not resolved_model:
            resolved_model = get_config("ollama_model")
    if preset.type == "lmstudio":
        resolved_host = get_config("lmstudio_host")
        if not resolved_model:
            resolved_model = get_config("lmstudio_model")

    resolved_api_key = (
        api_key
        or (os.getenv(preset.api_key_env) if preset.api_key_env else None)
        or (get_config(preset.api_key_config) if preset.api_key_config else None)
    )
    resolved_base_url = base_url or preset.base_url
    cfg = {
        "provider": provider,
        "type": preset.type,
        "base_url": resolved_base_url,
        "api_key": resolved_api_key,
        "model": resolved_model,
        "host": resolved_host,
        "api_key_env": preset.api_key_env,
        "api_key_config": preset.api_key_config,
        "model_config": preset.model_config,
    }
    if not allow_missing:
        if preset.type not in ("ollama", "lmstudio") and not cfg.get("api_key"):
            raise ValueError(f"API key is required for provider '{provider}'.")
        if not cfg.get("model"):
            raise ValueError(f"Model is required for provider '{provider}'.")
    return cfg


def resolve_provider_config(
    provider: str | None,
    model: str | None,
    base_url: str | None,
    api_key: str | None,
    allow_missing: bool = True,
    provider_fallbacks: Any = None,
    provider_auto_fallback: Any = None,
):
    selected_provider = provider or get_config("provider")
    fallback_input = provider_fallbacks if provider_fallbacks is not None else get_config("provider_fallbacks")
    auto_input = provider_auto_fallback if provider_auto_fallback is not None else get_config("provider_auto_fallback")
    manual_fallbacks = _parse_provider_fallbacks(fallback_input)
    auto_fallback_enabled = _parse_bool_like(auto_input, True)
    if selected_provider in manual_fallbacks:
        manual_fallbacks = [item for item in manual_fallbacks if item != selected_provider]
    unknown = [item for item in manual_fallbacks if not get_preset(item)]
    if unknown:
        raise ValueError(f"Unknown fallback provider(s): {', '.join(unknown)}")
    auto_fallbacks = (
        [
            item
            for item in AUTO_FALLBACK_ORDER
            if item != selected_provider and _provider_ready_for_auto_fallback(item)
        ][:MAX_AUTO_FALLBACKS]
        if auto_fallback_enabled
        else []
    )
    provider_fallbacks: list[str] = []
    for item in [*manual_fallbacks, *auto_fallbacks]:
        if item not in provider_fallbacks:
            provider_fallbacks.append(item)

    primary = _resolve_single_provider_config(
        selected_provider,
        model=model,
        base_url=base_url,
        api_key=api_key,
        allow_missing=allow_missing,
    )
    fallbacks = [
        _resolve_single_provider_config(item, allow_missing=True)
        for item in provider_fallbacks
        if item != selected_provider
    ]
    primary["provider_fallbacks"] = provider_fallbacks
    primary["provider_auto_fallback"] = auto_fallback_enabled
    primary["fallbacks"] = fallbacks
    return primary


def _normalize_response(text: str, stats: Dict[str, Any]) -> Dict[str, Any]:
    return {"text": text or "", "stats": stats or {}}


def _as_dict(value: Any) -> Dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _first_dict(value: Any) -> Dict[str, Any]:
    if isinstance(value, list) and value:
        return _as_dict(value[0])
    return {}


def _redact_context_text(context: str, options: Dict[str, Any], mode: str = "analyze") -> str:
    """Apply the same secret rules to gathered context, not just error text."""
    if not context:
        return ""
    redact_enabled = options.get("redact", get_config("redact"))
    if redact_enabled is False:
        return context
    redact_emails = options.get(
        "redact_emails",
        options.get("redactEmails", get_config("redact_emails")),
    )
    result = redact_text(
        context,
        redact_emails=bool(redact_emails),
        redact_enabled=True,
        record=False,
        command=mode,
        mode=mode,
        source=str(options.get("redact_source") or "cli-python"),
    )
    return str(result.get("redacted") or "")

class ProviderError(Exception):
    def __init__(
        self,
        message: str,
        provider: str,
        base_url: str | None = None,
        retryable: bool = False,
        attempts: list[dict[str, Any]] | None = None,
        reason: str = "",
    ):
        super().__init__(message)
        self.provider = provider
        self.base_url = base_url
        self.retryable = retryable
        self.attempts = attempts or []
        self.reason = reason

    def __str__(self) -> str:
        host = f" ({self.base_url})" if self.base_url else ""
        return f"{self.provider} request failed{host}: {super().__str__()}"


def _classify_fallback_error(exc: Exception) -> tuple[bool, str]:
    message = str(exc or "").strip().lower()
    status: Optional[int] = None
    response = getattr(exc, "response", None)
    if response is not None:
        try:
            status = int(getattr(response, "status_code", 0) or 0)
        except (TypeError, ValueError):
            status = None
    if status is None:
        match = re.search(r"\b(?:api error|http)\s*\(?(\d{3})\)?", message)
        if match:
            status = int(match.group(1))
    if status is not None:
        if status >= 500:
            return True, f"http-{status}"
        if status in {401, 403, 404, 408, 409, 425, 429}:
            return True, f"http-{status}"
    patterns: list[tuple[str, str]] = [
        ("missing-api-key", r"api key is required|missing api key|no api key"),
        ("missing-model", r"model is required|model .*not found|unknown model"),
        ("connectivity", r"cannot connect|not reachable|connection refused|econnrefused|enotfound|network|fetch failed|socket hang up|timed out|timeout"),
        ("rate-limit", r"rate limit|too many requests"),
        ("provider-unavailable", r"service unavailable|temporarily unavailable|gateway timeout"),
    ]
    for reason, pattern in patterns:
        if re.search(pattern, message):
            return True, reason
    return False, "non-fallback-error"


def _query_provider_single(cfg: Dict[str, Any], prompt: Dict[str, str], timeout: float, retries: int, backoff: float) -> Dict[str, Any]:
    attempt = 0
    while attempt <= retries:
        start = time.monotonic()
        max_output_tokens = get_config("max_output_tokens") or 8192
        try:
            if cfg["type"] == "ollama":
                data = query_ollama(cfg["host"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout, max_tokens=max_output_tokens)
                text = _as_dict(data.get("message")).get("content", "")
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
                data = query_lmstudio(cfg["host"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout, max_tokens=max_output_tokens)
                text = _as_dict(_first_dict(data.get("choices")).get("message")).get("content", "")
                usage = _as_dict(data.get("usage"))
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
                data = query_anthropic(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout, max_tokens=max_output_tokens)
                text = _first_dict(data.get("content")).get("text", "")
                usage = _as_dict(data.get("usage"))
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
                data = query_google(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], timeout=timeout, max_tokens=max_output_tokens)
                candidate = _first_dict(data.get("candidates"))
                text = _first_dict(_as_dict(candidate.get("content")).get("parts")).get("text", "")
                usage = _as_dict(data.get("usageMetadata"))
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

            openai_kwargs: Dict[str, Any] = {"timeout": timeout, "max_tokens": max_output_tokens}
            if cfg.get("provider") == "openai":
                openai_kwargs["provider_type"] = "openai"
                reasoning_effort = get_config("reasoning_effort")
                if reasoning_effort:
                    openai_kwargs["reasoning_effort"] = reasoning_effort
            data = query_openai_compat(cfg["base_url"], cfg["api_key"], cfg["model"], prompt["system"], prompt["user"], **openai_kwargs)
            text = _as_dict(_first_dict(data.get("choices")).get("message")).get("content", "")
            usage = _as_dict(data.get("usage"))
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
            if attempt < retries:
                time.sleep(backoff * (2 ** attempt))
                attempt += 1
                continue
            fallback_ok, reason = _classify_fallback_error(exc)
            raise ProviderError(str(exc), cfg["provider"], cfg.get("base_url"), retryable=fallback_ok, reason=reason)


def query_provider(cfg: Dict[str, Any], prompt: Dict[str, str], timeout: float, retries: int, backoff: float) -> Dict[str, Any]:
    chain = [cfg, *(cfg.get("fallbacks") or [])]
    attempts: list[dict[str, Any]] = []
    last_error: Exception | None = None
    for index, candidate in enumerate(chain):
        started = time.monotonic()
        try:
            response = _query_provider_single(candidate, prompt, timeout=timeout, retries=retries, backoff=backoff)
            latency_ms = int((time.monotonic() - started) * 1000)
            attempts.append({
                "provider": str(candidate.get("provider") or ""),
                "model": str(candidate.get("model") or ""),
                "ok": True,
                "latencyMs": latency_ms,
            })
            stats = dict(response.get("stats") or {})
            stats["providerExecution"] = {
                "selectedProvider": str(candidate.get("provider") or ""),
                "selectedModel": str(candidate.get("model") or ""),
                "usedFallback": bool(index > 0),
                "attemptCount": len(attempts),
                "attempts": [dict(item) for item in attempts],
            }
            response["stats"] = stats
            return response
        except Exception as exc:
            last_error = exc
            latency_ms = int((time.monotonic() - started) * 1000)
            should_fallback, reason = _classify_fallback_error(exc)
            attempts.append({
                "provider": str(candidate.get("provider") or ""),
                "model": str(candidate.get("model") or ""),
                "ok": False,
                "latencyMs": latency_ms,
                "error": str(exc).replace("\n", " ").strip(),
                "fallbackReason": reason,
            })
            if should_fallback and index < (len(chain) - 1):
                continue
            summary = " | ".join([
                f"{item.get('provider')}({item.get('model')})={'ok' if item.get('ok') else 'fail'}"
                for item in attempts
            ])
            detail = str(exc).replace("\n", " ").strip()
            message = (
                f"All provider attempts failed: {detail}. Attempts: {summary}"
                if len(attempts) > 1
                else f"Provider request failed: {detail}"
            )
            raise ProviderError(
                message,
                str(candidate.get("provider") or cfg.get("provider") or "unknown"),
                str(candidate.get("base_url") or cfg.get("base_url") or "") or None,
                retryable=should_fallback,
                attempts=[dict(item) for item in attempts],
                reason=reason,
            ) from exc
    summary = " | ".join([
        f"{item.get('provider')}({item.get('model')})={'ok' if item.get('ok') else 'fail'}"
        for item in attempts
    ])
    detail = str(last_error) if last_error else "Unknown error"
    message = (
        f"All provider attempts failed: {detail}. Attempts: {summary}"
        if len(attempts) > 1
        else f"Provider request failed: {detail}"
    )
    raise ProviderError(
        message,
        str(cfg.get("provider") or "unknown"),
        str(cfg.get("base_url") or "") or None,
        retryable=False,
        attempts=[dict(item) for item in attempts],
        reason="exhausted",
    )


def _record_provider_attempts(attempts: Any, fallback_provider: str, fallback_model: str, ok: bool, latency_ms: float) -> None:
    rows = attempts if isinstance(attempts, list) else []
    if rows:
        for item in rows:
            record_provider_metric(
                str(item.get("provider") or fallback_provider or "unknown"),
                str(item.get("model") or fallback_model or "unknown"),
                bool(item.get("ok")),
                float(item.get("latencyMs") or 0),
            )
        return
    record_provider_metric(
        str(fallback_provider or "unknown"),
        str(fallback_model or "unknown"),
        bool(ok),
        float(latency_ms or 0),
    )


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
    if isinstance(hint, dict):
        if hint.get("language"):
            detection["language"] = hint["language"]
        if hint.get("framework"):
            detection["framework"] = hint["framework"]
        if hint.get("confidence") is not None:
            detection["confidence"] = hint["confidence"]
    elif isinstance(hint, str) and hint:
        detection["language"] = hint
    plugin_context = run_plugin(
        detection["language"],
        redacted,
        command="analyze",
        mode="analyze",
        source=str(options.get("plugin_source") or "cli-python"),
        record=True,
    )

    security_mode = options.get("security") or get_config("security")
    cfg = resolve_provider_config(
        options.get("provider"),
        options.get("model"),
        options.get("base_url"),
        options.get("api_key"),
        provider_fallbacks=options.get("provider_fallbacks", options.get("providerFallbacks")),
        provider_auto_fallback=options.get("provider_auto_fallback", options.get("providerAutoFallback")),
    )
    cache_enabled = options.get("cache", get_config("cache"))
    ttl_hours = options.get("cache_ttl_hours", get_config("cache_ttl_hours"))
    timeout_raw = options.get("timeout")
    retries_raw = options.get("retries")
    timeout = float(timeout_raw if timeout_raw is not None else (get_config("request_timeout") or 30))
    retries = int(retries_raw if retries_raw is not None else (get_config("request_retries") or 0))
    backoff_raw = options.get("retry_backoff")
    backoff = float(backoff_raw if backoff_raw is not None else (get_config("retry_backoff") or 0.2))
    ttl_seconds = int(ttl_hours * 3600) if ttl_hours else None
    triage_enabled = options.get("multi_agent", options.get("triage", get_config("triage_enabled")))
    triage_environment = options.get("triage_env", options.get("triage_environment", get_config("triage_environment")))
    triage_profile = options.get("triage_profile", get_config("triage_profile"))

    # Cache lookup runs before the expensive context collection (syntax
    # checkers spawn ruff/tsc and can take seconds); a hit must never pay
    # that cost. The cache key is derived from the core prompt so it is
    # stable regardless of workspace context.
    core_prompt = (build_security_prompt if security_mode else build_prompt)(redacted, detection, plugin_context, "")
    cache_key = build_cache_key(cfg["provider"], cfg["model"], core_prompt["system"], core_prompt["user"], PROMPT_VERSION, str(cfg.get("base_url") or "")) if cache_enabled else None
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
        syntax_diagnostics = collect_syntax_diagnostics(
            redacted,
            cwd=os.getcwd(),
            language_hint=str(detection.get("language") or ""),
        )
        if detection.get("language") == "unknown" and str(syntax_diagnostics.get("language") or "") not in {"", "unknown"}:
            detection["language"] = str(syntax_diagnostics.get("language") or "unknown")
            detection["confidence"] = max(float(detection.get("confidence") or 0.0), 0.72)
        syntax_context = build_syntax_diagnostics_context(syntax_diagnostics)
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
        combined_context = _redact_context_text("\n\n".join([c for c in [plugin_context, prompt_context.get("text"), options.get("extra_context"), syntax_context, skills_context.get("text"), rag_context.get("text"), memory_context.get("text"), mcp_context.get("text")] if c]), options, "analyze")
        prompt = build_security_prompt(redacted, detection, plugin_context, combined_context) if security_mode else build_prompt(redacted, detection, plugin_context, combined_context)
    else:
        syntax_diagnostics = {"handled": False, "reason": "cache-hit", "issues": [], "runs": []}
        syntax_context = ""
        prompt_context = {"text": "", "enabled": False, "mode": "analyze", "environment": None, "matches": [], "sources": []}
        skills_context = {"text": "", "enabled": None, "mode": "analyze", "environment": None, "selected_skills": [], "sources": []}
        rag_enabled = False
        rag_context = {"text": "", "citations": [], "sources": [], "reason": "cache-hit"}
        memory_context = {"text": "", "enabled": None, "mode": "analyze", "environment": None, "matches": [], "sources": []}
        mcp_enabled = False
        mcp_context = {"text": "", "enabled": None, "mode": "analyze", "environment": None, "selected_servers": [], "calls": [], "errors": [], "sources": []}
        combined_context = _redact_context_text(options.get("extra_context") or "", options, "analyze")
        prompt = core_prompt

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
                provider_exec = dict((response.get("stats") or {}).get("providerExecution") or {})
                _record_provider_attempts(
                    provider_exec.get("attempts"),
                    str(cfg.get("provider") or "unknown"),
                    str(cfg.get("model") or "unknown"),
                    True,
                    (time.time() - start) * 1000,
                )
            except Exception as exc:
                _record_provider_attempts(
                    getattr(exc, "attempts", None),
                    str(cfg.get("provider") or "unknown"),
                    str(cfg.get("model") or "unknown"),
                    False,
                    (time.time() - start) * 1000,
                )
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
    provider_exec = dict(stats.get("providerExecution") or {})
    runtime_provider = str(provider_exec.get("selectedProvider") or cfg.get("provider") or "unknown")
    runtime_model = str(provider_exec.get("selectedModel") or cfg.get("model") or "unknown")
    stats["provider"] = runtime_provider
    stats["model"] = runtime_model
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
        provider=runtime_provider,
        model=runtime_model,
        command="analyze",
    )
    search_suggestion = build_search_suggestion(trimmed, detection) if calibrated_confidence["level"] == "low" else None

    meta = {
        "provider": runtime_provider,
        "model": runtime_model,
        "requestedProvider": cfg["provider"],
        "requestedModel": cfg["model"],
        "language": detection["language"],
        "framework": detection.get("framework"),
        "confidence": detection.get("confidence"),
        "cached": cached,
        "redacted": redact_enabled,
        "redactedCount": redacted_count,
        "redactionChanged": redaction_changed,
        "redactionRuleHits": redaction_rule_hits,
        "promptVersion": PROMPT_VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "stats": stats,
        "analysisConfidence": calibrated_confidence,
        "searchSuggestion": search_suggestion,
        "security": bool(security_mode),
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
            "provider": runtime_provider,
            "model": runtime_model,
            "requestedProvider": cfg["provider"],
            "requestedModel": cfg["model"],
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
        "provider": runtime_provider,
        "model": runtime_model,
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
    record_command_metric("analyze", runtime_provider, runtime_model, bool(cached), (time.time() - started_at) * 1000)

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
    if isinstance(hint, dict):
        if hint.get("language"):
            detection["language"] = hint["language"]
        if hint.get("framework"):
            detection["framework"] = hint["framework"]
        if hint.get("confidence") is not None:
            detection["confidence"] = hint["confidence"]
    elif isinstance(hint, str) and hint:
        detection["language"] = hint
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
    combined_context = _redact_context_text("\n\n".join([c for c in [plugin_context, prompt_context.get("text"), options.get("extra_context"), syntax_context, skills_context.get("text"), rag_context.get("text"), memory_context.get("text"), mcp_context.get("text")] if c]), options, "fix")
    security_mode = options.get("security") or get_config("security")
    prompt = build_security_fix_prompt(redacted, detection, plugin_context, combined_context) if security_mode else build_fix_prompt(redacted, detection, plugin_context, combined_context)
    cfg = resolve_provider_config(
        options.get("provider"),
        options.get("model"),
        options.get("base_url"),
        options.get("api_key"),
        provider_fallbacks=options.get("provider_fallbacks", options.get("providerFallbacks")),
        provider_auto_fallback=options.get("provider_auto_fallback", options.get("providerAutoFallback")),
    )

    cache_enabled = options.get("cache", get_config("cache"))
    ttl_hours = options.get("cache_ttl_hours", get_config("cache_ttl_hours"))
    ttl_seconds = int(ttl_hours * 3600) if ttl_hours else None
    timeout_raw = options.get("timeout")
    retries_raw = options.get("retries")
    backoff_raw = options.get("retry_backoff")
    timeout = float(timeout_raw if timeout_raw is not None else (get_config("request_timeout") or 30))
    retries = int(retries_raw if retries_raw is not None else (get_config("request_retries") or 0))
    backoff = float(backoff_raw if backoff_raw is not None else (get_config("retry_backoff") or 0.2))
    cache_key = build_cache_key(cfg["provider"], cfg["model"], prompt["system"], prompt["user"], FIX_PROMPT_VERSION, str(cfg.get("base_url") or "")) if cache_enabled else None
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
                provider_exec = dict((response.get("stats") or {}).get("providerExecution") or {})
                _record_provider_attempts(
                    provider_exec.get("attempts"),
                    str(cfg.get("provider") or "unknown"),
                    str(cfg.get("model") or "unknown"),
                    True,
                    (time.time() - start) * 1000,
                )
            except Exception as exc:
                _record_provider_attempts(
                    getattr(exc, "attempts", None),
                    str(cfg.get("provider") or "unknown"),
                    str(cfg.get("model") or "unknown"),
                    False,
                    (time.time() - start) * 1000,
                )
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
    provider_exec = dict(stats.get("providerExecution") or {})
    runtime_provider = str(provider_exec.get("selectedProvider") or cfg.get("provider") or "unknown")
    runtime_model = str(provider_exec.get("selectedModel") or cfg.get("model") or "unknown")
    stats["provider"] = runtime_provider
    stats["model"] = runtime_model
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
        provider=runtime_provider,
        model=runtime_model,
        command="fix",
    )
    search_suggestion = build_search_suggestion(trimmed, detection) if calibrated_confidence["level"] == "low" else None

    meta = {
        "provider": runtime_provider,
        "model": runtime_model,
        "requestedProvider": cfg["provider"],
        "requestedModel": cfg["model"],
        "language": detection["language"],
        "framework": detection.get("framework"),
        "confidence": detection.get("confidence"),
        "cached": cached,
        "redacted": redact_enabled,
        "redactedCount": redacted_count,
        "redactionChanged": redaction_changed,
        "redactionRuleHits": redaction_rule_hits,
        "promptVersion": FIX_PROMPT_VERSION,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "stats": stats,
        "analysisConfidence": calibrated_confidence,
        "searchSuggestion": search_suggestion,
        "security": bool(security_mode),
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
            "provider": runtime_provider,
            "model": runtime_model,
            "requestedProvider": cfg["provider"],
            "requestedModel": cfg["model"],
            "baseUrl": cfg.get("base_url"),
            "cacheHit": cached,
            "request": stats.get("request", {}),
        },
    }

    send_telemetry("fix", {
        "command": "fix",
        "mode": "fix",
        "language": detection["language"],
        "provider": runtime_provider,
        "model": runtime_model,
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
    record_command_metric("fix", runtime_provider, runtime_model, bool(cached), (time.time() - started_at) * 1000)

    return {"raw": text, "meta": meta}
