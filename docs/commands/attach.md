# `errpilot attach` — Auto-Attach Runtime Intelligence

## Usage

```bash
errpilot attach [options]
```

## Description

Attach to a running process scoped to the current workspace, stream its runtime logs, detect errors, ingest incidents, and emit live root-cause/fix guidance.

Supported backends:
- Linux: `journalctl` PID stream
- macOS: `log stream --process <pid>`

## Options

- `--workspace <path>`: Workspace root for process discovery and pilot state.
- `--list`: List attachable workspace processes and exit.
- `--pid <n>`: Target process id (defaults to best workspace match).
- `--tail-lines <n>`: Initial PID log line window when backend supports it.
- `--max-blocks <n>`: Max extracted error blocks per chunk.
- `--ai`: Enable semantic grouping/enrichment.
- `--auto-analyze` / `--no-auto-analyze`: Toggle per-incident AI explanation extraction.
- `--group <mode>`: `root-cause` or `none` output mode.
- `--json`: Structured output mode.

## Examples

```bash
# Discover candidates
errpilot attach --list

# Attach automatically to top workspace process
errpilot attach --ai --group root-cause

# Attach to explicit pid
errpilot attach --pid 12345 --ai --auto-analyze
```
