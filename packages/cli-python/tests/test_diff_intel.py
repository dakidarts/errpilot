from errpilot.diff_intel import build_diff_intelligence, format_diff_intelligence_report


def test_diff_intelligence_builds_summary_and_hotspots():
    diff = "\n".join([
        "diff --git a/auth.py b/auth.py",
        "+++ b/auth.py",
        "@@ -1,0 +1,3 @@",
        "+token = os.getenv('TOKEN')",
        "+if not token:",
        "+    raise RuntimeError('missing token')",
    ])
    intel = build_diff_intelligence(diff)
    assert intel["summary"]["totalHunks"] == 1
    assert intel["summary"]["filesChanged"] == 1
    assert intel["summary"]["totalAdded"] == 3
    assert intel["hunks"][0]["filePath"] == "auth.py"
    assert intel["hunks"][0]["file"] == "auth.py"
    assert intel["hunks"][0]["line"] == intel["hunks"][0]["startLine"]
    assert intel["hunks"][0]["risk"] in {"high", "medium", "low"}
    assert len(intel["hotspots"]) >= 1
    assert intel["hotspots"][0]["file"] == intel["hotspots"][0]["filePath"]


def test_diff_intelligence_report_renders_text():
    diff = "\n".join([
        "diff --git a/schema.sql b/schema.sql",
        "+++ b/schema.sql",
        "@@ -1,0 +1,2 @@",
        "+DROP TABLE users;",
        "+DELETE FROM sessions;",
    ])
    intel = build_diff_intelligence(diff)
    text = format_diff_intelligence_report(intel, top=5, risk="all")
    assert "Diff Intelligence Snapshot" in text
    assert "Hotspots:" in text
