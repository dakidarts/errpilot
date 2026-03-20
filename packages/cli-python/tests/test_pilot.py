from __future__ import annotations

from pathlib import Path
import tempfile

from errpilot.pilot import (
    build_runtime_fingerprint,
    build_semantic_cluster_key,
    classify_runtime_severity,
    infer_runtime_insight,
    ingest_runtime_events,
    ingest_runtime_text,
    get_runtime_events,
    get_last_runtime_event,
    get_runtime_cluster_stats,
    clear_runtime_workspace,
)


def test_runtime_fingerprint_stable_for_similar_traces():
    a = "TypeError: Cannot read properties of undefined\n at src/app.js:42:10"
    b = "TypeError: Cannot read properties of undefined\n at src/app.js:99:12"
    assert build_runtime_fingerprint(a) == build_runtime_fingerprint(b)


def test_semantic_cluster_key_stable_for_similar_root_causes():
    a = "API payload schema mismatch causes undefined property access in 12 services"
    b = "API payload schema mismatch causes undefined property access in 99 services"
    assert build_semantic_cluster_key(a) == build_semantic_cluster_key(b)


def test_classify_runtime_severity_patterns():
    assert classify_runtime_severity("fatal: out of memory in worker") == "critical"
    assert classify_runtime_severity("TypeError: x is undefined") == "error"
    assert classify_runtime_severity("warn: retrying") == "warning"


def test_infer_runtime_insight_null_guard():
    insight = infer_runtime_insight("TypeError: undefined is not a function")
    assert "nullable object" in insight["rootCause"].lower()
    assert "guard" in insight["suggestion"].lower()


def test_ingest_runtime_text_stores_events_and_clusters():
    with tempfile.TemporaryDirectory() as tmp:
        workspace = Path(tmp)
        clear_runtime_workspace(workspace)
        text = "\n".join([
            "TypeError: undefined is not a function",
            "    at src/user.js:42:10",
            "",
            "TypeError: undefined is not a function",
            "    at src/user.js:100:11",
        ])

        result = ingest_runtime_text(text, source="test.log", workspace_root=workspace, max_blocks=10)
        assert result["ingested"] >= 1

        events = get_runtime_events(workspace_root=workspace, limit=10)
        assert len(events) >= 1

        last = get_last_runtime_event(workspace_root=workspace)
        assert last is not None
        assert last.get("source") == "test.log"

        clusters = get_runtime_cluster_stats(workspace_root=workspace, limit=5)
        assert len(clusters) >= 1
        assert int(clusters[0].get("count", 0)) >= 1


def test_ingest_runtime_events_supports_semantic_grouping():
    with tempfile.TemporaryDirectory() as tmp:
        workspace = Path(tmp)
        clear_runtime_workspace(workspace)
        events = [
            {
                "id": "evt1",
                "ts": "2026-03-20T00:00:00Z",
                "source": "test.log",
                "severity": "error",
                "message": "TypeError: undefined is not a function",
                "block": "TypeError: undefined is not a function",
                "fingerprint": build_runtime_fingerprint("TypeError: undefined is not a function"),
                "location": {},
                "rootCause": "Nullable object was accessed without guard",
                "suggestion": "Add a guard",
            },
            {
                "id": "evt2",
                "ts": "2026-03-20T00:00:01Z",
                "source": "test.log",
                "severity": "error",
                "message": "TypeError: cannot read properties of undefined",
                "block": "TypeError: cannot read properties of undefined",
                "fingerprint": build_runtime_fingerprint("TypeError: cannot read properties of undefined"),
                "location": {},
                "rootCause": "Nullable object was accessed without guard",
                "suggestion": "Add a guard",
            },
        ]
        ingest_runtime_events(events, workspace_root=workspace, grouping_mode="semantic")
        clusters = get_runtime_cluster_stats(workspace_root=workspace, limit=5)
        assert len(clusters) == 1
        assert clusters[0].get("groupingMode") == "semantic"
        assert int(clusters[0].get("count", 0)) == 2
