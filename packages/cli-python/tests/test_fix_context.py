from pathlib import Path

from errpilot.fix import build_fix_context, extract_file_refs


def test_build_fix_context_selects_block(tmp_path: Path):
    sample = tmp_path / "app.py"
    sample.write_text("\n".join(["a = 1", "b = 2", "c = a + b"]))

    log = "\n".join([
        "Traceback (most recent call last):",
        f"  File \"{sample}\", line 2, in <module>",
        "TypeError: boom",
        "",
        "ReferenceError: missing",
    ])

    first = build_fix_context(
        log,
        tmp_path,
        max_files=2,
        context_lines=2,
        max_bytes=20000,
        max_blocks=5,
        max_lines_per_block=50,
        block_index=0,
        include=[str(sample)],
    )
    assert "TypeError" in first["error_block"]
    assert "FILE:" in first["context_text"]
    assert "a = 1" in first["context_text"]

    second = build_fix_context(
        log,
        tmp_path,
        max_files=2,
        context_lines=2,
        max_bytes=20000,
        max_blocks=5,
        max_lines_per_block=50,
        block_index=1,
        include=[str(sample)],
    )
    assert "ReferenceError" in second["error_block"]
    assert "FILE:" in second["context_text"]


def test_extract_file_refs_normalizes_parenthesized_duplicates():
    refs = extract_file_refs("at fn (src/app.js:12:4)\nmain.go:9")
    assert [ref["file"] for ref in refs] == ["src/app.js", "main.go"]
    assert refs[0]["col"] == 4


def test_build_fix_context_rejects_absolute_and_symlink_escapes(tmp_path: Path):
    outside = tmp_path / "outside"
    outside.mkdir()
    secret = outside / "secret.py"
    secret.write_text("secret = 1\n")
    project = tmp_path / "project"
    project.mkdir()
    (project / "linked").symlink_to(outside, target_is_directory=True)

    absolute = build_fix_context(
        f'Traceback (most recent call last):\n  File "{secret}", line 1, in <module>\nValueError: x',
        project,
        max_files=4,
        context_lines=20,
        max_bytes=20000,
    )
    assert absolute["file_contexts"][0]["missing"] is True
    assert "escapes project root" in absolute["file_contexts"][0]["error"]
    assert "secret = 1" not in absolute["context_text"]

    linked = build_fix_context(
        'Traceback (most recent call last):\n  File "linked/secret.py", line 1, in <module>\nValueError: x',
        project,
        max_files=4,
        context_lines=20,
        max_bytes=20000,
    )
    assert linked["file_contexts"][0]["missing"] is True
    assert "secret = 1" not in linked["context_text"]
