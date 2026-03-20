# `errpilot timeline` — Incident Timeline

**Build post-mortem timelines for runtime incidents with occurrence tracking, deploy correlation, and blast radius analysis.**

---

## Synopsis

```bash
errpilot timeline <incident-id> [options]
```

---

## Description

The `timeline` command creates comprehensive incident timelines:

- **First/last seen** — Track incident duration
- **Occurrence counting** — Count and spike detection
- **Deploy correlation** — Link to git history
- **Blast radius** — Affected files and severity
- **Spike windows** — Identify occurrence clusters

Use `timeline` to:
- Build post-mortem documentation
- Understand incident progression
- Correlate with deploys/changes
- Assess incident impact

---

## Usage

### Basic Timeline

```bash
# Show timeline for incident
errpilot timeline 1761234567890-ab12cd

# With JSON output
errpilot timeline 1761234567890-ab12cd --json
```

---

### With Deploy Correlation

```bash
# Correlate with git history
errpilot timeline 1761234567890-ab12cd --correlate-deploys

# Custom deploy window
errpilot timeline 1761234567890-ab12cd --correlate-deploys --deploy-window 24h
```

---

### Custom Time Range

```bash
# Show specific time range
errpilot timeline 1761234567890-ab12cd --since 2025-03-19T10:00:00 --until 2025-03-19T15:00:00

# Last N hours
errpilot timeline 1761234567890-ab12cd --since 2h
```

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--workspace <path>` | Workspace root | Current dir |
| `--json` | Output structured JSON | Disabled |
| `--correlate-deploys` | Correlate with git history | Disabled |
| `--deploy-window <duration>` | Deploy correlation window | `24h` |
| `--since <time>` | Start time (ISO or relative) | First occurrence |
| `--until <time>` | End time (ISO or relative) | Last occurrence |
| `--spike-threshold <n>` | Spike detection threshold | `3x` average |
| `--no-blast-radius` | Skip blast radius section | Disabled |

---

## Timeline Components

### First/Last Seen

| Field | Description |
|-------|-------------|
| **First Seen** | Timestamp of first occurrence |
| **Last Seen** | Timestamp of most recent occurrence |
| **Duration** | Time between first and last |
| **Status** | Ongoing or resolved |

---

### Occurrence Analysis

| Metric | Description |
|--------|-------------|
| **Total Count** | Total number of occurrences |
| **Rate** | Occurrences per hour/minute |
| **Spike Windows** | Periods with elevated rate |
| **Peak Time** | Time of highest occurrence rate |

---

### Deploy Correlation

| Field | Description |
|-------|-------------|
| **Deploys in Window** | Git commits/deployments during incident |
| **Time to Deploy** | Time from first error to deploy |
| **Deploy Proximity** | How close deploy was to incident start |
| **Potential Cause** | Deploys within correlation window |

---

### Blast Radius

| Metric | Description |
|--------|-------------|
| **Files Affected** | Source files with errors |
| **Functions Impacted** | Functions where errors occurred |
| **Severity Distribution** | Count by severity level |
| **Sources** | Log sources reporting errors |

---

## How Timeline Works

```
┌─────────────────────────────────────────────────────────┐
│  Load Incident Data                                     │
│  1. Fetch cluster from pilot store                      │
│  2. Get all events matching fingerprint                 │
│  3. Sort by timestamp                                   │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Calculate Metrics                                      │
│  1. First/last seen timestamps                          │
│  2. Occurrence count and rate                           │
│  3. Spike detection (rate > threshold)                  │
│  4. Duration calculation                                │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Deploy Correlation (optional)                          │
│  1. Get git log for time window                         │
│  2. Find deploys/commits near incident                  │
│  3. Calculate proximity scores                          │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Blast Radius Analysis                                  │
│  1. Aggregate affected files                            │
│  2. Count by severity                                   │
│  3. List impacted functions                             │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  Generate Timeline Report                               │
│  - Formatted output with sections                       │
│  - Optional JSON for automation                         │
└─────────────────────────────────────────────────────────┘
```

---

## Examples

### Basic Timeline

```bash
# Show full timeline
errpilot timeline 1761234567890-ab12cd

# Output:
# 📋 Incident Timeline
# ─────────────────────────────────────
# Incident ID: 1761234567890-ab12cd
# Error: TypeError: Cannot read property 'x' of undefined
# Severity: error
# 
# Timing:
# - First Seen: 2025-03-19T10:30:00.000Z
# - Last Seen: 2025-03-19T14:45:00.000Z
# - Duration: 4h 15m
# - Status: Ongoing
# 
# Occurrences:
# - Total: 23
# - Rate: 5.4/hour
# - Peak: 12:00-13:00 (8 occurrences)
# 
# Spike Windows:
# - 12:00-12:30 (8 events, 3.2x average)
# - 14:00-14:30 (5 events, 2.1x average)
```

---

### With Deploy Correlation

```bash
# Correlate with git history
errpilot timeline 1761234567890-ab12cd --correlate-deploys

# Output includes:
# Deploy Correlation:
# ─────────────────────────────────────
# Deploys in window (24h): 3
# 
# Potential Causes:
# - 2025-03-19T09:45:00Z (45m before incident)
#   Commit: abc123 - "Refactor handleNullCheck"
#   Author: developer@example.com
#   Files: src/app.js
#   Proximity: HIGH
# 
# - 2025-03-19T08:00:00Z (2.5h before incident)
#   Commit: def456 - "Update API handler"
#   Author: developer@example.com
#   Files: src/api/handler.js
#   Proximity: MEDIUM
```

---

### Custom Time Range

```bash
# Show specific window
errpilot timeline 1761234567890-ab12cd \
  --since 2025-03-19T12:00:00 \
  --until 2025-03-19T14:00:00

# Last 2 hours only
errpilot timeline 1761234567890-ab12cd --since 2h
```

---

### JSON Output

```bash
# Structured JSON for automation
errpilot timeline 1761234567890-ab12cd --json
```

---

## Example Output

### Standard Timeline

```
  📋 Incident Timeline
  ─────────────────────────────────────
  Incident ID: 1761234567890-ab12cd
  Error: TypeError: Cannot read property 'x' of undefined
  Severity: error
  
  Timing:
  ─────────────────────────────────────
  First Seen: 2025-03-19T10:30:00.000Z
  Last Seen: 2025-03-19T14:45:00.000Z
  Duration: 4h 15m
  Status: 🟡 Ongoing
  
  Occurrences:
  ─────────────────────────────────────
  Total: 23
  Average Rate: 5.4/hour (0.09/minute)
  Peak Window: 12:00-13:00 (8 occurrences)
  
  Spike Windows:
  ─────────────────────────────────────
  🔴 12:00-12:30
     8 events (3.2x average rate)
     Possible trigger: Traffic spike or batch job
  
  🟡 14:00-14:30
     5 events (2.1x average rate)
     Possible trigger: Unknown
  
  Deploy Correlation:
  ─────────────────────────────────────
  Deploys in window (24h): 3
  
  Potential Causes:
  ─────────────────────────────────────
  1. Commit abc123 (HIGH proximity)
     Time: 2025-03-19T09:45:00Z (45m before incident)
     Message: "Refactor handleNullCheck function"
     Author: developer@example.com
     Files: src/app.js
  
  2. Commit def456 (MEDIUM proximity)
     Time: 2025-03-19T08:00:00Z (2.5h before incident)
     Message: "Update API handler error handling"
     Author: developer@example.com
     Files: src/api/handler.js
  
  Blast Radius:
  ─────────────────────────────────────
  Files Affected: 2
  - src/app.js (15 occurrences)
  - src/api/handler.js (8 occurrences)
  
  Functions Impacted: 3
  - handleNullCheck (15)
  - processRequest (6)
  - validateInput (2)
  
  Severity Distribution:
  - Critical: 0
  - Error: 23
  - Warning: 0
  
  Sources:
  - app.log (15)
  - worker.log (8)
  
  Timeline Events:
  ─────────────────────────────────────
  10:30:00 • First occurrence detected
  10:35:00 • Cluster identified
  12:00:00 • Spike detected (8 events in 30m)
  14:00:00 • Secondary spike (5 events in 30m)
  14:45:00 • Last occurrence
  
  Recommendations:
  ─────────────────────────────────────
  1. Review commit abc123 for root cause
  2. Check deployment at 09:45 for correlation
  3. Investigate spike triggers at 12:00 and 14:00
```

---

### JSON Output

```json
{
  "incidentId": "1761234567890-ab12cd",
  "error": {
    "message": "TypeError: Cannot read property 'x' of undefined",
    "severity": "error",
    "fingerprint": "fp_1a2b3c4d"
  },
  "timing": {
    "firstSeen": "2025-03-19T10:30:00.000Z",
    "lastSeen": "2025-03-19T14:45:00.000Z",
    "duration": "4h 15m",
    "durationSeconds": 15300,
    "status": "ongoing"
  },
  "occurrences": {
    "total": 23,
    "ratePerHour": 5.4,
    "ratePerMinute": 0.09,
    "peakWindow": {
      "start": "2025-03-19T12:00:00.000Z",
      "end": "2025-03-19T13:00:00.000Z",
      "count": 8
    }
  },
  "spikeWindows": [
    {
      "start": "2025-03-19T12:00:00.000Z",
      "end": "2025-03-19T12:30:00.000Z",
      "count": 8,
      "multiplier": 3.2
    },
    {
      "start": "2025-03-19T14:00:00.000Z",
      "end": "2025-03-19T14:30:00.000Z",
      "count": 5,
      "multiplier": 2.1
    }
  ],
  "deployCorrelation": {
    "deploysInWindow": 3,
    "potentialCauses": [
      {
        "commit": "abc123",
        "timestamp": "2025-03-19T09:45:00.000Z",
        "proximity": "HIGH",
        "proximityMinutes": 45,
        "message": "Refactor handleNullCheck function",
        "author": "developer@example.com",
        "files": ["src/app.js"]
      }
    ]
  },
  "blastRadius": {
    "filesAffected": 2,
    "files": [
      {"path": "src/app.js", "occurrences": 15},
      {"path": "src/api/handler.js", "occurrences": 8}
    ],
    "functionsImpacted": 3,
    "severityDistribution": {
      "critical": 0,
      "error": 23,
      "warning": 0
    },
    "sources": [
      {"name": "app.log", "occurrences": 15},
      {"name": "worker.log", "occurrences": 8}
    ]
  },
  "events": [
    {
      "ts": "2025-03-19T10:30:00.000Z",
      "type": "first_occurrence",
      "description": "First occurrence detected"
    },
    {
      "ts": "2025-03-19T12:00:00.000Z",
      "type": "spike",
      "description": "Spike detected (8 events in 30m)"
    }
  ]
}
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Timeline generated successfully |
| `1` | Incident not found or generation failed |

---

## Configuration

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `timelineDefaultWindow` | Default deploy correlation window | `24h` |
| `timelineSpikeThreshold` | Default spike multiplier threshold | `3.0` |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_TIMELINE_WINDOW` | Default deploy window |
| `ERRPILOT_TIMELINE_SPIKE_THRESHOLD` | Default spike threshold |

---

## Best Practices

### Post-Mortem Analysis

```bash
# Generate full timeline for post-mortem
errpilot timeline <id> \
  --correlate-deploys \
  --json \
  > postmortem-$(date +%Y%m%d).json

# Create markdown report
errpilot timeline <id> \
  --correlate-deploys \
  > postmortem-$(date +%Y%m%d).md
```

---

### Incident Response

```bash
# Quick timeline during incident
errpilot timeline <id>

# Check for recent deploys
errpilot timeline <id> --correlate-deploys --deploy-window 4h

# Identify blast radius
errpilot timeline <id> --no-blast-radius=false
```

---

### Trend Analysis

```bash
# Compare timelines across incidents
for id in $(errpilot tail --json | jq -r '.[].fingerprint'); do
  errpilot timeline $id --json >> timeline-trends.jsonl
done

# Analyze patterns
jq -s 'group_by(.error.message) | map({error: .[0].error.message, count: length})' timeline-trends.jsonl
```

---

## Integration Patterns

### Post-Mortem Automation

```yaml
# .github/workflows/postmortem.yml
name: Generate Post-Mortem

on:
  workflow_dispatch:
    inputs:
      incident_id:
        description: 'Incident ID'
        required: true

jobs:
  postmortem:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # Full history for correlation
      
      - name: Generate Timeline
        run: |
          errpilot timeline ${{ github.event.inputs.incident_id }} \
            --correlate-deploys \
            --deploy-window 72h \
            --json > timeline.json
      
      - name: Create Markdown Report
        run: |
          errpilot timeline ${{ github.event.inputs.incident_id }} \
            --correlate-deploys \
            --deploy-window 72h \
            > incident-report.md
      
      - name: Upload Artifacts
        uses: actions/upload-artifact@v4
        with:
          name: postmortem
          path: |
            timeline.json
            incident-report.md
```

---

### Incident Dashboard

```bash
#!/bin/bash
# scripts/incident-dashboard.sh

# Get active incidents
INCIDENTS=$(errpilot tail --json | jq -r '.[].fingerprint' | sort -u)

echo "# Incident Dashboard"
echo "Generated: $(date)"
echo ""

for id in $INCIDENTS; do
  echo "## Incident: $id"
  errpilot timeline $id --since 24h | head -20
  echo ""
done
```

---

## Troubleshooting

### Incident Not Found

**Problem:** "Incident ID not found"

**Solutions:**
1. Check incident ID format
2. Verify pilot store: `errpilot pilot status`
3. List events: `errpilot tail --json`

---

### Deploy Correlation Empty

**Problem:** No deploys shown in correlation.

**Solutions:**
1. Ensure git repository exists
2. Check deploy window is large enough
3. Verify git history is available
4. Check workspace is correct

---

### Spike Detection Missing

**Problem:** No spike windows detected.

**Solutions:**
1. Lower spike threshold: `--spike-threshold 2.0`
2. Check occurrence count is sufficient
3. Extend time range for more data

---

## VS Code Extension

### Commands

- **ErrPilot: Timeline** — View incident timeline

### Usage

1. **Open Command Palette**
2. **Run: ErrPilot: Timeline**
3. **Select incident ID**
4. **View timeline in panel**

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot share`](share.md) | Export incident report |
| [`errpilot patch`](patch.md) | Preview incident patch |
| [`errpilot explain`](explain.md) | Explain incident error |
| [`errpilot pilot`](pilot.md) | Runtime monitoring |

---

<div align="center">

**Ready for post-mortems?** [Build your first timeline](#usage) 🚀

</div>
