# `errpilot pilot`

Runtime pilot mode ingests production-like failures from logs/stdin and groups recurring patterns.

## Usage

```bash
errpilot pilot <subcommand> [options]
```

## Subcommands

### `start [sources...]`

Start runtime ingestion from one or more log files or stdin.

```bash
errpilot pilot start app.log worker.log
errpilot pilot start app.log --follow --poll-interval 1000
errpilot pilot start app.log --daemon
```

Key options:
- `--daemon`: run detached watcher in background.
- `--follow`: foreground tail loop.
- `--from-start`: read full file before tailing.
- `--workspace <path>`: workspace scope for runtime state.
- `--max-blocks <n>`: max error blocks per ingest chunk.

### `watch [sources...]`

Internal watcher used by daemon mode.

### `stop`

Stop pilot for the current workspace.

```bash
errpilot pilot stop
```

### `status`

Show pilot process status and top grouped runtime clusters.

```bash
errpilot pilot status
errpilot pilot status --json
```
