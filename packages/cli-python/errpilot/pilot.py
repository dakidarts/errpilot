from __future__ import annotations

import json
import os
import re
import signal
import time
import hashlib
from pathlib import Path
from typing import Any

try:
    import urllib.request
    import urllib.error
except ImportError:
    urllib = None  # type: ignore[assignment]

from .batch import extract_error_blocks
from .ci import extract_location

MAX_EVENTS_DEFAULT = 500
EMBEDDING_CACHE_DEFAULT_TTL_HOURS = 24
EMBEDDING_CACHE_DEFAULT_MAX = 400
SEMANTIC_MERGE_THRESHOLD_DEFAULT = 0.74
SEMANTIC_LEXICAL_THRESHOLD_DEFAULT = 0.62
SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT = 0.84


def _to_finite_number(value: Any, fallback: float) -> float:
    try:
        num = float(value)
        if num == num and num != float("inf") and num != float("-inf"):
            return num
    except (TypeError, ValueError):
        pass
    return fallback


_CRIT_RE = re.compile(
    r"(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\d{4}-\d+|SQL injection|remote code execution)",
    re.I,
)
_ERR_RE = re.compile(r"(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)", re.I)

_INSIGHT_RULES = [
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
    limit = max(1, int(_to_finite_number(max_events, MAX_EVENTS_DEFAULT)))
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
    if _CRIT_RE.search(text or ""):
        return "critical"
    if _ERR_RE.search(text or ""):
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
    event: dict[str, Any],
    merge_threshold: float,
    lexical_threshold: float,
    embedding_threshold: float = SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT,
) -> str | None:
    best_id = None
    best_score = -1.0
    event_text = event.get("rootCause") or event.get("message") or event.get("block") or ""
    event_embedding = event.get("semanticEmbedding")
    for cluster_id, cluster in (clusters or {}).items():
        if (cluster or {}).get("groupingMode") != "semantic":
            continue
        cluster_text = (cluster or {}).get("semanticText") or (cluster or {}).get("rootCause") or (cluster or {}).get("message") or ""
        lex_score = lexical_similarity(event_text, cluster_text)
        cluster_embedding = cluster.get("embedding")
        emb_score = None
        if isinstance(event_embedding, list) and isinstance(cluster_embedding, list) and len(event_embedding) == len(cluster_embedding):
            emb_score = _cosine_similarity(event_embedding, cluster_embedding)
        combined = emb_score * 0.7 + lex_score * 0.3 if emb_score is not None else lex_score
        passes = (
            (emb_score is None and lex_score >= merge_threshold)
            or (combined >= merge_threshold and (emb_score >= embedding_threshold or lex_score >= lexical_threshold))
        )
        if not passes:
            continue
        if combined > best_score:
            best_score = combined
            best_id = cluster_id
    return best_id


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float | None:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return None
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for a, b in zip(vec_a, vec_b):
        a_val = float(a) if isinstance(a, (int, float)) else 0.0
        b_val = float(b) if isinstance(b, (int, float)) else 0.0
        if a_val != a_val or b_val != b_val:
            a_val = 0.0
            b_val = 0.0
        dot += a_val * b_val
        norm_a += a_val * a_val
        norm_b += b_val * b_val
    denom = (norm_a ** 0.5) * (norm_b ** 0.5)
    if not denom:
        return None
    return round(dot / denom, 4)


def infer_runtime_insight(text: str) -> dict[str, str]:
    for rule in _INSIGHT_RULES:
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
    semantic_embedding_threshold: float = SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT,
) -> dict[str, Any]:
    events = analyze_runtime_text(text, source=source, max_blocks=max_blocks)
    return ingest_runtime_events(
        events,
        workspace_root=workspace_root,
        max_events=max_events,
        grouping_mode=grouping_mode,
        semantic_merge_threshold=semantic_merge_threshold,
        semantic_lexical_threshold=semantic_lexical_threshold,
        semantic_embedding_threshold=semantic_embedding_threshold,
    )


def ingest_runtime_events(
    events: list[dict[str, Any]],
    workspace_root: str | Path | None = None,
    max_events: int = MAX_EVENTS_DEFAULT,
    grouping_mode: str = "signature",
    semantic_merge_threshold: float = SEMANTIC_MERGE_THRESHOLD_DEFAULT,
    semantic_lexical_threshold: float = SEMANTIC_LEXICAL_THRESHOLD_DEFAULT,
    semantic_embedding_threshold: float = SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT,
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
                event,
                merge_threshold=float(_to_finite_number(event.get("semanticMergeThreshold"), semantic_merge_threshold)),
                lexical_threshold=float(_to_finite_number(event.get("lexicalMergeThreshold"), semantic_lexical_threshold)),
                embedding_threshold=float(_to_finite_number(event.get("embeddingMergeThreshold"), semantic_embedding_threshold)),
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
            "embedding": event.get("semanticEmbedding") or None,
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
        event_embedding = event.get("semanticEmbedding")
        if isinstance(event_embedding, list):
            existing = cluster.get("embedding")
            if isinstance(existing, list) and len(existing) == len(event_embedding):
                prev_count = max(1, cluster["count"] - 1)
                cluster["embedding"] = [
                    ((v * prev_count + event_embedding[i]) / cluster["count"])
                    for i, v in enumerate(existing)
                ]
            else:
                cluster["embedding"] = list(event_embedding)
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
    clusters.sort(key=lambda item: (-int(item.get("count") or 0), str(item.get("lastSeen") or "")), reverse=True)
    lim = max(1, int(limit or 10))
    return clusters[:lim]


def get_known_fingerprint_set(workspace_root: str | Path | None = None) -> set[str]:
    clusters = load_runtime_data(workspace_root).get("clusters") or {}
    return set(clusters.keys())


def _pid_runs_errpilot(pid: int) -> bool:
    """Verify a PID actually belongs to an errpilot process before signaling it.

    PID recycling means a stale stored PID may now belong to an unrelated
    process; never signal without checking the command line first.
    """
    try:
        if os.name == "nt":
            import subprocess

            run = subprocess.run(
                ["wmic", "process", "where", f"ProcessId={pid}", "get", "CommandLine"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            return "errpilot" in (run.stdout or "").lower()
        import subprocess

        run = subprocess.run(
            ["ps", "-p", str(pid), "-o", "command="],
            capture_output=True,
            text=True,
            timeout=10,
        )
        return "errpilot" in (run.stdout or "").lower()
    except Exception:
        return False


def stop_pid(pid: int | None) -> bool:
    if not pid:
        return False
    try:
        safe_pid = int(pid)
    except (TypeError, ValueError):
        return False
    if safe_pid <= 0:
        return False
    if not _pid_runs_errpilot(safe_pid):
        return False
    try:
        if os.name == "nt":
            import subprocess
            subprocess.run(["taskkill", "/PID", str(safe_pid), "/F"], capture_output=True, check=False)
        else:
            os.kill(safe_pid, signal.SIGTERM)
        return True
    except Exception:
        return False


def read_source_input(source: str | None) -> str:
    if not source or source == "-":
        return ""
    path = Path(source)
    if not path.exists():
        return ""
    try:
        return path.read_text(encoding="utf-8")
    except Exception:
        return ""


def clear_runtime_workspace(workspace_root: str | Path | None = None) -> None:
    save_runtime_data(workspace_root, _default_data())


def _semantic_normalize(text: str) -> str:
    out = (text or "").lower()
    out = re.sub(r"\b\d+\b", "#", out)
    out = re.sub(r"\s+", " ", out).strip()
    return out[:500]


def _build_embedding_cache_key(provider_config: dict, text: str, embedding_model: str = "") -> str:
    provider = provider_config.get("provider") or provider_config.get("type") or "unknown"
    model = embedding_model or provider_config.get("model") or "default"
    text_hash = hashlib.md5(_semantic_normalize(text).encode()).hexdigest()[:8]
    return f"{provider}:{model}:{text_hash}"


def _prune_embedding_cache(cache: dict, max_entries: int) -> dict:
    if len(cache) <= max_entries:
        return cache
    entries = sorted(cache.items(), key=lambda kv: kv[1].get("updatedAtTs", 0))
    to_remove = len(cache) - max_entries
    for key, _ in entries[:to_remove]:
        cache.pop(key, None)
    return cache


def _fetch_provider_embedding(
    text: str,
    provider_config: dict,
    embedding_model: str = "",
) -> list[float] | None:
    normalized = _semantic_normalize(text)
    if not normalized:
        return None

    model = embedding_model or provider_config.get("model") or ""
    ptype = provider_config.get("type") or provider_config.get("provider") or ""

    try:
        if ptype == "ollama":
            host = (provider_config.get("host") or "http://localhost:11434").rstrip("/")
            url = f"{host}/api/embeddings"
            body = json.dumps({"model": model, "prompt": normalized}).encode()
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read())
                emb = data.get("embedding")
                return emb if isinstance(emb, list) else None

        base = ""
        if ptype == "lmstudio":
            base = (provider_config.get("host") or "http://localhost:1234").rstrip("/")
        else:
            base = (provider_config.get("baseUrl") or "").rstrip("/")
        if not base:
            return None

        url = f"{base}/embeddings"
        body = json.dumps({"model": model, "input": normalized}).encode()
        headers: dict[str, str] = {"Content-Type": "application/json"}
        api_key = provider_config.get("apiKey")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        req = urllib.request.Request(url, data=body, headers=headers)
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read())
            if isinstance(data.get("data"), list) and isinstance(data["data"][0].get("embedding"), list):
                return data["data"][0]["embedding"]
            if isinstance(data.get("embedding"), list):
                return data["embedding"]
            return None
    except Exception:
        return None


def enrich_runtime_events_embeddings(
    events: list[dict[str, Any]],
    workspace_root: str | Path | None = None,
    provider_config: dict | None = None,
    embedding_model: str = "",
    cache_ttl_hours: int = EMBEDDING_CACHE_DEFAULT_TTL_HOURS,
    cache_max: int = EMBEDDING_CACHE_DEFAULT_MAX,
    provider_embeddings: bool = True,
    semantic_merge_threshold: float = SEMANTIC_MERGE_THRESHOLD_DEFAULT,
    lexical_merge_threshold: float = SEMANTIC_LEXICAL_THRESHOLD_DEFAULT,
    embedding_merge_threshold: float = SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT,
) -> list[dict[str, Any]]:
    if not events:
        return events or []

    data = load_runtime_data(workspace_root)
    now = int(time.time() * 1000)
    ttl_ms = max(1, cache_ttl_hours) * 60 * 60 * 1000
    provider_config = provider_config or {}
    data["embeddingCache"] = data.get("embeddingCache") or {}

    enriched: list[dict[str, Any]] = []
    for event in events:
        semantic_text = event.get("rootCause") or event.get("message") or event.get("block") or ""
        cache_key = _build_embedding_cache_key(provider_config, semantic_text, embedding_model)
        cached = data["embeddingCache"].get(cache_key)
        fresh = (
            cached
            and cached.get("updatedAtTs", 0) > 0
            and (now - cached["updatedAtTs"]) <= ttl_ms
        )
        vector = cached.get("embedding") if (fresh and isinstance(cached.get("embedding"), list)) else None

        if vector is None and provider_embeddings:
            vector = _fetch_provider_embedding(semantic_text, provider_config, embedding_model)
            if isinstance(vector, list) and len(vector) > 0:
                data["embeddingCache"][cache_key] = {
                    "provider": provider_config.get("provider") or "unknown",
                    "model": embedding_model or provider_config.get("model") or "",
                    "embedding": vector,
                    "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "updatedAtTs": now,
                }

        enriched.append({
            **event,
            "semanticEmbedding": vector if isinstance(vector, list) else None,
            "semanticMergeThreshold": semantic_merge_threshold,
            "lexicalMergeThreshold": lexical_merge_threshold,
            "embeddingMergeThreshold": embedding_merge_threshold,
        })

    data["embeddingCache"] = _prune_embedding_cache(data["embeddingCache"], max(20, cache_max))
    save_runtime_data(workspace_root, data)
    return enriched
