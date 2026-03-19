from pathlib import Path

import errpilot.config as config
from errpilot.metrics import clear_metrics, record_command_metric, record_provider_metric, get_observability_metrics


def test_observability_metrics_command_cache_rate(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_metrics()
    record_command_metric("analyze", "openai", "gpt-x", True, 100)
    record_command_metric("analyze", "openai", "gpt-x", False, 300)
    out = get_observability_metrics()
    assert out["commands"]["analyze"]["total"] == 2
    assert out["commands"]["analyze"]["cacheHitRate"] == 50


def test_observability_metrics_provider_success_rate(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_metrics()
    record_provider_metric("ollama", "mistral", True, 120)
    record_provider_metric("ollama", "mistral", False, 240)
    out = get_observability_metrics()
    assert out["providers"]["ollama"]["successRate"] == 50
