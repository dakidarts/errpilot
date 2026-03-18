from __future__ import annotations

import re

LOCATION_PATTERNS = [
    re.compile(r"File \"(.+?)\", line (\d+)", re.I),
    re.compile(r"\((.+?):(\d+):(\d+)\)"),
    re.compile(r"(^|\s)([^\s]+\.(?:js|ts|jsx|tsx)):(\d+):(\d+)", re.M),
    re.compile(r"(^|\s)([^\s]+\.go):(\d+)", re.M),
    re.compile(r"--> (.+?):(\d+):(\d+)", re.M),
    re.compile(r"\(([^()]+\.java):(\d+)\)"),
    re.compile(r"(^|\s)([^\s]+\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)", re.M),
]


def extract_location(text: str) -> dict:
    for pattern in LOCATION_PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        groups = match.groups()
        if len(groups) >= 3:
            file = groups[0] or groups[1]
            try:
                line = int(groups[1] or groups[2])
            except Exception:
                line = None
            try:
                col = int(groups[2] or groups[3])
            except Exception:
                col = None
            if file and line:
                return {"file": file, "line": line, "col": col}
        if len(groups) >= 2:
            file = groups[0] or groups[1]
            try:
                line = int(groups[1] or groups[2])
            except Exception:
                line = None
            if file and line:
                return {"file": file, "line": line}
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
