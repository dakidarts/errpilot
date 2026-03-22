from pathlib import Path

from errpilot.batch import (
    extract_error_blocks,
    extract_batch_from_inputs,
    get_batch_observability,
    list_batch_events,
    clear_batch_history,
)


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
    assert len(blocks) == 2
    assert "Traceback" in blocks[0]
    assert "TypeError" in blocks[0]
    assert "ReferenceError" in blocks[1]


def test_extract_batch_from_inputs_records_observability(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_batch_history()
    payload = extract_batch_from_inputs(
        [
            {"source": "a.log", "text": "TypeError: boom\n  at x()"},
            {"source": "b.log", "text": "panic: bad state"},
        ],
        max_blocks=10,
        max_lines_per_block=40,
        command="batch",
        mode="analyze",
        source="cli-python",
    )
    assert len(payload["blocks"]) >= 2
    assert payload["summary"]["totalInputs"] == 2
    events = list_batch_events(limit=5, command="batch")
    assert len(events) >= 1
    assert events[0]["command"] == "batch"
    clear_batch_history()


def test_batch_observability_snapshot_and_clear(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_batch_history()
    extract_batch_from_inputs(
        [{"source": "ci.log", "text": "ReferenceError: missing"}],
        command="check",
        mode="analyze",
        source="cli-python",
    )
    snapshot = get_batch_observability(top=2, recent=2)
    assert snapshot["summary"]["totalRuns"] == 1
    assert snapshot["summary"]["totalBlocks"] >= 1
    assert snapshot["topCommands"][0]["name"] == "check"
    clear_batch_history()
    empty = get_batch_observability()
    assert empty["summary"]["totalRuns"] == 0
