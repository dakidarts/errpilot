from __future__ import annotations

import json
import os
import re
import signal
import time
from pathlib import Path
from typing import Any

from .batch import extract_error_blocks
from .ci import extract_location

MAX_EVENTS_DEFAULT = 500
SEMANTIC_MERGE_THRESHOLD_DEFAULT = 0.74
SEMANTIC_LEXICAL_THRESHOLD_DEFAULT = 0.62


def runtime_store_path(workspace_root: str | Path | None = None) -> Path:
    root = Path(workspace_root or os.getcwd()).resolve()
    return root / ".errpilot" / "runtime-store.json"


def _default_data() -> dict[str, Any]:
    return {
        "pilot": {
            "running": False,
            "pid": None,
            "startedAt": None,
            "updatedAt": None,
            "sources": [],
            "mode": "manual",
        },
        "events": [],
        "clusters": {},
        "embeddingCache": {},
    }


def _normalize_events(events: list[dict[str, Any]] | None, max_events: int = MAX_EVENTS_DEFAULT) -> list[dict[str, Any]]:
    if not isinstance(events, list):
        return []
    limit = max(1, int(max_events or MAX_EVENTS_DEFAULT))
    return events[-limit:]


def load_runtime_data(workspace_root: str | Path | None = None) -> dict[str, Any]:
    path = runtime_store_path(workspace_root)
    if not path.exists():
        return _default_data()
    try:
        data = json.loads(path.read_text())
        if not isinstance(data, dict):
            return _default_data()
    except Exception:
        return _default_data()

    out = _default_data()
    out["pilot"].update(data.get("pilot") or {})
    out["events"] = _normalize_events(data.get("events"), MAX_EVENTS_DEFAULT)
    clusters = data.get("clusters")
    out["clusters"] = clusters if isinstance(clusters, dict) else {}
    return out


def save_runtime_data(workspace_root: str | Path | None, data: dict[str, Any]) -> None:
    path = runtime_store_path(workspace_root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2))


def get_pilot_state(workspace_root: str | Path | None = None) -> dict[str, Any]:
    return load_runtime_data(workspace_root).get("pilot") or {}


def set_pilot_state(patch: dict[str, Any], workspace_root: str | Path | None = None) -> dict[str, Any]:
    data = load_runtime_data(workspace_root)
    pilot = data.get("pilot") or {}
    pilot.update(patch or {})
    pilot["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    data["pilot"] = pilot
    save_runtime_data(workspace_root, data)
    return pilot


def classify_runtime_severity(text: str) -> str:
    critical = re.compile(
        r"(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\d{4}-\d+|SQL injection|remote code execution)",
        re.I,
    )
    error = re.compile(r"(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)", re.I)
    if critical.search(text or ""):
        return "critical"
    if error.search(text or ""):
        return "error"
    return "warning"


def _normalize_fingerprint_input(text: str) -> str:
    out = (text or "").lower()
    out = re.sub(r"\b\d+\b", "#", out)
    out = re.sub(r"[a-f0-9]{8,}", "#", out)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def build_runtime_fingerprint(text: str) -> str:
    normalized = "\n".join(_normalize_fingerprint_input(text).split("\n")[:6])
    h = 2166136261
    for ch in normalized:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return f"fp_{h:08x}"


def build_semantic_cluster_key(text: str) -> str:
    base = (text or "").strip()
    if not base:
        return "sem_unknown"
    normalized = re.sub(r"\b\d+\b", "#", base.lower())
    normalized = re.sub(r"\s+", " ", normalized).strip()[:220]
    return f"sem_{build_runtime_fingerprint(normalized)[3:]}"


def _semantic_tokens(text: str) -> set[str]:
    normalized = re.sub(r"[^a-z0-9_#\s]", " ", (text or "").lower())
    return {part for part in normalized.split() if part}


def _semantic_trigrams(text: str) -> set[str]:
    value = re.sub(r"\s+", " ", (text or "").lower()).strip()
    if not value:
        return set()
    if len(value) < 3:
        return {value}
    return {value[i:i + 3] for i in range(0, len(value) - 2)}


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a and not b:
        return 1.0
    if not a or not b:
        return 0.0
    inter = len(a.intersection(b))
    union = len(a.union(b))
    return float(inter / union) if union else 0.0


def lexical_similarity(a: str, b: str) -> float:
    token_score = _jaccard(_semantic_tokens(a), _semantic_tokens(b))
    trigram_score = _jaccard(_semantic_trigrams(a), _semantic_trigrams(b))
    return round((token_score * 0.65) + (trigram_score * 0.35), 4)


def _select_semantic_cluster(
    clusters: dict[str, Any],
    semantic_text: str,
    merge_threshold: float,
    lexical_threshold: float,
) -> str | None:
    best_id = None
    best_score = -1.0
    for cluster_id, cluster in (clusters or {}).items():
        if (cluster or {}).get("groupingMode") != "semantic":
            continue
        cluster_text = (cluster or {}).get("semanticText") or (cluster or {}).get("rootCause") or (cluster or {}).get("message") or ""
        score = lexical_similarity(semantic_text, cluster_text)
        if score < merge_threshold and score < lexical_threshold:
            continue
        if score > best_score:
            best_score = score
            best_id = cluster_id
    return best_id


def infer_runtime_insight(text: str) -> dict[str, str]:
    rules = [
        {
            "pattern": re.compile(r"(undefined is not a function|cannot read (properties|property) of undefined|none type|attributeerror: 'nonetype')", re.I),
            "rootCause": "A nullable object is used without a guard or contract check.",
            "suggestion": "Add a null/type guard before the call path and validate upstream payload shape.",
        },
        {
            "pattern": re.compile(r"(connection refused|timeout|timed out|econnreset|503|502|gateway timeout)", re.I),
            "rootCause": "A downstream service is unavailable or saturated.",
            "suggestion": "Add retry with bounded backoff, timeout budgets, and fallback behavior around this dependency.",
        },
        {
            "pattern": re.compile(r"(permission denied|eacces|unauthorized|forbidden|401|403)", re.I),
            "rootCause": "Missing or invalid credentials/permissions for the requested operation.",
            "suggestion": "Verify token/secret scope and ensure runtime identity has required permissions.",
        },
        {
            "pattern": re.compile(r"(out of memory|oom|heap out of memory|memoryerror)", re.I),
            "rootCause": "Memory pressure exceeded process or container limits.",
            "suggestion": "Profile hot allocations, bound in-memory buffers, and raise memory limits only after code-level controls.",
        },
    ]

    for rule in rules:
        if rule["pattern"].search(text or ""):
            return {"rootCause": rule["rootCause"], "suggestion": rule["suggestion"]}

    return {
        "rootCause": "Failure pattern is not yet classified by heuristic signatures.",
        "suggestion": "Capture a fuller trace and run `errpilot explain last-error --ai` for deeper triage.",
    }


def _build_event(block: str, source: str = "stdin") -> dict[str, Any]:
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    message = (block or "").splitlines()[0][:240] if block else "Runtime error"
    severity = classify_runtime_severity(block)
    fingerprint = build_runtime_fingerprint(block)
    location = extract_location(block)
    insight = infer_runtime_insight(block)
    return {
        "id": f"{int(time.time() * 1000)}-{os.urandom(3).hex()}",
        "ts": now,
        "source": source,
        "severity": severity,
        "message": message,
        "block": block,
        "fingerprint": fingerprint,
        "location": location,
        "rootCause": insight["rootCause"],
        "suggestion": insight["suggestion"],
    }


def analyze_runtime_text(text: str, source: str = "stdin", max_blocks: int = 25) -> list[dict[str, Any]]:
    blocks = extract_error_blocks(text or "", max_blocks=max_blocks)
    return [_build_event(block, source=source) for block in blocks]


def ingest_runtime_text(
    text: str,
    source: str = "stdin",
    workspace_root: str | Path | None = None,
    max_blocks: int = 25,
    max_events: int = MAX_EVENTS_DEFAULT,
    grouping_mode: str = "signature",
    semantic_merge_threshold: float = SEMANTIC_MERGE_THRESHOLD_DEFAULT,
    semantic_lexical_threshold: float = SEMANTIC_LEXICAL_THRESHOLD_DEFAULT,
) -> dict[str, Any]:
    events = analyze_runtime_text(text, source=source, max_blocks=max_blocks)
    return ingest_runtime_events(
        events,
        workspace_root=workspace_root,
        max_events=max_events,
        grouping_mode=grouping_mode,
        semantic_merge_threshold=semantic_merge_threshold,
        semantic_lexical_threshold=semantic_lexical_threshold,
    )


def ingest_runtime_events(
    events: list[dict[str, Any]],
    workspace_root: str | Path | None = None,
    max_events: int = MAX_EVENTS_DEFAULT,
    grouping_mode: str = "signature",
    semantic_merge_threshold: float = SEMANTIC_MERGE_THRESHOLD_DEFAULT,
    semantic_lexical_threshold: float = SEMANTIC_LEXICAL_THRESHOLD_DEFAULT,
) -> dict[str, Any]:
    data = load_runtime_data(workspace_root)

    if not events:
        return {"ingested": 0, "events": [], "clusters": data.get("clusters") or {}}

    data["events"] = _normalize_events([*(data.get("events") or []), *events], max_events)
    clusters: dict[str, Any] = data.get("clusters") or {}

    for event in events:
        semantic_text = (event.get("rootCause") or event.get("message") or event.get("block") or "").strip()
        cluster_id = event["fingerprint"]
        if grouping_mode == "semantic":
            matched = _select_semantic_cluster(
                clusters,
                semantic_text,
                merge_threshold=float(semantic_merge_threshold),
                lexical_threshold=float(semantic_lexical_threshold),
            )
            if matched:
                cluster_id = matched
            else:
                base = build_semantic_cluster_key(semantic_text)
                cluster_id = base
                suffix = 2
                while cluster_id in clusters:
                    cluster_id = f"{base}_{suffix}"
                    suffix += 1
        cluster = clusters.get(cluster_id) or {
            "fingerprint": event["fingerprint"],
            "clusterId": cluster_id,
            "groupingMode": grouping_mode,
            "count": 0,
            "firstSeen": event["ts"],
            "lastSeen": event["ts"],
            "severity": event["severity"],
            "message": event["message"],
            "location": event.get("location") or {},
            "rootCause": event.get("rootCause") or "",
            "suggestion": event.get("suggestion") or "",
            "semanticText": semantic_text,
            "sources": {},
        }
        cluster["count"] = int(cluster.get("count") or 0) + 1
        cluster["lastSeen"] = event["ts"]
        cluster["severity"] = event["severity"]
        cluster["message"] = event["message"]
        cluster["location"] = event.get("location") or {}
        cluster["rootCause"] = event.get("rootCause") or cluster.get("rootCause") or ""
        cluster["suggestion"] = event.get("suggestion") or cluster.get("suggestion") or ""
        cluster["semanticText"] = semantic_text or cluster.get("semanticText") or cluster.get("message") or ""
        src = event.get("source") or "unknown"
        src_counts = cluster.get("sources") or {}
        src_counts[src] = int(src_counts.get(src, 0)) + 1
        cluster["sources"] = src_counts
        clusters[cluster_id] = cluster

    data["clusters"] = clusters
    pilot = data.get("pilot") or {}
    pilot["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    data["pilot"] = pilot
    save_runtime_data(workspace_root, data)
    return {"ingested": len(events), "events": events, "clusters": clusters}


def get_runtime_events(workspace_root: str | Path | None = None, limit: int = 20, severity: str | None = None) -> list[dict[str, Any]]:
    events = load_runtime_data(workspace_root).get("events") or []
    if severity:
        events = [event for event in events if event.get("severity") == severity]
    lim = max(1, int(limit or 20))
    return list(reversed(events[-lim:]))


def get_last_runtime_event(workspace_root: str | Path | None = None) -> dict[str, Any] | None:
    events = load_runtime_data(workspace_root).get("events") or []
    return events[-1] if events else None


def get_runtime_cluster_stats(workspace_root: str | Path | None = None, limit: int = 10) -> list[dict[str, Any]]:
    clusters = list((load_runtime_data(workspace_root).get("clusters") or {}).values())
    clusters.sort(key=lambda item: (-(int(item.get("count") or 0)), str(item.get("lastSeen") or "")), reverse=False)
    lim = max(1, int(limit or 10))
    return clusters[:lim]


def get_known_fingerprint_set(workspace_root: str | Path | None = None) -> set[str]:
    clusters = load_runtime_data(workspace_root).get("clusters") or {}
    return set(clusters.keys())


def stop_pid(pid: int | None) -> bool:
    if not pid:
        return False
    try:
        os.kill(int(pid), signal.SIGTERM)
        return True
    except Exception:
        return False


def clear_runtime_workspace(workspace_root: str | Path | None = None) -> None:
    save_runtime_data(workspace_root, _default_data())
