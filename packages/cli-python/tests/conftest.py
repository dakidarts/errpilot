from __future__ import annotations

import sys
from pathlib import Path

import pytest


# Ensure tests import the local package source from this repo, not any preinstalled
# errpilot package that may exist on CI runners.
CLI_PYTHON_ROOT = Path(__file__).resolve().parents[1]
if str(CLI_PYTHON_ROOT) not in sys.path:
    sys.path.insert(0, str(CLI_PYTHON_ROOT))


@pytest.fixture(autouse=True)
def _clear_provider_fallback_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ERRPILOT_PROVIDER_FALLBACKS", raising=False)
    monkeypatch.delenv("ERRPILOT_PROVIDER_AUTO_FALLBACK", raising=False)

