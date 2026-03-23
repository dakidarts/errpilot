import json
from pathlib import Path

import errpilot.plugins as plugins_mod
from errpilot.cli import app, build_rollback_plan
from errpilot.plugins import clear_plugin_history, run_plugin
from errpilot.rollback import (
    clear_rollback_history,
    extract_diff_paths,
    capture_snapshot,
    restore_snapshot,
)
from typer.testing import CliRunner


def _write_plugin(dir_path: Path, plugin_id: str = "python") -> None:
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


def test_rollback_observability_cli_json_and_clear(monkeypatch, tmp_path: Path):
    runner = CliRunner()
    history_file = tmp_path / "rollback-history.json"
    monkeypatch.setenv("ERRPILOT_ROLLBACK_HISTORY_FILE", str(history_file))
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
    touched = extract_diff_paths(diff, command="fix", mode="fix", source="test-cli-python")
    snapshot = capture_snapshot(touched, tmp_path, command="fix", mode="fix", source="test-cli-python")
    existing.write_text("x = 2\n")
    created.write_text("hello\n")
    restore_snapshot(snapshot, unstage=False, command="fix", mode="fix", source="test-cli-python")

    res = runner.invoke(app, ["rollback-stats", "--section", "summary", "--json", "--source", "test-cli-python"])
    assert res.exit_code == 0, res.stdout
    payload = json.loads(res.stdout)
    assert payload["summary"]["total"] >= 3
    assert payload["summary"]["failed"] == 0

    res_clear = runner.invoke(app, ["rollback-stats", "--section", "summary", "--json", "--source", "test-cli-python", "--clear"])
    assert res_clear.exit_code == 0, res_clear.stdout
    payload_clear = json.loads(res_clear.stdout)
    assert payload_clear["summary"]["total"] == 0


def test_plugins_observability_cli_json_and_clear(monkeypatch, tmp_path: Path):
    runner = CliRunner()
    plugins_dir = tmp_path / "plugins"
    history_file = tmp_path / "plugins-history.json"
    _write_plugin(plugins_dir)
    monkeypatch.setenv("ERRPILOT_PLUGINS_DIR", str(plugins_dir))
    monkeypatch.setenv("ERRPILOT_PLUGINS_HISTORY_FILE", str(history_file))
    plugins_mod._PLUGIN_CACHE = None
    clear_plugin_history()
    try:
        run_plugin(
            "python",
            "TypeError: unsupported operand type",
            command="analyze",
            mode="analyze",
            source="test-cli-python",
            record=True,
        )
        res = runner.invoke(app, ["plugins-stats", "--section", "summary", "--json", "--source", "test-cli-python"])
        assert res.exit_code == 0, res.stdout
        payload = json.loads(res.stdout)
        assert payload["summary"]["total"] == 1
        assert payload["summary"]["matched"] == 1

        res_clear = runner.invoke(app, ["plugins-stats", "--section", "summary", "--json", "--source", "test-cli-python", "--clear"])
        assert res_clear.exit_code == 0, res_clear.stdout
        payload_clear = json.loads(res_clear.stdout)
        assert payload_clear["summary"]["total"] == 0
    finally:
        plugins_mod._PLUGIN_CACHE = None


def test_build_rollback_plan_is_json_serializable():
    payload = build_rollback_plan(
        "\n".join([
            "diff --git a/a.py b/a.py",
            "--- a/a.py",
            "+++ b/a.py",
            "@@ -1 +1 @@",
            "-x = 1",
            "+x = 2",
        ])
    )
    assert payload["files"] == ["a.py"]
    json.dumps(payload)


def test_observability_commands_expose_json_summary_shape():
    runner = CliRunner()
    commands = [
        "cache-stats",
        "context-stats",
        "redact-stats",
        "batch-stats",
        "incident-stats",
        "summary",
        "telemetry",
        "confidence",
        "triage",
        "plugins-stats",
        "rollback-stats",
    ]
    for command in commands:
        res = runner.invoke(app, [command, "--section", "summary", "--json"])
        assert res.exit_code == 0, f"{command}: {res.stdout}"
        payload = json.loads(res.stdout)
        assert isinstance(payload, dict), f"{command}: invalid JSON payload"
        assert "summary" in payload, f"{command}: missing summary"
