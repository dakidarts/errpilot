from errpilot.ci import build_annotation, detect_ci_runtime, resolve_ci_adapter


def test_build_annotation_encodes_and_uses_comma_separated_props():
    line = build_annotation(
        level="error",
        message="Bad % line\nNext",
        file="src/app.js",
        line=10,
        col=2,
    )
    assert line == "::error file=src/app.js,line=10,col=2::Bad %25 line%0ANext"


def test_detect_ci_runtime_detects_gitlab():
    runtime = detect_ci_runtime(env={"GITLAB_CI": "true"})
    assert runtime["resolved"] == "gitlab"
    assert runtime["isCi"] is True


def test_detect_ci_runtime_supports_explicit_provider():
    runtime = detect_ci_runtime(requested_provider="azure")
    assert runtime["resolved"] == "azure"
    assert runtime["reason"] == "explicit"


def test_resolve_ci_adapter_falls_back_to_github_for_manual_ci():
    resolved = resolve_ci_adapter(enabled=True, env={})
    assert resolved["enabled"] is True
    assert resolved["provider"] == "github"


def test_build_annotation_emits_azure_format():
    line = build_annotation(
        level="error",
        message="Bad ; line",
        file="src/app.js",
        line=10,
        col=2,
        provider="azure",
    )
    assert line == "##vso[task.logissue type=error;sourcepath=src/app.js;linenumber=10;columnnumber=2;]Bad %3B line"


def test_build_annotation_emits_teamcity_format():
    line = build_annotation(
        level="warning",
        message="Oops",
        file="src/app.js",
        line=4,
        col=2,
        provider="teamcity",
    )
    assert line == "##teamcity[message text='Oops (src/app.js:4:2)' status='WARNING']"
