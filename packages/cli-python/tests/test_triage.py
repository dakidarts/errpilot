from pathlib import Path

from errpilot.triage import (
    run_multi_agent_triage,
    get_triage_observability,
    clear_triage_history,
)


def test_multi_agent_triage_returns_lanes_and_consensus(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "triage-history.json"
    monkeypatch.setenv("ERRPILOT_TRIAGE_HISTORY_FILE", str(history_file))
    clear_triage_history()

    def _query_provider(_cfg, prompt, **_kwargs):
        if "Lane outputs:" in str(prompt.get("user") or ""):
            return {"text": "CONSENSUS BLOCK", "stats": {}}
        return {"text": f"LANE {str(prompt.get('user') or '').splitlines()[0]}", "stats": {}}

    result = run_multi_agent_triage(
        error_text="TypeError: x is undefined",
        detection={"language": "javascript"},
        context="ctx",
        mode="analyze",
        query_provider=_query_provider,
        provider_cfg={"provider": "mock", "model": "unit-test"},
    )

    assert result["stats"]["laneCount"] == 3
    assert result["stats"]["failedLanes"] == 0
    assert result["stats"]["profile"] == "standard"
    assert isinstance(result["lanes"].get("root_cause"), str)
    assert result["consensus"] == "CONSENSUS BLOCK"


def test_triage_observability_summary_and_clear(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "triage-history.json"
    monkeypatch.setenv("ERRPILOT_TRIAGE_HISTORY_FILE", str(history_file))
    clear_triage_history()

    def _query_provider(_cfg, _prompt, **_kwargs):
        return {"text": "ok", "stats": {}}

    run_multi_agent_triage(
        error_text="panic: service outage",
        detection={"language": "go"},
        context="",
        mode="fix",
        query_provider=_query_provider,
        provider_cfg={"provider": "openai", "model": "gpt-4.1-mini"},
        triage_environment="prod",
        triage_profile="deep",
    )

    payload = get_triage_observability(top=3, recent=5)
    assert payload["summary"]["total"] == 1
    assert payload["summary"]["providers"] == 1
    assert payload["topProfiles"][0]["name"] == "deep"

    clear_triage_history()
    cleared = get_triage_observability()
    assert cleared["summary"]["total"] == 0
