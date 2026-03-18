import json
from pathlib import Path

from typer.testing import CliRunner

import errpilot.config as config
from errpilot.cli import app


def test_providers_doctor_json(tmp_path: Path, monkeypatch):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    config._save(config.DEFAULTS.copy())

    runner = CliRunner()
    result = runner.invoke(app, ["providers", "doctor", "--json", "--provider", "ollama"])
    assert result.exit_code == 0
    data = json.loads(result.stdout)
    assert isinstance(data, list)
    assert data[0]["provider"] == "ollama"
