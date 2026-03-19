from __future__ import annotations

import re

LOCATION_PATTERNS = [
    {"regex": re.compile(r"File \"(.+?)\", line (\d+)", re.I), "file": 1, "line": 2},
    {"regex": re.compile(r"\((.+?):(\d+):(\d+)\)"), "file": 1, "line": 2, "col": 3},
    {"regex": re.compile(r"(^|\s)([^\s]+\.(?:js|ts|jsx|tsx)):(\d+):(\d+)", re.M), "file": 2, "line": 3, "col": 4},
    {"regex": re.compile(r"(^|\s)([^\s]+\.go):(\d+)", re.M), "file": 2, "line": 3},
    {"regex": re.compile(r"--> (.+?):(\d+):(\d+)", re.M), "file": 1, "line": 2, "col": 3},
    {"regex": re.compile(r"\(([^()]+\.java):(\d+)\)"), "file": 1, "line": 2},
    {"regex": re.compile(r"(^|\s)([^\s]+\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)", re.M), "file": 2, "line": 3},
]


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
    return value.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def build_annotation(level: str, message: str, file: str | None = None, line: int | None = None, col: int | None = None) -> str:
    props = []
    if file:
        props.append(f"file={encode(file)}")
    if line:
        props.append(f"line={line}")
    if col:
        props.append(f"col={col}")
    props_part = f" {' '.join(props)}" if props else ""
    return f"::{level}{props_part}::{encode(message)}"
