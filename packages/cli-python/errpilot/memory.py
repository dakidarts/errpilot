from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, List

from .config import get_config
from .redact import redact_text

MEMORY_DIR = ".errpilot"
MEMORY_FILE = "team-memory.json"
DEFAULT_TOP_K = 5
DEFAULT_MAX_CHARS = 2400
DEFAULT_MAX_ENTRIES = 1200

BUILTIN_MEMORY_PATTERNS: List[Dict[str, Any]] = [
    {
        "id": "builtin-dev-null-guard",
        "ts": "2025-01-01T00:00:00.000Z",
        "signature": "TypeError: cannot read property of undefined",
        "language": "javascript",
        "provider": "errpilot",
        "model": "builtin-memory",
        "outcome": "accepted",
        "summary": "Add null/undefined guard before property access and return early when input is invalid.",
        "diffPreview": "if (value == null) return\nreturn value.property",
        "tags": ["builtin", "dev", "null-guard"],
        "environment": "dev",
        "modes": ["analyze", "fix"],
    },
    {
        "id": "builtin-dev-import-fix",
        "ts": "2025-01-01T00:00:00.000Z",
        "signature": "ModuleNotFoundError / Cannot find module",
        "language": "python",
        "provider": "errpilot",
        "model": "builtin-memory",
        "outcome": "accepted",
        "summary": "Pin dependency version, reinstall lockfile state, then rerun syntax/lint/test gates.",
        "diffPreview": "pip install -r requirements.txt\npython -m pytest",
        "tags": ["builtin", "dev", "dependencies"],
        "environment": "dev",
        "modes": ["analyze", "fix"],
    },
    {
        "id": "builtin-prod-rollback",
        "ts": "2025-01-01T00:00:00.000Z",
        "signature": "SEV1 production incident with elevated 5xx",
        "language": "unknown",
        "provider": "errpilot",
        "model": "builtin-memory",
        "outcome": "accepted",
        "summary": "Use staged rollback + feature flag containment before broad refactor during incident.",
        "diffPreview": "disable feature flag\nrollback deployment\nverify error budget burn rate",
        "tags": ["builtin", "prod", "rollback"],
        "environment": "prod",
        "modes": ["fix"],
    },
    {
        "id": "builtin-prod-hotfix-skip-tests",
        "ts": "2025-01-01T00:00:00.000Z",
        "signature": "hotfix without targeted verification",
        "language": "unknown",
        "provider": "errpilot",
        "model": "builtin-memory",
        "outcome": "rejected",
        "summary": "Rejected pattern: broad hotfixes without narrow reproduction and rollback criteria.",
        "diffPreview": "large multi-file patch without verification steps",
        "tags": ["builtin", "prod", "rejected"],
        "environment": "prod",
        "modes": ["fix"],
    },
]


def _normalize_environment(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "dev", "prod"}:
        return value
    return "auto"


def _normalize_mode(value: Any) -> str:
    return "fix" if str(value or "") == "fix" else "analyze"


def _normalize_outcome(value: Any) -> str:
    raw = str(value or "accepted").lower()
    if raw in {"accepted", "rejected"}:
        return raw
    return "accepted"


def _normalize_text(text: Any) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]+", " ", str(text or "").lower())).strip()


def _tokenize(text: Any) -> set[str]:
    return {token for token in _normalize_text(text).split(" ") if token}


def _similarity(a: Any, b: Any) -> float:
    aset = _tokenize(a)
    bset = _tokenize(b)
    if not aset or not bset:
        return 0.0
    common = len(aset.intersection(bset))
    return float(common / max(len(aset), len(bset)))


def _trim_text(value: Any, max_len: int = 3000) -> str:
    return str(value or "")[: max(0, int(max_len))]


def _normalize_entry(entry: Dict[str, Any], fallback_id: str = "", fallback_ts: str = "") -> Dict[str, Any]:
    mode_value = entry.get("mode") if isinstance(entry, dict) else None
    mode_list = [
        _normalize_mode(item)
        for item in ((entry.get("modes") if isinstance(entry, dict) and isinstance(entry.get("modes"), list) else []) or [])
        if str(item).strip()
    ]
    if not mode_list and isinstance(mode_value, str) and mode_value.strip():
        mode_list = [_normalize_mode(mode_value)]

    return {
        "id": str((entry or {}).get("id") or fallback_id or f"{int(time.time() * 1000)}-{os.urandom(3).hex()}"),
        "ts": str((entry or {}).get("ts") or fallback_ts or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
        "signature": str((entry or {}).get("signature") or ""),
        "language": str((entry or {}).get("language") or "unknown"),
        "provider": str((entry or {}).get("provider") or "unknown"),
        "model": str((entry or {}).get("model") or "unknown"),
        "outcome": _normalize_outcome((entry or {}).get("outcome")),
        "summary": str((entry or {}).get("summary") or ""),
        "diffPreview": _trim_text((entry or {}).get("diffPreview") or "", 3000),
        "tags": [str(item) for item in ((entry or {}).get("tags") or [])] if isinstance((entry or {}).get("tags"), list) else [],
        "environment": _normalize_environment((entry or {}).get("environment")),
        "modes": mode_list,
    }


def team_memory_path(root_dir: str | Path | None = None) -> Path:
    base = Path(root_dir or Path.cwd()).resolve()
    return base / MEMORY_DIR / MEMORY_FILE


def _parse_entries_payload(payload: Any) -> List[Dict[str, Any]]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict) and isinstance(payload.get("entries"), list):
        return [item for item in payload.get("entries") if isinstance(item, dict)]
    return []


def _load_entries_from_file(file_path: Path) -> List[Dict[str, Any]]:
    if not file_path.exists():
        return []
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8"))
    except Exception:
        return []

    items = _parse_entries_payload(payload)
    out: List[Dict[str, Any]] = []
    for index, item in enumerate(items, start=1):
        out.append(_normalize_entry(item, fallback_id=f"{file_path.name}-{index}", fallback_ts="1970-01-01T00:00:00Z"))
    return out


def load_team_memory(root_dir: str | Path | None = None) -> Dict[str, Any]:
    entries = _load_entries_from_file(team_memory_path(root_dir))
    return {"entries": entries}


def save_team_memory(data: Dict[str, Any], root_dir: str | Path | None = None) -> None:
    file_path = team_memory_path(root_dir)
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def _build_source_definitions(root_dir: str, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    configured_custom = get_config("memory_custom_paths")
    configured_custom = configured_custom if isinstance(configured_custom, list) else []
    arg_custom = custom_paths or []
    home = Path.home()

    return [
        {"id": "errpilot-builtin-memory", "platform": "errpilot", "kind": "builtin", "path": "errpilot://builtin/memory"},
        {"id": "workspace-memory", "platform": "workspace", "kind": "json", "path": str(team_memory_path(root_dir))},
        {"id": "codex-workspace-memory", "platform": "codex", "kind": "json", "path": str(Path(root_dir) / ".codex" / MEMORY_FILE)},
        {"id": "claude-workspace-memory", "platform": "claude", "kind": "json", "path": str(Path(root_dir) / ".claude" / MEMORY_FILE)},
        {"id": "vscode-workspace-memory", "platform": "vscode", "kind": "json", "path": str(Path(root_dir) / ".vscode" / MEMORY_FILE)},
        *[
            {"id": f"custom-memory-{idx + 1}", "platform": "custom", "kind": "json_or_dir", "path": str(item)}
            for idx, item in enumerate(configured_custom)
        ],
        *[
            {"id": f"arg-custom-memory-{idx + 1}", "platform": "custom", "kind": "json_or_dir", "path": str(item)}
            for idx, item in enumerate(arg_custom)
        ],
        {"id": "codex-global-memory", "platform": "codex", "kind": "json", "path": str(home / ".codex" / MEMORY_FILE)},
        {"id": "claude-global-memory", "platform": "claude", "kind": "json", "path": str(home / ".claude" / MEMORY_FILE)},
    ]


def _resolve_json_or_dir_source(source: Dict[str, Any], root_dir: str) -> Dict[str, Any]:
    if source.get("kind") != "json_or_dir":
        return source

    target = Path(str(source.get("path") or ""))
    if not target.is_absolute():
        target = Path(root_dir) / target

    try:
        if target.is_dir():
            out = dict(source)
            out["kind"] = "json"
            out["path"] = str(target / MEMORY_FILE)
            return out
    except Exception:
        pass

    out = dict(source)
    out["kind"] = "json"
    out["path"] = str(target)
    return out


def _read_source_entries(source: Dict[str, Any]) -> List[Dict[str, Any]]:
    if source.get("kind") == "builtin":
        return [_normalize_entry(item) for item in BUILTIN_MEMORY_PATTERNS]
    return _load_entries_from_file(Path(str(source.get("path") or "")))


def _summarize_entries(entries: List[Dict[str, Any]]) -> Dict[str, Any]:
    total = len(entries)
    accepted = sum(1 for entry in entries if str(entry.get("outcome") or "") == "accepted")
    rejected = sum(1 for entry in entries if str(entry.get("outcome") or "") == "rejected")
    acceptance = round((accepted / total), 2) if total else 0.0
    return {
        "total": total,
        "accepted": accepted,
        "rejected": rejected,
        "acceptanceRate": acceptance,
    }


def detect_memory_sources(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    root = workspace_root or os.getcwd()
    sources = [_resolve_json_or_dir_source(item, root) for item in _build_source_definitions(root, custom_paths)]

    out: List[Dict[str, Any]] = []
    for source in sources:
        entries = _read_source_entries(source)
        summary = _summarize_entries(entries)
        exists = True if source.get("kind") == "builtin" else Path(str(source.get("path") or "")).exists()
        out.append({
            **source,
            "exists": exists,
            "entryCount": int(summary.get("total") or 0),
            "accepted": int(summary.get("accepted") or 0),
            "rejected": int(summary.get("rejected") or 0),
        })
    return out


def _gather_entries_from_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for source in sources:
        if not source.get("exists") and source.get("kind") != "builtin":
            continue
        entries = _read_source_entries(source)
        for entry in entries:
            enriched = dict(entry)
            enriched["sourceId"] = source.get("id")
            enriched["sourcePlatform"] = source.get("platform")
            enriched["sourcePath"] = source.get("path")
            enriched["sourceKind"] = source.get("kind")
            out.append(enriched)
    return out


def _infer_from_runtime(query: str) -> Dict[str, str]:
    text = str(query or "").lower()
    if re.search(r"production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget", text):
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
    normalized = [str(value).lower() for value in env_values if value]
    if any(value in {"prod", "production"} for value in normalized):
        return {"environment": "prod", "reason": "environment-vars"}

    if os.getenv("KUBERNETES_SERVICE_HOST") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return {"environment": "prod", "reason": "runtime-platform"}

    return {"environment": "dev", "reason": "default-dev"}


def infer_memory_environment(requested_environment: str = "auto", query: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_from_runtime(query)
    return {
        "requested": "auto",
        "resolved": str(inferred.get("environment") or "dev"),
        "reason": str(inferred.get("reason") or "default-dev"),
    }


def _score_entry(query: str, entry: Dict[str, Any], mode: str, environment: str) -> float:
    haystack = "\n".join([
        str(entry.get("signature") or ""),
        str(entry.get("summary") or ""),
        str(entry.get("diffPreview") or ""),
    ])
    score = _similarity(query, haystack)
    if score <= 0:
        return 0.0

    if str(entry.get("outcome") or "") == "accepted":
        score *= 1.08
    if str(entry.get("outcome") or "") == "rejected":
        score *= 0.92

    hit_env = str(entry.get("environment") or "")
    if hit_env and hit_env != "auto":
        score *= 1.2 if hit_env == environment else 0.86

    hit_modes = entry.get("modes") if isinstance(entry.get("modes"), list) else []
    if hit_modes:
        score *= 1.12 if mode in hit_modes else 0.9

    return round(score, 4)


def _dedupe_hits(hits: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for item in hits:
        key = f"{item.get('sourceId')}:{_normalize_text(item.get('signature'))}:{_normalize_text(item.get('summary'))}:{item.get('outcome')}"
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def search_similar_fixes(
    query: str,
    root_dir: str | Path | None = None,
    top_k: int | None = None,
    mode: str = "fix",
    environment: str | None = None,
    custom_paths: List[str] | None = None,
) -> List[Dict[str, Any]]:
    text = str(query or "").strip()
    if not text:
        return []

    root = str(Path(root_dir or os.getcwd()).resolve())
    env = infer_memory_environment(
        requested_environment=environment if isinstance(environment, str) else str(get_config("memory_environment") or "auto"),
        query=text,
    )

    top_raw = top_k if top_k is not None else get_config("memory_top_k")
    effective_top_k = int(top_raw if isinstance(top_raw, (int, float)) else DEFAULT_TOP_K)
    effective_top_k = max(1, min(12, effective_top_k))

    sources = detect_memory_sources(root, custom_paths)
    entries = _gather_entries_from_sources(sources)
    ranked: List[Dict[str, Any]] = []
    for entry in entries:
        score = _score_entry(text, entry, _normalize_mode(mode), str(env.get("resolved") or "dev"))
        if score <= 0:
            continue
        hit = dict(entry)
        hit["score"] = score
        ranked.append(hit)

    ranked.sort(key=lambda item: (float(item.get("score") or 0), str(item.get("ts") or "")), reverse=True)
    selected = _dedupe_hits(ranked)[:effective_top_k]
    return [
        {
            "id": item.get("id"),
            "ts": item.get("ts"),
            "signature": item.get("signature"),
            "language": item.get("language"),
            "provider": item.get("provider"),
            "model": item.get("model"),
            "outcome": item.get("outcome"),
            "summary": item.get("summary"),
            "diffPreview": item.get("diffPreview"),
            "tags": item.get("tags") or [],
            "environment": item.get("environment"),
            "modes": item.get("modes") or [],
            "score": item.get("score"),
            "sourceId": item.get("sourceId"),
            "sourcePlatform": item.get("sourcePlatform"),
            "sourcePath": item.get("sourcePath"),
            "sourceKind": item.get("sourceKind"),
        }
        for item in selected
    ]


def _trim_context(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    return f"{text[: max_chars - 32].rstrip()}\n[memory-context-truncated]"


def _build_memory_prompt_context(
    mode: str,
    environment: str,
    hits: List[Dict[str, Any]],
    stats: Dict[str, Any],
    active_sources: List[Dict[str, Any]],
) -> str:
    if not hits:
        return ""

    lines: List[str] = [f"ErrPilot memory runtime: mode={mode}, environment={environment}"]
    lines.append(f"Memory acceptance={int(round(float(stats.get('acceptanceRate') or 0.0) * 100))}% ({stats.get('accepted', 0)}/{stats.get('total', 0)})")
    if active_sources:
        lines.append("Detected memory sources:")
        for source in active_sources[:10]:
            lines.append(f"- {source.get('platform')} ({source.get('path')}) => {source.get('entryCount', 0)} entries")
    lines.append("Use accepted patterns as hints, and avoid reusing rejected patterns without re-triage.")

    for idx, hit in enumerate(hits, start=1):
        lines.append(f"Match {idx}: [{hit.get('outcome')}] score={hit.get('score')} source={hit.get('sourcePlatform')}/{hit.get('sourceId')}")
        if hit.get("signature"):
            lines.append(f"Signature: {hit.get('signature')}")
        if hit.get("summary"):
            lines.append(f"Summary: {hit.get('summary')}")
        if hit.get("diffPreview"):
            lines.append(f"Diff hint:\n{_trim_text(hit.get('diffPreview'), 280)}")

    return "\n".join(lines)


def build_memory_context(
    query: str,
    workspace_root: str | None = None,
    enabled: bool | None = None,
    top_k: int | None = None,
    max_chars: int | None = None,
    mode: str = "fix",
    environment: str | None = None,
    custom_paths: List[str] | None = None,
) -> Dict[str, Any]:
    configured_enabled = get_config("memory_enabled")
    legacy_enabled = get_config("team_memory_enabled")
    if isinstance(enabled, bool):
        is_enabled = enabled
    elif isinstance(configured_enabled, bool):
        is_enabled = configured_enabled
    else:
        is_enabled = legacy_enabled is not False

    requested_environment = _normalize_environment(environment if isinstance(environment, str) else get_config("memory_environment"))
    resolved_mode = _normalize_mode(mode)

    if not is_enabled:
        return {
            "enabled": False,
            "text": "",
            "matches": [],
            "reason": "disabled",
            "mode": resolved_mode,
            "environment": None,
            "requested_environment": requested_environment,
            "environment_reason": "disabled",
            "stats": {"total": 0, "accepted": 0, "rejected": 0, "acceptanceRate": 0.0},
            "sources": [],
        }

    root = workspace_root or os.getcwd()
    env = infer_memory_environment(requested_environment=requested_environment, query=query)
    matches = search_similar_fixes(
        query=query,
        root_dir=root,
        top_k=top_k,
        mode=resolved_mode,
        environment=str(env.get("resolved") or "dev"),
        custom_paths=custom_paths,
    )

    sources = detect_memory_sources(root, custom_paths)
    active_sources = [source for source in sources if source.get("exists") or source.get("kind") == "builtin"]
    all_entries = _gather_entries_from_sources(active_sources)
    team_only = [entry for entry in all_entries if str(entry.get("sourceKind") or "") != "builtin"]
    stats = _summarize_entries(team_only)

    max_raw = max_chars if max_chars is not None else get_config("memory_max_chars")
    effective_max_chars = int(max_raw if isinstance(max_raw, (int, float)) else DEFAULT_MAX_CHARS)
    if effective_max_chars < 300:
        effective_max_chars = DEFAULT_MAX_CHARS

    if not matches:
        return {
            "enabled": True,
            "text": "",
            "matches": [],
            "reason": "no_hits",
            "mode": resolved_mode,
            "environment": str(env.get("resolved") or "dev"),
            "requested_environment": str(env.get("requested") or "auto"),
            "environment_reason": str(env.get("reason") or "default-dev"),
            "stats": stats,
            "sources": sources,
        }

    text = _trim_context(
        _build_memory_prompt_context(
            mode=resolved_mode,
            environment=str(env.get("resolved") or "dev"),
            hits=matches,
            stats=stats,
            active_sources=active_sources,
        ),
        effective_max_chars,
    )

    return {
        "enabled": True,
        "text": text,
        "matches": matches,
        "reason": "ok",
        "mode": resolved_mode,
        "environment": str(env.get("resolved") or "dev"),
        "requested_environment": str(env.get("requested") or "auto"),
        "environment_reason": str(env.get("reason") or "default-dev"),
        "stats": stats,
        "sources": sources,
    }


def team_memory_stats(root_dir: str | Path | None = None, custom_paths: List[str] | None = None) -> Dict[str, Any]:
    root = str(Path(root_dir or os.getcwd()).resolve())
    sources = detect_memory_sources(root, custom_paths)
    active_sources = [source for source in sources if source.get("exists") or source.get("kind") == "builtin"]
    entries = _gather_entries_from_sources(active_sources)
    team_only = [entry for entry in entries if str(entry.get("sourceKind") or "") != "builtin"]
    summary = _summarize_entries(team_only)
    return {
        **summary,
        "sources": sources,
    }


def record_team_memory_entry(entry: Dict[str, Any], root_dir: str | Path | None = None) -> Dict[str, Any]:
    data = load_team_memory(root_dir)
    # Persist only redacted content — team memory files live in the workspace
    # and may be committed; LLM output and diffs can contain secrets.
    redacted_entry = dict(entry or {})
    for field in ("signature", "summary", "diff_preview", "diffPreview"):
        if field in redacted_entry:
            redacted_entry[field] = redact_text(str(redacted_entry[field] or ""))["redacted"]
    next_entry = _normalize_entry(redacted_entry)

    configured_max = get_config("memory_max_entries")
    if not isinstance(configured_max, (int, float)):
        configured_max = get_config("team_memory_max_entries")
    cap = int(configured_max) if isinstance(configured_max, (int, float)) and configured_max > 0 else DEFAULT_MAX_ENTRIES
    cap = min(5000, cap)

    entries = list(data.get("entries") or [])
    entries.append(next_entry)
    if len(entries) > cap:
        entries = entries[-cap:]
    data["entries"] = entries
    save_team_memory(data, root_dir)
    return next_entry
