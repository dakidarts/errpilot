from concurrent.futures import ThreadPoolExecutor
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


def test_concurrent_metric_writes_do_not_race(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_metrics()
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda index: record_provider_metric("ollama", "mistral", True, index), range(40)))
    out = get_observability_metrics()
    assert out["providers"]["ollama"]["total"] == 40


def test_observability_metrics_summary_and_percentiles(tmp_path: Path):
    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_metrics()
    record_provider_metric("openai", "gpt-4.1", True, 90)
    record_provider_metric("openai", "gpt-4.1", True, 210)
    record_command_metric("fix", "openai", "gpt-4.1", False, 100)
    record_command_metric("fix", "openai", "gpt-4.1", True, 400)
    out = get_observability_metrics()
    assert out["summary"]["totalProviderCalls"] == 2
    assert out["summary"]["totalCommandRuns"] == 2
    assert out["summary"]["overallProviderSuccessRate"] == 100
    assert out["summary"]["overallCacheHitRate"] == 50
    assert out["providers"]["openai"]["latencyP95Ms"] >= 90
    assert out["commands"]["fix"]["durationP95Ms"] >= 100
