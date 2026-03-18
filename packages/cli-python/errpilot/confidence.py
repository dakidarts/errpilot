from __future__ import annotations

import re

LOW_CONFIDENCE_PATTERNS = [
    re.compile(p, re.I)
    for p in [
        r"\bnot sure\b",
        r"\bunsure\b",
        r"\bmaybe\b",
        r"\bpossibly\b",
        r"\bcould be\b",
        r"\bmight be\b",
        r"\bunclear\b",
        r"\bcan't tell\b",
        r"\bcannot tell\b",
        r"\binsufficient\b",
        r"\bno context\b",
        r"\blimited context\b",
        r"\bambiguous\b",
    ]
]


def estimate_confidence(text: str) -> dict:
    if not text:
        return {"score": 0.1, "level": "low"}
    score = 0.8
    lowered = text.lower()
    for pattern in LOW_CONFIDENCE_PATTERNS:
        if pattern.search(lowered):
            score -= 0.12
    if len(text) < 200:
        score -= 0.08
    score = max(0.05, min(0.95, score))
    level = "high" if score >= 0.7 else "medium" if score >= 0.45 else "low"
    return {"score": round(score, 2), "level": level}


def build_search_suggestion(error_text: str, detection: dict) -> str:
    base = re.sub(r"[\r\n]+", " ", error_text)
    base = re.sub(r"[^\w\s:-]", " ", base)
    base = re.sub(r"\b\d+\b", " ", base)
    base = re.sub(r"\s+", " ", base).strip()
    tokens = " ".join([w for w in base.split(" ") if len(w) > 2][:8])
    lang = detection.get("language")
    return f"{tokens} {lang} error" if lang and lang != "unknown" else tokens
