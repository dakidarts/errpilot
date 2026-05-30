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
    {
        "id": "security.no-hardcoded-secrets",
        "severity": "high",
        "pattern": re.compile(r"(password|secret|api_?key|token|access_?key)\s*[:=]\s*['\"][^'\"]{8,}['\"]", re.I),
        "message": "Potential hardcoded secret or credential.",
        "suggestion": "Use environment variables or a secrets manager.",
    },
    {
        "id": "security.no-sql-injection",
        "severity": "high",
        "pattern": re.compile(r"(execute|query|raw)\s*\(.*\+.*['\"]|`.*\$\{.*\}.*`", re.I),
        "message": "Potential SQL injection via string concatenation or template literal.",
        "suggestion": "Use parameterized queries or an ORM.",
    },
    {
        "id": "security.no-xss-risk",
        "severity": "high",
        "pattern": re.compile(r"innerHTML\s*=|document\.write\s*\(|dangerouslySetInnerHTML", re.I),
        "message": "Potential cross-site scripting (XSS) vulnerability.",
        "suggestion": "Use textContent, createElement, or sanitize HTML input.",
    },
    {
        "id": "security.no-path-traversal",
        "severity": "high",
        "pattern": re.compile(r"path\.join\s*\(.*req\.|path\.resolve\s*\(.*req\.|fs\.\w+Sync?\s*\(.*req\.", re.I),
        "message": "Potential path traversal with user input.",
        "suggestion": "Validate and sanitize file paths before use.",
    },
    {
        "id": "security.no-weak-crypto",
        "severity": "medium",
        "pattern": re.compile(r"md5|sha1(?!256|384|512)|des(?!ede)|rc4|rot13", re.I),
        "message": "Use of weak or deprecated cryptographic algorithm.",
        "suggestion": "Use SHA-256+, AES, or modern cryptographic primitives.",
    },
    {
        "id": "security.no-console-log-sensitive",
        "severity": "medium",
        "pattern": re.compile(r"console\.\w+\s*\(.*password|console\.\w+\s*\(.*secret|console\.\w+\s*\(.*token", re.I),
        "message": "Potential logging of sensitive data.",
        "suggestion": "Redact sensitive fields before logging.",
    },
    {
        "id": "security.no-sync-io",
        "severity": "low",
        "pattern": re.compile(r"fs\.\w+Sync\s*\(", re.I),
        "message": "Synchronous I/O operation blocks the event loop.",
        "suggestion": "Use async fs methods (promises or callbacks).",
    },
]

LICENSE_RESTRICTED = [
    {"pattern": re.compile(r"GPL", re.I), "severity": "high", "note": "GPL requires derivative works to be GPL-licensed."},
    {"pattern": re.compile(r"AGPL", re.I), "severity": "high", "note": "AGPL requires network use to be open-sourced."},
    {"pattern": re.compile(r"SSPL", re.I), "severity": "high", "note": "SSPL has restrictive service-use requirements."},
    {"pattern": re.compile(r"CC-BY-NC", re.I), "severity": "medium", "note": "CC-BY-NC prohibits commercial use."},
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

            for added_line in file["added_lines"]:
                for restricted in LICENSE_RESTRICTED:
                    if restricted["pattern"].search(added_line):
                        violations.append({
                            "id": f"license.restricted-{restricted['pattern'].pattern[:10]}",
                            "severity": restricted["severity"],
                            "category": "license",
                            "file_path": file["file_path"],
                            "line": added_line[:220],
                            "message": f"Potentially restricted license detected: {restricted['note']}",
                            "suggestion": "Verify license compatibility with project policy.",
                        })

        for added_line in file["added_lines"]:
            if re.search(r"\bTODO\b|\bFIXME\b|\bHACK\b|\bXXX\b", added_line, re.I):
                violations.append({
                    "id": "style.code-comment-marker",
                    "severity": "low",
                    "category": "style",
                    "file_path": file["file_path"],
                    "line": added_line[:220],
                    "message": "Code comment marker (TODO/FIXME/HACK/XXX) found.",
                    "suggestion": "Resolve or track in issue tracker.",
                })

            if re.search(r"[ \t]$", added_line):
                violations.append({
                    "id": "style.trailing-whitespace",
                    "severity": "low",
                    "category": "style",
                    "file_path": file["file_path"],
                    "line": "",
                    "message": "Line contains trailing whitespace.",
                    "suggestion": "Remove trailing whitespace.",
                })

            if re.search(r"\t", added_line):
                violations.append({
                    "id": "style.tab-character",
                    "severity": "low",
                    "category": "style",
                    "file_path": file["file_path"],
                    "line": added_line[:220],
                    "message": "Tab character found; prefer spaces.",
                    "suggestion": "Configure editor to use spaces.",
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
