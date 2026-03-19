from __future__ import annotations

import re

SECRET_PATTERNS = [
    re.compile(r"sk-(?:proj-)?[A-Za-z0-9_-]{20,}", re.I),
    re.compile(r"gh(?:p|o|u|s|r)_[A-Za-z0-9]{30,}", re.I),
    re.compile(r"Bearer\s+[A-Za-z0-9._-]{20,}", re.I),
    re.compile(r"AIza[0-9A-Za-z-_]{35}"),
    re.compile(r"sk_(?:live|test)_[A-Za-z0-9]{16,}", re.I),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"(?i)aws_secret_access_key\s*[:=]\s*[A-Za-z0-9/+=]{40}"),
    re.compile(r"(?i)api[_-]?key\s*[:=]\s*\S+"),
]

EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def redact_text(text: str, redact_emails: bool = False):
    redacted = text
    count = 0
    for pattern in SECRET_PATTERNS:
        redacted, n = pattern.subn("[REDACTED]", redacted)
        count += n
    if redact_emails:
        redacted, n = EMAIL_PATTERN.subn("[REDACTED_EMAIL]", redacted)
        count += n
    return {"redacted": redacted, "redacted_count": count}
