import time
from pathlib import Path

from errpilot.telemetry import (
    clear_telemetry_history,
    get_telemetry_observability,
    list_telemetry_events,
    send_telemetry,
)


def test_telemetry_observability_tracks_skipped_and_dropped(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "telemetry-history.json"
    monkeypatch.setenv("ERRPILOT_TELEMETRY_HISTORY_FILE", str(history_file))
    clear_telemetry_history()

    send_telemetry("analyze", {"provider": "openai", "mode": "analyze"}, {"enabled": False})
    send_telemetry("analyze", {"provider": "openai", "mode": "analyze"}, {"enabled": True, "endpoint": ""})
    send_telemetry(
        "analyze",
        {"blob": "x" * 3000, "provider": "openai", "mode": "analyze"},
        {
            "enabled": True,
            "endpoint": "https://telemetry.invalid/collect",
            "sample_rate": 1,
            "max_payload_bytes": 256,
            "timeout_ms": 500,
        },
    )

    payload = get_telemetry_observability(top=3, recent=5)
    assert payload["summary"]["total"] == 3
    assert payload["summary"]["skipped"] == 2
    assert payload["summary"]["dropped"] == 1
    assert payload["summary"]["sent"] == 0

    clear_telemetry_history()


def test_telemetry_records_success_event_metadata(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "telemetry-history.json"
    monkeypatch.setenv("ERRPILOT_TELEMETRY_HISTORY_FILE", str(history_file))
    clear_telemetry_history()

    class _Response:
        ok = True
        status_code = 204

    def _post(_url, json=None, timeout=None):  # noqa: ANN001
        assert isinstance(json, dict)
        assert timeout > 0
        return _Response()

    monkeypatch.setattr("errpilot.telemetry.requests.post", _post)

    ok = send_telemetry(
        "fix",
        {"provider": "openai", "model": "gpt-4.1-mini", "mode": "fix", "command": "fix"},
        {"enabled": True, "endpoint": "https://example.com/telemetry", "sample_rate": 1},
    )
    assert ok is True

    # The HTTP POST runs off the hot path in a daemon thread; wait for it.
    payload = {}
    for _ in range(50):
        payload = get_telemetry_observability(top=2, recent=2)
        if payload["summary"]["total"] == 1:
            break
        time.sleep(0.05)
    assert payload["summary"]["total"] == 1
    assert payload["summary"]["sent"] == 1
    assert payload["summary"]["failed"] == 0
    assert payload["topEvents"][0]["name"] == "fix"

    recent = list_telemetry_events(limit=1)
    assert len(recent) == 1
    assert recent[0]["status"] == "sent"
    assert recent[0]["event"] == "fix"
    assert recent[0]["environment"] == "prod"

    clear_telemetry_history()
