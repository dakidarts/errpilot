from __future__ import annotations

import json
import os
import random
import re
import select
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

from .config import get_config

MCP_DIR = ".errpilot"
MCP_FILE = "mcp-config.json"
DEFAULT_TIMEOUT_MS = 3500
DEFAULT_MAX_CONTEXT_CHARS = 5000
DEFAULT_MAX_CALLS = 3

BUILTIN_MCP_TEMPLATES: List[Dict[str, Any]] = [
    {
        "id": "builtin-filesystem",
        "name": "Filesystem MCP (Template)",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-filesystem"],
        "tool": "search_files",
        "enabled": False,
        "environment": "dev",
        "modes": ["analyze", "fix"],
        "tags": ["filesystem", "code", "workspace"],
        "summary": "Template server for local workspace file/context retrieval.",
    },
    {
        "id": "builtin-fetch",
        "name": "Fetch MCP (Template)",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-fetch"],
        "tool": "fetch",
        "enabled": False,
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "tags": ["http", "api", "docs"],
        "summary": "Template server for HTTP knowledge/document fetch workflows.",
    },
    {
        "id": "builtin-memory",
        "name": "Memory MCP (Template)",
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-memory"],
        "tool": "search_memory",
        "enabled": False,
        "environment": "prod",
        "modes": ["analyze", "fix"],
        "tags": ["memory", "incident", "history"],
        "summary": "Template server for external memory and runbook retrieval.",
    },
]


def _normalize_environment(value: Any) -> str:
    if isinstance(value, str) and value in {"auto", "dev", "prod"}:
        return value
    return "auto"


def _normalize_mode(value: Any) -> str:
    return "fix" if str(value or "") == "fix" else "analyze"


def _normalize_modes(value: Any) -> List[str]:
    if isinstance(value, list):
        normalized = [_normalize_mode(item) for item in value]
        out: List[str] = []
        for item in normalized:
            if item not in out:
                out.append(item)
        return out
    if isinstance(value, str) and value.strip():
        return [_normalize_mode(value.strip())]
    return []


def _tokenize(text: Any) -> List[str]:
    return [token for token in re.sub(r"[^a-z0-9_\-\s]+", " ", str(text or "").lower()).split() if token]


def _normalize_server(server: Dict[str, Any] | None = None, fallback_id: str = "", default_enabled: bool = True) -> Dict[str, Any]:
    payload = server or {}
    modes = _normalize_modes(payload.get("modes") if isinstance(payload.get("modes"), list) else payload.get("mode"))
    raw_priority = payload.get("priority")
    try:
        priority = float(raw_priority)
    except Exception:
        priority = 0.0

    sid = str(payload.get("id") or payload.get("name") or fallback_id or f"mcp-{int(time.time() * 1000)}-{random.randint(0, 0xFFFF):04x}")
    return {
        "id": sid,
        "name": str(payload.get("name") or payload.get("id") or fallback_id or "mcp-server"),
        "command": str(payload.get("command") or ""),
        "args": [str(item) for item in payload.get("args", [])] if isinstance(payload.get("args"), list) else [],
        "env": payload.get("env") if isinstance(payload.get("env"), dict) else {},
        "cwd": str(payload.get("cwd")) if isinstance(payload.get("cwd"), str) and str(payload.get("cwd") or "").strip() else None,
        "tool": str(payload.get("tool") or "").strip(),
        "enabled": bool(payload.get("enabled")) if isinstance(payload.get("enabled"), bool) else default_enabled,
        "environment": _normalize_environment(payload.get("environment") or "auto"),
        "modes": modes,
        "tags": [str(item) for item in payload.get("tags", [])] if isinstance(payload.get("tags"), list) else [],
        "summary": str(payload.get("summary") or ""),
        "priority": priority,
    }


def mcp_config_path(root_dir: str | Path | None = None) -> Path:
    base = Path(root_dir or Path.cwd()).resolve()
    return base / MCP_DIR / MCP_FILE


def _parse_servers_payload(payload: Any) -> List[Dict[str, Any]]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    if isinstance(payload, dict):
        if isinstance(payload.get("servers"), list):
            return [item for item in payload.get("servers") if isinstance(item, dict)]
        if isinstance(payload.get("mcpServers"), list):
            return [item for item in payload.get("mcpServers") if isinstance(item, dict)]
    return []


def _load_servers_from_json(file_path: Path) -> List[Dict[str, Any]]:
    if not file_path.exists():
        return []
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8"))
    except Exception:
        return []
    servers = _parse_servers_payload(payload)
    out: List[Dict[str, Any]] = []
    for index, server in enumerate(servers, start=1):
        out.append(_normalize_server(server, fallback_id=f"{file_path.name}-{index}"))
    return out


def _read_config_array(key: str) -> List[Dict[str, Any]]:
    value = get_config(key)
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def _build_source_definitions(root_dir: str, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    configured_custom = get_config("mcp_custom_paths")
    configured_custom = configured_custom if isinstance(configured_custom, list) else []
    arg_custom = custom_paths or []
    home = Path.home()

    return [
        {"id": "errpilot-builtin-mcp", "platform": "errpilot", "kind": "builtin", "path": "errpilot://builtin/mcp"},
        {"id": "workspace-mcp", "platform": "workspace", "kind": "json", "path": str(mcp_config_path(root_dir))},
        {"id": "codex-workspace-mcp", "platform": "codex", "kind": "json", "path": str(Path(root_dir) / ".codex" / "mcp.json")},
        {"id": "claude-workspace-mcp", "platform": "claude", "kind": "json", "path": str(Path(root_dir) / ".claude" / "mcp.json")},
        {"id": "vscode-workspace-mcp", "platform": "vscode", "kind": "json", "path": str(Path(root_dir) / ".vscode" / "mcp.json")},
        *[
            {"id": f"custom-mcp-{idx + 1}", "platform": "custom", "kind": "json_or_dir", "path": str(item)}
            for idx, item in enumerate(configured_custom)
        ],
        *[
            {"id": f"arg-custom-mcp-{idx + 1}", "platform": "custom", "kind": "json_or_dir", "path": str(item)}
            for idx, item in enumerate(arg_custom)
        ],
        {"id": "config-mcp-server-configs", "platform": "config", "kind": "config", "path": "config://mcp_server_configs", "config_key": "mcp_server_configs"},
        {"id": "config-mcp-servers-legacy", "platform": "config", "kind": "config", "path": "config://mcp_servers", "config_key": "mcp_servers"},
        {"id": "codex-global-mcp", "platform": "codex", "kind": "json", "path": str(home / ".codex" / "mcp.json")},
        {"id": "claude-global-mcp", "platform": "claude", "kind": "json", "path": str(home / ".claude" / "mcp.json")},
    ]


def _resolve_json_or_dir_source(source: Dict[str, Any], root_dir: str) -> Dict[str, Any]:
    if source.get("kind") != "json_or_dir":
        return source

    target = Path(str(source.get("path") or ""))
    if not target.is_absolute():
        target = Path(root_dir) / target

    try:
        if target.is_dir():
            out = dict(source)
            out["kind"] = "json"
            out["path"] = str(target / MCP_FILE)
            return out
    except Exception:
        pass

    out = dict(source)
    out["kind"] = "json"
    out["path"] = str(target)
    return out


def _read_source_servers(source: Dict[str, Any]) -> List[Dict[str, Any]]:
    kind = str(source.get("kind") or "")
    if kind == "builtin":
        return [_normalize_server(item, fallback_id=f"builtin-{idx + 1}", default_enabled=False) for idx, item in enumerate(BUILTIN_MCP_TEMPLATES)]
    if kind == "config":
        key = str(source.get("config_key") or "")
        rows = _read_config_array(key)
        return [_normalize_server(item, fallback_id=f"{key}-{idx + 1}") for idx, item in enumerate(rows)]
    return _load_servers_from_json(Path(str(source.get("path") or "")))


def _summarize_servers(servers: List[Dict[str, Any]]) -> Dict[str, int]:
    total = len(servers)
    enabled = sum(1 for server in servers if server.get("enabled") is not False)
    callable_count = sum(1 for server in servers if server.get("enabled") is not False and str(server.get("command") or "").strip())
    return {
        "serverCount": total,
        "enabledCount": enabled,
        "callableCount": callable_count,
    }


def detect_mcp_sources(workspace_root: str | None = None, custom_paths: List[str] | None = None) -> List[Dict[str, Any]]:
    root = str(Path(workspace_root or os.getcwd()).resolve())
    sources = [_resolve_json_or_dir_source(item, root) for item in _build_source_definitions(root, custom_paths)]

    out: List[Dict[str, Any]] = []
    for source in sources:
        servers = _read_source_servers(source)
        summary = _summarize_servers(servers)
        kind = str(source.get("kind") or "")
        exists = True if kind in {"builtin", "config"} else Path(str(source.get("path") or "")).exists()
        out.append(
            {
                **source,
                "exists": exists,
                **summary,
                "servers": [
                    {
                        "id": server.get("id"),
                        "name": server.get("name"),
                        "command": server.get("command"),
                        "enabled": server.get("enabled"),
                        "environment": server.get("environment"),
                        "modes": server.get("modes") or [],
                        "tool": server.get("tool"),
                    }
                    for server in servers
                ],
            }
        )
    return out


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


def infer_mcp_environment(requested_environment: str = "auto", query: str = "") -> Dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}
    inferred = _infer_from_runtime(query)
    return {
        "requested": "auto",
        "resolved": str(inferred.get("environment") or "dev"),
        "reason": str(inferred.get("reason") or "default-dev"),
    }


def _score_server(server: Dict[str, Any], query: str, mode: str, environment: str) -> float:
    score = float(server.get("priority") or 0.0) * 0.1

    server_env = str(server.get("environment") or "auto")
    if server_env and server_env != "auto":
        score += 2.5 if server_env == environment else -1.2

    server_modes = server.get("modes") if isinstance(server.get("modes"), list) else []
    if server_modes:
        score += 1.5 if mode in server_modes else -0.8

    query_tokens = set(_tokenize(query))
    if query_tokens:
        fields = " ".join(
            [
                str(server.get("name") or ""),
                str(server.get("tool") or ""),
                str(server.get("summary") or ""),
                *[str(tag) for tag in (server.get("tags") or [])],
            ]
        )
        overlap = sum(1 for token in _tokenize(fields) if token in query_tokens)
        score += overlap * 0.35

    if str(server.get("command") or "").strip():
        score += 0.8

    return round(score, 4)


def _dedupe_servers(servers: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for server in servers:
        key = f"{server.get('id')}:{server.get('command')}:{' '.join([str(x) for x in (server.get('args') or [])])}"
        if key in seen:
            continue
        seen.add(key)
        out.append(server)
    return out


def _gather_servers_from_sources(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for source in sources:
        kind = str(source.get("kind") or "")
        if not source.get("exists") and kind not in {"builtin", "config"}:
            continue
        servers = _read_source_servers(source)
        for server in servers:
            enriched = dict(server)
            enriched["sourceId"] = source.get("id")
            enriched["sourcePlatform"] = source.get("platform")
            enriched["sourceKind"] = source.get("kind")
            enriched["sourcePath"] = source.get("path")
            out.append(enriched)
    return out


def get_mcp_servers(
    query: str = "",
    workspace_root: str | None = None,
    mode: str = "analyze",
    environment: str | None = None,
    custom_paths: List[str] | None = None,
    max_calls: int | None = None,
    servers: List[Dict[str, Any]] | None = None,
) -> List[Dict[str, Any]]:
    root = str(Path(workspace_root or os.getcwd()).resolve())
    runtime_mode = _normalize_mode(mode)
    env_info = infer_mcp_environment(
        requested_environment=environment if isinstance(environment, str) else str(get_config("mcp_environment") or "auto"),
        query=query,
    )

    max_raw = max_calls if max_calls is not None else get_config("mcp_max_calls")
    try:
        effective_max_calls = int(max_raw if max_raw is not None else DEFAULT_MAX_CALLS)
    except Exception:
        effective_max_calls = DEFAULT_MAX_CALLS
    effective_max_calls = max(1, min(12, effective_max_calls))

    if isinstance(servers, list) and servers:
        base = [_normalize_server(item, fallback_id=f"option-mcp-{idx + 1}") for idx, item in enumerate(servers)]
        collected = []
        for item in base:
            enriched = dict(item)
            enriched["sourceId"] = "options-mcp"
            enriched["sourcePlatform"] = "options"
            enriched["sourceKind"] = "config"
            enriched["sourcePath"] = "options://mcpServers"
            collected.append(enriched)
    else:
        sources = detect_mcp_sources(root, custom_paths)
        collected = _gather_servers_from_sources(sources)

    ranked: List[Dict[str, Any]] = []
    for server in _dedupe_servers(collected):
        if server.get("enabled") is False:
            continue
        if not str(server.get("command") or "").strip():
            continue
        scored = dict(server)
        scored["score"] = _score_server(scored, query, runtime_mode, str(env_info.get("resolved") or "dev"))
        ranked.append(scored)

    ranked.sort(key=lambda item: (float(item.get("score") or 0), str(item.get("name") or "")), reverse=True)
    return ranked[:effective_max_calls]


def _pick_tool_name(tool_list: List[Dict[str, Any]], preferred: str = "") -> str:
    if not tool_list:
        return ""
    if preferred and any(str(tool.get("name") or "") == preferred for tool in tool_list):
        return preferred

    def _tool_score(name: str) -> int:
        value = 0
        if re.search(r"context|search|query|retrieve|knowledge|diagnose", name, re.I):
            value += 3
        if re.search(r"repo|code|workspace|docs|runbook", name, re.I):
            value += 2
        if re.search(r"read|fetch|find|lookup", name, re.I):
            value += 1
        return value

    names = [str(tool.get("name") or "") for tool in tool_list if str(tool.get("name") or "")]
    if not names:
        return ""
    names.sort(key=lambda name: _tool_score(name), reverse=True)
    return names[0]


def _encode_message(payload: Dict[str, Any]) -> bytes:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    header = f"Content-Length: {len(body)}\r\n\r\n".encode("utf-8")
    return header + body


def _read_with_timeout(stream: Any, timeout_sec: float) -> bytes:
    fd = stream.fileno()
    if os.name == "nt":
        # Windows: select.select() only accepts sockets, so pipes would crash.
        # Poll the pipe from a short-lived reader thread instead.
        box: Dict[str, Any] = {}

        def _reader() -> None:
            try:
                box["chunk"] = os.read(fd, 8192)
            except BaseException as exc:  # noqa: BLE001 - surfaced to caller
                box["error"] = exc

        thread = threading.Thread(target=_reader, daemon=True)
        thread.start()
        thread.join(max(0.0, timeout_sec))
        if thread.is_alive():
            raise TimeoutError("Timed out while waiting for MCP output")
        if "error" in box:
            raise box["error"]
        chunk = box.get("chunk", b"")
        if not chunk:
            raise RuntimeError("MCP server closed stdout")
        return chunk

    ready, _, _ = select.select([fd], [], [], max(0.0, timeout_sec))
    if not ready:
        raise TimeoutError("Timed out while waiting for MCP output")
    chunk = os.read(fd, 8192)
    if not chunk:
        raise RuntimeError("MCP server closed stdout")
    return chunk


def _read_jsonrpc_message(stream: Any, buffer: bytes, timeout_sec: float, state: Dict[str, Any] | None = None) -> Tuple[Dict[str, Any], bytes]:
    deadline = time.monotonic() + max(0.1, timeout_sec)
    data = buffer

    while b"\r\n\r\n" not in data:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            if state is not None:
                state["buffer"] = data
            raise TimeoutError("Timed out waiting for MCP frame header")
        data += _read_with_timeout(stream, remaining)

    header_end = data.find(b"\r\n\r\n")
    header = data[:header_end].decode("utf-8", errors="replace")
    match = re.search(r"Content-Length:\s*(\d+)", header, re.I)
    if not match:
        raise RuntimeError("Missing Content-Length in MCP response")
    length = int(match.group(1))
    frame_start = header_end + 4

    while len(data) < frame_start + length:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            if state is not None:
                state["buffer"] = data
            raise TimeoutError("Timed out waiting for MCP frame body")
        data += _read_with_timeout(stream, remaining)

    payload = data[frame_start : frame_start + length]
    rest = data[frame_start + length :]
    try:
        parsed = json.loads(payload.decode("utf-8", errors="replace"))
    except Exception as exc:
        raise RuntimeError(f"Malformed MCP JSON frame: {exc}") from exc
    if not isinstance(parsed, dict):
        raise RuntimeError("MCP JSON frame is not an object")
    return parsed, rest


def _request_jsonrpc(
    proc: subprocess.Popen,
    state: Dict[str, Any],
    method: str,
    params: Dict[str, Any],
    timeout_sec: float,
) -> Dict[str, Any]:
    req_id = int(state.get("next_id") or 1)
    state["next_id"] = req_id + 1
    try:
        proc.stdin.write(_encode_message({"jsonrpc": "2.0", "id": req_id, "method": method, "params": params}))
        proc.stdin.flush()
    except Exception as exc:
        raise RuntimeError(f"Failed to write MCP request: {exc}") from exc

    deadline = time.monotonic() + max(0.2, timeout_sec)
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError(f"MCP request timed out: {method}")
        msg, state["buffer"] = _read_jsonrpc_message(proc.stdout, state.get("buffer", b""), remaining, state=state)
        if msg.get("id") != req_id:
            continue
        if isinstance(msg.get("error"), dict):
            message = str(msg.get("error", {}).get("message") or "Unknown MCP error")
            raise RuntimeError(message)
        result = msg.get("result")
        return result if isinstance(result, dict) else {}


def _notify_jsonrpc(proc: subprocess.Popen, method: str, params: Dict[str, Any]) -> None:
    try:
        proc.stdin.write(_encode_message({"jsonrpc": "2.0", "method": method, "params": params}))
        proc.stdin.flush()
    except Exception:
        pass


def _call_mcp_server(server: Dict[str, Any], query: str, timeout_ms: int = DEFAULT_TIMEOUT_MS, cwd: str | None = None) -> Dict[str, Any]:
    import threading

    command = str(server.get("command") or "").strip()
    if not command:
        return {"ok": False, "server": server.get("name") or server.get("id") or "mcp-server", "error": "Missing server command."}

    args = [str(item) for item in (server.get("args") or [])]
    run_cwd = str(server.get("cwd") or cwd or os.getcwd())
    timeout_sec = max(0.1, float(timeout_ms) / 1000.0)
    merged_env = os.environ.copy()
    extra_env = server.get("env") if isinstance(server.get("env"), dict) else {}
    for key, value in extra_env.items():
        merged_env[str(key)] = str(value)

    try:
        proc = subprocess.Popen(
            [command, *args],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=run_cwd,
            env=merged_env,
        )
    except Exception as exc:
        return {"ok": False, "server": server.get("name") or server.get("id") or "mcp-server", "error": str(exc)}

    state: Dict[str, Any] = {"next_id": 1, "buffer": b""}
    stderr_chunks: List[str] = []
    stderr_lock = threading.Lock()
    settled = False

    def _drain_stderr() -> None:
        try:
            while True:
                chunk = proc.stderr.read(4096)
                if not chunk:
                    break
                decoded = chunk.decode("utf-8", errors="replace")
                with stderr_lock:
                    total = sum(len(c) for c in stderr_chunks) + len(decoded)
                    if total <= 8192:
                        stderr_chunks.append(decoded)
        except Exception:
            pass

    stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
    stderr_thread.start()

    def _finish() -> None:
        nonlocal settled
        if settled:
            return
        settled = True
        try:
            proc.stdin.close()
        except Exception:
            pass
        try:
            proc.terminate()
        except Exception:
            pass
        try:
            proc.wait(timeout=1)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass

    def _force_kill_later() -> None:
        try:
            proc.kill()
        except Exception:
            pass

    force_kill_timer = threading.Timer(1.0, _force_kill_later)
    force_kill_timer.daemon = True

    try:
        _request_jsonrpc(
            proc,
            state,
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "clientInfo": {"name": "errpilot", "version": "1.0.0"},
                "capabilities": {},
            },
            timeout_sec,
        )
        _notify_jsonrpc(proc, "notifications/initialized", {})

        tools_result = _request_jsonrpc(proc, state, "tools/list", {}, timeout_sec)
        tools = tools_result.get("tools") if isinstance(tools_result.get("tools"), list) else []
        tool_name = _pick_tool_name([item for item in tools if isinstance(item, dict)], str(server.get("tool") or ""))
        if not tool_name:
            _finish()
            force_kill_timer.cancel()
            stderr_thread.join(timeout=2)
            with stderr_lock:
                stderr_output = "".join(stderr_chunks).strip()
            return {
                "ok": False,
                "server": server.get("name") or server.get("id") or "mcp-server",
                "error": stderr_output or "No callable MCP tools found.",
            }

        call_result = _request_jsonrpc(
            proc,
            state,
            "tools/call",
            {
                "name": tool_name,
                "arguments": {
                    "query": query,
                    "error": query,
                    "cwd": run_cwd,
                },
            },
            timeout_sec,
        )

        content = call_result.get("content") if isinstance(call_result.get("content"), list) else []
        text_parts: List[str] = []
        for part in content:
            if isinstance(part, dict) and isinstance(part.get("text"), str):
                text_parts.append(str(part.get("text") or "").strip())
        structured = call_result.get("structuredContent")
        if not text_parts and isinstance(structured, dict):
            text_parts.append(json.dumps(structured))

        _finish()
        force_kill_timer.cancel()
        stderr_thread.join(timeout=2)
        with stderr_lock:
            stderr_output = "".join(stderr_chunks).strip()

        exit_code = proc.poll()
        if exit_code is not None and exit_code != 0 and stderr_output:
            return {
                "ok": False,
                "server": server.get("name") or server.get("id") or "mcp-server",
                "error": stderr_output or f"Exited with code {exit_code}",
            }

        return {
            "ok": True,
            "server": server.get("name") or server.get("id") or "mcp-server",
            "tool": tool_name,
            "text": "\n".join(text_parts).strip(),
        }
    except Exception as exc:
        _finish()
        force_kill_timer.cancel()
        stderr_thread.join(timeout=2)
        with stderr_lock:
            stderr_output = "".join(stderr_chunks).strip()
        return {
            "ok": False,
            "server": server.get("name") or server.get("id") or "mcp-server",
            "error": stderr_output or str(exc),
        }
    finally:
        _finish()
        force_kill_timer.cancel()


def _trim_context(text: str, max_chars: int) -> str:
    if not text:
        return ""
    if len(text) <= max_chars:
        return text
    return f"{text[: max_chars - 28].rstrip()}\n[mcp-context-truncated]"


def _build_mcp_prompt_context(mode: str, environment: str, calls: List[Dict[str, Any]], sources: List[Dict[str, Any]]) -> str:
    if not calls:
        return ""
    lines: List[str] = []
    lines.append(f"ErrPilot MCP runtime: mode={mode}, environment={environment}")
    active_sources = [source for source in sources if int(source.get("callableCount") or 0) > 0]
    if active_sources:
        lines.append("Detected MCP sources:")
        for source in active_sources[:10]:
            lines.append(f"- {source.get('platform')}: {source.get('path')} ({source.get('callableCount', 0)} callable)")
    lines.append("MCP call results:")
    for call in calls:
        lines.append(
            f"- {call.get('server')}#{call.get('tool')} [{call.get('sourcePlatform', 'unknown')}/{call.get('sourceId', 'unknown')}]"
        )
        if call.get("text"):
            lines.append(str(call.get("text") or ""))
    return "\n\n".join(lines)


def build_mcp_context(
    query: str,
    workspace_root: str | None = None,
    enabled: bool | None = None,
    mode: str = "analyze",
    environment: str | None = None,
    custom_paths: List[str] | None = None,
    timeout_ms: int | None = None,
    max_context_chars: int | None = None,
    max_calls: int | None = None,
    servers: List[Dict[str, Any]] | None = None,
) -> Dict[str, Any]:
    root = str(Path(workspace_root or os.getcwd()).resolve())
    runtime_mode = _normalize_mode(mode)
    text = str(query or "").strip()
    sources = detect_mcp_sources(root, custom_paths)

    if enabled is None:
        cfg_enabled = get_config("mcp_enabled")
        enabled = bool(cfg_enabled) if isinstance(cfg_enabled, bool) else False

    if not enabled:
        return {
            "enabled": False,
            "mode": runtime_mode,
            "reason": "disabled",
            "text": "",
            "calls": [],
            "errors": [],
            "sources": sources,
            "selected_servers": [],
        }

    if not text:
        return {
            "enabled": True,
            "mode": runtime_mode,
            "reason": "empty-query",
            "text": "",
            "calls": [],
            "errors": [],
            "sources": sources,
            "selected_servers": [],
        }

    env_info = infer_mcp_environment(
        requested_environment=environment if isinstance(environment, str) else str(get_config("mcp_environment") or "auto"),
        query=text,
    )

    timeout_raw = timeout_ms if timeout_ms is not None else get_config("mcp_timeout_ms")
    max_chars_raw = max_context_chars if max_context_chars is not None else get_config("mcp_max_context_chars")
    max_calls_raw = max_calls if max_calls is not None else get_config("mcp_max_calls")

    try:
        effective_timeout = int(timeout_raw if timeout_raw is not None else DEFAULT_TIMEOUT_MS)
    except Exception:
        effective_timeout = DEFAULT_TIMEOUT_MS
    try:
        effective_max_chars = int(max_chars_raw if max_chars_raw is not None else DEFAULT_MAX_CONTEXT_CHARS)
    except Exception:
        effective_max_chars = DEFAULT_MAX_CONTEXT_CHARS
    try:
        effective_max_calls = int(max_calls_raw if max_calls_raw is not None else DEFAULT_MAX_CALLS)
    except Exception:
        effective_max_calls = DEFAULT_MAX_CALLS

    effective_timeout = max(100, effective_timeout)
    effective_max_chars = max(200, effective_max_chars)
    effective_max_calls = max(1, min(12, effective_max_calls))

    selected_servers = get_mcp_servers(
        query=text,
        workspace_root=root,
        mode=runtime_mode,
        environment=str(env_info.get("resolved") or "dev"),
        custom_paths=custom_paths,
        max_calls=effective_max_calls,
        servers=servers,
    )

    if not selected_servers:
        return {
            "enabled": True,
            "mode": runtime_mode,
            "environment": env_info.get("resolved"),
            "requested_environment": env_info.get("requested"),
            "environment_reason": env_info.get("reason"),
            "reason": "no-active-servers",
            "text": "",
            "calls": [],
            "errors": [],
            "sources": sources,
            "selected_servers": [],
        }

    calls: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    for server in selected_servers:
        result = _call_mcp_server(server, text, timeout_ms=effective_timeout, cwd=root)
        if not result.get("ok"):
            errors.append(
                {
                    "server": server.get("name"),
                    "sourceId": server.get("sourceId"),
                    "sourcePlatform": server.get("sourcePlatform"),
                    "error": result.get("error"),
                }
            )
            continue
        calls.append(
            {
                "server": server.get("name"),
                "tool": result.get("tool") or server.get("tool") or "",
                "text": result.get("text") or "",
                "chars": len(str(result.get("text") or "")),
                "sourceId": server.get("sourceId"),
                "sourcePlatform": server.get("sourcePlatform"),
                "sourcePath": server.get("sourcePath"),
                "sourceKind": server.get("sourceKind"),
                "score": server.get("score"),
            }
        )

    prompt = _build_mcp_prompt_context(runtime_mode, str(env_info.get("resolved") or "dev"), calls, sources)

    return {
        "enabled": True,
        "mode": runtime_mode,
        "environment": env_info.get("resolved"),
        "requested_environment": env_info.get("requested"),
        "environment_reason": env_info.get("reason"),
        "reason": "ok" if calls else "no-successful-calls",
        "text": _trim_context(prompt, effective_max_chars),
        "calls": calls,
        "errors": errors,
        "sources": sources,
        "selected_servers": selected_servers,
    }


def probe_mcp_server(server_config: Dict[str, Any], query: str = "MCP health check from ErrPilot.", timeout_ms: int = DEFAULT_TIMEOUT_MS, cwd: str | None = None) -> Dict[str, Any]:
    server = _normalize_server(server_config)
    return _call_mcp_server(server, query, timeout_ms=timeout_ms, cwd=cwd)
