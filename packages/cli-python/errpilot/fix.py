from __future__ import annotations

import re
from pathlib import Path
from typing import List, Optional

FILE_REF_PATTERNS = [
    re.compile(r"File \"(.+?)\", line (\d+)", re.I),
    re.compile(r"\((.+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)\)"),
    re.compile(r"(^|\s)([^\s]+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)", re.M),
    re.compile(r"(^|\s)([^\s]+?\.go):(\d+)", re.M),
    re.compile(r"--> (.+?):(\d+):(\d+)", re.M),
    re.compile(r"\(([^()]+?\.java):(\d+)\)"),
    re.compile(r"(^|\s)([^\s]+?\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)", re.M),
]


def extract_file_refs(text: str) -> List[dict]:
    refs = []
    for pattern in FILE_REF_PATTERNS:
        for match in pattern.finditer(text):
            groups = match.groups()
            file = groups[0] if groups else None
            line = None
            if len(groups) >= 2:
                try:
                    line = int(groups[1])
                except Exception:
                    line = None
            if file:
                refs.append({"file": file, "line": line})
    return refs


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


def build_fix_context(log_text: str, base_dir: Path, max_files: int, context_lines: int, max_bytes: int):
    refs = extract_file_refs(log_text)
    files = []
    for ref in refs:
        file_path = Path(ref["file"])
        if not file_path.is_absolute():
            file_path = base_dir / file_path
        files.append({"path": file_path, "line": ref.get("line")})
        if len(files) >= max_files:
            break

    lines = [f"Working directory: {base_dir}", f"Files included: {len(files)}"]
    for entry in files:
        path = entry["path"]
        if not path.exists():
            lines.append(f"\nFILE: {path}")
            lines.append("STATUS: missing (file not found)")
            continue
        snippet = read_snippet_from_stream(path, entry.get("line"), context_lines, max_bytes)
        lines.append(f"\nFILE: {path}")
        lines.append(f"RANGE: lines {snippet['start_line']}-{snippet['end_line']} of {snippet['total_lines']}")
        lines.append("CONTENT:")
        lines.append(format_numbered_lines(snippet["lines"], snippet["start_line"]))
    return "\n".join(lines)
