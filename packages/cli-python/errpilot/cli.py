from __future__ import annotations

import json
import hashlib
import os
import platform
import signal
import subprocess
import sys
import tempfile
import threading
import time
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Optional, get_args, get_origin

if os.name != "nt":
    # Standard Unix CLI hygiene: die silently (exit 141) when the downstream
    # pipe closes early (e.g. `errpilot ... | head -5`) instead of printing a
    # BrokenPipeError traceback.
    try:
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    except (ValueError, OSError):
        pass


def _normalize_diff_body(section: str) -> str:
    """Remove a display wrapper without destroying diff whitespace.

    A blank context line is encoded as a single space. Using ``strip()`` drops
    it and corrupts the final hunk (git reports "corrupt patch").
    """
    lines = str(section or "").split("\n")
    while lines and lines[0] == "":
        lines.pop(0)
    if lines and not re.match(r"^(diff --git|index |--- |\+\+\+ |@@ )", lines[0]):
        lines.pop(0)
    while lines and lines[0] == "":
        lines.pop(0)
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def _redact_cli_output(text: str, enabled: bool = True, emails: bool = False) -> str:
    if enabled is False:
        return text
    return str(redact_text(str(text), redact_emails=bool(emails), record=False).get("redacted") or "")


def _write_temp_patch(diff_body: str) -> Path:
    """Write a diff to a secure, unpredictable temp file (no /tmp symlink attacks)."""
    body = str(diff_body or "")
    if not body.endswith("\n"):
        body += "\n"
    fd, tmp_path = tempfile.mkstemp(prefix="errpilot-patch-", suffix=".patch")
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(body)
    return Path(tmp_path)

import typer
import typer.main
from rich.progress import Progress, SpinnerColumn, TextColumn, TimeElapsedColumn
from rich.table import Table
from rich.console import Console
from rich.text import Text
from rich import box


def _run_validation_command(
    command: str,
    *,
    cwd: Optional[Path] = None,
    timeout_sec: Optional[float] = None,
) -> subprocess.CompletedProcess:
    """Run a user-supplied test/validate command with a hard timeout.

    Timeout is enforced at the process-group level so child processes cannot
    outlive the deadline; output decoding tolerates non-UTF-8 bytes.
    """
    effective_timeout = float(timeout_sec or get_config("patch_preview_verify_timeout", 300) or 300)
    try:
        return subprocess.run(
            command,
            shell=True,
            cwd=str(cwd) if cwd else None,
            capture_output=True,
            text=True,
            errors="replace",
            timeout=effective_timeout,
        )
    except subprocess.TimeoutExpired as exc:
        try:
            if exc.stdout is not None:
                exc.stdout = exc.stdout.decode("utf-8", "replace") if isinstance(exc.stdout, bytes) else exc.stdout
            if exc.stderr is not None:
                exc.stderr = exc.stderr.decode("utf-8", "replace") if isinstance(exc.stderr, bytes) else exc.stderr
        except Exception:
            pass
        raise

from .cache import clear_cache, get_cache_observability, clear_cache_history
from .config import DEFAULTS, get_config, set_config, get_all_config, reset_config, parse_boolean_like
from .context import (
    build_context,
    discover_project_files,
    get_context_observability,
    clear_context_history,
)
from .engine import analyze_error_detailed, analyze_fix_detailed, resolve_provider_config
from .detector import detect_language
from .fix import build_fix_context
from .formatter import render_output, render_error, format_response, parse_structured_response, get_theme, render_banner, get_available_themes, THEMES, format_debug
from .ci import extract_location, build_annotation, resolve_ci_adapter, detect_ci_runtime, build_ci_runtime_status_line
from .metrics import get_provider_metrics, get_observability_metrics, clear_metrics
from .confidence_calibration import get_confidence_observability, clear_confidence_history, record_fix_outcome
from .triage import get_triage_observability, clear_triage_history
from .telemetry import get_telemetry_observability, clear_telemetry_history
from .summary import summarize_analyses, get_summary_observability, clear_summary_history
from .incident import (
    load_incident_input,
    build_failing_test_first_prompt,
    record_incident_event,
    get_incident_observability,
    clear_incident_history,
)
from .diff_intel import build_diff_intelligence, format_diff_intelligence_report, stream_diff_commentary
from . import __version__
from .providers import (
    list_providers,
    get_model_discovery_message,
    list_models_openai_compat,
    list_models_ollama,
    list_models_lmstudio,
    probe_openai_compat_detail,
    probe_anthropic_detail,
    probe_google_detail,
    probe_ollama_detail,
    probe_lmstudio_detail,
    probe_ollama,
    probe_lmstudio,
)
from .batch import extract_batch_from_inputs, get_batch_observability, clear_batch_history
from .plugins import list_plugins, get_plugin_observability, clear_plugin_history
from .prompt import (
    list_prompt_template_meta,
    get_prompt_template,
    get_prompts_dir,
    get_prompt_cache_info,
    clear_prompt_cache_file,
    rebuild_prompt_cache,
    detect_prompt_sources,
    get_prompt_stats,
)
from .rollback import (
    extract_diff_paths,
    capture_snapshot,
    restore_snapshot,
    get_rollback_observability,
    clear_rollback_history,
)
from .pilot import (
    get_pilot_state,
    set_pilot_state,
    ingest_runtime_text,
    ingest_runtime_events,
    analyze_runtime_text,
    get_runtime_events,
    get_last_runtime_event,
    get_runtime_cluster_stats,
    get_known_fingerprint_set,
    build_runtime_fingerprint,
    build_semantic_cluster_key,
    infer_runtime_insight,
    stop_pid,
)
from .runtime_intel import (
    compute_runtime_slo_signal,
    compute_incident_impact_score,
    build_memory_recommendations,
    compute_runtime_intel_snapshot,
)
from .memory import (
    detect_memory_sources,
    search_similar_fixes,
    team_memory_stats,
    record_team_memory_entry,
)
from .skills import detect_skill_sources
from .rag import build_rag_index, query_rag_index, get_rag_stats, detect_rag_sources
from .mcp import detect_mcp_sources, get_mcp_servers, probe_mcp_server
from .syntax_checkers import probe_syntax_checker_commands
from .eval_bench import run_eval_bench, parse_variant_spec, list_eval_reports, load_eval_report
from .redact import get_redact_observability, clear_redact_history, redact_text

class ErrpilotTyper(typer.Typer):
    """Typer app that gives every command the conventional -h/--help pair.

    Typer/Click only apply ``context_settings`` to the app itself, so commands
    registered on a plain Typer instance reject ``-h`` even when the root app
    advertises it. Inject the setting for commands and callbacks here.
    """

    @staticmethod
    def _with_help_settings(kwargs: dict[str, Any]) -> dict[str, Any]:
        settings = dict(kwargs.get("context_settings") or {})
        settings.setdefault("help_option_names", ["-h", "--help"])
        kwargs["context_settings"] = settings
        return kwargs

    def command(self, *args: Any, **kwargs: Any):  # type: ignore[override]
        return super().command(*args, **self._with_help_settings(kwargs))

    def callback(self, *args: Any, **kwargs: Any):  # type: ignore[override]
        return super().callback(*args, **self._with_help_settings(kwargs))




_HELP = {"help_option_names": ["-h", "--help"]}

app = ErrpilotTyper(
    add_completion=False,
    context_settings={**_HELP, "allow_extra_args": True},
    help="Self-healing runtime incident responder with autonomous analysis and guarded fixes.",
    epilog="Example: errpilot check build.log --severity critical",
)
config_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
providers_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
cache_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
themes_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
plugins_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
fix_app = ErrpilotTyper(add_completion=False, invoke_without_command=True, context_settings=_HELP)
prompts_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
prompts_cache_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
pilot_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
memory_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
patch_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
skills_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
rag_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
mcp_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
intel_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)
eval_app = ErrpilotTyper(add_completion=False, context_settings=_HELP)

app.add_typer(config_app, name="config")
app.add_typer(providers_app, name="providers")
app.add_typer(cache_app, name="cache")
app.add_typer(themes_app, name="themes")
app.add_typer(plugins_app, name="plugins")
app.add_typer(fix_app, name="fix")
app.add_typer(prompts_app, name="prompts")
prompts_app.add_typer(prompts_cache_app, name="cache")
app.add_typer(pilot_app, name="pilot")
app.add_typer(memory_app, name="memory")
app.add_typer(patch_app, name="patch")
app.add_typer(skills_app, name="skills")
app.add_typer(rag_app, name="rag")
app.add_typer(mcp_app, name="mcp")
app.add_typer(intel_app, name="intel")
app.add_typer(eval_app, name="eval")


def read_stdin() -> str:
    if sys.stdin.isatty():
        return ""
    return sys.stdin.read()


def _parse_csv_or_json_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return []
        if raw.startswith("[") and raw.endswith("]"):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            except Exception:
                pass
        return [part.strip() for part in re.split(r"[,\n]", raw) if part.strip()]
    return []


def _normalize_optional_bool(value: Any, default: bool = True) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"1", "true", "yes", "on"}:
            return True
        if normalized in {"0", "false", "no", "off"}:
            return False
    return default


def should_render_banner(json_out: bool, raw: bool, compact: bool = False) -> bool:
    if json_out or raw:
        return False
    if compact:
        return False
    if "--help" in sys.argv or "-h" in sys.argv:
        return False
    if bool((detect_ci_runtime() or {}).get("isCi")):
        return False
    return True


def should_animate(json_out: bool, raw: bool, compact: bool) -> bool:
    if json_out or raw or compact:
        return False
    if bool((detect_ci_runtime() or {}).get("isCi")):
        return False
    return sys.stdout.isatty()


def resolve_ci_mode(ci_enabled: bool, ci_provider: str = "auto") -> dict[str, Any]:
    return resolve_ci_adapter(enabled=bool(ci_enabled), requested_provider=ci_provider)


def render_default_intro() -> None:
    custom_themes, custom_only = get_theme_config()
    render_banner(get_config("theme"), __version__, custom_themes, custom_only)
    view = Console()
    title = Text("  ✦ ErrPilot", style="bold white")
    title.append(" — Self-Healing Runtime Incident Responder", style="dim")
    view.print("")
    view.print(title)
    view.print("")
    view.print("  Usage:", style="white")
    view.print("    errpilot \"TypeError: unsupported operand type(s)\"", style="cyan")
    view.print("    python app.py 2>&1 | errpilot", style="cyan")
    view.print("    errpilot run python app.py", style="cyan")
    view.print("    errpilot check build.log --severity critical", style="cyan")
    view.print("")
    view.print("  Run errpilot --help or errpilot -h for more options", style="dim")
    view.print("")


def render_root_help() -> None:
    view = Console()
    custom_themes, custom_only = get_theme_config()
    palette = get_theme(get_config("theme"), custom_themes, custom_only)
    commands = [
        ("analyze [error]", "Analyze a runtime error message (or piped input)"),
        ("fix [OPTIONS] [LOG_FILE]", "Generate patched code and diff from an error log or project context"),
        ("run <command...>", "Execute a command and analyze any errors"),
        ("diagnose", "Run a quick environment and provider diagnostic"),
        ("quickstart", "Run self-diagnostic and sample analysis"),
        ("batch <inputs...>", "Analyze many errors from log files and summarize"),
        ("batch-stats", "Inspect and manage batch extraction observability history"),
        ("cache-stats", "Inspect and manage cache observability history"),
        ("context", "Inspect and manage context builder observability history"),
        ("redact", "Inspect and manage redaction observability history"),
        ("check <inputs...>", "CI guardrails: fail if critical errors remain"),
        ("attach", "Auto-attach to a running workspace process and analyze incidents"),
        ("tail [source]", "Show recent runtime failures from pilot store or ingest a log source"),
        ("explain [target]", "Explain the last runtime error (or event id) with fix guidance"),
        ("incident <input>", "Ingest incident payload/log and generate reproducible failing-test-first plan"),
        ("incident-stats", "Inspect and manage incident observability history"),
        ("timeline <incidentId>", "Show incident timeline with spikes and blast radius"),
        ("share <incidentId>", "Export redacted incident report + fix plan"),
        ("ci-check <inputs...>", "Runtime-aware CI check for recurring incident patterns"),
        ("intel", "Runtime intelligence snapshots (SLO, impact, memory recommendations)"),
        ("eval", "Run regression bench over golden corpus"),
        ("diff-intel [diff_file]", "Analyze a unified diff for risk hotspots and hunk-level intelligence"),
        ("metrics", "Show local provider/cache observability metrics"),
        ("summary", "Inspect and manage batch summary observability history"),
        ("telemetry", "Inspect and manage telemetry delivery observability history"),
        ("confidence", "Inspect and manage confidence calibration history"),
        ("triage", "Inspect and manage multi-agent triage observability history"),
        ("plugins-stats", "Inspect and manage plugin runtime observability history"),
        ("rollback", "Inspect and manage rollback snapshot/restore observability history"),
        ("config", "Manage ErrPilot configuration"),
        ("mcp", "Manage MCP server adapters and probing"),
        ("providers", "List and inspect supported providers"),
        ("cache", "Manage response cache"),
        ("themes", "Manage color themes"),
        ("plugins", "List available language plugins"),
        ("prompts", "List and inspect prompt templates"),
        ("rag", "Build and query local RAG adapters/indexes"),
        ("pilot", "Runtime pilot mode for production-like error ingestion and triage"),
        ("memory", "Team fix memory store and retrieval"),
        ("patch", "Patch workflows for incident-driven preview and risk planning"),
        ("skills", "Inspect builtin and discovered skills adapters"),
    ]
    view.print("")
    view.print(Text(" Usage: errpilot [options] [command] [error...]", style=palette["primary"]))
    view.print("")
    view.print(Text("  ✧ Your self-healing runtime incident responder.", style=palette["accent"]))
    view.print(Text("  Pipe runtime signals or pass errors for autonomous triage and guarded fixes.", style=palette["muted"]))
    view.print("")

    option_table = Table(
        show_header=False,
        box=box.ROUNDED,
        border_style=palette["accent"],
        pad_edge=True,
        expand=True,
    )
    option_table.add_column("option", style=palette["primary"], no_wrap=True, width=44)
    option_table.add_column("description", style=palette["muted"])
    provider_ids = ", ".join(preset.id for preset in list_providers())
    option_table.add_row("-p, --provider <provider>", f"LLM provider ({provider_ids})")
    option_table.add_row("-m, --model <model>", "LLM model name")
    option_table.add_row("--api-key <key>", "Override API key for the selected provider")
    option_table.add_row("--base-url <url>", "Override API base URL for the selected provider")
    option_table.add_row("--provider-fallbacks <providers>", "Ordered fallback providers to try if primary fails (CSV or JSON list)")
    option_table.add_row("--provider-auto-fallback/--no-provider-auto-fallback", "Enable or disable automatic provider fallback chain")
    option_table.add_row("--security", "Focus on defensive security hardening")
    option_table.add_row("-v, --version", "output the version number")
    option_table.add_row("--quickstart", "Run self-diagnostic and sample analysis")
    option_table.add_row("--context <path...>", "Extra file(s) or project root for context")
    option_table.add_row("--prompt <name>", "Force a prompt template name")
    option_table.add_row("--prompt-top-k <n>", "Number of runtime prompt templates to include")
    option_table.add_row("--prompt-max-chars <n>", "Maximum runtime prompt context characters")
    option_table.add_row("--prompt-env <auto|dev|prod>", "Prompt environment mode (auto infers runtime context)")
    option_table.add_row("--prompt-custom-paths <path...>", "Additional prompt template paths")
    option_table.add_row("--mcp/--no-mcp", "Enable or disable MCP runtime context")
    option_table.add_row("--mcp-timeout-ms <ms>", "MCP call timeout in milliseconds")
    option_table.add_row("--mcp-max-context-chars <n>", "Maximum MCP context characters")
    option_table.add_row("--mcp-max-calls <n>", "Maximum MCP server calls per run")
    option_table.add_row("--mcp-env <auto|dev|prod>", "MCP environment mode (auto infers runtime context)")
    option_table.add_row("--mcp-custom-paths <path...>", "Additional MCP adapter paths")
    option_table.add_row("--rag", "Enable local RAG context from indexed docs/code")
    option_table.add_row("--rag-top-k <n>", "Number of RAG citations to include")
    option_table.add_row("--rag-max-chars <n>", "Maximum RAG context characters")
    option_table.add_row("--rag-env <auto|dev|prod>", "RAG environment mode (auto infers runtime context)")
    option_table.add_row("--multi-agent", "Enable parallel triage lanes with consensus merge")
    option_table.add_row("--triage-env <auto|dev|prod>", "Triage environment mode (auto infers runtime context)")
    option_table.add_row("--triage-profile <auto|lean|standard|deep>", "Triage profile for lane depth and strictness")
    option_table.add_row("--telemetry/--no-telemetry", "Enable or disable telemetry dispatch")
    option_table.add_row("--telemetry-endpoint <url>", "Telemetry endpoint override")
    option_table.add_row("--telemetry-env <auto|dev|prod>", "Telemetry environment mode (auto infers runtime context)")
    option_table.add_row("--telemetry-timeout-ms <ms>", "Telemetry timeout in milliseconds")
    option_table.add_row("--telemetry-sample-rate <n>", "Telemetry sample rate (0-1)")
    option_table.add_row("--telemetry-max-payload-bytes <n>", "Telemetry max payload bytes")
    option_table.add_row("--no-calibrate-confidence", "Disable historical confidence calibration")
    option_table.add_row("--skills/--no-skills", "Enable or disable skills runtime context")
    option_table.add_row("--skills-env <auto|dev|prod>", "Force skills environment or infer automatically")
    option_table.add_row("--memory/--no-memory", "Enable or disable memory runtime context")
    option_table.add_row("--memory-top-k <n>", "Number of memory matches to include")
    option_table.add_row("--memory-max-chars <n>", "Maximum memory context characters")
    option_table.add_row("--memory-env <auto|dev|prod>", "Force memory environment or infer automatically")
    option_table.add_row("--context-lines <n>", "Max lines per snippet for context")
    option_table.add_row("--context-max-files <n>", "Max files to include for context")
    option_table.add_row("--context-max-bytes <bytes>", "Max file size (bytes) for full context")
    option_table.add_row("--json", "Output structured JSON")
    option_table.add_row("--raw", "Output raw LLM response without formatting")
    option_table.add_row("--no-cache", "Disable response cache")
    option_table.add_row("--cache-ttl <hours>", "Cache TTL in hours")
    option_table.add_row("--no-redact", "Disable secret redaction")
    option_table.add_row("--redact-emails", "Redact emails as well")
    option_table.add_row("--no-color", "Disable color output")
    option_table.add_row("--compact", "Compact output (minimal lines)")
    option_table.add_row("--no-highlight", "Disable syntax highlighting")
    option_table.add_row("--theme <name>", "Color theme (neon, mono, ocean)")
    option_table.add_row("--ci", "Emit CI-native annotations and set exit code")
    option_table.add_row("--ci-provider <provider>", "CI emitter override: auto, github, gitlab, azure, teamcity, generic")
    option_table.add_row("--dry-run", "No-op (for CI smoke checks)")
    option_table.add_row("--help, -h", "Show this message and exit.")

    command_table = Table(
        show_header=False,
        box=box.ROUNDED,
        border_style=palette["accent"],
        pad_edge=True,
        expand=True,
    )
    command_table.add_column("command", style=palette["primary"], no_wrap=True, width=38)
    command_table.add_column("description", style=palette["muted"])
    for name, desc in commands:
        command_table.add_row(name, desc)

    view.print(Text(" Options ", style=f"bold {palette['accent']}"))
    view.print(option_table)
    view.print(Text(" Commands ", style=f"bold {palette['accent']}"))
    view.print(command_table)
    view.print("")
    view.print(Text(" Example: errpilot check build.log --severity critical", style=palette["muted"]))


HELP_DESCRIPTIONS: dict[str, str] = {
    "analyze": "Analyze a runtime error message (or piped input)",
    "run": "Execute a command and analyze any errors",
    "diagnose": "Run a quick environment and provider diagnostic",
    "quickstart": "Run self-diagnostic and sample analysis",
    "batch": "Analyze many errors from log files and summarize",
    "batch-stats": "Inspect and manage batch extraction observability history",
    "cache-stats": "Inspect and manage cache observability history",
    "context": "Inspect and manage context builder observability history",
    "redact": "Inspect and manage redaction observability history",
    "check": "CI guardrails: fail if critical errors remain",
    "attach": "Auto-attach to a running workspace process and analyze incidents",
    "tail": "Show recent runtime failures from pilot store or ingest a log source",
    "explain": "Explain the last runtime error (or event id) with fix guidance",
    "incident": "Ingest incident payload/log and generate reproducible failing-test-first plan",
    "incident-stats": "Inspect and manage incident observability history",
    "incident-stats/summary": "Show incident ingest/fix rollup and reliability trends",
    "incident-stats/recent": "Show recent incident operations",
    "incident-stats/clear": "Clear incident observability history",
    "timeline": "Show incident timeline with spikes and blast radius",
    "share": "Export redacted incident report + fix plan",
    "ci-check": "Runtime-aware CI check for recurring incident patterns",
    "intel": "Runtime intelligence snapshots (SLO, impact, memory recommendations)",
    "intel/slo": "Compute runtime SLO burn-rate signal from pilot events",
    "intel/impact": "Compute impact score for an incident scope",
    "intel/snapshot": "Build full runtime intelligence snapshot from pilot + memory",
    "eval": "Run regression bench over golden corpus",
    "eval/run": "Run eval harness against corpus and emit benchmark summary",
    "eval/report": "List or load persisted eval reports",
    "diff-intel": "Analyze a unified diff for risk hotspots and hunk-level intelligence",
    "metrics": "Show local provider/cache observability metrics",
    "summary": "Inspect and manage batch summary observability history",
    "telemetry": "Inspect and manage telemetry delivery observability history",
    "confidence": "Inspect and manage confidence calibration history",
    "triage": "Inspect and manage multi-agent triage observability history",
    "plugins-stats": "Inspect and manage plugin runtime observability history",
    "rollback": "Inspect and manage rollback snapshot/restore observability history",
    "telemetry/summary": "Show telemetry delivery summary and top events",
    "telemetry/recent": "Show recent telemetry delivery events",
    "telemetry/clear": "Clear telemetry delivery history",
    "summary/summary": "Show batch summary rollup and workload trends",
    "summary/recent": "Show recent batch summary runs",
    "summary/clear": "Clear batch summary history",
    "batch-stats/summary": "Show batch extraction rollup and parser trends",
    "batch-stats/recent": "Show recent batch extraction runs",
    "batch-stats/clear": "Clear batch extraction history",
    "cache-stats/summary": "Show cache hit/miss rollup and active entries",
    "cache-stats/recent": "Show recent cache operations",
    "cache-stats/clear": "Clear cache observability history",
    "context/summary": "Show context build usage and sizing trends",
    "context/recent": "Show recent context build operations",
    "context/clear": "Clear context observability history",
    "redact/summary": "Show redaction usage and hit-rate trends",
    "redact/recent": "Show recent redaction operations",
    "redact/clear": "Clear redaction observability history",
    "triage/summary": "Show triage summary and top breakdowns",
    "triage/recent": "Show recent triage runs",
    "triage/clear": "Clear triage history",
    "plugins-stats/summary": "Show plugin match/return/success rollup",
    "plugins-stats/recent": "Show recent plugin runtime operations",
    "plugins-stats/clear": "Clear plugin runtime observability history",
    "rollback/summary": "Show rollback extraction/capture/restore rollup",
    "rollback/recent": "Show recent rollback operations",
    "rollback/clear": "Clear rollback observability history",
    "config": "Manage ErrPilot configuration",
    "mcp": "Manage MCP server adapters and probing",
    "mcp/list": "List active MCP runtime servers",
    "mcp/sources": "List detected MCP adapters and server coverage",
    "mcp/add": "Add an MCP server configuration entry",
    "mcp/remove": "Remove an MCP server configuration entry",
    "mcp/probe": "Probe an MCP server and validate connectivity",
    "providers": "List and inspect supported providers",
    "cache": "Manage response cache",
    "themes": "Manage color themes",
    "plugins": "List available language plugins",
    "fix": "Generate patched code and diff from an error log or project context",
    "prompts": "List and inspect prompt templates",
    "rag": "Build and query local RAG adapters/indexes",
    "pilot": "Runtime pilot mode for production-like error ingestion and triage",
    "memory": "Team fix memory store and retrieval",
    "patch": "Patch workflows for incident-driven preview and risk planning",
    "skills": "Inspect builtin and discovered skills adapters",
    "fix/pwd": "Analyze a codebase and generate a fix patch from selected files",
    "fix/project": "Analyze the current project and generate a patch from discovered context",
    "providers/list": "List supported providers and active configuration",
    "providers/doctor": "Run provider health checks and optional model probing",
    "cache/clear": "Clear cached provider responses",
    "themes/list": "List available themes",
    "themes/set": "Set active CLI theme",
    "themes/export": "Export theme palette map as JSON",
    "themes/import": "Import custom themes from JSON",
    "themes/preview": "Preview available themes in terminal",
    "plugins/list": "List installed language analysis plugins",
    "prompts/list": "List prompt templates and metadata",
    "prompts/show": "Show a prompt template with metadata and content",
    "prompts/search": "Search prompt templates by text query",
    "prompts/tags": "List prompt tags and counts",
    "prompts/sources": "List detected prompt sources and template coverage",
    "prompts/stats": "Show prompt runtime statistics across detected sources",
    "prompts/cache": "Manage prompt index cache",
    "prompts/cache/inspect": "Show prompt cache metadata",
    "prompts/cache/rebuild": "Rebuild prompt cache index",
    "prompts/cache/clear": "Clear prompt cache index",
    "config/get": "Get a configuration value",
    "config/set": "Set a configuration value",
    "config/list": "List all configuration values",
    "config/reset": "Reset configuration to defaults",
    "pilot/start": "Start runtime ingestion from logs/stdin (optionally daemonized)",
    "pilot/stop": "Stop pilot daemon/process for this workspace",
    "pilot/status": "Show runtime pilot state and top grouped failures",
    "pilot/import": "Ingest runtime logs from adapters: docker | journal | k8s",
    "pilot/stream": "Live-stream adapter logs into pilot store (docker/journal/k8s follow mode)",
    "pilot/watch": "Internal long-running watcher used by daemon mode",
    "patch/preview": "Preview patch risk and rollback plan before apply",
    "memory/record": "Record accepted or rejected fix outcome",
    "memory/search": "Search similar fixes in team memory",
    "memory/stats": "Show team memory acceptance metrics",
    "memory/suggest": "Suggest similar past fixes for an error query",
    "memory/sources": "List detected memory adapters and entry coverage",
}

HELP_OPTION_DESCRIPTIONS: dict[str, str] = {
    "provider": "LLM provider override",
    "model": "LLM model name",
    "api_key": "Override API key for selected provider",
    "base_url": "Override API base URL for selected provider",
    "provider_fallbacks": "Ordered fallback providers to try when primary provider fails (CSV or JSON list)",
    "provider_auto_fallback": "Enable or disable automatic provider fallback chain",
    "security": "Focus on defensive security hardening",
    "quickstart_flag": "Run self-diagnostic and sample analysis",
    "multi_agent": "Enable parallel triage lanes with consensus merge",
    "triage_env": "Force triage environment or infer automatically",
    "triage_profile": "Triage profile (auto|lean|standard|deep)",
    "telemetry": "Enable telemetry dispatch for this run",
    "no_telemetry": "Disable telemetry dispatch for this run",
    "telemetry_endpoint": "Telemetry endpoint override",
    "telemetry_env": "Telemetry environment mode (auto|dev|prod)",
    "telemetry_timeout_ms": "Telemetry timeout in milliseconds",
    "telemetry_sample_rate": "Telemetry sample rate (0-1)",
    "telemetry_max_payload_bytes": "Telemetry max payload bytes",
    "no_calibrate_confidence": "Disable historical confidence calibration",
    "context": "Extra file(s) or project root for context",
    "prompt": "Force a prompt template name",
    "prompt_top_k": "Number of runtime prompt templates to include",
    "prompt_max_chars": "Maximum runtime prompt context characters",
    "prompt_env": "Prompt environment mode (auto|dev|prod)",
    "prompt_custom_paths": "Additional prompt template directories/files",
    "log": "Error log file path",
    "log_file": "Error log file path",
    "incident_id": "Runtime incident/event id from pilot store",
    "stdin": "Read error log from stdin",
    "block": "Which error block to use (1-based; 0 also selects the first block)",
    "max_blocks": "Max error blocks to detect",
    "max_lines_per_block": "Max lines per error block",
    "max_files": "Max files to include for patching",
    "max_file_bytes": "Max file size for full context",
    "full_file": "Always include full file content",
    "snippet": "Always include snippets only",
    "include": "Extra files to include as context",
    "out": "Write output to a file",
    "diff_only": "Only output diff section",
    "code_only": "Only output patched code section",
    "apply": "Apply generated diff to working tree",
    "apply_check": "Validate diff applies cleanly without changes",
    "apply_stage": "Auto-stage changes after applying diff",
    "apply_backup": "Save diff to a file before apply",
    "apply_rollback": "Revert applied changes if tests fail",
    "tui": "Interactive full-screen fix review",
    "test": "Run tests after patch generation",
    "watch": "Watch and re-run on file changes",
    "watch_interval": "Polling interval for watch mode",
    "auto_apply_safe": "Auto-apply tiny diffs safely",
    "auto_apply_max_lines": "Max changed lines for safe auto-apply",
    "auto_iterate": "Enable iterative self-heal attempts",
    "max_attempts": "Max self-heal attempts",
    "validate": "Validation command for self-heal",
    "timeout": "Request timeout (seconds)",
    "retries": "Retry attempts for provider calls",
    "retry_backoff": "Retry backoff multiplier",
    "debug": "Show debug metadata",
    "json_out": "Output structured JSON",
    "raw": "Output raw LLM response without formatting",
    "cache": "Toggle response cache",
    "cache_ttl": "Cache TTL in hours",
    "mcp": "Enable or disable MCP runtime context",
    "mcp_timeout_ms": "MCP call timeout in milliseconds",
    "mcp_max_context_chars": "Maximum MCP context characters",
    "mcp_max_calls": "Maximum MCP server calls per run",
    "mcp_env": "Force MCP environment or infer automatically",
    "mcp_custom_paths": "Additional MCP adapter paths",
    "memory": "Enable or disable memory runtime context",
    "memory_top_k": "Number of memory matches to include",
    "memory_max_chars": "Maximum memory context characters",
    "memory_env": "Force memory environment or infer automatically",
    "redact": "Toggle secret redaction",
    "redact_emails": "Redact emails as well",
    "no_color": "Disable color output",
    "compact": "Compact output (minimal lines)",
    "no_highlight": "Disable syntax highlighting",
    "theme": "Color theme (neon, mono, ocean)",
    "ci": "Emit CI annotations and set exit code",
    "ci_provider": "CI emitter override (auto|github|gitlab|azure|teamcity|generic)",
    "dry_run": "No-op (for CI smoke checks)",
    "context_lines": "Max lines per snippet for context",
    "context_max_files": "Max files to include for context",
    "context_max_bytes": "Max file size (bytes) for full context",
    "workspace": "Workspace root for runtime state",
    "source": "Source descriptor (repeatable): docker://, k8s://, journal://, or file path",
    "limit": "Number of events/clusters to show",
    "severity": "Filter by severity (critical|error|warning)",
    "live": "Follow a source file continuously and stream incident feed",
    "from_start": "In live mode, start from file beginning",
    "poll_interval": "Polling interval for live/watch mode",
    "tail_lines": "Number of lines to pull from adapter sources",
    "ai": "Enable AI root-cause enrichment for runtime output",
    "group": "Grouping mode (none|root-cause)",
    "slo_target": "SLO target percentage used for burn-rate signal",
    "slo_window_hours": "Lookback window (hours) for SLO signal",
    "daemon": "Run pilot as detached background watcher",
    "follow": "Continuously follow appended input data",
    "ai_group": "Use semantic root-cause grouping for ingested events",
    "semantic_merge_threshold": "Semantic merge threshold (0-1)",
    "semantic_lexical_threshold": "Lexical fallback merge threshold (0-1)",
    "semantic_embedding_threshold": "Embedding similarity floor for merges (0-1)",
    "provider_embeddings": "Use provider-backed embeddings for semantic grouping",
    "embedding_model": "Embedding model override",
    "embedding_cache_ttl_hours": "Embedding cache TTL in hours",
    "embedding_cache_max": "Maximum cached embedding entries",
    "quiet": "Suppress per-event stream lines",
    "query": "Error text to match against team memory",
    "env": "Memory environment mode (auto|dev|prod)",
    "pid": "Attach to a specific process id",
    "list_processes": "List attachable workspace processes and exit",
    "auto_analyze": "Auto-analyze ingested runtime incidents",
    "autopatch": "Enable guarded one-click autopatch loop for live incidents",
    "autopatch_policy": "Autopatch policy profile (strict|balanced|aggressive)",
    "autopatch_max_lines": "Override max changed lines for autopatch",
    "autopatch_max_attempts": "Override max autopatch attempts per fingerprint",
    "autopatch_min_confidence": "Override minimum autopatch confidence (0-1)",
    "simple": "Explain root cause in concise on-call mode",
    "why_confidence": "Explain confidence calibration deltas",
    "repro": "Prioritize a minimal reproducible failing test",
    "test_first": "Generate failing test before patch plan",
    "section": "Output section to display for observability commands",
    "top": "Top rows to include in leaderboard sections",
    "recent": "Number of recent events to include",
    "stage": "Filter by stage (for incident observability)",
    "source_type": "Filter by source type (for incident observability)",
    "strategy": "Filter by strategy (for context observability)",
    "success": "Filter by success status (true|false)",
    "risk": "Include diff risk hotspot analysis",
    "rollback_plan": "Include rollback planning steps",
    "verify": "Temporarily apply preview diff, run validation command, then rollback",
    "verify_timeout": "Verification command timeout in seconds",
    "gist": "Publish shared incident report via GitHub gist",
    "top_k": "Top K similar memory matches",
    "recommend": "Include continuous learning recommendations",
    "fail_known": "Fail CI when recurring known fingerprints are detected",
    "baseline": "Git baseline ref used for recurring fingerprint compare",
    "variant": "Compare provider/model variants (repeatable: name=provider:model)",
    "profile": "Eval profile (quick|standard|exhaustive)",
    "persist": "Persist eval report under .errpilot/eval-reports",
    "timestamp": "Eval report timestamp/id to load",
    "list_only": "List saved eval reports instead of loading one",
    "window_hours": "Lookback window in hours for SLO signal",
    "runtime_incident_id": "Runtime incident id from pilot store",
}

HELP_ARGUMENT_DESCRIPTIONS: dict[str, str] = {
    "source": "Source log file path",
    "sources": "One or more source descriptors/log files",
    "incident_id": "Runtime incident id from pilot store",
    "target": "Use `last-error` or a specific runtime event id",
    "input": "Incident source (file path, URL, or raw payload)",
    "maybe_input": "Optional second token for `incident from <source>` form",
    "adapter": "Adapter type: docker, journal, or k8s",
    "query": "Search query text",
    "inputs": "One or more input log files (`-` for stdin)",
    "command": "Command to execute and analyze",
    "log_file": "Runtime log file to analyze",
    "diff_file": "Unified diff file to analyze",
    "corpus_file": "Eval corpus JSON path",
}

def _fallback_description(name: str, path: list[str] | None = None, kind: str = "command") -> str:
    target = "/".join((path or []) + [name]) if path else name
    known = HELP_DESCRIPTIONS.get(target) or HELP_DESCRIPTIONS.get(name)
    if known:
        return known
    label = name.replace("-", " ").strip()
    if kind == "group":
        return f"{label.capitalize()} command group"
    return f"Run {label} command"


def _command_name(info: Any) -> str:
    if getattr(info, "name", None):
        return str(info.name)
    callback = getattr(info, "callback", None)
    return str(getattr(callback, "__name__", "command")).replace("_", "-")


def _find_group_info(typer_app: typer.Typer, name: str) -> Optional[Any]:
    for group in typer_app.registered_groups:
        if str(group.name) == name:
            return group
    return None


def _find_command_info(typer_app: typer.Typer, name: str) -> Optional[Any]:
    for command in typer_app.registered_commands:
        if _command_name(command) == name:
            return command
    return None


def _is_bool_annotation(annotation: Any) -> bool:
    if isinstance(annotation, str):
        norm = annotation.strip().lower()
        return norm == "bool" or "bool" in norm
    if annotation is bool:
        return True
    origin = get_origin(annotation)
    if origin is None:
        return False
    return any(arg is bool for arg in get_args(annotation))


def _is_list_annotation(annotation: Any) -> bool:
    if isinstance(annotation, str):
        norm = annotation.strip().lower()
        return "list[" in norm or "tuple[" in norm or norm.startswith("list") or norm.startswith("tuple")
    origin = get_origin(annotation)
    if origin in (list, tuple):
        return True
    if origin is None:
        return False
    return any(get_origin(arg) in (list, tuple) or arg in (list, tuple) for arg in get_args(annotation))


def _flags_label(option_info: Any, param_name: str, annotation: Any) -> str:
    decls = list(option_info.param_decls or [])
    if not decls:
        decls = [f"--{param_name.replace('_', '-')}"]
    shorts = [d for d in decls if d.startswith("-") and not d.startswith("--")]
    longs = [d for d in decls if d.startswith("--")]
    ordered = shorts + longs + [d for d in decls if d not in shorts and d not in longs]
    label = ", ".join(ordered)
    if "/" in label or _is_bool_annotation(annotation):
        return label
    if "<" in label and ">" in label:
        return label
    metavar = str(getattr(option_info, "metavar", "") or "").strip()
    if metavar:
        suffix = f"<{metavar}{'...' if _is_list_annotation(annotation) and not metavar.endswith('...') else ''}>"
    else:
        suffix = f"<{param_name.replace('_', '-')}{'...' if _is_list_annotation(annotation) else ''}>"
    return f"{label} {suffix}"


def _usage_for_path(path: list[str], callback: Optional[Any]) -> str:
    base = "errpilot" if not path else f"errpilot {' '.join(path)}"
    if callback is None:
        return f"Usage: {base} [options] [command]"
    import inspect
    tokens = []
    for parameter in inspect.signature(callback).parameters.values():
        default = parameter.default
        if type(default).__name__ != "ArgumentInfo":
            continue
        name = parameter.name.replace("_", "-")
        required = getattr(default, "default", None) is ...
        marker = f"{name}{'...' if _is_list_annotation(parameter.annotation) else ''}"
        tokens.append(f"<{marker}>" if required else f"[{marker}]")
    return f"Usage: {base} [options]{(' ' + ' '.join(tokens)) if tokens else ''}"


def _rows_for_callback(callback: Optional[Any]) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    if callback is None:
        return [], []
    import inspect
    option_rows: list[tuple[str, str]] = []
    argument_rows: list[tuple[str, str]] = []
    for parameter in inspect.signature(callback).parameters.values():
        default = parameter.default
        info_type = type(default).__name__
        if info_type == "OptionInfo":
            label = _flags_label(default, parameter.name, parameter.annotation)
            desc = str(getattr(default, "help", "") or HELP_OPTION_DESCRIPTIONS.get(parameter.name, ""))
            if not desc:
                desc = f"{parameter.name.replace('_', ' ').capitalize()} option"
            option_rows.append((label, desc))
        elif info_type == "ArgumentInfo":
            arg_name = parameter.name.replace("_", "-")
            label = f"<{arg_name}>"
            desc = str(getattr(default, "help", "") or HELP_ARGUMENT_DESCRIPTIONS.get(parameter.name, ""))
            if not desc:
                desc = f"{arg_name.replace('-', ' ').capitalize()} argument"
            argument_rows.append((label, desc))
    return option_rows, argument_rows


def _subcommand_rows(typer_app: typer.Typer, path: list[str]) -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    for group in typer_app.registered_groups:
        name = str(group.name)
        rows.append((name, _fallback_description(name, path, kind="group")))
    for command in typer_app.registered_commands:
        name = _command_name(command)
        rows.append((name, _fallback_description(name, path, kind="command")))
    rows.sort(key=lambda item: item[0])
    return rows


def _get_typer_callback(typer_app: typer.Typer) -> Optional[Any]:
    registered = getattr(typer_app, "registered_callback", None)
    if registered is None:
        return None
    if callable(registered):
        return registered
    callback = getattr(registered, "callback", None)
    if callable(callback):
        return callback
    return None


def render_command_help(path: list[str], target_app: typer.Typer, callback: Optional[Any]) -> None:
    custom_themes, custom_only = get_theme_config()
    palette = get_theme(get_config("theme"), custom_themes, custom_only)
    view = Console()
    usage = _usage_for_path(path, callback)
    description_key = "/".join(path) if path else ""
    description = HELP_DESCRIPTIONS.get(description_key, "")
    if not description and path:
        description = _fallback_description(path[-1], path[:-1], kind="group" if callback is None else "command")
    option_rows, argument_rows = _rows_for_callback(callback)
    option_rows.append(("--help, -h", "Show this message and exit."))
    sub_rows = _subcommand_rows(target_app, path) if callback is None else []

    view.print("")
    view.print(Text(f" {usage}", style=palette["primary"]))
    if description:
        view.print("")
        view.print(Text(f" {description}", style=palette["accent"]))
    if option_rows:
        view.print(Text(" Options ", style=f"bold {palette['accent']}"))
        option_table = Table(show_header=False, box=box.ROUNDED, border_style=palette["accent"], pad_edge=True, expand=True)
        option_table.add_column("option", style=palette["primary"], no_wrap=True, width=46)
        option_table.add_column("description", style=palette["muted"])
        for left, right in option_rows:
            option_table.add_row(Text(left), right)
        view.print(option_table)
    if argument_rows:
        view.print(Text(" Arguments ", style=f"bold {palette['accent']}"))
        arg_table = Table(show_header=False, box=box.ROUNDED, border_style=palette["accent"], pad_edge=True, expand=True)
        arg_table.add_column("argument", style=palette["primary"], no_wrap=True, width=28)
        arg_table.add_column("description", style=palette["muted"])
        for left, right in argument_rows:
            arg_table.add_row(Text(left), right)
        view.print(arg_table)
    if sub_rows:
        view.print(Text(" Commands ", style=f"bold {palette['accent']}"))
        cmd_table = Table(show_header=False, box=box.ROUNDED, border_style=palette["accent"], pad_edge=True, expand=True)
        cmd_table.add_column("command", style=palette["primary"], no_wrap=True, width=28)
        cmd_table.add_column("description", style=palette["muted"])
        for left, right in sub_rows:
            cmd_table.add_row(left, right)
        view.print(cmd_table)


def resolve_help_target(argv: list[str]) -> tuple[list[str], typer.Typer, Optional[Any]]:
    tokens = [token for token in argv if token not in ("-h", "--help")]
    path: list[str] = []
    current_app = app
    callback: Optional[Any] = None
    idx = 0
    while idx < len(tokens):
        token = tokens[idx]
        if token.startswith("-"):
            idx += 1
            continue
        group_info = _find_group_info(current_app, token)
        if group_info is not None:
            path.append(token)
            current_app = group_info.typer_instance
            callback = _get_typer_callback(current_app)
            idx += 1
            continue
        command_info = _find_command_info(current_app, token)
        if command_info is not None:
            path.append(token)
            callback = getattr(command_info, "callback", None)
        break
    if not path:
        callback = _get_typer_callback(app)
    return path, current_app, callback


def apply_color_setting(no_color: bool) -> None:
    if no_color:
        os.environ["ERRPILOT_NO_COLOR"] = "1"
    else:
        os.environ.pop("ERRPILOT_NO_COLOR", None)


def classify_severity(text: str) -> str:
    import re
    critical = re.compile(r"(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\\d{4}-\\d+|SQL injection|remote code execution)", re.I)
    error = re.compile(r"(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)", re.I)
    if critical.search(text):
        return "critical"
    if error.search(text):
        return "error"
    return "warning"


def runtime_severity_icon(severity: str) -> str:
    if severity == "critical":
        return "✖"
    if severity == "error":
        return "⚠"
    return "•"


def summarize_confidence_delta(confidence: Optional[dict]) -> str:
    if not confidence:
        return "No confidence signal available."
    score = confidence.get("score")
    level = confidence.get("level", "unknown")
    calibration = confidence.get("calibration") or {}
    reason = calibration.get("reason") or "No calibration reason captured."
    last = calibration.get("lastSuccessRate")
    current = calibration.get("currentSuccessRate")
    delta_note = ""
    if isinstance(last, (int, float)) and isinstance(current, (int, float)):
        prev = int(round(last * 100))
        now = int(round(current * 100))
        delta = now - prev
        delta_note = f" Success-rate delta: {delta:+d}% ({prev}% -> {now}%)."
    return f"Confidence={score if score is not None else 'n/a'} ({level}). {reason}{delta_note}"


def parse_pilot_source_descriptor(value: str) -> dict:
    text = str(value or "").strip()
    if text.startswith("docker://"):
        return {"kind": "adapter", "adapter": "docker", "target": text[len("docker://"):], "source": text}
    if text.startswith("k8s://"):
        return {"kind": "adapter", "adapter": "k8s", "target": text[len("k8s://"):], "source": text}
    if text.startswith("journal://"):
        return {"kind": "adapter", "adapter": "journal", "target": text[len("journal://"):], "source": text}
    return {"kind": "file", "path": text, "source": text}


def list_workspace_runtime_events(workspace_root: str, limit: int = 5000) -> list[dict]:
    events = get_runtime_events(workspace_root=workspace_root, limit=max(50, int(limit or 5000)))
    return list(reversed(events))


def find_incident_event_by_id(incident_id: str, workspace_root: str) -> Optional[dict]:
    pool = list_workspace_runtime_events(workspace_root=workspace_root, limit=5000)
    return next((item for item in pool if item.get("id") == incident_id), None)


def summarize_spike_windows(events: list[dict]) -> list[dict]:
    buckets: dict[str, int] = {}
    for event in events:
        ts = str(event.get("ts") or "")
        hour = f"{ts[:13]}:00:00Z" if len(ts) >= 13 else "unknown"
        buckets[hour] = buckets.get(hour, 0) + 1
    windows = [{"hour": key, "count": val} for key, val in buckets.items()]
    windows.sort(key=lambda item: item.get("count", 0), reverse=True)
    if not windows:
        return []
    avg = sum(item.get("count", 0) for item in windows) / max(1, len(windows))
    return [item for item in windows if int(item.get("count", 0)) >= max(2, int(round(avg * 1.8)))][:5]


def build_incident_scope(target: dict | None, all_events: list[dict]) -> dict:
    if not target:
        return {"related": [], "firstSeen": "", "lastSeen": ""}
    semantic_key = build_semantic_cluster_key(str(target.get("rootCause") or target.get("message") or target.get("block") or ""))
    related = []
    for event in all_events:
        event_sem_key = build_semantic_cluster_key(str(event.get("rootCause") or event.get("message") or event.get("block") or ""))
        if event.get("id") == target.get("id") or event.get("fingerprint") == target.get("fingerprint") or event_sem_key == semantic_key:
            related.append(event)
    related.sort(key=lambda item: str(item.get("ts") or ""))
    first_seen = str((related[0] if related else target).get("ts") or "")
    last_seen = str((related[-1] if related else target).get("ts") or "")
    return {
        "related": related,
        "firstSeen": first_seen,
        "lastSeen": last_seen,
    }


def collect_deploy_hints(first_seen: str, last_seen: str) -> list[dict]:
    args = ["git", "log", "--pretty=format:%h|%ad|%s", "--date=iso"]
    if first_seen:
        args.append(f"--since={first_seen}")
    if last_seen:
        args.append(f"--until={last_seen}")
    args.extend(["-n", "6"])
    run = subprocess.run(args, capture_output=True, text=True, errors="replace")
    if run.returncode != 0 or not (run.stdout or "").strip():
        return []
    hints = []
    for line in (run.stdout or "").splitlines():
        parts = line.split("|")
        if len(parts) < 3:
            continue
        sha = parts[0].strip()
        ts = parts[1].strip()
        subject = "|".join(parts[2:]).strip()
        if sha and subject:
            hints.append({"sha": sha, "ts": ts, "subject": subject})
    return hints


def build_incident_timeline(
    incident_id: str,
    workspace_root: str,
    slo_target: float = 99.9,
    slo_window_hours: int = 24,
) -> dict:
    target = find_incident_event_by_id(incident_id, workspace_root=workspace_root)
    if not target:
        raise typer.BadParameter(f"Incident id not found: {incident_id}")
    all_events = list_workspace_runtime_events(workspace_root=workspace_root, limit=5000)
    scope = build_incident_scope(target, all_events)
    related = scope.get("related") or []
    first_seen = str(scope.get("firstSeen") or "")
    last_seen = str(scope.get("lastSeen") or "")
    spikes = summarize_spike_windows(related)
    unique_sources = sorted({str(item.get("source") or "unknown") for item in related})
    touched_files = sorted({str((item.get("location") or {}).get("file") or "") for item in related if (item.get("location") or {}).get("file")})
    rank = {"warning": 1, "error": 2, "critical": 3}
    highest = "warning"
    for item in related:
        sev = str(item.get("severity") or "warning")
        if rank.get(sev, 0) > rank.get(highest, 0):
            highest = sev
    impact = compute_incident_impact_score(
        occurrences=len(related),
        highest_severity=highest,
        spikes=spikes,
        blast_radius={"sources": len(unique_sources), "files": len(touched_files)},
    )
    slo = compute_runtime_slo_signal(
        related,
        target=float(slo_target or 99.9),
        window_hours=max(1, int(slo_window_hours or 24)),
    )
    return {
        "incidentId": incident_id,
        "firstSeen": first_seen,
        "lastSeen": last_seen,
        "occurrences": len(related),
        "spikes": spikes,
        "deployHints": collect_deploy_hints(first_seen, last_seen),
        "blastRadius": {
            "sources": len(unique_sources),
            "files": len(touched_files),
            "highestSeverity": highest,
            "uniqueSources": unique_sources[:20],
            "touchedFiles": touched_files[:20],
        },
        "rootCause": str(target.get("rootCause") or ""),
        "suggestion": str(target.get("suggestion") or ""),
        "impact": impact,
        "slo": slo,
        "target": target,
    }


def build_rollback_plan(diff_body: str) -> dict:
    files = extract_diff_paths(
        diff_body or "",
        command="patch",
        mode="fix",
        source="cli-python",
        record=False,
    )
    return {
        "files": [str(path) for path in files],
        "steps": [
            "Save patch artifact from preview output before applying.",
            "Apply patch in feature branch and run validation gates.",
            "Rollback with `git apply -R <patch-file>` if validation fails.",
            "Restore only touched files from snapshot backup if worktree is dirty.",
        ],
    }


def run_patch_preview_verification(
    *,
    diff_body: str,
    verify_command: str,
    verify_timeout_sec: int,
    workspace_root: str,
) -> dict:
    command = str(verify_command or "").strip()
    if not command:
        return {"enabled": False, "status": "skipped", "reason": "No verification command provided."}
    body = _normalize_diff_body(diff_body)
    if not body:
        return {"enabled": True, "status": "skipped", "reason": "No diff body generated for preview."}
    timeout_sec = max(1, int(verify_timeout_sec or 300))
    touched_paths = extract_diff_paths(body, command="patch", mode="fix", source="cli-python")
    snapshot = capture_snapshot(
        [Path(p) for p in touched_paths],
        Path(workspace_root),
        command="patch",
        mode="fix",
        source="cli-python",
    )
    apply_check = {"ok": False, "status": "not-run", "output": ""}
    validate = {"ok": False, "status": "not-run", "exitCode": None, "output": ""}
    try:
        apply_run = subprocess.run(
            ["git", "apply", "--whitespace=nowarn", "-"],
            input=body if body.endswith("\n") else f"{body}\n",
            text=True,
            capture_output=True,
            cwd=workspace_root,
        )
        apply_check = {
            "ok": apply_run.returncode == 0,
            "status": "ok" if apply_run.returncode == 0 else "failed",
            "output": (apply_run.stderr or apply_run.stdout or "").strip(),
        }
        if apply_run.returncode != 0:
            return {
                "enabled": True,
                "status": "apply-failed",
                "verifyCommand": command,
                "timeoutSec": timeout_sec,
                "applyCheck": apply_check,
                "validate": validate,
            }
        try:
            validation = _run_validation_command(
                command,
                cwd=workspace_root,
                timeout_sec=timeout_sec,
            )
            status = "passed" if validation.returncode == 0 else "failed"
            validate = {
                "ok": validation.returncode == 0,
                "status": status,
                "exitCode": validation.returncode,
                "output": (validation.stdout or validation.stderr or "").strip(),
            }
            return {
                "enabled": True,
                "status": status,
                "verifyCommand": command,
                "timeoutSec": timeout_sec,
                "applyCheck": apply_check,
                "validate": validate,
            }
        except subprocess.TimeoutExpired as exc:
            validate = {
                "ok": False,
                "status": "timeout",
                "exitCode": None,
                "output": ((exc.stdout or "") + "\n" + (exc.stderr or "")).strip(),
            }
            return {
                "enabled": True,
                "status": "timeout",
                "verifyCommand": command,
                "timeoutSec": timeout_sec,
                "applyCheck": apply_check,
                "validate": validate,
            }
    finally:
        restore_snapshot(snapshot, unstage=False, command="patch", mode="fix", source="cli-python")


def redact_report_text(text: str, redact_emails: bool = False) -> str:
    out = str(text or "")
    out = re.sub(r"\b(?:sk|rk|pk|ghp|xoxb|xoxp|AKIA|AIza)[A-Za-z0-9_\-]{8,}\b", "[REDACTED_SECRET]", out)
    out = re.sub(r"\b(?:\d{1,3}\.){3}\d{1,3}\b", "[REDACTED_IP]", out)
    if redact_emails:
        out = re.sub(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", "[REDACTED_EMAIL]", out, flags=re.I)
    return out


def normalize_diff_intel_input(text: str) -> str:
    raw = str(text or "").strip()
    if not raw:
        return ""
    if "```diff" in raw:
        return raw.split("```diff", 1)[1].split("```", 1)[0].strip()
    if raw.startswith("```") and raw.endswith("```"):
        return raw[3:-3].strip()
    return raw


def try_guarded_autopatch(
    diff_section: str,
    workspace_root: Path,
    validate_command: str,
    max_changed_lines: int = 8,
    apply_stage: bool = False,
) -> dict:
    if not diff_section:
        return {"ok": False, "status": "no-diff", "message": "No diff generated."}
    lines = diff_section.splitlines()
    diff_body = _normalize_diff_body("\n".join(lines)) if len(lines) > 1 else ""
    if not diff_body:
        return {"ok": False, "status": "no-diff", "message": "No diff body generated."}
    changed = sum(1 for line in lines if (line.startswith("+") or line.startswith("-")) and not line.startswith("+++") and not line.startswith("---"))
    cap = max(1, int(max_changed_lines or 8))
    if changed > cap:
        return {"ok": False, "status": "guard-skip", "message": f"Guard blocked auto-apply: {changed} changed lines exceeds cap {cap}."}
    touched_paths = extract_diff_paths(diff_body or "", command="attach", mode="fix", source="cli-python")
    rollback_state = capture_snapshot(
        [Path(p) for p in touched_paths],
        workspace_root,
        command="attach",
        mode="fix",
        source="cli-python",
    )
    patch_path = _write_temp_patch(f"{diff_body}\n")
    try:
        apply_run = subprocess.run(["git", "apply", str(patch_path)], cwd=str(workspace_root), capture_output=True, text=True)
    finally:
        try:
            patch_path.unlink()
        except OSError:
            pass
    if apply_run.returncode != 0:
        if rollback_state:
            restore_snapshot(
                rollback_state,
                unstage=bool(apply_stage),
                command="attach",
                mode="fix",
                source="cli-python",
            )
        return {"ok": False, "status": "apply-failed", "message": (apply_run.stderr or apply_run.stdout or "Patch apply failed.").strip()}
    if validate_command:
        try:
            validate_run = _run_validation_command(validate_command, cwd=workspace_root)
        except subprocess.TimeoutExpired:
            if rollback_state:
                restore_snapshot(
                    rollback_state,
                    unstage=bool(apply_stage),
                    command="attach",
                    mode="fix",
                    source="cli-python",
                )
            return {"ok": False, "status": "validate-timeout", "message": f"Validation command timed out: {validate_command}"}
        if validate_run.returncode != 0:
            if rollback_state:
                restore_snapshot(
                    rollback_state,
                    unstage=bool(apply_stage),
                    command="attach",
                    mode="fix",
                    source="cli-python",
                )
            return {"ok": False, "status": "validate-failed", "message": f"Validation command failed: {validate_command}"}
    return {
        "ok": True,
        "status": "applied",
        "message": f"Patch applied{' and validation passed' if validate_command else ''}.",
        "changedLines": changed,
        "touched": touched_paths,
    }


def resolve_autopatch_policy(profile: str = "balanced", overrides: Optional[dict] = None) -> dict:
    normalized = str(profile or "balanced").strip().lower()
    presets = {
        "strict": {"maxLines": 4, "maxAttempts": 1, "minConfidence": 0.8},
        "balanced": {"maxLines": 8, "maxAttempts": 2, "minConfidence": 0.65},
        "aggressive": {"maxLines": 20, "maxAttempts": 4, "minConfidence": 0.5},
    }
    base = presets.get(normalized) or presets["balanced"]
    values = overrides or {}

    def take_number(key: str, fallback: float) -> float:
        raw = values.get(key)
        if raw is None:
            return float(fallback)
        try:
            return float(raw)
        except Exception:
            return float(fallback)

    return {
        "profile": normalized if normalized in presets else "balanced",
        "maxLines": int(max(1, take_number("maxLines", base["maxLines"]))),
        "maxAttempts": int(max(1, take_number("maxAttempts", base["maxAttempts"]))),
        "minConfidence": float(max(0.0, min(1.0, take_number("minConfidence", base["minConfidence"])))),
    }


def build_adapter_command(adapter: str, target: Optional[str], tail_lines: int = 500, follow: bool = False) -> list[str]:
    lines = max(1, int(tail_lines or 500))
    adapter = (adapter or "").lower()
    if adapter == "docker":
        if not target:
            raise typer.BadParameter("docker adapter requires target container name/id")
        args = ["docker", "logs", "--tail", str(lines)]
        if follow:
            args.append("-f")
        args.append(str(target))
        return args
    if adapter == "journal":
        args = ["journalctl", "-n", str(lines), "--no-pager"]
        if follow:
            args.append("-f")
        if target:
            args.extend(["-u", str(target)])
        return args
    if adapter == "k8s":
        if not target:
            raise typer.BadParameter("k8s adapter requires target pod or namespace/pod")
        ns, pod = ("", str(target))
        if "/" in str(target):
            ns, pod = str(target).split("/", 1)
        args = ["kubectl", "logs", "--tail", str(lines)]
        if follow:
            args.append("-f")
        args.append(pod)
        if ns:
            args.extend(["-n", ns])
        return args
    raise typer.BadParameter(f"Unknown adapter: {adapter}")


def command_exists(cmd: str) -> bool:
    lookup = "where" if platform.system().lower() == "windows" else "which"
    run = subprocess.run([lookup, cmd], capture_output=True, text=True, errors="replace")
    return run.returncode == 0 and bool((run.stdout or "").strip())


def list_workspace_process_candidates(workspace_root: str, limit: int = 30) -> list[dict]:
    if platform.system().lower() == "windows":
        shell = "pwsh" if command_exists("pwsh") else ("powershell" if command_exists("powershell") else "")
        if not shell:
            return []
        script = (
            "Get-CimInstance Win32_Process | "
            "Select-Object ProcessId,CommandLine | "
            "ForEach-Object { "
            "$cmd=$_.CommandLine; if($null -eq $cmd){$cmd=\"\"}; "
            "Write-Output (\"{0}|{1}\" -f $_.ProcessId, $cmd) "
            "}"
        )
        run = subprocess.run([shell, "-NoProfile", "-Command", script], capture_output=True, text=True, errors="replace")
        if run.returncode != 0:
            return []
        root = str(Path(workspace_root).resolve()).replace("/", "\\").lower()
        out = []
        for line in (run.stdout or "").splitlines():
            line = line.strip()
            if not line or "|" not in line:
                continue
            pid_txt, command = line.split("|", 1)
            try:
                pid = int(pid_txt.strip())
            except Exception:
                continue
            cmd_norm = str(command or "").replace("/", "\\").lower()
            if root not in cmd_norm:
                continue
            if re.search(r"errpilot(\.py)?\b", str(command or ""), re.I):
                continue
            out.append({"pid": pid, "command": str(command or "").strip()})
        out.sort(key=lambda item: item.get("pid", 0), reverse=True)
        return out[: max(1, int(limit or 30))]

    run = subprocess.run(["ps", "-ax", "-o", "pid=,command="], capture_output=True, text=True, errors="replace")
    if run.returncode != 0:
        return []
    root = str(Path(workspace_root).resolve())
    out = []
    for line in (run.stdout or "").splitlines():
        line = line.strip()
        if not line:
            continue
        parts = re.match(r"^(\d+)\s+(.+)$", line)
        if not parts:
            continue
        pid = int(parts.group(1))
        command = parts.group(2)
        if root not in command:
            continue
        if re.search(r"errpilot(\.py)?\b", command):
            continue
        out.append({"pid": pid, "command": command})
    out.sort(key=lambda item: item.get("pid", 0), reverse=True)
    return out[: max(1, int(limit or 30))]


def build_attach_command(pid: int, tail_lines: int = 200) -> Optional[dict]:
    system = platform.system().lower()
    lines = max(1, int(tail_lines or 200))
    if system == "linux" and command_exists("journalctl"):
        return {
            "cmd": ["journalctl", "-n", str(lines), "-f", "--no-pager", f"_PID={pid}"],
            "label": "journald",
        }
    if system == "darwin" and command_exists("log"):
        return {
            "cmd": ["log", "stream", "--style", "compact", "--process", str(pid), "--level", "debug"],
            "label": "macos-log",
        }
    if system == "windows" and (command_exists("powershell") or command_exists("pwsh")):
        shell = "pwsh" if command_exists("pwsh") else "powershell"
        script = (
            f"$pidTarget={int(pid)};"
            "$last=0;"
            "while($true){"
            "$events=Get-WinEvent -LogName Application -MaxEvents 200 -ErrorAction SilentlyContinue | "
            "Where-Object { (($_.ProcessId -eq $pidTarget) -or ($_.Message -match (\"pid[:= ]*\" + $pidTarget))) -and ($_.RecordId -gt $last) } | "
            "Sort-Object RecordId;"
            "foreach($e in $events){"
            "$last=[Math]::Max($last,[int64]$e.RecordId);"
            "$msg=($e.Message -replace \"[\\r\\n]+\",\" \").Trim();"
            "Write-Output (\"{0} [{1}] {2}\" -f $e.TimeCreated.ToString(\"o\"), $e.LevelDisplayName, $msg);"
            "}"
            "Start-Sleep -Seconds 2;"
            "}"
        )
        return {
            "cmd": [shell, "-NoProfile", "-Command", script],
            "label": "windows-eventlog",
        }
    return None


def get_theme_config():
    cfg = get_all_config()
    return cfg.get("custom_themes") or {}, bool(cfg.get("custom_themes_only"))


def build_detection_text(entries: list[dict], limit: int = 20000) -> str:
    chunks = []
    for entry in entries:
        ctx = entry.get("context") or {}
        lines = ctx.get("lines") or []
        if lines:
            chunks.append("\n".join(lines))
    return "\n".join(chunks)[:limit]


def summarize_extensions(entries: list[dict]) -> str:
    counts: dict[str, int] = {}
    for entry in entries:
        path = str(entry.get("file") or "")
        if "." not in path:
            continue
        ext = path.rsplit(".", 1)[-1].lower()
        counts[ext] = counts.get(ext, 0) + 1
    top = sorted(counts.items(), key=lambda x: x[1], reverse=True)[:5]
    return ", ".join([f".{ext} ({count})" for ext, count in top]) if top else "n/a"


def infer_language_from_files(files: list[Path]) -> str | None:
    ext_map = {
        "py": "python",
        "js": "javascript",
        "ts": "typescript",
        "tsx": "typescript",
        "go": "go",
        "rs": "rust",
        "java": "java",
        "kt": "kotlin",
        "swift": "swift",
        "cs": "csharp",
        "php": "php",
        "rb": "ruby",
        "c": "c",
        "h": "c",
        "cpp": "cpp",
        "cxx": "cpp",
        "hpp": "cpp",
        "dart": "dart",
    }
    counts: dict[str, int] = {}
    for path in files:
        ext = path.suffix.lower().lstrip(".")
        lang = ext_map.get(ext)
        if not lang:
            continue
        counts[lang] = counts.get(lang, 0) + 1
    if not counts:
        return None
    return max(counts.items(), key=lambda x: x[1])[0]


def prioritize_files(files: list[Path], language: str | None) -> list[Path]:
    if not language:
        return files
    preferred_exts = {
        "python": [".py"],
        "javascript": [".js", ".jsx"],
        "typescript": [".ts", ".tsx"],
        "go": [".go"],
        "rust": [".rs"],
        "java": [".java"],
        "kotlin": [".kt"],
        "swift": [".swift"],
        "csharp": [".cs"],
        "php": [".php"],
        "ruby": [".rb"],
        "c": [".c", ".h"],
        "cpp": [".cpp", ".cxx", ".hpp", ".cc"],
        "dart": [".dart"],
    }
    prefs = preferred_exts.get(language, [])
    ranked = []
    rest = []
    for path in files:
        if path.suffix.lower() in prefs:
            ranked.append(path)
        else:
            rest.append(path)
    return ranked + rest

def start_wave_animation(theme: str, custom_themes: dict | None = None, custom_only: bool = False) -> threading.Event:
    palette = get_theme(theme, custom_themes, custom_only)
    console = Console()
    message = "🚀 ErrPilot — Self-Healing Runtime Incident Responder"
    stop_event = threading.Event()

    def run() -> None:
        idx = 0
        length = len(message)
        while not stop_event.is_set():
            text = Text(message, style=palette["muted"])
            if length:
                text.stylize(palette["accent"], idx % length, (idx % length) + 1)
            console.print(text, end="\r", soft_wrap=False)
            console.file.flush()
            idx += 1
            time.sleep(0.08)
        console.print(" " * (len(message) + 2), end="\r", soft_wrap=False)
        console.file.flush()

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return stop_event


def extract_section(raw: str, start_header: str, next_headers: list[str]) -> str:
    lines = raw.splitlines()
    try:
        start_index = next(i for i, line in enumerate(lines) if line.startswith(start_header))
    except StopIteration:
        return ""
    end_index = len(lines)
    for i in range(start_index + 1, len(lines)):
        if any(lines[i].startswith(h) for h in next_headers):
            end_index = i
            break
    return "\n".join(lines[start_index:end_index])


def extract_diff(raw: str) -> str:
    section = extract_section(raw, "🧾 Diff:", ["🧪 Tests:", "⚠️ Notes:"])
    if "```diff" in section:
        return section.split("```diff", 1)[1].split("```", 1)[0].strip()
    stripped = section.strip()
    if stripped.startswith("```") and stripped.endswith("```"):
        inner = stripped[3:-3].strip()
        if inner.startswith("diff") or inner.startswith("---"):
            return inner
    return section


def extract_patched_files(raw: str) -> str:
    return extract_section(raw, "📁 Patched Files:", ["🧾 Diff:", "🧪 Tests:", "⚠️ Notes:"])


@app.command()
def analyze(
    error: Optional[str] = typer.Argument(None, help="Error message to analyze"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    context: Optional[list[str]] = typer.Option(None, "--context"),
    context_lines: int = typer.Option(80, "--context-lines"),
    context_max_files: int = typer.Option(4, "--context-max-files"),
    context_max_bytes: int = typer.Option(200000, "--context-max-bytes"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    security: bool = typer.Option(False, "--security"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    if dry_run:
        return
    text = error or read_stdin()
    if not text:
        render_error("No error provided. Pass an error message or pipe input.", theme or get_config("theme"))
        raise typer.Exit(1)
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)
    extra_context = None
    if context:
        extra_context = build_context(
            context,
            Path.cwd(),
            context_max_files,
            context_lines,
            context_max_bytes,
            command="analyze",
            mode="analyze",
            source="cli-python",
        )["context_text"]
    if security:
        note = "Security mode: Focus on defensive security hardening and safe fixes."
        extra_context = f"{extra_context}\n\n{note}" if extra_context else note

    wave = None
    if should_animate(json_out, raw, compact):
        wave = start_wave_animation(theme or get_config("theme"), custom_themes, custom_only)
    try:
        result = analyze_error_detailed(text, {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "extra_context": extra_context,
            "cache": cache,
            "cache_ttl_hours": cache_ttl,
            "redact": redact,
            "redact_emails": redact_emails,
            "timeout": timeout,
            "retries": retries,
            "retry_backoff": retry_backoff,
            "prompt_name": prompt,
            "prompt_top_k": prompt_top_k,
            "prompt_max_chars": prompt_max_chars,
            "prompt_env": prompt_env,
            "prompt_custom_paths": prompt_custom_paths,
            "mcp": mcp,
            "mcp_timeout_ms": mcp_timeout_ms,
            "mcp_max_context_chars": mcp_max_context_chars,
            "mcp_max_calls": mcp_max_calls,
            "mcp_env": mcp_env,
            "mcp_custom_paths": mcp_custom_paths,
            "rag": rag,
            "rag_top_k": rag_top_k,
            "rag_max_chars": rag_max_chars,
            "rag_env": rag_env,
            "multi_agent": multi_agent,
            "triage_env": triage_env,
            "triage_profile": triage_profile,
            "telemetry": telemetry,
            "telemetry_endpoint": telemetry_endpoint,
            "telemetry_env": telemetry_env,
            "telemetry_timeout_ms": telemetry_timeout_ms,
            "telemetry_sample_rate": telemetry_sample_rate,
            "telemetry_max_payload_bytes": telemetry_max_payload_bytes,
            "calibrate_confidence": not no_calibrate_confidence,
            "skills": skills,
            "skills_env": skills_env,
            "memory": memory,
            "memory_top_k": memory_top_k,
            "memory_max_chars": memory_max_chars,
            "memory_env": memory_env,
        })
    except Exception as exc:
        render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)
    finally:
        if wave:
            wave.set()
    ci_adapter = resolve_ci_mode(ci, ci_provider)

    if raw:
        typer.echo(result["raw"])
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": result["raw"]}, indent=2))
        if ci_adapter.get("enabled"):
            sections = parse_structured_response(result["raw"])
            loc = extract_location(text)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, provider=ci_adapter.get("provider"), **loc), err=True)
            typer.echo(build_annotation("notice", build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")), err=True)
            raise typer.Exit(1)
    else:
        formatted = format_response(result["raw"], result["meta"], theme or get_config("theme"))
        if debug:
            formatted += "\n\n🧪 Debug\n" + format_debug(result["meta"])
        if ci_adapter.get("enabled"):
            sections = parse_structured_response(result["raw"])
            loc = extract_location(text)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, provider=ci_adapter.get("provider"), **loc))
            typer.echo(build_annotation("notice", build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")))
            raise typer.Exit(1)
        render_output(formatted, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)


@skills_app.command("list")
def skills_list(json_out: bool = typer.Option(False, "--json")):
    sources = detect_skill_sources(workspace_root=str(Path.cwd()))
    if json_out:
        typer.echo(json.dumps({"sources": sources}, indent=2))
        return
    for source in sources:
        state = "missing"
        if source.get("exists"):
            state = f"{source.get('skillCount', 0)} skills" if int(source.get("skillCount") or 0) > 0 else "empty"
        typer.echo(f"{source.get('platform')}: {source.get('path')} ({state})")
        names = source.get("skills") or []
        if names:
            typer.echo("  " + ", ".join([str(name) for name in names[:10]]))


@rag_app.command("build")
def rag_build(
    path: Optional[list[str]] = typer.Option(None, "--path"),
    max_files: int = typer.Option(500, "--max-files"),
    json_out: bool = typer.Option(False, "--json"),
):
    include_paths = path if path else (get_config("rag_paths") or ["docs", "README.md", "runbooks"])
    result = build_rag_index(workspace_root=str(Path.cwd()), include_paths=list(include_paths), max_files=max_files)
    if json_out:
        typer.echo(json.dumps(result, indent=2))
        return
    index = result.get("index") or {}
    typer.echo(f"RAG index built at {result.get('outPath')} ({index.get('filesIndexed', 0)} files, {index.get('chunksIndexed', 0)} chunks)")


@rag_app.command("query")
def rag_query(
    text: list[str] = typer.Argument(...),
    top_k: int = typer.Option(4, "--top-k", "-k"),
    json_out: bool = typer.Option(False, "--json"),
):
    query = " ".join(text).strip()
    result = query_rag_index(query, workspace_root=str(Path.cwd()), top_k=top_k)
    if json_out:
        typer.echo(json.dumps(result, indent=2))
        return
    hits = result.get("hits") or []
    if not hits:
        typer.echo("No RAG hits found. Build an index first: errpilot rag build")
        return
    for idx, hit in enumerate(hits, start=1):
        typer.echo(f"#{idx} {hit.get('filePath')}:{hit.get('startLine')}-{hit.get('endLine')} score={hit.get('score')}")
        preview = str(hit.get("text") or "").splitlines()[:8]
        typer.echo("\n".join(preview))
        typer.echo("")


@rag_app.command("stats")
def rag_stats(json_out: bool = typer.Option(False, "--json")):
    stats = get_rag_stats(workspace_root=str(Path.cwd()))
    if json_out:
        typer.echo(json.dumps(stats, indent=2))
        return
    if not stats.get("indexed"):
        typer.echo("RAG index not found. Run errpilot rag build")
        return
    typer.echo(f"Indexed: {stats.get('filesIndexed')} files, {stats.get('chunksIndexed')} chunks")
    typer.echo(f"Generated: {stats.get('generatedAt')}")


@rag_app.command("sources")
def rag_sources(json_out: bool = typer.Option(False, "--json")):
    sources = detect_rag_sources(workspace_root=str(Path.cwd()))
    if json_out:
        typer.echo(json.dumps({"sources": sources}, indent=2))
        return
    for source in sources:
        state = "missing"
        if source.get("exists"):
            state = f"{source.get('filesIndexed', 0)} files, {source.get('chunksIndexed', 0)} chunks"
        typer.echo(f"{source.get('platform')}: {source.get('path')} ({state})")


def _get_mcp_config_entries() -> list[dict]:
    modern = get_config("mcp_server_configs")
    if isinstance(modern, list) and modern:
        return [item for item in modern if isinstance(item, dict)]
    legacy = get_config("mcp_servers")
    if isinstance(legacy, list):
        return [item for item in legacy if isinstance(item, dict)]
    return []


def _save_mcp_config_entries(entries: list[dict]) -> None:
    set_config("mcp_server_configs", entries)
    set_config("mcp_servers", entries)


@mcp_app.command("list")
def mcp_list(
    mode: str = typer.Option("analyze", "--mode", help="Runtime mode filter: analyze or fix."),
    env: str = typer.Option("auto", "--env", help="Environment filter: auto, dev, or prod."),
    query: str = typer.Option("", "--query", help="Query text used for runtime server ranking."),
    custom_paths: Optional[list[str]] = typer.Option(None, "--custom-paths", help="Additional MCP adapter paths."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    sources = detect_mcp_sources(workspace_root=str(Path.cwd()), custom_paths=custom_paths)
    servers = get_mcp_servers(
        query=query,
        workspace_root=str(Path.cwd()),
        mode=mode,
        environment=env,
        custom_paths=custom_paths,
        max_calls=12,
    )
    if json_out:
        typer.echo(json.dumps({"count": len(servers), "servers": servers, "sources": sources}, indent=2))
        return
    if not servers:
        typer.echo("No callable MCP servers resolved. Add one via `errpilot mcp add ...`.")
        return
    typer.echo("Runtime MCP servers (ranked):")
    for server in servers:
        args = " ".join([str(item) for item in (server.get("args") or [])])
        source = f"{server.get('sourcePlatform', 'unknown')}/{server.get('sourceId', 'unknown')}"
        modes = ",".join([str(item) for item in (server.get("modes") or [])]) if server.get("modes") else "analyze,fix"
        typer.echo(f"{server.get('name')} -> {server.get('command')} {args}".rstrip())
        typer.echo(f"  source={source} env={server.get('environment', 'auto')} modes={modes} score={server.get('score', 0)}")


@mcp_app.command("sources")
def mcp_sources(
    custom_paths: Optional[list[str]] = typer.Option(None, "--custom-paths", help="Additional MCP adapter paths."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    sources = detect_mcp_sources(workspace_root=str(Path.cwd()), custom_paths=custom_paths)
    if json_out:
        typer.echo(json.dumps({"sources": sources}, indent=2))
        return
    for source in sources:
        state = "missing"
        if source.get("exists"):
            state = f"{source.get('serverCount', 0)} servers ({source.get('callableCount', 0)} callable)"
        typer.echo(f"{source.get('platform')}: {source.get('path')} ({state})")


@mcp_app.command("add")
def mcp_add(
    name: str = typer.Argument(...),
    command: str = typer.Argument(...),
    args: Optional[list[str]] = typer.Argument(None),
    tool: str = typer.Option("", "--tool", help="Preferred MCP tool name."),
    env: str = typer.Option("auto", "--env", help="Server environment: auto, dev, or prod."),
    mode: Optional[list[str]] = typer.Option(None, "--mode", help="Allowed runtime modes (repeatable)."),
    tag: Optional[list[str]] = typer.Option(None, "--tag", help="Ranking hint tags (repeatable)."),
    cwd: Optional[str] = typer.Option(None, "--cwd", help="Working directory override for this server."),
    priority: int = typer.Option(0, "--priority", help="Priority boost used during server ranking."),
    disabled: bool = typer.Option(False, "--disabled", help="Store server as disabled."),
):
    current = _get_mcp_config_entries()
    next_rows = [item for item in current if str(item.get("name") or item.get("id")) != name]
    normalized_modes = [
        str(item).strip().lower()
        for item in (mode or [])
        if str(item).strip().lower() in {"analyze", "fix"}
    ]
    next_rows.append(
        {
            "id": name,
            "name": name,
            "command": command,
            "args": [str(item) for item in (args or [])],
            "tool": tool or "",
            "enabled": not disabled,
            "environment": env if env in {"auto", "dev", "prod"} else "auto",
            "modes": normalized_modes,
            "tags": [str(item) for item in (tag or [])],
            "cwd": str(cwd) if cwd else None,
            "priority": int(priority or 0),
        }
    )
    _save_mcp_config_entries(next_rows)
    set_config("mcp_enabled", True)
    typer.echo(f"Added MCP server '{name}'.")


@mcp_app.command("remove")
def mcp_remove(name: str = typer.Argument(...)):
    current = _get_mcp_config_entries()
    next_rows = [item for item in current if str(item.get("name") or item.get("id")) != name]
    _save_mcp_config_entries(next_rows)
    typer.echo(f"Removed MCP server '{name}'.")


@mcp_app.command("probe")
def mcp_probe(
    name: str = typer.Argument(...),
    query: str = typer.Option("MCP health check from ErrPilot", "--query", help="Probe query text."),
    timeout: int = typer.Option(3500, "--timeout", help="Probe timeout in milliseconds."),
    cwd: Optional[str] = typer.Option(None, "--cwd", help="Probe working directory override."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    current = _get_mcp_config_entries()
    target = next((item for item in current if str(item.get("name") or item.get("id")) == name), None)
    if target is None:
        raise typer.BadParameter(f"MCP server '{name}' not found.")
    result = probe_mcp_server(target, query=query, timeout_ms=max(100, int(timeout or 3500)), cwd=cwd or str(Path.cwd()))
    if json_out:
        typer.echo(json.dumps(result, indent=2))
        return
    if not result.get("ok"):
        raise typer.BadParameter(f"{result.get('server')}: {result.get('error')}")
    typer.echo(f"{result.get('server')} ({result.get('tool')}) reachable")
    if result.get("text"):
        typer.echo(str(result.get("text")))


@intel_app.command("slo")
def intel_slo(
    workspace: Path = typer.Option(Path.cwd(), "--workspace", help="Workspace root for runtime state."),
    severity: str = typer.Option("", "--severity", help="Filter severity (critical|error|warning)."),
    target: float = typer.Option(float(get_config("runtime_slo_target") or 99.9), "--target", help="SLO target percentage."),
    window_hours: int = typer.Option(int(get_config("runtime_slo_window_hours") or 24), "--window-hours", help="Lookback window (hours)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    workspace_root = str(workspace.resolve())
    all_events = list_workspace_runtime_events(workspace_root=workspace_root, limit=5000)
    severity_key = str(severity or "").strip().lower()
    events = [item for item in all_events if str(item.get("severity") or "").lower() == severity_key] if severity_key else all_events
    slo = compute_runtime_slo_signal(
        events,
        target=float(target or 99.9),
        window_hours=max(1, int(window_hours or 24)),
    )
    payload = {
        "workspaceRoot": workspace_root,
        "eventCount": len(events),
        "severity": severity_key or "all",
        "slo": slo,
    }
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n📈 Runtime SLO Signal")
    typer.echo(f"Workspace: {workspace_root}")
    typer.echo(f"Events: {len(events)} (severity={severity_key or 'all'})")
    typer.echo(f"Target: {slo.get('targetPct')}% • Window: {slo.get('windowHours')}h • Budget: {slo.get('errorBudgetPct')}%")
    typer.echo(f"Burn Rate: {slo.get('burnRate')} • Status: {slo.get('status')}")
    if slo.get("lastTs"):
        typer.echo(f"Last Event: {slo.get('lastTs')}")


@intel_app.command("impact")
def intel_impact(
    workspace: Path = typer.Option(Path.cwd(), "--workspace", help="Workspace root for runtime state."),
    incident_id: str = typer.Option("", "--incident-id", help="Incident id (defaults to latest runtime event)."),
    target: float = typer.Option(float(get_config("runtime_slo_target") or 99.9), "--target", help="SLO target percentage."),
    window_hours: int = typer.Option(int(get_config("runtime_slo_window_hours") or 24), "--window-hours", help="Lookback window (hours)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    workspace_root = str(workspace.resolve())
    all_events = list_workspace_runtime_events(workspace_root=workspace_root, limit=5000)
    if not all_events:
        raise typer.BadParameter("No runtime events found. Run `errpilot pilot start` or `errpilot tail <logfile>` first.")
    target_event = find_incident_event_by_id(incident_id, workspace_root=workspace_root) if incident_id else all_events[-1]
    if not target_event:
        raise typer.BadParameter(f"Incident id not found: {incident_id}")
    scope = build_incident_scope(target_event, all_events)
    snapshot = compute_runtime_intel_snapshot(
        events=all_events,
        related_events=list(scope.get("related") or []),
        slo_target=float(target or 99.9),
        slo_window_hours=max(1, int(window_hours or 24)),
        incident=target_event,
    )
    payload = {
        "workspaceRoot": workspace_root,
        "incidentId": target_event.get("id") or "",
        "scopeSize": snapshot.get("scopeSize"),
        "blastRadius": snapshot.get("blastRadius"),
        "spikes": snapshot.get("spikes"),
        "impact": snapshot.get("impact"),
        "slo": snapshot.get("slo"),
    }
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🔥 Runtime Impact")
    typer.echo(f"Incident: {payload.get('incidentId') or 'latest'}")
    typer.echo(f"Scope: {payload.get('scopeSize')} event(s)")
    impact = payload.get("impact") or {}
    typer.echo(f"Impact Score: {impact.get('score')} ({impact.get('level')})")
    blast = payload.get("blastRadius") or {}
    typer.echo(f"Blast Radius: {blast.get('sources', 0)} source(s), {blast.get('files', 0)} file(s), highest={blast.get('highestSeverity', 'warning')}")
    slo = payload.get("slo") or {}
    typer.echo(f"SLO Burn: {slo.get('burnRate')} ({slo.get('status')})")
    spikes = payload.get("spikes") or []
    spike_line = ", ".join([f"{item.get('hour')}={item.get('count')}" for item in spikes]) if spikes else "none detected"
    typer.echo(f"Spikes: {spike_line}")


@intel_app.command("snapshot")
def intel_snapshot(
    workspace: Path = typer.Option(Path.cwd(), "--workspace", help="Workspace root for runtime state."),
    incident_id: str = typer.Option("", "--incident-id", help="Incident id (defaults to latest runtime event)."),
    for_text: str = typer.Option("", "--for", help="Error text to match against team memory."),
    top_k: int = typer.Option(5, "--top-k", "-k", help="Top K memory matches."),
    env: str = typer.Option("auto", "--env", help="Memory environment: auto, dev, or prod."),
    target: float = typer.Option(float(get_config("runtime_slo_target") or 99.9), "--target", help="SLO target percentage."),
    window_hours: int = typer.Option(int(get_config("runtime_slo_window_hours") or 24), "--window-hours", help="Lookback window (hours)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    workspace_root = str(workspace.resolve())
    all_events = list_workspace_runtime_events(workspace_root=workspace_root, limit=5000)
    if not all_events:
        raise typer.BadParameter("No runtime events found. Run `errpilot pilot start` or `errpilot tail <logfile>` first.")
    target_event = find_incident_event_by_id(incident_id, workspace_root=workspace_root) if incident_id else all_events[-1]
    if not target_event:
        raise typer.BadParameter(f"Incident id not found: {incident_id}")
    scope = build_incident_scope(target_event, all_events)
    query = str(for_text or target_event.get("message") or target_event.get("rootCause") or "").strip()
    hits = search_similar_fixes(
        query,
        workspace_root=workspace_root,
        top_k=max(1, int(top_k or 5)),
        environment=env,
        mode="fix",
    ) if query else []
    stats = team_memory_stats(workspace_root=workspace_root)
    snapshot = compute_runtime_intel_snapshot(
        events=all_events,
        related_events=list(scope.get("related") or []),
        query=query,
        hits=hits,
        stats=stats,
        slo_target=float(target or 99.9),
        slo_window_hours=max(1, int(window_hours or 24)),
        incident=target_event,
    )
    payload = {
        "workspaceRoot": workspace_root,
        "snapshot": snapshot,
    }
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🧭 Runtime Intel Snapshot")
    typer.echo(f"Incident: {snapshot.get('incidentId') or 'latest'} • Scope: {snapshot.get('scopeSize')}/{snapshot.get('totalEvents')} events")
    slo = snapshot.get("slo") or {}
    typer.echo(f"SLO: burn={slo.get('burnRate')} status={slo.get('status')} target={slo.get('targetPct')}% window={slo.get('windowHours')}h")
    impact = snapshot.get("impact") or {}
    blast = snapshot.get("blastRadius") or {}
    typer.echo(f"Impact: {impact.get('score')} ({impact.get('level')}) • Blast: {blast.get('sources', 0)} sources / {blast.get('files', 0)} files")
    spikes = snapshot.get("spikes") or []
    if spikes:
        typer.echo("Spikes: " + ", ".join([f"{item.get('hour')}={item.get('count')}" for item in spikes]))
    typer.echo(f"Memory: acceptance {round(float(stats.get('acceptanceRate', 0)) * 100)}% ({stats.get('accepted', 0)}/{stats.get('total', 0)})")
    if hits:
        typer.echo("\nTop Memory Matches")
        for idx, item in enumerate(hits[:3], start=1):
            source = f" {item.get('sourcePlatform')}/{item.get('sourceId')}" if item.get("sourcePlatform") and item.get("sourceId") else ""
            typer.echo(f"{idx}. [{item.get('outcome')}] score={item.get('score')}{source} {item.get('signature') or '(no signature)'}")
    recommendations = snapshot.get("recommendations") or []
    if recommendations:
        typer.echo("\nRecommendations")
        for item in recommendations:
            typer.echo(f"- {item}")


@eval_app.command("run")
def eval_run(
    corpus_file: Path = typer.Argument(..., exists=True),
    mode: str = typer.Option("analyze", "--mode", help="Eval mode: analyze or fix."),
    provider: str = typer.Option("", "--provider", help="Provider override for evaluated runs."),
    model: str = typer.Option("", "--model", help="Model override for evaluated runs."),
    profile: str = typer.Option("standard", "--profile", help="Eval profile: quick, standard, or exhaustive."),
    env: str = typer.Option("auto", "--env", help="Eval environment: auto, dev, or prod."),
    variant: Optional[list[str]] = typer.Option(None, "--variant", help="Compare variants: name=provider:model (repeatable)."),
    out: Optional[Path] = typer.Option(None, "--out", help="Write eval report JSON to path."),
    persist: bool = typer.Option(True, "--persist/--no-persist", help="Persist report in .errpilot/eval-reports."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    try:
        report = run_eval_bench(
            corpus_file=str(corpus_file),
            mode=mode,
            profile=profile,
            environment=env,
            options={
                **({"provider": provider} if provider else {}),
                **({"model": model} if model else {}),
            },
            variants=[parse_variant_spec(item) for item in (variant or [])],
            root_dir=str(Path.cwd()),
            persist=bool(persist),
            report_file=str(out.resolve()) if out else "",
        )
    except Exception as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(1)

    if json_out:
        typer.echo(json.dumps(report, indent=2))
        return

    typer.echo("\n📊 Eval Bench Results")
    typer.echo(f"Corpus size: {report.get('corpusSize', 0)} (executed {report.get('executedCases', 0)}) • Mode: {report.get('mode')} • Profile: {report.get('profile')}")
    env_meta = report.get("environment") or {}
    typer.echo(f"Environment: {env_meta.get('resolved', 'dev')} ({env_meta.get('reason', 'default-dev')})")
    for idx, item in enumerate(report.get("variants") or [], start=1):
        pass_pct = round(float(item.get("passRate", 0)) * 100)
        typer.echo(f"{idx}. {item.get('name', 'variant')} -> score {item.get('score', 0)} • pass {pass_pct}%")
    winner = report.get("winner") or {}
    if winner:
        typer.echo(f"Winner: {winner.get('name', 'n/a')} ({winner.get('score', 0)})")
    if report.get("reportPath"):
        typer.echo(f"Report: {report.get('reportPath')}")


@eval_app.command("report")
def eval_report(
    last: bool = typer.Option(False, "--last", help="Load most recent report."),
    timestamp: str = typer.Option("", "--timestamp", help="Load report by timestamp/report id."),
    list_only: bool = typer.Option(False, "--list", help="List recent reports."),
    limit: int = typer.Option(20, "--limit", help="Max reports for --list."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    try:
        if list_only:
            reports = list_eval_reports(root_dir=str(Path.cwd()), limit=max(1, int(limit or 20)))
            if json_out:
                typer.echo(json.dumps({"reports": reports}, indent=2))
                return
            if not reports:
                typer.echo("No eval reports found.")
                return
            typer.echo("\n🗂 Eval Reports")
            for idx, item in enumerate(reports, start=1):
                pass_pct = round(float(item.get("passRate", 0)) * 100)
                typer.echo(
                    f"{idx}. {item.get('id')} • {item.get('mode')}/{item.get('profile')} • score {float(item.get('score', 0)):.3f} • pass {pass_pct}%"
                )
                typer.echo(f"   {item.get('path')}")
            return

        report = load_eval_report(
            root_dir=str(Path.cwd()),
            timestamp=timestamp,
            last=bool(last or not timestamp),
        )
        if json_out:
            typer.echo(json.dumps(report, indent=2))
            return

        typer.echo("\n📊 Eval Report")
        typer.echo(f"Report: {report.get('reportId', 'latest')}")
        typer.echo(f"Corpus size: {report.get('corpusSize', 0)} (executed {report.get('executedCases', 0)}) • Mode: {report.get('mode')} • Profile: {report.get('profile')}")
        env_meta = report.get("environment") or {}
        typer.echo(f"Environment: {env_meta.get('resolved', 'dev')} ({env_meta.get('reason', 'default-dev')})")
        for idx, item in enumerate(report.get("variants") or [], start=1):
            pass_pct = round(float(item.get("passRate", 0)) * 100)
            typer.echo(f"{idx}. {item.get('name', 'variant')} -> score {item.get('score', 0)} • pass {pass_pct}%")
        winner = report.get("winner") or {}
        if winner:
            typer.echo(f"Winner: {winner.get('name', 'n/a')} ({winner.get('score', 0)})")
        if report.get("reportPath"):
            typer.echo(f"Path: {report.get('reportPath')}")
    except Exception as exc:
        typer.echo(str(exc), err=True)
        raise typer.Exit(1)


@fix_app.callback()
def fix(
    ctx: typer.Context,
    log_file: Optional[Path] = typer.Argument(None, exists=False),
    log: Optional[Path] = typer.Option(None, "--log"),
    incident_id: Optional[str] = typer.Option(None, "--incident-id"),
    stdin: bool = typer.Option(False, "--stdin"),
    block: int = typer.Option(0, "--block"),
    max_blocks: int = typer.Option(20, "--max-blocks"),
    max_lines_per_block: int = typer.Option(120, "--max-lines-per-block"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    max_files: int = typer.Option(4, "--max-files"),
    context_lines: int = typer.Option(80, "--context-lines"),
    max_file_bytes: int = typer.Option(200000, "--max-file-bytes"),
    full_file: bool = typer.Option(False, "--full-file"),
    snippet: bool = typer.Option(False, "--snippet"),
    include: Optional[list[Path]] = typer.Option(None, "--include"),
    out: Optional[Path] = typer.Option(None, "--out"),
    diff_only: bool = typer.Option(False, "--diff-only"),
    code_only: bool = typer.Option(False, "--code-only"),
    apply: bool = typer.Option(False, "--apply"),
    apply_check: bool = typer.Option(False, "--apply-check"),
    apply_stage: bool = typer.Option(False, "--apply-stage"),
    apply_backup: Optional[Path] = typer.Option(None, "--apply-backup"),
    apply_rollback: bool = typer.Option(False, "--apply-rollback"),
    tui: bool = typer.Option(False, "--tui"),
    test: Optional[str] = typer.Option(None, "--test"),
    watch: bool = typer.Option(False, "--watch"),
    watch_interval: float = typer.Option(1.0, "--watch-interval"),
    auto_apply_safe: bool = typer.Option(False, "--auto-apply-safe"),
    auto_apply_max_lines: int = typer.Option(6, "--auto-apply-max-lines"),
    auto_iterate: bool = typer.Option(False, "--auto-iterate/--self-heal"),
    max_attempts: int = typer.Option(3, "--max-attempts"),
    validate: Optional[str] = typer.Option(None, "--validate"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
    policy: bool = typer.Option(True, "--policy/--no-policy"),
    policy_max_line: int = typer.Option(140, "--policy-max-line"),
    stream_commentary: bool = typer.Option(False, "--stream-commentary"),
):
    if ctx.invoked_subcommand is not None:
        return
    if dry_run:
        return
    progress = None
    if not raw and not json_out and not compact:
        progress = Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True)
        progress.start()
        task = progress.add_task("Reading error log...", total=None)
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    effective_test = validate or test
    effective_apply_rollback = bool(apply_rollback or auto_iterate)
    if stdin:
        log_text = read_stdin()
    else:
        target = log or log_file
        if incident_id:
            pool = get_runtime_events(workspace_root=Path.cwd(), limit=1000)
            event = next((item for item in pool if item.get("id") == incident_id), None)
            if not event or not event.get("block"):
                render_error(f"Incident id not found: {incident_id}", theme or get_config("theme"))
                raise typer.Exit(1)
            log_text = str(event.get("block") or "")
        else:
            if target is None:
                log_text = read_stdin()
            else:
                try:
                    log_text = target.read_text()
                except Exception:
                    pool = get_runtime_events(workspace_root=Path.cwd(), limit=1000)
                    event = next((item for item in pool if item.get("id") == str(target)), None)
                    if not event or not event.get("block"):
                        raise
                    log_text = str(event.get("block") or "")
    if progress:
        progress.update(task, description="Collecting context...")
    if not log_text.strip():
        render_error("No error log provided.", theme or get_config("theme"))
        raise typer.Exit(1)
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)

    def count_changed_lines(diff_body: str) -> int:
        count = 0
        for line in diff_body.splitlines():
            if line.startswith("+++"):
                continue
            if line.startswith("---"):
                continue
            if line.startswith("diff --git") or line.startswith("index ") or line.startswith("@@"):
                continue
            if line.startswith("+") or line.startswith("-"):
                count += 1
        return count

    def apply_diff(diff_body: str, check_only: bool = False):
        patch_path = _write_temp_patch(diff_body)
        if apply_backup:
            apply_backup.write_text(diff_body if diff_body.endswith("\n") else f"{diff_body}\n")
        try:
            res = subprocess.run(["git", "apply", "--check", str(patch_path)], capture_output=True, text=True)
            if res.returncode != 0:
                render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)
            if check_only:
                typer.echo("Diff applies cleanly (check only).")
                return None
            touched_paths = [str(p) for p in extract_diff_paths(diff_body, command="fix", mode="fix", source="cli-python", record=False)]
            rollback_state = capture_snapshot(
                [Path(p) for p in touched_paths],
                Path.cwd(),
                command="fix",
                mode="fix",
            source="cli-python",
        )
            res = subprocess.run(["git", "apply", str(patch_path)], capture_output=True, text=True)
            if res.returncode != 0:
                render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)
            typer.echo("Diff applied to working tree.")
            if apply_stage:
                if touched_paths:
                    subprocess.run(["git", "add", "--", *touched_paths], check=False)
                else:
                    subprocess.run(["git", "add", "-A"], check=False)
            return rollback_state
        finally:
            try:
                patch_path.unlink()
            except OSError:
                pass

    def parse_unified_diff(diff_body: str):
        lines = diff_body.splitlines()
        files = []
        current = None
        current_hunk = None

        def start_file(line: str):
            nonlocal current, current_hunk
            if current:
                files.append(current)
            current = {"header": [line], "hunks": [], "path": ""}
            current_hunk = None

        for line in lines:
            if line.startswith("diff --git"):
                start_file(line)
                continue
            if not current and (line.startswith("--- ") or line.startswith("+++ ")):
                start_file("diff --git")
            if not current:
                continue
            if line.startswith("@@"):
                current_hunk = {"header": line, "lines": [line]}
                current["hunks"].append(current_hunk)
                continue
            if current_hunk:
                current_hunk["lines"].append(line)
            else:
                current["header"].append(line)
                if line.startswith("+++ "):
                    current["path"] = line.replace("+++ b/", "").replace("+++ ", "").strip()
        if current:
            files.append(current)
        return files

    def build_selected_diff(files, selected):
        output = []
        for file_idx, file in enumerate(files):
            selected_hunks = [h for idx, h in enumerate(file["hunks"]) if selected.get(f"{file_idx}:{idx}")]
            if not selected_hunks:
                continue
            output.extend(file["header"])
            for hunk in selected_hunks:
                output.extend(hunk["lines"])
        return "\n".join(output).strip()

    def run_fix_tui(files):
        import curses
        hunks = []
        for f_idx, file in enumerate(files):
            for h_idx, hunk in enumerate(file["hunks"]):
                label = f"{file.get('path') or 'unknown'} {hunk['header']}"
                hunks.append({"id": f"{f_idx}:{h_idx}", "label": label})
        if not hunks:
            return False, {}
        selected = {h["id"]: True for h in hunks}

        def draw(stdscr):
            curses.curs_set(0)
            index = 0
            while True:
                stdscr.erase()
                rows, cols = stdscr.getmaxyx()
                visible = max(5, rows - 6)
                start = max(0, min(index - visible // 2, len(hunks) - visible))
                end = min(len(hunks), start + visible)
                stdscr.addnstr(0, 0, "ErrPilot Fix Review (TUI)", cols - 1)
                stdscr.addnstr(1, 0, "↑/↓ move · space toggle · a toggle all · enter apply · q quit", cols - 1)
                stdscr.addnstr(2, 0, "—" * min(cols - 1, 48), cols - 1)
                line = 3
                for i in range(start, end):
                    mark = "[x]" if selected[hunks[i]["id"]] else "[ ]"
                    cursor = ">" if i == index else " "
                    stdscr.addnstr(line, 0, f"{cursor} {mark} {hunks[i]['label']}", cols - 1)
                    line += 1
                stdscr.refresh()
                ch = stdscr.getch()
                if ch in (ord('q'), 27):
                    return False
                if ch in (10, 13):
                    return True
                if ch == ord(' '):
                    selected[hunks[index]["id"]] = not selected[hunks[index]["id"]]
                if ch == ord('a'):
                    all_selected = all(selected.values())
                    for h in hunks:
                        selected[h["id"]] = not all_selected
                if ch == curses.KEY_UP:
                    index = max(0, index - 1)
                if ch == curses.KEY_DOWN:
                    index = min(len(hunks) - 1, index + 1)

        apply_selected = curses.wrapper(draw)
        return apply_selected, selected

    def run_fix_once(text: str, tag: str = "fix"):
        context_payload = build_fix_context(
            text,
            Path.cwd(),
            max_files,
            context_lines,
            max_file_bytes,
            max_blocks=max_blocks,
            max_lines_per_block=max_lines_per_block,
            block_index=block,
            include=[str(p) for p in include] if include else None,
            full_file=full_file,
            snippet_only=snippet,
        )
        error_block = context_payload["error_block"]
        context_text = context_payload["context_text"]
        if progress:
            progress.update(task, description="Analyzing with provider...")
        try:
            result = analyze_fix_detailed(error_block, {
                "provider": provider,
                "model": model,
                "api_key": api_key,
                "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "telemetry": telemetry,
            "telemetry_endpoint": telemetry_endpoint,
            "telemetry_env": telemetry_env,
            "telemetry_timeout_ms": telemetry_timeout_ms,
            "telemetry_sample_rate": telemetry_sample_rate,
            "telemetry_max_payload_bytes": telemetry_max_payload_bytes,
                "extra_context": context_text,
                "cache": cache,
                "cache_ttl_hours": cache_ttl,
                "redact": redact,
                "redact_emails": redact_emails,
                "timeout": timeout,
                "retries": retries,
                "retry_backoff": retry_backoff,
                "prompt_name": prompt,
                "prompt_top_k": prompt_top_k,
                "prompt_max_chars": prompt_max_chars,
                "prompt_env": prompt_env,
                "prompt_custom_paths": prompt_custom_paths,
                "mcp": mcp,
                "mcp_timeout_ms": mcp_timeout_ms,
                "mcp_max_context_chars": mcp_max_context_chars,
                "mcp_max_calls": mcp_max_calls,
                "mcp_env": mcp_env,
                "mcp_custom_paths": mcp_custom_paths,
                "rag": rag,
                "rag_top_k": rag_top_k,
                "rag_max_chars": rag_max_chars,
                "rag_env": rag_env,
                "multi_agent": multi_agent,
                "triage_env": triage_env,
                "triage_profile": triage_profile,
                "calibrate_confidence": not no_calibrate_confidence,
                "skills": skills,
                "skills_env": skills_env,
                "memory": memory,
                "memory_top_k": memory_top_k,
                "memory_max_chars": memory_max_chars,
                "memory_env": memory_env,
            })
        except Exception as exc:
            if progress:
                progress.stop()
            render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        if progress:
            progress.stop()

        output = _redact_cli_output(result["raw"], redact, redact_emails)
        if raw:
            if out:
                out.write_text(output)
            typer.echo(output)
        elif json_out:
            if out:
                out.write_text(output)
            typer.echo(json.dumps({"meta": result["meta"], "raw": output}, indent=2))
        else:
            if debug:
                output += "\n\n🧪 Debug\n" + format_debug(result["meta"])
            if diff_only:
                output = extract_diff(output) or output
            if code_only:
                output = extract_patched_files(output) or output
            if out:
                out.write_text(output)
            if not apply and not diff_only and not code_only:
                diff_section = extract_diff(output)
                render_output(diff_section or output, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)
            else:
                render_output(output, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)

        diff_section = extract_diff(result["raw"])
        diff_body = _normalize_diff_body(diff_section) if diff_section else ""

        if policy and diff_body:
            from .policy import run_policy_checks
            policy_report = run_policy_checks(diff_body, max_line_length=policy_max_line)
            if policy_report.get("violations"):
                violations = policy_report["violations"]
                high = [v for v in violations if v.get("severity") == "high"]
                medium = [v for v in violations if v.get("severity") == "medium"]
                low = [v for v in violations if v.get("severity") == "low"]
                typer.echo(f"\n🛡️  Policy Check: {len(violations)} violation(s) found")
                if high:
                    typer.echo(f"  🔴 High: {len(high)}")
                    for v in high[:3]:
                        typer.echo(f"     - [{v.get('id')}] {v.get('message', '')[:80]}")
                if medium:
                    typer.echo(f"  🟡 Medium: {len(medium)}")
                if low:
                    typer.echo(f"  🟢 Low: {len(low)}")
                if debug:
                    typer.echo("\n" + json.dumps(policy_report, indent=2))

        if stream_commentary and diff_body:
            typer.echo("\n📡 Streaming Diff Intelligence:")
            hunks = stream_diff_commentary(diff_body, on_chunk=typer.echo)
            if debug:
                typer.echo("\n" + json.dumps(hunks, indent=2))

        applied = False
        rollback_state = None
        handled_by_tui = False
        if tui and diff_body:
            files = parse_unified_diff(diff_body)
            apply_selected, selected = run_fix_tui(files)
            handled_by_tui = True
            if apply_selected:
                selected_diff = build_selected_diff(files, selected)
                if selected_diff:
                    rollback_state = apply_diff(selected_diff, check_only=False)
                    applied = True
                else:
                    typer.echo("No hunks selected.")
            else:
                typer.echo("Fix review canceled.")

        if not handled_by_tui and (apply or apply_check) and diff_body:
            rollback_state = apply_diff(diff_body, check_only=apply_check and not apply)
            if not apply_check:
                applied = True
        elif not handled_by_tui and auto_apply_safe and diff_body:
            changed = count_changed_lines(diff_body)
            if changed <= auto_apply_max_lines:
                typer.echo(f"Auto-apply safe: applying tiny diff ({changed} changed line{'s' if changed != 1 else ''}).")
                rollback_state = apply_diff(diff_body, check_only=False)
                applied = True
            else:
                typer.echo(f"Auto-apply safe skipped: {changed} changed lines exceeds limit ({auto_apply_max_lines}).")

        validation_ok = True
        if effective_test:
            if not applied:
                typer.echo("Skipping tests: --validate/--test requires --apply or --auto-apply-safe.")
            else:
                try:
                    res = _run_validation_command(effective_test, cwd=Path.cwd())
                except subprocess.TimeoutExpired:
                    typer.echo("Tests timed out; treating as failure.")
                    res = None
                validation_ok = bool(res is not None and res.returncode == 0)
                command_label = "self-heal" if str(tag or "").startswith("self-heal") else str(tag or "fix")
                record_fix_outcome({
                    "command": command_label,
                    "language": str(result.get("meta", {}).get("language") or "unknown"),
                    "provider": str(result.get("meta", {}).get("provider") or "unknown"),
                    "model": str(result.get("meta", {}).get("model") or "unknown"),
                    "success": validation_ok,
                    "score": result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                    "level": str(result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                    "source": "validate",
                })
                if not validation_ok and effective_apply_rollback:
                    if rollback_state:
                        restore_snapshot(
                            rollback_state,
                            unstage=bool(apply_stage),
                            command="fix",
                            mode="fix",
                            source="cli-python",
                        )
                    typer.echo("Tests failed; changes rolled back.")

        return {"diff_body": diff_body, "validation_ok": validation_ok}

    if watch:
        if stdin:
            render_error("Watch mode cannot be used with --stdin.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        target = log or log_file
        if not target:
            render_error("Watch mode requires a log file path.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        last_mtime = 0.0
        last_hash = ""
        typer.echo(f"Live Fix Mode: watching {target}")
        while True:
            try:
                stat = target.stat()
                if stat.st_mtime > last_mtime:
                    last_mtime = stat.st_mtime
                    text = target.read_text()
                    run_out = run_fix_once(text, tag="watch")
                    diff_body = run_out.get("diff_body") or ""
                    if diff_body:
                        h = hashlib.sha1(diff_body.encode("utf-8")).hexdigest()
                        if h == last_hash:
                            typer.echo("Diff unchanged; skipping apply.")
                        else:
                            last_hash = h
                time.sleep(watch_interval)
            except KeyboardInterrupt:
                break
        return

    if auto_iterate:
        if not validate:
            render_error("Auto-iterate requires --validate '<command>'.", theme or get_config("theme"))
            raise typer.Exit(1)
        if not apply:
            apply = True
        iterative_log = log_text
        for attempt in range(1, max(1, int(max_attempts)) + 1):
            typer.echo(f"Self-heal attempt {attempt}/{max(1, int(max_attempts))}")
            out = run_fix_once(iterative_log, tag=f"self-heal-{attempt}")
            if out.get("validation_ok"):
                typer.echo(f"Self-heal succeeded on attempt {attempt}.")
                return
            iterative_log = f"{log_text}\n\nPrevious attempt failed validation command: {validate}\nRetry with a safer and more targeted patch."
        render_error(f"Self-heal exhausted {max_attempts} attempts without passing validation.", theme or get_config("theme"))
        raise typer.Exit(1)

    run_fix_once(log_text)


@fix_app.command("pwd")
def fix_pwd(
    goal: Optional[str] = typer.Argument(None),
    file: Optional[list[Path]] = typer.Option(None, "--file"),
    dir: Optional[list[Path]] = typer.Option(None, "--dir"),
    discover: bool = typer.Option(False, "--discover", "-d"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    max_files: int = typer.Option(6, "--max-files"),
    context_lines: int = typer.Option(80, "--context-lines"),
    max_file_bytes: int = typer.Option(200000, "--max-file-bytes"),
    apply: bool = typer.Option(False, "--apply"),
    security: bool = typer.Option(False, "--security"),
    apply_check: bool = typer.Option(False, "--apply-check"),
    apply_stage: bool = typer.Option(False, "--apply-stage"),
    apply_backup: Optional[Path] = typer.Option(None, "--apply-backup"),
    apply_rollback: bool = typer.Option(False, "--apply-rollback"),
    test: Optional[str] = typer.Option(None, "--test"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    progress = None
    if not raw and not json_out and not compact:
        progress = Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True)
        progress.start()
        task = progress.add_task("Collecting context...", total=None)
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)
    files = [str(p) for p in file] if file else []
    dirs = [str(p) for p in dir] if dir else []
    if discover:
        dirs.append(str(Path.cwd()))
    if not files and not dirs:
        render_error("No files provided. Use --file, --dir, or --discover.", theme or get_config("theme"))
        raise typer.Exit(1)
    ctx = build_context(
        files + dirs,
        Path.cwd(),
        max_files,
        context_lines,
        max_file_bytes,
        command="fix/pwd",
        mode="fix",
        source="cli-python",
    )
    context_text = ctx["context_text"]
    detection_text = build_detection_text(ctx.get("files", []))
    detection = detect_language(detection_text)
    if progress:
        progress.update(task, description="Analyzing project...")
    prompt_goal = goal or "Review the provided project context, identify likely issues, and propose safe fixes."
    if security:
        prompt_goal = f"{prompt_goal}\nFocus on defensive security hardening and safe fixes."
    result = analyze_fix_detailed(prompt_goal, {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "extra_context": context_text,
            "cache": cache,
            "cache_ttl_hours": cache_ttl,
            "redact": redact,
            "redact_emails": redact_emails,
            "timeout": timeout,
            "retries": retries,
            "retry_backoff": retry_backoff,
            "language_hint": detection if detection.get("language") != "unknown" else None,
            "prompt_name": prompt,
            "prompt_top_k": prompt_top_k,
            "prompt_max_chars": prompt_max_chars,
            "prompt_env": prompt_env,
            "prompt_custom_paths": prompt_custom_paths,
            "mcp": mcp,
            "mcp_timeout_ms": mcp_timeout_ms,
            "mcp_max_context_chars": mcp_max_context_chars,
            "mcp_max_calls": mcp_max_calls,
            "mcp_env": mcp_env,
            "mcp_custom_paths": mcp_custom_paths,
            "rag": rag,
            "rag_top_k": rag_top_k,
            "rag_max_chars": rag_max_chars,
            "rag_env": rag_env,
                "multi_agent": multi_agent,
                "triage_env": triage_env,
                "triage_profile": triage_profile,
                "telemetry": telemetry,
                "telemetry_endpoint": telemetry_endpoint,
                "telemetry_env": telemetry_env,
                "telemetry_timeout_ms": telemetry_timeout_ms,
                "telemetry_sample_rate": telemetry_sample_rate,
                "telemetry_max_payload_bytes": telemetry_max_payload_bytes,
                "calibrate_confidence": not no_calibrate_confidence,
            "skills": skills,
            "skills_env": skills_env,
            "memory": memory,
            "memory_top_k": memory_top_k,
            "memory_max_chars": memory_max_chars,
            "memory_env": memory_env,
        })
    if progress:
        progress.stop()
    if raw:
        typer.echo(result["raw"])
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": result["raw"]}, indent=2))
    else:
        if ctx.get("files"):
            table = Table(title="Files Included")
            table.add_column("File")
            table.add_column("Status")
            table.add_column("Size")
            console = Console()
            for entry in ctx["files"]:
                if entry.get("missing"):
                    table.add_row(str(entry["file"]), "missing", "-")
                else:
                    size = entry.get("bytes", 0) or 0
                    table.add_row(str(entry["file"]), "ok", f"{size}b")
            console.print(table)
            total_bytes = ctx.get("total_bytes") or 0
            typer.echo(f"Total size: {total_bytes}b")
            typer.echo(f"Detected language: {detection.get('language')}")
            typer.echo(f"Top extensions: {summarize_extensions(ctx.get('files', []))}")
        output = _redact_cli_output(result["raw"], redact, redact_emails)
        if debug:
            output += "\n\n🧪 Debug\n" + format_debug(result["meta"])
    render_output(output, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)

    if apply or apply_check:
        diff_section = extract_diff(result["raw"])
        if not diff_section:
            render_error("No diff section found in fix response.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        diff_body = _normalize_diff_body(diff_section)
        if not diff_body:
            render_error("Diff section is empty.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        patch_path = _write_temp_patch(diff_body)
        if apply_backup:
            apply_backup.write_text(diff_body if diff_body.endswith("\n") else f"{diff_body}\n")
        try:
            res = subprocess.run(["git", "apply", "--check", str(patch_path)], capture_output=True, text=True)
            if res.returncode != 0:
                render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)
            if apply_check and not apply:
                typer.echo("Diff applies cleanly (check only).")
            else:
                touched_paths = [str(p) for p in extract_diff_paths(diff_body, command="fix pwd", mode="fix", source="cli-python", record=False)]
                rollback_state = capture_snapshot(
                    [Path(p) for p in touched_paths],
                    Path.cwd(),
                    command="fix pwd",
                    mode="fix",
                    source="cli-python",
                )
                res = subprocess.run(["git", "apply", str(patch_path)], capture_output=True, text=True)
                if res.returncode != 0:
                    render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                    raise typer.Exit(1)
                typer.echo("Diff applied to working tree.")
                if apply_stage:
                    if touched_paths:
                        subprocess.run(["git", "add", "--", *touched_paths], check=False)
                    else:
                        subprocess.run(["git", "add", "-A"], check=False)
        finally:
            try:
                patch_path.unlink()
            except OSError:
                pass
        if test:
            if not apply:
                typer.echo("Skipping tests: --test requires --apply.")
            else:
                try:
                    res = _run_validation_command(test, cwd=Path.cwd())
                except subprocess.TimeoutExpired:
                    typer.echo("Tests timed out; treating as failure.")
                    res = None
                success = bool(res is not None and res.returncode == 0)
                record_fix_outcome({
                    "command": "fix pwd",
                    "language": str(result.get("meta", {}).get("language") or "unknown"),
                    "provider": str(result.get("meta", {}).get("provider") or "unknown"),
                    "model": str(result.get("meta", {}).get("model") or "unknown"),
                    "success": success,
                    "score": result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                    "level": str(result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                    "source": "validate",
                })
                if not success and apply_rollback:
                    restore_snapshot(
                        rollback_state,
                        unstage=bool(apply_stage),
                        command="fix pwd",
                        mode="fix",
                        source="cli-python",
                    )
                    typer.echo("Tests failed; changes rolled back.")



@fix_app.command("project")
def fix_project(
    goal: Optional[str] = typer.Argument(None),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    max_files: int = typer.Option(12, "--max-files"),
    context_lines: int = typer.Option(80, "--context-lines"),
    max_file_bytes: int = typer.Option(200000, "--max-file-bytes"),
    apply: bool = typer.Option(False, "--apply"),
    security: bool = typer.Option(False, "--security"),
    apply_check: bool = typer.Option(False, "--apply-check"),
    apply_stage: bool = typer.Option(False, "--apply-stage"),
    apply_backup: Optional[Path] = typer.Option(None, "--apply-backup"),
    apply_rollback: bool = typer.Option(False, "--apply-rollback"),
    test: Optional[str] = typer.Option(None, "--test"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    if dry_run:
        return
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    progress = None
    if not raw and not json_out and not compact:
        progress = Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True)
        progress.start()
        task = progress.add_task("Scanning project...", total=None)
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)

    files = discover_project_files(Path.cwd(), max_files)
    inferred = infer_language_from_files(files)
    files = prioritize_files(files, inferred)
    ctx = build_context(
        [str(p) for p in files],
        Path.cwd(),
        max_files,
        context_lines,
        max_file_bytes,
        command="fix/project",
        mode="fix",
        source="cli-python",
    )
    context_text = ctx["context_text"]
    detection_text = build_detection_text(ctx.get("files", []))
    detection = detect_language(detection_text)
    if progress:
        progress.update(task, description="Analyzing project...")
    prompt_goal = goal or "Review the project context, identify likely issues, and propose safe minimal fixes with a unified diff."
    if security:
        prompt_goal = f"{prompt_goal}\nFocus on defensive security hardening and safe fixes."
    try:
        result = analyze_fix_detailed(prompt_goal, {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "extra_context": context_text,
            "cache": cache,
            "cache_ttl_hours": cache_ttl,
            "redact": redact,
            "redact_emails": redact_emails,
            "timeout": timeout,
            "retries": retries,
            "retry_backoff": retry_backoff,
            "language_hint": detection if detection.get("language") != "unknown" else None,
            "prompt_name": prompt,
            "prompt_top_k": prompt_top_k,
            "prompt_max_chars": prompt_max_chars,
            "prompt_env": prompt_env,
            "prompt_custom_paths": prompt_custom_paths,
            "mcp": mcp,
            "mcp_timeout_ms": mcp_timeout_ms,
            "mcp_max_context_chars": mcp_max_context_chars,
            "mcp_max_calls": mcp_max_calls,
            "mcp_env": mcp_env,
            "mcp_custom_paths": mcp_custom_paths,
            "rag": rag,
            "rag_top_k": rag_top_k,
            "rag_max_chars": rag_max_chars,
            "rag_env": rag_env,
            "multi_agent": multi_agent,
            "triage_env": triage_env,
            "triage_profile": triage_profile,
            "telemetry": telemetry,
            "telemetry_endpoint": telemetry_endpoint,
            "telemetry_env": telemetry_env,
            "telemetry_timeout_ms": telemetry_timeout_ms,
            "telemetry_sample_rate": telemetry_sample_rate,
            "telemetry_max_payload_bytes": telemetry_max_payload_bytes,
            "calibrate_confidence": not no_calibrate_confidence,
            "skills": skills,
            "skills_env": skills_env,
            "memory": memory,
            "memory_top_k": memory_top_k,
            "memory_max_chars": memory_max_chars,
            "memory_env": memory_env,
        })
    except Exception as exc:
        if progress:
            progress.stop()
        render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)
    if progress:
        progress.stop()

    output = _redact_cli_output(result["raw"], redact, redact_emails)
    if raw:
        typer.echo(output)
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": output}, indent=2))
    else:
        if ctx.get("files"):
            table = Table(title="Files Included")
            table.add_column("File")
            table.add_column("Status")
            table.add_column("Size")
            console = Console()
            for entry in ctx["files"]:
                if entry.get("missing"):
                    table.add_row(str(entry["file"]), "missing", "-")
                else:
                    size = entry.get("bytes", 0) or 0
                    table.add_row(str(entry["file"]), "ok", f"{size}b")
            console.print(table)
            total_bytes = ctx.get("total_bytes") or 0
            typer.echo(f"Total size: {total_bytes}b")
            typer.echo(f"Detected language: {detection.get('language')}")
            typer.echo(f"Top extensions: {summarize_extensions(ctx.get('files', []))}")
        if debug:
            output += "\n\n🧪 Debug\n" + format_debug(result["meta"])
        render_output(output, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)

    if apply or apply_check:
        diff_section = extract_diff(result["raw"])
        if not diff_section:
            render_error("No diff section found in fix response.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        diff_body = _normalize_diff_body(diff_section)
        if not diff_body:
            render_error("Diff section is empty.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        patch_path = _write_temp_patch(diff_body)
        if apply_backup:
            apply_backup.write_text(diff_body if diff_body.endswith("\n") else f"{diff_body}\n")
        try:
            res = subprocess.run(["git", "apply", "--check", str(patch_path)], capture_output=True, text=True)
            if res.returncode != 0:
                render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)
            if apply_check and not apply:
                typer.echo("Diff applies cleanly (check only).")
            else:
                touched_paths = [str(p) for p in extract_diff_paths(diff_body, command="fix project", mode="fix", source="cli-python", record=False)]
                rollback_state = capture_snapshot(
                    [Path(p) for p in touched_paths],
                    Path.cwd(),
                    command="fix project",
                    mode="fix",
                    source="cli-python",
                )
                res = subprocess.run(["git", "apply", str(patch_path)], capture_output=True, text=True)
                if res.returncode != 0:
                    render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                    raise typer.Exit(1)
                typer.echo("Diff applied to working tree.")
                if apply_stage:
                    if touched_paths:
                        subprocess.run(["git", "add", "--", *touched_paths], check=False)
                    else:
                        subprocess.run(["git", "add", "-A"], check=False)
        finally:
            try:
                patch_path.unlink()
            except OSError:
                pass
        if test:
            if not apply:
                typer.echo("Skipping tests: --test requires --apply.")
            else:
                try:
                    res = _run_validation_command(test, cwd=Path.cwd())
                except subprocess.TimeoutExpired:
                    typer.echo("Tests timed out; treating as failure.")
                    res = None
                success = bool(res is not None and res.returncode == 0)
                record_fix_outcome({
                    "command": "fix project",
                    "language": str(result.get("meta", {}).get("language") or "unknown"),
                    "provider": str(result.get("meta", {}).get("provider") or "unknown"),
                    "model": str(result.get("meta", {}).get("model") or "unknown"),
                    "success": success,
                    "score": result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                    "level": str(result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                    "source": "validate",
                })
                if not success and apply_rollback:
                    restore_snapshot(
                        rollback_state,
                        unstage=bool(apply_stage),
                        command="fix project",
                        mode="fix",
                        source="cli-python",
                    )
                    typer.echo("Tests failed; changes rolled back.")

@fix_app.command("heal")
def heal(
    log_file: Path = typer.Argument(..., help="Path to log file with error"),
    validate: str = typer.Option(..., "--validate", "-v", help="Validation command to run after applying fix"),
    max_attempts: int = typer.Option(3, "--max-attempts", help="Maximum number of fix attempts"),
    auto_apply_safe: bool = typer.Option(True, "--auto-apply-safe/--no-auto-apply", help="Auto-apply safe fixes"),
    auto_apply_max_lines: int = typer.Option(8, "--auto-apply-max-lines", help="Max lines for auto-apply"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
):
    """Self-healing fix loop: propose patch, apply, validate, rollback, retry."""
    if dry_run:
        return
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)

    try:
        log_text = log_file.read_text()
    except Exception as exc:
        render_error(f"Cannot read log file: {exc}", theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)

    if not log_text.strip():
        render_error("Log file is empty.", theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)

    with Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True) as progress:
        task = progress.add_task(f"Healing (attempt 1/{max_attempts})...", total=None)
        for attempt in range(1, max_attempts + 1):
            progress.update(task, description=f"Healing (attempt {attempt}/{max_attempts})...")
            try:
                result = analyze_fix_detailed(log_text, {
                    "provider": provider,
                    "model": model,
                    "api_key": api_key,
                    "base_url": base_url,
                    "provider_fallbacks": provider_fallbacks,
                    "provider_auto_fallback": provider_auto_fallback,
                    "cache": cache,
                    "cache_ttl_hours": cache_ttl,
                    "redact": redact,
                    "redact_emails": redact_emails,
                    "timeout": timeout,
                    "retries": retries,
                    "retry_backoff": retry_backoff,
                    "mcp": mcp,
                    "mcp_timeout_ms": mcp_timeout_ms,
                    "mcp_max_context_chars": mcp_max_context_chars,
                    "mcp_max_calls": mcp_max_calls,
                    "mcp_env": mcp_env,
                    "mcp_custom_paths": mcp_custom_paths,
                    "rag": rag,
                    "rag_top_k": rag_top_k,
                    "rag_max_chars": rag_max_chars,
                    "rag_env": rag_env,
                    "skills": skills,
                    "skills_env": skills_env,
                    "memory": memory,
                    "memory_top_k": memory_top_k,
                    "memory_max_chars": memory_max_chars,
                    "memory_env": memory_env,
                })
            except Exception as exc:
                progress.stop()
                render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)

            diff_section = extract_diff(result["raw"])
            if not diff_section:
                progress.stop()
                render_error("No diff found in fix response.", theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)

            diff_body = _normalize_diff_body(diff_section)
            if not diff_body:
                progress.stop()
                render_error("Diff section is empty.", theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)

            touched_paths = [str(p) for p in extract_diff_paths(diff_body, command="fix heal", mode="fix", source="cli-python", record=False)]
            rollback_state = capture_snapshot(
                [Path(p) for p in touched_paths],
                Path.cwd(),
                command="fix heal",
                mode="fix",
                source="cli-python",
            )

            patch_path = _write_temp_patch(diff_body)
            try:
                res = subprocess.run(["git", "apply", str(patch_path)], capture_output=True, text=True)
                if res.returncode != 0:
                    progress.stop()
                    render_error(res.stderr or res.stdout, theme or get_config("theme"), custom_themes, custom_only)
                    raise typer.Exit(1)
            finally:
                try:
                    patch_path.unlink()
                except OSError:
                    pass

            progress.update(task, description=f"Validating (attempt {attempt}/{max_attempts})...")
            try:
                test_res = _run_validation_command(validate, cwd=Path.cwd())
            except subprocess.TimeoutExpired:
                progress.stop()
                render_error(f"Validation timed out on attempt {attempt}.", theme or get_config("theme"), custom_themes, custom_only)
                raise typer.Exit(1)
            if test_res.returncode == 0:
                progress.stop()
                if debug:
                    typer.echo("\n🧪 Debug\n" + format_debug(result["meta"]))
                typer.echo(f"✅ Heal succeeded on attempt {attempt}")
                record_fix_outcome({
                    "command": "fix heal",
                    "language": str(result.get("meta", {}).get("language") or "unknown"),
                    "provider": str(result.get("meta", {}).get("provider") or "unknown"),
                    "model": str(result.get("meta", {}).get("model") or "unknown"),
                    "success": True,
                    "score": result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                    "level": str(result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                    "source": "validate",
                })
                return

            progress.update(task, description=f"Validation failed, rolling back (attempt {attempt}/{max_attempts})...")
            restore_snapshot(
                rollback_state,
                unstage=False,
                command="fix heal",
                mode="fix",
                source="cli-python",
            )
            record_fix_outcome({
                "command": "fix heal",
                "language": str(result.get("meta", {}).get("language") or "unknown"),
                "provider": str(result.get("meta", {}).get("provider") or "unknown"),
                "model": str(result.get("meta", {}).get("model") or "unknown"),
                "success": False,
                "score": result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                "level": str(result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                "source": "validate",
            })

        progress.stop()
        render_error(f"Heal failed after {max_attempts} attempts.", theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)

@app.command()
def run(
    command: list[str] = typer.Argument(...),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    context: Optional[list[str]] = typer.Option(None, "--context"),
    context_lines: int = typer.Option(80, "--context-lines"),
    context_max_files: int = typer.Option(4, "--context-max-files"),
    context_max_bytes: int = typer.Option(200000, "--context-max-bytes"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    security: bool = typer.Option(False, "--security"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    if dry_run:
        return
    cmd = " ".join(command)
    try:
        res = subprocess.run(
            list(command),
            capture_output=True,
            text=True,
            errors="replace",
            timeout=float(get_config("patch_preview_verify_timeout", 300) or 300),
        )
    except subprocess.TimeoutExpired:
        res = None
        typer.echo(f"Command timed out after {get_config('patch_preview_verify_timeout', 300)}s")
    if res is None or res.returncode == 0:
        if res is None:
            raise typer.Exit(1)
        typer.echo("Command completed successfully — no errors detected!")
        return
    error_output = res.stderr or res.stdout or f"Process exited with code {res.returncode}"
    extra_context = f"Command: {cmd}\nExit code: {res.returncode}"
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    if should_render_banner(json_out, raw, compact):
        render_banner(theme or get_config("theme"), __version__, custom_themes, custom_only)
    if context:
        extra_context += "\n\n" + build_context(
            context,
            Path.cwd(),
            context_max_files,
            context_lines,
            context_max_bytes,
            command="run",
            mode="analyze",
            source="cli-python",
        )["context_text"]
    if security:
        extra_context += "\n\nSecurity mode: Focus on defensive security hardening and safe fixes."

    wave = None
    if should_animate(json_out, raw, compact):
        wave = start_wave_animation(theme or get_config("theme"), custom_themes, custom_only)
    try:
        result = analyze_error_detailed(error_output, {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "extra_context": extra_context,
            "cache": cache,
            "cache_ttl_hours": cache_ttl,
            "redact": redact,
            "redact_emails": redact_emails,
            "timeout": timeout,
            "retries": retries,
            "retry_backoff": retry_backoff,
            "prompt_name": prompt,
            "prompt_top_k": prompt_top_k,
            "prompt_max_chars": prompt_max_chars,
            "prompt_env": prompt_env,
            "prompt_custom_paths": prompt_custom_paths,
            "mcp": mcp,
            "mcp_timeout_ms": mcp_timeout_ms,
            "mcp_max_context_chars": mcp_max_context_chars,
            "mcp_max_calls": mcp_max_calls,
            "mcp_env": mcp_env,
            "mcp_custom_paths": mcp_custom_paths,
            "rag": rag,
            "rag_top_k": rag_top_k,
            "rag_max_chars": rag_max_chars,
            "rag_env": rag_env,
            "multi_agent": multi_agent,
            "triage_env": triage_env,
            "triage_profile": triage_profile,
            "calibrate_confidence": not no_calibrate_confidence,
            "skills": skills,
            "skills_env": skills_env,
            "memory": memory,
            "memory_top_k": memory_top_k,
            "memory_max_chars": memory_max_chars,
            "memory_env": memory_env,
        })
    except Exception as exc:
        render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)
    finally:
        if wave:
            wave.set()
    ci_adapter = resolve_ci_mode(ci, ci_provider)
    if raw:
        typer.echo(result["raw"])
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": result["raw"]}, indent=2))
        if ci_adapter.get("enabled"):
            sections = parse_structured_response(result["raw"])
            loc = extract_location(error_output)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, provider=ci_adapter.get("provider"), **loc), err=True)
            typer.echo(build_annotation("notice", build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")), err=True)
            raise typer.Exit(1)
    else:
        formatted = format_response(result["raw"], result["meta"], theme or get_config("theme"))
        if debug:
            formatted += "\n\n🧪 Debug\n" + format_debug(result["meta"])
        if ci_adapter.get("enabled"):
            sections = parse_structured_response(result["raw"])
            loc = extract_location(error_output)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, provider=ci_adapter.get("provider"), **loc))
            typer.echo(build_annotation("notice", build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")))
            raise typer.Exit(1)
        render_output(formatted, theme or get_config("theme"), compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)


@app.command()
def diagnose(
    json_out: bool = typer.Option(False, "--json"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
):
    cfg = get_all_config()
    resolved = resolve_provider_config(
        provider,
        model,
        base_url,
        api_key,
        provider_fallbacks=provider_fallbacks,
        provider_auto_fallback=provider_auto_fallback,
    )
    fallback_providers = list(resolved.get("provider_fallbacks") or [])
    provider_auto_fallback = bool(resolved.get("provider_auto_fallback", True))
    prompt_count = 0
    try:
        prompt_count = len(list_prompt_template_meta())
    except Exception:
        prompt_count = 0
    prompt_dir = get_prompts_dir()
    provider_ready = False
    provider_type = resolved.get("type")
    base_url = resolved.get("base_url") or ""
    host = resolved.get("host") or ""
    if provider_type == "ollama":
        try:
            provider_ready = probe_ollama(resolved["host"], resolved["model"])  # type: ignore[arg-type]
        except Exception:
            provider_ready = False
    elif provider_type == "lmstudio":
        try:
            provider_ready = probe_lmstudio(resolved["host"], resolved["model"])  # type: ignore[arg-type]
        except Exception:
            provider_ready = False
    else:
        provider_ready = bool(resolved.get("api_key"))
    payload = {
        "python": sys.version.split()[0],
        "provider": resolved["provider"],
        "model": resolved["model"],
        "providerType": provider_type,
        "providerReady": provider_ready,
        "providerAutoFallback": provider_auto_fallback,
        "providerFallbacks": fallback_providers,
        "baseUrl": base_url,
        "host": host,
        "cache": bool(cfg.get("cache")),
        "cacheTtlHours": cfg.get("cache_ttl_hours"),
        "redaction": bool(cfg.get("redact")),
        "platform": sys.platform,
        "promptCount": prompt_count,
        "promptDir": prompt_dir,
    }
    syntax_probe = probe_syntax_checker_commands(timeout_ms=1200)
    payload["syntaxCheckerStatus"] = syntax_probe.get("checker_status")
    payload["syntaxCheckers"] = syntax_probe.get("checkers") or []
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🩺 ErrPilot Diagnostics")
    typer.echo(f"Node: python {sys.version.split()[0]}")
    typer.echo(f"Provider: {resolved['provider']} ({provider_type})")
    typer.echo(f"Model: {resolved['model']}")
    typer.echo(f"Provider ready: {'yes' if provider_ready else 'no'}")
    fallback_label = "auto+manual" if provider_auto_fallback else "manual only"
    fallback_chain = f" ({', '.join(fallback_providers)})" if fallback_providers else ""
    typer.echo(f"Provider fallback: {fallback_label}{fallback_chain}")
    if base_url:
        typer.echo(f"Base URL: {base_url}")
    if host:
        typer.echo(f"Host: {host}")
    typer.echo(f"Cache: {'enabled' if cfg.get('cache') else 'disabled'}")
    typer.echo(f"Prompts: {prompt_count} templates")
    typer.echo(f"Prompts dir: {prompt_dir}")
    typer.echo(str(syntax_probe.get("checker_status") or "Syntax checkers: none yet."))
    typer.echo("")


@app.command()
def quickstart():
    custom_themes, custom_only = get_theme_config()
    render_banner(get_config("theme"), __version__, custom_themes, custom_only)
    typer.echo("🔍 Checking environment...")
    cfg = resolve_provider_config(None, None, None, None)
    if cfg["type"] == "ollama":
        try:
            provider_ok = bool(probe_ollama(cfg["host"], cfg["model"]))
        except Exception:
            provider_ok = False
        typer.echo(f"  {'✔' if provider_ok else '✖'} Ollama detected")
    elif cfg["type"] == "lmstudio":
        try:
            provider_ok = bool(probe_lmstudio(cfg["host"], cfg["model"]))
        except Exception:
            provider_ok = False
        typer.echo(f"  {'✔' if provider_ok else '✖'} LM Studio detected")
    else:
        provider_ok = bool(cfg["api_key"])
    typer.echo(f"  {'✔' if provider_ok else '✖'} Provider ready: {cfg['provider']}")
    if not provider_ok:
        render_error(
            "Provider is not ready. Configure it before running real analyses.",
            get_config("theme"),
            custom_themes,
            custom_only,
        )
        typer.echo("  Try one of:")
        typer.echo("    ollama serve")
        typer.echo("    errpilot config set provider openai")
        typer.echo("    errpilot config set openaiKey sk-...")
        raise typer.Exit(1)
    typer.echo("\n🧪 Running sample error...")
    sample = "\n".join([
        "Traceback (most recent call last):",
        "  File \"app.py\", line 4, in <module>",
        "    result = \"Age: \" + 42",
        "TypeError: can only concatenate str (not \"int\") to str",
    ])
    try:
        result = analyze_error_detailed(sample, {})
    except Exception as exc:
        render_error(str(exc), get_config("theme"), custom_themes, custom_only)
        raise typer.Exit(1)
    formatted = format_response(result["raw"], result["meta"], get_config("theme"))
    render_output(formatted, get_config("theme"), custom_themes=custom_themes, custom_only=custom_only, highlight=True)


@providers_app.command("list")
def providers_list(
    provider: Optional[str] = typer.Option(None, "--provider"),
    active: bool = typer.Option(False, "--active"),
    json_out: bool = typer.Option(False, "--json"),
    jsonl: bool = typer.Option(False, "--jsonl"),
    perf: bool = typer.Option(False, "--perf"),
    env: bool = typer.Option(False, "--env"),
    missing: bool = typer.Option(False, "--missing"),
    details: bool = typer.Option(False, "--details"),
    hint_only: bool = typer.Option(False, "--hint-only"),
):
    presets = list_providers()
    metrics = get_provider_metrics() if perf else {}
    all_cfg = get_all_config()
    active_provider = all_cfg.get("provider") or "ollama"
    fallback_chain = _parse_csv_or_json_list(all_cfg.get("provider_fallbacks") or [])
    provider_auto_fallback = _normalize_optional_bool(all_cfg.get("provider_auto_fallback"), default=True)
    items = []
    for preset in presets:
        env_key = preset.api_key_env or ""
        cfg_key = preset.api_key_config or ""
        model_key = preset.model_config or ""
        env_value = os.getenv(env_key) if env_key else ""
        cfg_value = all_cfg.get(cfg_key) if cfg_key else ""
        has_key = True if preset.type in ("ollama", "lmstudio") else bool(env_value or cfg_value)
        items.append({
            "id": preset.id,
            "label": preset.label or preset.id,
            "type": preset.type,
            "baseUrl": preset.base_url,
            "apiKeyEnv": env_key,
            "apiKeyConfig": cfg_key,
            "modelConfig": model_key,
            "hasKey": has_key,
            "active": preset.id == active_provider,
            "fallbackProviders": fallback_chain if preset.id == active_provider else [],
            "fallbackAuto": bool(provider_auto_fallback) if preset.id == active_provider else False,
            "deprecated": bool(preset.deprecated),
            "perf": metrics.get(preset.id) if perf else None,
        })

    if not provider:
        items = [p for p in items if not p["deprecated"]]

    if provider:
        items = [p for p in items if p["id"] == provider]
        if not items:
            render_error(f"Unknown provider '{provider}'.", get_config("theme"))
            raise typer.Exit(1)

    if active:
        items = [p for p in items if p["active"]]

    if missing:
        items = [p for p in items if not p["hasKey"]]

    if hint_only:
        items = [p for p in items if not p["hasKey"]]

    if jsonl and hint_only:
        for p in items:
            if p.get("hasKey"):
                continue
            lines = []
            if p.get("apiKeyEnv"):
                lines.append(f"export {p['apiKeyEnv']}=YOUR_KEY")
            if p.get("apiKeyConfig"):
                lines.append(f"errpilot config set {p['apiKeyConfig']} YOUR_KEY")
            if lines:
                typer.echo(json.dumps({
                    "id": p["id"],
                    "hints": lines,
                    "baseUrl": p.get("baseUrl") or "",
                    "host": p.get("baseUrl") or "",
                }))
        return

    if json_out and hint_only:
        hints = []
        for p in items:
            if p.get("hasKey"):
                continue
            lines = []
            if p.get("apiKeyEnv"):
                lines.append(f"export {p['apiKeyEnv']}=YOUR_KEY")
            if p.get("apiKeyConfig"):
                lines.append(f"errpilot config set {p['apiKeyConfig']} YOUR_KEY")
            if lines:
                hints.append({
                    "id": p["id"],
                    "hints": lines,
                    "baseUrl": p.get("baseUrl") or "",
                    "host": p.get("baseUrl") or "",
                })
        typer.echo(json.dumps({"hints": hints}, indent=2))
        return

    if jsonl:
        for p in items:
            typer.echo(json.dumps(p))
        return

    if json_out:
        typer.echo(json.dumps(items, indent=2))
        return

    if hint_only:
        for p in items:
            if p.get("hasKey"):
                continue
            lines = []
            if p.get("apiKeyEnv"):
                lines.append(f"export {p['apiKeyEnv']}=YOUR_KEY")
            if p.get("apiKeyConfig"):
                lines.append(f"errpilot config set {p['apiKeyConfig']} YOUR_KEY")
            if lines:
                typer.echo(f"{p['id']}: " + " | ".join(lines))
        return

    if env:
        for p in items:
            if p["apiKeyEnv"]:
                typer.echo(f"export {p['apiKeyEnv']}=")
        return

    custom_themes, custom_only = get_theme_config()
    palette = get_theme(get_config("theme"), custom_themes, custom_only)
    console = Console()
    console.print("")
    console.print(f"[bold {palette['primary']}]  🔌 Providers[/]")
    console.print(f"[{palette['muted']}]  {'─' * 20}[/]")
    for p in items:
        status = f"[{palette['success']}]active[/]" if p["active"] else f"[{palette['muted']}]idle[/]"
        key_status = f"[{palette['success']}]key set[/]" if p["hasKey"] else f"[{palette['accent']}]key missing[/]"
        console.print(f"  [{palette['primary']}]{p['id']}[/] [{palette['muted']}]({p['label']})[/] — {status}, {key_status}")
        if perf and p.get("perf"):
            perf_entry = p["perf"]
            avg = int(perf_entry.get("avgLatencyMs", 0))
            last = int(perf_entry.get("lastLatencyMs", 0))
            rate = perf_entry.get("successRate", 0)
            model = perf_entry.get("lastModel") or ""
            model_label = f" · {model}" if model else ""
            console.print(f"    perf: avg {avg}ms · last {last}ms · {rate}% ok{model_label}")
        if details:
            if p["baseUrl"]:
                console.print(f"    baseUrl: {p['baseUrl']}")
            if p["apiKeyEnv"]:
                console.print(f"    env: {p['apiKeyEnv']}")
            if p["apiKeyConfig"]:
                console.print(f"    config: {p['apiKeyConfig']}")
            if p["modelConfig"]:
                console.print(f"    model: {p['modelConfig']}")
            console.print(f"    type: {p['type']}")
        if p["active"]:
            chain = p.get("fallbackProviders") or []
            mode = "auto+manual" if p.get("fallbackAuto") else "manual only"
            chain_text = ", ".join([str(item) for item in chain]) if chain else "(none)"
            console.print(f"    fallback: {mode} · manual chain {chain_text}")
    console.print("")


@providers_app.command("doctor")
def providers_doctor(
    provider: Optional[str] = typer.Option(None, "--provider"),
    active: bool = typer.Option(False, "--active"),
    model: Optional[str] = typer.Option(None, "--model"),
    timeout: int = typer.Option(5000, "--timeout"),
    auto: bool = typer.Option(False, "--auto"),
    probe: bool = typer.Option(False, "--probe"),
    latency: bool = typer.Option(False, "--latency"),
    hint_only: bool = typer.Option(False, "--hint-only"),
    jsonl: bool = typer.Option(False, "--jsonl"),
    doctor_all: bool = typer.Option(False, "--doctor-all"),
    all_models: Optional[int] = typer.Option(None, "--all-models"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    fix: bool = typer.Option(False, "--fix"),
    json_out: bool = typer.Option(False, "--json"),
):
    presets = list_providers()
    all_cfg = get_all_config()
    active_provider = all_cfg.get("provider") or "ollama"
    list_items = [p for p in presets if not p.deprecated]
    if provider:
        list_items = [p for p in list_items if p.id == provider]
        if not list_items:
            render_error(f"Unknown provider '{provider}'.", get_config("theme"))
            raise typer.Exit(1)
    if active:
        list_items = [p for p in list_items if p.id == active_provider]
    if doctor_all:
        list_items = [p for p in presets if not p.deprecated]

    results = []
    auto_results = []
    if auto:
        try:
            import requests
            candidates = [
                ("ollama", "http://localhost:11434/api/tags"),
                ("lmstudio", "http://localhost:1234/api/v1/models"),
                ("vllm", "http://localhost:8000/v1/models"),
                ("localai", "http://localhost:8080/v1/models"),
            ]
        except Exception:
            auto_results = []
        else:
            for name, url in candidates:
                try:
                    start = time.time()
                    res = requests.get(url, timeout=timeout / 1000)
                    auto_results.append({
                        "id": name,
                        "url": url,
                        "ok": res.ok,
                        "status": res.status_code,
                        "latency_ms": int((time.time() - start) * 1000),
                    })
                except Exception as exc:
                    auto_results.append({"id": name, "url": url, "ok": False, "status": None, "error": str(exc)})
    for preset in list_items:
        cfg = resolve_provider_config(preset.id, model, base_url, None, allow_missing=True)
        item = {
            "provider": cfg["provider"],
            "model": cfg["model"],
            "type": cfg["type"],
            "base_url": cfg.get("base_url"),
            "host": cfg.get("host"),
            "api_key_set": bool(cfg.get("api_key")) if cfg["type"] not in ("ollama", "lmstudio") else True,
        }
        if probe:
            if not cfg.get("model") or (cfg["type"] not in ("ollama", "lmstudio") and not cfg.get("api_key")):
                item["probe"] = False
            elif cfg["type"] == "ollama":
                detail = probe_ollama_detail(cfg["host"], cfg["model"], timeout=timeout / 1000)
                item["probe"] = detail.get("ok")
                item["probe_latency_ms"] = detail.get("latency_ms")
                item["probe_error"] = detail.get("error")
            elif cfg["type"] == "lmstudio":
                detail = probe_lmstudio_detail(cfg["host"], cfg["model"], timeout=timeout / 1000)
                item["probe"] = detail.get("ok")
                item["probe_latency_ms"] = detail.get("latency_ms")
                item["probe_error"] = detail.get("error")
            elif cfg["type"] == "anthropic":
                detail = probe_anthropic_detail(cfg["base_url"], cfg["api_key"], cfg["model"], timeout=timeout / 1000)
                item["probe"] = detail.get("ok")
                item["probe_latency_ms"] = detail.get("latency_ms")
                item["probe_error"] = detail.get("error")
            elif cfg["type"] == "google":
                detail = probe_google_detail(cfg["base_url"], cfg["api_key"], cfg["model"], timeout=timeout / 1000)
                item["probe"] = detail.get("ok")
                item["probe_latency_ms"] = detail.get("latency_ms")
                item["probe_error"] = detail.get("error")
            else:
                detail = probe_openai_compat_detail(cfg["base_url"], cfg["api_key"], cfg["model"], timeout=timeout / 1000)
                item["probe"] = detail.get("ok")
                item["probe_latency_ms"] = detail.get("latency_ms")
                item["probe_error"] = detail.get("error")
        if all_models:
            models = []
            discovery_message = get_model_discovery_message(preset.id, cfg.get("base_url") or "")
            if discovery_message:
                item["model_discovery_supported"] = False
                item["model_discovery_message"] = discovery_message
            else:
                try:
                    if cfg["type"] == "ollama":
                        start = time.time()
                        models = list_models_ollama(cfg["host"], timeout=timeout / 1000)
                        item["models_latency_ms"] = int((time.time() - start) * 1000)
                    elif cfg["type"] == "lmstudio":
                        start = time.time()
                        models = list_models_lmstudio(cfg["host"], timeout=timeout / 1000)
                        item["models_latency_ms"] = int((time.time() - start) * 1000)
                    else:
                        start = time.time()
                        models = list_models_openai_compat(cfg["base_url"], cfg["api_key"], timeout=timeout / 1000)
                        item["models_latency_ms"] = int((time.time() - start) * 1000)
                except Exception:
                    models = []
            item["models"] = models
            item["missing_model"] = cfg["model"] not in models if models else False
        if fix:
            suggestions = []
            if cfg["type"] not in ("ollama", "lmstudio"):
                if not cfg.get("api_key"):
                    if preset.api_key_env:
                        suggestions.append(f"export {preset.api_key_env}=YOUR_KEY")
                    if preset.api_key_config:
                        suggestions.append(f"errpilot config set {preset.api_key_config} YOUR_KEY")
            if not cfg.get("model") and preset.model_config:
                suggestions.append(f"errpilot config set {preset.model_config} <model>")
            if cfg["type"] == "ollama" and item.get("probe") is False:
                suggestions.append("ollama serve")
                suggestions.append("errpilot config set ollama_host http://localhost:11434")
            if cfg["type"] == "lmstudio" and item.get("probe") is False:
                suggestions.append("Start LM Studio server on http://localhost:1234")
                suggestions.append("errpilot config set lmstudio_host http://localhost:1234")
            if suggestions:
                item["suggestions"] = suggestions
        results.append(item)

    if jsonl and hint_only:
        for item in results:
            hints = []
            if item.get("missing_model") and item.get("model"):
                hints.append(f'model "{item.get("model")}" not found')
                hints.append("run: errpilot providers doctor --all-models")
            if item.get("probe") is False:
                hint = "probe failed"
                if item.get("probe_error"):
                    hint += f": {item.get('probe_error')}"
                hints.append(hint)
            if not item.get("api_key_set") and item.get("type") not in ("ollama", "lmstudio"):
                hints.append("API key missing")
            if fix and item.get("suggestions"):
                hints.extend(item.get("suggestions") or [])
            if hints:
                payload = {
                    "provider": item.get("provider"),
                    "hints": hints,
                    "base_url": item.get("base_url"),
                    "host": item.get("host"),
                }
                if latency:
                    payload["probe_latency_ms"] = item.get("probe_latency_ms")
                    payload["models_latency_ms"] = item.get("models_latency_ms")
                typer.echo(json.dumps(payload))
        if auto and auto_results:
            for entry in auto_results:
                payload = {"type": "auto", **entry}
                if not latency:
                    payload.pop("latency_ms", None)
                typer.echo(json.dumps(payload))
        return

    if jsonl:
        for item in results:
            payload = dict(item)
            if not latency:
                payload.pop("probe_latency_ms", None)
                payload.pop("models_latency_ms", None)
            typer.echo(json.dumps(payload))
        if auto and auto_results:
            for entry in auto_results:
                payload = {"type": "auto", **entry}
                if not latency:
                    payload.pop("latency_ms", None)
                typer.echo(json.dumps(payload))
        return

    if json_out and hint_only:
        hints_payload = []
        for item in results:
            hints = []
            if item.get("missing_model") and item.get("model"):
                hints.append(f'model "{item.get("model")}" not found')
                hints.append("run: errpilot providers doctor --all-models")
            if item.get("probe") is False:
                hint = "probe failed"
                if item.get("probe_error"):
                    hint += f": {item.get('probe_error')}"
                hints.append(hint)
            if not item.get("api_key_set") and item.get("type") not in ("ollama", "lmstudio"):
                hints.append("API key missing")
            if fix and item.get("suggestions"):
                hints.extend(item.get("suggestions") or [])
            if hints:
                hints_payload.append({
                    "provider": item.get("provider"),
                    "hints": hints,
                    "base_url": item.get("base_url"),
                    "host": item.get("host"),
                })
        if latency:
            auto_payload = [
                {
                    **entry,
                    "latency_ms": entry.get("latency_ms"),
                }
                for entry in auto_results
            ]
        else:
            auto_payload = [{k: v for k, v in entry.items() if k != "latency_ms"} for entry in auto_results]
        typer.echo(json.dumps({"hints": hints_payload, "auto": auto_payload}, indent=2))
        return

    if json_out:
        filtered = []
        for item in results:
            out = dict(item)
            if not latency:
                out.pop("probe_latency_ms", None)
                out.pop("models_latency_ms", None)
            filtered.append(out)
        if latency:
            auto_payload = [
                {
                    **entry,
                    "latency_ms": entry.get("latency_ms"),
                }
                for entry in auto_results
            ]
        else:
            auto_payload = [{k: v for k, v in entry.items() if k != "latency_ms"} for entry in auto_results]
        typer.echo(json.dumps({"results": filtered, "auto": auto_payload}, indent=2))
        return

    if hint_only:
        for item in results:
            hints = []
            if item.get("missing_model") and item.get("model"):
                hints.append(f'model "{item.get("model")}" not found')
                hints.append("run: errpilot providers doctor --all-models")
            if item.get("probe") is False:
                hint = "probe failed"
                if item.get("probe_error"):
                    hint += f": {item.get('probe_error')}"
                hints.append(hint)
            if not item.get("api_key_set") and item.get("type") not in ("ollama", "lmstudio"):
                hints.append("API key missing")
            if fix and item.get("suggestions"):
                hints.extend(item.get("suggestions") or [])
            if hints:
                typer.echo(f"{item.get('provider')}: " + " | ".join(hints))
        return

    typer.echo("\n🔎 Provider Doctor")
    if auto and auto_results:
        typer.echo("Auto-detect:")
        for item in auto_results:
            status = "up" if item.get("ok") else "down"
            typer.echo(f"  {item['id']}: {status} ({item['url']})")
        typer.echo("")
    for item in results:
        typer.echo(f"Provider: {item['provider']}")
        typer.echo(f"Model: {item['model']}")
        if item.get("base_url"):
            typer.echo(f"Base URL: {item['base_url']}")
        if item.get("host"):
            typer.echo(f"Host: {item['host']}")
        if item["type"] in ("ollama", "lmstudio"):
            typer.echo("Local provider configured.")
        else:
            typer.echo(f"API key set: {'yes' if item['api_key_set'] else 'no'}")
        if probe:
            typer.echo(f"Probe: {'ok' if item.get('probe') else 'failed'}")
            if latency and item.get("probe_latency_ms") is not None:
                typer.echo(f"Probe latency: {item['probe_latency_ms']}ms")
            if item.get("probe_error"):
                typer.echo(f"Probe error: {item['probe_error']}")
        if all_models:
            models = item.get("models") or []
            if models:
                typer.echo("\nModels:")
                for name in models[:all_models]:
                    typer.echo(f"  {name}")
                if len(models) > all_models:
                    typer.echo(f"  … and {len(models) - all_models} more")
                if item.get("missing_model"):
                    typer.echo(f"\n⚠️  Configured model not found: {item['model']}")
                    typer.echo("Hint: run `errpilot providers doctor --all-models` to list available models.")
                if latency and item.get("models_latency_ms") is not None:
                    typer.echo(f"\nModels latency: {item['models_latency_ms']}ms")
            else:
                typer.echo("\nModels: unavailable")
        if fix and item.get("suggestions"):
            typer.echo("\nSuggested fixes:")
            for line in item["suggestions"]:
                typer.echo(f"  {line}")
        typer.echo("")


@cache_app.command("clear")
def cache_clear():
    cleared = clear_cache({
        "command": "cache",
        "mode": "maintenance",
        "source": "cli-python",
    })
    typer.echo(f"Cache cleared ({int((cleared or {}).get('removedEntries') or 0)} entries).")


@themes_app.command("list")
def themes_list(custom_only: bool = typer.Option(False, "--custom-only")):
    cfg = get_all_config()
    custom = cfg.get("custom_themes") or {}
    custom_flag = custom_only or bool(cfg.get("custom_themes_only"))
    for name in get_available_themes(custom, custom_flag):
        typer.echo(name)


@themes_app.command("set")
def themes_set(name: str):
    cfg = get_all_config()
    custom = cfg.get("custom_themes") or {}
    custom_only = bool(cfg.get("custom_themes_only"))
    if name not in get_available_themes(custom, custom_only):
        render_error(f"Unknown theme '{name}'.", get_config("theme"))
        raise typer.Exit(1)
    set_config("theme", name)
    typer.echo(f"Theme set to {name}.")


@themes_app.command("export")
def themes_export(file: Path, only_custom: bool = typer.Option(False, "--only-custom")):
    cfg = get_all_config()
    custom = cfg.get("custom_themes") or {}
    data = custom if only_custom else {**THEMES, **custom}
    file.write_text(json.dumps(data, indent=2))
    typer.echo(f"Exported themes to {file}.")


@themes_app.command("import")
def themes_import(
    file: Path,
    replace: bool = typer.Option(False, "--replace"),
    replace_defaults: bool = typer.Option(False, "--replace-defaults"),
):
    raw = file.read_text()
    data = json.loads(raw)
    if not isinstance(data, dict) or not data:
        render_error("No valid themes found in file.", get_config("theme"))
        raise typer.Exit(1)
    cfg = get_all_config()
    existing = cfg.get("custom_themes") or {}
    if replace:
        existing = {}
    existing.update(data)
    set_config("custom_themes", existing)
    if replace_defaults:
        set_config("custom_themes_only", True)
    typer.echo(f"Imported {len(data)} theme(s).")


@themes_app.command("preview")
def themes_preview(custom_only: bool = typer.Option(False, "--custom-only")):
    cfg = get_all_config()
    custom = cfg.get("custom_themes") or {}
    custom_flag = custom_only or bool(cfg.get("custom_themes_only"))
    themes = get_available_themes(custom, custom_flag)
    for name in themes:
        render_output(f"Theme preview: {name}", name, compact=False, custom_themes=custom, custom_only=custom_flag, highlight=True)


@themes_app.command("template")
def themes_template(name: str = typer.Option("my-theme", "--name", "-n", help="Theme name")):
    """Generate a starter custom theme template file."""
    template = {
        name: {
            "primary": "#00ff00",
            "accent": "#00ccff",
            "success": "#00ff00",
            "warning": "#ffcc00",
            "error": "#ff0000",
            "muted": "#666666",
            "background": "#000000",
            "foreground": "#ffffff",
        }
    }
    output_file = Path(f"{name}.json")
    output_file.write_text(json.dumps(template, indent=2))
    typer.echo(f"Theme template written to {output_file}")
    typer.echo("Edit the colors and import with: errpilot themes import <file>")


@themes_app.command("validate")
def themes_validate(file: Path):
    """Validate a custom theme JSON file."""
    if not file.exists():
        render_error(f"File not found: {file}", get_config("theme"))
        raise typer.Exit(1)
    try:
        raw = file.read_text()
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        render_error(f"Invalid JSON: {e}", get_config("theme"))
        raise typer.Exit(1)

    required_keys = {"primary", "accent", "success", "warning", "error", "muted", "background", "foreground"}
    errors = []

    if not isinstance(data, dict):
        errors.append("Root must be a JSON object")
    else:
        for theme_name, theme_data in data.items():
            if not isinstance(theme_data, dict):
                errors.append(f"Theme '{theme_name}' must be an object")
                continue
            missing = required_keys - set(theme_data.keys())
            if missing:
                errors.append(f"Theme '{theme_name}' missing keys: {', '.join(sorted(missing))}")
            for key, value in theme_data.items():
                if not isinstance(value, str) or not value.startswith('#'):
                    errors.append(f"Theme '{theme_name}' key '{key}' must be a hex color string starting with #")

    if errors:
        render_error(f"Validation failed with {len(errors)} error(s):", get_config("theme"))
        for err in errors:
            typer.echo(f"  - {err}")
        raise typer.Exit(1)
    else:
        typer.echo(f"✅ Theme file is valid ({len(data)} theme(s))")


@plugins_app.command("list")
def plugins_list():
    items = list_plugins()
    if not items:
        typer.echo("No plugins found. Add JSON files to the plugin dir or set ERRPILOT_PLUGINS_DIR.")
        return
    for plugin in items:
        typer.echo(plugin.id)


@app.command("plugins-observability", hidden=True)
@app.command("plugins-stats")
def plugins_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, commands, modes, sources, languages, plugins, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    language: str = typer.Option("", "--language", help="Filter by resolved language (exact)."),
    plugin: str = typer.Option("", "--plugin", help="Filter by plugin id (exact)."),
    matched: str = typer.Option("", "--matched", help="Filter by plugin match (true|false)."),
    returned: str = typer.Option("", "--returned", help="Filter by plugin return (true|false)."),
    success: str = typer.Option("", "--success", help="Filter by success (true|false)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear plugin observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "commands", "modes", "sources", "languages", "plugins", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_plugin_history()
    payload = get_plugin_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
        language=str(language or ""),
        plugin_id=str(plugin or ""),
        matched=str(matched or ""),
        returned=str(returned or ""),
        success=str(success or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "languages":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byLanguage": payload.get("byLanguage"), "topLanguages": payload.get("topLanguages"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "plugins":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byPlugin": payload.get("byPlugin"), "topPlugins": payload.get("topPlugins"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topCommands": payload.get("topCommands"), "topLanguages": payload.get("topLanguages"), "topPlugins": payload.get("topPlugins"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n🧩 Plugin Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: plugin observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary_row.get('total', 0)} • matched {summary_row.get('matched', 0)} • unmatched {summary_row.get('unmatched', 0)} • match {int(round(float(summary_row.get('matchRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Returned: {summary_row.get('returned', 0)} • empty {summary_row.get('empty', 0)} • returned {int(round(float(summary_row.get('returnRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Success: {summary_row.get('success', 0)} • failed {summary_row.get('failed', 0)} • success {int(round(float(summary_row.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Avg duration: {summary_row.get('avgDurationMs', 0)}ms • avg input: {summary_row.get('avgInputChars', 0)} • avg output: {summary_row.get('avgOutputChars', 0)}"
        )
        typer.echo(
            f"Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Sources: {summary_row.get('sources', 0)} • Languages: {summary_row.get('languages', 0)} • Plugins: {summary_row.get('plugins', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Plugins")
        top_plugins = payload.get("topPlugins") or []
        if not top_plugins:
            typer.echo("- none")
        for idx, item in enumerate(top_plugins, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'none'} • total {item.get('total', 0)} • return {int(round(float(item.get('returnRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Languages")
        top_languages = payload.get("topLanguages") or []
        if not top_languages:
            typer.echo("- none")
        for idx, item in enumerate(top_languages, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'unknown'} • total {item.get('total', 0)} • match {int(round(float(item.get('matchRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'analyze'} • total {item.get('total', 0)} • return {int(round(float(item.get('returnRate', 0)) * 100))}%"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • matched {item.get('matched', 0)} • returned {item.get('returned', 0)} • success {item.get('success', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • matched {item.get('matched', 0)} • returned {item.get('returned', 0)} • success {item.get('success', 0)}"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • matched {item.get('matched', 0)} • returned {item.get('returned', 0)} • avg duration {item.get('avgDurationMs', 0)}ms"
            )
    if section_key in {"all", "languages"}:
        typer.echo("\nLanguage Breakdown")
        rows = payload.get("byLanguage") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • matched {item.get('matched', 0)} • returned {item.get('returned', 0)} • success {item.get('success', 0)}"
            )
    if section_key in {"all", "plugins"}:
        typer.echo("\nPlugin Breakdown")
        rows = payload.get("byPlugin") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name or 'none'}: total {item.get('total', 0)} • matched {item.get('matched', 0)} • returned {item.get('returned', 0)} • success {item.get('success', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('command')}/{event.get('mode')} {event.get('source')} • {event.get('resolvedLanguage')} • {event.get('pluginId') or 'none'} • matched {'yes' if event.get('matched') else 'no'} • returned {'yes' if event.get('returned') else 'no'} • {'ok' if event.get('success') else 'fail'} @ {ts}"
            )
    typer.echo("")


@app.command("rollback-observability", hidden=True)
@app.command("rollback-stats", hidden=True)
@app.command("rollback")
def rollback_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, operations, commands, modes, sources, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    op: str = typer.Option("", "--op", help="Filter by rollback op (extract|capture|restore)."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    success: str = typer.Option("", "--success", help="Filter by success (true|false)."),
    unstage: str = typer.Option("", "--unstage", help="Filter by unstage flag (true|false)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear rollback observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "operations", "commands", "modes", "sources", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_rollback_history()
    payload = get_rollback_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        op=str(op or ""),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
        success=str(success or ""),
        unstage=str(unstage or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "operations":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byOp": payload.get("byOp"), "topOperations": payload.get("topOperations"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topOperations": payload.get("topOperations"), "topCommands": payload.get("topCommands"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n↩ Rollback Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: rollback observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Events: {summary_row.get('total', 0)} • success {summary_row.get('success', 0)} • failed {summary_row.get('failed', 0)} • success {int(round(float(summary_row.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Touched: {summary_row.get('totalTouched', 0)} • restored {summary_row.get('totalRestored', 0)} • removed {summary_row.get('totalRemoved', 0)}"
        )
        typer.echo(
            f"Bytes captured: {summary_row.get('totalBytesCaptured', 0)} • bytes restored: {summary_row.get('totalBytesRestored', 0)}"
        )
        typer.echo(
            f"Avg touched/event: {summary_row.get('avgTouched', 0)} • avg duration {summary_row.get('avgDurationMs', 0)}ms"
        )
        typer.echo(
            f"Ops: {summary_row.get('operations', 0)} • Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Sources: {summary_row.get('sources', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Operations")
        top_ops = payload.get("topOperations") or []
        if not top_ops:
            typer.echo("- none")
        for idx, item in enumerate(top_ops, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'capture'} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg touched {item.get('avgTouched', 0)}"
            )
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'fix'} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Sources")
        top_sources = payload.get("topSources") or []
        if not top_sources:
            typer.echo("- none")
        for idx, item in enumerate(top_sources, start=1):
            typer.echo(
                f"{idx}. {item.get('name') or 'cli-python'} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
    if section_key in {"all", "operations"}:
        typer.echo("\nOperation Breakdown")
        rows = payload.get("byOp") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • touched {item.get('totalTouched', 0)}"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • bytes restored {item.get('totalBytesRestored', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg duration {item.get('avgDurationMs', 0)}ms"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg touched {item.get('avgTouched', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Events")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('op') or 'capture'} {event.get('command') or 'fix'}/{event.get('mode') or 'fix'} {event.get('source') or 'cli-python'} • touched {event.get('touched', 0)} • restored {event.get('restored', 0)} • removed {event.get('removed', 0)} • {'ok' if event.get('success') else 'fail'} @ {ts}"
            )
    typer.echo("")


@prompts_app.command("list")
def prompts_list(
    tag_only: Optional[str] = typer.Option(None, "--tag-only"),
    sort: str = typer.Option("name", "--sort"),
    fmt: str = typer.Option("table", "--format"),
    no_header: bool = typer.Option(False, "--no-header"),
    columns: str = typer.Option("name,title,tags,summary", "--columns"),
    json_out: bool = typer.Option(False, "--json"),
):
    items = list_prompt_template_meta()
    if tag_only:
        needle = tag_only.lower()
        items = [
            item
            for item in items
            if any(needle in str(tag).lower() for tag in (item.get("tags") or []))
        ]
    if sort == "tag-count":
        items = sorted(items, key=lambda i: (-(len(i.get("tags") or [])), i.get("name") or ""))
    else:
        items = sorted(items, key=lambda i: i.get("name") or "")
    cols = [c.strip() for c in columns.split(",") if c.strip()]
    def pick(item: dict) -> dict:
        out: dict[str, object] = {}
        for col in cols:
            if col == "name":
                out["name"] = item.get("name") or ""
            elif col == "title":
                out["title"] = item.get("title") or ""
            elif col == "tags":
                out["tags"] = item.get("tags") or []
            elif col == "summary":
                out["summary"] = item.get("summary") or ""
        return out
    if json_out or fmt.lower() == "json":
        typer.echo(json.dumps([pick(item) for item in items], indent=2))
        return
    if not items:
        typer.echo("No prompt templates found. Set ERRPILOT_PROMPTS_DIR or add templates to the prompts data directory.")
        return
    if fmt.lower() == "plain":
        def resolve(item: dict, col: str) -> str:
            if col == "name":
                return str(item.get("name") or "")
            if col == "title":
                return str(item.get("title") or "")
            if col == "tags":
                return ",".join(item.get("tags") or [])
            if col == "summary":
                return str(item.get("summary") or "")
            return ""
        if not no_header:
            typer.echo("\t".join(cols))
        for item in items:
            typer.echo("\t".join(resolve(item, col) for col in cols))
        return
    if fmt.lower() == "markdown":
        header = " | ".join([c.capitalize() for c in cols])
        if not no_header:
            typer.echo(f"| {header} |")
            typer.echo(f"| {' | '.join(['---'] * len(cols))} |")
        for item in items:
            row = []
            for col in cols:
                if col == "name":
                    row.append(str(item.get("name") or ""))
                elif col == "title":
                    row.append(str(item.get("title") or ""))
                elif col == "tags":
                    row.append(", ".join(item.get("tags") or []))
                elif col == "summary":
                    row.append(str(item.get("summary") or ""))
                else:
                    row.append("")
            typer.echo(f"| {' | '.join(row)} |")
        return
    if fmt.lower() == "csv":
        def escape(value: str) -> str:
            text = str(value or "")
            if "," in text or '"' in text or "\n" in text:
                return '"' + text.replace('"', '""') + '"'
            return text
        if not no_header:
            typer.echo(",".join([escape(c) for c in cols]))
        for item in items:
            row = []
            for col in cols:
                if col == "name":
                    row.append(item.get("name") or "")
                elif col == "title":
                    row.append(item.get("title") or "")
                elif col == "tags":
                    row.append(", ".join(item.get("tags") or []))
                elif col == "summary":
                    row.append(item.get("summary") or "")
                else:
                    row.append("")
            typer.echo(",".join([escape(v) for v in row]))
        return
    typer.echo("\n🧩 Prompt Templates")
    for item in items:
        title = item.get("title") or ""
        tags = item.get("tags") or []
        summary = item.get("summary") or ""
        typer.echo(f"- {item.get('name')}{f' — {title}' if title else ''}")
        typer.echo(f"  tags: {', '.join(tags) if tags else '—'}")
        if summary:
            typer.echo(f"  summary: {summary}")


@prompts_app.command("show")
def prompts_show(
    name: str,
    fmt: str = typer.Option("table", "--format"),
    columns: str = typer.Option("name,title,tags,summary,content", "--columns"),
    json_out: bool = typer.Option(False, "--json"),
):
    entry = get_prompt_template(name)
    if not entry:
        render_error(f"Prompt template '{name}' not found.", get_config("theme"))
        raise typer.Exit(1)
    cols = [c.strip() for c in columns.split(",") if c.strip()]
    def pick(item: dict) -> dict:
        out: dict[str, object] = {}
        for col in cols:
            if col == "name":
                out["name"] = item.get("name") or ""
            elif col == "title":
                out["title"] = (item.get("meta") or {}).get("title") or ""
            elif col == "tags":
                out["tags"] = (item.get("meta") or {}).get("tags") or []
            elif col == "summary":
                out["summary"] = item.get("summary") or ""
            elif col == "content":
                out["content"] = item.get("content") or ""
        return out
    if json_out or fmt.lower() == "json":
        typer.echo(json.dumps(pick(entry), indent=2))
        return
    if fmt.lower() == "markdown":
        picked = pick(entry)
        typer.echo(f"## {picked.get('name') or entry.get('name')}")
        for col in cols:
            if col == "title":
                typer.echo(f"- **Title:** {picked.get('title') or '—'}")
            elif col == "tags":
                tags = picked.get("tags") or []
                typer.echo(f"- **Tags:** {', '.join(tags) if tags else '—'}")
            elif col == "summary":
                typer.echo(f"- **Summary:** {picked.get('summary') or '—'}")
            elif col == "content":
                typer.echo("\n### Content\n")
                typer.echo(picked.get("content") or "")
        return
    if fmt.lower() == "plain":
        picked = pick(entry)
        for col in cols:
            typer.echo(f"{col}\t{picked.get(col) if col in picked else ''}")
        return
    meta = entry.get("meta") or {}
    tags = meta.get("tags") or []
    title = meta.get("title") or ""
    summary = entry.get("summary") or ""
    typer.echo(f"\n📌 Prompt: {entry.get('name')}")
    if title:
        typer.echo(f"Title: {title}")
    typer.echo(f"Tags: {', '.join(tags) if tags else '—'}")
    if summary:
        typer.echo(f"Summary: {summary}")
    typer.echo("")
    typer.echo(entry.get("content") or "")


@prompts_app.command("search")
def prompts_search(
    query: str,
    tag: Optional[str] = typer.Option(None, "--tag"),
    tag_only: bool = typer.Option(False, "--tag-only"),
    title_only: bool = typer.Option(False, "--title-only"),
    json_out: bool = typer.Option(False, "--json"),
):
    needle = query.lower().strip()
    tag_needle = tag.lower().strip() if tag else ""
    items = []
    for item in list_prompt_template_meta():
        name = str(item.get("name") or "").lower()
        title = str(item.get("title") or "").lower()
        summary = str(item.get("summary") or "").lower()
        tags = [str(t).lower() for t in (item.get("tags") or [])]
        tag_match = True if not tag_needle else any(tag_needle in t for t in tags)
        if not tag_match:
            continue
        if tag_only:
            if any(needle in t for t in tags):
                items.append(item)
            continue
        if title_only:
            if needle in title:
                items.append(item)
            continue
        if (
            needle in name
            or needle in title
            or needle in summary
            or any(needle in tag for tag in tags)
        ):
            items.append(item)
    if json_out:
        typer.echo(json.dumps(items, indent=2))
        return
    if not items:
        typer.echo(f"No prompt templates matched '{query}'.")
        return
    typer.echo(f"\n🔎 Prompt Search ({len(items)})")
    for item in items:
        title = item.get("title") or ""
        tags = item.get("tags") or []
        summary = item.get("summary") or ""
        typer.echo(f"- {item.get('name')}{f' — {title}' if title else ''}")
        typer.echo(f"  tags: {', '.join(tags) if tags else '—'}")
        if summary:
            typer.echo(f"  summary: {summary}")


@prompts_app.command("tags")
def prompts_tags(
    top: Optional[int] = typer.Option(None, "--top"),
    contains: Optional[str] = typer.Option(None, "--contains"),
    min_count: Optional[int] = typer.Option(None, "--min-count"),
    sort: str = typer.Option("count", "--sort"),
    reverse: bool = typer.Option(False, "--reverse"),
    fmt: str = typer.Option("table", "--format"),
    no_header: bool = typer.Option(False, "--no-header"),
    jsonl: bool = typer.Option(False, "--jsonl"),
    group_by: Optional[str] = typer.Option(None, "--group-by"),
    json_out: bool = typer.Option(False, "--json"),
):
    counts: dict[str, int] = {}
    for item in list_prompt_template_meta():
        for tag in item.get("tags") or []:
            counts[tag] = counts.get(tag, 0) + 1
    entries = list(counts.items())
    if min_count is not None and min_count > 0:
        entries = [entry for entry in entries if entry[1] >= min_count]
    if contains:
        needle = contains.lower()
        entries = [entry for entry in entries if needle in entry[0].lower()]
    if sort.lower() == "name":
        entries = sorted(entries, key=lambda x: x[0])
    else:
        entries = sorted(entries, key=lambda x: (-x[1], x[0]))
    if reverse:
        entries = list(reversed(entries))
    if top is not None and top > 0:
        entries = entries[:top]
    if jsonl:
        for tag, count in entries:
            typer.echo(json.dumps({"tag": tag, "count": count}))
        return
    if json_out or fmt.lower() == "json":
        typer.echo(json.dumps([{"tag": tag, "count": count} for tag, count in entries], indent=2))
        return
    if not entries:
        typer.echo("No prompt tags found.")
        return
    if fmt.lower() == "plain":
        if not no_header:
            typer.echo("tag\tcount")
        for tag, count in entries:
            typer.echo(f"{tag}\t{count}")
        return
    if fmt.lower() == "csv":
        if not no_header:
            typer.echo("tag,count")
        for tag, count in entries:
            safe = ('"' + tag.replace('"', '""') + '"') if "," in tag else tag
            typer.echo(f"{safe},{count}")
        return
    if fmt.lower() == "markdown":
        def render_md(rows: list[tuple[str, int]]) -> None:
            typer.echo("| Tag | Count |")
            typer.echo("| --- | ---: |")
            for tag, count in rows:
                typer.echo(f"| {tag} | {count} |")

        if group_by == "count-bucket":
            buckets = {"1": [], "2-3": [], "4-9": [], "10+": []}
            for tag, count in entries:
                if count <= 1:
                    buckets["1"].append((tag, count))
                elif count <= 3:
                    buckets["2-3"].append((tag, count))
                elif count <= 9:
                    buckets["4-9"].append((tag, count))
                else:
                    buckets["10+"].append((tag, count))
            for key in ["1", "2-3", "4-9", "10+"]:
                if not buckets[key]:
                    continue
                typer.echo(f"\n### {key}")
                render_md(buckets[key])
            return
        if group_by == "first-letter":
            groups: dict[str, list[tuple[str, int]]] = {}
            for tag, count in entries:
                key = tag[:1].upper() if tag else "#"
                groups.setdefault(key, []).append((tag, count))
            for key in sorted(groups.keys()):
                typer.echo(f"\n### {key}")
                render_md(groups[key])
            return
        render_md(entries)
        return
    if group_by == "count-bucket":
        typer.echo("\n🏷  Prompt Tags")
        buckets = {"1": [], "2-3": [], "4-9": [], "10+": []}
        for tag, count in entries:
            if count <= 1:
                buckets["1"].append((tag, count))
            elif count <= 3:
                buckets["2-3"].append((tag, count))
            elif count <= 9:
                buckets["4-9"].append((tag, count))
            else:
                buckets["10+"].append((tag, count))
        for key in ["1", "2-3", "4-9", "10+"]:
            if not buckets[key]:
                continue
            typer.echo(f"{key}")
            for tag, count in buckets[key]:
                typer.echo(f"  - {tag} ({count})")
        return
    if group_by == "first-letter":
        typer.echo("\n🏷  Prompt Tags")
        groups: dict[str, list[tuple[str, int]]] = {}
        for tag, count in entries:
            key = tag[:1].upper() if tag else "#"
            groups.setdefault(key, []).append((tag, count))
        for key in sorted(groups.keys()):
            typer.echo(f"{key}")
            for tag, count in groups[key]:
                typer.echo(f"  - {tag} ({count})")
        return
    typer.echo("\n🏷  Prompt Tags")
    for tag, count in entries:
        typer.echo(f"- {tag} ({count})")


@prompts_app.command("sources")
def prompts_sources(
    custom_paths: Optional[list[str]] = typer.Option(None, "--custom-paths"),
    json_out: bool = typer.Option(False, "--json"),
):
    sources = detect_prompt_sources(str(Path.cwd()), custom_paths)
    if json_out:
        typer.echo(json.dumps({"sources": sources}, indent=2))
        return
    typer.echo("\n🧭 Prompt Sources")
    for source in sources:
        exists = "yes" if source.get("exists") else "no"
        typer.echo(f"- {source.get('platform')} [{source.get('id')}]")
        typer.echo(f"  path: {source.get('path')}")
        typer.echo(
            f"  kind: {source.get('kind')} • exists: {exists} • templates: {int(source.get('templateCount') or 0)}"
        )


@prompts_app.command("stats")
def prompts_stats(
    custom_paths: Optional[list[str]] = typer.Option(None, "--custom-paths"),
    json_out: bool = typer.Option(False, "--json"),
):
    stats = get_prompt_stats(str(Path.cwd()), custom_paths)
    if json_out:
        typer.echo(json.dumps(stats, indent=2))
        return
    typer.echo("\n📊 Prompt Runtime Stats")
    typer.echo(f"Total templates: {int(stats.get('total') or 0)}")
    by_environment = stats.get("byEnvironment") or {}
    typer.echo(
        f"Environment: dev {int(by_environment.get('dev') or 0)} • prod {int(by_environment.get('prod') or 0)} • auto {int(by_environment.get('auto') or 0)}"
    )
    by_mode = stats.get("byMode") or {}
    typer.echo(
        f"Modes: analyze {int(by_mode.get('analyze') or 0)} • fix {int(by_mode.get('fix') or 0)} • any {int(by_mode.get('any') or 0)}"
    )
    typer.echo("\nTop Sources")
    for idx, item in enumerate(stats.get("sourceBreakdown") or [], start=1):
        typer.echo(f"{idx}. {item.get('source')} • {int(item.get('count') or 0)}")
    typer.echo("\nTop Tags")
    for idx, item in enumerate(stats.get("topTags") or [], start=1):
        typer.echo(f"{idx}. {item.get('tag')} • {int(item.get('count') or 0)}")


@prompts_cache_app.command("inspect")
def prompts_cache_inspect(
    json_out: bool = typer.Option(False, "--json"),
    fmt: str = typer.Option("table", "--format"),
    no_header: bool = typer.Option(False, "--no-header"),
):
    info = get_prompt_cache_info()
    age_seconds = None
    if info.get("generatedAt"):
        age_seconds = max(0, int(time.time() - (info["generatedAt"] / 1000)))
    payload = {**info, "ageSeconds": age_seconds}
    if json_out or fmt.lower() == "json":
        typer.echo(json.dumps(payload, indent=2))
        return
    if fmt.lower() == "jsonl":
        typer.echo(json.dumps(payload))
        return
    if fmt.lower() == "plain":
        if not no_header:
            typer.echo("key\tvalue")
        for key, value in [
            ("dir", payload.get("dir")),
            ("file", payload.get("path")),
            ("exists", "yes" if payload.get("exists") else "no"),
            ("items", payload.get("items")),
            ("age", f"{age_seconds}s" if age_seconds is not None else "n/a"),
        ]:
            typer.echo(f"{key}\t{value}")
        return
    table = Table(title="🧊 Prompt Cache")
    table.add_column("Key", style="bold")
    table.add_column("Value")
    table.add_row("dir", str(payload.get("dir")))
    table.add_row("file", str(payload.get("path")))
    table.add_row("exists", "yes" if payload.get("exists") else "no")
    table.add_row("items", str(payload.get("items")))
    table.add_row("age", f"{age_seconds}s" if age_seconds is not None else "n/a")
    Console().print(table)


@prompts_cache_app.command("rebuild")
def prompts_cache_rebuild():
    items = rebuild_prompt_cache()
    typer.echo(f"Prompt cache rebuilt ({len(items)} templates).")


@prompts_cache_app.command("clear")
def prompts_cache_clear():
    info = clear_prompt_cache_file()
    typer.echo(f"Prompt cache cleared ({info.get('path')}).")


@config_app.command("get")
def config_get(key: str, reveal: bool = typer.Option(False, "--reveal", help="Show secrets in plaintext")):
    key = _normalize_config_key(key)
    value = get_config(key)
    if value is None:
        render_error(f"Config key '{key}' is not set.", get_config("theme"))
        raise typer.Exit(1)
    display = value if ("key" not in key.lower() or reveal) else "****"
    typer.echo(f"{key} = {display}")


def _normalize_config_key(key: str) -> str:
    """Map README-style camelCase keys (cacheTtlHours) to snake_case (cache_ttl_hours).

    Without this, `errpilot config set cacheTtlHours 48` writes a key the
    engine never reads and the setting silently does nothing.
    """
    normalized = re.sub(r"(?<!^)(?=[A-Z])", "_", key.strip()).lower()
    return normalized


def _coerce_config_value(key: str, value: str) -> Any:
    """Coerce CLI string values to the DEFAULTS type so numeric/bool
    config keys set from the CLI actually work downstream."""
    default = DEFAULTS.get(key)
    if isinstance(default, bool):
        return parse_boolean_like(value, fallback=bool(default))
    if isinstance(default, int):
        try:
            return int(value)
        except (TypeError, ValueError):
            return value
    if isinstance(default, float):
        try:
            return float(value)
        except (TypeError, ValueError):
            return value
    if isinstance(default, list):
        parsed = _parse_csv_or_json_list(value)
        return parsed if parsed else value
    return value


_ENUM_CONFIG = {
    "reasoning_effort": {"none", "low", "medium", "high", "xhigh"},
    "triage_profile": {"auto", "lean", "standard", "deep"},
    "autopatch_policy": {"strict", "balanced", "aggressive"},
    "prompt_environment": {"auto", "dev", "prod"},
    "mcp_environment": {"auto", "dev", "prod"},
    "rag_environment": {"auto", "dev", "prod"},
    "triage_environment": {"auto", "dev", "prod"},
    "telemetry_environment": {"auto", "dev", "prod"},
    "skills_environment": {"auto", "dev", "prod"},
    "memory_environment": {"auto", "dev", "prod"},
}


def _invalid_config(message: str):
    render_error(message, get_config("theme"))
    raise typer.Exit(1)


def _validate_config_value(key: str, value: str) -> Any:
    if key not in DEFAULTS:
        _invalid_config(f'Unknown config key "{key}". Run `errpilot config list` to see valid keys.')
    default = DEFAULTS.get(key)
    text = str(value).strip()

    if key == "provider":
        provider_ids = {preset.id for preset in list_providers(include_deprecated=True)}
        if text not in provider_ids:
            _invalid_config(f'Unknown provider "{text}". Run `errpilot providers list` to see valid ids.')
    if key == "theme":
        theme_names = set(THEMES.keys()) | set((get_config("custom_themes") or {}).keys())
        if text not in theme_names:
            _invalid_config(f'Unknown theme "{text}". Run `errpilot themes list` to see valid names.')
    if key in _ENUM_CONFIG and text.lower() not in _ENUM_CONFIG[key]:
        allowed = ", ".join(sorted(_ENUM_CONFIG[key]))
        _invalid_config(f'Invalid value for {key}: "{text}". Allowed: {allowed}.')
    if isinstance(default, bool):
        if text.lower() not in {"1", "0", "true", "false", "yes", "no", "on", "off"}:
            _invalid_config(f'Config key "{key}" expects true or false (got "{text}").')
    if isinstance(default, (int, float)) and not isinstance(default, bool):
        coerced = _coerce_config_value(key, text)
        if isinstance(coerced, str):
            kind = "a number" if isinstance(default, (int, float)) else "a string"
            _invalid_config(f'Config key "{key}" expects {kind}.')
        return coerced
    if isinstance(default, list):
        parsed = _coerce_config_value(key, text)
        if key == "provider_fallbacks" and isinstance(parsed, list):
            provider_ids = {preset.id for preset in list_providers(include_deprecated=True)}
            unknown = [item for item in parsed if item not in provider_ids]
            if unknown:
                _invalid_config(f'Unknown fallback provider(s): {", ".join(unknown)}')
        return parsed
    if isinstance(default, dict):
        try:
            parsed = json.loads(text)
            if not isinstance(parsed, dict):
                raise ValueError
            return parsed
        except (ValueError, TypeError):
            _invalid_config(f'Config key "{key}" expects a JSON object.')
    return _coerce_config_value(key, text)


@config_app.command("set")
def config_set(key: str, value: str):
    key = _normalize_config_key(key)
    parsed = _validate_config_value(key, value)
    set_config(key, parsed)
    typer.echo(f"Set {key} = {value if 'key' not in key.lower() else '****'}")


@config_app.command("list")
def config_list():
    data = get_all_config()
    for key in sorted(data.keys()):
        val = data[key]
        if "key" in key.lower() and val:
            val = "****"
        typer.echo(f"{key} = {val}")


@config_app.command("reset")
def config_reset():
    reset_config()
    typer.echo("Configuration reset to defaults.")


@app.command()
def batch(
    inputs: list[Path],
    max_errors: int = typer.Option(20, "--max-errors"),
    max_lines_per_block: int = typer.Option(120, "--max-lines-per-block"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    compact: bool = typer.Option(False, "--compact"),
    raw: bool = typer.Option(False, "--raw"),
    summary_only: bool = typer.Option(False, "--summary-only"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    theme: Optional[str] = typer.Option(None, "--theme"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
    security: bool = typer.Option(False, "--security"),
    debug: bool = typer.Option(False, "--debug"),
    json_out: bool = typer.Option(False, "--json"),
    workers: int = typer.Option(4, "--workers", min=1, max=16, help="Concurrent analyses (batch mode)"),
):
    if dry_run:
        return
    apply_color_setting(no_color)
    custom_themes, custom_only = get_theme_config()
    input_rows: list[dict[str, str]] = []
    read_errors = 0
    for inp in inputs:
        source = str(inp)
        if source == "-":
            input_rows.append({"source": "stdin", "text": sys.stdin.read()})
            continue
        try:
            input_rows.append({"source": source, "text": inp.read_text()})
        except Exception as exc:
            read_errors += 1
            render_error(str(exc), theme or get_config("theme"), custom_themes, custom_only)
    parsed_batch = extract_batch_from_inputs(
        input_rows,
        max_blocks=max_errors,
        max_lines_per_block=max_lines_per_block,
        record=True,
        command="batch",
        mode="analyze",
        source="cli-python",
    )
    blocks = list(parsed_batch.get("blocks") or [])
    if not blocks:
        if read_errors:
            render_error(f"Failed to read {read_errors} input(s) and no error blocks were extracted.", theme or get_config("theme"), custom_themes, custom_only)
            raise typer.Exit(1)
        if json_out:
            payload = {
                "summary": {
                    "total": 0,
                    "byLanguage": {},
                    "byErrorType": {},
                    "byFile": {},
                    "topLanguages": [],
                    "topErrorTypes": [],
                    "topFiles": [],
                    "avgConfidenceScore": 0.0,
                    "confidenceSamples": 0,
                    "batch": parsed_batch.get("summary") or {},
                },
                "results": [],
            }
            typer.echo(json.dumps(payload, indent=2))
        else:
            typer.echo("No error blocks detected.")
        return
    results = []
    errors = read_errors
    security_note = "Security mode: Focus on defensive security hardening and safe fixes." if security else ""

    def _analyze_one(block: str) -> dict[str, Any]:
        try:
            result = analyze_error_detailed(block, {
                "provider": provider,
                "model": model,
                "api_key": api_key,
                "base_url": base_url,
                "provider_fallbacks": provider_fallbacks,
                "provider_auto_fallback": provider_auto_fallback,
                "cache": cache,
                "cache_ttl_hours": cache_ttl,
                "redact": redact,
                "redact_emails": redact_emails,
                "timeout": timeout,
                "retries": retries,
                "retry_backoff": retry_backoff,
                "prompt_name": prompt,
                "prompt_top_k": prompt_top_k,
                "prompt_max_chars": prompt_max_chars,
                "prompt_env": prompt_env,
                "prompt_custom_paths": prompt_custom_paths,
                "extra_context": security_note if security_note else None,
            })
            sections = parse_structured_response(result.get("raw") or "")
            location = extract_location(block)
            return {
                "ok": True,
                "block": block,
                "result": result,
                "meta": result.get("meta") or {},
                "raw": result.get("raw") or "",
                "sections": sections,
                "location": location,
            }
        except Exception as exc:
            return {"ok": False, "block": block, "error": str(exc)}

    with ThreadPoolExecutor(max_workers=max(1, int(workers or 4))) as pool:
        for item in pool.map(_analyze_one, blocks):
            if item.get("ok"):
                results.append(item)
            else:
                errors += 1
                render_error(str(item.get("error") or ""), theme or get_config("theme"), custom_themes, custom_only)
    all_failed = bool(blocks) and not results
    ci_adapter = resolve_ci_mode(ci, ci_provider)
    ci_mode = bool(ci_adapter.get("enabled"))
    summary = summarize_analyses(
        [{"meta": item.get("meta"), "sections": item.get("sections"), "location": item.get("location")} for item in results],
        command="batch",
        mode="analyze",
        provider=str(provider or ""),
        model=str(model or ""),
        ci=ci_mode,
        source="cli-python",
    )
    summary["ciRuntime"] = ci_adapter.get("runtime")
    summary["batch"] = parsed_batch.get("summary") or {}
    if json_out:
        payload = {"summary": summary, "results": results}
        typer.echo(json.dumps(payload, indent=2))
        if all_failed:
            raise typer.Exit(1)
    else:
        theme_name = theme or get_config("theme")
        if should_render_banner(False, False, compact):
            render_banner(theme_name, __version__, custom_themes, custom_only)
        if raw:
            for entry in results:
                typer.echo(entry["result"]["raw"])
            return
        typer.echo(f"\n🧾 Batch Summary ({len(results)} errors)")
        batch_row = parsed_batch.get("summary") or {}
        typer.echo(
            f"Parsed {int(batch_row.get('totalBlocks') or 0)} block(s) from {int(batch_row.get('totalInputs') or 0)} input(s) • avg lines/block {float(batch_row.get('avgLinesPerBlock') or 0.0):.2f}"
        )
        if errors:
            typer.echo(f"Skipped: {errors} blocks failed to analyze")
        if summary.get("topErrorTypes"):
            top = ", ".join([f"{item.get('key')} ({item.get('count')})" for item in (summary.get("topErrorTypes") or [])[:3]])
            typer.echo(f"Top errors: {top}")
        if summary.get("topLanguages"):
            top = ", ".join([f"{item.get('key')} ({item.get('count')})" for item in (summary.get("topLanguages") or [])[:3]])
            typer.echo(f"Top languages: {top}")
        if summary.get("topFiles"):
            top = ", ".join([f"{item.get('key')} ({item.get('count')})" for item in (summary.get("topFiles") or [])[:3]])
            typer.echo(f"Top files: {top}")
        if summary.get("confidenceSamples"):
            typer.echo(f"Average confidence: {float(summary.get('avgConfidenceScore') or 0):.2f}")
        typer.echo("")
        if ci_mode:
            for entry in results:
                sections = entry.get("sections") or {}
                loc = entry.get("location") or {}
                title = sections.get("error_detected") or "Error detected"
                detail = str(sections.get("what_happened") or "").split("\n")[0].strip()
                message = f"{title} — {detail}" if detail else title
                typer.echo(build_annotation("error", message, provider=ci_adapter.get("provider"), **loc))
            top_errors = ", ".join([f"{item.get('key')} ({item.get('count')})" for item in (summary.get("topErrorTypes") or [])[:3]])
            notice = f"ErrPilot analyzed {summary.get('total', 0)} errors. Top: {top_errors}" if top_errors else f"ErrPilot analyzed {summary.get('total', 0)} errors."
            typer.echo(build_annotation("notice", notice, provider=ci_adapter.get("provider")))
            typer.echo(build_annotation("notice", build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")))
            raise typer.Exit(1)
        if not summary_only:
            for entry in results:
                if raw:
                    typer.echo(entry.get("raw") or "")
                else:
                    formatted = format_response(entry.get("raw") or "", entry.get("meta") or {}, theme_name)
                    if debug:
                        formatted += "\n\n🧪 Debug\n" + format_debug(entry.get("meta") or {})
                    render_output(formatted, theme_name, compact=compact, custom_themes=custom_themes, custom_only=custom_only, highlight=not no_highlight)
        if all_failed:
            raise typer.Exit(1)


@app.command()
def check(
    inputs: list[Path],
    severity: str = typer.Option("critical", "--severity"),
    max_errors: int = typer.Option(50, "--max-errors"),
    max_lines_per_block: int = typer.Option(120, "--max-lines-per-block"),
    json_out: bool = typer.Option(False, "--json"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
):
    input_rows: list[dict[str, str]] = []
    for inp in inputs:
        source = str(inp)
        if source == "-":
            input_rows.append({"source": "stdin", "text": sys.stdin.read()})
        else:
            input_rows.append({"source": source, "text": inp.read_text()})
    parsed_batch = extract_batch_from_inputs(
        input_rows,
        max_blocks=max_errors,
        max_lines_per_block=max_lines_per_block,
        record=True,
        command="check",
        mode="analyze",
        source="cli-python",
    )
    blocks = list(parsed_batch.get("blocks") or [])
    level_order = {"warning": 0, "error": 1, "critical": 2}
    threshold_rank = level_order.get(severity, 2)
    findings = []
    for block in blocks:
        sev = classify_severity(block)
        findings.append({"severity": sev, "block": block, "location": extract_location(block)})
    failing = [f for f in findings if level_order.get(f["severity"], 0) >= threshold_rank]
    summary = {
        "total": len(findings),
        "bySeverity": {
            "warning": sum(1 for f in findings if f["severity"] == "warning"),
            "error": sum(1 for f in findings if f["severity"] == "error"),
            "critical": sum(1 for f in findings if f["severity"] == "critical"),
        },
        "threshold": severity,
        "failing": len(failing),
        "batch": parsed_batch.get("summary") or {},
    }
    summary["message"] = f"{summary['failing']}/{summary['total']} at or above {severity}"
    ci_adapter = resolve_ci_mode(ci, ci_provider)
    summary["ciRuntime"] = ci_adapter.get("runtime")
    if json_out:
        typer.echo(json.dumps({"summary": summary, "failing": failing}, indent=2))
    elif ci_adapter.get("enabled"):
        for item in failing:
            message = f"{item['severity'].upper()}: {item['block'].splitlines()[0][:200]}"
            typer.echo(build_annotation(level="error", message=message, provider=ci_adapter.get("provider"), **item["location"]))
        notice_level = "error" if failing else "notice"
        typer.echo(build_annotation(level=notice_level, message=f"ErrPilot check: {summary['failing']}/{summary['total']} at or above {severity}.", provider=ci_adapter.get("provider")))
        typer.echo(build_annotation(level="notice", message=build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")))
    else:
        if summary["total"] == 0:
            render_output("No error blocks detected.", get_config("theme"), custom_themes={}, custom_only=False)
        elif summary["failing"] == 0:
            render_output(f"No {severity}+ errors detected ({summary['total']} scanned). Threshold: {severity}.", get_config("theme"), custom_themes={}, custom_only=False)
        else:
            render_error(f"{summary['failing']} {severity}+ errors detected ({summary['total']} scanned). Threshold: {severity}.", get_config("theme"))
    if failing:
        raise typer.Exit(1)


@pilot_app.command("start")
def pilot_start(
    sources: Optional[list[Path]] = typer.Argument(None),
    source: Optional[list[str]] = typer.Option(None, "--source"),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    daemon: bool = typer.Option(False, "--daemon"),
    follow: bool = typer.Option(False, "--follow"),
    from_start: bool = typer.Option(False, "--from-start"),
    poll_interval: float = typer.Option(1.5, "--poll-interval"),
    tail_lines: int = typer.Option(500, "--tail-lines"),
    max_blocks: int = typer.Option(25, "--max-blocks"),
    ai_group: bool = typer.Option(False, "--ai-group"),
    semantic_merge_threshold: float = typer.Option(0.74, "--semantic-merge-threshold"),
    semantic_lexical_threshold: float = typer.Option(0.62, "--semantic-lexical-threshold"),
    semantic_embedding_threshold: float = typer.Option(0.84, "--semantic-embedding-threshold"),
    provider_embeddings: bool = typer.Option(True, "--provider-embeddings/--no-provider-embeddings"),
    embedding_model: Optional[str] = typer.Option(None, "--embedding-model"),
    embedding_cache_ttl_hours: float = typer.Option(24.0, "--embedding-cache-ttl-hours"),
    embedding_cache_max: int = typer.Option(400, "--embedding-cache-max"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    source_list = [str(item) for item in (sources or [])]
    source_list.extend([str(item) for item in (source or []) if str(item).strip()])
    parsed_sources = [parse_pilot_source_descriptor(item) for item in source_list]
    has_adapter_sources = any(item.get("kind") == "adapter" for item in parsed_sources)

    if daemon:
        if has_adapter_sources:
            raise typer.BadParameter("Daemon mode with adapter URIs is not supported via `pilot start`. Use `errpilot pilot stream <adapter> <target>`.")
        args = [sys.executable, "-m", "errpilot.cli", "pilot", "watch", *source_list, "--workspace", workspace_root]
        if poll_interval:
            args.extend(["--poll-interval", str(poll_interval)])
        if max_blocks:
            args.extend(["--max-blocks", str(max_blocks)])
        if from_start:
            args.append("--from-start")
        if ai_group:
            args.append("--ai-group")
            args.extend(["--semantic-merge-threshold", str(semantic_merge_threshold)])
            args.extend(["--semantic-lexical-threshold", str(semantic_lexical_threshold)])
            args.extend(["--semantic-embedding-threshold", str(semantic_embedding_threshold)])
            if not provider_embeddings:
                args.append("--no-provider-embeddings")
            if embedding_model:
                args.extend(["--embedding-model", str(embedding_model)])
            args.extend(["--embedding-cache-ttl-hours", str(embedding_cache_ttl_hours)])
            args.extend(["--embedding-cache-max", str(embedding_cache_max)])
        proc = subprocess.Popen(
            args,
            cwd=workspace_root,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        state = set_pilot_state({
            "running": True,
            "pid": proc.pid,
            "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "sources": source_list,
            "mode": "daemon",
        }, workspace_root=workspace_root)
        if json_out:
            typer.echo(json.dumps({"status": "started", "daemon": True, "state": state}, indent=2))
        else:
            typer.echo(f"Pilot daemon started (pid {proc.pid}).")
        return

    ingested_events = []
    if source_list:
        for desc in parsed_sources:
            text = ""
            source_label = str(desc.get("source") or "")
            if desc.get("kind") == "adapter":
                cmd = build_adapter_command(str(desc.get("adapter") or ""), str(desc.get("target") or ""), tail_lines=tail_lines, follow=False)
                run = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
                if run.returncode != 0:
                    raise typer.BadParameter((run.stderr or run.stdout or f"{cmd[0]} exited {run.returncode}").strip())
                text = f"{run.stdout or ''}\n{run.stderr or ''}".strip()
                source_label = f"{desc.get('adapter')}:{desc.get('target') or 'default'}"
            else:
                text = Path(str(desc.get("path") or "")).read_text()
                source_label = str(desc.get("path") or "")
            if not text.strip():
                continue
            result = ingest_runtime_text(
                text,
                source=source_label,
                workspace_root=workspace_root,
                max_blocks=max_blocks,
                grouping_mode="semantic" if ai_group else "signature",
                semantic_merge_threshold=semantic_merge_threshold,
                semantic_lexical_threshold=semantic_lexical_threshold,
            )
            ingested_events.extend(result.get("events") or [])
    else:
        stdin_text = read_stdin()
        if stdin_text.strip():
            result = ingest_runtime_text(
                stdin_text,
                source="stdin",
                workspace_root=workspace_root,
                max_blocks=max_blocks,
                grouping_mode="semantic" if ai_group else "signature",
                semantic_merge_threshold=semantic_merge_threshold,
                semantic_lexical_threshold=semantic_lexical_threshold,
            )
            ingested_events.extend(result.get("events") or [])

    state = set_pilot_state({
        "running": bool(follow),
        "pid": os.getpid() if follow else None,
        "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sources": source_list,
        "mode": "foreground" if follow else "manual",
    }, workspace_root=workspace_root)

    if follow:
        if has_adapter_sources:
            raise typer.BadParameter("Follow mode with adapter URIs is not supported via `pilot start`. Use `errpilot pilot stream <adapter> <target>`.")
        cursors: dict[str, int] = {}
        for source in source_list:
            try:
                data = Path(source).read_text()
                cursors[source] = 0 if from_start else len(data)
            except Exception:
                cursors[source] = 0
        try:
            while True:
                for source in source_list:
                    try:
                        data = Path(source).read_text()
                    except Exception:
                        continue
                    prev = cursors.get(source, 0)
                    start = 0 if len(data) < prev else prev
                    chunk = data[start:]
                    cursors[source] = len(data)
                    if not chunk.strip():
                        continue
                    result = ingest_runtime_text(
                        chunk,
                        source=source,
                        workspace_root=workspace_root,
                        max_blocks=max_blocks,
                        grouping_mode="semantic" if ai_group else "signature",
                        semantic_merge_threshold=semantic_merge_threshold,
                        semantic_lexical_threshold=semantic_lexical_threshold,
                    )
                    if not json_out:
                        for event in result.get("events") or []:
                            typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}")
                time.sleep(max(0.2, poll_interval))
        except KeyboardInterrupt:
            set_pilot_state({"running": False, "pid": None}, workspace_root=workspace_root)
        return

    if json_out:
        typer.echo(json.dumps({
            "status": "ready",
            "workspaceRoot": workspace_root,
            "ingested": len(ingested_events),
            "state": state,
        }, indent=2))
    elif ingested_events:
        typer.echo(f"Pilot ingested {len(ingested_events)} runtime event(s).")
    else:
        typer.echo("Pilot started with no detected runtime errors from current input.")


@pilot_app.command("watch", hidden=True)
def pilot_watch(
    sources: Optional[list[Path]] = typer.Argument(None),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    poll_interval: float = typer.Option(1.5, "--poll-interval"),
    max_blocks: int = typer.Option(25, "--max-blocks"),
    from_start: bool = typer.Option(False, "--from-start"),
    ai_group: bool = typer.Option(False, "--ai-group"),
    semantic_merge_threshold: float = typer.Option(0.74, "--semantic-merge-threshold"),
    semantic_lexical_threshold: float = typer.Option(0.62, "--semantic-lexical-threshold"),
    semantic_embedding_threshold: float = typer.Option(0.84, "--semantic-embedding-threshold"),
    provider_embeddings: bool = typer.Option(True, "--provider-embeddings/--no-provider-embeddings"),
    embedding_model: Optional[str] = typer.Option(None, "--embedding-model"),
    embedding_cache_ttl_hours: float = typer.Option(24.0, "--embedding-cache-ttl-hours"),
    embedding_cache_max: int = typer.Option(400, "--embedding-cache-max"),
    quiet: bool = typer.Option(True, "--quiet/--no-quiet"),
):
    workspace_root = str(workspace.resolve())
    source_list = [str(item) for item in (sources or [])]
    cursors: dict[str, int] = {}
    for source in source_list:
        try:
            data = Path(source).read_text()
            cursors[source] = 0 if from_start else len(data)
        except Exception:
            cursors[source] = 0

    set_pilot_state({
        "running": True,
        "pid": os.getpid(),
        "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sources": source_list,
        "mode": "daemon",
    }, workspace_root=workspace_root)

    try:
        while True:
            for source in source_list:
                try:
                    data = Path(source).read_text()
                except Exception:
                    continue
                prev = cursors.get(source, 0)
                start = 0 if len(data) < prev else prev
                chunk = data[start:]
                cursors[source] = len(data)
                if not chunk.strip():
                    continue
                result = ingest_runtime_text(
                    chunk,
                    source=source,
                    workspace_root=workspace_root,
                    max_blocks=max_blocks,
                    grouping_mode="semantic" if ai_group else "signature",
                    semantic_merge_threshold=semantic_merge_threshold,
                    semantic_lexical_threshold=semantic_lexical_threshold,
                )
                if not quiet:
                    for event in result.get("events") or []:
                        typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}")
            time.sleep(max(0.2, poll_interval))
    except KeyboardInterrupt:
        set_pilot_state({"running": False, "pid": None}, workspace_root=workspace_root)


@pilot_app.command("stop")
def pilot_stop(
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    state = get_pilot_state(workspace_root=workspace_root)
    stopped_pid = int(state.get("pid") or 0) if state.get("pid") else None
    stopped = stop_pid(stopped_pid)
    next_state = set_pilot_state({"running": False, "pid": None, "mode": "manual"}, workspace_root=workspace_root)
    if json_out:
        typer.echo(json.dumps({"status": "stopped", "stoppedPid": stopped_pid if stopped else None, "state": next_state}, indent=2))
    elif stopped:
        typer.echo(f"Pilot stopped (pid {stopped_pid}).")
    else:
        typer.echo("Pilot was not running.")


@pilot_app.command("status")
def pilot_status(
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    limit: int = typer.Option(5, "--limit"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    state = get_pilot_state(workspace_root=workspace_root)
    recent = get_runtime_events(workspace_root=workspace_root, limit=1)
    clusters = get_runtime_cluster_stats(workspace_root=workspace_root, limit=limit)
    if json_out:
        typer.echo(json.dumps({
            "workspaceRoot": workspace_root,
            "pilot": state,
            "lastEvent": recent[0] if recent else None,
            "topClusters": clusters,
        }, indent=2))
        return
    typer.echo("\n🚦 Pilot Status")
    typer.echo(f"Workspace: {workspace_root}")
    typer.echo(f"Running: {'yes' if state.get('running') else 'no'}")
    if state.get("pid"):
        typer.echo(f"PID: {state.get('pid')}")
    if state.get("startedAt"):
        typer.echo(f"Started: {state.get('startedAt')}")
    if state.get("sources"):
        typer.echo(f"Sources: {', '.join(state.get('sources') or [])}")
    if recent:
        typer.echo(f"Last Event: [{recent[0].get('severity', 'warning')}] {recent[0].get('message', '')}")
    if clusters:
        typer.echo("\nTop Runtime Clusters")
        for cluster in clusters:
            severity = cluster.get("severity", "warning")
            typer.echo(f"{runtime_severity_icon(severity)} {cluster.get('message', '')} ({cluster.get('count', 0)})")


@pilot_app.command("import")
def pilot_import_adapter(
    adapter: str = typer.Argument(..., help="docker|journal|k8s"),
    target: Optional[str] = typer.Argument(None),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    tail_lines: int = typer.Option(500, "--tail-lines"),
    max_blocks: int = typer.Option(50, "--max-blocks"),
    ai_group: bool = typer.Option(False, "--ai-group"),
    semantic_merge_threshold: float = typer.Option(0.74, "--semantic-merge-threshold"),
    semantic_lexical_threshold: float = typer.Option(0.62, "--semantic-lexical-threshold"),
    semantic_embedding_threshold: float = typer.Option(0.84, "--semantic-embedding-threshold"),
    provider_embeddings: bool = typer.Option(True, "--provider-embeddings/--no-provider-embeddings"),
    embedding_model: Optional[str] = typer.Option(None, "--embedding-model"),
    embedding_cache_ttl_hours: float = typer.Option(24.0, "--embedding-cache-ttl-hours"),
    embedding_cache_max: int = typer.Option(400, "--embedding-cache-max"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    cmd = build_adapter_command(adapter, target, tail_lines=tail_lines, follow=False)
    run = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    if run.returncode != 0:
        raise typer.BadParameter((run.stderr or run.stdout or f"{cmd[0]} exited {run.returncode}").strip())
    text = f"{run.stdout or ''}\n{run.stderr or ''}".strip()
    if not text:
        if json_out:
            typer.echo(json.dumps({"adapter": adapter, "target": target or "", "ingested": 0, "message": "No logs returned."}, indent=2))
        else:
            typer.echo("Adapter returned no logs to ingest.")
        return
    events = analyze_runtime_text(text, source=f"{adapter}:{target or 'default'}", max_blocks=max_blocks)
    result = ingest_runtime_events(
        events,
        workspace_root=workspace_root,
        grouping_mode="semantic" if ai_group else "signature",
        semantic_merge_threshold=semantic_merge_threshold,
        semantic_lexical_threshold=semantic_lexical_threshold,
    )
    if json_out:
        typer.echo(json.dumps({
            "adapter": adapter,
            "target": target or "",
            "workspaceRoot": workspace_root,
            "ingested": result.get("ingested", 0),
            "topClusters": get_runtime_cluster_stats(workspace_root=workspace_root, limit=5),
        }, indent=2))
    else:
        typer.echo(f"Pilot imported {result.get('ingested', 0)} event(s) from {adapter}{':' + target if target else ''}.")


@pilot_app.command("stream")
def pilot_stream_adapter(
    adapter: str = typer.Argument(..., help="docker|journal|k8s"),
    target: Optional[str] = typer.Argument(None),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    tail_lines: int = typer.Option(200, "--tail-lines"),
    max_blocks: int = typer.Option(25, "--max-blocks"),
    ai_group: bool = typer.Option(False, "--ai-group"),
    semantic_merge_threshold: float = typer.Option(0.74, "--semantic-merge-threshold"),
    semantic_lexical_threshold: float = typer.Option(0.62, "--semantic-lexical-threshold"),
    semantic_embedding_threshold: float = typer.Option(0.84, "--semantic-embedding-threshold"),
    provider_embeddings: bool = typer.Option(True, "--provider-embeddings/--no-provider-embeddings"),
    embedding_model: Optional[str] = typer.Option(None, "--embedding-model"),
    embedding_cache_ttl_hours: float = typer.Option(24.0, "--embedding-cache-ttl-hours"),
    embedding_cache_max: int = typer.Option(400, "--embedding-cache-max"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    cmd = build_adapter_command(adapter, target, tail_lines=tail_lines, follow=True)
    set_pilot_state({
        "running": True,
        "pid": os.getpid(),
        "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sources": [f"{adapter}:{target or 'default'}"],
        "mode": "adapter-stream",
    }, workspace_root=workspace_root)
    proc = subprocess.Popen(cmd, cwd=workspace_root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    try:
        while True:
            line = proc.stdout.readline() if proc.stdout else ""
            if not line:
                if proc.poll() is not None:
                    break
                continue
            text = line.strip()
            if not text:
                continue
            events = analyze_runtime_text(text, source=f"{adapter}:{target or 'default'}", max_blocks=max_blocks)
            result = ingest_runtime_events(
                events,
                workspace_root=workspace_root,
                grouping_mode="semantic" if ai_group else "signature",
                semantic_merge_threshold=semantic_merge_threshold,
                semantic_lexical_threshold=semantic_lexical_threshold,
            )
            if not json_out:
                for event in result.get("events") or []:
                    typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}")
    except KeyboardInterrupt:
        pass
    finally:
        if proc.poll() is None:
            proc.terminate()
        set_pilot_state({"running": False, "pid": None}, workspace_root=workspace_root)


@app.command()
def attach(
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    pid: Optional[int] = typer.Option(None, "--pid"),
    list_only: bool = typer.Option(False, "--list"),
    tail_lines: int = typer.Option(200, "--tail-lines"),
    max_blocks: int = typer.Option(25, "--max-blocks"),
    ai: bool = typer.Option(False, "--ai"),
    auto_analyze: bool = typer.Option(True, "--auto-analyze/--no-auto-analyze"),
    autopatch: bool = typer.Option(False, "--autopatch"),
    validate: Optional[str] = typer.Option(None, "--validate"),
    autopatch_policy: str = typer.Option("balanced", "--autopatch-policy"),
    autopatch_max_lines: Optional[int] = typer.Option(None, "--autopatch-max-lines"),
    autopatch_max_attempts: Optional[int] = typer.Option(None, "--autopatch-max-attempts"),
    autopatch_min_confidence: Optional[float] = typer.Option(None, "--autopatch-min-confidence"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    group: str = typer.Option("root-cause", "--group"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    workspace_path = workspace.resolve()
    candidates = list_workspace_process_candidates(workspace_root, limit=40)
    if list_only:
        payload = {"workspaceRoot": workspace_root, "candidates": candidates}
        if json_out:
            typer.echo(json.dumps(payload, indent=2))
            return
        if not candidates:
            typer.echo("No running workspace processes detected for attach.")
            return
        typer.echo("\n🔗 Attachable Processes")
        for item in candidates:
            typer.echo(f"- pid={item.get('pid')} {str(item.get('command') or '')[:160]}")
        return

    chosen_pid = int(pid or (candidates[0].get("pid") if candidates else 0) or 0)
    if not chosen_pid:
        raise typer.BadParameter("No process selected. Use `errpilot attach --list` then `--pid <n>`.")
    if autopatch and not validate:
        raise typer.BadParameter("`--autopatch` requires `--validate <command>` for guarded apply.")
    autopatch_policy_values = resolve_autopatch_policy(
        autopatch_policy,
        {
            "maxLines": autopatch_max_lines,
            "maxAttempts": autopatch_max_attempts,
            "minConfidence": autopatch_min_confidence,
        },
    )
    attach_spec = build_attach_command(chosen_pid, tail_lines=tail_lines)
    if not attach_spec:
        raise typer.BadParameter("No supported process-log attach backend found on this OS. Supported: Linux(journalctl), macOS(log stream).")

    set_pilot_state({
        "running": True,
        "pid": os.getpid(),
        "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "sources": [f"attach:pid:{chosen_pid}"],
        "mode": "process-attach",
        "attachment": {
            "targetPid": chosen_pid,
            "backend": attach_spec.get("label"),
            "workspaceRoot": workspace_root,
        },
    }, workspace_root=workspace_root)

    if not json_out:
        typer.echo(f"Attached to pid {chosen_pid} via {attach_spec.get('label')}. Listening for runtime incidents...")
        if autopatch:
            typer.echo(
                "Autopatch policy="
                f"{autopatch_policy_values.get('profile')} "
                f"maxLines={autopatch_policy_values.get('maxLines')} "
                f"maxAttempts={autopatch_policy_values.get('maxAttempts')} "
                f"minConfidence={autopatch_policy_values.get('minConfidence')}"
            )

    proc = subprocess.Popen(attach_spec.get("cmd") or [], cwd=workspace_root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    autopatch_attempts: dict[str, int] = {}
    try:
        while True:
            line = proc.stdout.readline() if proc.stdout else ""
            if not line:
                if proc.poll() is not None:
                    break
                continue
            text = line.strip()
            if not text:
                continue
            events = analyze_runtime_text(text, source=f"attach:pid:{chosen_pid}", max_blocks=max_blocks)
            if not events:
                continue
            if auto_analyze and ai:
                enriched = []
                for event in events:
                    next_event = dict(event)
                    block = str(event.get("block") or "")
                    if block:
                        try:
                            analysis = analyze_error_detailed(block, {
                                "provider": provider,
                                "model": model,
                                "api_key": api_key,
                                "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
                                "calibrate_confidence": not no_calibrate_confidence,
                                "no_spinner": True,
                            })
                            sections = parse_structured_response(str(analysis.get("raw") or ""))
                            root = str(sections.get("why_happened") or sections.get("what_happened") or next_event.get("rootCause") or "").split("\n")[0]
                            fix = str(sections.get("how_to_fix") or sections.get("suggested_fix") or next_event.get("suggestion") or "").split("\n")[0]
                            if root:
                                next_event["rootCause"] = root
                            if fix:
                                next_event["suggestion"] = fix
                        except Exception:
                            pass
                    enriched.append(next_event)
                events = enriched

            result = ingest_runtime_events(
                events,
                workspace_root=workspace_root,
                grouping_mode="semantic" if ai else "signature",
            )
            if autopatch:
                max_attempts = max(1, int(autopatch_policy_values.get("maxAttempts") or 1))
                for event in result.get("events") or []:
                    key = str(event.get("fingerprint") or event.get("id") or "")
                    used = int(autopatch_attempts.get(key, 0))
                    if used >= max_attempts:
                        continue
                    autopatch_attempts[key] = used + 1
                    try:
                        fix_result = analyze_fix_detailed(str(event.get("block") or event.get("message") or ""), {
                            "provider": provider,
                            "model": model,
                            "api_key": api_key,
                            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
                            "calibrate_confidence": not no_calibrate_confidence,
                            "no_spinner": True,
                        })
                        confidence_score = fix_result.get("meta", {}).get("analysisConfidence", {}).get("score")
                        try:
                            confidence_value = float(confidence_score)
                        except Exception:
                            confidence_value = None
                        min_confidence = float(autopatch_policy_values.get("minConfidence") or 0.0)
                        if confidence_value is not None and confidence_value < min_confidence:
                            if not json_out:
                                typer.echo(
                                    f"Autopatch skipped for {key}: confidence {confidence_value:.2f} below {min_confidence:.2f}."
                                )
                            continue
                        diff_section = extract_diff(str(fix_result.get("raw") or ""))
                        guarded = try_guarded_autopatch(
                            diff_section,
                            workspace_root=workspace_path,
                            validate_command=str(validate or ""),
                            max_changed_lines=int(autopatch_policy_values.get("maxLines") or 8),
                        )
                        if not json_out:
                            if guarded.get("ok"):
                                typer.echo(f"✓ Autopatch applied for {key}: {guarded.get('message')}")
                            else:
                                typer.echo(f"Autopatch skipped for {key}: {guarded.get('message')}")
                        if guarded.get("ok"):
                            record_fix_outcome({
                                "command": "attach",
                                "language": str(fix_result.get("meta", {}).get("language") or detect_language(str(event.get("block") or "")).get("language") or "unknown"),
                                "provider": str(fix_result.get("meta", {}).get("provider") or (provider or "") or "unknown"),
                                "model": str(fix_result.get("meta", {}).get("model") or (model or "") or "unknown"),
                                "success": True,
                                "score": fix_result.get("meta", {}).get("analysisConfidence", {}).get("score"),
                                "level": str(fix_result.get("meta", {}).get("analysisConfidence", {}).get("level") or ""),
                                "source": "autopatch",
                            })
                    except Exception as err:
                        if not json_out:
                            typer.echo(f"Autopatch analysis failed for {key}: {err}")
            if json_out:
                typer.echo(json.dumps({"ingested": result.get("ingested", 0), "events": result.get("events") or []}, indent=2))
                continue
            if group == "root-cause":
                clusters = get_runtime_cluster_stats(workspace_root=workspace_root, limit=8)
                typer.echo("\n🔴 Live Root-Cause Feed")
                for cluster in clusters:
                    hint = (cluster.get("suggestion") or "").split("\n")[0] if cluster.get("suggestion") else "No fix hint yet"
                    typer.echo(f"{runtime_severity_icon(cluster.get('severity', 'warning'))} [{cluster.get('severity', 'warning')}] {cluster.get('rootCause') or cluster.get('message')} ({cluster.get('count', 0)})")
                    typer.echo(f"  fix: {hint}")
            else:
                for event in result.get("events") or []:
                    hint = (event.get("suggestion") or "").split("\n")[0] if event.get("suggestion") else "No fix hint yet"
                    typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}")
                    typer.echo(f"  fix: {hint}")
    except KeyboardInterrupt:
        pass
    finally:
        if proc.poll() is None:
            proc.terminate()
        set_pilot_state({"running": False, "pid": None}, workspace_root=workspace_root)


@app.command()
def tail(
    source: Optional[Path] = typer.Argument(None),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    limit: int = typer.Option(20, "--limit"),
    severity: Optional[str] = typer.Option(None, "--severity"),
    max_blocks: int = typer.Option(25, "--max-blocks"),
    live: bool = typer.Option(False, "--live"),
    from_start: bool = typer.Option(False, "--from-start"),
    poll_interval: float = typer.Option(1.2, "--poll-interval"),
    ai: bool = typer.Option(False, "--ai"),
    group: str = typer.Option("none", "--group"),
    slo_target: float = typer.Option(float(get_config("runtime_slo_target") or 99.9), "--slo-target"),
    slo_window_hours: int = typer.Option(int(get_config("runtime_slo_window_hours") or 24), "--slo-window-hours"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    if live and source is None:
        raise typer.BadParameter("Live mode requires a source file path.")
    if live and json_out:
        raise typer.BadParameter("Live mode does not support --json.")
    if source and not live:
        text = source.read_text()
        ingest_runtime_text(text, source=str(source), workspace_root=workspace_root, max_blocks=max_blocks, grouping_mode="semantic" if ai else "signature")

    if source and live:
        try:
            data = source.read_text()
            cursor = 0 if from_start else len(data)
        except Exception:
            cursor = 0
        typer.echo(f"Live incident feed started for {source}")
        try:
            while True:
                try:
                    data = source.read_text()
                except Exception:
                    time.sleep(max(0.2, poll_interval))
                    continue
                start = 0 if len(data) < cursor else cursor
                chunk = data[start:]
                cursor = len(data)
                if chunk.strip():
                    result = ingest_runtime_text(
                        chunk,
                        source=str(source),
                        workspace_root=workspace_root,
                        max_blocks=max_blocks,
                        grouping_mode="semantic" if ai else "signature",
                    )
                    window_events = get_runtime_events(workspace_root=workspace_root, limit=5000)
                    slo_signal = compute_runtime_slo_signal(
                        window_events,
                        target=float(slo_target or 99.9),
                        window_hours=max(1, int(slo_window_hours or 24)),
                    )
                    if group == "root-cause":
                        clusters = get_runtime_cluster_stats(workspace_root=workspace_root, limit=max(1, limit))
                        typer.echo("\n🔴 Live Root-Cause Feed")
                        typer.echo(f"SLO {slo_signal.get('targetPct')}% • burn {slo_signal.get('burnRate')} • {slo_signal.get('status')}")
                        for cluster in clusters:
                            hint = (cluster.get("suggestion") or "").split("\n")[0] if cluster.get("suggestion") else "No fix hint yet"
                            typer.echo(f"{runtime_severity_icon(cluster.get('severity', 'warning'))} [{cluster.get('severity', 'warning')}] {cluster.get('rootCause') or cluster.get('message')} ({cluster.get('count', 0)})")
                            typer.echo(f"  fix: {hint}")
                    else:
                        for event in result.get("events") or []:
                            loc = event.get("location") or {}
                            suffix = f" ({loc.get('file')}:{loc.get('line', '?')})" if loc.get("file") else ""
                            hint = (event.get("suggestion") or "").split("\n")[0] if event.get("suggestion") else "No fix hint yet"
                            typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}{suffix}")
                            typer.echo(f"  fix: {hint}")
                time.sleep(max(0.2, poll_interval))
        except KeyboardInterrupt:
            return

    events = get_runtime_events(workspace_root=workspace_root, limit=limit, severity=severity)
    window_events = get_runtime_events(workspace_root=workspace_root, limit=5000)
    slo_signal = compute_runtime_slo_signal(
        window_events,
        target=float(slo_target or 99.9),
        window_hours=max(1, int(slo_window_hours or 24)),
    )
    if json_out:
        typer.echo(json.dumps({"workspaceRoot": workspace_root, "count": len(events), "events": events, "slo": slo_signal}, indent=2))
        return
    if not events:
        typer.echo("No runtime events found.")
        return
    typer.echo("\n🛰 Runtime Tail")
    typer.echo(f"SLO {slo_signal.get('targetPct')}% • burn {slo_signal.get('burnRate')} • {slo_signal.get('status')} • sample {slo_signal.get('sampleSize')}")
    for event in events:
        loc = event.get("location") or {}
        suffix = f" ({loc.get('file')}:{loc.get('line', '?')})" if loc.get("file") else ""
        typer.echo(f"{runtime_severity_icon(event.get('severity', 'warning'))} [{event.get('severity', 'warning')}] {event.get('message', '')}{suffix}")
        typer.echo(f"  {event.get('source', 'unknown')} • {event.get('ts', '')}")


@app.command()
def explain(
    target: str = typer.Argument("last-error"),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    simple: bool = typer.Option(False, "--simple"),
    ai: bool = typer.Option(False, "--ai"),
    why_confidence: bool = typer.Option(False, "--why-confidence"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    compact: bool = typer.Option(False, "--compact"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    theme: Optional[str] = typer.Option(None, "--theme"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    event = None
    if target == "last-error":
        event = get_last_runtime_event(workspace_root=workspace_root)
    else:
        pool = get_runtime_events(workspace_root=workspace_root, limit=500)
        for item in pool:
            if item.get("id") == target:
                event = item
                break
    if not event:
        raise typer.BadParameter("No runtime event available. Run `errpilot pilot start` or `errpilot tail <logfile>` first.")

    ai_result = None
    if ai:
        ai_result = analyze_error_detailed(event.get("block") or "", {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "cache": True,
            "cache_ttl_hours": float(get_config("cache_ttl_hours", 48)),
            "redact": bool(get_config("redact", True)),
            "redact_emails": bool(get_config("redact_emails", False)),
            "prompt": get_config("prompt"),
            "theme": theme or get_config("theme"),
            "highlight": not no_highlight,
            "compact": compact,
            "no_spinner": True,
            "calibrate_confidence": not no_calibrate_confidence,
            "debug": False,
            "security": False,
        })

    if json_out:
        typer.echo(json.dumps({
            "event": event,
            "simple": {
                "rootCause": event.get("rootCause"),
                "suggestion": event.get("suggestion"),
            },
            "ai": ai_result,
            "confidenceReason": summarize_confidence_delta((ai_result or {}).get("meta", {}).get("analysisConfidence")) if ai_result else "",
        }, indent=2))
        return

    typer.echo(f"\n{runtime_severity_icon(event.get('severity', 'warning'))} Runtime Error Detected")
    typer.echo(event.get("message", "Runtime error"))
    if simple or not ai_result:
        typer.echo("\n🧠 Root Cause")
        typer.echo(event.get("rootCause", "Unknown"))
        typer.echo("\n💡 Suggested Fix")
        typer.echo(event.get("suggestion", "No suggestion available."))
    else:
        theme_name = theme or str(get_config("theme", "neon"))
        formatted = format_response(ai_result["raw"], ai_result["meta"], theme_name)
        render_output(formatted, theme_name, compact=compact, custom_themes={}, custom_only=False, highlight=not no_highlight)
        if why_confidence:
            typer.echo("\n🎯 Confidence Delta")
            typer.echo(summarize_confidence_delta((ai_result or {}).get("meta", {}).get("analysisConfidence")))
    loc = event.get("location") or {}
    if loc.get("file"):
        suffix = f":{loc.get('col')}" if loc.get("col") else ""
        typer.echo(f"\n📍 {loc.get('file')}:{loc.get('line', '?')}{suffix}")


@app.command()
def incident(
    input: str = typer.Argument(...),
    maybe_input: Optional[str] = typer.Argument(None),
    repro: bool = typer.Option(False, "--repro"),
    test_first: bool = typer.Option(False, "--test-first"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    json_out: bool = typer.Option(False, "--json"),
):
    started_at = time.time()
    source_input = maybe_input if input == "from" else input
    if not source_input:
        raise typer.BadParameter("Missing incident source. Use `errpilot incident from <url|json>`.")
    try:
        incident_payload = load_incident_input(
            source_input,
            command="incident",
            mode="fix",
            source="cli-python",
            stdin_text=read_stdin() if source_input == "-" else None,
        )
        prompt = build_failing_test_first_prompt(incident_payload)
        if repro or test_first:
            prompt += "\n\nPriority:\n- Output a minimal reproducible failing test first.\n- Then provide the smallest safe patch.\n"
        result = analyze_fix_detailed(incident_payload.get("errorText") or incident_payload.get("raw") or "", {
            "provider": provider,
            "model": model,
            "api_key": api_key,
            "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
            "calibrate_confidence": not no_calibrate_confidence,
            "extra_context": prompt,
            "mcp": mcp,
            "mcp_timeout_ms": mcp_timeout_ms,
            "mcp_max_context_chars": mcp_max_context_chars,
            "mcp_max_calls": mcp_max_calls,
            "mcp_env": mcp_env,
            "mcp_custom_paths": mcp_custom_paths,
            "no_spinner": True,
        })
        raw_output = str(result.get("raw") or "")
        diff_detected = "```diff" in raw_output or "\ndiff --git " in raw_output
        record_incident_event(
            {
                "stage": "fix",
                "command": "incident",
                "mode": "fix",
                "source": "cli-python",
                "sourceType": incident_payload.get("sourceType") or "unknown",
                "payloadFormat": incident_payload.get("payloadFormat") or "unknown",
                "provider": (result.get("meta") or {}).get("provider") or provider or "unknown",
                "model": (result.get("meta") or {}).get("model") or model or "unknown",
                "severity": incident_payload.get("severity") or "unknown",
                "rawChars": len(str(incident_payload.get("raw") or "")),
                "errorChars": len(str(incident_payload.get("errorText") or "")),
                "errorLines": len([line for line in str(incident_payload.get("errorText") or "").splitlines() if line.strip()]),
                "incidentId": incident_payload.get("incidentId") or "",
                "hasPayload": incident_payload.get("payload") is not None,
                "hasErrorText": bool(incident_payload.get("errorText")),
                "confidenceScore": ((result.get("meta") or {}).get("analysisConfidence") or {}).get("score"),
                "diffDetected": bool(diff_detected),
                "success": True,
                "latencyMs": int(round((time.time() - started_at) * 1000)),
            }
        )
        if json_out:
            typer.echo(
                json.dumps(
                    {
                        "source": incident_payload.get("source") or source_input,
                        "raw": result.get("raw", ""),
                        "meta": result.get("meta", {}),
                        "incident": {
                            "sourceType": incident_payload.get("sourceType"),
                            "severity": incident_payload.get("severity"),
                            "payloadFormat": incident_payload.get("payloadFormat"),
                        },
                    },
                    indent=2,
                )
            )
            return
        typer.echo("\n🚨 Incident-to-Fix")
        typer.echo(f"Source: {incident_payload.get('source') or source_input}")
        typer.echo(result.get("formatted") or result.get("raw") or "")
    except Exception as err:
        record_incident_event(
            {
                "stage": "fix",
                "command": "incident",
                "mode": "fix",
                "source": "cli-python",
                "sourceType": "url" if str(source_input or "").startswith(("http://", "https://")) else ("stdin" if source_input == "-" else "unknown"),
                "success": False,
                "error": str(err),
                "latencyMs": int(round((time.time() - started_at) * 1000)),
            }
        )
        raise


@app.command("incident-observability", hidden=True)
@app.command("incident-stats")
def incident_observability(
    section: str = typer.Option(
        "all",
        "--section",
        help="Section: all, summary, stages, source-types, providers, models, commands, sources, recent, top.",
    ),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    stage: str = typer.Option("", "--stage", help="Filter by stage (ingest|fix|timeline|share|preview)."),
    source_type: str = typer.Option("", "--source-type", help="Filter by source type (url|file|raw|stdin)."),
    provider: str = typer.Option("", "--provider", help="Filter by provider (exact)."),
    model: str = typer.Option("", "--model", help="Filter by model (exact)."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    success: str = typer.Option("", "--success", help="Filter by success (true|false)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear incident observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "stages", "source-types", "providers", "models", "commands", "sources", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_incident_history()
    payload = get_incident_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        stage=str(stage or ""),
        source_type=str(source_type or ""),
        provider=str(provider or ""),
        model=str(model or ""),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
        success=str(success or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "summary": payload.get("summary"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "stages":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "byStage": payload.get("byStage"),
                        "topStages": payload.get("topStages"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "source-types":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "bySourceType": payload.get("bySourceType"),
                        "topSourceTypes": payload.get("topSourceTypes"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "providers":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "byProvider": payload.get("byProvider"),
                        "topProviders": payload.get("topProviders"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "models":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "byModel": payload.get("byModel"),
                        "topModels": payload.get("topModels"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "commands":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "byCommand": payload.get("byCommand"),
                        "topCommands": payload.get("topCommands"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "sources":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "bySource": payload.get("bySource"),
                        "topSources": payload.get("topSources"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "recent":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "recent": payload.get("recent"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        elif section_key == "top":
            typer.echo(
                json.dumps(
                    {
                        "generatedAt": payload.get("generatedAt"),
                        "topStages": payload.get("topStages"),
                        "topSourceTypes": payload.get("topSourceTypes"),
                        "topProviders": payload.get("topProviders"),
                        "topModels": payload.get("topModels"),
                        "topCommands": payload.get("topCommands"),
                        "topSources": payload.get("topSources"),
                        "filters": payload.get("filters"),
                    },
                    indent=2,
                )
            )
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n🚨 Incident Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: incident observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Events: {summary_row.get('total', 0)} • success {summary_row.get('success', 0)} • failed {summary_row.get('failed', 0)} • success rate {int(round(float(summary_row.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Ingests: {summary_row.get('ingests', 0)} • fixes: {summary_row.get('fixes', 0)} • timelines: {summary_row.get('timelines', 0)} • shares: {summary_row.get('shares', 0)}"
        )
        typer.echo(
            f"Avg raw chars: {summary_row.get('avgRawChars', 0)} • avg error chars: {summary_row.get('avgErrorChars', 0)} • avg confidence: {float(summary_row.get('avgConfidenceScore', 0)):.2f}"
        )
        typer.echo(
            f"Source types: {summary_row.get('sourceTypes', 0)} • Providers: {summary_row.get('providers', 0)} • Models: {summary_row.get('models', 0)} • Commands: {summary_row.get('commands', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Stages")
        top_stages = payload.get("topStages") or []
        if not top_stages:
            typer.echo("- none")
        for idx, item in enumerate(top_stages, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Source Types")
        top_source_types = payload.get("topSourceTypes") or []
        if not top_source_types:
            typer.echo("- none")
        for idx, item in enumerate(top_source_types, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Providers")
        top_providers = payload.get("topProviders") or []
        if not top_providers:
            typer.echo("- none")
        for idx, item in enumerate(top_providers, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
        typer.echo("\nTop Models")
        top_models = payload.get("topModels") or []
        if not top_models:
            typer.echo("- none")
        for idx, item in enumerate(top_models, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Sources")
        top_sources = payload.get("topSources") or []
        if not top_sources:
            typer.echo("- none")
        for idx, item in enumerate(top_sources, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
    if section_key in {"all", "stages"}:
        typer.echo("\nStage Breakdown")
        rows = payload.get("byStage") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%"
            )
    if section_key in {"all", "source-types"}:
        typer.echo("\nSource Type Breakdown")
        rows = payload.get("bySourceType") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg raw chars {item.get('avgRawChars', 0)}"
            )
    if section_key in {"all", "providers"}:
        typer.echo("\nProvider Breakdown")
        rows = payload.get("byProvider") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "models"}:
        typer.echo("\nModel Breakdown")
        rows = payload.get("byModel") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg raw chars {item.get('avgRawChars', 0)}"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg raw chars {item.get('avgRawChars', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Events")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            confidence_suffix = (
                f" • conf {float(event.get('confidenceScore', 0)):.2f}"
                if event.get("confidenceScore") is not None
                else ""
            )
            incident_suffix = f" • incident {event.get('incidentId')}" if event.get("incidentId") else ""
            typer.echo(
                f"{idx}. [{'ok' if event.get('success') else 'fail'}] {event.get('stage') or 'ingest'} {event.get('sourceType') or 'unknown'} {event.get('provider') or 'unknown'}:{event.get('model') or 'unknown'}{confidence_suffix}{incident_suffix} @ {ts}"
            )
    typer.echo("")


@app.command()
def timeline(
    incident_id: str = typer.Argument(...),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    slo_target: float = typer.Option(float(get_config("runtime_slo_target") or 99.9), "--slo-target"),
    slo_window_hours: int = typer.Option(int(get_config("runtime_slo_window_hours") or 24), "--slo-window-hours"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    payload = build_incident_timeline(
        incident_id,
        workspace_root=workspace_root,
        slo_target=float(slo_target or 99.9),
        slo_window_hours=max(1, int(slo_window_hours or 24)),
    )
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🕒 Incident Timeline")
    typer.echo(f"Incident: {incident_id}")
    typer.echo(f"First Seen: {payload.get('firstSeen') or 'n/a'}")
    typer.echo(f"Last Seen: {payload.get('lastSeen') or 'n/a'}")
    typer.echo(f"Occurrences: {payload.get('occurrences', 0)}")
    blast = payload.get("blastRadius") or {}
    typer.echo(f"Blast Radius: {blast.get('sources', 0)} source(s), {blast.get('files', 0)} file(s), highest={blast.get('highestSeverity', 'warning')}")
    impact = payload.get("impact") or {}
    if impact:
        typer.echo(f"Impact Score: {impact.get('score')} ({impact.get('level')})")
    slo = payload.get("slo") or {}
    if slo:
        typer.echo(f"SLO Burn: {slo.get('burnRate')} (target {slo.get('targetPct')}% • {slo.get('status')})")
    spikes = payload.get("spikes") or []
    if spikes:
        typer.echo("\nFrequency Spikes")
        for item in spikes:
            typer.echo(f"- {item.get('hour')}: {item.get('count')} events")
    deploy = payload.get("deployHints") or []
    if deploy:
        typer.echo("\nDeploy Correlation Hints")
        for item in deploy:
            typer.echo(f"- {item.get('sha')} {item.get('ts')} {item.get('subject')}")


@app.command()
def share(
    incident_id: str = typer.Argument(...),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    redact: bool = typer.Option(True, "--redact/--no-redact", help="Redact secrets from the report (default: on)."),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    gist: bool = typer.Option(False, "--gist"),
    out: Optional[Path] = typer.Option(None, "--out"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    payload = build_incident_timeline(incident_id, workspace_root=workspace_root)
    event = payload.get("target") or {}
    header = (
        "# ErrPilot Incident Report\n\n"
        f"- Incident ID: {incident_id}\n"
        f"- Severity: {event.get('severity', 'warning')}\n"
        f"- First Seen: {payload.get('firstSeen') or 'n/a'}\n"
        f"- Last Seen: {payload.get('lastSeen') or 'n/a'}\n"
        f"- Occurrences: {payload.get('occurrences', 0)}\n"
    )
    root_cause = f"\n## Root Cause\n\n{payload.get('rootCause') or 'Unknown'}\n"
    fix_plan = f"\n## One-Line Fix Plan\n\n{payload.get('suggestion') or 'No fix suggestion available.'}\n"
    blast = payload.get("blastRadius") or {}
    blast_md = (
        "\n## Blast Radius\n\n"
        f"- Sources: {blast.get('sources', 0)}\n"
        f"- Files: {blast.get('files', 0)}\n"
        f"- Highest Severity: {blast.get('highestSeverity', 'warning')}\n"
    )
    deploy_hints = payload.get("deployHints") or []
    deploy_md = "\n## Deploy Correlation Hints\n\n"
    if deploy_hints:
        deploy_md += "\n".join([f"- {item.get('sha')} {item.get('ts')} {item.get('subject')}" for item in deploy_hints]) + "\n"
    else:
        deploy_md += "- No commit hints found in the incident window.\n"
    snippet = f"\n## Error Snippet\n\n```\n{str(event.get('block') or '')[:2400]}\n```\n"
    report = f"{header}{root_cause}{fix_plan}{blast_md}{deploy_md}{snippet}"
    if redact:
        report = redact_report_text(report, redact_emails=bool(redact_emails))
    elif gist:
        typer.echo("⚠️  Warning: publishing an unredacted incident report. Use --redact (default) to strip secrets.")
    out_file = out.resolve() if out else (Path(workspace_root) / ".errpilot" / "shares" / f"incident-{incident_id}.md")
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(report)
    gist_url = ""
    gist_error = ""
    if gist:
        run = subprocess.run(["gh", "gist", "create", str(out_file), "-d", f"ErrPilot incident {incident_id}"], capture_output=True, text=True)
        if run.returncode == 0:
            gist_url = (run.stdout or "").strip()
        else:
            gist_error = (run.stderr or run.stdout or "Unable to publish gist.").strip()
    result = {"incidentId": incident_id, "outFile": str(out_file), "redacted": bool(redact), "gist": gist_url, "gistError": gist_error}
    if json_out:
        typer.echo(json.dumps(result, indent=2))
        return
    typer.echo(f"Incident report exported: {out_file}")
    if gist_url:
        typer.echo(f"Gist: {gist_url}")
    elif gist:
        typer.echo(f"Gist publish failed: {gist_error or 'gh CLI not available.'}")


@patch_app.command("preview")
def patch_preview(
    incident_id: str = typer.Argument(...),
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    risk: bool = typer.Option(False, "--risk"),
    rollback_plan: bool = typer.Option(False, "--rollback-plan"),
    verify: str = typer.Option(str(get_config("patch_preview_verify_command") or ""), "--verify"),
    verify_timeout: int = typer.Option(int(get_config("patch_preview_verify_timeout") or 300), "--verify-timeout"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    json_out: bool = typer.Option(False, "--json"),
):
    workspace_root = str(workspace.resolve())
    event = find_incident_event_by_id(incident_id, workspace_root=workspace_root)
    if not event or not event.get("block"):
        raise typer.BadParameter(f"Incident id not found: {incident_id}")
    result = analyze_fix_detailed(str(event.get("block") or ""), {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
            "provider_fallbacks": provider_fallbacks,
            "provider_auto_fallback": provider_auto_fallback,
        "calibrate_confidence": not no_calibrate_confidence,
        "no_spinner": True,
    })
    raw = str(result.get("raw") or "")
    diff = ""
    if "```diff" in raw:
        after = raw.split("```diff", 1)[1]
        diff = after.split("```", 1)[0].strip()
        if diff and not diff.startswith("diff --git"):
            diff = "diff --git a/file b/file\n" + diff
    diff_body = _normalize_diff_body(diff) if diff else ""
    risk_payload = build_diff_intelligence(diff_body) if risk and diff_body else None
    rollback_payload = build_rollback_plan(diff_body) if rollback_plan else None
    verify_payload = run_patch_preview_verification(
        diff_body=diff_body,
        verify_command=verify,
        verify_timeout_sec=max(1, int(verify_timeout or 300)),
        workspace_root=workspace_root,
    )
    payload = {
        "incidentId": incident_id,
        "message": event.get("message"),
        "rootCause": event.get("rootCause"),
        "suggestion": event.get("suggestion"),
        "diff": diff,
        "risk": risk_payload,
        "rollbackPlan": rollback_payload,
        "verify": verify_payload,
    }
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🧩 Patch Preview")
    typer.echo(f"Incident: {incident_id}")
    typer.echo(f"Message: {event.get('message', '')}")
    if event.get("rootCause"):
        typer.echo(f"Root Cause: {event.get('rootCause')}")
    if event.get("suggestion"):
        typer.echo(f"One-line Fix: {event.get('suggestion')}")
    if diff:
        typer.echo("")
        typer.echo(diff)
    else:
        typer.echo("\nNo diff section produced by provider output.")
    if risk_payload:
        summary = (risk_payload.get("summary") or {})
        typer.echo("\n⚠️ Risk Hotspots")
        typer.echo(f"Hunks: {summary.get('totalHunks', 0)} • high: {summary.get('highRisk', 0)} • medium: {summary.get('mediumRisk', 0)} • low: {summary.get('lowRisk', 0)}")
        for hotspot in (risk_payload.get("hotspots") or [])[:8]:
            typer.echo(f"- [{hotspot.get('risk')}] {hotspot.get('file') or 'unknown'}:{hotspot.get('line') or '?'} {hotspot.get('summary') or ''}")
    if rollback_payload:
        typer.echo("\n↩ Rollback Plan")
        for idx, step in enumerate(rollback_payload.get("steps") or []):
            typer.echo(f"{idx + 1}. {step}")
    if verify_payload.get("enabled"):
        typer.echo("\n🧪 Verification")
        typer.echo(f"Command: {verify_payload.get('verifyCommand')}")
        typer.echo(f"Status: {verify_payload.get('status')}")
        validate = verify_payload.get("validate") or {}
        if validate.get("exitCode") is not None:
            typer.echo(f"Exit Code: {validate.get('exitCode')}")
        output = str(validate.get("output") or (verify_payload.get("applyCheck") or {}).get("output") or "")
        if output:
            typer.echo(output[:900])


@memory_app.command("suggest")
def memory_suggest(
    query: str = typer.Option(..., "--for", metavar="error"),
    top_k: int = typer.Option(5, "--top-k"),
    env: str = typer.Option("auto", "--env"),
    recommend: bool = typer.Option(True, "--recommend/--no-recommend"),
    json_out: bool = typer.Option(False, "--json"),
):
    hits = search_similar_fixes(query, root_dir=Path.cwd(), top_k=top_k, mode="fix", environment=env)
    stats = team_memory_stats(root_dir=Path.cwd())
    recommendations = build_memory_recommendations(query=query, hits=hits, stats=stats) if recommend else []
    payload = {"query": query, "stats": stats, "hits": hits, "recommendations": recommendations}
    if json_out:
        typer.echo(json.dumps(payload, indent=2))
        return
    typer.echo("\n🧠 Memory Suggestions")
    typer.echo(f"Query: {query}")
    typer.echo(f"Team acceptance: {int(round(float(stats.get('acceptanceRate', 0)) * 100))}% ({stats.get('accepted', 0)}/{stats.get('total', 0)})")
    if not hits:
        typer.echo("No similar past fixes found.")
    else:
        for idx, item in enumerate(hits):
            source = f" {item.get('sourcePlatform')}/{item.get('sourceId')}" if item.get("sourcePlatform") and item.get("sourceId") else ""
            typer.echo(f"{idx + 1}. [{item.get('outcome', 'accepted')}] score={item.get('score', 0)}{source} {item.get('signature') or '(no signature)'}")
            if item.get("summary"):
                typer.echo(f"   {str(item.get('summary'))[:180]}")
    if recommendations:
        typer.echo("\nLearning Recommendations")
        for item in recommendations:
            typer.echo(f"- {item}")


@memory_app.command("stats")
def memory_stats(
    recommend: bool = typer.Option(False, "--recommend"),
    json_out: bool = typer.Option(False, "--json"),
):
    stats = team_memory_stats(root_dir=Path.cwd())
    recommendations = build_memory_recommendations(query="", hits=[], stats=stats) if recommend else []
    if json_out:
        typer.echo(json.dumps({**stats, "recommendations": recommendations}, indent=2))
        return
    typer.echo(f"Entries: {stats.get('total', 0)} • accepted: {stats.get('accepted', 0)} • rejected: {stats.get('rejected', 0)} • acceptance: {int(round(float(stats.get('acceptanceRate', 0)) * 100))}%")
    if recommendations:
        typer.echo("\nLearning Recommendations")
        for item in recommendations:
            typer.echo(f"- {item}")


@memory_app.command("search")
def memory_search(
    query: list[str] = typer.Argument(...),
    top_k: int = typer.Option(5, "--top-k", "-k"),
    env: str = typer.Option("auto", "--env"),
    json_out: bool = typer.Option(False, "--json"),
):
    text = " ".join(query).strip()
    hits = search_similar_fixes(text, root_dir=Path.cwd(), top_k=top_k, mode="fix", environment=env)
    if json_out:
        typer.echo(json.dumps({"hits": hits}, indent=2))
        return
    if not hits:
        typer.echo("No similar fixes found.")
        return
    for idx, item in enumerate(hits):
        source = f" {item.get('sourcePlatform')}/{item.get('sourceId')}" if item.get("sourcePlatform") and item.get("sourceId") else ""
        typer.echo(f"{idx + 1}. [{item.get('outcome', 'accepted')}] score={item.get('score', 0)}{source} {item.get('signature') or '(no signature)'}")
        if item.get("summary"):
            typer.echo(f"   {str(item.get('summary'))[:140]}")


@memory_app.command("record")
def memory_record(
    signature: str = typer.Option(..., "--signature"),
    outcome: str = typer.Option(..., "--outcome"),
    summary: str = typer.Option("", "--summary"),
    language: str = typer.Option("unknown", "--language"),
    provider: str = typer.Option("unknown", "--provider"),
    model: str = typer.Option("unknown", "--model"),
):
    entry = record_team_memory_entry({
        "signature": signature,
        "outcome": outcome,
        "summary": summary,
        "language": language,
        "provider": provider,
        "model": model,
    }, root_dir=Path.cwd())
    typer.echo(f"Recorded memory entry {entry.get('id')}")


@memory_app.command("sources")
def memory_sources(json_out: bool = typer.Option(False, "--json")):
    sources = detect_memory_sources(workspace_root=str(Path.cwd()))
    if json_out:
        typer.echo(json.dumps({"sources": sources}, indent=2))
        return
    for source in sources:
        state = "missing"
        if source.get("exists"):
            state = f"{source.get('entryCount', 0)} entries"
        typer.echo(f"{source.get('platform')}: {source.get('path')} ({state})")


@app.command("ci-check")
def ci_check(
    inputs: list[Path],
    workspace: Path = typer.Option(Path.cwd(), "--workspace"),
    severity: str = typer.Option("critical", "--severity"),
    max_errors: int = typer.Option(100, "--max-errors"),
    max_lines_per_block: int = typer.Option(120, "--max-lines-per-block"),
    fail_known: bool = typer.Option(True, "--fail-known/--no-fail-known"),
    baseline: Optional[str] = typer.Option(None, "--baseline"),
    ai_group: bool = typer.Option(False, "--ai-group"),
    semantic_merge_threshold: float = typer.Option(0.74, "--semantic-merge-threshold"),
    semantic_lexical_threshold: float = typer.Option(0.62, "--semantic-lexical-threshold"),
    semantic_embedding_threshold: float = typer.Option(0.84, "--semantic-embedding-threshold"),
    provider_embeddings: bool = typer.Option(True, "--provider-embeddings/--no-provider-embeddings"),
    embedding_model: Optional[str] = typer.Option(None, "--embedding-model"),
    embedding_cache_ttl_hours: float = typer.Option(24.0, "--embedding-cache-ttl-hours"),
    embedding_cache_max: int = typer.Option(400, "--embedding-cache-max"),
    json_out: bool = typer.Option(False, "--json"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
):
    workspace_root = str(workspace.resolve())
    input_rows: list[dict[str, str]] = []
    for inp in inputs:
        source = str(inp)
        if source == "-":
            input_rows.append({"source": "stdin", "text": sys.stdin.read()})
        else:
            input_rows.append({"source": source, "text": inp.read_text()})
    parsed_batch = extract_batch_from_inputs(
        input_rows,
        max_blocks=max_errors,
        max_lines_per_block=max_lines_per_block,
        record=True,
        command="ci-check",
        mode="analyze",
        source="cli-python",
    )
    blocks = list(parsed_batch.get("blocks") or [])
    level_order = {"warning": 0, "error": 1, "critical": 2}
    threshold_rank = level_order.get(severity, 2)
    known = get_known_fingerprint_set(workspace_root=workspace_root)
    if baseline:
        show = subprocess.run(
            ["git", "show", f"{baseline}:.errpilot/runtime-store.json"],
            capture_output=True,
            text=True,
        )
        if show.returncode == 0 and show.stdout.strip():
            try:
                baseline_data = json.loads(show.stdout)
                for key in (baseline_data.get("clusters") or {}).keys():
                    known.add(key)
            except Exception:
                pass

    findings = []
    for block in blocks:
        sev = classify_severity(block)
        fp = build_runtime_fingerprint(block)
        root_cause = infer_runtime_insight(block).get("rootCause", "")
        semantic_key = build_semantic_cluster_key(root_cause or block)
        key = semantic_key if ai_group else fp
        recurring = key in known
        fail_by_sev = level_order.get(sev, 0) >= threshold_rank
        fail_by_known = bool(fail_known and recurring)
        findings.append({
            "severity": sev,
            "block": block,
            "fingerprint": key,
            "recurring": recurring,
            "rootCause": root_cause,
            "location": extract_location(block),
            "fail": bool(fail_by_sev or fail_by_known),
        })
    failing = [f for f in findings if f.get("fail")]
    recurring = [f for f in findings if f.get("recurring")]
    summary = {
        "total": len(findings),
        "threshold": severity,
        "failing": len(failing),
        "recurring": len(recurring),
        "failKnown": bool(fail_known),
        "baseline": baseline or "",
        "batch": parsed_batch.get("summary") or {},
    }
    summary["message"] = f"failing={summary['failing']}/{summary['total']}, recurring={summary['recurring']}"
    ci_adapter = resolve_ci_mode(ci, ci_provider)
    summary["ciRuntime"] = ci_adapter.get("runtime")

    if ai_group:
        runtime_events = []
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        for item in findings:
            runtime_events.append({
                "id": f"{int(time.time() * 1000)}-{os.urandom(3).hex()}",
                "ts": now,
                "source": "ci-check",
                "severity": item["severity"],
                "message": item["block"].splitlines()[0] if item["block"] else "Runtime error",
                "block": item["block"],
                "fingerprint": build_runtime_fingerprint(item["block"]),
                "location": item["location"],
                "rootCause": item.get("rootCause") or "",
                "suggestion": "",
            })
        ingest_runtime_events(
            runtime_events,
            workspace_root=workspace_root,
            grouping_mode="semantic",
            semantic_merge_threshold=semantic_merge_threshold,
            semantic_lexical_threshold=semantic_lexical_threshold,
        )
    else:
        ingest_runtime_text(
            "\n\n".join(blocks),
            source="ci-check",
            workspace_root=workspace_root,
            max_blocks=max_errors,
        )

    if json_out:
        typer.echo(json.dumps({"summary": summary, "failing": failing}, indent=2))
    elif ci_adapter.get("enabled"):
        for item in failing:
            recurring_tag = " [KNOWN-PATTERN]" if item.get("recurring") else ""
            message = f"{item['severity'].upper()}: {item['block'].splitlines()[0][:180]}{recurring_tag}"
            typer.echo(build_annotation(level="error", message=message, provider=ci_adapter.get("provider"), **item["location"]))
        notice_level = "error" if failing else "notice"
        typer.echo(build_annotation(level=notice_level, message=f"ErrPilot ci-check: {summary['message']}, threshold={summary['threshold']}", provider=ci_adapter.get("provider")))
        typer.echo(build_annotation(level="notice", message=build_ci_runtime_status_line(ci_adapter.get("runtime")), provider=ci_adapter.get("provider")))
    elif failing:
        render_error(f"ci-check failed: {summary['message']}.", get_config("theme"))
    else:
        render_output(f"ci-check passed: {summary['message']}.", get_config("theme"), custom_themes={}, custom_only=False)

    if failing:
        raise typer.Exit(1)


@app.command("diff-intel")
def diff_intel(
    diff_file: Optional[Path] = typer.Argument(None, exists=False),
    stdin: bool = typer.Option(False, "--stdin", help="Read diff input from stdin."),
    risk: str = typer.Option("all", "--risk", help="Risk filter: all, high, medium, or low."),
    top: int = typer.Option(8, "--top", help="Top hotspot rows to print."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
):
    input_text = ""
    if stdin:
        input_text = read_stdin()
    if not input_text and diff_file:
        if not diff_file.exists():
            raise typer.BadParameter(f"Diff file not found: {diff_file}")
        input_text = diff_file.read_text()
    if not str(input_text or "").strip():
        raise typer.BadParameter("Provide diff input via [diff_file] or --stdin.")

    normalized = normalize_diff_intel_input(input_text)
    payload = build_diff_intelligence(normalized)
    if json_out:
        typer.echo(json.dumps({
            "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "input": {
                "source": "stdin" if stdin else str(diff_file.resolve()) if diff_file else "unknown",
                "lines": len(normalized.splitlines()),
            },
            "intelligence": payload,
        }, indent=2))
        return
    typer.echo("")
    typer.echo(format_diff_intelligence_report(payload, top=max(1, int(top or 8)), risk=risk))
    typer.echo("")


@app.command()
def metrics(
    section: str = typer.Option("all", "--section", help="Section: all, summary, providers, commands, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    provider: str = typer.Option("", "--provider", help="Filter provider rows by name."),
    command: str = typer.Option("", "--command", help="Filter command rows by name."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear recorded metrics after printing."),
):
    raw = get_observability_metrics()
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "providers", "commands", "top"}:
        section_key = "all"
    top_n = max(1, int(top or 5))
    provider_filter = str(provider or "").strip().lower()
    command_filter = str(command or "").strip().lower()

    provider_entries = [
        (name, entry)
        for name, entry in (raw.get("providers") or {}).items()
        if not provider_filter or str(name).lower().find(provider_filter) >= 0
    ]
    command_entries = [
        (name, entry)
        for name, entry in (raw.get("commands") or {}).items()
        if not command_filter or str(name).lower().find(command_filter) >= 0
    ]
    provider_rows = [{"name": name, **dict(entry or {})} for name, entry in provider_entries]
    command_rows = [{"name": name, **dict(entry or {})} for name, entry in command_entries]
    provider_calls = sum(int(item.get("total") or 0) for item in provider_rows)
    provider_success = sum(int(item.get("success") or 0) for item in provider_rows)
    command_runs = sum(int(item.get("total") or 0) for item in command_rows)
    command_cached = sum(int(item.get("cached") or 0) for item in command_rows)
    avg_provider_latency = (
        round(
            sum(float(item.get("avgLatencyMs") or 0) * int(item.get("total") or 0) for item in provider_rows)
            / max(1, provider_calls),
            2,
        )
        if provider_calls
        else 0.0
    )
    avg_command_duration = (
        round(
            sum(float(item.get("avgDurationMs") or 0) * int(item.get("total") or 0) for item in command_rows)
            / max(1, command_runs),
            2,
        )
        if command_runs
        else 0.0
    )
    sorted_providers = sorted(provider_rows, key=lambda item: int(item.get("total") or 0), reverse=True)
    sorted_commands = sorted(command_rows, key=lambda item: int(item.get("total") or 0), reverse=True)
    busiest_provider = sorted_providers[0] if sorted_providers else None
    busiest_command = sorted_commands[0] if sorted_commands else None
    top_providers = [
        {
            "name": item.get("name"),
            "total": item.get("total", 0),
            "successRate": item.get("successRate", 0),
            "latencyP95Ms": item.get("latencyP95Ms", 0),
        }
        for item in sorted_providers[:top_n]
    ]
    top_commands = [
        {
            "name": item.get("name"),
            "total": item.get("total", 0),
            "cacheHitRate": item.get("cacheHitRate", 0),
            "durationP95Ms": item.get("durationP95Ms", 0),
        }
        for item in sorted_commands[:top_n]
    ]
    filtered = {
        "generatedAt": raw.get("generatedAt"),
        "summary": {
            "providers": len(provider_rows),
            "commands": len(command_rows),
            "totalProviderCalls": provider_calls,
            "totalCommandRuns": command_runs,
            "overallProviderSuccessRate": int(round((provider_success / provider_calls) * 100)) if provider_calls else 0,
            "overallCacheHitRate": int(round((command_cached / command_runs) * 100)) if command_runs else 0,
            "avgProviderLatencyMs": avg_provider_latency,
            "avgCommandDurationMs": avg_command_duration,
            "busiestProvider": {"name": busiest_provider.get("name"), "total": busiest_provider.get("total")} if busiest_provider else None,
            "busiestCommand": {"name": busiest_command.get("name"), "total": busiest_command.get("total")} if busiest_command else None,
        },
        "topProviders": top_providers,
        "topCommands": top_commands,
        "providers": {name: entry for name, entry in provider_entries},
        "commands": {name: entry for name, entry in command_entries},
    }
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": filtered["generatedAt"], "summary": filtered["summary"]}, indent=2))
        elif section_key == "providers":
            typer.echo(json.dumps({"generatedAt": filtered["generatedAt"], "providers": filtered["providers"], "topProviders": filtered["topProviders"]}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": filtered["generatedAt"], "commands": filtered["commands"], "topCommands": filtered["topCommands"]}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": filtered["generatedAt"], "topProviders": filtered["topProviders"], "topCommands": filtered["topCommands"]}, indent=2))
        else:
            typer.echo(json.dumps(filtered, indent=2))
    else:
        typer.echo("\n📈 ErrPilot Metrics")
        typer.echo(f"Generated: {filtered.get('generatedAt') or 'n/a'}")
        if section_key in {"all", "summary"}:
            summary = filtered.get("summary") or {}
            typer.echo(
                f"Providers: {summary.get('providers', 0)} • calls: {summary.get('totalProviderCalls', 0)} • success: {summary.get('overallProviderSuccessRate', 0)}% • avg latency: {int(round(float(summary.get('avgProviderLatencyMs', 0))))}ms"
            )
            typer.echo(
                f"Commands: {summary.get('commands', 0)} • runs: {summary.get('totalCommandRuns', 0)} • cache hit: {summary.get('overallCacheHitRate', 0)}% • avg duration: {int(round(float(summary.get('avgCommandDurationMs', 0))))}ms"
            )
            if summary.get("busiestProvider"):
                typer.echo(f"Busiest provider: {summary['busiestProvider']['name']} ({summary['busiestProvider']['total']})")
            if summary.get("busiestCommand"):
                typer.echo(f"Busiest command: {summary['busiestCommand']['name']} ({summary['busiestCommand']['total']})")
        if section_key in {"all", "top"}:
            typer.echo("\nTop Providers")
            if not top_providers:
                typer.echo("- none")
            for idx, item in enumerate(top_providers, start=1):
                typer.echo(
                    f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {item.get('successRate', 0)}% • p95 {int(round(float(item.get('latencyP95Ms', 0))))}ms"
                )
            typer.echo("\nTop Commands")
            if not top_commands:
                typer.echo("- none")
            for idx, item in enumerate(top_commands, start=1):
                typer.echo(
                    f"{idx}. {item.get('name')} • total {item.get('total', 0)} • cache {item.get('cacheHitRate', 0)}% • p95 {int(round(float(item.get('durationP95Ms', 0))))}ms"
                )
        if section_key in {"all", "providers"}:
            typer.echo("\nProvider Breakdown")
            if not provider_rows:
                typer.echo("- no providers matched")
            for item in provider_rows:
                typer.echo(
                    f"{item.get('name')}: {item.get('successRate', 0)}% ok • total {item.get('total', 0)} • avg {int(round(float(item.get('avgLatencyMs', 0))))}ms • p95 {int(round(float(item.get('latencyP95Ms', 0))))}ms • models {item.get('modelCount', 0)}"
                )
        if section_key in {"all", "commands"}:
            typer.echo("\nCommand Breakdown")
            if not command_rows:
                typer.echo("- no commands matched")
            for item in command_rows:
                typer.echo(
                    f"{item.get('name')}: total {item.get('total', 0)} • cache {item.get('cacheHitRate', 0)}% • avg {int(round(float(item.get('avgDurationMs', 0))))}ms • p95 {int(round(float(item.get('durationP95Ms', 0))))}ms"
                )
        typer.echo("")
    if clear:
        clear_metrics()
        typer.echo("Metrics cleared.")


@app.command("cache-observability", hidden=True)
@app.command("cache-stats")
def cache_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, providers, models, commands, modes, sources, operations, results, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    op: str = typer.Option("", "--op", help="Filter by operation (get|set|clear)."),
    result: str = typer.Option("", "--result", help="Filter by result (hit|miss|expired|write|clear|error)."),
    provider: str = typer.Option("", "--provider", help="Filter by provider (exact)."),
    model: str = typer.Option("", "--model", help="Filter by model (exact)."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear cache observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "providers", "models", "commands", "modes", "sources", "operations", "results", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_cache_history()
    payload = get_cache_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        op=str(op or ""),
        result=str(result or ""),
        provider=str(provider or ""),
        model=str(model or ""),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "providers":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byProvider": payload.get("byProvider"), "topProviders": payload.get("topProviders"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "models":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byModel": payload.get("byModel"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "operations":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byOp": payload.get("byOp"), "topOperations": payload.get("topOperations"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "results":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byResult": payload.get("byResult"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topProviders": payload.get("topProviders"), "topCommands": payload.get("topCommands"), "topSources": payload.get("topSources"), "topOperations": payload.get("topOperations"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n💾 Cache Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: cache observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Events: {summary_row.get('totalEvents', 0)} • gets {summary_row.get('gets', 0)} • sets {summary_row.get('sets', 0)} • clears {summary_row.get('clears', 0)}"
        )
        typer.echo(
            f"Hit rate: {int(round(float(summary_row.get('hitRate', 0)) * 100))}% • misses {summary_row.get('misses', 0)} • expired {summary_row.get('expired', 0)}"
        )
        typer.echo(
            f"Active entries: {summary_row.get('activeEntries', 0)} • avg payload {summary_row.get('inventoryAvgPayloadBytes', 0)} bytes"
        )
        typer.echo(
            f"Providers: {summary_row.get('providers', 0)} • Models: {summary_row.get('models', 0)} • Commands: {summary_row.get('commands', 0)} • Sources: {summary_row.get('sources', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Providers")
        top_providers = payload.get("topProviders") or []
        if not top_providers:
            typer.echo("- none")
        for idx, item in enumerate(top_providers, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • hit rate {int(round(float(item.get('hitRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • hit rate {int(round(float(item.get('hitRate', 0)) * 100))}%"
            )
        typer.echo("\nTop Operations")
        top_ops = payload.get("topOperations") or []
        if not top_ops:
            typer.echo("- none")
        for idx, item in enumerate(top_ops, start=1):
            typer.echo(f"{idx}. {item.get('name')} • total {item.get('total', 0)}")
    if section_key in {"all", "providers"}:
        typer.echo("\nProvider Breakdown")
        rows = payload.get("byProvider") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • gets {item.get('gets', 0)} • sets {item.get('sets', 0)} • hit rate {int(round(float(item.get('hitRate', 0)) * 100))}%"
            )
    if section_key in {"all", "models"}:
        typer.echo("\nModel Breakdown")
        rows = payload.get("byModel") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • gets {item.get('gets', 0)} • sets {item.get('sets', 0)} • hit rate {int(round(float(item.get('hitRate', 0)) * 100))}%"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • gets {item.get('gets', 0)} • sets {item.get('sets', 0)} • hit rate {int(round(float(item.get('hitRate', 0)) * 100))}%"
            )
    if section_key in {"all", "operations"}:
        typer.echo("\nOperation Breakdown")
        rows = payload.get("byOp") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • hits {item.get('hits', 0)} • misses {item.get('misses', 0)} • expired {item.get('expired', 0)}"
            )
    if section_key in {"all", "results"}:
        typer.echo("\nResult Breakdown")
        rows = payload.get("byResult") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(f"{name}: total {item.get('total', 0)}")
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Events")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            key = str(event.get("key") or "")
            key_suffix = f" key={key[:8]}" if key else ""
            typer.echo(
                f"{idx}. {event.get('op')}/{event.get('result')} {event.get('command')} {event.get('provider')}:{event.get('model')}{key_suffix} @ {ts}"
            )
    typer.echo("")


@app.command("context-observability", hidden=True)
@app.command("context-stats", hidden=True)
@app.command("context")
def context_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, commands, modes, sources, strategies, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    strategy: str = typer.Option("", "--strategy", help="Filter by strategy (none|files|directories|mixed)."),
    success: str = typer.Option("", "--success", help="Filter by success (true|false)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear context observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "commands", "modes", "sources", "strategies", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_context_history()
    payload = get_context_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
        strategy=str(strategy or ""),
        success=str(success or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "topModes": payload.get("topModes"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "strategies":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byStrategy": payload.get("byStrategy"), "topStrategies": payload.get("topStrategies"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({
                "generatedAt": payload.get("generatedAt"),
                "topCommands": payload.get("topCommands"),
                "topModes": payload.get("topModes"),
                "topSources": payload.get("topSources"),
                "topStrategies": payload.get("topStrategies"),
                "filters": payload.get("filters"),
            }, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n🧩 Context Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: context observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary_row.get('total', 0)} • success {summary_row.get('success', 0)} • failed {summary_row.get('failed', 0)} • success rate {int(round(float(summary_row.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Files included: {summary_row.get('totalFilesIncluded', 0)} • missing: {summary_row.get('totalMissing', 0)} • bytes: {summary_row.get('totalBytes', 0)}"
        )
        typer.echo(
            f"Avg files/run: {summary_row.get('avgFilesPerRun', 0)} • avg missing/run: {summary_row.get('avgMissingPerRun', 0)} • avg bytes/run: {summary_row.get('avgBytesPerRun', 0)}"
        )
        typer.echo(
            f"Avg duration: {summary_row.get('avgDurationMs', 0)}ms • Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Sources: {summary_row.get('sources', 0)} • Strategies: {summary_row.get('strategies', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg files {item.get('avgFilesIncluded', 0)}"
            )
        typer.echo("\nTop Sources")
        top_sources = payload.get("topSources") or []
        if not top_sources:
            typer.echo("- none")
        for idx, item in enumerate(top_sources, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}% • avg duration {item.get('avgDurationMs', 0)}ms"
            )
        typer.echo("\nTop Strategies")
        top_strategies = payload.get("topStrategies") or []
        if not top_strategies:
            typer.echo("- none")
        for idx, item in enumerate(top_strategies, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • avg files {item.get('avgFilesIncluded', 0)} • avg bytes {item.get('avgBytesPerRun', 0)}"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg files {item.get('avgFilesIncluded', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg bytes {item.get('avgBytesPerRun', 0)}"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg duration {item.get('avgDurationMs', 0)}ms"
            )
    if section_key in {"all", "strategies"}:
        typer.echo("\nStrategy Breakdown")
        rows = payload.get("byStrategy") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • success {item.get('success', 0)} • failed {item.get('failed', 0)} • avg files {item.get('avgFilesIncluded', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            state = "ok" if bool(event.get("success")) else "fail"
            typer.echo(
                f"{idx}. {event.get('command')}/{event.get('mode')} {event.get('source')} • {event.get('strategy')} • files {event.get('filesIncluded', 0)} • missing {event.get('missing', 0)} • {state} @ {ts}"
            )
    typer.echo("")


@app.command("redact-observability", hidden=True)
@app.command("redact-stats", hidden=True)
@app.command("redact")
def redact_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, commands, modes, sources, rules, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    redact_enabled: str = typer.Option("", "--redact-enabled", help="Filter by redaction enabled state (true|false)."),
    redact_emails: str = typer.Option("", "--redact-emails", help="Filter by redact emails state (true|false)."),
    changed: str = typer.Option("", "--changed", help="Filter by changed output state (true|false)."),
    success: str = typer.Option("", "--success", help="Filter by success (true|false)."),
    rule: str = typer.Option("", "--rule", help="Filter by redaction rule hit (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear redaction observability history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "commands", "modes", "sources", "rules", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_redact_history()
    payload = get_redact_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
        redact_enabled=str(redact_enabled or ""),
        redact_emails=str(redact_emails or ""),
        changed=str(changed or ""),
        success=str(success or ""),
        rule=str(rule or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "rules":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byRule": payload.get("byRule"), "topRules": payload.get("topRules"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topCommands": payload.get("topCommands"), "topSources": payload.get("topSources"), "topRules": payload.get("topRules"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n🧼 Redaction Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: redaction observability history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary_row.get('total', 0)} • success {summary_row.get('success', 0)} • failed {summary_row.get('failed', 0)} • success {int(round(float(summary_row.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Enabled: {summary_row.get('enabled', 0)} • disabled {summary_row.get('disabled', 0)} • enabled {int(round(float(summary_row.get('enabledRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Changed: {summary_row.get('changed', 0)} • unchanged {summary_row.get('unchanged', 0)} • changed {int(round(float(summary_row.get('changedRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Total redactions: {summary_row.get('totalRedactions', 0)} • avg/run {summary_row.get('avgRedactionsPerRun', 0)} • avg duration {summary_row.get('avgDurationMs', 0)}ms"
        )
        typer.echo(
            f"Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Sources: {summary_row.get('sources', 0)} • Rules: {summary_row.get('rules', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • changed {int(round(float(item.get('changedRate', 0)) * 100))}% • avg redactions {item.get('avgRedactions', 0)}"
            )
        typer.echo("\nTop Sources")
        top_sources = payload.get("topSources") or []
        if not top_sources:
            typer.echo("- none")
        for idx, item in enumerate(top_sources, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • changed {int(round(float(item.get('changedRate', 0)) * 100))}% • avg duration {item.get('avgDurationMs', 0)}ms"
            )
        typer.echo("\nTop Rules")
        top_rules = payload.get("topRules") or []
        if not top_rules:
            typer.echo("- none")
        for idx, item in enumerate(top_rules, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • hits {item.get('total', 0)} • runs {item.get('runs', 0)}"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • enabled {item.get('enabled', 0)} • changed {item.get('changed', 0)} • avg redactions {item.get('avgRedactions', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • enabled {item.get('enabled', 0)} • changed {item.get('changed', 0)} • avg redactions {item.get('avgRedactions', 0)}"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • enabled {item.get('enabled', 0)} • changed {item.get('changed', 0)} • avg duration {item.get('avgDurationMs', 0)}ms"
            )
    if section_key in {"all", "rules"}:
        typer.echo("\nRule Breakdown")
        rows = payload.get("byRule") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: hits {item.get('total', 0)} • runs {item.get('runs', 0)} • avg/run {item.get('avgPerRun', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('command')}/{event.get('mode')} {event.get('source')} • changed {'yes' if event.get('changed') else 'no'} • redactions {event.get('redactedCount', 0)} • {'ok' if event.get('success') else 'fail'} @ {ts}"
            )
    typer.echo("")


@app.command("batch-observability", hidden=True)
@app.command("batch-stats")
def batch_observability(
    section: str = typer.Option("all", "--section", help="Section: all, summary, commands, modes, sources, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (exact)."),
    source: str = typer.Option("", "--source", help="Filter by source (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear batch extraction history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "commands", "modes", "sources", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_batch_history()
    payload = get_batch_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        command=str(command or ""),
        mode=str(mode or ""),
        source=str(source or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "sources":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "bySource": payload.get("bySource"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topCommands": payload.get("topCommands"), "topSources": payload.get("topSources"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n📦 Batch Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: batch extraction history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary_row.get('totalRuns', 0)} • inputs: {summary_row.get('totalInputs', 0)} • blocks: {summary_row.get('totalBlocks', 0)}"
        )
        typer.echo(
            f"Avg blocks/run: {summary_row.get('avgBlocksPerRun', 0)} • avg lines/block: {summary_row.get('avgLinesPerBlock', 0)}"
        )
        typer.echo(
            f"Truncation rate: {int(round(float(summary_row.get('truncationRate', 0)) * 100))}% • fallback inputs: {summary_row.get('fallbackInputs', 0)}"
        )
        typer.echo(
            f"Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Sources: {summary_row.get('sources', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • runs {item.get('totalRuns', 0)} • blocks {item.get('totalBlocks', 0)} • avg lines/block {item.get('avgLinesPerBlock', 0)}"
            )
        typer.echo("\nTop Sources")
        top_sources = payload.get("topSources") or []
        if not top_sources:
            typer.echo("- none")
        for idx, item in enumerate(top_sources, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • runs {item.get('totalRuns', 0)} • blocks {item.get('totalBlocks', 0)} • truncation {int(round(float(item.get('truncationRate', 0)) * 100))}%"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • blocks {item.get('totalBlocks', 0)} • avg lines/block {item.get('avgLinesPerBlock', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • blocks {item.get('totalBlocks', 0)} • truncation {int(round(float(item.get('truncationRate', 0)) * 100))}%"
            )
    if section_key in {"all", "sources"}:
        typer.echo("\nSource Breakdown")
        rows = payload.get("bySource") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • blocks {item.get('totalBlocks', 0)} • truncation {int(round(float(item.get('truncationRate', 0)) * 100))}%"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('command')}/{event.get('mode')} {event.get('source')} • blocks {event.get('totalBlocks', 0)} • lines/block {float(event.get('avgLinesPerBlock', 0)):.2f} @ {ts}"
            )
    typer.echo("")


@app.command()
def summary(
    section: str = typer.Option("all", "--section", help="Section: all, summary, commands, modes, providers, models, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (analyze|fix)."),
    provider: str = typer.Option("", "--provider", help="Filter by provider (exact)."),
    model: str = typer.Option("", "--model", help="Filter by model (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear summary history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "commands", "modes", "providers", "models", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_summary_history()
    payload = get_summary_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        command=str(command or ""),
        mode=str(mode or ""),
        provider=str(provider or ""),
        model=str(model or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "providers":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byProvider": payload.get("byProvider"), "topProviders": payload.get("topProviders"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "models":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byModel": payload.get("byModel"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topCommands": payload.get("topCommands"), "topProviders": payload.get("topProviders"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary_row = payload.get("summary") or {}
    typer.echo("\n🧾 Summary Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: summary history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary_row.get('totalRuns', 0)} • items: {summary_row.get('totalItems', 0)} • avg/run {summary_row.get('avgItemsPerRun', 0)}"
        )
        typer.echo(
            f"Avg confidence: {float(summary_row.get('avgConfidenceScore', 0)):.2f} • CI runs: {summary_row.get('ciRuns', 0)} ({int(round(float(summary_row.get('ciRate', 0)) * 100))}%)"
        )
        typer.echo(
            f"Commands: {summary_row.get('commands', 0)} • Modes: {summary_row.get('modes', 0)} • Providers: {summary_row.get('providers', 0)} • Models: {summary_row.get('models', 0)}"
        )
        if summary_row.get("lastSeen"):
            typer.echo(f"Last seen: {summary_row.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • runs {item.get('totalRuns', 0)} • items {item.get('totalItems', 0)} • avg/run {item.get('avgItemsPerRun', 0)}"
            )
        typer.echo("\nTop Providers")
        top_providers = payload.get("topProviders") or []
        if not top_providers:
            typer.echo("- none")
        for idx, item in enumerate(top_providers, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • runs {item.get('totalRuns', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "commands"}:
        typer.echo("\nCommand Breakdown")
        rows = payload.get("byCommand") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • items {item.get('totalItems', 0)} • avg/run {item.get('avgItemsPerRun', 0)}"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        rows = payload.get("byMode") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • items {item.get('totalItems', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "providers"}:
        typer.echo("\nProvider Breakdown")
        rows = payload.get("byProvider") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • items {item.get('totalItems', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "models"}:
        typer.echo("\nModel Breakdown")
        rows = payload.get("byModel") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: runs {item.get('totalRuns', 0)} • items {item.get('totalItems', 0)} • avg confidence {float(item.get('avgConfidenceScore', 0)):.2f}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('command')}/{event.get('mode')} {event.get('provider')}:{event.get('model')} • total {event.get('total', 0)} • confidence {float(event.get('avgConfidenceScore', 0)):.2f} @ {ts}"
            )
    typer.echo("")


@app.command()
def telemetry(
    section: str = typer.Option("all", "--section", help="Section: all, summary, events, status, environments, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    event: str = typer.Option("", "--event", help="Filter by telemetry event name (exact)."),
    status: str = typer.Option("", "--status", help="Filter by telemetry status (exact)."),
    environment: str = typer.Option("", "--environment", help="Filter by environment (dev|prod)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear telemetry history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "events", "status", "environments", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_telemetry_history()
    payload = get_telemetry_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        event=str(event or ""),
        status=str(status or ""),
        environment=str(environment or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "events":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byEvent": payload.get("byEvent"), "topEvents": payload.get("topEvents"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "status":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byStatus": payload.get("byStatus"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "environments":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byEnvironment": payload.get("byEnvironment"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topEvents": payload.get("topEvents"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary = payload.get("summary") or {}
    typer.echo("\n📡 Telemetry Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: telemetry history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Events: {summary.get('total', 0)} • sent: {summary.get('sent', 0)} • failed: {summary.get('failed', 0)} • skipped: {summary.get('skipped', 0)} • dropped: {summary.get('dropped', 0)}"
        )
        typer.echo(
            f"Delivery: {int(round(float(summary.get('deliveryRate', 0)) * 100))}% • success: {int(round(float(summary.get('successRate', 0)) * 100))}% • avg duration: {int(round(float(summary.get('avgDurationMs', 0))))}ms"
        )
        typer.echo(
            f"Events tracked: {summary.get('events', 0)} • Statuses: {summary.get('statuses', 0)} • Environments: {summary.get('environments', 0)}"
        )
        if summary.get("lastSeen"):
            typer.echo(f"Last seen: {summary.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Events")
        top_events = payload.get("topEvents") or []
        if not top_events:
            typer.echo("- none")
        for idx, item in enumerate(top_events, start=1):
            typer.echo(
                f"{idx}. {item.get('name')} • total {item.get('total', 0)} • sent {item.get('sent', 0)} • failed {item.get('failed', 0)} • dropped {item.get('dropped', 0)}"
            )
    if section_key in {"all", "events"}:
        typer.echo("\nEvent Breakdown")
        rows = payload.get("byEvent") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • sent {item.get('sent', 0)} • failed {item.get('failed', 0)} • skipped {item.get('skipped', 0)} • dropped {item.get('dropped', 0)}"
            )
    if section_key in {"all", "status"}:
        typer.echo("\nStatus Breakdown")
        rows = payload.get("byStatus") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • sent {item.get('sent', 0)} • failed {item.get('failed', 0)} • skipped {item.get('skipped', 0)} • dropped {item.get('dropped', 0)}"
            )
    if section_key in {"all", "environments"}:
        typer.echo("\nEnvironment Breakdown")
        rows = payload.get("byEnvironment") or {}
        if not rows:
            typer.echo("- none")
        for name, item in rows.items():
            typer.echo(
                f"{name}: total {item.get('total', 0)} • sent {item.get('sent', 0)} • failed {item.get('failed', 0)} • skipped {item.get('skipped', 0)} • dropped {item.get('dropped', 0)}"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Events")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, row in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(row.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            duration = (
                f" {int(round(float(row.get('durationMs'))))}ms"
                if isinstance(row.get("durationMs"), (int, float))
                else ""
            )
            endpoint_text = f" @ {row.get('endpoint')}" if row.get("endpoint") else ""
            typer.echo(
                f"{idx}. {row.get('event')} [{row.get('status')}] {row.get('environment')}{duration}{endpoint_text} @ {ts}"
            )
    typer.echo("")


@app.command()
def confidence(
    section: str = typer.Option("all", "--section", help="Section: all, summary, providers, models, languages, commands, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent events to include."),
    provider: str = typer.Option("", "--provider", help="Filter by provider (exact)."),
    model: str = typer.Option("", "--model", help="Filter by model (exact)."),
    language: str = typer.Option("", "--language", help="Filter by language (exact)."),
    command: str = typer.Option("", "--command", help="Filter by command (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear confidence history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "providers", "models", "languages", "commands", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_confidence_history()
    payload = get_confidence_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        provider=str(provider or ""),
        model=str(model or ""),
        language=str(language or ""),
        command=str(command or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "providers":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byProvider": payload.get("byProvider"), "topProviders": payload.get("topProviders"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "models":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byModel": payload.get("byModel"), "topModels": payload.get("topModels"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "languages":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byLanguage": payload.get("byLanguage"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "commands":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byCommand": payload.get("byCommand"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "topProviders": payload.get("topProviders"), "topModels": payload.get("topModels"), "topCommands": payload.get("topCommands"), "filters": payload.get("filters")}, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary = payload.get("summary") or {}
    typer.echo("\n🎯 Confidence Calibration")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: confidence history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary.get('total', 0)} • success: {int(round(float(summary.get('successRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Providers: {summary.get('providers', 0)} • Models: {summary.get('models', 0)} • Languages: {summary.get('languages', 0)} • Commands: {summary.get('commands', 0)}"
        )
    if section_key in {"all", "top"}:
        typer.echo("\nTop Providers")
        top_providers = payload.get("topProviders") or []
        if not top_providers:
            typer.echo("- none")
        for idx, item in enumerate(top_providers, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%")
        typer.echo("\nTop Models")
        top_models = payload.get("topModels") or []
        if not top_models:
            typer.echo("- none")
        for idx, item in enumerate(top_models, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%")
        typer.echo("\nTop Commands")
        top_commands = payload.get("topCommands") or []
        if not top_commands:
            typer.echo("- none")
        for idx, item in enumerate(top_commands, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • success {int(round(float(item.get('successRate', 0)) * 100))}%")
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            score = event.get("score")
            score_text = f" score={float(score):.2f}" if isinstance(score, (int, float)) else ""
            level = str(event.get("level") or "").strip()
            level_text = f" {level}" if level else ""
            typer.echo(
                f"{idx}. [{'ok' if event.get('success') else 'fail'}] {event.get('command')}/{event.get('language')} {event.get('provider')}:{event.get('model')}{level_text}{score_text} @ {ts}"
            )
    typer.echo("")


@app.command()
def triage(
    section: str = typer.Option("all", "--section", help="Section: all, summary, providers, modes, profiles, recent, top."),
    top: int = typer.Option(5, "--top", help="Top rows for list sections."),
    recent: int = typer.Option(20, "--recent", help="Recent triage runs to include."),
    mode: str = typer.Option("", "--mode", help="Filter by mode (analyze|fix)."),
    environment: str = typer.Option("", "--environment", help="Filter by environment (dev|prod)."),
    profile: str = typer.Option("", "--profile", help="Filter by profile (lean|standard|deep)."),
    provider: str = typer.Option("", "--provider", help="Filter by provider (exact)."),
    model: str = typer.Option("", "--model", help="Filter by model (exact)."),
    json_out: bool = typer.Option(False, "--json", help="Output structured JSON."),
    clear: bool = typer.Option(False, "--clear", help="Clear triage history before snapshot."),
):
    section_key = str(section or "all").strip().lower()
    if section_key not in {"all", "summary", "providers", "modes", "profiles", "recent", "top"}:
        section_key = "all"
    if clear:
        clear_triage_history()
    payload = get_triage_observability(
        top=max(1, int(top or 5)),
        recent=max(1, int(recent or 20)),
        mode=str(mode or ""),
        environment=str(environment or ""),
        profile=str(profile or ""),
        provider=str(provider or ""),
        model=str(model or ""),
    )
    if json_out:
        if section_key == "summary":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "summary": payload.get("summary"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "providers":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byProvider": payload.get("byProvider"), "topProviders": payload.get("topProviders"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "modes":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byMode": payload.get("byMode"), "topModes": payload.get("topModes"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "profiles":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "byProfile": payload.get("byProfile"), "topProfiles": payload.get("topProfiles"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "recent":
            typer.echo(json.dumps({"generatedAt": payload.get("generatedAt"), "recent": payload.get("recent"), "filters": payload.get("filters")}, indent=2))
        elif section_key == "top":
            typer.echo(json.dumps({
                "generatedAt": payload.get("generatedAt"),
                "topProviders": payload.get("topProviders"),
                "topModes": payload.get("topModes"),
                "topProfiles": payload.get("topProfiles"),
                "filters": payload.get("filters"),
            }, indent=2))
        else:
            typer.echo(json.dumps(payload, indent=2))
        return

    summary = payload.get("summary") or {}
    typer.echo("\n🧭 Triage Observability")
    typer.echo(f"Generated: {payload.get('generatedAt') or 'n/a'}")
    if clear:
        typer.echo("State: triage history cleared before snapshot")
    if section_key in {"all", "summary"}:
        typer.echo(
            f"Runs: {summary.get('total', 0)} • failed lanes: {summary.get('failedLanes', 0)}/{summary.get('laneCount', 0)} • lane failure: {int(round(float(summary.get('laneFailureRate', 0)) * 100))}%"
        )
        typer.echo(
            f"Modes: {summary.get('modes', 0)} • Profiles: {summary.get('profiles', 0)} • Environments: {summary.get('environments', 0)} • Providers: {summary.get('providers', 0)}"
        )
        if summary.get("lastSeen"):
            typer.echo(f"Last seen: {summary.get('lastSeen')}")
    if section_key in {"all", "top"}:
        typer.echo("\nTop Providers")
        top_providers = payload.get("topProviders") or []
        if not top_providers:
            typer.echo("- none")
        for idx, item in enumerate(top_providers, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%")
        typer.echo("\nTop Modes")
        top_modes = payload.get("topModes") or []
        if not top_modes:
            typer.echo("- none")
        for idx, item in enumerate(top_modes, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%")
        typer.echo("\nTop Profiles")
        top_profiles = payload.get("topProfiles") or []
        if not top_profiles:
            typer.echo("- none")
        for idx, item in enumerate(top_profiles, start=1):
            typer.echo(f"{idx}. {item.get('name')} • runs {item.get('total', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%")
    if section_key in {"all", "providers"}:
        typer.echo("\nProvider Breakdown")
        provider_rows = payload.get("byProvider") or {}
        if not provider_rows:
            typer.echo("- none")
        for name, item in provider_rows.items():
            typer.echo(
                f"{name}: runs {item.get('total', 0)} • failed lanes {item.get('failedLanes', 0)}/{item.get('laneCount', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%"
            )
    if section_key in {"all", "modes"}:
        typer.echo("\nMode Breakdown")
        mode_rows = payload.get("byMode") or {}
        if not mode_rows:
            typer.echo("- none")
        for name, item in mode_rows.items():
            typer.echo(
                f"{name}: runs {item.get('total', 0)} • failed lanes {item.get('failedLanes', 0)}/{item.get('laneCount', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%"
            )
    if section_key in {"all", "profiles"}:
        typer.echo("\nProfile Breakdown")
        profile_rows = payload.get("byProfile") or {}
        if not profile_rows:
            typer.echo("- none")
        for name, item in profile_rows.items():
            typer.echo(
                f"{name}: runs {item.get('total', 0)} • failed lanes {item.get('failedLanes', 0)}/{item.get('laneCount', 0)} • lane failure {int(round(float(item.get('laneFailureRate', 0)) * 100))}%"
            )
    if section_key in {"all", "recent"}:
        typer.echo("\nRecent Runs")
        recent_rows = payload.get("recent") or []
        if not recent_rows:
            typer.echo("- none")
        for idx, event in enumerate(recent_rows[: max(1, int(recent or 20))], start=1):
            ts = str(event.get("ts") or "").replace("T", " ").replace("Z", " UTC")
            typer.echo(
                f"{idx}. {event.get('mode')}/{event.get('environment')}/{event.get('profile')} {event.get('provider')}:{event.get('model')} • lanes {event.get('failedLanes', 0)}/{event.get('laneCount', 0)} failed @ {ts}"
            )
    typer.echo("")


@app.callback(
    invoke_without_command=True,
    context_settings={"allow_extra_args": True},
)
def main(
    ctx: typer.Context,
    version: bool = typer.Option(
        False,
        "--version",
        "-v",
        is_eager=True,
        help="output the version number",
    ),
    quickstart_flag: bool = typer.Option(False, "--quickstart"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    provider_fallbacks: Optional[str] = typer.Option(None, "--provider-fallbacks"),
    provider_auto_fallback: Optional[bool] = typer.Option(None, "--provider-auto-fallback/--no-provider-auto-fallback"),
    context: Optional[list[str]] = typer.Option(None, "--context"),
    context_lines: int = typer.Option(80, "--context-lines"),
    context_max_files: int = typer.Option(4, "--context-max-files"),
    context_max_bytes: int = typer.Option(200000, "--context-max-bytes"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    compact: bool = typer.Option(False, "--compact"),
    dry_run: bool = typer.Option(False, "--dry-run"),
    cache: bool = typer.Option(True, "--cache/--no-cache"),
    cache_ttl: float = typer.Option(48, "--cache-ttl"),
    timeout: Optional[float] = typer.Option(None, "--timeout"),
    retries: Optional[int] = typer.Option(None, "--retries"),
    retry_backoff: Optional[float] = typer.Option(None, "--retry-backoff"),
    rag: bool = typer.Option(False, "--rag/--no-rag"),
    rag_top_k: int = typer.Option(4, "--rag-top-k"),
    rag_max_chars: int = typer.Option(3500, "--rag-max-chars"),
    rag_env: str = typer.Option("auto", "--rag-env"),
    mcp: bool = typer.Option(False, "--mcp/--no-mcp"),
    mcp_timeout_ms: int = typer.Option(3500, "--mcp-timeout-ms"),
    mcp_max_context_chars: int = typer.Option(5000, "--mcp-max-context-chars"),
    mcp_max_calls: int = typer.Option(3, "--mcp-max-calls"),
    mcp_env: str = typer.Option("auto", "--mcp-env"),
    mcp_custom_paths: Optional[list[str]] = typer.Option(None, "--mcp-custom-paths"),
    multi_agent: bool = typer.Option(False, "--multi-agent"),
    triage_env: str = typer.Option("auto", "--triage-env"),
    triage_profile: str = typer.Option("auto", "--triage-profile"),
    telemetry: Optional[bool] = typer.Option(None, "--telemetry/--no-telemetry"),
    telemetry_endpoint: Optional[str] = typer.Option(None, "--telemetry-endpoint"),
    telemetry_env: str = typer.Option("auto", "--telemetry-env"),
    telemetry_timeout_ms: int = typer.Option(2000, "--telemetry-timeout-ms"),
    telemetry_sample_rate: float = typer.Option(1.0, "--telemetry-sample-rate"),
    telemetry_max_payload_bytes: int = typer.Option(24000, "--telemetry-max-payload-bytes"),
    no_calibrate_confidence: bool = typer.Option(False, "--no-calibrate-confidence"),
    memory: bool = typer.Option(True, "--memory/--no-memory"),
    memory_top_k: int = typer.Option(5, "--memory-top-k"),
    memory_max_chars: int = typer.Option(2400, "--memory-max-chars"),
    memory_env: str = typer.Option("auto", "--memory-env"),
    skills: bool = typer.Option(True, "--skills/--no-skills"),
    skills_env: str = typer.Option("auto", "--skills-env"),
    prompt: Optional[str] = typer.Option(None, "--prompt"),
    prompt_top_k: int = typer.Option(4, "--prompt-top-k"),
    prompt_max_chars: int = typer.Option(2800, "--prompt-max-chars"),
    prompt_env: str = typer.Option("auto", "--prompt-env"),
    prompt_custom_paths: Optional[list[str]] = typer.Option(None, "--prompt-custom-paths"),
    redact: bool = typer.Option(True, "--redact/--no-redact"),
    redact_emails: bool = typer.Option(False, "--redact-emails"),
    no_color: bool = typer.Option(False, "--no-color"),
    no_highlight: bool = typer.Option(False, "--no-highlight"),
    debug: bool = typer.Option(False, "--debug"),
    security: bool = typer.Option(False, "--security"),
    ci: bool = typer.Option(False, "--ci"),
    ci_provider: str = typer.Option("auto", "--ci-provider"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    if version:
        typer.echo(__version__)
        raise typer.Exit()
    try:
        list_prompt_template_meta()
    except Exception:
        pass
    if quickstart_flag:
        quickstart()
        return
    if ctx.invoked_subcommand is None:
        args = ctx.args
        input_text = " ".join(args) if args else read_stdin()
        if input_text.strip():
            analyze(
                input_text,
                provider=provider,
                model=model,
                api_key=api_key,
                base_url=base_url,
                provider_fallbacks=provider_fallbacks,
                provider_auto_fallback=provider_auto_fallback,
                context=context,
                context_lines=context_lines,
                context_max_files=context_max_files,
                context_max_bytes=context_max_bytes,
                json_out=json_out,
                raw=raw,
                compact=compact,
                dry_run=dry_run,
                cache=cache,
                cache_ttl=cache_ttl,
                timeout=timeout,
                retries=retries,
                retry_backoff=retry_backoff,
                rag=rag,
                rag_top_k=rag_top_k,
                rag_max_chars=rag_max_chars,
                rag_env=rag_env,
                mcp=mcp,
                mcp_timeout_ms=mcp_timeout_ms,
                mcp_max_context_chars=mcp_max_context_chars,
                mcp_max_calls=mcp_max_calls,
                mcp_env=mcp_env,
                mcp_custom_paths=mcp_custom_paths,
                multi_agent=multi_agent,
                triage_env=triage_env,
                triage_profile=triage_profile,
                telemetry=telemetry,
                telemetry_endpoint=telemetry_endpoint,
                telemetry_env=telemetry_env,
                telemetry_timeout_ms=telemetry_timeout_ms,
                telemetry_sample_rate=telemetry_sample_rate,
                telemetry_max_payload_bytes=telemetry_max_payload_bytes,
                no_calibrate_confidence=no_calibrate_confidence,
                memory=memory,
                memory_top_k=memory_top_k,
                memory_max_chars=memory_max_chars,
                memory_env=memory_env,
                skills=skills,
                skills_env=skills_env,
                prompt=prompt,
                prompt_top_k=prompt_top_k,
                prompt_max_chars=prompt_max_chars,
                prompt_env=prompt_env,
                prompt_custom_paths=prompt_custom_paths,
                redact=redact,
                redact_emails=redact_emails,
                no_color=no_color,
                no_highlight=no_highlight,
                debug=debug,
                security=security,
                ci=ci,
                ci_provider=ci_provider,
                theme=theme,
            )
        else:
            render_default_intro()


def _first_positional(args: list[str]) -> Optional[str]:
    """Return the first non-option token, honoring options that take values."""
    try:
        root = typer.main.get_command(app)
        commands = set(getattr(root, "commands", {}).keys())
        value_opts: set[str] = set()
        candidates = [root]
        analyze_cmd = getattr(root, "commands", {}).get("analyze")
        if analyze_cmd is not None:
            candidates.append(analyze_cmd)
        for command in candidates:
            for param in getattr(command, "params", []):
                if getattr(param, "is_flag", False):
                    continue
                for opt in getattr(param, "opts", []):
                    value_opts.add(opt)
                for opt in getattr(param, "secondary_opts", []):
                    value_opts.add(opt)
    except Exception:
        commands = set()
        value_opts = set()

    index = 0
    while index < len(args):
        token = args[index]
        if token == "--":
            return args[index + 1] if index + 1 < len(args) else None
        if token.startswith("--") and "=" in token:
            index += 1
            continue
        if token in value_opts:
            index += 2
            continue
        if token.startswith("-"):
            index += 1
            continue
        return token if token in commands else token
    return None


def _dispatch_fix_subcommand(args: list[str]) -> bool:
    """Dispatch `fix project|pwd|heal` directly.

    Typer/Click nested groups stop parsing options after the subcommand name,
    so `fix project --provider ...` would otherwise fail as an unknown command.
    """
    if len(args) < 2 or args[0] != "fix" or args[1] not in {"project", "pwd", "heal"}:
        return False
    root = typer.main.get_command(app)
    fix_group = getattr(root, "commands", {}).get("fix")
    subcommand = getattr(fix_group, "commands", {}).get(args[1]) if fix_group else None
    if subcommand is None:
        return False
    subcommand(args=args[2:], prog_name=f"errpilot fix {args[1]}")
    return True


def _reorder_fix_args(args: list[str]) -> list[str]:
    """Allow the documented `fix error.log --apply` form.

    Click groups stop option parsing at the first positional argument. Move the
    log path after the options for the base fix command, while leaving
    `fix project` / `fix pwd` subcommands untouched.
    """
    if len(args) < 2 or args[0] != "fix":
        return args
    first = args[1]
    if first in {"project", "pwd"}:
        return args
    if first.startswith("-") and first != "-":
        return args
    return ["fix", *args[2:], first]


def cli_main(argv: Optional[list[str]] = None) -> None:
    """Console entrypoint.

    Typer groups reject a bare error string as an unknown command. ErrPilot's
    documented primary UX is `python app.py 2>&1 | errpilot` and
    `errpilot "TypeError: ..."`, so route the first non-command positional to
    the `analyze` subcommand before handing control to Typer.
    """
    args = list(sys.argv[1:] if argv is None else argv)
    if any(flag in args for flag in ("-h", "--help")):
        path, target_app, callback = resolve_help_target(args)
        if path:
            render_command_help(path, target_app, callback)
        else:
            render_root_help()
        return
    if len(args) == 1 and args[0] in {"-v", "--version"}:
        typer.echo(__version__)
        return

    first = _first_positional(args)
    try:
        if first is not None:
            commands = set(getattr(typer.main.get_command(app), "commands", {}).keys())
            if first not in commands:
                args = ["analyze", *args]
        if _dispatch_fix_subcommand(args):
            return
        args = _reorder_fix_args(args)
        app(args=args)
    except KeyboardInterrupt:
        typer.echo("Interrupted.", err=True)
        raise SystemExit(130)


if __name__ == "__main__":
    cli_main()
