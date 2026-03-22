from __future__ import annotations

from errpilot.skills import detect_skill_sources, infer_skills_environment, build_skills_context


def test_detect_skill_sources_includes_builtin() -> None:
    sources = detect_skill_sources()
    builtin = next((item for item in sources if item.get("id") == "errpilot-builtin"), None)
    assert builtin is not None
    assert builtin.get("exists") is True
    assert int(builtin.get("skillCount") or 0) > 0


def test_infer_skills_environment_explicit() -> None:
    env = infer_skills_environment(requested_environment="prod", error_text="SyntaxError")
    assert env.get("resolved") == "prod"
    assert env.get("reason") == "explicit"


def test_build_skills_context_selects_prod_for_incident_text() -> None:
    ctx = build_skills_context(
        enabled=True,
        mode="fix",
        environment="auto",
        error_text="SEV1 incident with customer impact and rollback required due to 5xx.",
    )
    assert ctx.get("enabled") is True
    assert ctx.get("environment") == "prod"
    assert isinstance(ctx.get("selected_skills"), list)
    assert len(ctx.get("selected_skills") or []) > 0
    assert "environment=prod" in str(ctx.get("text") or "")
