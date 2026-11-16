from __future__ import annotations

from errpilot.formatter import (
    parse_fix_response_sections,
    parse_security_response,
    parse_structured_response,
)


def test_parse_structured_response_captures_headers_and_body():
    text = """❌ TypeError Detected

🧠 What it means:
Adding a string and a number.

📍 Why it happened:
The value is an int.

💡 Fix:
str(value)

⚡ Pro Tip:
Use f-strings."""
    parsed = parse_structured_response(text)
    assert parsed["error_detected"] == "TypeError Detected"
    assert parsed["what_happened"] == "Adding a string and a number."
    assert parsed["why_happened"] == "The value is an int."
    assert parsed["how_to_fix"] == "str(value)"
    assert parsed["pro_tip"] == "Use f-strings."


def test_parse_fix_and_security_sections():
    fix = parse_fix_response_sections(
        """🛠 Fix Summary:
- change one

✅ Why this fix is safe:
- no behavior change

📁 Patched Files:
FILE: app.py
print(1)

🧾 Diff:
--- a/app.py
+++ b/app.py"""
    )
    assert fix["fix_summary"] == "- change one"
    assert fix["fix_safe"] == "- no behavior change"
    assert "FILE: app.py" in fix["patched_files"]
    assert fix["diff"].startswith("--- a/app.py")

    security = parse_security_response(
        """🛡️ Security Assessment:
High

🔍 Vulnerability Analysis:
CWE-79

💡 Defensive Fix:
Escape output

🧪 Validation Steps:
Add test

⚡ Security Best Practice:
Validate input"""
    )
    assert security["security_assessment"] == "High"
    assert security["vulnerability_analysis"] == "CWE-79"
    assert security["defensive_fix"] == "Escape output"
    assert security["validation_steps"] == "Add test"
    assert security["security_best_practice"] == "Validate input"
