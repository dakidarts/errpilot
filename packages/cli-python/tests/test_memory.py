from __future__ import annotations

from pathlib import Path

from errpilot.memory import (
    detect_memory_sources,
    infer_memory_environment,
    record_team_memory_entry,
    search_similar_fixes,
    team_memory_stats,
    build_memory_context,
)


def test_memory_record_search_and_stats(tmp_path: Path) -> None:
    record_team_memory_entry(
        {
            "signature": "TypeError undefined",
            "outcome": "accepted",
            "summary": "added null guard",
            "diffPreview": "if value is None: return",
        },
        root_dir=str(tmp_path),
    )

    hits = search_similar_fixes("undefined null guard", root_dir=str(tmp_path), top_k=3)
    assert len(hits) >= 1

    stats = team_memory_stats(root_dir=str(tmp_path))
    assert int(stats.get("total") or 0) >= 1


def test_detect_memory_sources_includes_builtin() -> None:
    sources = detect_memory_sources()
    builtin = next((item for item in sources if item.get("id") == "errpilot-builtin-memory"), None)
    assert builtin is not None
    assert builtin.get("exists") is True
    assert int(builtin.get("entryCount") or 0) > 0


def test_infer_memory_environment_and_context_production() -> None:
    env = infer_memory_environment(requested_environment="auto", query="SEV1 production incident with rollback and 5xx")
    assert env.get("resolved") == "prod"

    ctx = build_memory_context(
        "SEV1 production incident with rollback and 5xx",
        enabled=True,
        mode="fix",
        environment="auto",
    )
    assert ctx.get("environment") == "prod"
    assert isinstance(ctx.get("matches"), list)
