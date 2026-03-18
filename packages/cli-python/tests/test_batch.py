from errpilot.batch import extract_error_blocks


def test_extract_error_blocks_basic():
    text = "\n".join([
        "info: startup",
        "Traceback (most recent call last):",
        "  File \"app.py\", line 2",
        "TypeError: boom",
        "info: after",
        "ReferenceError: missing",
        "  at main (index.js:4:2)",
    ])
    blocks = extract_error_blocks(text, max_blocks=5, max_lines_per_block=10)
    assert len(blocks) == 3
    assert "Traceback" in blocks[0]
    assert "TypeError" in blocks[1]
    assert "ReferenceError" in blocks[2]
