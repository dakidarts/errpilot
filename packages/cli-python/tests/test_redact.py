import os
from pathlib import Path

from errpilot.redact import (
    redact_text,
    get_redact_observability,
    clear_redact_history,
    list_redact_events,
)


def test_redacts_common_secret_patterns():
    text = "\n".join([
        "OPENAI=sk-proj-1234567890abcdefghijklmnop",
        "GITHUB=gho_1234567890123456789012345678901234",
        "Authorization: Bearer verylongtokenvalue1234567890",
        "aws_secret_access_key=abcdABCD1234abcdABCD1234abcdABCD1234abcd",
    ])
    out = redact_text(text)
    assert "[REDACTED:openai_key]" in out["redacted"]
    assert "[REDACTED:github_token]" in out["redacted"]
    assert "[REDACTED:bearer_token]" in out["redacted"]
    assert "[REDACTED:aws_secret_key]" in out["redacted"]
    assert out["redacted_count"] >= 4


def test_does_not_redact_normal_stack_trace():
    text = "TypeError: x is not a function\n    at foo (/app/index.js:12:34)"
    out = redact_text(text)
    assert out["redacted"] == text
    assert out["redacted_count"] == 0


def test_redact_observability_records_events_and_clear(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    history_file = tmp_path / "redact-history.json"
    prev = os.getenv("ERRPILOT_REDACT_HISTORY_FILE")
    os.environ["ERRPILOT_REDACT_HISTORY_FILE"] = str(history_file)
    try:
        clear_redact_history()
        out = redact_text(
            "OPENAI=sk-proj-1234567890abcdefghijklmnop hello@example.com",
            redact_emails=True,
            redact_enabled=True,
            record=True,
            command="analyze",
            mode="analyze",
            source="test-python",
        )
        assert out["changed"] is True
        assert out["redacted_count"] >= 2
        snapshot = get_redact_observability(top=3, recent=3, source="test-python")
        assert snapshot["summary"]["total"] == 1
        assert snapshot["summary"]["changed"] == 1
        assert snapshot["summary"]["totalRedactions"] >= 2
        assert len(list_redact_events(limit=1, source="test-python")) == 1
        clear_redact_history()
        empty = get_redact_observability(source="test-python")
        assert empty["summary"]["total"] == 0
    finally:
        if prev is None:
            os.environ.pop("ERRPILOT_REDACT_HISTORY_FILE", None)
        else:
            os.environ["ERRPILOT_REDACT_HISTORY_FILE"] = prev
