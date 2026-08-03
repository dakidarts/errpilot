from __future__ import annotations

import datetime
import json
import math
import os
import re
from collections import deque
from pathlib import Path
from typing import Any, Dict, List

from .config import get_config

INDEX_DIR = ".errpilot"
INDEX_FILE = "rag-index.json"
DEFAULT_INCLUDE_PATHS = ["docs", "README.md", "runbooks"]
DEFAULT_MAX_FILES = 500
DEFAULT_TOP_K = 4
DEFAULT_MAX_CHARS = 3500

DEFAULT_EXTENSIONS = {
    ".md", ".txt", ".rst", ".adoc",
    ".js", ".ts", ".tsx", ".jsx",
    ".py", ".go", ".rs", ".java", ".kt", ".swift", ".php", ".rb",
    ".c", ".h", ".cpp", ".hpp", ".json", ".yaml", ".yml", ".toml", ".ini",
}

BUILTIN_RAG_CORPUS: List[Dict[str, Any]] = [
    {
        "id": "builtin-dev-debug-loop",
        "title": "Dev Debug Loop",
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "text": "\n".join([
            "Reproduce failure deterministically before broad code changes.",
            "Start with parser and compiler diagnostics, then lint and type checks.",
            "Prefer smallest failing test reproduction and narrowest patch.",
            "Validate with targeted tests first, then full project checks.",
        ]),
    },
    {
        "id": "builtin-dev-quality-gates",
        "title": "Dev Quality Gates",
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "text": "\n".join([
            "Syntax and parser checks should be first gate for fast feedback.",
            "Ruff, flake8, eslint, and tsc are preferred over custom validators.",
            "Keep patches formatter-compatible and linter-clean.",
            "When dependency failures occur, lockfile consistency is mandatory.",
        ]),
    },
    {
        "id": "builtin-prod-incident-response",
        "title": "Prod Incident Response",
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "text": "\n".join([
            "State severity, customer impact, and blast radius before patch details.",
            "Containment first: flags, rollback, throttling, circuit breakers.",
            "Use reversible minimal fixes during active incident windows.",
            "Capture post-incident actions and detection improvements.",
        ]),
    },
    {
        "id": "builtin-prod-rollout-policy",
        "title": "Prod Rollout Policy",
        "environment": "prod",
        "modes": ["fix"],
        "text": "\n".join([
            "Roll out with canary or staged deployment before full traffic.",
            "Define rollback triggers for error rate, latency, and saturation.",
            "Prefer scoped, low-diff patches that can be reverted quickly.",
            "Document verification commands and on-call ownership.",
        ]),
    },
]

_BUILTIN_INDEX_CACHE: Dict[str, Any] | None = None


def _normalize_environment(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "dev", "prod"}:
        return value
    return "auto"


def _tokenize(text: Any) -> List[str]:
    return [
        token
        for token in re.sub(r"[^a-z0-9_\-\s]+", " ", str(text or "").lower()).split()
        if len(token) >= 2
    ][:6000]


def _file_to_chunks(file_path: str, content: str, max_chunk_chars: int = 1200, meta: Dict[str, Any] | None = None) -> List[Dict[str, Any]]:
    lines = str(content or "").split("\n")
    chunks: List[Dict[str, Any]] = []
    buffer: List[str] = []
    start_line = 1

    for idx, line in enumerate(lines):
        buffer.append(line)
        joined = "\n".join(buffer)
        if len(joined) >= max_chunk_chars or idx == len(lines) - 1:
            chunks.append(
                {
                    "filePath": file_path,
                    "startLine": start_line,
                    "endLine": idx + 1,
                    "text": joined,
                    "meta": meta or {},
                }
            )
            buffer = []
            start_line = idx + 2

    return chunks


def _walk_files(root_path: Path, include_paths: List[str], max_files: int) -> List[Path]:
    roots = [
        Path(path) if Path(path).is_absolute() else (root_path / path)
        for path in include_paths
    ] if include_paths else [root_path]

    queue: deque[Path] = deque(root for root in roots if root.exists())
    files: List[Path] = []
    # Symlinked directories can form cycles (docs/link -> ..); track visited
    # real paths so the walk terminates on hostile or accidental layouts.
    visited: set[Path] = set()

    while queue and len(files) < max_files:
        current = queue.popleft()
        try:
            real = current.resolve(strict=False)
        except Exception:
            continue
        if real in visited:
            continue
        visited.add(real)
        try:
            if current.is_dir():
                base = current.name
                if base in {"node_modules", ".git", "dist", "build"} or base.startswith(".venv"):
                    continue
                queue.extend(list(current.iterdir()))
                continue

            ext = current.suffix.lower()
            if ext not in DEFAULT_EXTENSIONS:
                continue
            if current.stat().st_size > 300_000:
                continue
            files.append(current)
        except Exception:
            continue

    return files


def _build_index_from_chunks(root_dir: str, chunks: List[Dict[str, Any]], version: int = 2) -> Dict[str, Any]:
    document_freq: Dict[str, int] = {}
    normalized_chunks: List[Dict[str, Any]] = []

    for chunk in chunks:
        terms = _tokenize(chunk.get("text") or "")
        term_counts: Dict[str, int] = {}
        for term in terms:
            term_counts[term] = term_counts.get(term, 0) + 1

        for term in set(term_counts.keys()):
            document_freq[term] = document_freq.get(term, 0) + 1

        normalized = dict(chunk)
        normalized["terms"] = term_counts
        normalized["len"] = len(terms) or 1
        normalized_chunks.append(normalized)

    return {
        "version": version,
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "rootDir": root_dir,
        "filesIndexed": len(set(chunk.get("filePath") for chunk in normalized_chunks)),
        "chunksIndexed": len(normalized_chunks),
        "documentFreq": document_freq,
        "chunks": normalized_chunks,
    }


def _build_index_from_files(root_dir: str, include_paths: List[str], max_files: int) -> Dict[str, Any]:
    root = Path(root_dir)
    files = _walk_files(root, include_paths, max_files)
    chunks: List[Dict[str, Any]] = []

    for file in files:
        try:
            content = file.read_text(encoding="utf-8")
        except Exception:
            continue
        rel = str(file.relative_to(root)) if file.is_absolute() else str(file)
        chunks.extend(_file_to_chunks(rel, content))

    index = _build_index_from_chunks(root_dir, chunks, version=2)
    index["filesIndexed"] = len(files)
    return {"files": files, "index": index}


def _ensure_builtin_index() -> Dict[str, Any]:
    global _BUILTIN_INDEX_CACHE
    if _BUILTIN_INDEX_CACHE is not None:
        return _BUILTIN_INDEX_CACHE

    chunks: List[Dict[str, Any]] = []
    for entry in BUILTIN_RAG_CORPUS:
        chunks.extend(
            _file_to_chunks(
                f"builtin/{entry['id']}.md",
                str(entry.get("text") or ""),
                max_chunk_chars=900,
                meta={
                    "environment": entry.get("environment") or "auto",
                    "modes": entry.get("modes") or [],
                    "title": entry.get("title") or "",
                    "builtin": True,
                },
            )
        )

    _BUILTIN_INDEX_CACHE = _build_index_from_chunks("errpilot://builtin/rag", chunks, version=1)
    return _BUILTIN_INDEX_CACHE


def _index_path(root_dir: str) -> Path:
    return Path(root_dir) / INDEX_DIR / INDEX_FILE


def _load_index_by_path(index_path: Path) -> Dict[str, Any] | None:
    if not index_path.exists():
        return None
    try:
        return json.loads(index_path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _score_hits(query: str, index: Dict[str, Any], top_k: int, source: Dict[str, Any]) -> List[Dict[str, Any]]:
    q_terms = _tokenize(query)
    if not q_terms:
        return []

    doc_count = float(index.get("chunksIndexed") or 1)
    hits: List[Dict[str, Any]] = []

    for chunk in index.get("chunks") or []:
        score = 0.0
        terms = chunk.get("terms") or {}
        length = float(chunk.get("len") or 1)
        for term in q_terms:
            tf = float(terms.get(term) or 0)
            if tf <= 0:
                continue
            df = float((index.get("documentFreq") or {}).get(term) or 0)
            idf = math.log((doc_count + 1.0) / (1.0 + df)) + 1.0
            score += (tf / length) * idf

        if score > 0:
            hits.append(
                {
                    "score": round(score, 4),
                    "filePath": chunk.get("filePath"),
                    "startLine": chunk.get("startLine"),
                    "endLine": chunk.get("endLine"),
                    "text": chunk.get("text") or "",
                    "meta": chunk.get("meta") or {},
                    "sourceId": source.get("id"),
                    "sourcePlatform": source.get("platform"),
                    "sourcePath": source.get("path"),
                    "sourceKind": source.get("kind"),
                }
            )

    hits.sort(key=lambda item: float(item.get("score") or 0), reverse=True)
    return hits[: max(1, int(top_k or DEFAULT_TOP_K))]


def build_rag_index(workspace_root: str | None = None, include_paths: List[str] | None = None, max_files: int = DEFAULT_MAX_FILES) -> Dict[str, Any]:
    root = workspace_root or os.getcwd()
    paths = include_paths if include_paths else (get_config("rag_paths") or DEFAULT_INCLUDE_PATHS)
    result = _build_index_from_files(root, list(paths), int(max_files))
    index = result["index"]

    out_dir = Path(root) / INDEX_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / INDEX_FILE
    out_path.write_text(json.dumps(index), encoding="utf-8")

    return {"outPath": str(out_path), "index": index}


def load_rag_index(workspace_root: str | None = None) -> Dict[str, Any] | None:
    root = workspace_root or os.getcwd()
    return _load_index_by_path(_index_path(root))


def query_rag_index(query: str, workspace_root: str | None = None, top_k: int = DEFAULT_TOP_K, index_path: str | None = None) -> Dict[str, Any]:
    root = workspace_root or os.getcwd()
    path = Path(index_path) if index_path else _index_path(root)
    index = _load_index_by_path(path)
    if not index:
        return {"hits": [], "index": None, "reason": "index_not_found"}

    source = {
        "id": "explicit-index" if index_path else "workspace-index",
        "platform": "custom" if index_path else "workspace",
        "path": str(path),
        "kind": "index",
    }
    hits = _score_hits(query, index, int(top_k or DEFAULT_TOP_K), source)
    return {"hits": hits, "index": index, "reason": "ok" if hits else "no_hits"}


def _parse_rag_json_config(file_path: Path) -> Dict[str, Any] | None:
    if not file_path.exists():
        return None
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8"))
    except Exception:
        return None

    if not isinstance(payload, dict):
        return None

    index_path = payload.get("indexPath") if isinstance(payload.get("indexPath"), str) and payload.get("indexPath", "").strip() else None
    paths = payload.get("paths") if isinstance(payload.get("paths"), list) else []
    resolved_paths = [str(item).strip() for item in paths if isinstance(item, str) and str(item).strip()]
    return {"indexPath": index_path, "paths": resolved_paths}


def _build_source_definitions(root: str, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    configured_custom = get_config("rag_custom_paths")
    configured_custom = configured_custom if isinstance(configured_custom, list) else []
    arg_custom = custom_paths or []

    home = str(Path.home())
    return [
        {"id": "errpilot-builtin-rag", "platform": "errpilot", "kind": "builtin", "path": "errpilot://builtin/rag"},
        {"id": "workspace-index", "platform": "workspace", "kind": "index", "path": str(_index_path(root))},
        {"id": "codex-workspace-rag", "platform": "codex", "kind": "index", "path": str(Path(root) / ".codex" / "rag-index.json")},
        {"id": "claude-workspace-rag", "platform": "claude", "kind": "index", "path": str(Path(root) / ".claude" / "rag-index.json")},
        {"id": "vscode-workspace-rag", "platform": "vscode", "kind": "json", "path": str(Path(root) / ".vscode" / "rag.json")},
        *[
            {"id": f"custom-rag-{idx + 1}", "platform": "custom", "kind": "index_or_dir", "path": str(item)}
            for idx, item in enumerate(configured_custom)
        ],
        *[
            {"id": f"arg-custom-rag-{idx + 1}", "platform": "custom", "kind": "index_or_dir", "path": str(item)}
            for idx, item in enumerate(arg_custom)
        ],
        {"id": "codex-global-rag", "platform": "codex", "kind": "index", "path": str(Path(home) / ".codex" / "rag-index.json")},
        {"id": "claude-global-rag", "platform": "claude", "kind": "index", "path": str(Path(home) / ".claude" / "rag-index.json")},
    ]


def _resolve_index_or_dir_source(source: Dict[str, Any], root: str) -> Dict[str, Any]:
    if source.get("kind") != "index_or_dir":
        return source

    target = Path(str(source.get("path") or ""))
    if not target.is_absolute():
        target = Path(root) / target

    try:
        if target.is_dir():
            updated = dict(source)
            updated["kind"] = "index"
            updated["path"] = str(target / INDEX_FILE)
            return updated
    except Exception:
        pass

    updated = dict(source)
    updated["kind"] = "index"
    updated["path"] = str(target)
    return updated


def detect_rag_sources(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    root = workspace_root or os.getcwd()
    sources = [_resolve_index_or_dir_source(source, root) for source in _build_source_definitions(root, custom_paths)]

    discovered: List[Dict[str, Any]] = []
    for source in sources:
        if source.get("kind") == "builtin":
            builtin = _ensure_builtin_index()
            discovered.append({
                **source,
                "exists": True,
                "filesIndexed": int(builtin.get("filesIndexed") or 0),
                "chunksIndexed": int(builtin.get("chunksIndexed") or 0),
            })
            continue

        if source.get("kind") == "json":
            cfg_path = Path(str(source.get("path") or ""))
            exists = cfg_path.exists()
            files_indexed = 0
            chunks_indexed = 0
            if exists:
                cfg = _parse_rag_json_config(cfg_path)
                if cfg and cfg.get("indexPath"):
                    idx = Path(str(cfg.get("indexPath")))
                    if not idx.is_absolute():
                        idx = cfg_path.parent / idx
                    parsed = _load_index_by_path(idx)
                    if parsed:
                        files_indexed = int(parsed.get("filesIndexed") or 0)
                        chunks_indexed = int(parsed.get("chunksIndexed") or 0)
            discovered.append({
                **source,
                "exists": exists,
                "filesIndexed": files_indexed,
                "chunksIndexed": chunks_indexed,
            })
            continue

        idx = _load_index_by_path(Path(str(source.get("path") or "")))
        discovered.append({
            **source,
            "exists": bool(idx),
            "filesIndexed": int((idx or {}).get("filesIndexed") or 0),
            "chunksIndexed": int((idx or {}).get("chunksIndexed") or 0),
        })

    return discovered


def _infer_from_runtime(query: str) -> Dict[str, str]:
    text = str(query or "").lower()
    if re.search(r"production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget", text):
        return {"environment": "prod", "reason": "runtime-signals"}

    env_values = [
        os.getenv("NODE_ENV"),
        os.getenv("ENV"),
        os.getenv("APP_ENV"),
        os.getenv("RAILS_ENV"),
        os.getenv("DJANGO_ENV"),
        os.getenv("FLASK_ENV"),
        os.getenv("VERCEL_ENV"),
    ]
    normalized = [str(value).lower() for value in env_values if value]
    if any(value in {"prod", "production"} for value in normalized):
        return {"environment": "prod", "reason": "environment-vars"}

    if os.getenv("KUBERNETES_SERVICE_HOST") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return {"environment": "prod", "reason": "runtime-platform"}

    return {"environment": "dev", "reason": "default-dev"}


def infer_rag_environment(requested_environment: str = "auto", query: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_from_runtime(query)
    return {
        "requested": "auto",
        "resolved": str(inferred.get("environment") or "dev"),
        "reason": str(inferred.get("reason") or "default-dev"),
    }


def _apply_environment_boost(hit: Dict[str, Any], mode: str, environment: str) -> float:
    score = float(hit.get("score") or 0.0)
    meta = hit.get("meta") if isinstance(hit.get("meta"), dict) else {}
    hit_env = str(meta.get("environment") or "")
    hit_modes = meta.get("modes") if isinstance(meta.get("modes"), list) else []

    if hit_env and hit_env != "auto":
        score *= 1.25 if hit_env == environment else 0.85
    if hit_modes:
        score *= 1.1 if mode in hit_modes else 0.9

    return round(score, 4)


def _query_source(source: Dict[str, Any], query: str, root: str, top_k: int, max_files: int, auto_build: bool) -> List[Dict[str, Any]]:
    kind = source.get("kind")

    if kind == "builtin":
        return _score_hits(query, _ensure_builtin_index(), top_k, source)

    if kind == "index":
        index_path = Path(str(source.get("path") or ""))
        index = _load_index_by_path(index_path)
        if not index and source.get("id") == "workspace-index" and auto_build:
            try:
                include_paths = get_config("rag_paths") or DEFAULT_INCLUDE_PATHS
                built = build_rag_index(workspace_root=root, include_paths=list(include_paths), max_files=max_files)
                index = built.get("index") if isinstance(built, dict) else None
            except Exception:
                index = None
        if not index:
            return []
        return _score_hits(query, index, top_k, source)

    if kind == "json":
        cfg_path = Path(str(source.get("path") or ""))
        cfg = _parse_rag_json_config(cfg_path)
        if not cfg:
            return []

        index_path = cfg.get("indexPath")
        if index_path:
            idx = Path(str(index_path))
            if not idx.is_absolute():
                idx = cfg_path.parent / idx
            index = _load_index_by_path(idx)
            if index:
                resolved_source = dict(source)
                resolved_source["kind"] = "index"
                resolved_source["path"] = str(idx)
                return _score_hits(query, index, top_k, resolved_source)

        paths = cfg.get("paths") if isinstance(cfg.get("paths"), list) else []
        if paths:
            result = _build_index_from_files(root, [str(path) for path in paths], max_files)
            index = result["index"]
            resolved_source = dict(source)
            resolved_source["kind"] = "ephemeral"
            return _score_hits(query, index, top_k, resolved_source)

    return []


def _dedupe_hits(hits: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for hit in hits:
        key = f"{hit.get('sourceId')}:{hit.get('filePath')}:{hit.get('startLine')}:{hit.get('endLine')}"
        if key in seen:
            continue
        seen.add(key)
        out.append(hit)
    return out


def build_rag_context(
    query: str,
    workspace_root: str | None = None,
    enabled: bool | None = None,
    top_k: int | None = None,
    max_chars: int | None = None,
    mode: str = "analyze",
    environment: str | None = None,
    custom_paths: List[str] | None = None,
    max_files: int = DEFAULT_MAX_FILES,
    auto_build: bool | None = None,
) -> Dict[str, Any]:
    is_enabled = enabled if isinstance(enabled, bool) else bool(get_config("rag_enabled"))
    requested_environment = _normalize_environment(environment if isinstance(environment, str) else get_config("rag_environment"))

    if not is_enabled:
        return {
            "text": "",
            "citations": [],
            "reason": "disabled",
            "environment": None,
            "requested_environment": requested_environment,
            "environment_reason": "disabled",
            "mode": "fix" if mode == "fix" else "analyze",
            "sources": [],
        }

    root = workspace_root or os.getcwd()
    effective_top_k = int(top_k if top_k is not None else (get_config("rag_top_k") or DEFAULT_TOP_K))
    effective_top_k = max(1, min(12, effective_top_k))
    effective_max_chars = int(max_chars if max_chars is not None else (get_config("rag_max_chars") or DEFAULT_MAX_CHARS))
    if effective_max_chars < 300:
        effective_max_chars = DEFAULT_MAX_CHARS

    env = infer_rag_environment(requested_environment=requested_environment, query=query)
    resolved_mode = "fix" if mode == "fix" else "analyze"
    use_auto_build = auto_build if isinstance(auto_build, bool) else (get_config("rag_auto_build") is not False)

    sources = detect_rag_sources(workspace_root=root, custom_paths=custom_paths)
    active_sources = [source for source in sources if source.get("exists") or source.get("kind") == "builtin"]

    all_hits: List[Dict[str, Any]] = []
    for source in active_sources:
        hits = _query_source(source, query, root, max(effective_top_k, 2), int(max_files), bool(use_auto_build))
        for hit in hits:
            updated = dict(hit)
            updated["score"] = _apply_environment_boost(updated, resolved_mode, str(env.get("resolved") or "dev"))
            all_hits.append(updated)

    selected = sorted(_dedupe_hits(all_hits), key=lambda item: float(item.get("score") or 0), reverse=True)[:effective_top_k]

    if not selected:
        return {
            "text": "",
            "citations": [],
            "reason": "no_hits",
            "environment": str(env.get("resolved") or "dev"),
            "requested_environment": str(env.get("requested") or "auto"),
            "environment_reason": str(env.get("reason") or "default-dev"),
            "mode": resolved_mode,
            "sources": sources,
        }

    lines = [f"Codebase context (RAG runtime): mode={resolved_mode}, environment={env.get('resolved')}"]
    lines.append("Use these citations as grounding signals; keep fixes minimal and verifiable.")

    citations: List[Dict[str, Any]] = []
    total = len("\n".join(lines))
    for hit in selected:
        snippet = str(hit.get("text") or "").strip()
        if not snippet:
            continue
        ref = f"{hit.get('filePath')}:{hit.get('startLine')}"
        source_label = f"{hit.get('sourcePlatform')}/{hit.get('sourceId')}"
        block = f"- [{ref}] score={hit.get('score')} source={source_label}\n{snippet}"
        if total + len(block) > effective_max_chars:
            break
        lines.append(block)
        total += len(block)
        citations.append(
            {
                "filePath": hit.get("filePath"),
                "startLine": hit.get("startLine"),
                "endLine": hit.get("endLine"),
                "score": hit.get("score"),
                "sourceId": hit.get("sourceId"),
                "sourcePlatform": hit.get("sourcePlatform"),
                "excerpt": snippet[:300],
            }
        )

    return {
        "text": "\n\n".join(lines),
        "citations": citations,
        "reason": "ok",
        "environment": str(env.get("resolved") or "dev"),
        "requested_environment": str(env.get("requested") or "auto"),
        "environment_reason": str(env.get("reason") or "default-dev"),
        "mode": resolved_mode,
        "sources": sources,
    }


def get_rag_stats(workspace_root: str | None = None) -> Dict[str, Any]:
    root = workspace_root or os.getcwd()
    index = load_rag_index(root)
    sources = detect_rag_sources(root)
    if not index:
        return {"indexed": False, "sources": sources}
    return {
        "indexed": True,
        "generatedAt": index.get("generatedAt"),
        "filesIndexed": index.get("filesIndexed"),
        "chunksIndexed": index.get("chunksIndexed"),
        "sources": sources,
    }
