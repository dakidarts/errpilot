from pathlib import Path

from errpilot.summary import (
    summarize_analyses,
    get_summary_observability,
    clear_summary_history,
    list_summary_events,
)


def test_summarize_analyses_returns_top_buckets_and_confidence(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_summary_history()
    summary = summarize_analyses(
        [
            {
                "meta": {"language": "python", "provider": "openai", "model": "gpt-4.1-mini", "analysisConfidence": {"score": 0.8}},
                "sections": {"error_detected": "TypeError: x\nextra"},
                "location": {"file": "app.py"},
            },
            {
                "meta": {"language": "python", "provider": "openai", "model": "gpt-4.1-mini", "analysisConfidence": {"score": 0.6}},
                "sections": {"error_detected": "TypeError: x"},
                "location": {"file": "app.py"},
            },
            {
                "meta": {"language": "javascript", "provider": "ollama", "model": "mistral", "analysisConfidence": {"score": 0.5}},
                "sections": {"error_detected": "ReferenceError: y"},
                "location": {"file": "index.js"},
            },
        ],
        command="batch",
        mode="analyze",
        provider="mixed",
        model="mixed",
    )
    assert summary["total"] == 3
    assert summary["topLanguages"][0]["key"] == "python"
    assert summary["topErrorTypes"][0]["key"] == "TypeError: x"
    assert summary["topFiles"][0]["key"] == "app.py"
    assert summary["avgConfidenceScore"] == 0.63


def test_summary_observability_tracks_runs_and_clear(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_summary_history()
    summarize_analyses(
        [
            {
                "meta": {"language": "go", "provider": "openai", "model": "gpt-4.1-mini", "analysisConfidence": {"score": 0.7}},
                "sections": {"error_detected": "panic: outage"},
                "location": {"file": "main.go"},
            },
        ],
        command="batch",
        mode="analyze",
        provider="openai",
        model="gpt-4.1-mini",
        ci=True,
    )
    snapshot = get_summary_observability(top=2, recent=2)
    assert snapshot["summary"]["totalRuns"] == 1
    assert snapshot["summary"]["totalItems"] == 1
    assert snapshot["topCommands"][0]["name"] == "batch"
    assert len(list_summary_events(limit=1)) == 1
    clear_summary_history()
    empty = get_summary_observability()
    assert empty["summary"]["totalRuns"] == 0
