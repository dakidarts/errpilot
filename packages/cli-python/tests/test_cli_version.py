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
