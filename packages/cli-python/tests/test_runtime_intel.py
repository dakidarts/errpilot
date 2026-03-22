from __future__ import annotations

from datetime import datetime, timezone

from errpilot.runtime_intel import (
    build_memory_recommendations,
    build_runtime_blast_radius,
    compute_runtime_intel_snapshot,
    compute_incident_impact_score,
    compute_runtime_slo_signal,
    summarize_runtime_spikes,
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


def test_summarize_runtime_spikes_detects_high_volume_window():
    spikes = summarize_runtime_spikes([
        {"ts": "2026-03-20T10:00:00Z"},
        {"ts": "2026-03-20T10:05:00Z"},
        {"ts": "2026-03-20T10:10:00Z"},
        {"ts": "2026-03-20T10:12:00Z"},
        {"ts": "2026-03-20T10:14:00Z"},
        {"ts": "2026-03-20T10:16:00Z"},
        {"ts": "2026-03-20T10:18:00Z"},
        {"ts": "2026-03-20T10:20:00Z"},
        {"ts": "2026-03-20T10:22:00Z"},
        {"ts": "2026-03-20T11:00:00Z"},
    ])
    assert len(spikes) >= 1
    assert spikes[0]["hour"] == "2026-03-20T10:00:00Z"


def test_build_runtime_blast_radius_and_snapshot():
    events = [
        {"id": "e1", "ts": "2026-03-20T10:00:00Z", "severity": "critical", "source": "api", "location": {"file": "a.py"}, "message": "boom"},
        {"id": "e2", "ts": "2026-03-20T10:05:00Z", "severity": "error", "source": "worker", "location": {"file": "b.py"}, "message": "boom2"},
    ]
    blast = build_runtime_blast_radius(events)
    assert blast["sources"] == 2
    assert blast["files"] == 2
    assert blast["highestSeverity"] == "critical"

    snapshot = compute_runtime_intel_snapshot(
        events=events,
        related_events=events,
        query="TypeError",
        hits=[{"score": 0.71, "outcome": "accepted", "signature": "fix-a"}],
        stats={"total": 10, "accepted": 7, "rejected": 3, "acceptanceRate": 0.7},
        slo_target=99.9,
        slo_window_hours=24,
        incident=events[0],
    )
    assert snapshot["totalEvents"] == 2
    assert snapshot["scopeSize"] == 2
    assert snapshot["impact"]["level"] in {"low", "medium", "high"}
    assert isinstance(snapshot["recommendations"], list)
