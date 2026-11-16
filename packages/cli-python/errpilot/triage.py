from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from .config import ensure_private_dir
from .provider_contract import validate_and_normalize_provider_response

DEFAULT_HISTORY_FILE = Path.home() / ".errpilot" / "triage-history.json"
MAX_HISTORY_ENTRIES = 1000

LANE_DEFINITIONS: Dict[str, Dict[str, str]] = {
    "root_cause": {
        "title": "Root Cause Lane",
        "prompt": "Identify likely root cause(s), strongest evidence, and deterministic reproduction checks.",
    },
    "fix_plan": {
        "title": "Fix Plan Lane",
        "prompt": "Propose a minimal-risk fix plan with ordered implementation steps and quick verification.",
    },
    "risk_review": {
        "title": "Risk Review Lane",
        "prompt": "Assess regression/security risk and mandatory pre/post-change safeguards.",
    },
    "validation_gates": {
        "title": "Validation Gates Lane",
        "prompt": "Define concrete validation gates (syntax/lint/tests/runtime checks) before and after applying changes.",
    },
    "rollout_strategy": {
        "title": "Rollout Strategy Lane",
        "prompt": "Define staged rollout, rollback triggers, and operational handoff notes for safe deployment.",
    },
    "observability_checks": {
        "title": "Observability Lane",
        "prompt": "Specify logs/metrics/traces/alerts to confirm mitigation and prevent recurrence.",
    },
}


def _history_file() -> Path:
    override = str(os.getenv("ERRPILOT_TRIAGE_HISTORY_FILE", "")).strip()
    if override:
        return Path(override).expanduser().resolve()
    return DEFAULT_HISTORY_FILE


def _empty_history() -> Dict[str, Any]:
    return {"events": []}


def _load_history() -> Dict[str, Any]:
    history_file = _history_file()
    if not history_file.exists():
        return _empty_history()
    try:
        data = json.loads(history_file.read_text())
        if not isinstance(data, dict) or not isinstance(data.get("events"), list):
            return _empty_history()
        return data
    except Exception:
        return _empty_history()


def _save_history(data: Dict[str, Any]) -> None:
    history_file = _history_file()
    try:
        ensure_private_dir(history_file.parent)
        history_file.write_text(json.dumps(data, indent=2))
    except Exception:
        # Best effort only.
        pass


def _parse_ts(value: Any) -> float:
    text = str(value or "").strip()
    if not text:
        return 0.0
    try:
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp() * 1000.0
    except Exception:
        return 0.0


def _normalize_environment(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "dev", "prod"}:
        return value
    return "auto"


def _normalize_profile(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "lean", "standard", "deep"}:
        return value
    return "auto"


def _infer_environment_from_signals(error_text: str = "") -> Dict[str, str]:
    text = str(error_text or "").lower()
    if re.search(r"(production|outage|incident|sev\d|pagerduty|on-?call|customer impact|5xx|slo|rollback|degraded|latency)", text):
        return {"environment": "prod", "reason": "runtime-signals"}
    env_values = [
        os.getenv("NODE_ENV"),
        os.getenv("ENV"),
        os.getenv("APP_ENV"),
        os.getenv("RAILS_ENV"),
        os.getenv("DJANGO_ENV"),
        os.getenv("FLASK_ENV"),
        os.getenv("VERCEL_ENV"),
    ]
    normalized = [str(item).lower() for item in env_values if item]
    if any(item in {"production", "prod"} for item in normalized):
        return {"environment": "prod", "reason": "environment-vars"}
    if os.getenv("KUBERNETES_SERVICE_HOST") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return {"environment": "prod", "reason": "runtime-platform"}
    return {"environment": "dev", "reason": "default-dev"}


def infer_triage_environment(requested_environment: str = "auto", error_text: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_environment_from_signals(error_text)
    return {"requested": "auto", "resolved": inferred["environment"], "reason": inferred["reason"]}


def infer_triage_profile(
    requested_profile: str = "auto",
    mode: str = "analyze",
    environment: str = "dev",
    error_text: str = "",
) -> Dict[str, str]:
    requested = _normalize_profile(requested_profile)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    text = str(error_text or "").lower()
    if environment == "prod":
        return {"requested": "auto", "resolved": "deep", "reason": "prod-default"}
    if mode == "fix" and re.search(r"(incident|rollback|outage|sev\d|production)", text):
        return {"requested": "auto", "resolved": "deep", "reason": "runtime-signals"}
    if re.search(r"(syntaxerror|compilation|compile failed|cannot find module)", text):
        return {"requested": "auto", "resolved": "lean", "reason": "fast-fail"}
    return {"requested": "auto", "resolved": "standard", "reason": "default-standard"}


def _build_lane_plan(mode: str = "analyze", environment: str = "dev", profile: str = "standard") -> List[str]:
    lanes = ["root_cause", "fix_plan"] if profile == "lean" else ["root_cause", "fix_plan", "risk_review"]
    if profile == "deep" or environment == "prod":
        lanes.append("validation_gates")
    if profile == "deep" or (environment == "prod" and mode == "fix"):
        lanes.append("rollout_strategy")
    if profile == "deep":
        lanes.append("observability_checks")
    out: List[str] = []
    seen = set()
    for lane in lanes:
        if lane in LANE_DEFINITIONS and lane not in seen:
            seen.add(lane)
            out.append(lane)
    return [lane for lane in out if lane in LANE_DEFINITIONS]


def _build_lane_prompt(
    lane: str,
    error_text: str,
    detection: Dict[str, Any] | None,
    context: str,
    mode: str,
    environment: str,
    profile: str,
) -> Dict[str, str]:
    lane_spec = LANE_DEFINITIONS.get(lane) or LANE_DEFINITIONS["root_cause"]
    mode_hint = (
        "Output should prioritize patch-ready decisions and validation strategy."
        if mode == "fix"
        else "Output should prioritize diagnostic clarity and next debugging actions."
    )
    env_hint = (
        "Assume production impact; prioritize safety, containment, and rollback readiness."
        if environment == "prod"
        else "Assume development workflow; prioritize deterministic repro and narrow scope."
    )
    detection = detection or {}
    user_parts = [
        f"Lane: {lane_spec['title']} ({lane})",
        lane_spec["prompt"],
        f"Profile: {profile}",
        f"Environment: {environment}",
        mode_hint,
        env_hint,
        f"Language: {detection.get('language')}" if detection.get("language") and detection.get("language") != "unknown" else "Language: unknown",
        f"Framework: {detection.get('framework')}" if detection.get("framework") else "",
        "",
        "Error log:",
        error_text,
        f"\nAdditional context:\n{context}" if context else "",
        "\nReturn sections: Findings, Evidence, Actions.",
    ]
    return {
        "system": "You are an expert software incident triage agent. Be concise and evidence-based.",
        "user": "\n".join([part for part in user_parts if part]),
    }


def _build_consensus_prompt(
    error_text: str,
    lane_outputs: Dict[str, str],
    mode: str,
    environment: str,
    profile: str,
) -> Dict[str, str]:
    mode_instruction = (
        "Return a final consensus fix response in executable/fix-ready format with tests and rollback notes."
        if mode == "fix"
        else "Return a final consensus analysis with clear root cause and next action list."
    )
    lane_sections = []
    for lane, output in lane_outputs.items():
        title = (LANE_DEFINITIONS.get(lane) or {}).get("title") or lane
        lane_sections.append(f"{title}:\n{output or '(missing)'}")
    return {
        "system": "You merge multiple expert lanes into a single consensus report.",
        "user": "\n".join(
            [
                mode_instruction,
                f"Environment: {environment}",
                f"Profile: {profile}",
                "",
                "Error log:",
                error_text,
                "",
                "Lane outputs:",
                "\n\n".join(lane_sections),
                "",
                "Include: consensus, rationale, and confidence notes.",
            ]
        ),
    }


def _record_triage_event(event: Dict[str, Any]) -> Dict[str, Any]:
    history = _load_history()
    next_event = {
        "ts": str(event.get("ts") or datetime.now(timezone.utc).isoformat()),
        "mode": str(event.get("mode") or "analyze"),
        "environment": str(event.get("environment") or "dev"),
        "profile": str(event.get("profile") or "standard"),
        "provider": str(event.get("provider") or "unknown"),
        "model": str(event.get("model") or "unknown"),
        "laneCount": int(event.get("laneCount") or 0),
        "failedLanes": int(event.get("failedLanes") or 0),
        "latencyMs": int(event.get("latencyMs") or 0),
        "consensusChars": int(event.get("consensusChars") or 0),
        "laneNames": [str(item) for item in (event.get("laneNames") or [])],
        "status": "partial" if str(event.get("status") or "") == "partial" else "ok",
    }
    events = list(history.get("events") or [])
    events.append(next_event)
    if len(events) > MAX_HISTORY_ENTRIES:
        events = events[-MAX_HISTORY_ENTRIES:]
    history["events"] = events
    _save_history(history)
    return next_event


def _matches(event: Dict[str, Any], filters: Dict[str, Any]) -> bool:
    for key in ("mode", "environment", "profile", "provider", "model"):
        value = str(filters.get(key) or "").strip()
        if value and str(event.get(key) or "") != value:
            return False
    return True


def _summarize(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(events)
    with_failures = len([event for event in events if int(event.get("failedLanes") or 0) > 0])
    lane_count = sum(int(event.get("laneCount") or 0) for event in events)
    failed_lanes = sum(int(event.get("failedLanes") or 0) for event in events)
    return {
        "total": total,
        "withFailures": with_failures,
        "laneCount": lane_count,
        "failedLanes": failed_lanes,
        "laneFailureRate": round((float(failed_lanes) / float(lane_count)), 3) if lane_count > 0 else 0.0,
    }


def _build_breakdown(events: List[Dict[str, Any]], key: str) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for event in events:
        name = str(event.get(key) or "unknown")
        bucket = out.get(name) or {"total": 0, "failedLanes": 0, "laneCount": 0}
        bucket["total"] += 1
        bucket["failedLanes"] += int(event.get("failedLanes") or 0)
        bucket["laneCount"] += int(event.get("laneCount") or 0)
        out[name] = bucket
    for name, bucket in out.items():
        lane_count = int(bucket.get("laneCount") or 0)
        failed_lanes = int(bucket.get("failedLanes") or 0)
        out[name] = {
            "total": int(bucket.get("total") or 0),
            "failedLanes": failed_lanes,
            "laneCount": lane_count,
            "laneFailureRate": round((float(failed_lanes) / float(lane_count)), 3) if lane_count > 0 else 0.0,
        }
    return out


def _top_from_breakdown(data: Dict[str, Dict[str, Any]], top: int = 5) -> List[Dict[str, Any]]:
    rows = [{"name": name, **dict(values or {})} for name, values in data.items()]
    rows.sort(key=lambda row: (-(int(row.get("total") or 0)), str(row.get("name") or "")))
    return rows[: max(1, int(top or 5))]


def list_triage_events(
    limit: int = 50,
    mode: str = "",
    environment: str = "",
    profile: str = "",
    provider: str = "",
    model: str = "",
) -> List[Dict[str, Any]]:
    filters = {
        "mode": mode,
        "environment": environment,
        "profile": profile,
        "provider": provider,
        "model": model,
    }
    events = [event for event in (_load_history().get("events") or []) if _matches(event, filters)]
    events.sort(key=lambda event: _parse_ts(event.get("ts")), reverse=True)
    return events[: max(1, int(limit or 50))]


def get_triage_observability(
    top: int = 5,
    recent: int = 20,
    mode: str = "",
    environment: str = "",
    profile: str = "",
    provider: str = "",
    model: str = "",
) -> Dict[str, Any]:
    filters = {
        "mode": mode,
        "environment": environment,
        "profile": profile,
        "provider": provider,
        "model": model,
    }
    events = [event for event in (_load_history().get("events") or []) if _matches(event, filters)]
    by_mode = _build_breakdown(events, "mode")
    by_environment = _build_breakdown(events, "environment")
    by_profile = _build_breakdown(events, "profile")
    by_provider = _build_breakdown(events, "provider")
    by_model = _build_breakdown(events, "model")
    summary = _summarize(events)
    latest_ts = max([_parse_ts(event.get("ts")) for event in events], default=0.0)

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "mode": mode or "",
            "environment": environment or "",
            "profile": profile or "",
            "provider": provider or "",
            "model": model or "",
        },
        "summary": {
            **summary,
            "modes": len(by_mode.keys()),
            "environments": len(by_environment.keys()),
            "profiles": len(by_profile.keys()),
            "providers": len(by_provider.keys()),
            "models": len(by_model.keys()),
            "lastSeen": datetime.fromtimestamp(latest_ts / 1000.0, tz=timezone.utc).isoformat() if latest_ts > 0 else "",
        },
        "byMode": by_mode,
        "byEnvironment": by_environment,
        "byProfile": by_profile,
        "byProvider": by_provider,
        "byModel": by_model,
        "topModes": _top_from_breakdown(by_mode, top=top),
        "topProviders": _top_from_breakdown(by_provider, top=top),
        "topProfiles": _top_from_breakdown(by_profile, top=top),
        "recent": list_triage_events(
            limit=max(1, int(recent or 20)),
            mode=mode,
            environment=environment,
            profile=profile,
            provider=provider,
            model=model,
        ),
    }


def clear_triage_history() -> None:
    _save_history(_empty_history())


def run_multi_agent_triage(
    *,
    error_text: str,
    detection: Dict[str, Any] | None,
    context: str,
    mode: str = "analyze",
    query_provider,
    provider_cfg: Dict[str, Any] | None,
    triage_environment: str = "auto",
    triage_profile: str = "auto",
    query_kwargs: Dict[str, Any] | None = None,
) -> Dict[str, Any]:
    started_at = time.time()
    environment_meta = infer_triage_environment(triage_environment, error_text=error_text)
    profile_meta = infer_triage_profile(
        triage_profile,
        mode="fix" if mode == "fix" else "analyze",
        environment=environment_meta.get("resolved", "dev"),
        error_text=error_text,
    )
    lanes = _build_lane_plan(
        mode="fix" if mode == "fix" else "analyze",
        environment=environment_meta.get("resolved", "dev"),
        profile=profile_meta.get("resolved", "standard"),
    )

    lane_results = []
    for lane in lanes:
        try:
            response = query_provider(
                provider_cfg or {},
                _build_lane_prompt(
                    lane=lane,
                    error_text=error_text,
                    detection=detection or {},
                    context=context or "",
                    mode="fix" if mode == "fix" else "analyze",
                    environment=environment_meta.get("resolved", "dev"),
                    profile=profile_meta.get("resolved", "standard"),
                ),
                **(query_kwargs or {}),
            )
            normalized = validate_and_normalize_provider_response(response)
            lane_results.append({"lane": lane, "ok": True, "text": str(normalized.get("text") or "")})
        except Exception as exc:
            lane_results.append({"lane": lane, "ok": False, "text": "", "error": str(exc)})

    lane_outputs: Dict[str, str] = {}
    for lane_result in lane_results:
        lane_outputs[str(lane_result.get("lane") or "")] = (
            str(lane_result.get("text") or "")
            if lane_result.get("ok")
            else f"Lane failed: {lane_result.get('error') or 'unknown error'}"
        )

    consensus = ""
    try:
        consensus_response = query_provider(
            provider_cfg or {},
            _build_consensus_prompt(
                error_text=error_text,
                lane_outputs=lane_outputs,
                mode="fix" if mode == "fix" else "analyze",
                environment=environment_meta.get("resolved", "dev"),
                profile=profile_meta.get("resolved", "standard"),
            ),
            **(query_kwargs or {}),
        )
        normalized_consensus = validate_and_normalize_provider_response(consensus_response)
        consensus = str(normalized_consensus.get("text") or "")
    except Exception as exc:
        lane_summary = "\n".join(
            [
                f"- {(LANE_DEFINITIONS.get(lane) or {}).get('title') or lane}: {output or 'n/a'}"
                for lane, output in lane_outputs.items()
            ]
        )
        consensus = "\n".join(
            [
                "Consensus fallback (model merge unavailable):",
                lane_summary,
                f"- Merge failure: {str(exc)}",
            ]
        )

    failed = len([item for item in lane_results if not bool(item.get("ok"))])
    stats = {
        "laneCount": len(lanes),
        "failedLanes": failed,
        "mode": "fix" if mode == "fix" else "analyze",
        "lanes": lanes,
        "environment": environment_meta.get("resolved", "dev"),
        "requestedEnvironment": environment_meta.get("requested", "auto"),
        "environmentReason": environment_meta.get("reason", "default-dev"),
        "profile": profile_meta.get("resolved", "standard"),
        "requestedProfile": profile_meta.get("requested", "auto"),
        "profileReason": profile_meta.get("reason", "default-standard"),
    }

    _record_triage_event(
        {
            "mode": stats.get("mode"),
            "environment": stats.get("environment"),
            "profile": stats.get("profile"),
            "provider": str((provider_cfg or {}).get("provider") or "unknown"),
            "model": str((provider_cfg or {}).get("model") or "unknown"),
            "laneCount": int(stats.get("laneCount") or 0),
            "failedLanes": int(stats.get("failedLanes") or 0),
            "latencyMs": int(round((time.time() - started_at) * 1000)),
            "consensusChars": len(consensus),
            "laneNames": list(lanes),
            "status": "partial" if failed > 0 else "ok",
        }
    )

    return {
        "lanes": lane_outputs,
        "consensus": consensus,
        "stats": stats,
    }
