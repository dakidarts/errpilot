from __future__ import annotations

from datetime import datetime, timezone

from errpilot.runtime_intel import (
    build_memory_recommendations,
    compute_incident_impact_score,
    compute_runtime_slo_signal,
)


def test_compute_runtime_slo_signal_reports_critical_burn_rate():
    events = [
        {"ts": "2026-03-20T10:00:00Z", "severity": "critical"},
        {"ts": "2026-03-20T10:05:00Z", "severity": "error"},
        {"ts": "2026-03-20T10:10:00Z", "severity": "error"},
    ]
    slo = compute_runtime_slo_signal(
        events,
        target=99.9,
        window_hours=24,
        now=datetime(2026, 3, 20, 11, 0, tzinfo=timezone.utc),
    )
    assert slo["sampleSize"] == 3
    assert slo["status"] == "critical"
    assert float(slo["burnRate"]) > 1.0


def test_compute_incident_impact_score_scales_with_intensity():
    low = compute_incident_impact_score(
        occurrences=2,
        highest_severity="warning",
        spikes=[],
        blast_radius={"sources": 1, "files": 1},
    )
    high = compute_incident_impact_score(
        occurrences=7,
        highest_severity="critical",
        spikes=[{"hour": "2026-03-20T10:00:00Z", "count": 6}],
        blast_radius={"sources": 4, "files": 5},
    )
    assert low["level"] == "low"
    assert high["level"] == "high"
    assert float(high["score"]) > float(low["score"])


def test_build_memory_recommendations_flags_sparse_corpus():
    recs = build_memory_recommendations(
        query="TypeError undefined function",
        hits=[],
        stats={"total": 1, "accepted": 0, "rejected": 1},
    )
    assert any("sparse" in item.lower() for item in recs)
    assert any("record" in item.lower() for item in recs)
