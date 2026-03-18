from __future__ import annotations

from pathlib import Path
from typing import List

from .fix import read_snippet_from_stream, format_numbered_lines

SKIP_DIRS = {
    ".git",
    "node_modules",
    "dist",
    "build",
    "out",
    "coverage",
    ".next",
    ".venv",
    ".tox",
    "__pycache__",
}

CODE_EXTS = {
    ".js", ".jsx", ".ts", ".tsx",
    ".py", ".rb", ".php", ".go", ".rs",
    ".java", ".kt", ".swift", ".dart",
    ".c", ".h", ".cpp", ".hpp", ".cs",
    ".json", ".yml", ".yaml",
}


def collect_files(root: Path, max_files: int) -> List[Path]:
    files: List[Path] = []
    queue = [root]
    while queue and len(files) < max_files:
        current = queue.pop(0)
        try:
            entries = list(current.iterdir())
        except Exception:
            continue
        for entry in entries:
            if len(files) >= max_files:
                break
            if entry.is_dir():
                if entry.name in SKIP_DIRS:
                    continue
                queue.append(entry)
            elif entry.is_file() and entry.suffix.lower() in CODE_EXTS:
                files.append(entry)
    return files


def build_context(paths: List[str], base_dir: Path, max_files: int, context_lines: int, max_bytes: int):
    file_entries = []
    roots = []
    for raw in paths:
        resolved = Path(raw)
        if not resolved.is_absolute():
            resolved = base_dir / resolved
        if not resolved.exists():
            file_entries.append({"file": raw, "missing": True})
            continue
        if resolved.is_dir():
            roots.append(resolved)
            for file in collect_files(resolved, max_files - len(file_entries)):
                snippet = read_snippet_from_stream(file, None, context_lines, max_bytes)
                file_entries.append({"file": str(file), "context": snippet})
                if len(file_entries) >= max_files:
                    break
        else:
            snippet = read_snippet_from_stream(resolved, None, context_lines, max_bytes)
            file_entries.append({"file": str(resolved), "context": snippet})
        if len(file_entries) >= max_files:
            break

    lines = [f"Context roots: {', '.join(str(r) for r in roots) if roots else '(none)'}"]
    lines.append(f"Files included: {len(file_entries)}")
    for entry in file_entries:
        if entry.get("missing"):
            lines.append(f"\nFILE: {entry['file']}")
            lines.append("STATUS: missing (file not found)")
            continue
        ctx = entry["context"]
        lines.append(f"\nFILE: {entry['file']}")
        lines.append(f"RANGE: lines {ctx['start_line']}-{ctx['end_line']} of {ctx['total_lines']}")
        lines.append("CONTENT:")
        lines.append(format_numbered_lines(ctx["lines"], ctx["start_line"]))

    return {"context_text": "\n".join(lines), "files": file_entries}
