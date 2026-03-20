# `errpilot pilot` — Runtime Pilot Mode

**Runtime error ingestion, semantic clustering, and production-like failure triage.**

---

## Synopsis

```bash
errpilot pilot start <sources...> [options]
errpilot pilot watch <sources...> [options]
errpilot pilot stop
errpilot pilot status
errpilot pilot import <adapter> [target]
errpilot pilot stream <adapter> [target]
```

---

## Description

The `pilot` command provides runtime error monitoring and triage:

- **Runtime ingestion** — Parse logs/stdin for error patterns
- **Semantic clustering** — Group similar errors using AI embeddings
- **Fingerprint tracking** — Track recurring failures by signature
- **Adapter support** — Connect to Docker, Kubernetes, systemd journal
- **Daemon mode** — Run as background watcher
- **Live streaming** — Follow logs with real-time clustering

Use `pilot` to:
- Monitor production-like failures during development
- Track recurring error patterns across services
- Cluster semantically similar errors automatically
- Integrate with container and system log sources

---

## Subcommands

### `errpilot pilot start`

Start runtime error ingestion from logs or stdin.

```bash
# Start from log files
errpilot pilot start app.log worker.log

# Start with follow mode (foreground)
errpilot pilot start app.log --follow --poll-interval 1000

# Start as daemon (background)
errpilot pilot start app.log --daemon

# Start with AI-powered semantic grouping
errpilot pilot start app.log --ai-group

# Start from stdin
cat app.log | errpilot pilot start

# Start with adapter sources (one-time import)
errpilot pilot start --source docker:my-container --tail-lines 500
```

---

### `errpilot pilot watch`

Internal watcher command used by daemon mode.

**Note:** This is primarily for internal use. Use `pilot start --daemon` instead.

```bash
# Internal watcher (called by daemon)
errpilot pilot watch app.log --workspace /path/to/project
```

---

### `errpilot pilot stop`

Stop the pilot daemon for the current workspace.

```bash
errpilot pilot stop
errpilot pilot stop --workspace /path/to/project
errpilot pilot stop --json
```

---

### `errpilot pilot status`

Show pilot process status and top grouped runtime clusters.

```bash
errpilot pilot status
errpilot pilot status --limit 10
errpilot pilot status --json
errpilot pilot status --workspace /path/to/project
```

**Example Output:**
```
  🚦 Pilot Status
  ──────────────────────
  Workspace: /path/to/project
  Running: yes
  PID: 12345
  Started: 2025-03-19T10:30:00.000Z
  Sources: app.log, worker.log
  Last Event: [error] TypeError: Cannot read property 'x' of undefined
  
  Top Runtime Clusters
  ❌ [error] TypeError: Cannot read property 'x' of undefined (23)
  ❌ [critical] panic: runtime error: invalid memory address (12)
  ⚠️  [warning] Connection refused to downstream service (8)
```

---

### `errpilot pilot import`

Ingest runtime logs from production adapters.

```bash
# Docker container logs
errpilot pilot import docker my-container --tail-lines 800

# systemd journal
errpilot pilot import journal nginx.service

# Kubernetes pod
errpilot pilot import k8s my-namespace/my-pod

# With AI grouping
errpilot pilot import docker my-app --ai-group --tail-lines 500
```

---

### `errpilot pilot stream`

Live-stream adapter logs into the pilot store.

```bash
# Stream Docker logs
errpilot pilot stream docker my-container

# Stream journal logs
errpilot pilot stream journal nginx.service

# Stream Kubernetes logs
errpilot pilot stream k8s my-namespace/my-pod

# With AI grouping
errpilot pilot stream docker my-app --ai-group
```

---

## Options

### Start Options

| Option | Description | Default |
|--------|-------------|---------|
| `--source <uri>` | Source descriptor (repeatable) | — |
| `--workspace <path>` | Workspace root for runtime state | Current dir |
| `--daemon` | Run as detached background watcher | Disabled |
| `--follow` | Keep following logs in foreground | Disabled |
| `--tail-lines <n>` | Log lines to pull for adapters | `500` |
| `--from-start` | Read full files before tailing | Disabled |
| `--poll-interval <ms>` | Polling interval for files | `1500` |
| `--max-blocks <n>` | Max error blocks per chunk | `25` |
| `--ai-group` | Use AI semantic grouping | Disabled |
| `--ai-group-max-events <n>` | Max events to enrich via AI | `6` |
| `--semantic-merge-threshold <n>` | Semantic merge threshold (0-1) | `0.74` |
| `--semantic-lexical-threshold <n>` | Lexical fallback threshold (0-1) | `0.62` |
| `--semantic-embedding-threshold <n>` | Embedding similarity floor (0-1) | `0.84` |
| `--provider-embeddings` | Use provider embeddings | Enabled |
| `--embedding-model <id>` | Embedding model override | Active model |
| `--embedding-cache-ttl-hours <n>` | Embedding cache TTL | `24` |
| `--embedding-cache-max <n>` | Embedding cache max entries | `400` |
| `--json` | Output structured JSON | Disabled |

### Watch Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--poll-interval <ms>` | Polling interval | `1500` |
| `--max-blocks <n>` | Max error blocks per chunk | `25` |
| `--from-start` | Read full files first | Disabled |
| `--ai-group` | Use AI semantic grouping | Disabled |
| `--ai-group-max-events <n>` | Max events to enrich | `3` |
| `--quiet` | Suppress console output | Disabled |

### Import/Stream Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--tail-lines <n>` | Log lines to ingest/stream | `500` (import), `200` (stream) |
| `--max-blocks <n>` | Max error blocks per chunk | `50` (import), `25` (stream) |
| `--ai-group` | Use AI semantic grouping | Disabled |
| `--ai-group-max-events <n>` | Max events to enrich | `6` (import), `4` (stream) |

### Status Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--limit <n>` | Top cluster count | `5` |
| `--json` | Output structured JSON | Disabled |

### Stop Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--json` | Output structured JSON | Disabled |

---

## How Pilot Works

### Runtime Ingestion Flow

```
┌─────────────────────────────────────────────────────────┐
│  Log Source (file, stdin, adapter)                      │
│  - Docker container logs                                │
│  - Kubernetes pod logs                                  │
│  - systemd journal                                      │
│  - Application log files                                │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Error Block Extraction                                 │
│  1. Scan for error patterns                             │
│  2. Extract multi-line error blocks                     │
│  3. Classify severity (critical/error/warning)          │
│  4. Build fingerprint for deduplication                 │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Semantic Clustering (AI-enabled)                       │
│  1. Generate embeddings for error text                  │
│  2. Compare with existing clusters                      │
│  3. Merge if similarity > threshold                     │
│  4. Create new cluster if no match                      │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Runtime Store (.errpilot/runtime-store.json)           │
│  - Events list (last N events)                          │
│  - Clusters with counts and timestamps                  │
│  - Embedding cache for performance                      │
│  - Pilot state (running, sources, PID)                  │
└─────────────────────────────────────────────────────────┘
```

---

### Semantic Clustering Algorithm

**1. Text Normalization:**
```
normalized = lowercase(text)
  .replace(numbers, '#')
  .replace(hex_strings, '#')
  .normalize_whitespace()
```

**2. Similarity Scoring:**
```
lexical_score = jaccard(tokens(a), tokens(b)) * 0.65
              + jaccard(trigrams(a), trigrams(b)) * 0.35

embedding_score = cosine_similarity(embedding(a), embedding(b))

combined_score = embedding_score * 0.7 + lexical_score * 0.3
```

**3. Merge Decision:**
```
if combined_score >= merge_threshold
   AND (embedding_score >= embedding_threshold
        OR lexical_score >= lexical_threshold):
  merge_into_cluster(event, best_cluster)
else:
  create_new_cluster(event)
```

---

### Fingerprinting

Each error gets a stable fingerprint for deduplication:

```
fingerprint = stable_hash(
  normalize_fingerprint(error_block)
)
```

**Normalization:**
- Lowercase
- Replace numbers with `#`
- Replace hex strings with `#`
- Normalize whitespace

---

## Adapter Support

### Docker

```bash
# One-time import
errpilot pilot import docker my-container --tail-lines 500

# Live stream
errpilot pilot stream docker my-container
```

**Command:** `docker logs [--tail N] [-f] <container>`

---

### Kubernetes

```bash
# One-time import
errpilot pilot import k8s my-namespace/my-pod --tail-lines 500

# Live stream
errpilot pilot stream k8s my-namespace/my-pod
```

**Command:** `kubectl logs [-n namespace] [-f] <pod>`

---

### systemd Journal

```bash
# One-time import
errpilot pilot import journal nginx.service

# Live stream
errpilot pilot stream journal nginx.service
```

**Command:** `journalctl -u <unit> [-f]`

---

## Examples

### Monitor Application Logs

```bash
# Start monitoring with follow mode
errpilot pilot start app.log worker.log --follow

# Check status
errpilot pilot status

# Stop monitoring
errpilot pilot stop
```

---

### Daemon Mode for Continuous Monitoring

```bash
# Start daemon
errpilot pilot start app.log --daemon

# Check status
errpilot pilot status

# View top clusters
errpilot pilot status --limit 10

# Stop daemon
errpilot pilot stop
```

---

### AI-Powered Semantic Grouping

```bash
# Start with semantic clustering
errpilot pilot start app.log --ai-group

# Adjust merge thresholds
errpilot pilot start app.log --ai-group \
  --semantic-merge-threshold 0.8 \
  --semantic-embedding-threshold 0.9

# Limit AI enrichment workload
errpilot pilot start app.log --ai-group --ai-group-max-events 10
```

---

### Docker Integration

```bash
# Import container logs
errpilot pilot import docker my-app --tail-lines 800

# Stream container logs live
errpilot pilot stream docker my-app --ai-group

# Multiple containers
errpilot pilot start \
  --source docker:api-service \
  --source docker:worker-service \
  --ai-group
```

---

### Kubernetes Integration

```bash
# Import pod logs
errpilot pilot import k8s production/api-pod-abc123 --tail-lines 500

# Stream pod logs
errpilot pilot stream k8s production/api-pod-abc123

# With namespace
errpilot pilot stream k8s my-namespace/my-pod --ai-group
```

---

### systemd Journal Integration

```bash
# Import service logs
errpilot pilot import journal nginx.service --tail-lines 500

# Stream service logs
errpilot pilot stream journal nginx.service --ai-group
```

---

## Example Output

### Start Output

```
  ✓ Pilot ingested 15 runtime event(s).
  
  Runtime clusters updated:
  - TypeError: Cannot read property 'x' of undefined (8 occurrences)
  - Connection refused to downstream service (4 occurrences)
  - panic: runtime error: invalid memory address (3 occurrences)
```

---

### Status Output

```
  🚦 Pilot Status
  ─────────────────────────────────────
  Workspace: /path/to/project
  Running: yes
  PID: 12345
  Started: 2025-03-19T10:30:00.000Z
  Sources: app.log, worker.log
  Last Event: [error] TypeError: Cannot read property 'x' of undefined
  
  Top Runtime Clusters
  ─────────────────────────────────────
  ❌ [error] TypeError: Cannot read property 'x' of undefined (23)
     First seen: 2025-03-19T10:30:00.000Z
     Last seen: 2025-03-19T14:45:00.000Z
     Sources: app.log (15), worker.log (8)
  
  ❌ [critical] panic: runtime error: invalid memory address (12)
     First seen: 2025-03-19T11:00:00.000Z
     Last seen: 2025-03-19T13:30:00.000Z
     Sources: worker.log
  
  ⚠️  [warning] Connection refused to downstream service (8)
     First seen: 2025-03-19T10:45:00.000Z
     Last seen: 2025-03-19T14:00:00.000Z
     Sources: app.log
```

---

### JSON Output

```json
{
  "workspaceRoot": "/path/to/project",
  "pilot": {
    "running": true,
    "pid": 12345,
    "startedAt": "2025-03-19T10:30:00.000Z",
    "sources": ["app.log", "worker.log"],
    "mode": "daemon"
  },
  "lastEvent": {
    "id": "1710849780-a1b2c3",
    "ts": "2025-03-19T14:45:00.000Z",
    "severity": "error",
    "message": "TypeError: Cannot read property 'x' of undefined",
    "fingerprint": "fp_1a2b3c4d",
    "location": {
      "file": "app.js",
      "line": 42
    }
  },
  "topClusters": [
    {
      "clusterId": "fp_1a2b3c4d",
      "fingerprint": "fp_1a2b3c4d",
      "count": 23,
      "severity": "error",
      "message": "TypeError: Cannot read property 'x' of undefined",
      "firstSeen": "2025-03-19T10:30:00.000Z",
      "lastSeen": "2025-03-19T14:45:00.000Z"
    }
  ]
}
```

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `pilotWorkspace` | Default workspace for pilot | Current dir |
| `pilotDefaultMaxBlocks` | Default max error blocks | `25` |
| `pilotPollInterval` | Default poll interval (ms) | `1500` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_PILOT_WORKSPACE` | Default workspace path |
| `ERRPILOT_PILOT_MAX_BLOCKS` | Default max blocks |

---

## Runtime Store

### File Location

Pilot stores state in `.errpilot/runtime-store.json`:

```json
{
  "pilot": {
    "running": true,
    "pid": 12345,
    "startedAt": "2025-03-19T10:30:00.000Z",
    "updatedAt": "2025-03-19T14:45:00.000Z",
    "sources": ["app.log", "worker.log"],
    "mode": "daemon"
  },
  "events": [
    {
      "id": "1710849780-a1b2c3",
      "ts": "2025-03-19T14:45:00.000Z",
      "source": "app.log",
      "severity": "error",
      "message": "TypeError: Cannot read property 'x' of undefined",
      "block": "TypeError: Cannot read property 'x' of undefined\n    at foo (app.js:42:3)",
      "fingerprint": "fp_1a2b3c4d",
      "location": {
        "file": "app.js",
        "line": 42
      },
      "rootCause": "A nullable object is used without a guard.",
      "suggestion": "Add a null/type guard before the call path."
    }
  ],
  "clusters": {
    "fp_1a2b3c4d": {
      "fingerprint": "fp_1a2b3c4d",
      "clusterId": "fp_1a2b3c4d",
      "groupingMode": "signature",
      "count": 23,
      "firstSeen": "2025-03-19T10:30:00.000Z",
      "lastSeen": "2025-03-19T14:45:00.000Z",
      "severity": "error",
      "message": "TypeError: Cannot read property 'x' of undefined",
      "location": {
        "file": "app.js",
        "line": 42
      },
      "rootCause": "A nullable object is used without a guard.",
      "suggestion": "Add a null/type guard before the call path.",
      "sources": {
        "app.log": 15,
        "worker.log": 8
      }
    }
  },
  "embeddingCache": {
    "ollama:qwen3.5:4b:abc123": {
      "provider": "ollama",
      "model": "qwen3.5:4b",
      "embedding": [0.1, 0.2, 0.3, ...],
      "updatedAt": "2025-03-19T14:00:00.000Z",
      "updatedAtTs": 1710856800000
    }
  }
}
```

---

## Best Practices

### Monitoring Strategy

**For development:**
- Use `--follow` mode for active debugging
- Enable `--ai-group` for smarter clustering
- Monitor 1-2 key log files

**For CI/CD:**
- Use one-time `import` for build logs
- Check status with `--json` for parsing
- Clear state between runs

**For production-like testing:**
- Use daemon mode for continuous monitoring
- Stream from containers/pods
- Set appropriate thresholds

---

### Threshold Tuning

**Semantic merge threshold:**
- `0.8-0.9` — Strict, more clusters
- `0.7-0.8` — Balanced (default)
- `0.5-0.7` — Lenient, fewer clusters

**Embedding threshold:**
- `0.9+` — Only very similar errors merge
- `0.8-0.9` — Good balance (default)
- `0.7-0.8` — More aggressive merging

---

### Resource Management

**Embedding cache:**
```bash
# Limit cache size
errpilot pilot start app.log \
  --embedding-cache-max 200 \
  --embedding-cache-ttl-hours 12

# Disable embeddings for speed
errpilot pilot start app.log --no-provider-embeddings
```

---

## Integration Patterns

### CI Pipeline

```yaml
# .github/workflows/runtime-monitor.yml
jobs:
  monitor:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Run Tests
        run: npm test 2>&1 | tee test.log
      
      - name: Import Test Errors
        run: |
          errpilot pilot import docker test-runner --tail-lines 1000
          errpilot pilot status --json > runtime-status.json
      
      - name: Upload Status
        uses: actions/upload-artifact@v4
        with:
          name: runtime-status
          path: runtime-status.json
```

---

### Development Workflow

```bash
#!/bin/bash
# scripts/dev-monitor.sh

# Start pilot daemon
errpilot pilot start logs/app.log logs/worker.log --daemon

# Tail status
watch -n 5 'errpilot pilot status --limit 5'

# Stop on exit
trap "errpilot pilot stop" EXIT
```

---

### Docker Compose Integration

```yaml
# docker-compose.yml
version: '3.8'
services:
  app:
    build: .
    logging:
      driver: local
      options:
        max-size: "10m"
        max-file: "3"
  
  pilot:
    image: node:18
    volumes:
      - .:/app
      - /var/run/docker.sock:/var/run/docker.sock
    working_dir: /app
    command: >
      sh -c "
        npm install -g errpilot &&
        errpilot pilot stream docker app --ai-group
      "
    depends_on:
      - app
```

---

## Troubleshooting

### No Events Detected

**Problem:** Pilot starts but no events ingested.

**Solutions:**
1. Check log files have error content
2. Verify file paths are correct
3. Increase `--max-blocks` if logs are large
4. Check error patterns match expected formats

---

### Daemon Not Starting

**Problem:** `--daemon` mode fails.

**Solutions:**
1. Check no existing daemon: `errpilot pilot status`
2. Stop existing: `errpilot pilot stop`
3. Check workspace is writable
4. Verify log files are accessible

---

### AI Grouping Slow

**Problem:** Semantic grouping is slow.

**Solutions:**
1. Reduce `--ai-group-max-events`
2. Use `--no-provider-embeddings` for lexical-only
3. Increase `--embedding-cache-max`
4. Use faster embedding model

---

### Adapter Connection Failed

**Problem:** Docker/K8s/journal adapter fails.

**Solutions:**
1. Verify adapter target exists
2. Check permissions (Docker socket, kubectl config)
3. Test adapter command manually
4. Check network connectivity for K8s

---

## VS Code Extension

### Commands

- **ErrPilot: Pilot Start** — Start runtime monitoring
- **ErrPilot: Pilot Tail** — View recent events
- **ErrPilot: Pilot Explain** — Explain last error
- **ErrPilot: Pilot CI Check** — Runtime-aware CI guard

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Pilot Start**
3. **Select log sources**
4. **View runtime clusters in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot tail`](tail.md) | Show recent runtime failures |
| [`errpilot explain`](explain.md) | Explain latest failure |
| [`errpilot ci-check`](ci-check.md) | Runtime-aware CI guardrail |
| [`errpilot timeline`](timeline.md) — Build incident timeline |

---

<div align="center">

**Ready for runtime monitoring?** [Start your first pilot session](#examples) 🚀

</div>
