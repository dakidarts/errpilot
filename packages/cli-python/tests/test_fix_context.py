from pathlib import Path

from errpilot.fix import build_fix_context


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

    result = build_fix_context(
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
    assert "TypeError" in result["error_block"]
    assert "FILE:" in result["context_text"]
    assert "a = 1" in result["context_text"]
