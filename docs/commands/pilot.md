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
errpilot pilot start app.log --ai-group
```

Key options:
- `--daemon`: run detached watcher in background.
- `--follow`: foreground tail loop.
- `--from-start`: read full file before tailing.
- `--workspace <path>`: workspace scope for runtime state.
- `--max-blocks <n>`: max error blocks per ingest chunk.
- `--ai-group`: use provider-assisted semantic root-cause grouping.
- `--ai-group-max-events <n>`: cap provider enrichment workload.
- `--semantic-merge-threshold <n>`: merge threshold (0-1) for semantic clusters.
- `--semantic-lexical-threshold <n>`: lexical fallback threshold when embeddings are weak/unavailable.
- `--semantic-embedding-threshold <n>`: minimum embedding similarity for confident merge.
- `--provider-embeddings` / `--no-provider-embeddings`: toggle provider embedding calls.
- `--embedding-model <id>`: optional dedicated embedding model.
- `--embedding-cache-ttl-hours <n>` and `--embedding-cache-max <n>`: tune on-disk embedding cache.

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

### `import <adapter> [target]`

Ingest runtime logs directly from production adapters.

```bash
errpilot pilot import docker my-container --tail-lines 800
errpilot pilot import journal nginx.service
errpilot pilot import k8s my-namespace/my-pod
```

### `stream <adapter> [target]`

Live-stream adapter logs into the pilot store (`docker logs -f`, `journalctl -f`, `kubectl logs -f`).

```bash
errpilot pilot stream docker my-container
errpilot pilot stream journal nginx.service
errpilot pilot stream k8s my-namespace/my-pod --ai-group
```
