from __future__ import annotations

from pathlib import Path

import pytest
from typer.testing import CliRunner

import errpilot.cache as cache
import errpilot.config as config
from errpilot.cli import app


@pytest.fixture(autouse=True)
def _isolate(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config.CONFIG_DIR = tmp_path / "config"
    config.CONFIG_FILE = config.CONFIG_DIR / "config.toml"
    cache.CACHE_DIR = tmp_path / "cache"
    monkeypatch.chdir(tmp_path)
    config._save(config.DEFAULTS.copy())


@pytest.mark.parametrize(
    "args",
    [
        ["config", "list"],
        ["providers", "list"],
        ["providers", "list", "--json"],
        ["prompts", "list"],
        ["themes", "list"],
        ["plugins", "list"],
        ["skills", "list"],
        ["rag", "stats"],
        ["mcp", "list"],
        ["cache-stats"],
        ["metrics", "--json"],
        ["summary", "--json"],
        ["telemetry", "--json"],
        ["confidence", "--json"],
        ["triage", "--json"],
        ["context", "--json"],
        ["redact", "--json"],
        ["batch-stats"],
        ["incident-stats"],
        ["rollback-stats"],
        ["intel", "slo", "--json"],
    ],
)
def test_read_only_commands_exit_cleanly(args):
    result = CliRunner().invoke(app, args)
    assert result.exit_code == 0, f"{args} -> {result.exit_code}: {result.stdout} {result.exception}"
    assert result.exception is None
