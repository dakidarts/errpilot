# `errpilot attach` — Auto-Attach Runtime Intelligence

**Attach to running processes, stream runtime logs, detect errors, and emit live root-cause/fix guidance with optional guarded auto-patch.**

---

## Synopsis

```bash
errpilot attach [options]
```

---

## Description

The `attach` command provides live runtime intelligence:

- **Process attachment** — Connect to running workspace processes
- **Log streaming** — Real-time log capture from system backends
- **Error detection** — Automatic error pattern extraction
- **AI enrichment** — Provider-backed root-cause analysis
- **Auto-patch** — Guarded self-heal loop for fresh incidents
- **Live feed** — Continuous root-cause/fix output

**Supported Backends:**
- **Linux** — `journalctl` PID stream
- **macOS** — `log stream --process <pid>`
- **Windows** — PowerShell event stream (`Get-WinEvent` by `ProcessId`)

Use `attach` to:
- Monitor production-like failures in real-time
- Get live fix suggestions for runtime errors
- Enable guarded auto-patch for safe self-healing
- Debug running services without restart

---

## Usage

### List Attachable Processes

```bash
# Discover candidate processes
errpilot attach --list

# JSON output for automation
errpilot attach --list --json
```

---

### Attach to Process

```bash
# Attach to top workspace process (auto-select)
errpilot attach --ai --group root-cause

# Attach to specific PID
errpilot attach --pid 12345 --ai --auto-analyze

# With AI enrichment
errpilot attach --pid 12345 --ai
```

---

### Guarded Auto-Patch

```bash
# Enable guarded auto-apply self-heal
errpilot attach --autopatch --validate "npm test"

# Use strict policy profile
errpilot attach --autopatch \
  --validate "npm test" \
  --autopatch-policy strict

# Override max lines guardrail
errpilot attach --autopatch \
  --validate "npm test" \
  --autopatch-max-lines 8

# Override max attempts limit
errpilot attach --autopatch \
  --validate "npm test" \
  --autopatch-max-attempts 2

# Override minimum confidence gate
errpilot attach --autopatch \
  --validate "npm test" \
  --autopatch-min-confidence 0.75
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root for process discovery and pilot state | Current dir |
| `--pid <n>` | Target process ID | Best workspace match |
| `--list` | List attachable workspace processes and exit | Disabled |
| `--tail-lines <n>` | Initial PID log line window | `200` |
| `--max-blocks <n>` | Max error blocks per chunk | `25` |
| `--ai` | Enable provider-backed enrichment + root-cause grouping | Disabled |
| `--auto-analyze` | Ask provider for per-incident root-cause/fix extraction | Enabled |
| `--no-auto-analyze` | Disable per-incident provider analysis | — |
| `--autopatch` | Guarded auto-apply patch loop for fresh incidents | Disabled |
| `--validate <command>` | Validation command for `--autopatch` (required with autopatch) | — |
| `--autopatch-policy <mode>` | Autopatch policy profile: `strict`, `balanced`, `aggressive` | `balanced` |
| `--autopatch-max-lines <n>` | Override max changed lines for guarded autopatch | Profile default |
| `--autopatch-max-attempts <n>` | Override max autopatch attempts per fingerprint | Profile default |
| `--autopatch-min-confidence <n>` | Override min confidence gate (0-1) for autopatch | Profile default |
| `--group <mode>` | Output mode: `none` or `root-cause` | `root-cause` |
| `--json` | Structured JSON output | Disabled |

---

## How Attach Works

### Process Attachment Flow

```
┌─────────────────────────────────────────────────────────┐
│  Process Discovery                                      │
│  1. Scan workspace for running processes                │
│  2. Match by workspace path, command patterns           │
│  3. Present candidates for selection                    │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Backend Selection                                      │
│  Linux: journalctl PID stream                           │
│  macOS: log stream --process <pid>                      │
│  Windows: PowerShell Get-WinEvent PID stream            │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Log Streaming                                          │
│  1. Spawn backend command                               │
│  2. Stream stdout/stderr in real-time                   │
│  3. Buffer and chunk for processing                     │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Error Detection + Ingestion                            │
│  1. Extract error blocks from log chunks                │
│  2. Classify severity (critical/error/warning)          │
│  3. Build fingerprints for deduplication                │
│  4. Ingest into pilot store                             │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  AI Enrichment (optional)                               │
│  1. Send error blocks to LLM provider                   │
│  2. Extract root-cause analysis                         │
│  3. Generate fix suggestions                            │
│  4. Semantic grouping of similar errors                 │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Auto-Patch Loop (optional)                             │
│  1. Generate fix patch for incident                     │
│  2. Validate patch size (max lines)                     │
│  3. Apply patch to workspace                            │
│  4. Run validation command                              │
│  5. Rollback on failure, retry on success               │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Live Output                                            │
│  - Root-cause feed with confidence scores               │
│  - Fix suggestions per incident                         │
│  - Cluster summaries (group mode)                       │
│  - JSON output for automation                           │
└─────────────────────────────────────────────────────────┘
```

---

## Process Discovery

### How Processes Are Matched

ErrPilot scans for workspace processes using:

1. **Working directory** — Process cwd matches workspace
2. **Command path** — Executable within workspace
3. **Open files** — Files within workspace directory

### Candidate Scoring

Processes are scored by relevance:
- **High** — Direct workspace execution
- **Medium** — Workspace files open
- **Low** — Indirect workspace association

---

## System Backends

### Linux (journalctl)

**Command:**
```bash
journalctl -t <pid> --no-pager -n <tail-lines> -f
```

**Requirements:**
- systemd with journal
- User has journal access
- Process logs to systemd journal

**Permissions:**
```bash
# Add user to systemd-journal group
sudo usermod -a -G systemd-journal $USER
```

---

### macOS (log stream)

**Command:**
```bash
log stream --process <pid> --predicate 'eventMessage contains "error"'
```

**Requirements:**
- macOS 10.12+
- Process logging enabled
- User has log access

**Permissions:**
```bash
# Grant Full Disk Access in System Preferences
# Security & Privacy → Privacy → Full Disk Access → Terminal/VS Code
```

---

### Windows (PowerShell Event Log)

**Command backend:**
```powershell
powershell -NoProfile -Command "Get-WinEvent ... (ProcessId filter)"
```

**Requirements:**
- Windows PowerShell (or PowerShell 7)
- Access to Application event log
- Process emits events or messages correlated by PID

**Notes:**
- Attach uses Application log polling with incremental `RecordId` tracking.
- If your app logs only to stdout/file, pair with `pilot import` or explicit file tail workflows.

---

## Examples

### Basic Attachment

```bash
# List available processes
errpilot attach --list

# Output:
#   🔗 Attachable Processes
#   ──────────────────────────
#   - pid=12345 node /app/server.js
#   - pid=12346 npm run worker
#   - pid=12347 python /app/tasks.py

# Attach to top process
errpilot attach --ai

# Output:
#   ✓ Attached to pid 12345 via journalctl. Listening for runtime incidents...
#   
#   🔴 Live Root-Cause Feed
#   ──────────────────────────
#   ❌ [error] TypeError: Cannot read property 'x' of undefined (3) [conf 0.92]
#      fix: Add null guard before property access at app.js:42
```

---

### AI-Enriched Analysis

```bash
# Attach with AI root-cause extraction
errpilot attach --pid 12345 --ai --auto-analyze

# Output includes provider-backed analysis:
#   ❌ [error] Connection refused to database (5) [conf 0.88]
#      fix: Add retry with bounded backoff, verify DB host/port
```

---

### Guarded Auto-Patch

```bash
# Enable auto-patch with validation
errpilot attach --pid 12345 \
  --autopatch \
  --validate "npm test" \
  --autopatch-max-lines 8 \
  --autopatch-max-attempts 2

# Output:
#   ✓ Attached to pid 12345 via journalctl...
#   ✓ Autopatch applied for fp_abc123: Patch applied and validated
#   ⚠️  Autopatch skipped for fp_def456: Patch exceeds max lines (12 > 8)
```

---

### Root-Cause Grouping

```bash
# Group by root-cause clusters
errpilot attach --pid 12345 --ai --group root-cause

# Output shows clustered incidents:
#   🔴 Live Root-Cause Feed
#   ─────────────────────────────────────
#   ❌ [error] Nullable object used without guard (8) [conf 0.91]
#      fix: Add null/type guard before call path
#   
#   ❌ [critical] Downstream service unavailable (5) [conf 0.85]
#      fix: Add retry with bounded backoff, timeout budgets
```

---

### JSON Output for Automation

```bash
# Structured JSON for CI/automation
errpilot attach --pid 12345 --json

# Output:
# {
#   "ingested": 3,
#   "events": [
#     {
#       "id": "1710849780-a1b2c3",
#       "ts": "2025-03-19T14:45:00.000Z",
#       "severity": "error",
#       "message": "TypeError: Cannot read property 'x' of undefined",
#       "rootCause": "A nullable object is used without a guard.",
#       "suggestion": "Add a null/type guard before the call path."
#     }
#   ]
# }
```

---

## Example Output

### Live Root-Cause Feed

```
  ✓ Attached to pid 12345 via journalctl. Listening for runtime incidents...
  
  🔴 Live Root-Cause Feed
  ─────────────────────────────────────
  
  ❌ [error] TypeError: Cannot read property 'x' of undefined (3) [conf 0.92]
     fix: Add null guard before property access at app.js:42
  
  ❌ [error] Connection refused to downstream service (5) [conf 0.88]
     fix: Add retry with bounded backoff, verify service endpoint
  
  ⚠️  [warning] High memory usage detected (85%) (2) [conf 0.75]
     fix: Profile hot allocations, bound in-memory buffers
  
  ❌ [critical] panic: runtime error: invalid memory address (1) [conf 0.95]
     fix: Add nil check before pointer dereference at main.go:88
  
  [Press Ctrl+C to detach]
```

---

### Auto-Patch Output

```
  ✓ Attached to pid 12345 via journalctl...
  
  🔴 Live Root-Cause Feed
  ─────────────────────────────────────
  ❌ [error] TypeError: Cannot read property 'x' of undefined (1) [conf 0.92]
     fix: Add null guard before property access
  
  ✓ Autopatch initiated for fp_abc123...
  ✓ Patch generated (8 lines changed)
  ✓ Validation passed: npm test
  ✓ Autopatch applied successfully
  
  Memory recorded: accepted fix for TypeError undefined
```

---

### JSON Output

```json
{
  "workspaceRoot": "/path/to/project",
  "attachedPid": 12345,
  "backend": "journalctl",
  "mode": "process-attach",
  "ingested": 5,
  "events": [
    {
      "id": "1710849780-a1b2c3",
      "ts": "2025-03-19T14:45:00.000Z",
      "source": "attach:pid:12345",
      "severity": "error",
      "message": "TypeError: Cannot read property 'x' of undefined",
      "block": "TypeError: Cannot read property 'x' of undefined\n    at foo (app.js:42:3)",
      "fingerprint": "fp_1a2b3c4d",
      "location": {
        "file": "app.js",
        "line": 42
      },
      "rootCause": "A nullable object is used without a guard.",
      "suggestion": "Add a null/type guard before the call path.",
      "confidence": 0.92
    }
  ],
  "autopatch": {
    "enabled": true,
    "validateCommand": "npm test",
    "policy": "balanced",
    "maxLines": 8,
    "maxAttempts": 2,
    "minConfidence": 0.65,
    "applied": 1,
    "skipped": 0,
    "failed": 0
  }
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Attach completed successfully (user detached) |
| `1` | Attach failed or backend error |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `attachDefaultPid` | Default process ID | Auto-select |
| `attachTailLines` | Default tail lines | `200` |
| `attachMaxBlocks` | Default max error blocks | `25` |
| `attachAutoAnalyze` | Default AI analysis | `true` |
| `attachAutopatchPolicy` | Default autopatch policy profile | `balanced` |
| `attachAutopatchMaxLines` | Autopatch max lines override | Profile default |
| `attachAutopatchMaxAttempts` | Autopatch max attempts override | Profile default |
| `attachAutopatchMinConfidence` | Autopatch min confidence override | Profile default |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_ATTACH_PID` | Default process ID |
| `ERRPILOT_ATTACH_VALIDATE` | Default validation command |

---

## Best Practices

### Process Selection

**For development:**
```bash
# List and select manually
errpilot attach --list
errpilot attach --pid 12345 --ai
```

**For known services:**
```bash
# Find PID first
pgrep -f "node.*server.js"
errpilot attach --pid $(pgrep -f "node.*server.js") --ai
```

---

### AI Enrichment

**Enable for deeper analysis:**
```bash
errpilot attach --pid 12345 --ai --auto-analyze
```

**Disable for speed:**
```bash
errpilot attach --pid 12345 --no-auto-analyze
```

---

### Auto-Patch Safety

**Conservative settings:**
```bash
errpilot attach --pid 12345 \
  --autopatch \
  --validate "npm test" \
  --autopatch-policy strict
```

**Balanced settings:**
```bash
errpilot attach --pid 12345 \
  --autopatch \
  --validate "npm test" \
  --autopatch-policy balanced
```

**Aggressive settings (high velocity teams):**
```bash
errpilot attach --pid 12345 \
  --autopatch \
  --validate "npm test" \
  --autopatch-policy aggressive \
  --autopatch-min-confidence 0.55
```

---

## Integration Patterns

### Development Workflow

```bash
#!/bin/bash
# scripts/dev-attach.sh

# Find main service PID
PID=$(pgrep -f "node.*server.js" | head -1)

if [ -z "$PID" ]; then
  echo "Service not running"
  exit 1
fi

# Attach with AI enrichment
errpilot attach --pid "$PID" --ai --group root-cause
```

---

### CI Debug Session

```yaml
# .github/workflows/debug-attach.yml
name: Debug Attach

on:
  workflow_dispatch:
    inputs:
      pid:
        description: 'Process ID'
        required: true

jobs:
  attach:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Attach to Process
        run: |
          errpilot attach --pid ${{ github.event.inputs.pid }} \
            --ai \
            --json \
            --timeout 60 \
            > debug-output.json
      
      - name: Upload Debug Output
        uses: actions/upload-artifact@v4
        with:
          name: debug-output
          path: debug-output.json
```

---

### Auto-Heal Service

```bash
#!/bin/bash
# scripts/auto-heal-service.sh

PID=$(pgrep -f "node.*server.js" | head -1)

if [ -z "$PID" ]; then
  echo "Service not running"
  exit 1
fi

# Start attach with guarded auto-patch
errpilot attach --pid "$PID" \
  --autopatch \
  --validate "npm test" \
  --autopatch-max-lines 8 \
  --autopatch-max-attempts 2 \
  --ai \
  --group root-cause
```

---

## Troubleshooting

### No Processes Found

**Problem:** "No attachable processes detected"

**Solutions:**
1. Ensure service is running
2. Check workspace path matches
3. Verify process has open files in workspace
4. Try explicit PID: `errpilot attach --pid <n>`

---

### Backend Not Supported

**Problem:** "No supported process-log attach backend found"

**Solutions:**
1. Check OS is Linux or macOS
2. Linux: Verify journalctl access
3. macOS: Check Full Disk Access permissions
4. Windows: ensure PowerShell is available and Application log access is permitted

---

### Auto-Patch Not Applying

**Problem:** Patches skipped or failing validation.

**Solutions:**
1. Check patch size: `--autopatch-max-lines 12`
2. Verify validation command works manually
3. Increase attempts: `--autopatch-max-attempts 3`
4. Review patch preview first: `errpilot patch preview`

---

### Permission Denied

**Problem:** Cannot access process logs.

**Solutions:**
1. Linux: Add to systemd-journal group
2. macOS: Grant Full Disk Access
3. Run with sudo (not recommended for auto-patch)
4. Check process ownership matches user

---

## VS Code Extension

### Commands

- **ErrPilot: Attach to Process** — Attach to running process
- **ErrPilot: List Processes** — Show attachable processes

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Attach to Process**
3. **Select process from list**
4. **View live feed in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot pilot`](pilot.md) | Runtime monitoring |
| [`errpilot tail`](tail.md) | View recent errors |
| [`errpilot explain`](explain.md) | Explain runtime error |
| [`errpilot heal`](heal.md) | Self-healing with validation |

---

## Resources

- [journalctl Documentation](https://www.freedesktop.org/software/systemd/man/journalctl.html)
- [macOS log Documentation](https://www.manpagez.com/man/1/log/)
- [Runtime Monitoring Guide](../guides/runtime-monitoring.md)

---

<div align="center">

**Ready for live intelligence?** [Attach to your first process](#usage) 🚀

</div>
