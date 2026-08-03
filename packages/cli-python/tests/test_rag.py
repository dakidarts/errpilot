from __future__ import annotations

from pathlib import Path

from errpilot.rag import build_rag_index, query_rag_index, get_rag_stats, detect_rag_sources, build_rag_context


def test_rag_build_query_and_stats(tmp_path: Path) -> None:
    docs = tmp_path / "docs"
    docs.mkdir(parents=True, exist_ok=True)
    (docs / "runbook.md").write_text("TypeError can happen when a value is undefined. Fix by null checks.")

    built = build_rag_index(workspace_root=str(tmp_path), include_paths=["docs"], max_files=100)
    assert int((built.get("index") or {}).get("filesIndexed") or 0) >= 1

    result = query_rag_index("TypeError undefined null checks", workspace_root=str(tmp_path), top_k=3)
    assert result.get("reason") == "ok"
    assert len(result.get("hits") or []) >= 1

    stats = get_rag_stats(workspace_root=str(tmp_path))
    assert stats.get("indexed") is True


def test_detect_rag_sources_includes_builtin() -> None:
    sources = detect_rag_sources()
    builtin = next((item for item in sources if item.get("id") == "errpilot-builtin-rag"), None)
    assert builtin is not None
    assert builtin.get("exists") is True
    assert int(builtin.get("chunksIndexed") or 0) > 0


def test_build_rag_context_infers_production() -> None:
    ctx = build_rag_context(
        "SEV1 production incident with rollback and 5xx",
        enabled=True,
        mode="fix",
        environment="auto",
    )
    assert ctx.get("environment") == "prod"
    assert isinstance(ctx.get("citations"), list)
    assert "environment=prod" in str(ctx.get("text") or "")


def test_rag_walk_terminates_on_symlink_cycle(tmp_path: Path) -> None:
    import errpilot.rag as rag

    docs = tmp_path / "docs"
    docs.mkdir()
    (docs / "a.md").write_text("alpha beta gamma")
    # Symlink cycle: docs/loop -> docs (resolves to itself)
    try:
        (docs / "loop").symlink_to(docs, target_is_directory=True)
    except OSError:
        return  # filesystem without symlink support
    files = rag._walk_files(tmp_path, ["docs"], max_files=100)
    assert any("a.md" in str(f) for f in files)
    assert len(files) < 50
