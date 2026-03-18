from __future__ import annotations

import re
from typing import List

START_PATTERNS = [
    re.compile(r"Traceback \(most recent call last\)"),
    re.compile(r"^\w*Error:", re.M),
    re.compile(r"^\w*Warning:", re.M),
    re.compile(r"error\[E\d{4}\]", re.I),
    re.compile(r"Exception in thread", re.I),
    re.compile(r"^panic:", re.I),
    re.compile(r"runtime error:", re.I),
    re.compile(r"UnhandledPromiseRejection", re.I),
    re.compile(r"ERR_MODULE_NOT_FOUND", re.I),
    re.compile(r"Cannot find module", re.I),
    re.compile(r"error TS\d+", re.I),
    re.compile(r"TypeError:", re.I),
    re.compile(r"ReferenceError:", re.I),
    re.compile(r"SyntaxError:", re.I),
]


def extract_error_blocks(text: str, max_blocks: int = 20, max_lines_per_block: int = 120) -> List[str]:
    lines = text.split("\n")
    starts: List[int] = []
    for i, line in enumerate(lines):
        if any(p.search(line) for p in START_PATTERNS):
            starts.append(i)

    if not starts:
        trimmed = text.strip()
        return [trimmed] if trimmed else []

    blocks: List[str] = []
    for i, start in enumerate(starts):
        if len(blocks) >= max_blocks:
            break
        end = starts[i + 1] if i + 1 < len(starts) else len(lines)
        slice_lines = lines[start:min(end, start + max_lines_per_block)]
        block = "\n".join(slice_lines).strip()
        if block:
            blocks.append(block)
    return blocks
