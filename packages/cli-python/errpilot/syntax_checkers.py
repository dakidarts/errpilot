from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from .ci import extract_location

MAX_OUTPUT_BYTES = 512 * 1024

JS_EXTS = {".js", ".jsx", ".mjs", ".cjs"}
TS_EXTS = {".ts", ".tsx", ".mts", ".cts"}
KOTLIN_EXTS = {".kt", ".kts"}
C_EXTS = {".c", ".h"}
CPP_EXTS = {".cpp", ".cc", ".cxx", ".hpp", ".hh", ".hxx"}


def _strip_ansi(value: str) -> str:
    return re.sub(r"\x1b\[[0-9;]*m", "", value or "")


def _normalize_slashes(value: str) -> str:
    return str(value or "").replace("\\", "/")


def _line_references_file(line: str, file_path: str) -> bool:
    normalized = _normalize_slashes(line)
    target = _normalize_slashes(file_path)
    return target in normalized or Path(target).name in normalized


def _clean_issue_message(raw: str) -> Dict[str, str]:
    without_prefix = re.sub(r"^(fatal error|error|warning)\s*:?\s*", "", str(raw or ""), flags=re.I).strip()
    match = re.match(r"^([A-Z]{1,4}\d{2,5})\s*:\s*(.*)$", without_prefix)
    if match:
        return {"code": match.group(1), "message": match.group(2).strip()}
    return {"message": without_prefix}


def _is_syntax_like_issue(message: str, code: str = "") -> bool:
    details = f"{code or ''} {message or ''}".lower()
    if re.match(r"^(ts1\d{3}|cs1\d{3}|e9|f63|f7|f82)$", str(code or ""), flags=re.I):
        return True
    return bool(re.search(r"(syntax|parse|unexpected|expected|unterminated|invalid token|invalid syntax|end of file|eof|unclosed|indentation|delimiter|token)", details, flags=re.I))


def _dedupe_issues(issues: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for issue in issues:
        key = f"{issue.get('line', 1)}:{issue.get('column', 1)}:{issue.get('code', '')}:{issue.get('source', '')}:{issue.get('message', '')}"
        if key in seen:
            continue
        seen.add(key)
        out.append(issue)
    return out


def _parse_path_based_issues(output: str, file_path: str, source: str) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw_line in str(output or "").splitlines():
        line = _strip_ansi(raw_line).strip()
        if not line or not _line_references_file(line, file_path):
            continue

        match = re.search(r"\((\d+)\s*,\s*(\d+)\)\s*:\s*(.+)$", line)
        if match:
            parsed = _clean_issue_message(match.group(3))
            if not _is_syntax_like_issue(parsed.get("message", ""), parsed.get("code", "")):
                continue
            issues.append(
                {
                    "line": int(match.group(1)),
                    "column": int(match.group(2)),
                    "message": parsed.get("message", ""),
                    "code": parsed.get("code", ""),
                    "source": source,
                }
            )
            continue

        match = re.search(r":(\d+):(\d+):\s*(.+)$", line)
        if match:
            parsed = _clean_issue_message(match.group(3))
            if not _is_syntax_like_issue(parsed.get("message", ""), parsed.get("code", "")):
                continue
            issues.append(
                {
                    "line": int(match.group(1)),
                    "column": int(match.group(2)),
                    "message": parsed.get("message", ""),
                    "code": parsed.get("code", ""),
                    "source": source,
                }
            )
            continue

        match = re.search(r":(\d+):\s*(.+)$", line)
        if match:
            parsed = _clean_issue_message(match.group(2))
            if not _is_syntax_like_issue(parsed.get("message", ""), parsed.get("code", "")):
                continue
            issues.append(
                {
                    "line": int(match.group(1)),
                    "column": 1,
                    "message": parsed.get("message", ""),
                    "code": parsed.get("code", ""),
                    "source": source,
                }
            )
    return issues


def _parse_node_check_issues(output: str, file_path: str) -> List[Dict[str, Any]]:
    parsed = _parse_path_based_issues(output, file_path, "node")
    if parsed:
        return parsed
    line_no = 1
    for raw_line in str(output or "").splitlines():
        line = _strip_ansi(raw_line).strip()
        if not line or not _line_references_file(line, file_path):
            continue
        match = re.search(r":(\d+)(?::\d+)?\s*$", line)
        if match:
            line_no = int(match.group(1))
            break
    syntax_match = re.search(r"SyntaxError:\s*([^\n]+)", str(output or ""), flags=re.I)
    message = syntax_match.group(1).strip() if syntax_match else "JavaScript syntax error"
    if not _is_syntax_like_issue(message):
        return []
    return [{"line": line_no, "column": 1, "message": message, "source": "node"}]


def _parse_typescript_issues(output: str, file_path: str) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw_line in str(output or "").splitlines():
        line = _strip_ansi(raw_line).strip()
        if not line or not _line_references_file(line, file_path):
            continue
        match = re.search(r"\((\d+),\s*(\d+)\):\s*error\s*(TS\d+):\s*(.+)$", line, flags=re.I)
        if not match:
            match = re.search(r":(\d+):(\d+)\s*-\s*error\s*(TS\d+):\s*(.+)$", line, flags=re.I)
        if not match:
            continue
        if not _is_syntax_like_issue(match.group(4), match.group(3)):
            continue
        issues.append(
            {
                "line": int(match.group(1)),
                "column": int(match.group(2)),
                "code": match.group(3),
                "message": match.group(4).strip(),
                "source": "tsc",
            }
        )
    return issues


def _parse_kotlin_issues(output: str, file_path: str) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw_line in str(output or "").splitlines():
        line = _strip_ansi(raw_line).strip()
        if not line or not _line_references_file(line, file_path):
            continue
        match = re.search(r"\((\d+),\s*(\d+)\):\s*(.+)$", line)
        if not match:
            continue
        parsed = _clean_issue_message(match.group(3))
        if not _is_syntax_like_issue(parsed.get("message", ""), parsed.get("code", "")):
            continue
        issues.append(
            {
                "line": int(match.group(1)),
                "column": int(match.group(2)),
                "code": parsed.get("code", ""),
                "message": parsed.get("message", ""),
                "source": "kotlinc",
            }
        )
    return issues


def _parse_php_issues(output: str, source: str = "php") -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw_line in str(output or "").splitlines():
        line = _strip_ansi(raw_line).strip()
        if not line or re.search(r"No syntax errors detected", line, flags=re.I):
            continue
        line_match = re.search(r"on line (\d+)", line, flags=re.I)
        line_no = int(line_match.group(1)) if line_match else 1
        message = re.sub(r"^PHP\s+(Parse error|Fatal error):\s*", "", line, flags=re.I)
        message = re.sub(r"\s+in\s+.+?\s+on line \d+$", "", message, flags=re.I).strip()
        if not _is_syntax_like_issue(message):
            continue
        issues.append({"line": line_no, "column": 1, "message": message or "PHP syntax error", "source": source})
    return issues


def _parse_ruff_syntax_issues(stdout: str) -> Optional[List[Dict[str, Any]]]:
    trimmed = str(stdout or "").strip()
    if not trimmed:
        return []
    try:
        parsed = json.loads(trimmed)
    except Exception:
        return None
    if not isinstance(parsed, list):
        return None
    issues: List[Dict[str, Any]] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        loc = item.get("location")
        if not isinstance(loc, dict):
            continue
        row = int(loc.get("row") or 0)
        column = int(loc.get("column") or 0)
        if row <= 0 or column <= 0:
            continue
        end_loc = item.get("end_location")
        if not isinstance(end_loc, dict):
            end_loc = {}
        issues.append(
            {
                "line": row,
                "column": column,
                "end_line": int(end_loc.get("row") or 0),
                "end_column": int(end_loc.get("column") or 0),
                "message": str(item.get("message") or "Python syntax error"),
                "code": str(item.get("code") or ""),
                "source": "ruff",
            }
        )
    return issues


def _parse_flake8_syntax_issues(stdout: str) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    for raw in str(stdout or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        match = re.match(r"^(?:.+?:)?(\d+):(\d+):([A-Z]\d+):(.*)$", line)
        if not match:
            continue
        issues.append(
            {
                "line": int(match.group(1)),
                "column": int(match.group(2)),
                "code": match.group(3),
                "message": f"{match.group(3)} {str(match.group(4) or '').strip()}".strip(),
                "source": "flake8",
            }
        )
    return issues


def _to_absolute_file(candidate: str, cwd: str) -> str:
    value = str(candidate or "").strip().strip("'\"")
    if not value:
        return ""
    return value if os.path.isabs(value) else str(Path(cwd) / value)


def _map_hint_language(value: str) -> str:
    raw = str(value or "").strip().lower()
    if not raw:
        return ""
    if raw in {"cpp", "c++"}:
        return "cpp"
    if raw == "c_cpp":
        return "cpp"
    if raw == "typescriptreact":
        return "typescript"
    return raw


def _detect_language_from_extension(file_path: str) -> str:
    ext = Path(file_path).suffix.lower()
    if ext == ".py":
        return "python"
    if ext in JS_EXTS:
        return "javascript"
    if ext in TS_EXTS:
        return "typescript"
    if ext == ".php":
        return "php"
    if ext == ".rb":
        return "ruby"
    if ext == ".go":
        return "go"
    if ext == ".rs":
        return "rust"
    if ext == ".java":
        return "java"
    if ext in KOTLIN_EXTS:
        return "kotlin"
    if ext == ".dart":
        return "dart"
    if ext == ".swift":
        return "swift"
    if ext == ".cs":
        return "csharp"
    if ext in C_EXTS:
        return "c"
    if ext in CPP_EXTS:
        return "cpp"
    return "unknown"


def _find_path_candidates(text: str) -> List[str]:
    out: List[str] = []
    patterns = [
        re.compile(r'File\s+"(.+?)",\s+line\s+\d+', re.I),
        re.compile(r'(?:^|\s)([^\s:]+\.(?:py|js|jsx|mjs|cjs|ts|tsx|mts|cts|php|rb|go|rs|java|kt|kts|dart|swift|cs|c|cc|cpp|cxx|h|hpp|hh|hxx)):(\d+)(?::\d+)?', re.I | re.M),
        re.compile(r'\(([^()]+\.(?:java|kt|kts|cs|cpp|cc|cxx|c|h|hpp|hh|hxx|js|ts|tsx|py|rb|php|go|rs|dart|swift)):(\d+)(?::\d+)?\)', re.I | re.M),
        re.compile(r'--?>\s+([^\s]+\.(?:rs|c|cc|cpp|cxx|h|hpp|hh|hxx|go|kt|kts|swift|dart|java)):(\d+)(?::\d+)?', re.I | re.M),
    ]
    for regex in patterns:
        for match in regex.finditer(text or ""):
            value = str(match.group(1) or "").strip()
            if value:
                out.append(value)
    return sorted(set(out))


def _resolve_syntax_target(error_text: str, cwd: str, language_hint: str = "") -> Dict[str, Any]:
    location = extract_location(error_text or "")
    location_file = _to_absolute_file(str(location.get("file") or ""), cwd)
    if location_file and Path(location_file).exists():
        from_ext = _detect_language_from_extension(location_file)
        mapped_hint = _map_hint_language(language_hint)
        return {"file_path": location_file, "language": mapped_hint or from_ext, "location": location}

    for candidate in _find_path_candidates(error_text or ""):
        abs_path = _to_absolute_file(candidate, cwd)
        if not abs_path or not Path(abs_path).exists():
            continue
        from_ext = _detect_language_from_extension(abs_path)
        mapped_hint = _map_hint_language(language_hint)
        return {"file_path": abs_path, "language": mapped_hint or from_ext, "location": location}

    return {"file_path": "", "language": _map_hint_language(language_hint) or "unknown", "location": location}


def _run_exec_command(command: str, args: List[str], cwd: Optional[str] = None, timeout_ms: int = 0) -> Dict[str, Any]:
    try:
        proc = subprocess.Popen(
            [command, *args],
            cwd=cwd,
            env=os.environ.copy(),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
    except FileNotFoundError:
        return {
            "command": command,
            "args": list(args),
            "exit_code": None,
            "stdout": "",
            "stderr": "",
            "signal": None,
            "not_found": True,
            "timed_out": False,
        }
    except Exception as exc:
        return {
            "command": command,
            "args": list(args),
            "exit_code": None,
            "stdout": "",
            "stderr": str(exc),
            "signal": None,
            "not_found": False,
            "timed_out": False,
        }

    timed_out = False
    timeout_sec = max(1.0, float(timeout_ms) / 1000.0) if timeout_ms else None
    try:
        stdout, stderr = proc.communicate(timeout=timeout_sec)
    except subprocess.TimeoutExpired:
        timed_out = True
        proc.kill()
        stdout, stderr = proc.communicate()

    stdout = (stdout or "")[-MAX_OUTPUT_BYTES:]
    stderr = (stderr or "")[-MAX_OUTPUT_BYTES:]
    return {
        "command": command,
        "args": list(args),
        "exit_code": proc.returncode,
        "stdout": stdout,
        "stderr": stderr,
        "signal": None,
        "not_found": False,
        "timed_out": timed_out,
    }


def _run_available_command(commands: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    for spec in commands:
        run = _run_exec_command(
            str(spec.get("command") or ""),
            [str(item) for item in (spec.get("args") or [])],
            cwd=str(spec.get("cwd") or "") or None,
            timeout_ms=int(spec.get("timeout_ms") or 0),
        )
        if run.get("not_found"):
            continue
        return run
    return None


def _build_run_summary(run: Dict[str, Any], checker: str, issues: List[Dict[str, Any]] | None = None) -> Dict[str, Any]:
    return {
        "checker": checker,
        "command": run.get("command") or checker,
        "exit_code": run.get("exit_code"),
        "timed_out": bool(run.get("timed_out")),
        "not_found": bool(run.get("not_found")),
        "available": not bool(run.get("not_found")),
        "issue_count": len(issues or []),
    }


def _check_python(file_path: str, cwd: str) -> Dict[str, Any]:
    runs: List[Dict[str, Any]] = []
    ruff_run = _run_exec_command("ruff", ["check", "--select", "E9,F63,F7,F82", "--output-format", "json", file_path], cwd=cwd, timeout_ms=5000)
    runs.append(_build_run_summary(ruff_run, "ruff"))
    if not ruff_run.get("not_found") and not ruff_run.get("timed_out"):
        parsed = _parse_ruff_syntax_issues(str(ruff_run.get("stdout") or ""))
        if parsed is not None:
            runs[-1]["issue_count"] = len(parsed)
            return {"handled": True, "issues": parsed, "runs": runs}

    flake_run = _run_exec_command("flake8", ["--select=E9,F63,F7,F82", "--format=%(path)s:%(row)d:%(col)d:%(code)s:%(text)s", file_path], cwd=cwd, timeout_ms=5000)
    flake_issues = _parse_flake8_syntax_issues(str(flake_run.get("stdout") or "")) if (not flake_run.get("not_found") and not flake_run.get("timed_out")) else []
    runs.append(_build_run_summary(flake_run, "flake8", flake_issues))
    if not flake_run.get("not_found") and not flake_run.get("timed_out"):
        return {"handled": True, "issues": flake_issues, "runs": runs}
    return {"handled": False, "issues": [], "runs": runs}


def _check_javascript(file_path: str, cwd: str) -> Dict[str, Any]:
    run = _run_exec_command("node", ["--check", file_path], cwd=cwd, timeout_ms=5000)
    if run.get("not_found") or run.get("timed_out"):
        return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "node")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "node")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_node_check_issues(output, file_path)
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "node", issues)]}


def _check_typescript(file_path: str, cwd: str) -> Dict[str, Any]:
    args = ["--pretty", "false", "--noEmit", "--allowNonTsExtensions", "--skipLibCheck", "--target", "ESNext", "--module", "esnext"]
    if file_path.endswith(".tsx"):
        args.extend(["--jsx", "preserve"])
    args.append(file_path)
    run = _run_available_command(
        [
            {"command": "tsc", "args": args, "cwd": cwd, "timeout_ms": 7000},
            {"command": "npx", "args": ["--no-install", "tsc", *args], "cwd": cwd, "timeout_ms": 7000},
        ]
    )
    if not run or run.get("timed_out"):
        missing = run or {"command": "tsc", "not_found": True, "timed_out": False, "exit_code": None}
        return {"handled": False, "issues": [], "runs": [_build_run_summary(missing, "tsc")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "tsc")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_typescript_issues(output, file_path)
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "tsc", issues)]}


def _check_php(file_path: str, cwd: str) -> Dict[str, Any]:
    run = _run_exec_command("php", ["-l", file_path], cwd=cwd, timeout_ms=5000)
    if run.get("not_found") or run.get("timed_out"):
        return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "php")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "php")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_php_issues(output, "php")
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "php", issues)]}


def _check_ruby(file_path: str, cwd: str) -> Dict[str, Any]:
    run = _run_exec_command("ruby", ["-wc", file_path], cwd=cwd, timeout_ms=5000)
    if run.get("not_found") or run.get("timed_out"):
        return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "ruby")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "ruby")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_path_based_issues(output, file_path, "ruby")
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "ruby", issues)]}


def _check_go(file_path: str, cwd: str) -> Dict[str, Any]:
    compile_run = _run_exec_command("go", ["tool", "compile", file_path], cwd=cwd, timeout_ms=7000)
    runs: List[Dict[str, Any]] = [_build_run_summary(compile_run, "go tool compile")]
    if not compile_run.get("not_found") and not compile_run.get("timed_out"):
        if int(compile_run.get("exit_code") or 0) == 0:
            return {"handled": True, "issues": [], "runs": runs}
        compile_output = f"{compile_run.get('stdout') or ''}\n{compile_run.get('stderr') or ''}"
        compile_issues = _parse_path_based_issues(compile_output, file_path, "go tool compile")
        runs[0]["issue_count"] = len(compile_issues)
        if compile_issues:
            return {"handled": True, "issues": compile_issues, "runs": runs}

    fmt_run = _run_exec_command("gofmt", ["-e", file_path], cwd=cwd, timeout_ms=5000)
    fmt_issues: List[Dict[str, Any]] = []
    if not fmt_run.get("not_found") and not fmt_run.get("timed_out"):
        fmt_output = f"{fmt_run.get('stdout') or ''}\n{fmt_run.get('stderr') or ''}"
        fmt_issues = _parse_path_based_issues(fmt_output, file_path, "gofmt")
    runs.append(_build_run_summary(fmt_run, "gofmt", fmt_issues))
    if not fmt_run.get("not_found") and not fmt_run.get("timed_out"):
        return {"handled": True, "issues": fmt_issues, "runs": runs}
    return {"handled": False, "issues": [], "runs": runs}


def _check_rust(file_path: str, cwd: str) -> Dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="errpilot-syntax-rs-") as tmp:
        out_path = str(Path(tmp) / "out.rmeta")
        run = _run_exec_command("rustc", ["--emit=metadata", "--crate-type", "lib", "--error-format=short", file_path, "-o", out_path], cwd=cwd, timeout_ms=7000)
        if run.get("not_found") or run.get("timed_out"):
            return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "rustc")]}
        if int(run.get("exit_code") or 0) == 0:
            return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "rustc")]}
        output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
        issues = _parse_path_based_issues(output, file_path, "rustc")
        return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "rustc", issues)]}


def _check_java(file_path: str, cwd: str) -> Dict[str, Any]:
    run = _run_exec_command("javac", ["-Xlint:none", file_path], cwd=cwd, timeout_ms=7000)
    if run.get("not_found") or run.get("timed_out"):
        return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "javac")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "javac")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_path_based_issues(output, file_path, "javac")
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "javac", issues)]}


def _check_kotlin(file_path: str, cwd: str) -> Dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="errpilot-syntax-kt-") as tmp:
        out_path = str(Path(tmp) / "out.jar")
        run = _run_exec_command("kotlinc", [file_path, "-d", out_path], cwd=cwd, timeout_ms=7000)
        if run.get("not_found") or run.get("timed_out"):
            return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "kotlinc")]}
        if int(run.get("exit_code") or 0) == 0:
            return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "kotlinc")]}
        output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
        issues = _parse_kotlin_issues(output, file_path)
        return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "kotlinc", issues)]}


def _check_dart(file_path: str, cwd: str) -> Dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="errpilot-syntax-dart-") as tmp:
        out_path = str(Path(tmp) / "out.dill")
        run = _run_exec_command("dart", ["compile", "kernel", file_path, "-o", out_path], cwd=cwd, timeout_ms=10000)
        if run.get("not_found") or run.get("timed_out"):
            return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "dart")]}
        if int(run.get("exit_code") or 0) == 0:
            return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "dart")]}
        output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
        issues = _parse_path_based_issues(output, file_path, "dart")
        return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "dart", issues)]}


def _check_swift(file_path: str, cwd: str) -> Dict[str, Any]:
    run = _run_exec_command("swiftc", ["-parse", file_path], cwd=cwd, timeout_ms=7000)
    if run.get("not_found") or run.get("timed_out"):
        return {"handled": False, "issues": [], "runs": [_build_run_summary(run, "swiftc")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, "swiftc")]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_path_based_issues(output, file_path, "swiftc")
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, "swiftc", issues)]}


def _check_csharp(file_path: str, cwd: str) -> Dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="errpilot-syntax-cs-") as tmp:
        out_path = str(Path(tmp) / "out.dll")
        run = _run_available_command(
            [
                {"command": "csc", "args": ["/nologo", "/target:library", f"/out:{out_path}", file_path], "cwd": cwd, "timeout_ms": 7000},
                {"command": "mcs", "args": ["-nologo", "-target:library", f"-out:{out_path}", file_path], "cwd": cwd, "timeout_ms": 7000},
            ]
        )
        if not run or run.get("timed_out"):
            missing = run or {"command": "csc", "not_found": True, "timed_out": False, "exit_code": None}
            return {"handled": False, "issues": [], "runs": [_build_run_summary(missing, "csc")]}
        if int(run.get("exit_code") or 0) == 0:
            return {"handled": True, "issues": [], "runs": [_build_run_summary(run, str(run.get('command') or 'csc'))]}
        output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
        issues = _parse_path_based_issues(output, file_path, str(run.get("command") or "csc"))
        return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, str(run.get('command') or 'csc'), issues)]}


def _check_c(file_path: str, cwd: str) -> Dict[str, Any]:
    args = ["-fsyntax-only"]
    if file_path.endswith(".h"):
        args.extend(["-x", "c-header"])
    args.append(file_path)
    run = _run_available_command(
        [
            {"command": "clang", "args": args, "cwd": cwd, "timeout_ms": 7000},
            {"command": "gcc", "args": args, "cwd": cwd, "timeout_ms": 7000},
        ]
    )
    if not run or run.get("timed_out"):
        missing = run or {"command": "clang", "not_found": True, "timed_out": False, "exit_code": None}
        return {"handled": False, "issues": [], "runs": [_build_run_summary(missing, "clang")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, str(run.get('command') or 'clang'))]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_path_based_issues(output, file_path, str(run.get("command") or "clang"))
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, str(run.get('command') or 'clang'), issues)]}


def _check_cpp(file_path: str, cwd: str) -> Dict[str, Any]:
    args = ["-fsyntax-only", "-std=c++17"]
    if re.search(r"\.(hpp|hh|hxx)$", file_path, flags=re.I) or file_path.endswith(".h"):
        args.extend(["-x", "c++-header"])
    args.append(file_path)
    run = _run_available_command(
        [
            {"command": "clang++", "args": args, "cwd": cwd, "timeout_ms": 7000},
            {"command": "g++", "args": args, "cwd": cwd, "timeout_ms": 7000},
        ]
    )
    if not run or run.get("timed_out"):
        missing = run or {"command": "clang++", "not_found": True, "timed_out": False, "exit_code": None}
        return {"handled": False, "issues": [], "runs": [_build_run_summary(missing, "clang++")]}
    if int(run.get("exit_code") or 0) == 0:
        return {"handled": True, "issues": [], "runs": [_build_run_summary(run, str(run.get('command') or 'clang++'))]}
    output = f"{run.get('stdout') or ''}\n{run.get('stderr') or ''}"
    issues = _parse_path_based_issues(output, file_path, str(run.get("command") or "clang++"))
    return {"handled": bool(issues), "issues": issues, "runs": [_build_run_summary(run, str(run.get('command') or 'clang++'), issues)]}


CHECKERS_BY_LANGUAGE = {
    "python": _check_python,
    "javascript": _check_javascript,
    "typescript": _check_typescript,
    "php": _check_php,
    "ruby": _check_ruby,
    "go": _check_go,
    "rust": _check_rust,
    "java": _check_java,
    "kotlin": _check_kotlin,
    "dart": _check_dart,
    "swift": _check_swift,
    "csharp": _check_csharp,
    "c": _check_c,
    "cpp": _check_cpp,
}


def _normalize_checker_label(raw: str) -> str:
    value = str(raw or "").strip()
    if not value:
        return ""
    normalized = value.lower()
    if normalized == "php -l":
        return "php"
    if normalized == "csharp":
        return "csc"
    return value


def build_syntax_checker_status_line(issues: Optional[List[Dict[str, Any]]] = None, runs: Optional[List[Dict[str, Any]]] = None) -> str:
    issues = issues or []
    runs = runs or []
    by_checker: Dict[str, int] = {}
    for issue in issues:
        checker = _normalize_checker_label(str(issue.get("source") or ""))
        if not checker:
            continue
        by_checker[checker] = by_checker.get(checker, 0) + 1
    if by_checker:
        stats = sorted(by_checker.items(), key=lambda item: (-item[1], item[0]))
        parts = [f"{checker}{f' ({count})' if count > 1 else ''}" for checker, count in stats[:8]]
        suffix = f" +{len(stats) - 8} more" if len(stats) > 8 else ""
        return f"Syntax checkers: {' · '.join(parts)}{suffix}"

    clean = []
    for run in runs:
        if run.get("available") and not run.get("timed_out"):
            label = _normalize_checker_label(str(run.get("command") or run.get("checker") or ""))
            if label:
                clean.append(label)
    if clean:
        unique = sorted(set(clean))
        return f"Syntax checkers: {' · '.join(unique)} (clean)"
    return "Syntax checkers: none yet."


def build_syntax_diagnostics_context(diagnostics: Dict[str, Any], max_issues: int = 8) -> str:
    issues = diagnostics.get("issues") or []
    if not isinstance(issues, list) or not issues:
        return ""
    lines = []
    status_line = str(diagnostics.get("checker_status") or build_syntax_checker_status_line(issues, diagnostics.get("runs") or []))
    lines.append(f"ErrPilot syntax diagnostics: {status_line}")
    if diagnostics.get("file_path"):
        lines.append(f"Target file: {diagnostics.get('file_path')}")
    lines.append("Tool findings:")
    for issue in issues[: max(1, int(max_issues or 8))]:
        code = f" {issue.get('code')}" if issue.get("code") else ""
        lines.append(f"- {issue.get('line') or 1}:{issue.get('column') or 1} [{issue.get('source') or 'checker'}{code}] {issue.get('message') or 'syntax error'}")
    return "\n".join(lines)


__all__ = [
    "collect_syntax_diagnostics",
    "build_syntax_checker_status_line",
    "build_syntax_diagnostics_context",
    "probe_syntax_checker_commands",
]


def collect_syntax_diagnostics(error_text: str, cwd: Optional[str] = None, language_hint: str = "", language: str = "") -> Dict[str, Any]:
    run_cwd = str(Path(cwd or os.getcwd()).resolve())
    hint = language_hint or language
    target = _resolve_syntax_target(str(error_text or ""), run_cwd, language_hint=hint)
    if not target.get("file_path"):
        return {
            "handled": False,
            "reason": "no-file",
            "language": target.get("language") or _map_hint_language(hint) or "unknown",
            "file_path": "",
            "issues": [],
            "runs": [],
            "checker_status": "Syntax checkers: none yet.",
        }

    language = str(target.get("language") or "")
    if not language or language == "unknown":
        language = _detect_language_from_extension(str(target.get("file_path") or ""))
    checker = CHECKERS_BY_LANGUAGE.get(language)
    if checker is None:
        return {
            "handled": False,
            "reason": "unsupported-language",
            "language": language,
            "file_path": str(target.get("file_path") or ""),
            "issues": [],
            "runs": [],
            "checker_status": "Syntax checkers: none yet.",
        }

    result = checker(str(target.get("file_path") or ""), run_cwd)
    issues = _dedupe_issues(result.get("issues") or [])
    runs = result.get("runs") if isinstance(result.get("runs"), list) else []
    return {
        "handled": bool(result.get("handled")),
        "reason": "ok" if result.get("handled") and issues else ("clean" if result.get("handled") else "checker-unavailable"),
        "language": language,
        "file_path": str(target.get("file_path") or ""),
        "issues": issues,
        "runs": runs,
        "checker_status": build_syntax_checker_status_line(issues, runs),
    }


def _probe_tool(command: str, args: List[str], timeout_ms: int = 1200) -> Dict[str, Any]:
    run = _run_exec_command(command, args, timeout_ms=timeout_ms)
    return {
        "command": command,
        "available": not bool(run.get("not_found")),
        "timed_out": bool(run.get("timed_out")),
        "exit_code": run.get("exit_code"),
    }


def probe_syntax_checker_commands(timeout_ms: int = 1200) -> Dict[str, Any]:
    groups = [
        {"checker": "ruff", "candidates": [("ruff", ["--version"])]},
        {"checker": "flake8", "candidates": [("flake8", ["--version"])]},
        {"checker": "node", "candidates": [("node", ["--version"])]},
        {"checker": "tsc", "candidates": [("tsc", ["--version"]), ("npx", ["--no-install", "tsc", "--version"])]},
        {"checker": "php", "candidates": [("php", ["-v"])]},
        {"checker": "ruby", "candidates": [("ruby", ["-v"])]},
        {"checker": "go tool compile", "candidates": [("go", ["version"])]},
        {"checker": "gofmt", "candidates": [("gofmt", ["-h"])]},
        {"checker": "rustc", "candidates": [("rustc", ["--version"])]},
        {"checker": "javac", "candidates": [("javac", ["-version"])]},
        {"checker": "kotlinc", "candidates": [("kotlinc", ["-version"])]},
        {"checker": "dart", "candidates": [("dart", ["--version"])]},
        {"checker": "swiftc", "candidates": [("swiftc", ["--version"])]},
        {"checker": "csc", "candidates": [("csc", ["-help"]), ("mcs", ["-help"])]},
        {"checker": "clang/gcc", "candidates": [("clang", ["--version"]), ("gcc", ["--version"])]},
        {"checker": "clang++/g++", "candidates": [("clang++", ["--version"]), ("g++", ["--version"])]},
    ]

    results: List[Dict[str, Any]] = []
    for group in groups:
        selected: Optional[Dict[str, Any]] = None
        for command, args in group.get("candidates") or []:
            probe = _probe_tool(str(command), [str(item) for item in args], timeout_ms=timeout_ms)
            if probe.get("available"):
                selected = {
                    "checker": group.get("checker"),
                    "command": command,
                    "available": True,
                    "timed_out": probe.get("timed_out"),
                    "exit_code": probe.get("exit_code"),
                }
                break
            selected = {
                "checker": group.get("checker"),
                "command": command,
                "available": False,
                "timed_out": probe.get("timed_out"),
                "exit_code": probe.get("exit_code"),
            }
        if selected is not None:
            results.append(selected)

    available = [str(item.get("command") or "") for item in results if item.get("available")]
    checker_status = f"Syntax checkers: {' · '.join(sorted(set(available)))}" if available else "Syntax checkers: none yet."
    return {"checker_status": checker_status, "checkers": results}
