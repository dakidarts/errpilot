from __future__ import annotations

from errpilot.policy import run_policy_checks


def test_policy_detects_security_and_style_violations():
    diff = "\n".join([
        "diff --git a/app.py b/app.py",
        "+++ b/app.py",
        "@@ -1,2 +1,5 @@",
        "+NODE_TLS_REJECT_UNAUTHORIZED = 0",
        "+password = 'super-secret-value'",
        "+eval(user_input)",
        "+value = 1  # TODO: remove",
        "+trailing = 1 ",
        "+" + "x" * 160,
    ])
    report = run_policy_checks(diff, max_line_length=120)
    ids = {violation["id"] for violation in report["violations"]}
    assert "security.no-disable-cert-validation" in ids
    assert "security.no-hardcoded-secrets" in ids
    assert "security.no-eval" in ids
    assert "style.code-comment-marker" in ids
    assert "style.trailing-whitespace" in ids
    assert "style.max-line-length" in ids
    assert report["summary"]["high"] >= 3
    assert report["summary"]["total"] == len(report["violations"])


def test_policy_detects_dependency_license_changes():
    diff = "\n".join([
        "diff --git a/package.json b/package.json",
        "+++ b/package.json",
        "@@ -1,2 +1,3 @@",
        '+  "dependencies": {',
        '+    "copyleft-lib": "GPL-3.0"',
        "+  }",
    ])
    report = run_policy_checks(diff)
    ids = {violation["id"] for violation in report["violations"]}
    assert "license.review-new-dependency" in ids
    assert any(item.startswith("license.restricted-") for item in ids)
    autofixes = {item["id"] for item in report["summary"]["approved_autofixes"]}
    assert "license.review-new-dependency" in autofixes


def test_policy_ignores_clean_diffs_and_non_b_paths():
    clean = "\n".join([
        "diff --git a/app.py b/app.py",
        "+++ b/app.py",
        "@@ -1 +1 @@",
        "+print('ok')",
    ])
    report = run_policy_checks(clean)
    assert report["summary"]["total"] == 0

    absolute = "\n".join([
        "diff --git a/app.py b/app.py",
        "+++ /tmp/app.py",
        "@@ -1 +1 @@",
        "+eval(user_input)",
    ])
    assert run_policy_checks(absolute)["summary"]["total"] == 0
