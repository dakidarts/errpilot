from pathlib import Path

from errpilot.rollback import extract_diff_paths, capture_snapshot, restore_snapshot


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
