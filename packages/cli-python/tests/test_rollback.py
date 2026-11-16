import os
from pathlib import Path

import pytest

from errpilot.rollback import (
    extract_diff_paths,
    capture_snapshot,
    restore_snapshot,
    get_rollback_observability,
    clear_rollback_history,
)


def test_extract_diff_paths_from_unified_diff():
    diff = "\n".join([
        "diff --git a/src/a.py b/src/a.py",
        "--- a/src/a.py",
        "+++ b/src/a.py",
        "@@ -1 +1 @@",
        "-x = 1",
        "+x = 2",
        "diff --git a/new.txt b/new.txt",
        "--- /dev/null",
        "+++ b/new.txt",
        "@@ -0,0 +1 @@",
        "+hello",
    ])
    assert [str(p) for p in extract_diff_paths(diff)] == ["src/a.py", "new.txt"]


def test_capture_and_restore_snapshot(tmp_path: Path):
    src_dir = tmp_path / "src"
    src_dir.mkdir(parents=True, exist_ok=True)
    existing = src_dir / "a.py"
    created = tmp_path / "new.txt"
    existing.write_text("x = 1\n")

    diff = "\n".join([
        "diff --git a/src/a.py b/src/a.py",
        "--- a/src/a.py",
        "+++ b/src/a.py",
        "@@ -1 +1 @@",
        "-x = 1",
        "+x = 2",
        "diff --git a/new.txt b/new.txt",
        "--- /dev/null",
        "+++ b/new.txt",
        "@@ -0,0 +1 @@",
        "+hello",
    ])

    paths = extract_diff_paths(diff)
    snapshot = capture_snapshot(paths, tmp_path)

    existing.write_text("x = 2\n")
    created.write_text("hello\n")

    restore_snapshot(snapshot, unstage=False)

    assert existing.read_text() == "x = 1\n"
    assert not created.exists()


def test_rollback_observability_records_and_clears(tmp_path: Path):
    history_file = tmp_path / "rollback-history.json"
    prev_history = os.getenv("ERRPILOT_ROLLBACK_HISTORY_FILE")
    os.environ["ERRPILOT_ROLLBACK_HISTORY_FILE"] = str(history_file)
    try:
        clear_rollback_history()
        src_dir = tmp_path / "src"
        src_dir.mkdir(parents=True, exist_ok=True)
        existing = src_dir / "a.py"
        created = tmp_path / "new.txt"
        existing.write_text("x = 1\n")
        diff = "\n".join([
            "diff --git a/src/a.py b/src/a.py",
            "--- a/src/a.py",
            "+++ b/src/a.py",
            "@@ -1 +1 @@",
            "-x = 1",
            "+x = 2",
            "diff --git a/new.txt b/new.txt",
            "--- /dev/null",
            "+++ b/new.txt",
            "@@ -0,0 +1 @@",
            "+hello",
        ])
        paths = extract_diff_paths(diff, command="fix", mode="fix", source="test-python")
        snapshot = capture_snapshot(paths, tmp_path, command="fix", mode="fix", source="test-python")
        existing.write_text("x = 2\n")
        created.write_text("hello\n")
        restore_snapshot(snapshot, unstage=False, command="fix", mode="fix", source="test-python")
        payload = get_rollback_observability(source="test-python", top=5, recent=5)
        assert payload["summary"]["total"] == 3
        assert payload["summary"]["success"] == 3
        assert payload["summary"]["failed"] == 0
        assert payload["byOp"]["extract"]["total"] >= 1
        assert payload["byOp"]["capture"]["total"] >= 1
        assert payload["byOp"]["restore"]["total"] >= 1
        clear_rollback_history()
        empty = get_rollback_observability(source="test-python")
        assert empty["summary"]["total"] == 0
    finally:
        if prev_history is None:
            os.environ.pop("ERRPILOT_ROLLBACK_HISTORY_FILE", None)
        else:
            os.environ["ERRPILOT_ROLLBACK_HISTORY_FILE"] = prev_history


def test_capture_snapshot_rejects_paths_outside_workspace(tmp_path: Path):
    workspace = tmp_path / "workspace"
    outside = tmp_path / "outside"
    workspace.mkdir()
    outside.mkdir()
    secret = outside / "secret.txt"
    secret.write_text("sentinel\n")

    with pytest.raises(ValueError, match="outside workspace"):
        capture_snapshot([Path("../outside/secret.txt")], workspace)
    with pytest.raises(ValueError, match="outside workspace"):
        capture_snapshot([secret], workspace)


def test_capture_snapshot_rejects_symlink_escape(tmp_path: Path):
    workspace = tmp_path / "workspace"
    outside = tmp_path / "outside"
    workspace.mkdir()
    outside.mkdir()
    secret = outside / "secret.txt"
    secret.write_text("sentinel\n")
    (workspace / "linked.txt").symlink_to(secret)

    with pytest.raises(ValueError, match="symlink"):
        capture_snapshot([Path("linked.txt")], workspace)
