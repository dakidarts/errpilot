from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Optional

import typer
from rich.progress import Progress, SpinnerColumn, TextColumn, TimeElapsedColumn
from rich.table import Table
from rich.console import Console

from .cache import clear_cache
from .config import get_config, set_config, get_all_config
from .context import build_context
from .engine import analyze_error_detailed, analyze_fix_detailed, resolve_provider_config
from .fix import build_fix_context
from .formatter import render_output, render_error, format_response, parse_structured_response, get_theme, render_banner
from .ci import extract_location, build_annotation
from . import __version__
from .providers import (
    list_providers,
    list_models_openai_compat,
    list_models_ollama,
    list_models_lmstudio,
    probe_openai_compat,
    probe_anthropic,
    probe_google,
    probe_ollama,
    probe_lmstudio,
)

app = typer.Typer(add_completion=False, help="AI-powered CLI to explain errors and suggest fixes.")
providers_app = typer.Typer(add_completion=False)
cache_app = typer.Typer(add_completion=False)
themes_app = typer.Typer(add_completion=False)
plugins_app = typer.Typer(add_completion=False)
fix_app = typer.Typer(add_completion=False, invoke_without_command=True)

app.add_typer(providers_app, name="providers")
app.add_typer(cache_app, name="cache")
app.add_typer(themes_app, name="themes")
app.add_typer(plugins_app, name="plugins")
app.add_typer(fix_app, name="fix")


def read_stdin() -> str:
    if sys.stdin.isatty():
        return ""
    return sys.stdin.read()


def should_render_banner(json_out: bool, raw: bool) -> bool:
    if json_out or raw:
        return False
    if "--help" in sys.argv or "-h" in sys.argv:
        return False
    if os.getenv("GITHUB_ACTIONS") == "true":
        return False
    return True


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
    return extract_section(raw, "🧾 Diff:", ["🧪 Tests:", "⚠️ Notes:"])


@app.command()
def analyze(
    error: Optional[str] = typer.Argument(None, help="Error message to analyze"),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    context: Optional[list[str]] = typer.Option(None, "--context"),
    context_lines: int = typer.Option(80, "--context-lines"),
    context_max_files: int = typer.Option(4, "--context-max-files"),
    context_max_bytes: int = typer.Option(200000, "--context-max-bytes"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    ci: bool = typer.Option(False, "--ci"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    text = error or read_stdin()
    if not text:
        render_error("No error provided. Pass an error message or pipe input.", theme or get_config("theme"))
        raise typer.Exit(1)
    if should_render_banner(json_out, raw):
        render_banner(theme or get_config("theme"), __version__)

    extra_context = None
    if context:
        extra_context = build_context(context, Path.cwd(), context_max_files, context_lines, context_max_bytes)["context_text"]

    result = analyze_error_detailed(text, {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
        "extra_context": extra_context,
    })

    if raw:
        typer.echo(result["raw"])
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": result["raw"]}, indent=2))
    else:
        formatted = format_response(result["raw"], result["meta"], theme or get_config("theme"))
        if ci:
            sections = parse_structured_response(result["raw"])
            loc = extract_location(text)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, **loc))
            raise typer.Exit(1)
        render_output(formatted, theme or get_config("theme"))


@fix_app.callback()
def fix(
    ctx: typer.Context,
    log_file: Optional[Path] = typer.Argument(None, exists=False),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    max_files: int = typer.Option(4, "--max-files"),
    context_lines: int = typer.Option(80, "--context-lines"),
    max_file_bytes: int = typer.Option(200000, "--max-file-bytes"),
    apply: bool = typer.Option(False, "--apply"),
    apply_check: bool = typer.Option(False, "--apply-check"),
    apply_stage: bool = typer.Option(False, "--apply-stage"),
    apply_backup: Optional[Path] = typer.Option(None, "--apply-backup"),
    apply_rollback: bool = typer.Option(False, "--apply-rollback"),
    test: Optional[str] = typer.Option(None, "--test"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    if ctx.invoked_subcommand is not None:
        return
    progress = None
    if not raw and not json_out:
        progress = Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True)
        progress.start()
        task = progress.add_task("Reading error log...", total=None)
    log_text = read_stdin() if log_file is None else log_file.read_text()
    if progress:
        progress.update(task, description="Collecting context...")
    if not log_text.strip():
        render_error("No error log provided.", theme or get_config("theme"))
        raise typer.Exit(1)
    if should_render_banner(json_out, raw):
        render_banner(theme or get_config("theme"), __version__)

    context_text = build_fix_context(log_text, Path.cwd(), max_files, context_lines, max_file_bytes)
    if progress:
        progress.update(task, description="Analyzing with provider...")
    result = analyze_fix_detailed(log_text, {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
        "extra_context": context_text,
    })
    if progress:
        progress.stop()

    output = result["raw"]
    if raw:
        typer.echo(output)
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": output}, indent=2))
    else:
        if not apply:
            diff_section = extract_diff(output)
            render_output(diff_section or output, theme or get_config("theme"))
        else:
            render_output(output, theme or get_config("theme"))

    if apply or apply_check:
        diff_section = extract_diff(output)
        if not diff_section:
            render_error("No diff section found in fix response.", theme or get_config("theme"))
            raise typer.Exit(1)
        diff_body = "\n".join(diff_section.splitlines()[1:]).strip()
        if not diff_body:
            render_error("Diff section is empty.", theme or get_config("theme"))
            raise typer.Exit(1)
        patch_path = Path(os.getenv("TMPDIR", "/tmp")) / f"errpilot-fix-{os.getpid()}.patch"
        patch_path.write_text(diff_body)
        if apply_backup:
            apply_backup.write_text(diff_body)
        args = ["git", "apply", "--check", str(patch_path)] if apply_check else ["git", "apply", str(patch_path)]
        res = subprocess.run(args, capture_output=True, text=True)
        if res.returncode != 0:
            render_error(res.stderr or res.stdout, theme or get_config("theme"))
            raise typer.Exit(1)
        if apply_check:
            typer.echo("Diff applies cleanly (check only).")
        else:
            typer.echo("Diff applied to working tree.")
            if apply_stage:
                subprocess.run(["git", "add", "-A"], check=False)

        if test:
            if not apply:
                typer.echo("Skipping tests: --test requires --apply.")
            else:
                res = subprocess.run(test, shell=True)
                if res.returncode != 0 and apply_rollback:
                    subprocess.run(["git", "checkout", "--", "."], check=False)
                    typer.echo("Tests failed; changes rolled back.")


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
    max_files: int = typer.Option(6, "--max-files"),
    context_lines: int = typer.Option(80, "--context-lines"),
    max_file_bytes: int = typer.Option(200000, "--max-file-bytes"),
    apply: bool = typer.Option(False, "--apply"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    progress = None
    if not raw and not json_out:
        progress = Progress(SpinnerColumn(), TextColumn("{task.description}"), TimeElapsedColumn(), transient=True)
        progress.start()
        task = progress.add_task("Collecting context...", total=None)
    if should_render_banner(json_out, raw):
        render_banner(theme or get_config("theme"), __version__)
    files = [str(p) for p in file] if file else []
    dirs = [str(p) for p in dir] if dir else []
    if discover:
        dirs.append(str(Path.cwd()))
    if not files and not dirs:
        render_error("No files provided. Use --file, --dir, or --discover.", theme or get_config("theme"))
        raise typer.Exit(1)
    ctx = build_context(files + dirs, Path.cwd(), max_files, context_lines, max_file_bytes)
    context_text = ctx["context_text"]
    if progress:
        progress.update(task, description="Analyzing project...")
    prompt_goal = goal or "Review the provided project context, identify likely issues, and propose safe fixes."
    result = analyze_fix_detailed(prompt_goal, {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
        "extra_context": context_text,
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
            console = Console()
            for entry in ctx["files"]:
                if entry.get("missing"):
                    table.add_row(str(entry["file"]), "missing")
                else:
                    table.add_row(str(entry["file"]), "ok")
            console.print(table)
        render_output(result["raw"], theme or get_config("theme"))


@app.command()
def run(
    command: list[str] = typer.Argument(...),
    provider: Optional[str] = typer.Option(None, "--provider", "-p"),
    model: Optional[str] = typer.Option(None, "--model", "-m"),
    api_key: Optional[str] = typer.Option(None, "--api-key"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
    context: Optional[list[str]] = typer.Option(None, "--context"),
    context_lines: int = typer.Option(80, "--context-lines"),
    context_max_files: int = typer.Option(4, "--context-max-files"),
    context_max_bytes: int = typer.Option(200000, "--context-max-bytes"),
    json_out: bool = typer.Option(False, "--json"),
    raw: bool = typer.Option(False, "--raw"),
    ci: bool = typer.Option(False, "--ci"),
    theme: Optional[str] = typer.Option(None, "--theme"),
):
    cmd = " ".join(command)
    res = subprocess.run(cmd, shell=True, capture_output=True, text=True)
    if res.returncode == 0:
        typer.echo("Command completed successfully — no errors detected!")
        return
    error_output = res.stderr or res.stdout or f"Process exited with code {res.returncode}"
    extra_context = f"Command: {cmd}\nExit code: {res.returncode}"
    if should_render_banner(json_out, raw):
        render_banner(theme or get_config("theme"), __version__)
    if context:
        extra_context += "\n\n" + build_context(context, Path.cwd(), context_max_files, context_lines, context_max_bytes)["context_text"]

    result = analyze_error_detailed(error_output, {
        "provider": provider,
        "model": model,
        "api_key": api_key,
        "base_url": base_url,
        "extra_context": extra_context,
    })
    if raw:
        typer.echo(result["raw"])
    elif json_out:
        typer.echo(json.dumps({"meta": result["meta"], "raw": result["raw"]}, indent=2))
    else:
        formatted = format_response(result["raw"], result["meta"], theme or get_config("theme"))
        if ci:
            sections = parse_structured_response(result["raw"])
            loc = extract_location(error_output)
            title = sections.get("error_detected") or "Error detected"
            detail = (sections.get("what_happened") or "").split("\n")[0].strip()
            message = f"{title} — {detail}" if detail else title
            typer.echo(build_annotation("error", message, **loc))
            raise typer.Exit(1)
        render_output(formatted, theme or get_config("theme"))


@app.command()
def diagnose():
    cfg = get_all_config()
    resolved = resolve_provider_config(None, None, None, None)
    typer.echo("\n🩺 ErrPilot Diagnostics")
    typer.echo(f"Node: python {sys.version.split()[0]}")
    typer.echo(f"Provider: {resolved['provider']}")
    typer.echo(f"Model: {resolved['model']}")
    typer.echo(f"Cache: {'enabled' if cfg.get('cache') else 'disabled'}")
    typer.echo("")


@app.command()
def quickstart():
    render_banner(get_config("theme"), __version__)
    typer.echo("🔍 Checking environment...")
    cfg = resolve_provider_config(None, None, None, None)
    if cfg["type"] == "ollama":
        ok = probe_ollama(cfg["host"], cfg["model"])
        typer.echo(f"  {'✔' if ok else '✖'} Ollama detected")
    if cfg["type"] == "lmstudio":
        ok = probe_lmstudio(cfg["host"], cfg["model"])
        typer.echo(f"  {'✔' if ok else '✖'} LM Studio detected")
    if cfg["type"] not in ("ollama", "lmstudio"):
        typer.echo(f"  {'✔' if cfg['api_key'] else '✖'} Provider configured: {cfg['provider']}")
    else:
        typer.echo(f"  ✔ Provider configured: {cfg['provider']}")
    typer.echo("\n🧪 Running sample error...")
    sample = "\n".join([
        "Traceback (most recent call last):",
        "  File \"app.py\", line 4, in <module>",
        "    result = \"Age: \" + 42",
        "TypeError: can only concatenate str (not \"int\") to str",
    ])
    result = analyze_error_detailed(sample, {})
    formatted = format_response(result["raw"], result["meta"], get_config("theme"))
    render_output(formatted, get_config("theme"))


@providers_app.command("list")
def providers_list(details: bool = typer.Option(False, "--details")):
    items = list_providers()
    for p in items:
        if details:
            typer.echo(f"{p.id}\t{p.label}\t{p.type}\t{p.base_url}")
        else:
            typer.echo(p.id)


@providers_app.command("doctor")
def providers_doctor(
    probe: bool = typer.Option(False, "--probe"),
    all_models: Optional[int] = typer.Option(None, "--all-models"),
    base_url: Optional[str] = typer.Option(None, "--base-url"),
):
    cfg = resolve_provider_config(None, None, base_url, None)
    typer.echo("\n🔎 Provider Doctor")
    typer.echo(f"Provider: {cfg['provider']}")
    typer.echo(f"Model: {cfg['model']}")
    if cfg["type"] in ("ollama", "lmstudio"):
        typer.echo("Local provider configured.")
    else:
        typer.echo(f"API key set: {'yes' if cfg['api_key'] else 'no'}")

    if probe:
        ok = False
        if cfg["type"] == "ollama":
            ok = probe_ollama(cfg["host"], cfg["model"])
        elif cfg["type"] == "lmstudio":
            ok = probe_lmstudio(cfg["host"], cfg["model"])
        elif cfg["type"] == "anthropic":
            ok = probe_anthropic(cfg["base_url"], cfg["api_key"], cfg["model"])
        elif cfg["type"] == "google":
            ok = probe_google(cfg["base_url"], cfg["api_key"], cfg["model"])
        else:
            ok = probe_openai_compat(cfg["base_url"], cfg["api_key"], cfg["model"])
        typer.echo(f"Probe: {'ok' if ok else 'failed'}")

    if all_models:
        models = []
        try:
            if cfg["type"] == "ollama":
                models = list_models_ollama(cfg["host"])
            elif cfg["type"] == "lmstudio":
                models = list_models_lmstudio(cfg["host"])
            else:
                models = list_models_openai_compat(cfg["base_url"], cfg["api_key"])
        except Exception:
            models = []
        if models:
            typer.echo("\nModels:")
            for name in models[:all_models]:
                typer.echo(f"  {name}")
            if len(models) > all_models:
                typer.echo(f"  … and {len(models) - all_models} more")
            if cfg["model"] and cfg["model"] not in models:
                typer.echo(f"\n⚠️  Configured model not found: {cfg['model']}")
        else:
            typer.echo("\nModels: unavailable")
    typer.echo("")


@cache_app.command("clear")
def cache_clear():
    clear_cache()
    typer.echo("Cache cleared.")


@themes_app.command("list")
def themes_list():
    for name in ["neon", "mono", "ocean"]:
        typer.echo(name)


@plugins_app.command("list")
def plugins_list():
    typer.echo("python\njavascript\nrust\ngo\njava\ncpp\nc\ncsharp\nruby\nphp\ndart\nkotlin\nswift")


@app.command()
def config_get(key: str):
    value = get_config(key)
    if value is None:
        render_error(f"Config key '{key}' is not set.", get_config("theme"))
        raise typer.Exit(1)
    typer.echo(f"{key} = {value}")


@app.command()
def config_set(key: str, value: str):
    set_config(key, value)
    typer.echo(f"Set {key} = {value if 'key' not in key.lower() else '****'}")


@app.command()
def batch(
    inputs: list[Path],
    max_errors: int = typer.Option(20, "--max-errors"),
    json_out: bool = typer.Option(False, "--json"),
):
    blocks = []
    for inp in inputs:
        text = inp.read_text()
        for block in text.split("\n\n"):
            if "Error" in block or "Exception" in block:
                blocks.append(block)
                if len(blocks) >= max_errors:
                    break
        if len(blocks) >= max_errors:
            break
    results = []
    for block in blocks:
        results.append(analyze_error_detailed(block, {}))
    if json_out:
        typer.echo(json.dumps({"results": results}, indent=2))
    else:
        theme = get_config("theme")
        if should_render_banner(False, False):
            render_banner(theme, __version__)
        typer.echo(f"\n🧾 Batch Summary ({len(results)} errors)")
        error_counts = {}
        lang_counts = {}
        for r in results:
            sections = parse_structured_response(r["raw"])
            err = sections.get("error_detected") or "Unknown"
            error_counts[err] = error_counts.get(err, 0) + 1
            lang = r["meta"].get("language") or "unknown"
            lang_counts[lang] = lang_counts.get(lang, 0) + 1
        if error_counts:
            top = ", ".join([f"{k} ({v})" for k, v in sorted(error_counts.items(), key=lambda x: x[1], reverse=True)[:3]])
            typer.echo(f"Top errors: {top}")
        if lang_counts:
            top = ", ".join([f"{k} ({v})" for k, v in sorted(lang_counts.items(), key=lambda x: x[1], reverse=True)[:3]])
            typer.echo(f"Top languages: {top}")
        typer.echo("")
        for r in results:
            render_output(format_response(r["raw"], r["meta"], theme), theme)


@app.callback(invoke_without_command=True)
def main(ctx: typer.Context):
    if ctx.invoked_subcommand is None:
        args = ctx.args
        if args:
            analyze(" ".join(args))
        else:
            typer.echo("Use: errpilot analyze <error> or errpilot --help")


if __name__ == "__main__":
    app()
