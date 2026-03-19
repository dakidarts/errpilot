from errpilot.redact import redact_text


def test_redacts_common_secret_patterns():
    text = "\n".join([
        "OPENAI=sk-proj-1234567890abcdefghijklmnop",
        "GITHUB=gho_1234567890123456789012345678901234",
        "Authorization: Bearer verylongtokenvalue1234567890",
        "aws_secret_access_key=abcdABCD1234abcdABCD1234abcdABCD1234abcd",
    ])
    out = redact_text(text)
    assert "[REDACTED]" in out["redacted"]
    assert out["redacted_count"] >= 4


def test_does_not_redact_normal_stack_trace():
    text = "TypeError: x is not a function\n    at foo (/app/index.js:12:34)"
    out = redact_text(text)
    assert out["redacted"] == text
    assert out["redacted_count"] == 0
