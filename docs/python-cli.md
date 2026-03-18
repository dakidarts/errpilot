# Python CLI

ErrPilot ships a full‑featured Python CLI with the same command set as Node.

## Install

```bash
pip install errpilot
```

## Usage

```bash
# Analyze an error
errpilot "TypeError: x is not a function"

# Pipe a log
python app.py 2>&1 | errpilot

# Run a command and analyze failures
errpilot run pytest

# Fix from a log
errpilot fix error.log

# Project fix (scan key files)
errpilot fix project
```

## Provider Reliability Flags

```bash
errpilot --timeout 45 --retries 2 --retry-backoff 0.5 "error"
```

- `--timeout` seconds per provider request
- `--retries` number of retries on failure
- `--retry-backoff` base backoff (seconds) for exponential retry

## Debug Output

```bash
errpilot --debug "error"
```

Prints safe request metadata (provider/model/base URL, attempts, timeout, duration).

## Plugin System

Python loads plugins dynamically from `./plugins/*.json` or `ERRPILOT_PLUGINS_DIR`.
See [Plugins](guides/plugins.md).
