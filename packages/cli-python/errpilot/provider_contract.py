from __future__ import annotations

from typing import Any, Dict, Optional

from pydantic import BaseModel, ConfigDict, ValidationError


class UsageStats(BaseModel):
    model_config = ConfigDict(extra="ignore")
    promptTokens: Optional[float] = None
    completionTokens: Optional[float] = None
    totalTokens: Optional[float] = None


class PerformanceStats(BaseModel):
    model_config = ConfigDict(extra="ignore")
    tokensPerSecond: Optional[float] = None


class ProviderStats(BaseModel):
    model_config = ConfigDict(extra="ignore")
    usage: Optional[UsageStats] = None
    performance: Optional[PerformanceStats] = None


def validate_and_normalize_provider_response(response: Any) -> Dict[str, Any]:
    if isinstance(response, str):
        text = response
        if not text.strip():
            raise ValueError("Provider contract violation: response text is empty.")
        return {"text": text, "stats": {}}

    if not isinstance(response, dict):
        raise ValueError("Provider contract violation: response must be a string or object.")

    text_candidate = (
        response.get("text")
        or response.get("content")
        or (response.get("message") or {}).get("content")
        or ""
    )
    text = text_candidate if isinstance(text_candidate, str) else str(text_candidate)
    if not text.strip():
        raise ValueError("Provider contract violation: response text is empty.")

    stats_in = response.get("stats") if isinstance(response.get("stats"), dict) else {}
    try:
        stats = ProviderStats.model_validate(stats_in).model_dump(exclude_none=True)
    except ValidationError:
        stats = {}
    return {"text": text, "stats": stats}
