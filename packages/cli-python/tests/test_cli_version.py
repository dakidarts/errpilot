from __future__ import annotations

import errpilot
from errpilot.cli import app
from typer.testing import CliRunner


def test_version_long_flag_prints_manifest_version():
    result = CliRunner().invoke(app, ["--version"])
    assert result.exit_code == 0
    assert result.stdout.strip() == errpilot.__version__


def test_version_short_flag_prints_manifest_version():
    result = CliRunner().invoke(app, ["-v"])
    assert result.exit_code == 0
    assert result.stdout.strip() == errpilot.__version__


def test_short_help_flag_works_at_root_and_on_commands():
    runner = CliRunner()
    root = runner.invoke(app, ["-h"])
    assert root.exit_code == 0
    assert "Usage:" in root.stdout

    analyze = runner.invoke(app, ["analyze", "-h"])
    assert analyze.exit_code == 0
    assert "Usage:" in analyze.stdout
