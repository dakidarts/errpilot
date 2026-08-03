from __future__ import annotations

import re
from pathlib import Path
from typing import List, Optional, Tuple

from .batch import extract_error_blocks
from .redact import redact_text

DEFAULT_EXCLUDES = {
    "node_modules", ".git", "dist", "build", "coverage", ".next", ".nuxt",
    "target", "vendor", ".venv", "venv", "__pycache__",
}

ALLOWED_EXTENSIONS = {
    ".js", ".jsx", ".ts", ".tsx",
    ".py", ".go", ".rs", ".java", ".kt", ".swift",
    ".php", ".rb", ".c", ".h", ".cpp", ".cc", ".cxx", ".hpp", ".hh",
    ".cs", ".dart",
    ".json", ".yml", ".yaml", ".toml",
    ".md", ".txt",
}

ALLOWED_FILES = {
    "package.json", "tsconfig.json", "Cargo.toml", "go.mod", "go.sum",
    "pyproject.toml", "requirements.txt", "Pipfile", "Gemfile",
    "composer.json", "Makefile", "CMakeLists.txt", "build.gradle",
    "settings.gradle", "gradle.properties", "pom.xml", "Podfile",
    "pubspec.yaml",
}

FILE_REF_PATTERNS: List[Tuple[re.Pattern, int, Optional[int], Optional[int]]] = [
    # Python: File "app.py", line 42
    (re.compile(r"File \"(.+?)\", line (\d+)", re.I), 1, 2, None),
    # JS/TS: at foo (path/file.js:12:34)
    (re.compile(r"\((.+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)\)"), 1, 2, 3),
    # JS/TS: path/file.js:12:34
    (re.compile(r"(^|\s)([^\s]+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)", re.M), 2, 3, 4),
    # Go: path/file.go:12
    (re.compile(r"(^|\s)([^\s]+?\.go):(\d+)", re.M), 2, 3, None),
    # Rust: --> src/main.rs:12:8
    (re.compile(r"--> (.+?):(\d+):(\d+)", re.M), 1, 2, 3),
    # Java: (Foo.java:123)
    (re.compile(r"\(([^()]+?\.java):(\d+)\)"), 1, 2, None),
    # C/C++: file.c:123
    (re.compile(r"(^|\s)([^\s]+?\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)", re.M), 2, 3, None),
]


def extract_file_refs(text: str) -> List[dict]:
    refs = []
    for pattern, file_idx, line_idx, col_idx in FILE_REF_PATTERNS:
        for match in pattern.finditer(text):
            groups = match.groups()
            file = groups[file_idx - 1] if file_idx and file_idx <= len(groups) else None
            line = None
            if line_idx and line_idx <= len(groups):
                try:
                    line = int(groups[line_idx - 1])
                except (ValueError, IndexError):
                    line = None
            col = None
            if col_idx and col_idx <= len(groups):
                try:
                    col = int(groups[col_idx - 1])
                except (ValueError, IndexError):
                    col = None
            if file:
                entry: dict = {"file": file, "line": line}
                if col is not None:
                    entry["col"] = col
                refs.append(entry)
    return refs


def normalize_path(raw: str | None) -> str | None:
    if not raw:
        return None
    return re.sub(r"[\s),;]+$", "", raw)


def dedupe_file_refs(refs: List[dict]) -> List[dict]:
    seen = set()
    out = []
    for ref in refs:
        key = f"{ref.get('file')}:{ref.get('line') or ''}:{ref.get('col') or ''}"
        if key in seen:
            continue
        seen.add(key)
        out.append(ref)
    return out


def format_numbered_lines(lines: List[str], start_line: int) -> str:
    width = len(str(start_line + len(lines) - 1)) if lines else 1
    return "\n".join([f"{str(start_line + i).rjust(width)} | {line}" for i, line in enumerate(lines)])


def read_snippet_from_stream(path: Path, center_line: Optional[int], context_lines: int, max_bytes: int) -> dict:
    start_line = max(1, (center_line or 1) - context_lines)
    end_line = (center_line + context_lines) if center_line else start_line + context_lines * 2
    lines: List[str] = []
    total = 0
    bytes_read = 0
    truncated = False
    with path.open("r", encoding="utf-8", errors="ignore") as handle:
        for raw in handle:
            bytes_read += len(raw.encode("utf-8", errors="ignore"))
            total += 1
            if start_line <= total <= end_line:
                lines.append(raw.rstrip("\n"))
            if total >= end_line:
                break
            if bytes_read >= max_bytes:
                truncated = True
                break
    return {"lines": lines, "start_line": start_line, "end_line": min(end_line, total), "total_lines": total, "truncated": truncated}


def read_file_context(path: Path, line: Optional[int], context_lines: int, max_bytes: int, full_file: bool, snippet_only: bool) -> dict:
    size = path.stat().st_size
    include_full = full_file or (not snippet_only and size <= max_bytes)
    if include_full:
        content = path.read_text(encoding="utf-8", errors="ignore").split("\n")
        return {
            "mode": "full",
            "start_line": 1,
            "end_line": len(content),
            "content": format_numbered_lines(content, 1),
            "total_lines": len(content),
        }
    snippet = read_snippet_from_stream(path, line, max(context_lines, 5), max_bytes)
    return {
        "mode": "snippet",
        "start_line": snippet["start_line"],
        "end_line": snippet["end_line"],
        "content": format_numbered_lines(snippet["lines"], snippet["start_line"]),
        "total_lines": snippet["total_lines"],
        "truncated": snippet["truncated"],
    }


def resolve_path(file: str | None, base_dir: Path) -> Optional[Path]:
    """Resolve an explicitly user-supplied path (--include/--file args)."""
    if not file:
        return None
    path = Path(file)
    if not path.is_absolute():
        path = base_dir / path
    return path


def resolve_ref_path(file: str | None, base_dir: Path) -> Optional[Path]:
    """Resolve a file reference extracted from untrusted log text, confined to
    the project subtree.

    Absolute paths (e.g. `/etc/passwd` in a Python traceback) are rejected
    unless they already live inside base_dir, preventing arbitrary file
    exfiltration through crafted error logs.
    """
    if not file:
        return None
    path = Path(file)
    if not path.is_absolute():
        path = base_dir / path
    try:
        resolved = path.resolve(strict=False)
        base_resolved = base_dir.resolve(strict=False)
        resolved.relative_to(base_resolved)
        return path
    except (ValueError, OSError):
        return None


def build_fix_context(
    log_text: str,
    base_dir: Path,
    max_files: int,
    context_lines: int,
    max_bytes: int,
    max_blocks: int = 20,
    max_lines_per_block: int = 120,
    block_index: int = 0,
    include: Optional[List[str]] = None,
    full_file: bool = False,
    snippet_only: bool = False,
):
    blocks = extract_error_blocks(log_text, max_blocks=max_blocks, max_lines_per_block=max_lines_per_block)
    requested_block = max(0, int(block_index or 0))
    if blocks:
        # Treat block selectors as user-facing one-based indices, while remaining
        # backward compatible with zero selecting the first block.
        selected_block_index = 0 if requested_block == 0 else min(len(blocks) - 1, requested_block - 1)
        error_block = blocks[selected_block_index]
    else:
        selected_block_index = 0
        error_block = log_text.strip()

    refs = dedupe_file_refs(extract_file_refs(error_block))
    include = include or []
    all_files = [ref.get("file") for ref in refs] + include

    seen = set()
    files: List[str] = []
    for raw in all_files:
        normalized = normalize_path(raw)
        if not normalized or normalized in seen:
            continue
        seen.add(normalized)
        files.append(normalized)

    selected = files[:max_files]
    contexts = []
    for file in selected:
        ref = next((r for r in refs if r.get("file") == file), {})
        is_user_include = file in include
        path = resolve_path(file, base_dir) if is_user_include else resolve_ref_path(file, base_dir)
        if path is None:
            contexts.append({"file": file, "missing": True, "error": "path escapes project root"})
            continue
        if not path.exists():
            contexts.append({"file": file, "missing": True})
            continue
        try:
            ctx = read_file_context(path, ref.get("line"), context_lines, max_bytes, full_file, snippet_only)
            # File contents pulled for context may contain secrets; scrub
            # before they enter the prompt.
            ctx["content"] = redact_text(ctx["content"])["redacted"]
        except Exception as exc:
            contexts.append({"file": file, "missing": True, "error": str(exc)})
            continue
        contexts.append({
            "file": file,
            "missing": False,
            "line": ref.get("line"),
            "col": ref.get("col"),
            "context": ctx,
        })

    lines = [
        f"Working directory: {base_dir}",
        f"Selected error block: {selected_block_index + 1} of {len(blocks) or 1}",
    ]
    if not contexts:
        lines.append("No file references detected.")

    for entry in contexts:
        if entry.get("missing"):
            lines.append(f"\nFILE: {entry['file']}")
            lines.append("STATUS: missing (file not found)")
            continue
        ctx = entry["context"]
        if ctx["mode"] == "full":
            range_line = f"lines 1-{ctx['total_lines']}"
        else:
            range_line = f"lines {ctx['start_line']}-{ctx['end_line']} of {ctx['total_lines']}"
        hint = ""
        if entry.get("line"):
            hint = f" (error line: {entry['line']}{':' + str(entry['col']) if entry.get('col') else ''})"
        lines.append(f"\nFILE: {entry['file']}{hint}")
        lines.append(f"RANGE: {range_line}")
        lines.append("CONTENT:")
        lines.append(ctx["content"])

    return {
        "error_block": error_block,
        "context_text": "\n".join(lines),
        "file_contexts": contexts,
    }


def _collect_files_from_dir(
    dir_path: Path,
    excludes: set[str],
    max_files: int,
    out: list[Path],
) -> None:
    if len(out) >= max_files:
        return
    try:
        entries = list(dir_path.iterdir())
    except Exception:
        return
    for entry in entries:
        if len(out) >= max_files:
            break
        if entry.name in excludes:
            continue
        if entry.is_dir():
            _collect_files_from_dir(entry, excludes, max_files, out)
        elif entry.is_file():
            if entry.name in ALLOWED_FILES or entry.suffix.lower() in ALLOWED_EXTENSIONS:
                out.append(entry)


def build_pwd_context(
    base_dir: Path,
    files: list[str] | None = None,
    dirs: list[str] | None = None,
    discover: bool = False,
    max_files: int = 12,
    context_lines: int = 80,
    max_bytes: int = 200000,
    full_file: bool = False,
    snippet_only: bool = False,
) -> dict:
    excludes = DEFAULT_EXCLUDES.copy()
    resolved_files: list[Path] = []

    for file in (files or []):
        p = Path(file)
        if not p.is_absolute():
            p = base_dir / p
        resolved_files.append(p)

    dir_list: list[Path] = []
    for d in (dirs or []):
        p = Path(d)
        if not p.is_absolute():
            p = base_dir / p
        dir_list.append(p)

    if discover:
        dir_list.append(base_dir)

    for d in dir_list:
        if len(resolved_files) >= max_files:
            break
        _collect_files_from_dir(d, excludes, max_files, resolved_files)

    unique: list[Path] = []
    seen: set[str] = set()
    for fp in resolved_files:
        try:
            rel = fp.relative_to(base_dir)
        except ValueError:
            rel = fp
        key = str(rel)
        if key in seen:
            continue
        seen.add(key)
        unique.append(fp)

    total_bytes = 0
    file_contexts: list[dict] = []
    for fp in unique[:max_files]:
        try:
            rel = fp.relative_to(base_dir)
        except ValueError:
            rel = fp
        if not fp.exists():
            file_contexts.append({"file": str(rel), "resolved": str(fp), "missing": True})
            continue
        size = fp.stat().st_size
        total_bytes += size
        try:
            ctx = read_file_context(fp, None, context_lines, max_bytes, full_file, snippet_only)
            ctx["content"] = redact_text(ctx["content"])["redacted"]
        except Exception as exc:
            file_contexts.append({"file": str(rel), "resolved": str(fp), "missing": True, "error": str(exc)})
            continue
        file_contexts.append({
            "file": str(rel),
            "resolved": str(fp),
            "missing": False,
            "context": ctx,
            "bytes": size,
        })

    lines = [
        f"Project root: {base_dir}",
        f"Files included: {len(file_contexts)}",
    ]
    if not file_contexts:
        lines.append("No files collected.")

    for entry in file_contexts:
        if entry.get("missing"):
            lines.append(f"\nFILE: {entry['file']}")
            lines.append("STATUS: missing (file not found)")
            continue
        ctx = entry["context"]
        if ctx["mode"] == "full":
            range_line = f"lines 1-{ctx['total_lines']}"
        else:
            range_line = f"lines {ctx['start_line']}-{ctx['end_line']} of {ctx['total_lines']}"
        lines.append(f"\nFILE: {entry['file']}")
        lines.append(f"RANGE: {range_line}")
        lines.append("CONTENT:")
        lines.append(ctx["content"])

    detection_text = "\n".join(
        f["context"]["content"] for f in file_contexts if not f.get("missing")
    )[:20000]

    return {
        "files": file_contexts,
        "context_text": "\n".join(lines),
        "detection_text": detection_text,
        "total_bytes": total_bytes,
    }
