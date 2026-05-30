from __future__ import annotations

import os
import re
from typing import Any, Dict

LOCATION_PATTERNS = [
    {"regex": re.compile(r"File \"(.+?)\", line (\d+)", re.I), "file": 1, "line": 2},
    {"regex": re.compile(r"\((.+?):(\d+):(\d+)\)"), "file": 1, "line": 2, "col": 3},
    {"regex": re.compile(r"(^|\s)([^\s]+\.(?:js|ts|jsx|tsx)):(\d+):(\d+)", re.M), "file": 2, "line": 3, "col": 4},
    {"regex": re.compile(r"(^|\s)([^\s]+\.go):(\d+)", re.M), "file": 2, "line": 3},
    {"regex": re.compile(r"--> (.+?):(\d+):(\d+)", re.M), "file": 1, "line": 2, "col": 3},
    {"regex": re.compile(r"\(([^()]+\.java):(\d+)\)"), "file": 1, "line": 2},
    {"regex": re.compile(r"(^|\s)([^\s]+\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)", re.M), "file": 2, "line": 3},
]

CI_PROVIDER_ALIASES = {
    "auto": "auto",
    "none": "none",
    "github": "github",
    "github-actions": "github",
    "gha": "github",
    "gitlab": "gitlab",
    "gitlab-ci": "gitlab",
    "azure": "azure",
    "azure-pipelines": "azure",
    "azurepipelines": "azure",
    "teamcity": "teamcity",
    "circleci": "circleci",
    "jenkins": "jenkins",
    "buildkite": "buildkite",
    "travis": "travis",
    "bitbucket": "bitbucket",
    "generic": "generic",
}

CI_PROVIDER_META: Dict[str, Dict[str, str]] = {
    "none": {"key": "none", "label": "Local / no CI", "emitter": "plain"},
    "github": {"key": "github", "label": "GitHub Actions", "emitter": "github"},
    "gitlab": {"key": "gitlab", "label": "GitLab CI", "emitter": "gitlab"},
    "azure": {"key": "azure", "label": "Azure Pipelines", "emitter": "azure"},
    "teamcity": {"key": "teamcity", "label": "TeamCity", "emitter": "teamcity"},
    "circleci": {"key": "circleci", "label": "CircleCI", "emitter": "plain"},
    "jenkins": {"key": "jenkins", "label": "Jenkins", "emitter": "plain"},
    "buildkite": {"key": "buildkite", "label": "Buildkite", "emitter": "plain"},
    "travis": {"key": "travis", "label": "Travis CI", "emitter": "plain"},
    "bitbucket": {"key": "bitbucket", "label": "Bitbucket Pipelines", "emitter": "plain"},
    "generic": {"key": "generic", "label": "Generic CI", "emitter": "plain"},
}


def extract_location(text: str) -> dict:
    for pattern in LOCATION_PATTERNS:
        match = pattern["regex"].search(text)
        if not match:
            continue
        file = (match.group(pattern["file"]) or "").strip()
        line_raw = match.group(pattern["line"])
        try:
            line = int(line_raw)
        except Exception:
            line = None
        if not file or not line:
            continue
        col_idx = pattern.get("col")
        if not col_idx:
            return {"file": file, "line": line}
        try:
            col = int(match.group(col_idx))
        except Exception:
            col = None
        return {"file": file, "line": line, **({"col": col} if col else {})}
    return {}


def encode(value: str) -> str:
    return str(value or "").replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def _encode_azure(value: str) -> str:
    return str(value or "").replace(";", "%3B").replace("\r", "%0D").replace("\n", "%0A").replace("]", "%5D")


def _encode_teamcity(value: str) -> str:
    return str(value or "").replace("|", "||").replace("'", "|'").replace("\n", "|n").replace("\r", "|r").replace("[", "|[").replace("]", "|]")


def _normalize_level(level: str) -> str:
    key = str(level or "error").strip().lower()
    if key in {"warn", "warning"}:
        return "warning"
    if key in {"notice", "info"}:
        return "notice"
    return "error"


def _normalize_provider(value: Any) -> str:
    raw = str(value or "").strip().lower()
    if not raw:
        return "auto"
    return CI_PROVIDER_ALIASES.get(raw, "auto")


def _bool_env(value: Any) -> bool:
    raw = str(value or "").strip().lower()
    if not raw:
        return False
    return raw in {"1", "true", "yes", "on"}


def _detect_provider_by_env(env: Dict[str, Any]) -> Dict[str, str]:
    if str(env.get("GITHUB_ACTIONS") or "").lower() == "true":
        return {"provider": "github", "reason": "github-actions"}
    if str(env.get("GITLAB_CI") or "").lower() == "true":
        return {"provider": "gitlab", "reason": "gitlab-ci"}
    if str(env.get("TF_BUILD") or "").lower() == "true" or env.get("AZURE_HTTP_USER_AGENT"):
        return {"provider": "azure", "reason": "azure-pipelines"}
    if env.get("TEAMCITY_VERSION"):
        return {"provider": "teamcity", "reason": "teamcity"}
    if str(env.get("CIRCLECI") or "").lower() == "true":
        return {"provider": "circleci", "reason": "circleci"}
    if env.get("JENKINS_URL") or env.get("JENKINS_HOME"):
        return {"provider": "jenkins", "reason": "jenkins"}
    if str(env.get("BUILDKITE") or "").lower() == "true" or env.get("BUILDKITE_BUILD_ID"):
        return {"provider": "buildkite", "reason": "buildkite"}
    if str(env.get("TRAVIS") or "").lower() == "true":
        return {"provider": "travis", "reason": "travis"}
    if env.get("BITBUCKET_BUILD_NUMBER") or env.get("BITBUCKET_COMMIT"):
        return {"provider": "bitbucket", "reason": "bitbucket"}
    if _bool_env(env.get("CI")):
        return {"provider": "generic", "reason": "ci-env"}
    return {"provider": "none", "reason": "not-detected"}


def detect_ci_runtime(requested_provider: str = "auto", env: Dict[str, Any] | None = None) -> dict[str, Any]:
    scope = dict(env or os.environ)
    requested = _normalize_provider(requested_provider)

    if requested not in {"auto", "none"}:
        meta = CI_PROVIDER_META.get(requested) or CI_PROVIDER_META["generic"]
        return {
            "requested": requested,
            "resolved": meta["key"],
            "reason": "explicit",
            "isCi": True,
            "label": meta["label"],
            "emitter": meta["emitter"],
        }

    if requested == "none":
        meta = CI_PROVIDER_META["none"]
        return {
            "requested": requested,
            "resolved": meta["key"],
            "reason": "explicit-none",
            "isCi": False,
            "label": meta["label"],
            "emitter": meta["emitter"],
        }

    override = _normalize_provider(scope.get("ERRPILOT_CI_PROVIDER"))
    if override not in {"", "auto", "none"}:
        meta = CI_PROVIDER_META.get(override) or CI_PROVIDER_META["generic"]
        return {
            "requested": requested,
            "resolved": meta["key"],
            "reason": "env-override",
            "isCi": True,
            "label": meta["label"],
            "emitter": meta["emitter"],
        }

    detected = _detect_provider_by_env(scope)
    meta = CI_PROVIDER_META.get(detected["provider"]) or CI_PROVIDER_META["generic"]
    return {
        "requested": requested,
        "resolved": meta["key"],
        "reason": detected["reason"],
        "isCi": meta["key"] != "none",
        "label": meta["label"],
        "emitter": meta["emitter"],
    }


def resolve_ci_adapter(enabled: bool = False, requested_provider: str = "auto", env: Dict[str, Any] | None = None) -> dict[str, Any]:
    runtime = detect_ci_runtime(requested_provider=requested_provider, env=env)
    should_emit = bool(enabled or runtime.get("isCi"))
    provider = str(runtime.get("resolved") or "none")

    if provider == "none" and should_emit:
        requested = _normalize_provider(requested_provider)
        provider = requested if requested not in {"auto", "none"} else "github"

    return {"enabled": should_emit, "provider": provider, "runtime": runtime}


def _build_github_annotation(level: str, message: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    props = []
    if file:
        props.append(f"file={encode(file)}")
    if line:
        props.append(f"line={line}")
    if col:
        props.append(f"col={col}")
    props_part = f" {','.join(props)}" if props else ""
    return f"::{level}{props_part}::{encode(message)}"


def _build_azure_annotation(level: str, message: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    mapped = "warning" if level == "notice" else level
    props = []
    if file:
        props.append(f"sourcepath={_encode_azure(file)}")
    if line:
        props.append(f"linenumber={line}")
    if col:
        props.append(f"columnnumber={col}")
    props_part = ";".join(props)
    return f"##vso[task.logissue type={mapped};{props_part + ';' if props_part else ''}]{_encode_azure(message)}"


def _build_gitlab_annotation(level: str, message: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    mapped = "info" if level == "notice" else level
    loc = ":".join([str(item) for item in [file, line, col] if item not in {None, ""}])
    prefix = f"{loc}: " if loc else ""
    compact = re.sub(r"\s+", " ", str(message or "")).strip()
    return f"[errpilot][{mapped}] {prefix}{compact}"


def _build_teamcity_annotation(level: str, message: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    status = "ERROR" if level == "error" else "WARNING" if level == "warning" else "NORMAL"
    loc = ":".join([str(item) for item in [file, line, col] if item not in {None, ""}])
    with_location = f"{message} ({loc})" if loc else str(message)
    return f"##teamcity[message text='{_encode_teamcity(with_location)}' status='{status}']"


def _build_plain_annotation(level: str, message: str, provider: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    loc = ":".join([str(item) for item in [file, line, col] if item not in {None, ""}])
    prefix = f"{loc}: " if loc else ""
    compact = re.sub(r"\s+", " ", str(message or "")).strip()
    return f"[errpilot][{provider}][{level}] {prefix}{compact}"


def build_annotation(
    level: str,
    message: str,
    file: str | None = None,
    line: int | None = None,
    col: int | None = None,
    provider: str = "github",
) -> str:
    normalized_level = _normalize_level(level)
    resolved_provider = _normalize_provider(provider)
    if resolved_provider in {"auto", "none"}:
        resolved_provider = "github"
    safe_message = str(message or "")

    if resolved_provider == "github":
        return _build_github_annotation(normalized_level, safe_message, file=file, line=line, col=col)
    if resolved_provider == "azure":
        return _build_azure_annotation(normalized_level, safe_message, file=file, line=line, col=col)
    if resolved_provider == "gitlab":
        return _build_gitlab_annotation(normalized_level, safe_message, file=file, line=line, col=col)
    if resolved_provider == "teamcity":
        return _build_teamcity_annotation(normalized_level, safe_message, file=file, line=line, col=col)
    return _build_plain_annotation(normalized_level, safe_message, resolved_provider, file=file, line=line, col=col)


def build_ci_runtime_status_line(runtime: dict[str, Any] | None = None) -> str:
    info = runtime or detect_ci_runtime()
    if str((info or {}).get("resolved") or "") == "none":
        return "CI runtime: local (not detected)"
    label = str((info or {}).get("label") or "Unknown CI")
    resolved = str((info or {}).get("resolved") or "unknown")
    reason = str((info or {}).get("reason") or "unknown")
    return f"CI runtime: {label} ({resolved}, {reason})"
