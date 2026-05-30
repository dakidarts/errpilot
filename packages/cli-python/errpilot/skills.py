from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List

from .config import get_config

DEFAULT_MAX_SELECTED = 4
DEFAULT_CONTEXT_MAX_CHARS = 5200

BUILTIN_SKILLS: List[Dict[str, Any]] = [
    {
        "id": "errpilot-dev-repro-loop",
        "name": "ErrPilot Dev Reproduction Loop",
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "keywords": ["traceback", "stack trace", "syntax", "failing test", "reproduce", "regression", "compile", "build"],
        "summary": "Use a deterministic reproduce -> isolate -> verify loop before changing code.",
        "content": "\n".join([
            "Industry standard dev flow:",
            "- Reproduce the failure with a single deterministic command and capture exact stderr.",
            "- Isolate the smallest failing unit (function/module/test) before broad refactors.",
            "- Add or update a failing regression test first when possible.",
            "- Apply a minimal patch, then rerun targeted tests followed by full validation.",
            "- Document root cause and why the patch is the narrowest safe change.",
        ]),
    },
    {
        "id": "errpilot-dev-static-quality-gates",
        "name": "ErrPilot Dev Static Quality Gates",
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "keywords": ["syntax", "lint", "type", "flake8", "ruff", "eslint", "tsc", "mypy", "compile", "check"],
        "summary": "Use established linters/typecheckers before relying on generated fixes.",
        "content": "\n".join([
            "Industry standard quality-gate order:",
            "- Run parser/syntax checkers first (fast fail).",
            "- Run linter/typechecker for semantic issues.",
            "- Run language test suite and project build after changes.",
            "- Prefer tool-native diagnostics over custom parsers when available.",
            "- Keep fixes compliant with formatter/linter conventions.",
        ]),
    },
    {
        "id": "errpilot-dev-dependency-discipline",
        "name": "ErrPilot Dev Dependency Discipline",
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "keywords": ["module not found", "import", "package", "version", "lockfile", "dependency", "transitive"],
        "summary": "Treat dependency faults as versioning and reproducibility problems first.",
        "content": "\n".join([
            "Industry standard dependency response:",
            "- Confirm lockfile integrity and package manager consistency.",
            "- Pin or constrain problematic versions; avoid broad upgrades in hot fixes.",
            "- Validate dependency changes with reproducible install + clean build.",
            "- Capture remediation in changelog/release note for team visibility.",
        ]),
    },
    {
        "id": "errpilot-prod-incident-triage",
        "name": "ErrPilot Prod Incident Triage",
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "keywords": ["incident", "outage", "sev", "pagerduty", "on-call", "customer impact", "5xx", "latency", "timeout"],
        "summary": "Follow SRE-style severity triage and blast-radius containment.",
        "content": "\n".join([
            "Industry standard production triage:",
            "- State severity, customer impact, and affected services first.",
            "- Contain blast radius before optimization (rate limit, feature flag, circuit breaker).",
            "- Prioritize fast mitigation over perfect long-term refactor during active incidents.",
            "- Keep clear timeline notes (detection, mitigation, recovery, follow-up).",
        ]),
    },
    {
        "id": "errpilot-prod-safe-rollout",
        "name": "ErrPilot Prod Safe Rollout and Rollback",
        "environment": "prod",
        "modes": ["fix"],
        "keywords": ["rollback", "canary", "deploy", "release", "hotfix", "feature flag", "blue green"],
        "summary": "Generate fixes with explicit rollback and guarded rollout strategy.",
        "content": "\n".join([
            "Industry standard rollout policy:",
            "- Prefer smallest reversible patch and protect behind feature flags when possible.",
            "- Define rollback trigger signals (error rate, latency, saturation) before deploy.",
            "- Use staged rollout (canary or partial traffic) rather than full blast deploy.",
            "- Include post-deploy verification commands and ownership handoff.",
        ]),
    },
    {
        "id": "errpilot-prod-observability-standards",
        "name": "ErrPilot Prod Observability Standards",
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "keywords": ["slo", "sla", "error budget", "latency", "throughput", "saturation", "golden signals", "metrics", "logs", "trace"],
        "summary": "Use golden signals and SLO-aware diagnostics for production decisions.",
        "content": "\n".join([
            "Industry standard observability checklist:",
            "- Correlate logs, metrics, and traces for the same incident window.",
            "- Track golden signals: latency, traffic, errors, saturation.",
            "- Avoid fixes that hide symptoms without improving SLO outcomes.",
            "- Record what to alert on next time to prevent delayed detection.",
        ]),
    },
]


def _normalize_environment(environment: Any) -> str:
    if isinstance(environment, str) and environment in {"auto", "dev", "prod"}:
        return environment
    return "auto"


def _normalize_line(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _strip_frontmatter(markdown: str) -> str:
    text = str(markdown or "").replace("\r\n", "\n")
    if not text.startswith("---\n"):
        return text
    end = text.find("\n---\n", 4)
    if end == -1:
        return text
    return text[end + 5 :]


def _summarize_markdown(markdown: str, max_chars: int = 900) -> str:
    body = _strip_frontmatter(markdown)
    body = re.sub(r"```[\s\S]*?```", " ", body)
    lines = []
    for raw in body.replace("\r", "").split("\n"):
        line = re.sub(r"^[-*]\s+", "", raw)
        line = re.sub(r"^#{1,6}\s+", "", line)
        line = _normalize_line(line)
        if line:
            lines.append(line)

    if not lines:
        return ""

    selected: List[str] = []
    total = 0
    for line in lines:
        if total + len(line) + 1 > max_chars:
            break
        selected.append(line)
        total += len(line) + 1
        if len(selected) >= 8:
            break
    return "\n".join(selected)


def _build_source_definitions(workspace_root: str, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    configured_custom = get_config("skills_custom_paths")
    configured_custom = configured_custom if isinstance(configured_custom, list) else []
    arg_custom = custom_paths or []

    home = str(Path.home())
    return [
        {"id": "errpilot-builtin", "platform": "errpilot", "kind": "builtin", "path": "errpilot://builtin/skills"},
        {"id": "codex-global", "platform": "codex", "kind": "dir", "path": str(Path(home) / ".codex" / "skills")},
        {"id": "claude-global", "platform": "claude", "kind": "dir", "path": str(Path(home) / ".claude" / "skills")},
        {"id": "codex-workspace", "platform": "codex", "kind": "dir", "path": str(Path(workspace_root) / ".codex" / "skills")},
        {"id": "claude-workspace", "platform": "claude", "kind": "dir", "path": str(Path(workspace_root) / ".claude" / "skills")},
        {"id": "vscode-workspace", "platform": "vscode", "kind": "json", "path": str(Path(workspace_root) / ".vscode" / "skills.json")},
        *[
            {"id": f"custom-{idx + 1}", "platform": "custom", "kind": "dir", "path": str(entry)}
            for idx, entry in enumerate(configured_custom)
        ],
        *[
            {"id": f"arg-custom-{idx + 1}", "platform": "custom", "kind": "dir", "path": str(entry)}
            for idx, entry in enumerate(arg_custom)
        ],
    ]


def _list_builtin_records() -> List[Dict[str, str]]:
    return sorted(
        [{"name": skill["name"], "location": skill["id"], "summary": skill.get("summary", "")} for skill in BUILTIN_SKILLS],
        key=lambda item: item["name"],
    )


def _list_records_from_dir(dir_path: str) -> List[Dict[str, str]]:
    root = Path(dir_path)
    if not root.exists() or not root.is_dir():
        return []

    records: List[Dict[str, str]] = []
    for child in root.iterdir():
        try:
            if not child.is_dir():
                continue
            skill_file = child / "SKILL.md"
            if not skill_file.exists():
                continue
            summary = _summarize_markdown(skill_file.read_text(encoding="utf-8"))
            records.append({"name": child.name, "location": str(skill_file), "summary": summary})
        except Exception:
            continue

    return sorted(records, key=lambda item: item["name"])


def _resolve_json_skill_path(json_path: str, maybe_path: Any) -> Path | None:
    if not isinstance(maybe_path, str) or not maybe_path.strip():
        return None
    candidate = Path(maybe_path.strip())
    if candidate.is_absolute():
        return candidate
    return (Path(json_path).parent / candidate).resolve()


def _list_records_from_json(file_path: str) -> List[Dict[str, str]]:
    path = Path(file_path)
    if not path.exists():
        return []

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return []

    skills = payload.get("skills") if isinstance(payload, dict) else None
    if not isinstance(skills, list):
        return []

    records: List[Dict[str, str]] = []
    for item in skills:
        if isinstance(item, str) and item.strip():
            records.append({"name": item.strip(), "location": str(path), "summary": ""})
            continue

        if not isinstance(item, dict):
            continue

        fallback_name = ""
        if isinstance(item.get("path"), str):
            raw_path = str(item.get("path")).strip().rstrip("/").rstrip("\\")
            if raw_path:
                fallback_name = Path(raw_path).stem

        name = next(
            (
                str(value).strip()
                for value in [item.get("name"), item.get("id"), item.get("title"), fallback_name]
                if isinstance(value, str) and value.strip()
            ),
            "",
        )
        if not name:
            continue

        summary = ""
        if isinstance(item.get("summary"), str) and item.get("summary", "").strip():
            summary = str(item.get("summary")).strip()
        elif isinstance(item.get("description"), str) and item.get("description", "").strip():
            summary = str(item.get("description")).strip()
        elif isinstance(item.get("content"), str):
            summary = _summarize_markdown(str(item.get("content")))

        skill_path = _resolve_json_skill_path(str(path), item.get("path"))
        if not summary and skill_path and skill_path.exists():
            try:
                summary = _summarize_markdown(skill_path.read_text(encoding="utf-8"))
            except Exception:
                summary = ""

        records.append({"name": name, "location": str(skill_path or path), "summary": summary})

    return sorted(records, key=lambda item: item["name"])


def _read_source_records(source: Dict[str, Any]) -> List[Dict[str, str]]:
    kind = source.get("kind")
    if kind == "builtin":
        return _list_builtin_records()
    if kind == "json":
        return _list_records_from_json(str(source.get("path") or ""))
    return _list_records_from_dir(str(source.get("path") or ""))


def detect_skill_sources(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    root = workspace_root or os.getcwd()
    sources = _build_source_definitions(root, custom_paths)

    discovered: List[Dict[str, Any]] = []
    for source in sources:
        records = _read_source_records(source)
        exists = True if source.get("kind") == "builtin" else Path(str(source.get("path") or "")).exists()
        discovered.append({
            **source,
            "exists": exists,
            "skillCount": len(records),
            "skills": [record["name"] for record in records],
        })
    return discovered


def _tokenize(text: Any) -> List[str]:
    return [token for token in re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip().split() if token]


def _infer_from_runtime(error_text: str) -> Dict[str, str]:
    lower = str(error_text or "").lower()
    if re.search(r"production|outage|incident|pagerduty|on-?call|sev\d|customer impact|error budget|rollback|5xx|latency|degraded|slo", lower):
        return {"environment": "prod", "reason": "runtime-signals"}

    prod_env_values = [
        os.getenv("NODE_ENV"),
        os.getenv("ENV"),
        os.getenv("APP_ENV"),
        os.getenv("RAILS_ENV"),
        os.getenv("DJANGO_ENV"),
        os.getenv("FLASK_ENV"),
        os.getenv("VERCEL_ENV"),
    ]
    normalized = [str(value).lower() for value in prod_env_values if value]
    if any(value in {"prod", "production"} for value in normalized):
        return {"environment": "prod", "reason": "environment-vars"}

    if os.getenv("KUBERNETES_SERVICE_HOST") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return {"environment": "prod", "reason": "runtime-platform"}

    return {"environment": "dev", "reason": "default-dev"}


def infer_skills_environment(requested_environment: str = "auto", error_text: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_from_runtime(error_text)
    return {
        "requested": "auto",
        "resolved": str(inferred.get("environment") or "dev"),
        "reason": str(inferred.get("reason") or "default-dev"),
    }


def _score_builtin(skill: Dict[str, Any], runtime: Dict[str, Any]) -> int:
    score = 0
    if skill.get("environment") == runtime["environment"]:
        score += 12
    if runtime["mode"] in (skill.get("modes") or []):
        score += 8

    tokens = runtime["tokens"]
    for keyword in skill.get("keywords") or []:
        keyword_tokens = _tokenize(keyword)
        if keyword_tokens and all(token in tokens for token in keyword_tokens):
            score += 4
    return score


def _score_external(record: Dict[str, Any], runtime: Dict[str, Any]) -> int:
    fields = f"{record.get('name', '')} {record.get('summary', '')}".lower()
    tokens = _tokenize(fields)
    if not tokens:
        return 0

    score = 0
    for token in tokens:
        if token in runtime["tokens"]:
            score += 1

    if re.search(r"prod|incident|sre|oncall|rollback|deploy", fields) and runtime["environment"] == "prod":
        score += 3
    if re.search(r"dev|lint|test|syntax|build|compile|type", fields) and runtime["environment"] == "dev":
        score += 3
    if runtime["mode"] == "fix" and re.search(r"fix|patch|rollback|deploy|safe", fields):
        score += 2

    return score


def _select_skills(mode: str, environment: str, error_text: str, sources: List[Dict[str, Any]], max_selected: int) -> List[Dict[str, Any]]:
    runtime = {
        "mode": "fix" if mode == "fix" else "analyze",
        "environment": "prod" if environment == "prod" else "dev",
        "tokens": set(_tokenize(error_text)),
    }

    builtins: List[Dict[str, Any]] = []
    for skill in BUILTIN_SKILLS:
        score = _score_builtin(skill, runtime)
        if score <= 0:
            continue
        builtins.append({
            "id": skill["id"],
            "name": skill["name"],
            "sourceId": "errpilot-builtin",
            "sourceType": "builtin",
            "sourcePlatform": "errpilot",
            "environment": skill["environment"],
            "summary": skill.get("summary", ""),
            "content": skill.get("content", ""),
            "score": score,
        })

    builtins.sort(key=lambda entry: (-int(entry.get("score", 0)), str(entry.get("name") or "")))

    externals: List[Dict[str, Any]] = []
    for source in sources:
        if not source.get("exists") or source.get("kind") == "builtin":
            continue
        records = _read_source_records(source)
        for record in records:
            score = _score_external(record, runtime)
            if score <= 0:
                continue
            externals.append({
                "id": f"{source.get('id')}:{record.get('name')}",
                "name": record.get("name"),
                "sourceId": source.get("id"),
                "sourceType": "external",
                "sourcePlatform": source.get("platform") or "custom",
                "sourcePath": source.get("path") or "",
                "environment": "auto",
                "summary": record.get("summary", ""),
                "content": record.get("summary", ""),
                "score": score,
            })

    externals.sort(key=lambda entry: (-int(entry.get("score", 0)), str(entry.get("name") or "")))

    limit = max(1, min(8, int(max_selected or DEFAULT_MAX_SELECTED)))
    selected: List[Dict[str, Any]] = []

    min_builtins = 2 if runtime["environment"] == "prod" else 1
    for entry in builtins:
        builtin_count = len([skill for skill in selected if skill.get("sourceType") == "builtin"])
        if len(selected) >= limit or builtin_count >= min_builtins:
            break
        selected.append(entry)

    for entry in builtins:
        if len(selected) >= limit:
            break
        if any(skill.get("id") == entry.get("id") for skill in selected):
            continue
        selected.append(entry)

    for entry in externals:
        if len(selected) >= limit:
            break
        selected.append(entry)

    return selected


def _trim_context(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    return f"{text[: max_chars - 32].rstrip()}\n[skills-context-truncated]"


def _build_prompt_context(mode: str, environment: str, selected_skills: List[Dict[str, Any]], active_sources: List[Dict[str, Any]]) -> str:
    if not selected_skills:
        return ""

    lines: List[str] = [f"ErrPilot skills runtime: mode={mode}, environment={environment}"]
    if active_sources:
        lines.append("Detected skill sources:")
        for source in active_sources[:10]:
            lines.append(f"- {source.get('platform')} ({source.get('path')}) => {source.get('skillCount')} skill(s)")
    lines.append("Apply these skill playbooks only when they reduce risk and match the observed failure.")

    for idx, skill in enumerate(selected_skills, start=1):
        if skill.get("sourceType") == "builtin":
            label = f"{skill.get('name')} [builtin:{skill.get('environment')}]"
        else:
            label = f"{skill.get('name')} [external:{skill.get('sourcePlatform', 'custom')}]"
        lines.append(f"Skill {idx}: {label}")
        if skill.get("summary"):
            lines.append(f"Summary: {skill.get('summary')}")
        if skill.get("content"):
            lines.append(f"Guidance:\n{skill.get('content')}")

    return "\n".join(lines)


def build_skills_context(
    workspace_root: str | None = None,
    enabled: bool | None = None,
    custom_paths: List[str] | None = None,
    mode: str = "analyze",
    environment: str | None = None,
    error_text: str = "",
    max_selected: int | None = None,
) -> Dict[str, Any]:
    is_enabled = enabled if isinstance(enabled, bool) else bool(get_config("skills_enabled"))
    requested_environment = _normalize_environment(environment if isinstance(environment, str) else get_config("skills_environment"))

    if not is_enabled:
        return {
            "enabled": False,
            "text": "",
            "mode": "fix" if mode == "fix" else "analyze",
            "environment": None,
            "requested_environment": requested_environment,
            "environment_reason": "disabled",
            "selected_skills": [],
            "sources": [],
        }

    root = workspace_root or os.getcwd()
    sources = detect_skill_sources(root, custom_paths)
    active_sources = [source for source in sources if source.get("exists") and int(source.get("skillCount") or 0) > 0]
    env = infer_skills_environment(requested_environment=requested_environment, error_text=error_text)

    effective_max = max_selected
    if effective_max is None:
        raw = get_config("skills_max_selected")
        effective_max = int(raw) if isinstance(raw, (int, float)) else DEFAULT_MAX_SELECTED

    selected = _select_skills(
        mode=mode,
        environment=str(env.get("resolved") or "dev"),
        error_text=error_text,
        sources=sources,
        max_selected=int(effective_max),
    )

    context_max = get_config("skills_context_max_chars")
    context_max_chars = int(context_max) if isinstance(context_max, (int, float)) else DEFAULT_CONTEXT_MAX_CHARS
    if context_max_chars < 400:
        context_max_chars = DEFAULT_CONTEXT_MAX_CHARS

    text = _trim_context(
        _build_prompt_context(
            mode="fix" if mode == "fix" else "analyze",
            environment=str(env.get("resolved") or "dev"),
            selected_skills=selected,
            active_sources=active_sources,
        ),
        context_max_chars,
    )

    return {
        "enabled": True,
        "text": text,
        "mode": "fix" if mode == "fix" else "analyze",
        "environment": str(env.get("resolved") or "dev"),
        "requested_environment": str(env.get("requested") or "auto"),
        "environment_reason": str(env.get("reason") or "default-dev"),
        "selected_skills": [
            {
                "id": skill.get("id"),
                "name": skill.get("name"),
                "sourceId": skill.get("sourceId"),
                "sourceType": skill.get("sourceType"),
                "sourcePlatform": skill.get("sourcePlatform") or "errpilot",
                "environment": skill.get("environment"),
                "score": skill.get("score"),
                "summary": skill.get("summary") or "",
            }
            for skill in selected
        ],
        "sources": sources,
    }
