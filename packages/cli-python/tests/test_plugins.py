import os
from pathlib import Path

import errpilot.plugins as plugins_mod


def _write_plugin(dir_path: Path, plugin_id: str = "python"):
    dir_path.mkdir(parents=True, exist_ok=True)
    (dir_path / f"{plugin_id}.json").write_text(
        (
            "{"
            f"\"id\":\"{plugin_id}\","
            "\"label\":\"Python\","
            "\"language\":[\"python\"],"
            "\"rules\":[{\"pattern\":\"TypeError\",\"message\":\"TypeError hint\"}]"
            "}"
        )
    )


def test_custom_plugins_dir_loads_and_runs(tmp_path: Path):
    plugins_dir = tmp_path / "plugins"
    _write_plugin(plugins_dir)
    prev_dir = os.getenv("ERRPILOT_PLUGINS_DIR")
    os.environ["ERRPILOT_PLUGINS_DIR"] = str(plugins_dir)
    plugins_mod._PLUGIN_CACHE = None
    try:
        items = plugins_mod.list_plugins()
        assert len(items) == 1
        assert items[0].id == "python"
        out = plugins_mod.run_plugin("python", "TypeError: unsupported operand", record=False)
        assert out is not None
        assert "TypeError hint" in out
        empty = plugins_mod.run_plugin("python", "all good", record=False)
        assert empty is None
    finally:
        if prev_dir is None:
            os.environ.pop("ERRPILOT_PLUGINS_DIR", None)
        else:
            os.environ["ERRPILOT_PLUGINS_DIR"] = prev_dir
        plugins_mod._PLUGIN_CACHE = None


def test_plugin_observability_records_and_clears(tmp_path: Path):
    plugins_dir = tmp_path / "plugins"
    _write_plugin(plugins_dir)
    history_file = tmp_path / "plugins-history.json"
    prev_dir = os.getenv("ERRPILOT_PLUGINS_DIR")
    prev_history = os.getenv("ERRPILOT_PLUGINS_HISTORY_FILE")
    os.environ["ERRPILOT_PLUGINS_DIR"] = str(plugins_dir)
    os.environ["ERRPILOT_PLUGINS_HISTORY_FILE"] = str(history_file)
    plugins_mod._PLUGIN_CACHE = None
    try:
        plugins_mod.clear_plugin_history()
        matched = plugins_mod.run_plugin(
            "python",
            "TypeError: unsupported operand",
            command="analyze",
            mode="analyze",
            source="test-python",
            record=True,
        )
        assert matched is not None
        unmatched = plugins_mod.run_plugin(
            "cobol",
            "ABEND 0C7",
            command="analyze",
            mode="analyze",
            source="test-python",
            record=True,
        )
        assert unmatched is None
        ts_result = plugins_mod.run_plugin(
            "typescript",
            "TypeError: undefined is not a function",
            command="analyze",
            mode="analyze",
            source="test-python",
            record=True,
        )
        assert ts_result is None
        snapshot = plugins_mod.get_plugin_observability(top=3, recent=3, source="test-python")
        assert snapshot["summary"]["total"] == 3
        assert snapshot["summary"]["matched"] == 1
        assert snapshot["summary"]["unmatched"] == 2
        assert len(snapshot["recent"]) == 3
        resolved = plugins_mod.get_plugin_observability(source="test-python", language="javascript")
        assert resolved["summary"]["total"] == 1
        assert resolved["summary"]["unmatched"] == 1
        plugins_mod.clear_plugin_history()
        empty = plugins_mod.get_plugin_observability(source="test-python")
        assert empty["summary"]["total"] == 0
    finally:
        if prev_dir is None:
            os.environ.pop("ERRPILOT_PLUGINS_DIR", None)
        else:
            os.environ["ERRPILOT_PLUGINS_DIR"] = prev_dir
        if prev_history is None:
            os.environ.pop("ERRPILOT_PLUGINS_HISTORY_FILE", None)
        else:
            os.environ["ERRPILOT_PLUGINS_HISTORY_FILE"] = prev_history
        plugins_mod._PLUGIN_CACHE = None
