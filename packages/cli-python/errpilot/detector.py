from __future__ import annotations

import re

LANGUAGE_PATTERNS = {
    "python": re.compile(r"\.py\b|Traceback", re.I),
    "javascript": re.compile(r"\.js\b|TypeError|ReferenceError", re.I),
    "typescript": re.compile(r"\.ts\b|TS\d+", re.I),
    "go": re.compile(r"\.go\b|panic:", re.I),
    "rust": re.compile(r"\.rs\b|error\[E\d+\]", re.I),
    "java": re.compile(r"\.java\b|Exception", re.I),
    "csharp": re.compile(r"\.cs\b|System\.", re.I),
    "cpp": re.compile(r"\.(?:cpp|cxx|hpp)\b", re.I),
    "c": re.compile(r"\.(?:c|h)\b", re.I),
    "ruby": re.compile(r"\.rb\b", re.I),
    "php": re.compile(r"\.php\b", re.I),
    "dart": re.compile(r"\.dart\b", re.I),
    "kotlin": re.compile(r"\.kt\b", re.I),
    "swift": re.compile(r"\.swift\b", re.I),
}


def detect_language(text: str) -> dict:
    for lang, pattern in LANGUAGE_PATTERNS.items():
        if pattern.search(text):
            return {"language": lang, "framework": None, "confidence": 0.65}
    return {"language": "unknown", "framework": None, "confidence": 0.0}
