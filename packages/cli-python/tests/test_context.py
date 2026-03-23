from pathlib import Path

from errpilot.context import (
    build_context,
    clear_context_history,
    get_context_observability,
    list_context_events,
)


def test_context_observability_records_directory_build(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_context_history()

    src = tmp_path / "src"
    src.mkdir(parents=True, exist_ok=True)
    (src / "app.py").write_text("print('ok')\n")
    (src / "util.ts").write_text("export const ok = true;\n")

    payload = build_context(
        ["src"],
        tmp_path,
        max_files=5,
        context_lines=40,
        max_bytes=200000,
        command="analyze",
        mode="analyze",
        source="test-python",
    )
    assert "Context roots:" in payload["context_text"]
    assert len(payload["files"]) >= 1

    snapshot = get_context_observability(source="test-python", top=3, recent=5)
    assert snapshot["summary"]["total"] == 1
    assert snapshot["summary"]["success"] == 1
    assert snapshot["summary"]["failed"] == 0
    assert (snapshot["byStrategy"].get("directories") or {}).get("total", 0) >= 1
    assert len(list_context_events(limit=1, source="test-python")) == 1


def test_context_observability_records_failure_and_clear(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_context_history()

    src = tmp_path / "src-fail"
    src.mkdir(parents=True, exist_ok=True)
    (src / "main.js").write_text("throw new Error('x');\n")

    try:
        build_context(
            ["src-fail"],
            None,  # type: ignore[arg-type]
            max_files=4,
            context_lines=20,
            max_bytes=200000,
            command="run",
            mode="analyze",
            source="test-python",
        )
    except Exception:
        pass
    else:
        raise AssertionError("expected build_context to fail for invalid base_dir")

    failed = get_context_observability(source="test-python", success="false")
    assert failed["summary"]["total"] == 1
    assert failed["summary"]["failed"] == 1
    assert failed["summary"]["success"] == 0

    clear_context_history()
    empty = get_context_observability(source="test-python")
    assert empty["summary"]["total"] == 0
