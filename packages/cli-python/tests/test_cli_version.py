from __future__ import annotations

import subprocess
import sys

import errpilot
from errpilot.cli import _first_positional, app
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


def test_first_positional_skips_option_values():
    assert _first_positional(["--provider", "openai", "TypeError: x"]) == "TypeError: x"
    assert _first_positional(["--json", "config", "list"]) == "config"
    assert _first_positional(["--dry-run"]) is None


def test_bare_error_argument_routes_to_analyze():
    result = subprocess.run(
        [sys.executable, "-c", "from errpilot.cli import cli_main; cli_main()", "--dry-run", "TypeError: x"],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0
    assert "No such command" not in result.stderr
