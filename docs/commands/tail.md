# `errpilot tail` — Runtime Event Viewer

**Show recent runtime failures from the pilot event store.**

---

## Synopsis

```bash
errpilot tail [source] [options]
```

---

## Description

The `tail` command displays recent runtime errors from the pilot store:

- **Recent events** — View last N runtime failures
- **Severity filtering** — Filter by critical/error/warning
- **Source tracking** — See which service/file produced the error
- **Auto-ingest** — Optionally ingest a log file before showing
- **SLO burn signal** — Show workspace incident burn-rate status
- **Live grouped feed** — Stream root-cause groups with confidence + one-line fixes

Use `tail` to:
- Quick-view recent runtime errors
- Monitor error patterns during development
- Filter errors by severity level
- Ingest and view logs in one command

---

## Usage

### View Recent Events

```bash
# Show recent events from pilot store
errpilot tail

# Show more events
errpilot tail --limit 50

# Filter by severity
errpilot tail --severity critical
errpilot tail --severity error
errpilot tail --severity warning
```

---

### Ingest and View

```bash
# Ingest log file then show events
errpilot tail app.log

# Ingest with custom limit
errpilot tail app.log --limit 30

# Ingest multiple files
errpilot tail app.log worker.log --limit 50
```

---

### JSON Output

```bash
# Structured JSON for CI/automation
errpilot tail --json

# With severity filter
errpilot tail --severity error --json
```

---

### Live Grouped Feed

```bash
# Stream grouped incidents with AI enrichment + SLO signal
errpilot tail app.log --live --ai --group root-cause --slo-target 99.9 --slo-window-hours 24
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--live` | Follow a source file continuously | Disabled |
| `--from-start` | In live mode, start from beginning of file | Disabled |
| `--poll-interval <ms>` | Live polling interval | `1200` |
| `--max-blocks <n>` | Max error blocks to ingest from source | `25` |
| `--ai` | Enrich runtime events with AI root-cause grouping | Disabled |
| `--group <mode>` | Live grouping mode (`none`, `root-cause`) | `none` |
| `--slo-target <pct>` | SLO target used for burn-rate signal | `99.9` |
| `--slo-window-hours <n>` | SLO lookback window in hours | `24` |
| `--limit <n>` | Number of events to show | `20` |
| `--severity <level>` | Filter by severity | All |
| `--workspace <path>` | Workspace root | Current dir |
| `--json` | Output structured JSON | Disabled |

---

## Severity Levels

| Level | Description | Examples |
|-------|-------------|----------|
| `critical` | System-critical failures | Segfault, OOM, panic, fatal |
| `error` | Standard errors | TypeError, Exception, failed |
| `warning` | Warnings and recoverable | Warning, deprecated, timeout |

---

## How Tail Works

```
┌─────────────────────────────────────────────────────────┐
│  Input                                                  │
│  - No source: Read from pilot store                     │
│  - With source: Ingest file first, then read            │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Filter & Sort                                          │
│  1. Filter by severity (if specified)                   │
│  2. Sort by timestamp (newest first)                    │
│  3. Limit to N events                                   │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Output                                                 │
│  - Formatted list with severity icons                   │
│  - Source, timestamp, message                           │
│  - Optional JSON for automation                         │
└─────────────────────────────────────────────────────────┘
```

---

## Examples

### Quick View

```bash
# Show last 20 events
errpilot tail

# Output:
# ❌ [critical] panic: runtime error: invalid memory address
#    Source: worker.log · 2025-03-19T14:45:00.000Z
# 
# ❌ [error] TypeError: Cannot read property 'x' of undefined
#    Source: app.log · 2025-03-19T14:44:00.000Z
# 
# ⚠️  [warning] Connection timeout to downstream service
#    Source: app.log · 2025-03-19T14:43:00.000Z
```

---

### Filter by Severity

```bash
# Show only critical errors
errpilot tail --severity critical

# Show only standard errors
errpilot tail --severity error

# Show warnings
errpilot tail --severity warning
```

---

### Ingest Application Logs

```bash
# Ingest and view
errpilot tail app.log

# Ingest with larger limit
errpilot tail app.log --limit 100

# Ingest multiple files
errpilot tail app.log worker.log
```

---

### CI/CD Integration

```bash
# JSON output for parsing
errpilot tail --json > runtime-errors.json

# Check for critical errors
errpilot tail --severity critical --json | jq 'length > 0' && exit 1

# Count errors by severity
errpilot tail --json | jq 'group_by(.severity) | map({severity: .[0].severity, count: length})'
```

---

## Example Output

### Standard Output

```
  📋 Recent Runtime Events
  ─────────────────────────────────────
  
  ❌ [critical] panic: runtime error: invalid memory address or nil pointer dereference
     Source: worker.log
     Time: 2025-03-19T14:45:00.000Z
     Location: main.go:88
  
  ❌ [error] TypeError: Cannot read property 'x' of undefined
     Source: app.log
     Time: 2025-03-19T14:44:00.000Z
     Location: app.js:42
  
  ❌ [error] Connection refused to downstream service
     Source: app.log
     Time: 2025-03-19T14:43:00.000Z
  
  ⚠️  [warning] High memory usage detected (85%)
     Source: worker.log
     Time: 2025-03-19T14:42:00.000Z
  
  ⚠️  [warning] Deprecated API endpoint called: /api/v1/users
     Source: app.log
     Time: 2025-03-19T14:41:00.000Z
  
  Showing 5 of 47 events in pilot store
```

---

### JSON Output

```json
[
  {
    "id": "1710849780-a1b2c3",
    "ts": "2025-03-19T14:45:00.000Z",
    "source": "worker.log",
    "severity": "critical",
    "message": "panic: runtime error: invalid memory address or nil pointer dereference",
    "block": "panic: runtime error: invalid memory address or nil pointer dereference\ngoroutine 1 [running]:...",
    "fingerprint": "fp_abc123",
    "location": {
      "file": "main.go",
      "line": 88
    }
  },
  {
    "id": "1710849779-d4e5f6",
    "ts": "2025-03-19T14:44:00.000Z",
    "source": "app.log",
    "severity": "error",
    "message": "TypeError: Cannot read property 'x' of undefined",
    "block": "TypeError: Cannot read property 'x' of undefined\n    at foo (app.js:42:3)",
    "fingerprint": "fp_def456",
    "location": {
      "file": "app.js",
      "line": 42
    }
  }
]
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Success (events shown or store empty) |
| `1` | Error (file not found, invalid options) |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `pilotDefaultTailLimit` | Default limit for tail | `20` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_TAIL_LIMIT` | Default event limit |

---

## Best Practices

### Development Monitoring

```bash
# Watch for new errors
watch -n 5 'errpilot tail --limit 5'

# Filter to critical only during debugging
errpilot tail --severity critical --limit 10
```

---

### CI/CD Checks

```bash
# Fail CI if critical errors exist
errpilot tail --severity critical --json | jq 'length > 0' && exit 1

# Export all errors for reporting
errpilot tail --json > $GITHUB_STEP_SUMMARY
```

---

### Log Analysis

```bash
# Ingest build logs and view
npm run build 2>&1 | tee build.log
errpilot tail build.log --limit 50

# Check for specific patterns
errpilot tail build.log --json | jq '.[] | select(.message | contains("TypeError"))'
```

---

## Integration Patterns

### Pre-commit Hook

```bash
#!/bin/bash
# .git/hooks/pre-commit

# Check for recent critical errors
CRITICAL=$(errpilot tail --severity critical --json | jq 'length')

if [ "$CRITICAL" -gt 0 ]; then
  echo "⚠️  $CRITICAL critical errors in runtime store"
  errpilot tail --severity critical --limit 5
  echo "Consider fixing before commit"
fi
```

---

### Deployment Verification

```bash
#!/bin/bash
# scripts/verify-deployment.sh

# Wait for logs to populate
sleep 10

# Check for critical errors post-deploy
errpilot tail --severity critical --limit 10

# Exit with error if critical issues found
errpilot tail --severity critical --json | jq -e 'length == 0' || exit 1
```

---

### Dashboard Integration

```bash
#!/bin/bash
# scripts/runtime-dashboard.sh

# Generate simple HTML dashboard
cat > dashboard.html << 'EOF'
<html>
<head><title>Runtime Dashboard</title>
<meta http-equiv="refresh" content="30">
</head>
<body>
<h1>Recent Runtime Errors</h1>
<pre>
EOF

errpilot tail --limit 20 --json | jq -r '.[] | "[\(.severity)] \(.message)\n  Source: \(.source)\n  Time: \(.ts)\n"' >> dashboard.html

cat >> dashboard.html << 'EOF'
</pre>
</body>
</html>
EOF

echo "Dashboard generated: dashboard.html"
```

---

## Troubleshooting

### No Events Shown

**Problem:** `tail` shows no events.

**Solutions:**
1. Check pilot store exists: `ls -la .errpilot/runtime-store.json`
2. Ingest logs first: `errpilot tail app.log`
3. Start pilot: `errpilot pilot start app.log`

---

### File Not Found

**Problem:** "No such file or directory"

**Solutions:**
1. Verify file path is correct
2. Use absolute path if needed
3. Check file permissions

---

### JSON Parse Error

**Problem:** Invalid JSON output.

**Solutions:**
1. Ensure no other output mixed in
2. Use `--json` flag consistently
3. Check for error messages before JSON

---

## VS Code Extension

### Commands

- **ErrPilot: Pilot Tail** — View recent runtime events

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Pilot Tail**
3. **View events in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot pilot`](pilot.md) | Runtime monitoring |
| [`errpilot explain`](explain.md) | Explain latest error |
| [`errpilot ci-check`](ci-check.md) | CI guardrail |
| [`errpilot timeline`](timeline.md) | Incident timeline |

---

<div align="center">

**Ready to monitor runtime?** [View your first events](#usage) 🚀

</div>
