from pathlib import Path

from errpilot.incident import (
    build_failing_test_first_prompt,
    load_incident_input,
    record_incident_event,
    get_incident_observability,
    clear_incident_history,
)


def test_load_incident_input_parses_json_and_records_ingest(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_incident_history()
    incident_file = tmp_path / "incident.json"
    incident_file.write_text(
        (
            "{"
            "\"event_id\": \"evt-42\","
            "\"exception\": {\"values\": [{\"type\": \"TypeError\", \"value\": \"boom\","
            "\"stacktrace\": {\"frames\": [{\"filename\": \"app.py\", \"lineno\": 3, \"function\": \"main\"}]}}]}"
            "}"
        )
    )
    payload = load_incident_input(str(incident_file), command="incident", mode="fix", source="test")
    assert payload["sourceType"] == "file"
    assert payload["payloadFormat"] == "json"
    assert payload["incidentId"] == "evt-42"
    assert "TypeError" in payload["errorText"]
    prompt = build_failing_test_first_prompt(payload)
    assert "Incident-to-fix mode enabled." in prompt
    snapshot = get_incident_observability(top=2, recent=2)
    assert snapshot["summary"]["total"] == 1
    assert snapshot["summary"]["ingests"] == 1
    assert snapshot["topSourceTypes"][0]["name"] == "file"


def test_incident_observability_records_fix_and_clears(tmp_path: Path):
    import errpilot.config as config

    config.CONFIG_DIR = tmp_path
    config.CONFIG_FILE = tmp_path / "config.toml"
    clear_incident_history()
    record_incident_event(
        {
            "stage": "fix",
            "command": "incident",
            "mode": "fix",
            "source": "test",
            "sourceType": "stdin",
            "provider": "openai",
            "model": "gpt-4.1-mini",
            "success": True,
            "confidenceScore": 0.81,
            "rawChars": 1200,
            "errorChars": 300,
        }
    )
    record_incident_event(
        {
            "stage": "fix",
            "command": "incident",
            "mode": "fix",
            "source": "test",
            "sourceType": "raw",
            "provider": "openai",
            "model": "gpt-4.1-mini",
            "success": False,
            "error": "provider timeout",
            "rawChars": 900,
            "errorChars": 220,
        }
    )
    snapshot = get_incident_observability(top=3, recent=3, stage="fix")
    assert snapshot["summary"]["total"] == 2
    assert snapshot["summary"]["success"] == 1
    assert snapshot["summary"]["failed"] == 1
    assert len(snapshot["topModels"]) >= 1
    assert len(snapshot["topSources"]) >= 1
    clear_incident_history()
    empty = get_incident_observability()
    assert empty["summary"]["total"] == 0


def test_load_incident_input_rejects_oversized_url(tmp_path: Path, monkeypatch):
    import errpilot.incident as incident

    class _Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, size: int = -1) -> bytes:
            return b"x" * (incident.MAX_INCIDENT_BYTES + 1)

    def _fake_urlopen(req, timeout=None):
        return _Response()

    monkeypatch.setattr(incident, "urlopen", _fake_urlopen)
    import pytest

    with pytest.raises(ValueError, match="exceeds"):
        incident.load_incident_input(
            "https://example.com/incident.json",
            command="incident",
            mode="fix",
            source="cli-python",
            record=False,
        )
