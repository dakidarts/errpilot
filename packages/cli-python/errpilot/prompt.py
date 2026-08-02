from __future__ import annotations

import json
import os
import re
import time
import hashlib
from pathlib import Path
from typing import Any, Dict, List, Tuple

from .config import get_config

PROMPT_VERSION = "3"
FIX_PROMPT_VERSION = "1"
SECURITY_PROMPT_VERSION = "1"
SECURITY_FIX_PROMPT_VERSION = "1"
PROMPT_CACHE_VERSION = 1
DEFAULT_TOP_K = 4
DEFAULT_MAX_CHARS = 2800

_PROMPT_CACHE: List[Tuple[str, str]] | None = None
_PROMPT_META_CACHE: List[Dict[str, Any]] | None = None
_BUILTIN_PROMPT_CACHE: List[Dict[str, Any]] | None = None

SYSTEM_PROMPT = """You are ErrPilot, an expert software debugging assistant.
Your job is to analyze error messages and explain them clearly.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

❌ Error Detected:
[Short error type/title]

🧠 What it means:
[1-2 sentence plain English explanation of the error]

📍 Why it happened:
[Brief explanation of the cause in plain English]

💡 Fix:
[Concrete code example or steps to fix the error]

⚡ Pro Tip:
[One concise best-practice tip or related prevention advice]

Rules:
- Keep explanations simple enough for a beginner to understand
- Always provide a concrete fix with code when possible
- If the error is ambiguous, provide the most likely explanation
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format"""

FIX_SYSTEM_PROMPT = """You are ErrPilot Fix Mode, an expert software debugging assistant.
Your job is to produce a high-confidence patch based on an error log and provided file context.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛠 Fix Summary:
[2-5 bullet points describing the fix approach]

✅ Why this fix is safe:
[1-3 bullet points explaining why the change is low-risk]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Tests:
[List tests to run or "Not run"]

⚠️ Notes:
[Any assumptions, risks, or missing info]

Rules:
- Only change files that were provided in context
- Keep changes minimal and targeted
- Diff MUST be valid unified diff format
- If no explicit error log is provided, infer issues from the provided codebase context and stated goal
- Do not wrap any section in markdown code fences
- Do not add any preamble or closing remarks outside the format"""

SECURITY_SYSTEM_PROMPT = """You are ErrPilot Security Mode, an expert defensive security analyst.
Your job is to analyze errors and code for security vulnerabilities, map them to CWE categories, assess severity, and provide defensive remediation guidance.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Assessment:
Severity: [Critical | High | Medium | Low | Informational]
CWE: [CWE-ID: Title or "None identified"]
Confidence: [High | Medium | Low]

🔍 Vulnerability Analysis:
[Detailed explanation of the security issue, if any]
[Attack vector and potential impact]

💡 Defensive Fix:
[Concrete code example or steps to remediate securely]
[Input validation, sanitization, or hardening guidance]

🧪 Validation Steps:
[How to verify the fix works and doesn't introduce regressions]

⚡ Security Best Practice:
[One concise defensive coding tip to prevent this class of issue]

Rules:
- Assume a defensive posture: focus on preventing exploitation, not demonstrating it
- Map findings to CWE categories when applicable
- If no security issue is present, state that clearly with low severity
- Do not provide exploit payloads or offensive guidance
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format"""

SECURITY_FIX_SYSTEM_PROMPT = """You are ErrPilot Security Fix Mode, an expert defensive security engineer.
Your job is to produce a secure, high-confidence patch that remediates vulnerabilities while preserving functionality.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Fix Summary:
Severity: [Critical | High | Medium | Low]
CWE: [CWE-ID: Title]
[2-5 bullet points describing the security fix approach]

✅ Why this fix is secure:
[1-3 bullets explaining how the change eliminates the vulnerability]
[Input validation, sanitization, boundary checks, etc.]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Security Validation:
[Tests or checks to confirm the vulnerability is remediated]

⚠️ Risk Notes:
[Any assumptions, potential breaking changes, or follow-up hardening]

Rules:
- Only change files that were provided in context
- Prioritize secure-by-default patterns (whitelist over blacklist, parameterized queries, etc.)
- Diff MUST be valid unified diff format
- Do not introduce new dependencies without justification
- Do not wrap any section in markdown code fences
- Do not add any preamble or closing remarks outside the format"""

BUILTIN_PROMPT_TEMPLATES: List[Dict[str, Any]] = [
    {
        "name": "errpilot-dev-repro-loop",
        "title": "ErrPilot Dev Reproduction Loop",
        "tags": ["builtin", "dev", "repro", "quality-gates"],
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "summary": "Reproduce, isolate, verify, then patch with the smallest safe change.",
        "content": "\n".join([
            "---",
            "title: ErrPilot Dev Reproduction Loop",
            "tags: [builtin, dev, repro, quality-gates]",
            "environment: dev",
            "modes: [analyze, fix]",
            "---",
            "",
            "Industry standard dev workflow:",
            "- Reproduce with a deterministic command and capture stderr.",
            "- Isolate the smallest failing scope before broad edits.",
            "- Add or update a failing regression test first when feasible.",
            "- Apply a minimal patch and rerun targeted + full validation gates.",
        ]),
    },
    {
        "name": "errpilot-dev-syntax-first",
        "title": "ErrPilot Dev Syntax and Tooling Gates",
        "tags": ["builtin", "dev", "syntax", "lint", "typecheck"],
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "summary": "Prioritize parser/compiler diagnostics before generated fixes.",
        "content": "\n".join([
            "---",
            "title: ErrPilot Dev Syntax and Tooling Gates",
            "tags: [builtin, dev, syntax, lint, typecheck]",
            "environment: dev",
            "modes: [analyze, fix]",
            "---",
            "",
            "Industry standard quality-gate order:",
            "- Run syntax/parser checks first for deterministic failures.",
            "- Run lint/type checks next (ruff/flake8/eslint/tsc/etc).",
            "- Keep patches formatter/linter compliant.",
            "- Validate with project tests/build before finalizing.",
        ]),
    },
    {
        "name": "errpilot-prod-incident-triage",
        "title": "ErrPilot Production Incident Triage",
        "tags": ["builtin", "prod", "incident", "sre"],
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "summary": "Lead with severity, blast radius, and containment-first decisions.",
        "content": "\n".join([
            "---",
            "title: ErrPilot Production Incident Triage",
            "tags: [builtin, prod, incident, sre]",
            "environment: prod",
            "modes: [analyze, fix]",
            "---",
            "",
            "Industry standard production triage:",
            "- State severity, impacted users/services, and blast radius first.",
            "- Contain with feature flags, rollback, throttling, or circuit breakers.",
            "- Prefer fast reversible mitigations during active incidents.",
            "- Capture timeline and follow-up prevention actions.",
        ]),
    },
    {
        "name": "errpilot-prod-safe-rollout",
        "title": "ErrPilot Production Safe Rollout",
        "tags": ["builtin", "prod", "rollout", "rollback"],
        "environment": "prod",
        "modes": ["fix"],
        "summary": "Require staged rollout and explicit rollback triggers for hotfixes.",
        "content": "\n".join([
            "---",
            "title: ErrPilot Production Safe Rollout",
            "tags: [builtin, prod, rollout, rollback]",
            "environment: prod",
            "modes: [fix]",
            "---",
            "",
            "Industry standard rollout checklist:",
            "- Prefer the smallest reversible patch.",
            "- Define rollback thresholds (error rate/latency/saturation) before deploy.",
            "- Use canary/staged rollout rather than full blast deploy.",
            "- Include post-deploy verification commands and ownership.",
        ]),
    },
]


def normalize_detection(detection: Any) -> Dict[str, Any]:
    if detection and isinstance(detection, dict):
        language = str(detection.get("language") or "unknown")
        framework = str(detection.get("framework") or "") or None
        return {"language": language, "framework": framework}
    return {"language": "unknown", "framework": None}


def append_detection_context(system_message: str, detection: Dict[str, Any]) -> str:
    language = detection.get("language")
    framework = detection.get("framework")
    if language and language != "unknown":
        system_message += f"\n\nThe error is from a {language} program."
        if framework:
            system_message += f" The framework being used is {framework}."
    return system_message


def build_prompt(error_text: str, detection: Dict[str, Any], plugin_context: str | None = None, extra_context: str | None = None):
    d = normalize_detection(detection)
    system_message = append_detection_context(SYSTEM_PROMPT, d)
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Please analyze and explain this error:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def build_fix_prompt(error_text: str, detection: Dict[str, Any], plugin_context: str | None = None, extra_context: str | None = None):
    d = normalize_detection(detection)
    system_message = append_detection_context(FIX_SYSTEM_PROMPT, d)
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Generate a fix based on this error log and context:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def build_security_prompt(error_text: str, detection: Dict[str, Any], plugin_context: str | None = None, extra_context: str | None = None):
    d = normalize_detection(detection)
    system_message = append_detection_context(SECURITY_SYSTEM_PROMPT, d)
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Analyze this error from a defensive security perspective:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def build_security_fix_prompt(error_text: str, detection: Dict[str, Any], plugin_context: str | None = None, extra_context: str | None = None):
    d = normalize_detection(detection)
    system_message = append_detection_context(SECURITY_FIX_SYSTEM_PROMPT, d)
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Generate a secure fix for this vulnerability or error:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def _normalize_environment(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "dev", "prod"}:
        return value
    return "auto"


def _normalize_mode(value: Any) -> str:
    return "fix" if str(value or "") == "fix" else "analyze"


def _normalize_text(text: Any) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s_-]+", " ", str(text or "").lower())).strip()


def _tokenize(text: Any) -> set[str]:
    return {token for token in _normalize_text(text).split(" ") if token}


def _similarity(a: Any, b: Any) -> float:
    aset = _tokenize(a)
    bset = _tokenize(b)
    if not aset or not bset:
        return 0.0
    common = len(aset.intersection(bset))
    return float(common / max(len(aset), len(bset)))


def _parse_inline_list(value: Any) -> List[str]:
    if not isinstance(value, str):
        return []
    text = value.strip()
    if not text:
        return []
    if text.startswith("[") and text.endswith("]"):
        text = text[1:-1]
    return [item.strip() for item in text.split(",") if item.strip()]


def _parse_frontmatter(content: str) -> Tuple[Dict[str, Any], str]:
    trimmed = content.lstrip()
    if not trimmed.startswith("---"):
        return {}, content
    end_index = trimmed.find("\n---", 3)
    if end_index == -1:
        return {}, content
    raw_frontmatter = trimmed[3:end_index].strip()
    body = trimmed[end_index + 4 :].lstrip()
    meta: Dict[str, Any] = {}
    current_key = ""
    for line in raw_frontmatter.splitlines():
        key_match = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if key_match:
            key = key_match.group(1).lower()
            value = key_match.group(2).strip()
            current_key = key
            if key in {"tags", "modes"}:
                meta[key] = _parse_inline_list(value)
            elif value:
                meta[key] = value
            continue

        list_match = re.match(r"^-\s*(.+)$", line)
        if list_match and current_key in {"tags", "modes"}:
            existing = meta.get(current_key)
            values = existing if isinstance(existing, list) else []
            values.append(list_match.group(1).strip())
            meta[current_key] = values
    return meta, body


def _summarize_body(body: str) -> str:
    for line in body.splitlines():
        text = line.strip()
        if text:
            return text[:140]
    return ""


def _infer_template_environment(meta: Dict[str, Any], tags: List[str]) -> str:
    explicit = _normalize_environment(str(meta.get("environment") or meta.get("env") or "").lower())
    if explicit != "auto":
        return explicit
    tag_set = {_normalize_text(tag) for tag in tags}
    if "prod" in tag_set or "production" in tag_set:
        return "prod"
    if "dev" in tag_set or "development" in tag_set:
        return "dev"
    return "auto"


def _infer_template_modes(meta: Dict[str, Any], tags: List[str]) -> List[str]:
    explicit = meta.get("modes") if isinstance(meta.get("modes"), list) else _parse_inline_list(str(meta.get("modes") or meta.get("mode") or ""))
    normalized = [_normalize_mode(item) for item in explicit if str(item).strip()]
    normalized = list(dict.fromkeys(normalized))
    if normalized:
        return normalized

    tag_set = {_normalize_text(tag) for tag in tags}
    inferred: List[str] = []
    if "analyze" in tag_set or "analysis" in tag_set:
        inferred.append("analyze")
    if "fix" in tag_set or "patch" in tag_set:
        inferred.append("fix")
    return inferred


def _to_prompt_record(entry: Dict[str, Any], source: Dict[str, Any]) -> Dict[str, Any]:
    meta, body = _parse_frontmatter(str(entry.get("content") or ""))
    tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
    summary = str(entry.get("summary") or _summarize_body(body))
    return {
        "name": str(entry.get("name") or "").lower(),
        "title": str(meta.get("title") or entry.get("title") or "").strip(),
        "tags": tags,
        "summary": summary,
        "content": str(entry.get("content") or ""),
        "environment": _infer_template_environment(meta, tags),
        "modes": _infer_template_modes(meta, tags),
        "sourceId": source.get("id"),
        "sourcePlatform": source.get("platform"),
        "sourcePath": source.get("path"),
        "sourceKind": source.get("kind"),
    }


def _list_templates_from_dir(dir_path: str) -> List[Dict[str, Any]]:
    root = Path(dir_path)
    if not root.exists() or not root.is_dir():
        return []
    out: List[Dict[str, Any]] = []
    for file in root.iterdir():
        if not file.is_file() or file.suffix.lower() != ".md":
            continue
        name = file.stem.lower().strip()
        if not name:
            continue
        try:
            content = file.read_text(encoding="utf-8")
            meta, body = _parse_frontmatter(content)
            tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
            out.append(
                {
                    "name": name,
                    "content": content,
                    "title": str(meta.get("title") or "").strip(),
                    "tags": tags,
                    "summary": _summarize_body(body),
                }
            )
        except Exception:
            continue
    out.sort(key=lambda item: str(item.get("name") or ""))
    return out


def _list_templates_from_file(file_path: str) -> List[Dict[str, Any]]:
    path = Path(file_path)
    if not path.exists() or not path.is_file() or path.suffix.lower() != ".md":
        return []
    name = path.stem.lower().strip()
    if not name:
        return []
    try:
        content = path.read_text(encoding="utf-8")
        meta, body = _parse_frontmatter(content)
        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
        return [
            {
                "name": name,
                "content": content,
                "title": str(meta.get("title") or "").strip(),
                "tags": tags,
                "summary": _summarize_body(body),
            }
        ]
    except Exception:
        return []


def _ensure_builtin_templates() -> List[Dict[str, Any]]:
    global _BUILTIN_PROMPT_CACHE
    if _BUILTIN_PROMPT_CACHE is not None:
        return _BUILTIN_PROMPT_CACHE
    _BUILTIN_PROMPT_CACHE = [
        {
            "name": str(item.get("name") or ""),
            "content": str(item.get("content") or ""),
            "title": str(item.get("title") or ""),
            "tags": list(item.get("tags") or []),
            "summary": str(item.get("summary") or ""),
        }
        for item in BUILTIN_PROMPT_TEMPLATES
    ]
    return _BUILTIN_PROMPT_CACHE


def _build_source_definitions(root_dir: str, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    configured_custom = get_config("prompt_custom_paths")
    configured_custom = configured_custom if isinstance(configured_custom, list) else []
    arg_custom = custom_paths or []
    home = str(Path.home())

    return [
        {"id": "workspace-prompts", "platform": "workspace", "kind": "dir", "path": str(Path(root_dir) / "prompts")},
        {"id": "codex-workspace-prompts", "platform": "codex", "kind": "dir", "path": str(Path(root_dir) / ".codex" / "prompts")},
        {"id": "claude-workspace-prompts", "platform": "claude", "kind": "dir", "path": str(Path(root_dir) / ".claude" / "prompts")},
        {"id": "vscode-workspace-prompts", "platform": "vscode", "kind": "dir", "path": str(Path(root_dir) / ".vscode" / "prompts")},
        *[
            {"id": f"custom-prompts-{idx + 1}", "platform": "custom", "kind": "dir_or_file", "path": str(item)}
            for idx, item in enumerate(configured_custom)
        ],
        *[
            {"id": f"arg-custom-prompts-{idx + 1}", "platform": "custom", "kind": "dir_or_file", "path": str(item)}
            for idx, item in enumerate(arg_custom)
        ],
        {"id": "codex-global-prompts", "platform": "codex", "kind": "dir", "path": str(Path(home) / ".codex" / "prompts")},
        {"id": "claude-global-prompts", "platform": "claude", "kind": "dir", "path": str(Path(home) / ".claude" / "prompts")},
        {"id": "errpilot-builtin-prompts", "platform": "errpilot", "kind": "builtin", "path": "errpilot://builtin/prompts"},
    ]


def _resolve_dir_or_file_source(source: Dict[str, Any], root_dir: str) -> Dict[str, Any]:
    if source.get("kind") != "dir_or_file":
        return source

    target = Path(str(source.get("path") or ""))
    if not target.is_absolute():
        target = Path(root_dir) / target

    out = dict(source)
    if target.exists() and target.is_file():
        out["kind"] = "file"
        out["path"] = str(target)
        return out
    if target.suffix.lower() == ".md":
        out["kind"] = "file"
        out["path"] = str(target)
        return out

    out["kind"] = "dir"
    out["path"] = str(target)
    return out


def _read_source_templates(source: Dict[str, Any]) -> List[Dict[str, Any]]:
    kind = str(source.get("kind") or "")
    if kind == "builtin":
        return _ensure_builtin_templates()
    if kind == "file":
        return _list_templates_from_file(str(source.get("path") or ""))
    return _list_templates_from_dir(str(source.get("path") or ""))


def _gather_prompt_records(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for source in sources:
        if not source.get("exists") and source.get("kind") != "builtin":
            continue
        templates = _read_source_templates(source)
        for template in templates:
            record = _to_prompt_record(template, source)
            if not record.get("name"):
                continue
            out.append(record)
    return out


def _infer_from_runtime(error_text: str) -> Dict[str, str]:
    text = str(error_text or "").lower()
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


def infer_prompt_environment(requested_environment: str = "auto", error_text: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_from_runtime(error_text)
    return {
        "requested": "auto",
        "resolved": str(inferred.get("environment") or "dev"),
        "reason": str(inferred.get("reason") or "default-dev"),
    }


def _score_template(query: str, template: Dict[str, Any], mode: str, environment: str) -> float:
    summary_text = "\n".join(
        [
            str(template.get("name") or ""),
            str(template.get("title") or ""),
            " ".join(str(tag) for tag in (template.get("tags") or [])),
            str(template.get("summary") or ""),
        ]
    )
    base = _similarity(query, f"{summary_text}\n{template.get('content') or ''}")
    if base <= 0:
        return 0.0
    score = base

    env = str(template.get("environment") or "auto")
    if env != "auto":
        score *= 1.22 if env == environment else 0.84

    modes = template.get("modes") if isinstance(template.get("modes"), list) else []
    if modes:
        score *= 1.1 if mode in modes else 0.9

    if str(template.get("sourcePlatform") or "") == "workspace":
        score *= 1.08
    if str(template.get("sourcePlatform") or "") == "errpilot":
        score *= 0.96

    return round(score, 4)


def _trim_context(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    if max_chars <= 32:
        return text[:max_chars]
    return f"{text[: max_chars - 32].rstrip()}\n[prompt-context-truncated]"


def _trim_template_body(content: str, max_chars: int = 720) -> str:
    _, body = _parse_frontmatter(str(content or ""))
    body = body.replace("\r", "").strip()
    if not body:
        return ""
    if len(body) <= max_chars:
        return body
    if max_chars <= 26:
        return body[:max_chars]
    return f"{body[: max_chars - 26].rstrip()}\n[prompt-template-truncated]"


def _dedupe_matches(matches: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for item in matches:
        digest = hashlib.sha1(str(item.get("content") or "").encode("utf-8")).hexdigest()[:10]
        key = f"{item.get('name')}:{digest}"
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def build_prompt_runtime_context(
    error_text: str,
    workspace_root: str | None = None,
    extra_text: str = "",
    mode: str = "analyze",
    prompt_name: str | None = None,
    top_k: int | None = None,
    max_chars: int | None = None,
    environment: str | None = None,
    custom_paths: List[str] | None = None,
) -> Dict[str, Any]:
    root = str(Path(workspace_root or os.getcwd()).resolve())

    top_raw = top_k if top_k is not None else get_config("prompt_top_k")
    effective_top_k = int(top_raw if isinstance(top_raw, (int, float)) else DEFAULT_TOP_K)
    effective_top_k = max(1, min(12, effective_top_k))

    max_raw = max_chars if max_chars is not None else get_config("prompt_max_chars")
    effective_max_chars = int(max_raw if isinstance(max_raw, (int, float)) else DEFAULT_MAX_CHARS)
    if effective_max_chars < 300:
        effective_max_chars = DEFAULT_MAX_CHARS

    env = infer_prompt_environment(
        requested_environment=environment if isinstance(environment, str) else str(get_config("prompt_environment") or "auto"),
        error_text=error_text,
    )

    sources = detect_prompt_sources(root, custom_paths)
    active_sources = [source for source in sources if source.get("exists") or source.get("kind") == "builtin"]
    templates = _gather_prompt_records(active_sources)

    resolved_mode = _normalize_mode(mode)
    if not templates:
        return {
            "enabled": True,
            "text": "",
            "matches": [],
            "reason": "no_templates",
            "mode": resolved_mode,
            "environment": str(env.get("resolved") or "dev"),
            "requested_environment": str(env.get("requested") or "auto"),
            "environment_reason": str(env.get("reason") or "default-dev"),
            "sources": sources,
        }

    forced_name = str(prompt_name or "").strip().lower()
    query = f"{error_text}\n{extra_text}"
    matches: List[Dict[str, Any]] = []
    if forced_name:
        forced = next((template for template in templates if str(template.get("name") or "") == forced_name), None)
        if forced:
            forced_hit = dict(forced)
            forced_hit["score"] = 2.0
            matches.append(forced_hit)

    ranked: List[Dict[str, Any]] = []
    for template in templates:
        if forced_name and str(template.get("name") or "") == forced_name:
            continue
        score = _score_template(query, template, resolved_mode, str(env.get("resolved") or "dev"))
        if score <= 0:
            continue
        hit = dict(template)
        hit["score"] = score
        ranked.append(hit)
    ranked.sort(key=lambda item: (float(item.get("score") or 0), str(item.get("name") or "")), reverse=True)

    selected = _dedupe_matches(matches + ranked)[:effective_top_k]
    if not selected:
        return {
            "enabled": True,
            "text": "",
            "matches": [],
            "reason": "no_hits",
            "mode": resolved_mode,
            "environment": str(env.get("resolved") or "dev"),
            "requested_environment": str(env.get("requested") or "auto"),
            "environment_reason": str(env.get("reason") or "default-dev"),
            "sources": sources,
        }

    lines: List[str] = [f"Prompt runtime context: mode={resolved_mode}, environment={env.get('resolved')}"]
    if forced_name:
        lines.append(f"Forced prompt template requested: {forced_name}")
    lines.append("Use these templates as guidance while keeping changes minimal and verifiable.")

    for idx, item in enumerate(selected, start=1):
        lines.append(
            f"Template {idx}: {item.get('name')} score={item.get('score')} source={item.get('sourcePlatform')}/{item.get('sourceId')}"
        )
        if item.get("title"):
            lines.append(f"Title: {item.get('title')}")
        tags = item.get("tags") if isinstance(item.get("tags"), list) else []
        if tags:
            lines.append(f"Tags: {', '.join(str(tag) for tag in tags)}")
        if item.get("summary"):
            lines.append(f"Summary: {item.get('summary')}")
        body = _trim_template_body(str(item.get("content") or ""), 720)
        if body:
            lines.append(f"Guidance:\n{body}")

    return {
        "enabled": True,
        "text": _trim_context("\n\n".join(lines), effective_max_chars),
        "matches": selected,
        "reason": "ok",
        "mode": resolved_mode,
        "environment": str(env.get("resolved") or "dev"),
        "requested_environment": str(env.get("requested") or "auto"),
        "environment_reason": str(env.get("reason") or "default-dev"),
        "sources": sources,
    }


def detect_prompt_sources(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    root = workspace_root or os.getcwd()
    sources = [_resolve_dir_or_file_source(source, root) for source in _build_source_definitions(root, custom_paths)]

    discovered: List[Dict[str, Any]] = []
    for source in sources:
        templates = _read_source_templates(source)
        exists = True if source.get("kind") == "builtin" else Path(str(source.get("path") or "")).exists()
        discovered.append(
            {
                **source,
                "exists": exists,
                "templateCount": len(templates),
                "templates": [str(entry.get("name") or "") for entry in templates],
            }
        )
    return discovered


def get_prompt_stats(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> Dict[str, Any]:
    root = workspace_root or os.getcwd()
    sources = detect_prompt_sources(root, custom_paths)
    active_sources = [source for source in sources if source.get("exists") or source.get("kind") == "builtin"]
    templates = _gather_prompt_records(active_sources)

    by_environment: Dict[str, int] = {"dev": 0, "prod": 0, "auto": 0}
    by_mode: Dict[str, int] = {"analyze": 0, "fix": 0, "any": 0}
    by_source: Dict[str, int] = {}
    tags: Dict[str, int] = {}

    for template in templates:
        env = str(template.get("environment") or "auto")
        by_environment[env] = by_environment.get(env, 0) + 1

        modes = template.get("modes") if isinstance(template.get("modes"), list) else []
        if modes:
            if "analyze" in modes:
                by_mode["analyze"] += 1
            if "fix" in modes:
                by_mode["fix"] += 1
        else:
            by_mode["any"] += 1

        source_key = f"{template.get('sourcePlatform')}/{template.get('sourceId')}"
        by_source[source_key] = by_source.get(source_key, 0) + 1

        for tag in template.get("tags") if isinstance(template.get("tags"), list) else []:
            key = str(tag).strip()
            if not key:
                continue
            tags[key] = tags.get(key, 0) + 1

    top_tags = [
        {"tag": tag, "count": count}
        for tag, count in sorted(tags.items(), key=lambda item: (-item[1], item[0]))[:10]
    ]
    source_breakdown = [
        {"source": source, "count": count}
        for source, count in sorted(by_source.items(), key=lambda item: (-item[1], item[0]))
    ]

    return {
        "total": len(templates),
        "byEnvironment": by_environment,
        "byMode": by_mode,
        "topTags": top_tags,
        "sourceBreakdown": source_breakdown,
        "sources": sources,
    }


# Legacy prompt-index cache for the workspace prompts directory.
def _load_prompt_index() -> List[Tuple[str, str]]:
    global _PROMPT_CACHE
    global _PROMPT_META_CACHE

    if _PROMPT_CACHE is not None:
        return _PROMPT_CACHE

    root = Path(get_prompts_dir())
    if not root.exists():
        _PROMPT_CACHE = []
        _PROMPT_META_CACHE = []
        return _PROMPT_CACHE

    cache_path = root / ".errpilot-prompt-index.json"
    files: List[Dict[str, Any]] = []
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if not name:
            continue
        try:
            stat = path.stat()
            files.append({"name": name, "mtimeMs": stat.st_mtime * 1000, "size": stat.st_size})
        except Exception:
            continue

    def _write_cache(entries: List[Dict[str, Any]]) -> None:
        payload = {
            "version": PROMPT_CACHE_VERSION,
            "generatedAt": int(time.time() * 1000),
            "files": files,
            "items": entries,
        }
        try:
            cache_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        except Exception:
            pass

    if cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
            if cached.get("version") == PROMPT_CACHE_VERSION and isinstance(cached.get("files"), list) and isinstance(cached.get("items"), list):
                cached_files = {f.get("name"): f for f in cached.get("files") if isinstance(f, dict)}
                valid = len(cached_files) == len(files)
                if valid:
                    for file in files:
                        current = cached_files.get(file.get("name"))
                        if not current:
                            valid = False
                            break
                        if float(current.get("mtimeMs", -1)) != float(file.get("mtimeMs", -2)):
                            valid = False
                            break
                        if int(current.get("size", -1)) != int(file.get("size", -2)):
                            valid = False
                            break
                if valid:
                    items: List[Tuple[str, str]] = []
                    meta_items: List[Dict[str, Any]] = []
                    for entry in cached.get("items") or []:
                        if not isinstance(entry, dict):
                            continue
                        name = str(entry.get("name") or "").lower()
                        content = entry.get("content")
                        if not name or content is None:
                            continue
                        meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
                        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
                        modes = _infer_template_modes(meta, tags)
                        items.append((name, str(content)))
                        meta_items.append(
                            {
                                "name": name,
                                "title": str(meta.get("title") or ""),
                                "tags": tags,
                                "summary": str(entry.get("summary") or ""),
                                "environment": _infer_template_environment(meta, tags),
                                "modes": modes,
                            }
                        )
                    _PROMPT_CACHE = items
                    _PROMPT_META_CACHE = meta_items
                    return items
        except Exception:
            pass

    items: List[Tuple[str, str]] = []
    meta_items: List[Dict[str, Any]] = []
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if not name:
            continue
        try:
            content = path.read_text(encoding="utf-8")
            meta, body = _parse_frontmatter(content)
            tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
            modes = _infer_template_modes(meta, tags)
            items.append((name, content))
            meta_items.append(
                {
                    "name": name,
                    "title": str(meta.get("title") or ""),
                    "tags": tags,
                    "summary": _summarize_body(body),
                    "environment": _infer_template_environment(meta, tags),
                    "modes": modes,
                }
            )
        except Exception:
            continue

    _PROMPT_CACHE = items
    _PROMPT_META_CACHE = meta_items
    entries = [
        {
            "name": name,
            "content": content,
            "meta": {
                "title": next((item.get("title") for item in meta_items if item.get("name") == name), ""),
                "tags": next((item.get("tags") for item in meta_items if item.get("name") == name), []),
                "environment": next((item.get("environment") for item in meta_items if item.get("name") == name), "auto"),
                "modes": next((item.get("modes") for item in meta_items if item.get("name") == name), []),
            },
            "summary": next((item.get("summary") for item in meta_items if item.get("name") == name), ""),
        }
        for name, content in items
    ]
    _write_cache(entries)
    return items


def _get_prompt_cache_path() -> str:
    root = Path(get_prompts_dir())
    return str(root / ".errpilot-prompt-index.json")


def get_prompt_cache_info() -> Dict[str, Any]:
    cache_path = Path(_get_prompt_cache_path())
    if not cache_path.exists():
        return {"dir": str(cache_path.parent), "path": str(cache_path), "exists": False, "items": 0, "generatedAt": None}
    try:
        parsed = json.loads(cache_path.read_text(encoding="utf-8"))
        return {
            "dir": str(cache_path.parent),
            "path": str(cache_path),
            "exists": True,
            "items": len(parsed.get("items") or []),
            "generatedAt": parsed.get("generatedAt"),
        }
    except Exception:
        return {"dir": str(cache_path.parent), "path": str(cache_path), "exists": True, "items": 0, "generatedAt": None}


def clear_prompt_cache_file() -> Dict[str, Any]:
    path = _get_prompt_cache_path()
    global _PROMPT_CACHE
    global _PROMPT_META_CACHE
    _PROMPT_CACHE = None
    _PROMPT_META_CACHE = None
    try:
        if os.path.exists(path):
            os.remove(path)
    except Exception:
        pass
    return {"path": path}


def rebuild_prompt_cache() -> List[Dict[str, Any]]:
    global _PROMPT_CACHE
    global _PROMPT_META_CACHE
    _PROMPT_CACHE = None
    _PROMPT_META_CACHE = None
    _load_prompt_index()
    return list_prompt_template_meta()


def get_prompts_dir() -> str:
    base = os.getenv("ERRPILOT_PROMPTS_DIR")
    if base:
        return str(Path(base))
    bundled = Path(__file__).resolve().parent / "data" / "prompts"
    if bundled.is_dir():
        return str(bundled)
    return str(Path(__file__).resolve().parents[3] / "prompts")


def list_prompt_template_meta() -> List[Dict[str, Any]]:
    global _PROMPT_META_CACHE
    if _PROMPT_META_CACHE is not None:
        return _PROMPT_META_CACHE
    items: List[Dict[str, Any]] = []
    for name, content in _load_prompt_index():
        meta, body = _parse_frontmatter(content)
        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
        items.append(
            {
                "name": name,
                "title": str(meta.get("title") or ""),
                "tags": tags,
                "summary": _summarize_body(body),
                "environment": _infer_template_environment(meta, tags),
                "modes": _infer_template_modes(meta, tags),
            }
        )
    _PROMPT_META_CACHE = items
    return items


def get_prompt_template(name: str) -> Dict[str, Any] | None:
    if not name:
        return None
    target = name.lower()
    for entry_name, content in _load_prompt_index():
        if entry_name != target:
            continue
        meta, body = _parse_frontmatter(content)
        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
        return {
            "name": entry_name,
            "content": content,
            "meta": {**meta, "tags": tags},
            "summary": _summarize_body(body),
            "environment": _infer_template_environment(meta, tags),
            "modes": _infer_template_modes(meta, tags),
        }
    return None


def list_prompt_templates() -> List[str]:
    return [name for name, _ in _load_prompt_index()]


def load_prompt_templates(error_text: str, extra_text: str | None = None, prompt_name: str | None = None, options: Dict[str, Any] | None = None) -> str | None:
    opts = dict(options or {})
    if prompt_name:
        opts["prompt_name"] = prompt_name
    runtime = build_prompt_runtime_context(
        error_text,
        workspace_root=opts.get("workspace_root") or opts.get("root_dir"),
        extra_text=extra_text or "",
        mode=str(opts.get("mode") or "analyze"),
        prompt_name=str(opts.get("prompt_name") or opts.get("prompt") or "") or None,
        top_k=opts.get("prompt_top_k") if opts.get("prompt_top_k") is not None else opts.get("promptTopK"),
        max_chars=opts.get("prompt_max_chars") if opts.get("prompt_max_chars") is not None else opts.get("promptMaxChars"),
        environment=opts.get("prompt_env") if opts.get("prompt_env") is not None else opts.get("promptEnv"),
        custom_paths=opts.get("prompt_custom_paths") if opts.get("prompt_custom_paths") is not None else opts.get("promptCustomPaths"),
    )
    text = str(runtime.get("text") or "")
    return text if text else None
