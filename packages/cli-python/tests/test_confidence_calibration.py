from pathlib import Path

from errpilot.confidence_calibration import (
    calibrate_confidence,
    clear_confidence_history,
    get_confidence_observability,
    record_fix_outcome,
)


def test_confidence_observability_summary(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "confidence-history.json"
    monkeypatch.setenv("ERRPILOT_CONFIDENCE_HISTORY_FILE", str(history_file))
    clear_confidence_history()

    record_fix_outcome({
        "language": "python",
        "provider": "openai",
        "model": "gpt-4.1-mini",
        "command": "fix",
        "success": True,
    })
    record_fix_outcome({
        "language": "python",
        "provider": "openai",
        "model": "gpt-4.1-mini",
        "command": "fix",
        "success": False,
    })
    record_fix_outcome({
        "language": "javascript",
        "provider": "ollama",
        "model": "qwen2.5-coder",
        "command": "attach",
        "success": True,
    })

    out = get_confidence_observability(top=3, recent=10)
    assert out["summary"]["total"] == 3
    assert out["summary"]["providers"] == 2
    assert out["byProvider"]["openai"]["total"] == 2
    assert out["byCommand"]["fix"]["total"] == 2


def test_calibration_adjusts_score_from_history(tmp_path: Path, monkeypatch):
    history_file = tmp_path / "confidence-history.json"
    monkeypatch.setenv("ERRPILOT_CONFIDENCE_HISTORY_FILE", str(history_file))
    clear_confidence_history()

    for _ in range(5):
        record_fix_outcome({
            "language": "python",
            "provider": "openai",
            "model": "gpt-4.1-mini",
            "command": "fix",
            "success": True,
        })

    calibrated = calibrate_confidence(
        {"score": 0.5, "level": "medium"},
        language="python",
        provider="openai",
        model="gpt-4.1-mini",
        command="fix",
        window_days=30,
    )
    assert calibrated["score"] > 0.5
    assert "calibration" in calibrated
    assert "success" in str(calibrated["calibration"].get("reason", "")).lower()
