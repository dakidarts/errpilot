from __future__ import annotations

import re
from typing import Any

SECURITY_RULES = [
    {
        "id": "security.no-disable-cert-validation",
        "severity": "high",
        "pattern": re.compile(r"NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0|verify\s*=\s*False|ssl\s*:\s*false", re.I),
        "message": "Disables TLS certificate validation.",
        "suggestion": "Keep TLS verification enabled and use trusted CA configuration.",
    },
    {
        "id": "security.no-eval",
        "severity": "high",
        "pattern": re.compile(r"\beval\s*\(|new\s+Function\s*\(", re.I),
        "message": "Introduces dynamic code execution.",
        "suggestion": "Replace with explicit parsing/dispatch logic.",
    },
    {
        "id": "security.shell-injection-risk",
        "severity": "medium",
        "pattern": re.compile(r"child_process\.(exec|spawn)\s*\(.*\+", re.I),
        "message": "Potential shell command injection via string concatenation.",
        "suggestion": "Use argument arrays and sanitize untrusted input.",
    },
]


def _parse_diff_files(diff_body: str = "") -> list[dict[str, Any]]:
    files: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line in diff_body.splitlines():
        if line.startswith("diff --git"):
            if current:
                files.append(current)
            current = {"file_path": "", "added_lines": []}
            continue
        if current is None:
            continue
        if line.startswith("+++ b/"):
            current["file_path"] = line[6:].strip()
            continue
        if line.startswith("+") and not line.startswith("+++"):
            current["added_lines"].append(line[1:])
    if current:
        files.append(current)
    return [f for f in files if f.get("file_path")]


def run_policy_checks(diff_body: str = "", max_line_length: int = 140) -> dict[str, Any]:
    files = _parse_diff_files(diff_body)
    violations: list[dict[str, Any]] = []

    for file in files:
        lower_path = file["file_path"].lower()

        for added_line in file["added_lines"]:
            for rule in SECURITY_RULES:
                if rule["pattern"].search(added_line):
                    violations.append({
                        "id": rule["id"],
                        "severity": rule["severity"],
                        "category": "security",
                        "file_path": file["file_path"],
                        "line": added_line[:220],
                        "message": rule["message"],
                        "suggestion": rule["suggestion"],
                    })

            if len(added_line) > max_line_length:
                violations.append({
                    "id": "style.max-line-length",
                    "severity": "low",
                    "category": "style",
                    "file_path": file["file_path"],
                    "line": added_line[:220],
                    "message": f"Line exceeds {max_line_length} characters.",
                    "suggestion": "Wrap line or extract helper function/constant.",
                })

        dependency_signals = False
        for line in file["added_lines"]:
            if lower_path.endswith("package.json"):
                if re.search(r'"dependencies"\s*:|"devDependencies"\s*:|"peerDependencies"\s*:|"optionalDependencies"\s*:', line):
                    dependency_signals = True
                    break
            elif "requirements" in lower_path or lower_path.endswith("pyproject.toml") or lower_path.endswith("poetry.lock"):
                if re.search(r"\S+\s*(==|>=|<=|~=|!=|>)\s*\S+", line) or re.match(r"^\s*[^#\s][a-z0-9._-]+\s*$", line, re.I):
                    dependency_signals = True
                    break

        if dependency_signals:
            violations.append({
                "id": "license.review-new-dependency",
                "severity": "medium",
                "category": "license",
                "file_path": file["file_path"],
                "line": "",
                "message": "Dependency-related changes detected; verify license compliance.",
                "suggestion": "Run license scanner and confirm policy allowlist.",
            })

    summary = {
        "total": len(violations),
        "high": len([v for v in violations if v["severity"] == "high"]),
        "medium": len([v for v in violations if v["severity"] == "medium"]),
        "low": len([v for v in violations if v["severity"] == "low"]),
        "approved_autofixes": [
            {"id": v["id"], "suggestion": v["suggestion"], "file_path": v["file_path"]}
            for v in violations
            if v["category"] == "style" or v["id"] == "license.review-new-dependency"
        ],
    }

    return {"summary": summary, "violations": violations}
